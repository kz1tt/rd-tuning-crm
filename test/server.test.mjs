import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempDisposableSync,readFileSync,writeFileSync,mkdirSync,readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn,execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const root=fileURLToPath(new URL('../',import.meta.url));
const environment=(dir,mode='demo')=>({
  ...process.env,PORT:'0',HOST:'127.0.0.1',CRM_MODE:mode,CRM_DEMO_VK:'',CRM_REQUIRE_LOGIN:'',
  CRM_DATA_DIR:dir,CRM_BACKUP_DIR:join(dir,'backups'),CRM_OWNER_PASSWORD:randomUUID(),
  TELEGRAM_BOT_TOKEN:'',TELEGRAM_CHAT_ID:'',CRM_TIMEZONE:'Europe/Moscow'
});
async function withServer(env,fn){
  const child=spawn(process.execPath,['server.mjs'],{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','inherit']});
  try{
    const url=await new Promise((resolve,reject)=>{
      child.once('exit',code=>reject(new Error('Server exit '+code)));
      child.stdout.on('data',d=>{
        const m=String(d).match(/localhost:(\d+)/);
        if(m)resolve('http://127.0.0.1:'+m[1]);
      });
    });
    let cookie='';
    const raw=async (endpoint,body,method=body?'POST':'GET')=>{
      const r=await fetch(url+endpoint,{method,headers:{'Content-Type':'application/json',Cookie:cookie},
        body:body?JSON.stringify(body):undefined});
      if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
      return r;
    };
    const request=async (...args)=>{
      const [endpoint]=args;
      const r=await raw(...args);
      const data=await r.json();
      assert.equal(r.status,200,endpoint+' '+(data.error||''));
      return data;
    };
    request.raw=raw;
    if(env.CRM_MODE==='studio')await request('/api/ops/auth/login',{login:'owner',password:env.CRM_OWNER_PASSWORD});
    await fn(request,url);
  }finally{
    if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited}
  }
}
const state='/api/ops/crm-state';
const change=(api,changes,requestId=randomUUID())=>api(state,{requestId,changes},'PATCH');
const order={kind:'orders',op:'add',id:'from-site',values:{stage:'new',price:90000,carModel:'Test car',clientName:'Тест',
  clientPhone:'+70000000000',photos:[{tag:'До',src:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL9WQAAAABJRU5ErkJggg=='}]}};
test('Studio starts empty, commits once, persists, exports and restores with photos',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'studio-test-'));
  const env=environment(join(temp.path,'one'),'studio');
  let file;
  await withServer(env,async(api,url)=>{
    const start=await api(state);
    assert.deepEqual(start.state.orders,[]);
    const id=randomUUID();
    await change(api,[order],id);
    const added=await change(api,[order],id);
    assert.equal(added.state.orders.length,1);
    file=added.state.orders[0].photos[0].src;
    assert.ok(file.startsWith('/api/ops/media/'));
    const edit={kind:'orders',op:'patch',id:order.id,values:{prepayment:30000,stage:'ready'},was:{stage:'new',prepayment:0}};
    await change(api,[edit],id+'-paid');
    const result=await change(api,[edit],id+'-paid');
    assert.equal(result.state.orders[0].payments.length,1);
    assert.equal(result.loyalty.ledger.filter(r=>r.orderId===order.id).length,0,'Частичная оплата ещё не даёт кэшбэк');
    const backup=await api('/api/ops/backup',{});
    const snapshot=JSON.parse(readFileSync(join(env.CRM_BACKUP_DIR,backup.file),'utf8'));
    assert.equal(Object.keys(snapshot.media).length,1);
    assert.equal(snapshot.data.crmState.orders[0].prepayment,30000);
    assert.equal((await api('/health')).demo,false);
  });
  const check=async(api)=>{
    const data=(await api(state)).state;
    assert.equal(data.orders.length,1);
    assert.equal(data.orders[0].prepayment,30000);
    assert.equal(data.orders[0].photos[0].src,file);
  };
  await withServer(env,check);
  const target=environment(join(temp.path,'two'),'studio');
  target.CRM_OWNER_PASSWORD=env.CRM_OWNER_PASSWORD;
  const snapshot=join(temp.path,'transfer.json');
  execFileSync(process.execPath,['transfer.mjs','export',snapshot],{cwd:root,env});
  execFileSync(process.execPath,['transfer.mjs','restore',snapshot],{cwd:root,env:target});
  await withServer(target,check);
  const media=dir=>readFileSync(join(dir,'uploads',readdirSync(join(dir,'uploads'))[0]));
  assert.deepEqual(media(env.CRM_DATA_DIR),media(target.CRM_DATA_DIR));
});
test('Demo has its own sample orders and repeatable reset',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'studio-demo-'));
  await withServer(environment(temp.path),async api=>{
    const seed=await api(state);
    assert.equal(seed.state.orders.length,6);
    await change(api,[order]);
    await api('/api/ops/reset-demo',{});
    assert.equal((await api(state)).state.orders.length,6);
  });
});
test('Unreadable legacy JSON is preserved; zero length SQLite fails closed',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'studio-invalid-'));
  const {openStore}=await import('../storage.mjs');
  const legacy=join(temp.path,'ops-db.json');
  writeFileSync(legacy,'{"interrupted":');
  assert.throws(()=>openStore(temp.path));
  assert.equal(readFileSync(legacy,'utf8'),'{"interrupted":');
  assert.equal(readdirSync(temp.path).length,1);
  const other=join(temp.path,'sqlite');
  mkdirSync(other);
  writeFileSync(join(other,'studio.sqlite'),'');
  assert.throws(()=>openStore(other),/пуст/);
});

