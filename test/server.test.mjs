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
const thread=(api,id,query='')=>api('/api/ops/chats/'+encodeURIComponent(id)+'/thread'+query);
const vkChats=async(api)=>Promise.all((await api(bootstrap)).chats.filter(c=>c.channel==='vk').map(c=>thread(api,c.id).then(result=>result.chat)));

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
    const voice=event(8,43,'');
    const audioUrl='https://vkuseraudio.net/test.mp3';
    voice.object.message.attachments=[{type:'audio_message',audio_message:{link_mp3:audioUrl,link_ogg:'https://vkuseraudio.net/test.ogg',duration:5}}];
    await incoming(voice);await incoming(voice);
    const vc=(await vkChats(api)).find(c=>c.externalChatId==='43');
    assert.equal(vc.messages.length,2);
    assert.deepEqual(vc.messages[1].attachments,[{type:'audio',url:audioUrl,name:'Голосовое ВК'}]);
    assert.equal(vc.messages[1].text,'');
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
    const manual=()=>api('/api/ops/chats/'+chat.id+'/deal',{price:10000,carModel:'BMW',services:['PPF'],filmMeters:7.2});
    const pair=await Promise.all([manual(),manual()]);
    assert.equal(pair[0].orderId,pair[1].orderId);
    assert.equal((await leadList(api)).length,4);
    const quotedOrder=(await leadList(api)).find(o=>o.id===pair[0].orderId);
    assert.deepEqual([quotedOrder.services,quotedOrder.price,quotedOrder.filmMeters],[['PPF'],10000,7.2]);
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
test('Open demo provides fictional multi-channel chats and archive, never sends VK messages or enables keys',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-vk-public-'));
  await withServer(environment(temp.path),async api=>{
    assert.equal((await api.raw(integrations,{channel:'vk',config},'PATCH')).status,409);
    assert.equal((await api.raw(hook,event(1))).status,404);
    const data=await api(bootstrap);
    assert.equal(data.demoPreview,true);
    assert.equal(data.chats.length,100);
    assert.ok(data.archivedCount>0);
    for(const channel of ['vk','avito','max','whatsapp'])assert.ok(data.chats.some(c=>c.channel===channel));
    const vkSample=data.chats.find(c=>c.channel==='vk');
    assert.equal(vkSample.demoSample,true);assert.ok(!vkSample.vkGroupId);
    assert.equal(data.integrations.vk.enabled,false);
    const reply=await api('/api/ops/chats/'+vkSample.id+'/reply',{text:'Только в демо',requestId:'sample-reply'});
    assert.equal(reply.delivery.live,false);assert.equal(reply.message.status,'saved');
    assert.equal((await thread(api,vkSample.id)).chat.messages.at(-1).text,'Только в демо');
    const archive=await api('/api/ops/chats/list?scope=archive');assert.ok(archive.total>0);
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

test('Direct WhatsApp verifies token, signed batched callbacks, deduplicates leads, sends via Graph and protects secrets',async()=>{
  const {createHmac}=await import('node:crypto');
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-wa-'));
  const env={...environment(temp.path,'studio'),NODE_OPTIONS:'--import=./test/mock-whatsapp.mjs'};
  const config={enabled:true,phoneId:'12345',wabaId:'11111',token:'synthetic-wa-token',appSecret:'synthetic-only-wa-app-secret',verifyToken:'synthetic-only-wa-verify-token'};
  const hook='/api/webhooks/whatsapp';
  const body=(messages=[],statuses=[],phoneId=config.phoneId)=>({object:'whatsapp_business_account',entry:[{id:config.wabaId,changes:[{field:'messages',value:{metadata:{phone_number_id:phoneId},contacts:[{wa_id:'70000000001',profile:{name:'Тест Ватсап'}}],messages,statuses}}]}]});
  const message=(id,type='text',timestamp=Math.floor(Date.now()/1000))=>({id,from:'70000000001',timestamp,type,...(type==='image'?{image:{id:'98765',caption:'Фото'}}:{text:{body:'Тестовое сообщение'}})});
  let first;
  const signed=async(url,payload,secret=config.appSecret)=>{const raw=JSON.stringify(payload);return fetch(url+hook,{method:'POST',headers:{'Content-Type':'application/json','X-Hub-Signature-256':'sha256='+createHmac('sha256',secret).update(raw).digest('hex')},body:raw})};
  await withServer(env,async(api,url)=>{
    assert.equal((await signed(url,body([message('m1')]))).status,404);
    const save=await api(integrations,{channel:'whatsapp',config},'PATCH');
    for(const secret of [config.token,config.appSecret,config.verifyToken])assert.ok(!JSON.stringify(save).includes(secret));
    assert.equal((await fetch(url+hook+'?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123')).status,403);
    assert.equal(await (await fetch(url+hook+'?hub.mode=subscribe&hub.verify_token='+config.verifyToken+'&hub.challenge=123')).text(),'123');
    const checked=await api(integrations+'/whatsapp/check',{});
    assert.equal(checked.integrations.whatsapp.templates.length,1);
    assert.equal((await signed(url,body([message('m1')]),'wrong')).status,403);
    assert.equal((await signed(url,body([message('m1')],[],'999'))).status,200);
    assert.equal((await api(state)).state.orders.length,0);
    const incoming=body([message('m1'),message('m2','image')]);
    assert.equal((await signed(url,incoming)).status,200);
    assert.equal((await signed(url,incoming)).status,200);
    const chats=(await api(bootstrap)).chats;assert.equal(chats.length,1);const c=chats[0];assert.equal(c.messages.length,1);assert.equal(c.totalMessages,2);first=c;
    assert.equal((await api(state)).state.orders.length,1);
    const image=await api.raw('/api/ops/wa-media/98765');assert.equal(image.status,200);assert.equal(image.headers.get('content-type'),'image/png');assert.equal((await image.arrayBuffer()).byteLength,8);
    assert.equal((await api.raw('/api/ops/wa-media/99999')).status,404);
    const reply='/api/ops/chats/'+c.id+'/reply',requestId=randomUUID();
    const sent=await api(reply,{text:'Здравствуйте',requestId});assert.equal(sent.delivery.live,true);
    assert.equal((await api(reply,{text:'Здравствуйте',requestId})).message.id,sent.message.id);
    assert.equal((await api.raw(reply,{text:'reject'})).status,502);
    const photo=await api(reply,{text:'Фото',images:[{dataUrl:order.values.photos[0].src}]});assert.equal(photo.delivery.live,true);
    assert.equal((await signed(url,body([],[{id:sent.message.externalId,status:'read'}]))).status,200);
    assert.equal((await signed(url,body([],[{id:sent.message.externalId,status:'delivered'}]))).status,200);
    assert.equal((await thread(api,c.id)).chat.messages.find(m=>m.id===sent.message.id).status,'read');
    assert.equal((await api(reply,{text:'ignored',asTemplate:true,templateId:'ready|ru'})).message.text,'Авто готово.');
    assert.equal((await api.raw(reply,{text:'test',asTemplate:true,templateId:'invalid'})).status,422);
    const pw=randomUUID();await api('/api/ops/staff',{role:'master',name:'master',login:'master',password:pw});await api(login,{login:'master',password:pw});
    assert.equal((await api(bootstrap)).chats.length,0);assert.equal((await api.raw(reply,{text:'test'})).status,403);
    assert.equal((await api.raw(integrations+'/whatsapp/check',{})).status,403);
    assert.equal((await api.raw('/api/ops/wa-media/98765')).status,403);
  });
  await withServer(env,async(api,url)=>{
    assert.equal((await signed(url,body([message('m1'),message('m2','image')]))).status,200);
    assert.equal((await api(state)).state.orders.length,1);
    assert.equal((await thread(api,first.id)).chat.messages.filter(m=>m.dir==='in').length,2);
    await patch(api,first.orderId,{stage:'ready'},{stage:'new'});
    assert.equal((await signed(url,body([message('m3')]))).status,200);
    assert.equal((await api(state)).state.orders.length,2);
    await signed(url,body([{...message('older','text',Math.floor(Date.now()/1000)-90000),from:'70000000002'}]));
    const oldChat=(await api(bootstrap)).chats.find(c=>c.externalChatId==='70000000002');
    assert.equal((await api.raw('/api/ops/chats/'+oldChat.id+'/reply',{text:'too late'})).status,409);
    await api(integrations,{channel:'whatsapp',config:{forget:true}},'PATCH');
    assert.equal((await api(bootstrap)).integrations.whatsapp.hasKey,false);
    assert.equal((await signed(url,body([message('m4')]))).status,404);
  });
});

test('Avito Swagger: secure callback, paginated list, archived history, sending and deduplication',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-avito-'));
  const env={...environment(temp.path,'studio'),NODE_OPTIONS:'--import=./test/mock-channels.mjs',RENDER_EXTERNAL_URL:'https://crm.example.test'};
  const cfg={enabled:true,clientId:'test-client',clientSecret:'synthetic-secret',userId:'123'};
  const cfgPath=integrations+'/avito/sync';
  const event=(message,chat='new',author=456,type='text',user=123)=>({id:'webhook-'+message,payload:{type:'message',value:{id:message,chat_id:chat,chat_type:'u2i',author_id:author,user_id:user,created:Math.floor(Date.now()/1000),type,content:{text:'Тест'}}}});
  await withServer(env,async(api,url)=>{
    await api(integrations,{channel:'avito',config:cfg},'PATCH');
    const first=await api(cfgPath,{});assert.equal(first.imported,235);assert.equal(first.webhookSubscribed,true);assert.equal(first.total,235);assert.equal(first.complete,true);
    const second=await api(cfgPath,{});assert.equal(second.imported,0);assert.equal(second.total,235);
    const secretURL=new URL(readFileSync(join(env.CRM_DATA_DIR,'test-avito-callback.txt'),'utf8'));
    const webhook=secretURL.pathname+secretURL.search;
    assert.equal((await api.raw('/api/webhooks/avito',event('m1'))).status,403);
    await api(webhook,{});assert.equal((await api(state)).state.orders.length,0);
    await api(webhook,event('m1'));await api(webhook,event('m1'));await api(webhook,event('m2'));
    await api(webhook,event('echo','another',123));await api(webhook,event('sys','systemchat',456,'system'));await api(webhook,event('wrong','wronguser',456,'text',999));
    const current=(await api(bootstrap)).chats.find(c=>c.externalChatId==='new');
    assert.equal(current.messages.length,1);assert.equal(current.totalMessages,2);assert.equal((await api(state)).state.orders.length,1);
    const history='/api/ops/chats/'+current.id+'/history';
    const a=await api(history+'?offset=0');assert.equal(a.nextOffset,100);assert.equal(a.chat.messages.length,50);assert.equal(a.chat.totalMessages,102);
    const b=await api(history+'?offset=100');assert.equal(b.nextOffset,null);assert.equal(b.chat.messages.length,50);assert.equal(b.chat.totalMessages,112);
    await api(history+'?offset=0');assert.equal((await api(bootstrap)).chats.find(c=>c.id===current.id).totalMessages,112);
    await api('/api/ops/chats/'+current.id+'/read',{});
    const reply='/api/ops/chats/'+current.id+'/reply',requestId=randomUUID();
    const sent=await api(reply,{text:'Ответ',requestId});assert.equal(sent.delivery.live,true);
    assert.equal((await api(reply,{text:'Ответ',requestId})).message.id,sent.message.id);
    await api(webhook,event(sent.message.externalId,'new',123));
    assert.equal((await api(bootstrap)).chats.find(c=>c.id===current.id).totalMessages,113);
    assert.equal((await api.raw(reply,{text:'x'.repeat(1001)})).status,422);
    assert.equal((await api(reply,{images:[{dataUrl:order.values.photos[0].src}]})).delivery.live,true);
    const voice=event('voice1','new',456,'voice');voice.payload.value.content={voice:{voice_id:'synthetic-voice'}};await api(webhook,voice);
    const audio=await api.raw('/api/ops/avito-voice/synthetic-voice');assert.equal(audio.status,200);assert.equal((await audio.arrayBuffer()).byteLength,4);
    assert.equal((await api.raw('/api/ops/avito-voice/unknown')).status,404);
    assert.equal((await api(state)).state.orders.length,1);
  });
});
test('MAX: only actual direct inbound events, deduplication, user_id replies, photo token and error bodies',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-max-'));
  const env={...environment(temp.path,'studio'),NODE_OPTIONS:'--import=./test/mock-channels.mjs',RENDER_EXTERNAL_URL:'https://crm.example.test'};
  const config={enabled:true,botToken:'synthetic-max-token'};
  await withServer(env,async(api,url)=>{
    const setup=await api(integrations,{channel:'max',config},'PATCH');
    const secret=setup.integrations.max.webhookSecret;
    assert.equal((await api(integrations+'/max/subscribe',{})).ok,true);
    const mk=(mid,more={})=>({update_type:'message_created',timestamp:Date.now(),message:{sender:{user_id:777,first_name:'Test',last_name:'Client',is_bot:false},recipient:{user_id:555,chat_type:'dialog'},body:{mid,text:'Запрос'},...more}});
    const hook=(body,sec=secret)=>fetch(url+'/api/webhooks/max',{method:'POST',headers:{'Content-Type':'application/json','X-Max-Bot-Api-Secret':sec},body:JSON.stringify(body)});
    assert.equal((await hook(mk('1'),'wrong')).status,403);
    await hook({update_type:'bot_started'});await hook(mk('own',{sender:{user_id:555,is_bot:true}}));await hook(mk('group',{recipient:{chat_id:333,chat_type:'chat'}}));
    assert.equal((await api(state)).state.orders.length,0);
    await hook(mk('1'));await hook(mk('1'));await hook(mk('2'));
    const c=(await api(bootstrap)).chats.find(c=>c.channel==='max');assert.equal(c.messages.length,1);assert.equal(c.totalMessages,2);assert.equal(c.maxPeerType,'user_id');assert.equal(c.clientName,'Test Client');assert.equal((await api(state)).state.orders.length,1);
    const reply='/api/ops/chats/'+c.id+'/reply';assert.equal((await api(reply,{text:'Ответ'})).delivery.live,true);
    assert.equal((await api(reply,{text:'Фото',images:[{dataUrl:order.values.photos[0].src}]})).delivery.live,true);
    assert.equal((await api.raw(reply,{text:'reject'})).status,502);
    assert.equal((await api(bootstrap)).chats.find(x=>x.id===c.id).totalMessages,4);
  });
});
test('Megafon: official JSON request, authenticated callid history, >80 calls survive restart, recording access',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-mega-'));
  const env={...environment(temp.path,'studio'),NODE_OPTIONS:'--import=./test/mock-channels.mjs'};
  const config={enabled:true,vatsDomain:'https://qa.megapbx.ru/sys/crm_api.wcgp',crmToken:'synthetic-mega-api-token',callbackToken:'synthetic-mega-callback-token'};
  const event=(id,extra={})=>({cmd:'history',token:config.callbackToken,callid:'test-'+id,type:'in',phone:'+70000000001',ext:'100',duration:'60',status:'Success',link:'https://qa.megapbx.ru/recording.mp3',...extra});
  const webhook='/api/webhooks/megafon';let savedId;
  await withServer(env,async(api,url)=>{
    await api(integrations,{channel:'megafon',config},'PATCH');
    assert.equal((await api(integrations+'/megafon/check',{})).accounts[0].ext,'100');
    assert.equal((await api.raw(webhook,event(1,{token:'wrong'}))).status,403);
    assert.equal((await api('/api/ops/calls/make',{phone:'+70000000001'})).dispatch.live,true);
    assert.equal((await api(bootstrap)).calls.length,0); // click-to-call isn't a completed conversation
    for(let i=0;i<85;i++)await api(webhook,event(i));
    await api(webhook,event(1));assert.equal((await api(bootstrap)).calls.length,85);assert.equal((await api(state)).state.orders.length,1);
    const calls=(await api(bootstrap)).calls;assert.equal(calls[0].durationSec,60);assert.equal(calls[0].recordingUrl,true);assert.ok(!JSON.stringify(calls).includes('https://qa.megapbx.ru/recording.mp3'));savedId=calls[0].id;
    await api(webhook,event(86,{duration:'0',status:'Busy',link:'http://127.0.0.1/secret'}));
    const missed=(await api(bootstrap)).calls.find(c=>c.providerStatus==='Busy');assert.equal(missed.status,'missed');assert.equal(missed.recordingUrl,false);
    const audio=await api.raw('/api/ops/calls/'+savedId+'/audio?download=1');assert.equal(audio.status,200);assert.equal((await audio.arrayBuffer()).byteLength,4);assert.match(audio.headers.get('content-disposition'),/attachment/);
    const pw=randomUUID();await api('/api/ops/staff',{role:'master',name:'master',login:'master',password:pw});await api(login,{login:'master',password:pw});assert.equal((await api(bootstrap)).calls.length,0);assert.equal((await api.raw('/api/ops/calls/'+savedId+'/audio')).status,403);
  });
  await withServer(env,async(api)=>{assert.equal((await api(bootstrap)).calls.length,86);assert.ok((await api(bootstrap)).calls.some(c=>c.id===savedId));});
});


