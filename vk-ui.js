// Separate from the other cards so polling cannot erase partially entered keys.
window.mountVk = function(panel,vk,api,refresh,toast) {
  const get=id=>panel.querySelector('#vk-'+id);
  if(panel.dataset.editing==='true' && vk.allowed){
    get('status').textContent=L.text(vk.status);
    return;
  }
  panel.dataset.editing='';
  panel.innerHTML=L.ui`
    <div class="section-title"><span>ВКонтакте</span>
      <span class="st-badge st-tone-blue" id="vk-status"></span>
    </div>
    ${vk.allowed ? L.ui`
    <p class="page-sub">Включите сообщения группы. В меню «Дополнительно → Работа с API» создайте ключ с доступом к сообщениям. Для теста включите Long Poll API и входящие сообщения.</p>
    <div class="field-row">
      <div class="field"><label for="vk-id">Числовой ID группы</label>
        <input id="vk-id" class="input" inputmode="numeric" placeholder="123456789"></div>
      <div class="field"><label for="vk-mode">Приём сообщений</label>
        <select id="vk-mode" class="input"><option value="poll">Long Poll API</option><option value="callback">Callback API</option></select></div>
    </div>
    <div class="field"><label for="vk-token">Ключ сообщества</label>
      <input id="vk-token" class="input" type="password" autocomplete="new-password" placeholder="${vk.hasToken?L.text('Сохранён. Заполните только для замены'):L.text('Вставьте ключ из ВК')}"></div>
    <div id="vk-hook" hidden>
      <div class="webhook-copy-row"><code id="vk-url"></code><button class="btn btn-ghost btn-xs" id="vk-copy">Копировать</button></div>
      <p class="page-sub">Создайте сервер в Callback API. Впишите одинаковый секрет в ВК и CRM. Сначала сохраните в CRM, затем подтвердите адрес в ВК и выберите входящие сообщения.</p>
      <div class="field"><label for="vk-confirm">Строка подтверждения из ВК</label>
        <input class="input" autocomplete="off" id="vk-confirm" placeholder="${vk.hasConfirmation?L.text('Сохранена'):L.text('Код подтверждения')}"></div>
      <div class="field"><label for="vk-secret">Секретный ключ Callback API</label>
        <input class="input" type="password" autocomplete="new-password" id="vk-secret" placeholder="${vk.hasSecret?L.text('Сохранён'):L.text('От 12 символов')}"></div>
    </div>
    <label class="ops-check-row"><input type="checkbox" id="vk-auto">Создавать заявку в «Новых заявках», если у диалога нет открытого заказа</label>
    <label class="ops-check-row"><input type="checkbox" id="vk-on">Принимать и отправлять сообщения</label>
    <div class="ops-api-foot">
      <button class="btn btn-primary btn-sm" id="vk-save">Сохранить</button>
      <button class="btn btn-ghost btn-sm" id="vk-check">Проверить ключ</button>
      ${vk.hasToken?L.ui('<button class="btn btn-ghost btn-sm" id="vk-forget">Отключить и удалить ключ</button>'):''}
    </div>
    <p class="page-sub" role="status" id="vk-feedback">${document.body.dataset.demo==='true'?L.text('Закрытый тест. Используйте только тестовую группу. Ответы в ВК отправляются реально.'):L.text('Сначала сохраните настройки, затем проверьте ключ.')}</p>
    ` : L.ui('<p class="page-sub">Подключение сообщества доступно владельцу в закрытой копии или рабочей CRM.</p>')}`;
  get('status').textContent=L.text(vk.status)||L.text('Не подключено');
  if(!vk.allowed)return;
  get('id').value=vk.groupId||'';
  get('mode').value=vk.mode;
  get('auto').checked=vk.autoLead!==false;
  get('on').checked=vk.enabled||!vk.hasToken;
  get('url').textContent=location.origin+'/api/webhooks/vk';
  get('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(get('url').textContent);toast(L.text('Адрес скопирован'))}
    catch{toast(L.text('Выделите и скопируйте адрес вручную'))}
  };
  get('mode').onchange=()=>{get('hook').hidden=get('mode').value!=='callback'};
  get('mode').onchange();
  panel.oninput=()=>{panel.dataset.editing='true'};
  function feedback(message,error){
    if(!get('feedback'))return;
    get('feedback').textContent=message;
    get('feedback').style.color=error?'var(--danger)':'var(--live)';
  }
  async function save(forget){
    if(forget&&!confirm(L.text('Удалить ключ из настроек? История чатов сохранится.')))return;
    const config=forget?{forget:true}:{
      enabled:get('on').checked,groupId:get('id').value,token:get('token').value,mode:get('mode').value,
      autoLead:get('auto').checked,secret:get('secret').value,confirmation:get('confirm').value
    };
    get('save').disabled=true;
    const res=await api('/api/ops/integrations',{method:'PATCH',body:JSON.stringify({channel:'vk',config})});
    if(!get('save'))return;
    get('save').disabled=false;
    if(!res.ok||!res.data?.ok)return feedback(res.data?.error||L.text('Не удалось сохранить.'),true);
    panel.dataset.editing='';
    panel.replaceChildren();
    await refresh();
    toast(forget?L.text('Ключ удалён из текущих настроек'):L.text('Настройки ВК сохранены'));
  }
  get('save').onclick=()=>save(false);
  if(get('forget'))get('forget').onclick=()=>save(true);
  get('check').onclick=async()=>{
    if(panel.dataset.editing==='true')return feedback(L.text('Сначала сохраните изменения.'),true);
    get('check').disabled=true;
    feedback(L.text('Проверяем сохранённый ключ…'));
    const res=await api('/api/ops/integrations/vk/check',{method:'POST',body:'{}'});
    if(get('check'))get('check').disabled=false;
    feedback(res.data?.message||res.data?.error||L.text('Проверка не удалась'),!res.ok);
  };
};
