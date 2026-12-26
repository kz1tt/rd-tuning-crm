// The browser keeps only its own pending edits. The server is authoritative.
(() => {
  const B=()=>window.CRM_BRIDGE;
  let key='',seen=null,revision=0,busy=false,pulling=false,queue=[],epoch=0,mode='';
  let last=Promise.resolve(true);
  const localTab=sessionStorage.getItem('rd-tab')||uid();
  sessionStorage.setItem('rd-tab',localTab);
  function uid(){return Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('')}
  function notify(status,problem=''){
    const label=document.getElementById('cloud-status-text');
    const pill=document.getElementById('cloud-pill');
    const text=status==='online'?mode:status==='saving'?'Сохраняем…':'Нет связи';
    label.textContent=text;
    pill.title=problem||'Общая база студии';
    pill.classList.toggle('is-live',status==='online');
    const info=document.getElementById('store-status');
    info.textContent=problem||text;
    const warning=document.getElementById('sync-warning');
    warning.hidden=!problem;
    warning.textContent=problem;
  }
  function persist(){
    try{
      if(queue.length)localStorage.setItem(key,JSON.stringify(queue.map(item=>item.body)));
      else localStorage.removeItem(key);
      return true;
    }catch{return false}
  }
  function receive(data,force=false){
    revision=data.rev;
    if(data.loyalty)window.OPS_MODULE.updateLoyalty(data.loyalty);
    const changed=!Studio.eq(seen,data.state);
    // Keep callbacks and the current drawer bound to the same objects.
    if(changed||force)B().applyServerCrmState(data.state,force);
    seen=structuredClone(B().getState());
    document.querySelectorAll('.studio-bar,.shell,.mob-tabs').forEach(el=>el.inert=false);
    notify('online');
  }
  const api=(path,options)=>window.OPS_MODULE.apiJson(path,options);
  const endpoint='/api/ops/crm-state';
  async function flush(){
    if(!queue.length||busy||!key)return;
    const current=key;
    busy=true;
    try{
      let latest=null,error='';
      while(queue.length&&current===key){
        const item=queue[0];
        const res=await api(endpoint,{method:'PATCH',body:JSON.stringify(item.body),signal:AbortSignal.timeout(10000)});
        if(current!==key)return;
        if(!res.ok&&(res.status>=500||res.status===401||res.blocked))throw Error();
        queue.shift();
        persist();
        if(res.ok) latest=res.data;
        else{
          error=res.data?.error||'Изменение не сохранено.';
          latest=res.data?.state?res.data:null;
        }
        item.resolve?.(!!res.ok);
      }
      if(current!==key)return;
      if(latest)receive(latest,!!error);
      else{revision=0;await pull(true)}
      if(error)B().toast(error);
    }catch{
      if(current===key)notify('offline',persist()?'Нет подтверждения сервера. Правки в очереди, повторим автоматически.':'Не закрывайте вкладку. Не удалось сохранить правки.');
    }finally{busy=false}
  }
  function save(current){
    if(!seen||!key){B().toast('Дождитесь загрузки заказов');return Promise.resolve(false)}
    const changes=Studio.changes(seen,current);
    if(!changes.length)return last;
    seen=structuredClone(current);
    epoch++;
    last=new Promise(resolve=>queue.push({body:{requestId:uid(),changes},resolve}));
    persist();
    notify('saving');
    flush();
    return last;
  }
  async function pull(force=false){
    if(!key||pulling||queue.length||(!force&&(busy||B().editing())))return;
    const snap=epoch;
    pulling=true;
    try{
      const res=await api(endpoint+'?rev='+(force?0:revision),{signal:AbortSignal.timeout(9000)});
      if(snap!==epoch||queue.length||(!force&&B().editing()))return;
      if(res.authRequired||res.blocked)return;
      if(!res.ok)throw Error();
      if(!res.data.unchanged)receive(res.data,force);
      else notify('online');
    }catch{notify('offline','Нет связи с сервером. Повторяем подключение…')}
    finally{pulling=false}
  }
  function reset(){
    epoch++;seen=null;revision=0;key='';queue=[];last=Promise.resolve(true);
    B()?.clearState?.();
    document.querySelectorAll('.studio-bar,.shell,.mob-tabs').forEach(el=>el.inert=true);
  }
  async function connect(data){
    const id='rd-outbox-'+data.instanceId+'-'+(data.sessionUser?.id||'preview')+'-'+localTab;
    if(id===key)return;
    reset();key=id;
    mode='Онлайн';
    Studio.setZone(data.timeZone);
    document.body.dataset.demo=String(data.demo);
    const resetDemo=document.getElementById('reset-demo');
    resetDemo.hidden=!data.demo;
    resetDemo.onclick=async()=>{
      if(queue.length||!confirm('Вернуть примеры и удалить изменения только из демонстрационной базы?'))return;
      const res=await api('/api/ops/reset-demo',{method:'POST'});
      if(res.ok)location.reload();else B().toast('Не удалось вернуть примеры');
    };
    queue=JSON.parse(localStorage.getItem(key)||'[]').map(body=>({body}));
    if(queue.length)await flush();
    else await pull(true);
  }
  function tick(){if(!document.hidden){if(queue.length)flush();else pull()}}
  setInterval(tick,2200);
  addEventListener('online',tick);
  addEventListener('visibilitychange',tick);
  addEventListener('beforeunload',event=>{
    if(queue.length&&!persist()){event.preventDefault();event.returnValue=''}
  });
  window.CrmSync={save,connect,reset,pull,uid,confirmed:()=>last,pending:()=>!!queue.length,
    offline:()=>notify('offline','Нет связи с сервером. Повторяем подключение…')};
})();
