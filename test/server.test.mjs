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
  ...process.env,PORT:'0',HOST:'127.0.0.1',CRM_MODE:mode,CRM_REQUIRE_LOGIN:'',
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
    const request=async (endpoint,body,method=body?'POST':'GET')=>{
      const r=await fetch(url+endpoint,{method,headers:{'Content-Type':'application/json',Cookie:cookie},
        body:body?JSON.stringify(body):undefined});
      if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
      const data=await r.json();
      assert.equal(r.status,200,endpoint+' '+(data.error||''));
      return data;
    };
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
    assert.equal(result.loyalty.ledger.filter(r=>r.orderId===order.id).length,1);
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