test('Private media routes do not leak other orders or chat attachments to a master',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-media-roles-'));
  await withServer(environment(temp.path,'studio'),async(api,url)=>{
    const pw=randomUUID();await api('/api/ops/staff',{role:'master',name:'Master A',login:'m-a',password:pw});
    const created=await change(api,[{...order,id:'a',values:{...order.values,masterName:'Master A'}},{...order,id:'b',values:{...order.values,masterName:'Other'}}]);
    const a=created.state.orders.find(o=>o.id==='a').photos[0].src,b=created.state.orders.find(o=>o.id==='b').photos[0].src;
    assert.equal((await fetch(url+a)).status,401);
    await api(login,{login:'m-a',password:pw});assert.equal((await api.raw(a)).status,200);assert.equal((await api.raw(b)).status,403);
  });
});

test('Telegram callback rejects missing secret, unknown users, groups and edited messages',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-tg-secure-'));
  const env={...environment(temp.path,'studio'),TELEGRAM_BOT_TOKEN:'test-only-not-real',TELEGRAM_CHAT_ID:'123',TELEGRAM_WEBHOOK_SECRET:'synthetic-secret-telegram'};
  await withServer(env,async(api,url)=>{
    const post=async(body,secret)=>fetch(url+'/api/tg-webhook',{method:'POST',headers:{'Content-Type':'application/json',...(secret?{'X-Telegram-Bot-Api-Secret-Token':secret}:{})},body:JSON.stringify(body)});
    const event={message:{from:{id:123},chat:{id:123,type:'private'},text:'test'}};
    assert.equal((await post(event)).status,403);
    assert.equal((await post({message:{...event.message,from:{id:999},chat:{id:999,type:'private'}}},env.TELEGRAM_WEBHOOK_SECRET)).status,200);
    assert.equal((await post({message:{...event.message,chat:{id:123,type:'group'}}},env.TELEGRAM_WEBHOOK_SECRET)).status,200);
    assert.equal((await post({edited_message:event.message},env.TELEGRAM_WEBHOOK_SECRET)).status,200);
    assert.equal((await api(state)).state.orders.length,0);
    assert.equal((await(await fetch(url+'/api/config')).json()).tgChat,'');
  });
});
test('Public PWA entrypoint and worker are served from root without serving source secrets',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-pwa-'));
  await withServer(environment(temp.path),async(api)=>{
    const manifest=await api.raw('/manifest.webmanifest');assert.equal(manifest.status,200);assert.equal((await manifest.json()).display,'standalone');
    const sw=await api.raw('/service-worker.js');assert.equal(sw.status,200);assert.match(sw.headers.get('content-type'),/javascript/);
    assert.match(await sw.text(),/Do not cache authenticated pages/);assert.equal((await api.raw('/pwa.js')).status,200);
    assert.equal((await api.raw('/ops-store.mjs')).status,404);
  });
});
test('Manager can look up an exact phone and link the existing inquiry without changing another customer',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-manager-client-lookup-'));
  const env=vkEnv(temp.path);
  await withServer(env,async api=>{
    await api(login,{login:'owner',password:env.CRM_OWNER_PASSWORD});
    await connect(api,config);await api.raw(hook,event(1,42));
    const password=randomUUID();for(const role of ['manager','master'])await api('/api/ops/staff',{role,name:role,login:role,password});
    await api(login,{login:'manager',password});
    const endpoint='/api/ops/clients/lookup';
    const result=await api(endpoint,{phone:'8 (918) 512-09-63'});assert.equal(result.found,true);assert.equal(result.client.name,'Игорь Савельев');
    assert.equal(result.client.balance,(await api(bootstrap)).loyalty.balances['79185120963'].balance);
    assert.equal('ltv' in result.client,false);
    assert.equal((await api(endpoint,{phone:'+7 999 000 00 01'})).found,false);
    assert.equal((await api.raw(endpoint,{phone:'123'})).status,422);
    const [chat]=await vkChats(api),link='/api/ops/chats/'+encodeURIComponent(chat.id)+'/link-client';
    await api(link,{phone:'89185120963'});
    assert.equal((await vkChats(api))[0].crmClientName,'Игорь Савельев');
    const lead=(await leadList(api))[0];assert.equal(lead.id,chat.orderId);assert.equal(lead.clientName,'Игорь Савельев');assert.equal(lead.clientPhone,result.client.phone);
    assert.equal((await api.raw(link,{phone:'89187714090'})).status,409);
    await api(login,{login:'master',password});assert.equal((await api.raw(endpoint,{phone:'89185120963'})).status,403);
  });
});
test('Manager workflow saves notes and reminders, fresh incoming retains them, stats owner only',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-manager-workflow-'));
  const env=vkEnv(temp.path);
  await withServer(env,async api=>{
    await api(login,{login:'owner',password:env.CRM_OWNER_PASSWORD});
    await connect(api,config);await api.raw(hook,event(1,42));
    const password=randomUUID();
    await api('/api/ops/staff',{role:'manager',name:'Менеджер QA',login:'manager',password});
    const [chat]=await vkChats(api),workflow='/api/ops/chats/'+encodeURIComponent(chat.id)+'/workflow';
    await api(login,{login:'manager',password});
    const reminder=new Date(Date.now()+3600000).toISOString();
    const update=await api(workflow,{internalNote:'Не отправлять клиенту',remindAt:reminder},'PATCH');
    assert.equal(update.chat.internalNote,'Не отправлять клиенту');
    assert.equal(update.chat.remindAt,reminder);
    assert.ok(!update.chat.messages.some(m=>m.text==='Не отправлять клиенту'));
    assert.equal((await api.raw('/api/ops/manager-stats')).status,403);
    await api.raw(hook,event(2,42));
    const [reopened]=await vkChats(api);assert.equal(reopened.unread,2);
    assert.equal(reopened.internalNote,'Не отправлять клиенту');
    await api(login,{login:'owner',password:env.CRM_OWNER_PASSWORD});
    const stats=await api('/api/ops/manager-stats');assert.ok(stats.rows.some(r=>r.name==='Менеджер QA'));
    assert.equal((await api.raw('/api/ops/manager-stats?from=bad')).status,422);
  });
});

