import {randomUUID} from 'node:crypto';
import {equalSecret} from './messenger-inbox.mjs';
const fail=(message,status=422)=>{throw Object.assign(Error(message),{status})};
const providerHost=host=>/(^|\.)(megapbx\.ru|megafon\.ru)$/.test(host);
export function endpoint(value){
  let u;try{u=new URL(String(value).includes('://')?value:'https://'+value)}catch{fail('Введите HTTPS-адрес API из кабинета МегаФона.');}
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!providerHost(u.hostname)||u.port)fail('Введите официальный HTTPS-адрес API ВАТС МегаФона из кабинета.');
  if(u.pathname==='/')u.pathname='/sys/crm_api.wcgp';
  return u.href;
}
export function settings(old={},fields={}){
  const cfg={...old,enabled:!!fields.enabled};
  if(fields.vatsDomain!==undefined)cfg.vatsDomain=String(fields.vatsDomain).trim();
  if(fields.crmToken)cfg.crmToken=String(fields.crmToken).trim();
  if(fields.callbackToken)cfg.callbackToken=String(fields.callbackToken).trim();
  if(cfg.enabled){cfg.vatsDomain=endpoint(cfg.vatsDomain);if(!cfg.crmToken||String(cfg.callbackToken||'').length<12)fail('Нужны ключ АТС и отдельный секрет для входящих уведомлений от 12 символов.');}
  return cfg;
}
export async function call(cfg,cmd,body={},fetcher=fetch){
  if(!cfg.enabled||!cfg.crmToken)fail('Сначала подключите виртуальную АТС.');
  const r=await fetcher(endpoint(cfg.vatsDomain),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cmd,token:cfg.crmToken,...body}),redirect:'error',signal:AbortSignal.timeout(15000)});
  const raw=await r.text();let j;try{j=JSON.parse(raw)}catch{j=null}
  if(!r.ok||j?.error||j?.success===false)fail('МегаФон: запрос '+cmd+' не подтверждён (HTTP '+r.status+').',502);
  if(cmd==='accounts'&&!Array.isArray(j))fail('МегаФон не вернул список внутренних номеров.',502);
  return j;
}
export function authenticate(cfg,body,header){
  if(!cfg.enabled||!cfg.callbackToken)fail('Вебхук ВАТС не подключён.',404);
  if(!equalSecret(cfg.callbackToken,body.crm_token||body.token||String(header||'').replace(/^Bearer\s+/i,'')))fail('Неверный ключ входящих уведомлений ВАТС.',403);
}
export const phoneKey=value=>{let p=String(value||'').replace(/\D/g,'');if(p.length===11&&p.startsWith('8'))p='7'+p.slice(1);return /^\d{7,15}$/.test(p)?p:''};
export function recordingURL(value,cfg){
  try{const u=new URL(String(value||''));if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(providerHost(u.hostname)||u.hostname===new URL(endpoint(cfg.vatsDomain)).hostname))return u.href}catch{}return '';
}
export async function recording(cfg,url,fetcher=fetch){
  const safe=recordingURL(url,cfg);if(!safe)fail('Адрес записи не соответствует АТС.',404);
  const r=await fetcher(safe,{redirect:'error',headers:{'User-Agent':'DetailingCRM/1.0'},signal:AbortSignal.timeout(20000)});
  const mime=(r.headers.get('content-type')||'').split(';')[0];
  if(!r.ok||!r.body||(!mime.startsWith('audio/')&&mime!=='application/octet-stream')||Number(r.headers.get('content-length'))>30_000_000)fail('Запись недоступна на сервере АТС.',404);
  const chunks=[];let size=0;for await(const chunk of r.body){size+=chunk.length;if(size>30_000_000)fail('Запись превышает лимит загрузки, скачайте её из кабинета АТС.',413);chunks.push(chunk)}
  return {buffer:Buffer.concat(chunks),mime:mime.startsWith('audio/')?mime:'audio/mpeg'};
}
export function ingestHistory(store,body,commit,now=new Date().toISOString()){
  if(body.cmd!=='history')return null;
  const callid=String(body.callid||'').slice(0,200),p=phoneKey(body.phone);
  if(!callid||!p||!['in','out'].includes(String(body.type).toLowerCase()))return null;
  const cfg=store.integrations.megafon;
  const id='megafon:'+new URL(endpoint(cfg.vatsDomain)).hostname+':'+callid;
  const old=store.calls.find(c=>c.providerCallId===id);
  const orders=[...store.crmState.orders];
  let lastNumber=store.lastNumber??Math.max(0,...orders.map(o=>o.number||0));
  const direction=String(body.type).toLowerCase(),providerStatus=String(body.status||'Unknown'),status=providerStatus.toLowerCase()==='success'?'answered':'missed';
  const ext=String(body.ext||body.user||'');
  const matching=orders.filter(o=>phoneKey(o.clientPhone)===p);
  const active=matching.find(o=>o.stage!=='ready'),prior=matching[0];
  const client=store.crmState.clients.find(c=>phoneKey(c.phone)===p);
  let orderId=old?.orderId||active?.id||'';
  const clientName=old?.clientName||active?.clientName||prior?.clientName||client?.name||'+'+p;
  if(!orderId&&direction==='in'){
    orderId='RD-'+randomUUID();orders.unshift({id:orderId,number:++lastNumber,version:1,source:'Звонок МегаФон',stage:'new',clientName,clientPhone:'+'+p,carModel:'Входящий звонок',masterName:'Не назначен',services:['Уточнить услуги'],price:0,prepayment:0,bonusRedeemed:0,payments:[],filmMeters:0,filmWasteMeters:0,masterPct:30,consumablesCost:0,rollId:'',defects:{},createdAt:now,updatedAt:now,notes:'Входящий звонок МегаФон'});
  }
  const dur=Number(body.duration);const durationSec=Number.isFinite(dur)&&dur>=0?Math.floor(dur):0;
  const mgr=store.staff.find(u=>u.ext===ext);
  const call={...old,id:old?.id||'call-'+randomUUID(),providerCallId:id,direction,status,providerStatus,phone:'+'+p,clientName,carHint:old?.carHint||active?.carModel||prior?.carModel||'',orderId,managerName:mgr?.name||(ext?'Оператор '+ext:'Не указан'),ext,durationSec,recordingUrl:recordingURL(body.link,cfg)||old?.recordingUrl||'',at:old?.at||now,note:status==='answered'?'Запись разговора ВАТС':'Вызов не состоялся: '+providerStatus};
  if(old&&JSON.stringify(old)===JSON.stringify(call))return old;
  const calls=[call,...store.calls.filter(c=>c!==old)].sort((a,b)=>(b.at||'').localeCompare(a.at||''));
  const next={...store,calls,lastNumber,crmState:{...store.crmState,orders}};
  commit(next);store.calls=calls;store.lastNumber=lastNumber;store.crmState=next.crmState;
  return call;
}
