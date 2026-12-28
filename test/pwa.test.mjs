import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('PWA manifest is standalone and worker does not intercept API or cache CRM records',async()=>{
  const manifest=JSON.parse(src('manifest.webmanifest'));
  assert.equal(manifest.display,'standalone');
  assert.ok(manifest.icons.some(icon=>icon.sizes==='512x512'));
  const handlers={};let networks=0;
  vm.runInNewContext(src('service-worker.js'),{self:{location:{origin:'https://demo.test'},addEventListener:(type,fn)=>handlers[type]=fn},URL,Response,fetch:async()=>{networks++;throw Error('offline')}});
  const send=req=>{let response;handlers.fetch({request:req,respondWith:p=>response=p});return response;};
  assert.equal(send({method:'GET',mode:'cors',url:'https://demo.test/api/ops/bootstrap'}),undefined);
  assert.equal(send({method:'POST',mode:'navigate',url:'https://demo.test/'}),undefined);
  assert.equal(send({method:'GET',mode:'navigate',url:'https://demo.test/api/ops/bootstrap'}),undefined);
  const res=await send({method:'GET',mode:'navigate',url:'https://demo.test/'});
  assert.equal(networks,1);assert.equal(res.status,503);assert.equal(res.headers.get('cache-control'),'no-store');assert.match(await res.text(),/Нет подключения/);
});
