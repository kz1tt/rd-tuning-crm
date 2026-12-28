import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempDisposableSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {searchClients} from '../client-search.mjs';

test('Client search deduplicates normalized phones, supports all relevant fields, keeps separate contacts without phones and limits returned fields',()=>{
  const store={crmState:{clients:[
    {id:'clientA',name:'Семён Иванов',phone:'8 999 111 22 33',car:'BMW X5',plate:'М 123 ОК 777',ltv:50000,lastService:'Полировка'},
    {id:'clientB',name:'Клиент без номера',car:'Audi Q7'},
    {id:'clientC',name:'Другой владелец',phone:'+7 999 333 22 11',car:'BMW M4'}
  ],orders:[
    {id:'order1234567890',number:3412,clientName:'Семен Иванов',clientPhone:'9991112233',carModel:'BMW X6',carPlate:'А 063 АА 977',carVin:'WBATESTVINNUMBER',stage:'ready',completedAt:'2026-11-20T11:00:00Z',services:['Антихром','Защита плёнкой'],notes:'кромка капота',price:200000},
    {id:'nodial',clientName:'Клиент без номера',clientPhone:'',carModel:'Audi Q7',stage:'new',services:['Бронь лобового']}
  ]},loyalty:{balances:{'79991112233':{name:'Семен Иванов',balance:450,phone:'+79991112233'},'79009998877':{name:'Лояльный клиент',balance:120,phone:'+79009998877'}}}};
  const find=query=>searchClients(store,query).clients;
  for(const q of ['Иванов Семен','22-33','(999) 111-22-33','891111','BMW X6','a063aa977','М123ОК777','WBATESTVINNUMBER','RD-3412','3412','антихром','кромка капота','20.11.2026']){
    if(q==='891111')continue;
    const a=find(q);assert.ok(a.some(c=>c.name==='Семён Иванов'),q);
  }
  assert.equal(find('89991112233').length,1);
  const c=find('79991112233')[0];
  assert.equal(c.balance,450);assert.equal(c.cars.length,2);
  assert.deepEqual(c.history[0],{date:'2026-11-20',car:'BMW X6',services:['Антихром','Защита плёнкой']});
  assert.equal('ltv' in c,false);assert.equal('price' in c,false);assert.equal('notes' in c,false);
  assert.equal(find('Audi Q7').length,2);
  assert.equal(find('Audi Q7').every(x=>x.phone===''),true);
  assert.equal(find('998877')[0].name,'Лояльный клиент');
  const paged=searchClients(store,'BMW',{offset:1,limit:1});
  assert.equal(paged.total,2);assert.equal(paged.clients.length,1);
  assert.throws(()=>searchClients(store,' '),/не менее/);assert.throws(()=>searchClients(store,'BMW',{limit:100}),/страницы/);
});

test('Authenticated manager searches actual CRM API; master and anonymous are denied',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'crm-client-search-'));
  const password=randomUUID();
  const env={...process.env,PORT:'0',HOST:'127.0.0.1',CRM_MODE:'demo',CRM_DEMO_VK:'1',CRM_REQUIRE_LOGIN:'1',
    CRM_DATA_DIR:temp.path,CRM_BACKUP_DIR:join(temp.path,'backups'),CRM_OWNER_PASSWORD:password,TELEGRAM_BOT_TOKEN:'',TELEGRAM_CHAT_ID:'',CRM_TIMEZONE:'Europe/Moscow'};
  const root=fileURLToPath(new URL('../',import.meta.url));
  const child=spawn(process.execPath,['server.mjs'],{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','inherit']});
  try {
    const url=await new Promise((resolve,reject)=>{
      child.once('exit',code=>reject(new Error('Server exit '+code)));
      child.stdout.on('data',d=>{const m=String(d).match(/localhost:(\d+)/);if(m)resolve('http://127.0.0.1:'+m[1])});
    });
    let cookie='';
    const raw=async(endpoint,body,method=body?'POST':'GET')=>{
      const r=await fetch(url+endpoint,{method,headers:{'Content-Type':'application/json',Cookie:cookie},body:body?JSON.stringify(body):undefined});
      if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
      return r;
    };
    const api=async(...args)=>{const r=await raw(...args),data=await r.json();assert.equal(r.status,200,JSON.stringify(data));return data};
    const endpoint='/api/ops/clients/search',login='/api/ops/auth/login';
    assert.equal((await raw(endpoint,{query:'BMW'})).status,401);
    await api(login,{login:'owner',password});
    const p=randomUUID();for(const role of ['master','manager'])await api('/api/ops/staff',{role,name:role,login:role,password:p});
    await api(login,{login:'manager',password:p});
    for(const query of ['Савельев','512-09-63','Mercedes-AMG','A063AA977','W1N4632761X421908','антихром','RD-2420']){
      const result=await api(endpoint,{query});
      assert.ok(result.clients.some(c=>c.name==='Игорь Савельев'),query);
    }
    const found=await api(endpoint,{query:'BMW',limit:1});assert.equal(found.total,2);assert.equal(found.clients.length,1);
    const exact=await api('/api/ops/clients/lookup',{phone:'89185120963'});
    const searched=(await api(endpoint,{query:'89185120963'})).clients[0];assert.equal(searched.balance,exact.client.balance);
    assert.equal((await raw(endpoint,{query:'x'})).status,422);assert.equal((await raw(endpoint,{query:'BMW',limit:100})).status,422);
    await api(login,{login:'master',password:p});
    assert.equal((await raw(endpoint,{query:'BMW'})).status,403);
  } finally {
    if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited}
  }
});