test('SQLite migrates legacy chat JSON, returns only 100 previews, pages archived histories, reactivates on real VK callback and restores complete backup',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-chat-archive-'));
  const env=vkEnv(join(temp.path,'one'));
  await withServer(env,async api=>{
    await api(login,{login:'owner',password:env.CRM_OWNER_PASSWORD});
    await connect(api,{...config,autoLead:false});
  });
  const {DatabaseSync}=await import('node:sqlite');
  const file=join(env.CRM_DATA_DIR,'studio.sqlite');
  const now=Date.now()-3_600_000;
  const iso=n=>new Date(now+n).toISOString();
  // Simulate the real v1 schema with chats embedded in the studio root.
  {
    const sql=new DatabaseSync(file);
    const rootRow=sql.prepare('SELECT document FROM studio WHERE id=1').get();
    const meta=JSON.parse(rootRow.document);
    meta.chats=Array.from({length:135},(_,i)=>({id:i===0?'vk-123-42':'legacy-'+i,
      channel:'vk',vkGroupId:123,externalChatId:String(i===0?42:1000+i),clientName:i===0?'Ёлкин Архив':'Клиент '+i,
      clientPhone:i===0?'+7 999 123-45-67':'',orderId:i===0?'RD-old':'',pastOrders:i===0?['RD-past']:[],
      updatedAt:iso(i*10_000),remindAt:i===0?iso(-1_000_000):null,unread:i===0?3:0,
      messages:Array.from({length:i===0?125:1},(_,j)=>({id:'m-'+i+'-'+j,dir:'in',sender:'Тест',at:iso(i*10_000+j),text:i===0&&j===0?'Архивная уникальная фраза':'Сообщение '+j}))}));
    sql.prepare('UPDATE studio SET document=? WHERE id=1').run(JSON.stringify(meta));
    sql.exec('DROP TABLE crm_chat_messages;DROP TABLE crm_chats;PRAGMA user_version=1');
    sql.close();
  }
  let archivedId;
  await withServer(env,async api=>{
    await api(login,{login:'owner',password:env.CRM_OWNER_PASSWORD});
    const all=await api(bootstrap);
    assert.equal(all.chats.length,100);assert.equal(all.inboxCount,100);assert.equal(all.archivedCount,35);
    assert.ok(all.chats.every(c=>c.messages.length===1));assert.equal(all.unreadCount,3);
    assert.equal(all.dueReminders.length,1);assert.equal(all.reminderCount,1);
    const noChange=await api(bootstrap+'?rev='+all.rev);assert.ok(noChange.unchanged);assert.equal(noChange.dueReminders.length,1);
    assert.equal(all.waitingCount,100);assert.equal(all.channelCounts.vk,100);
    const firstPage=await api('/api/ops/chats/list?scope=archive&limit=10');
    assert.equal(firstPage.chats.length,10);assert.equal(firstPage.total,35);
    const lastPage=await api('/api/ops/chats/list?scope=archive&offset=30&limit=10');assert.equal(lastPage.chats.length,5);
    const search=await api('/api/ops/chats/list?scope=archive&q='+encodeURIComponent('елкин'));
    assert.equal(search.total,1);const c=search.chats[0];archivedId=c.id;
    assert.equal(c.totalMessages,125);assert.equal(c.messages[0].text,'Сообщение 124');
    assert.equal((await api('/api/ops/chats/list?scope=archive&q='+encodeURIComponent('уникальная фраза'))).total,1);
    assert.equal((await api('/api/ops/chats/list?scope=all&orderId=RD-past')).total,1);
    assert.equal((await api('/api/ops/chats/list?scope=all&phone=89991234567')).total,1);
    const latest=await thread(api,c.id);assert.equal(latest.total,125);assert.equal(latest.nextOffset,50);
    assert.equal(latest.chat.messages[0].text,'Сообщение 75');assert.equal(latest.chat.messages.at(-1).text,'Сообщение 124');
    const older=await thread(api,c.id,'?offset=50');assert.equal(older.nextOffset,100);
    assert.equal(older.chat.messages.at(-1).text,'Сообщение 74');const oldest=await thread(api,c.id,'?offset=100');
    assert.equal(oldest.nextOffset,null);assert.equal(oldest.chat.messages.length,25);assert.equal(oldest.chat.messages[0].text,'Архивная уникальная фраза');
    assert.equal((await api.raw('/api/ops/chats/list?scope=archive&limit=1000')).status,422);
    const password=randomUUID();await api('/api/ops/staff',{role:'master',name:'master',login:'master',password});
    await api(login,{login:'master',password});
    assert.equal((await api.raw('/api/ops/chats/list?scope=archive')).status,403);
    assert.equal((await api.raw('/api/ops/chats/'+c.id+'/thread')).status,403);
    assert.equal((await api(bootstrap)).archivedCount,0);
    await api(login,{login:'owner',password:env.CRM_OWNER_PASSWORD});
    // VK normalizes chat id to vk-<groupId>-<peer>.
    assert.equal(await (await api.raw(hook,event(99999,42,'Вернулся из архива'))).text(),'ok');
    const after=await api(bootstrap);
    assert.equal(after.chats.length,100);assert.equal(after.archivedCount,35);
    assert.equal(after.chats[0].id,c.id);assert.equal(after.chats[0].messages[0].text,'Вернулся из архива');
    assert.equal(after.chats[0].totalMessages,126);
    assert.equal((await api('/api/ops/chats/list?scope=archive&q='+encodeURIComponent('елкин'))).total,0);
    const backup=await api('/api/ops/backup',{});
    const data=JSON.parse(readFileSync(join(env.CRM_BACKUP_DIR,backup.file),'utf8')).data;
    assert.equal(data.chats.length,135);assert.equal(data.chats.find(x=>x.id===c.id).messages.length,126);
  });
  {
    const sql=new DatabaseSync(file);
    const document=JSON.parse(sql.prepare('SELECT document FROM studio WHERE id=1').get().document);
    assert.equal(Object.hasOwn(document,'chats'),false);
    assert.equal(sql.prepare('SELECT count(*) AS n FROM crm_chats').get().n,135);
    assert.equal(sql.prepare('SELECT count(*) AS n FROM crm_chat_messages').get().n,260);
    sql.close();
  }
  const check=async api=>{await api(login,{login:'owner',password:env.CRM_OWNER_PASSWORD});const data=await thread(api,archivedId,'?offset=100');assert.equal(data.total,126);assert.equal(data.chat.messages[0].text,'Архивная уникальная фраза');};
  await withServer(env,check);
  const filename=join(temp.path,'archive-export.json');
  execFileSync(process.execPath,['transfer.mjs','export',filename],{cwd:root,env});
  const target={...env,CRM_DATA_DIR:join(temp.path,'restored'),CRM_BACKUP_DIR:join(temp.path,'restored-backups')};
  execFileSync(process.execPath,['transfer.mjs','restore',filename],{cwd:root,env:target});
  await withServer(target,check);
});