const login='/api/ops/auth/login', bootstrap='/api/ops/bootstrap';
const integrations='/api/ops/integrations', hook='/api/webhooks/vk';
const connect=(api,config)=>api(integrations,{channel:'vk',config},'PATCH');
const patch=(api,id,values,was)=>change(api,[{op:'patch',kind:'orders',id,values,was}]);
const vkEnv=path=>({...environment(path),CRM_DEMO_VK:'1',NODE_OPTIONS:'--import=./test/mock-vk.mjs'});
const token='integration-test-token',secret='only-used-in-this-test',confirmation='test-code';
const config={enabled:true,groupId:'123',mode:'callback',secret,token,confirmation};
const event=(no,peer=42,text='Сколько стоит полировка?')=>({type:'message_new',group_id:123,secret,
  object:{message:{id:no,from_id:peer,peer_id:peer,conversation_message_id:no,text}}});
const leadList=async(api)=>(await api(state)).state.orders.filter(o=>o.source==='ВКонтакте');
const vkChats=async(api)=>(await api(bootstrap)).chats.filter(c=>c.channel==='vk');

test('Private demo requires owner, validates Callback, creates one lead per open chat and persists deduplication',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-vk-callback-'));
  const env=vkEnv(temp.path);
  const enter=api=>api(login,{login:'owner',password:env.CRM_OWNER_PASSWORD});
  await withServer(env,async api=>{
    assert.equal((await api.raw(bootstrap)).status,401);
    assert.equal((await api.raw(state)).status,401);
    await enter(api);
    const start=await api(bootstrap);
    assert.equal(start.staff.length,1);
    assert.deepEqual(start.chats,[]);
    assert.equal((await api.raw('/api/ops/demo/vk',{})).status,404);
    assert.equal(start.integrations.vk.autoLead,true);
    const saved=await connect(api,config);
    assert.ok(!JSON.stringify(saved).includes(token));
    assert.equal((await api.raw(hook,{...event(1),secret:'wrong'})).status,403);
    assert.equal((await api.raw(hook,{...event(1),group_id:456})).status,403);
    assert.equal(await (await api.raw(hook,{type:'confirmation',group_id:123,secret})).text(),confirmation);
    assert.equal((await leadList(api)).length,0);
    const incoming=e=>api.raw(hook,e).then(r=>r.text());
    assert.deepEqual(await Promise.all([incoming(event(1)),incoming(event(1)),incoming(event(2))]),['ok','ok','ok']);
    await incoming({...event(3),type:'message_reply'});
    const outgoing=event(4);outgoing.object.message.out=1;
    await incoming(outgoing);
    const chats=await vkChats(api),leads=await leadList(api);
    assert.equal(chats.length,1);
    assert.equal(chats[0].messages.length,2);
    assert.equal(leads.length,1);
    const lead=leads[0];
    assert.equal(lead.id,chats[0].orderId);
    assert.equal(lead.stage,'new');
    assert.match(lead.notes,/полировка/);
    assert.equal(lead.price,0);
    const projection=JSON.stringify(await api(bootstrap));
    for(const value of [token,secret,confirmation])assert.equal(projection.includes(value),false);
    await patch(api,lead.id,{stage:'inspect'},{stage:'new'});
    await incoming(event(5));
    assert.equal((await leadList(api)).length,1);
    await patch(api,lead.id,{stage:'ready'},{stage:'inspect'});
    await incoming(event(5));
    assert.equal((await leadList(api)).length,1);
    await incoming(event(6,42,'Вернулся за керамикой'));
    const updated=await leadList(api);
    assert.equal(updated.length,2);
    assert.equal(updated[0].number,lead.number+1);
    assert.equal(updated[1].stage,'ready');
    assert.equal(updated[0].stage,'new');
    assert.equal((await vkChats(api))[0].orderId,updated[0].id);
    assert.deepEqual((await vkChats(api))[0].pastOrders,[lead.id]);
    const photo=event(7,43,'');
    photo.object.message.attachments=[{type:'photo',photo:{sizes:[{url:'https://example.test/test.jpg',width:60}]}}];
    await incoming(photo);
    assert.equal((await vkChats(api))[0].messages[0].attachments.length,1);
    assert.equal((await leadList(api)).length,3);
  });
  await withServer(env,async api=>{
    await enter(api);
    assert.equal(await (await api.raw(hook,event(6))).text(),'ok');
    assert.equal((await leadList(api)).length,3);
    await connect(api,{...config,autoLead:false});
    await api.raw(hook,event(10,13));
    const [chat]=await vkChats(api);
    assert.equal(chat.orderId,'');
    const manual=()=>api('/api/ops/chats/'+chat.id+'/deal',{price:10000,carModel:'BMW'});
    const pair=await Promise.all([manual(),manual()]);
    assert.equal(pair[0].orderId,pair[1].orderId);
    assert.equal((await leadList(api)).length,4);
    assert.equal((await vkChats(api))[0].orderId,pair[0].orderId);
    await connect(api,{forget:true});
    assert.equal((await api(bootstrap)).integrations.vk.hasToken,false);
    assert.equal((await api.raw(hook,event(11))).status,404);
  });
});
test('Long Poll with duplicate updates, sender name, text, photo, retries, VK errors and role checks', async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-vk-poll-'));
  const env=vkEnv(temp.path);
  await withServer(env,async api=>{
    await api(login,{login:'owner',password:env.CRM_OWNER_PASSWORD});
    await connect(api,{...config,mode:'poll'});
    const check=integrations+'/vk/check';
    assert.ok((await api(bootstrap)).integrations.vk.enabled);
    assert.equal((await api(check,{})).ok,true);
    let chat;
    for(let i=0;i<50;++i){
      [chat]=await vkChats(api);
      if(chat?.clientName==='Иван Тестовый')break;
      await new Promise(done=>setTimeout(done,30));
    }
    assert.equal(chat.clientName,'Иван Тестовый');
    assert.equal(chat.messages.length,1);
    const leads=await leadList(api);
    assert.equal(leads.length,1);
    assert.equal(leads[0].clientName,chat.clientName);
    const reply='/api/ops/chats/'+chat.id+'/reply';
    const body={requestId:randomUUID(),text:'Здравствуйте!'};
    const sent=await api(reply,body);
    assert.equal(sent.delivery.live,true);
    assert.equal((await api(reply,body)).message.id,sent.message.id);
    assert.equal((await api(reply,{text:'фото',images:[{dataUrl:order.values.photos[0].src}]})).message.externalId,'321');
    assert.equal((await api.raw(reply,{text:'reject'})).status,422);
    assert.equal((await vkChats(api))[0].messages.length,3);
    await connect(api,{...config,mode:'poll',token:'bad-token'});
    assert.equal((await api.raw(check,{})).status,422);
    const password=randomUUID();
    for(const role of ['master','manager'])await api('/api/ops/staff',{role,name:role,login:role,password});
    await api(login,{login:'manager',password});
    assert.equal((await api.raw(check,{})).status,403);
    assert.equal((await api.raw(integrations,{channel:'vk',config},'PATCH')).status,403);
    assert.equal((await vkChats(api)).length,1);
    await api(login,{login:'master',password});
    assert.equal((await api(bootstrap)).chats.length,0);
    assert.equal((await api.raw(reply,{text:'test'})).status,403);
    assert.equal((await leadList(api)).length,0);
  });
});
test('Open demo has no VK samples, keys or pretend replies',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-vk-public-'));
  await withServer(environment(temp.path),async api=>{
    assert.equal((await api.raw(integrations,{channel:'vk',config},'PATCH')).status,409);
    assert.equal((await api.raw(hook,event(1))).status,404);
    assert.equal((await vkChats(api)).length,0);
    assert.equal((await api(bootstrap)).integrations.vk.enabled,false);
  });
});
test('Cashback follows final payment, enforces phone, maximum and retries, does not accrue on bonuses',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-loyalty-'));
  await withServer(environment(temp.path,'studio'),async api=>{
    await change(api,[order]);
    await patch(api,order.id,{stage:'ready',prepayment:30000},{stage:'new',prepayment:0});
    const paid=await patch(api,order.id,{prepayment:90000},{prepayment:30000});
    const balance=b=>b.loyalty.balances['70000000000'].balance;
    assert.equal(balance(paid),5500);
    const id='second';
    await change(api,[{...order,id,values:{...order.values,price:20000}}]);
    const tx='/api/ops/loyalty/tx';
    const data={type:'redeem',orderId:id,amount:5000,phone:'80000000000',requestId:randomUUID()};
    assert.equal((await api.raw(tx,{...data,amount:5001})).status,409);
    assert.equal((await api.raw(tx,{...data,phone:'71111111111'})).status,409);
    assert.equal(balance(await api(tx,data)),500);
    assert.equal(balance(await api(tx,data)),500);
    assert.equal((await api.raw(tx,{...data,requestId:randomUUID(),amount:1})).status,409);
    const second=await patch(api,id,{prepayment:15000,stage:'ready'},{prepayment:0,stage:'new'});
    assert.equal(balance(second),1250);
    assert.equal(second.state.orders.find(o=>o.id===id).bonusRedeemed,5000);
  });
});
test('Expired points are spent oldest first, retained balance is never debited twice',async()=>{
  const {expire}=await import('../loyalty.mjs');
  const phone='71111111111';
  const book={rules:{expireDays:90},balances:{[phone]:{phone,balance:1200}},ledger:[
    {phone,at:'2026-03-26',amount:1000},{phone,at:'2025-11-02',amount:2000}
  ]};
  assert.equal(expire(book,Date.parse('2026-04-04')),true);
  assert.equal(book.balances[phone].balance,1000);
  assert.equal(expire(book,Date.parse('2026-04-04')),false);
});