test('CRM API rejects a second-day Porsche booking and a conflicting duration-only change',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'studio-multiday-'));
  await withServer(environment(temp.path),async api=>{
    const orders=(await api(state)).state.orders;
    const porsche=orders.find(o=>o.id==='RD-2419');
    assert.equal(porsche.spanDays,4);
    const day=new Date(Date.parse(porsche.slot.day)+86400000).toISOString().slice(0,10);
    const visit={kind:'orders',op:'add',id:'second-day',values:{
      stage:'inspect',bayId:1,slot:{day,start:600,end:720},clientName:'Test',carModel:'Audi'
    }};
    const send=cmd=>api.raw(state,{requestId:randomUUID(),changes:[cmd]},'PATCH');
    const response=await send(visit);
    assert.equal(response.status,409);
    assert.ok((await response.json()).error.includes(day));
    const extend=await send({kind:'orders',op:'patch',id:porsche.id,was:{spanDays:4},values:{spanDays:5}});
    assert.equal(extend.status,409);
    const after=(await api(state)).state.orders;
    assert.equal(after.find(o=>o.id===porsche.id).spanDays,4);
    assert.equal(after.some(o=>o.id===visit.id),false);
    visit.values.bayId=4;
    assert.ok((await change(api,[visit])).state.orders.some(o=>o.id===visit.id));
  });
});
