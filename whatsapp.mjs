// Direct Meta WhatsApp Cloud API. No intermediary, secrets stay server-side.
import {createHmac, timingSafeEqual, randomUUID} from 'node:crypto';
const VERSION='v27.0';
const fail=(message,status=422)=>{throw Object.assign(new Error(message),{status})};
const id=s=>/^\d{1,32}$/.test(String(s||''));
const phone=s=>/^\d{6,20}$/.test(String(s||''));
const imageMime=new Set(['image/jpeg','image/png']);
const same=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length>0&&x.length===y.length&&timingSafeEqual(x,y)};
export function settings(old={},fields={}){
  if(fields.forget)return {enabled:false,provider:'meta',templates:[]};
  const phoneId=String(fields.phoneId??old.phoneId??'').trim(),wabaId=String(fields.wabaId??old.wabaId??'').trim();
  const keep=old.provider==='meta'&&old.phoneId===phoneId&&old.wabaId===wabaId?old:{};
  const cfg={provider:'meta',enabled:!!fields.enabled,phoneId,wabaId,apiVersion:String(fields.apiVersion||old.apiVersion||VERSION),templates:keep.templates||[],phoneDisplay:keep.phoneDisplay||'',wabaStatus:'pending_check'};
  for(const key of ['token','appSecret','verifyToken']){
    cfg[key]=String(fields[key]||'').trim()||keep[key]||'';
    if(cfg[key].length>4096)fail('Слишком длинное значение в настройках WhatsApp.');
  }
  if(!/^v\d{1,3}\.0$/.test(cfg.apiVersion))fail('Укажите версию Graph API в формате v27.0.');
  if(cfg.enabled&&(!id(phoneId)||!id(wabaId)||!cfg.token||cfg.appSecret.length<16||cfg.verifyToken.length<12))fail('Нужны Phone Number ID, WABA ID, Access Token, App Secret и Verify Token (от 12 символов).');
  return cfg;
}
export function describe(cfg={},owner){
  const basic={enabled:cfg.provider==='meta'&&!!cfg.enabled,provider:'meta',wabaStatus:cfg.wabaStatus||'pending_check',templates:cfg.templates||[]};
  return owner?{...basic,phoneId:cfg.phoneId||'',wabaId:cfg.wabaId||'',apiVersion:cfg.apiVersion||VERSION,phoneDisplay:cfg.phoneDisplay||'',hasKey:!!cfg.token,hasAppSecret:!!cfg.appSecret,hasVerifyToken:!!cfg.verifyToken}:basic;
}
export function verify(cfg,params){
  if(!cfg?.enabled||cfg.provider!=='meta'||params.get('hub.mode')!=='subscribe'||!same(cfg.verifyToken,params.get('hub.verify_token')))fail('WhatsApp: проверка адреса не пройдена.',403);
  return params.get('hub.challenge')||'';
}
export function authenticate(cfg,raw,signature){
  if(!cfg?.enabled||cfg.provider!=='meta'||!cfg.appSecret)fail('WhatsApp не подключён.',404);
  const expected='sha256='+createHmac('sha256',cfg.appSecret).update(raw).digest('hex');
  if(!same(expected,signature))fail('WhatsApp: неверная подпись уведомления.',403);
}
async function graph(cfg,path,params={},body,fetcher=fetch){
  if(!cfg?.enabled||!cfg.token)fail('Сначала подключите WhatsApp.');
  const url=new URL(`https://graph.facebook.com/${cfg.apiVersion||VERSION}/${path}`);
  url.search=new URLSearchParams(params);
  let response,data;
  const multipart=body instanceof FormData;
  try{response=await fetcher(url,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+cfg.token,...(body===undefined||multipart?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:multipart?body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});data=await response.json()}catch{fail('WhatsApp: нет подтверждения Meta. Проверьте соединение и историю сообщений.',502)}
  if(!response.ok||data.error){const code=Number(data?.error?.code)||response.status;fail('WhatsApp: ошибка Meta '+code+'. Проверьте токен, номер, разрешения и статус аккаунта.',502)}
  return data;
}
function validTemplate(t){
  if(t?.status!=='APPROVED'||!t.name||!t.language||!Array.isArray(t.components))return false;
  // Only fully static text templates: no required variables, dynamic media or buttons.
  return t.components.every(c=>['BODY','FOOTER','HEADER'].includes(c.type)&&typeof c.text==='string'&&!c.text.includes('{{')&&(c.type!=='HEADER'||c.format==='TEXT'));
}
export async function check(cfg,fetcher=fetch){
  if(!id(cfg.phoneId)||!id(cfg.wabaId))fail('Проверьте ID номера и бизнес-аккаунта.');
  const numbers=await graph(cfg,`${cfg.wabaId}/phone_numbers`,{fields:'id,display_phone_number,verified_name',limit:'100'},undefined,fetcher);
  const number=numbers.data?.find(n=>String(n.id)===cfg.phoneId);
  if(!number)fail('Этот Phone Number ID не входит в указанный WABA.');
  const result=await graph(cfg,`${cfg.wabaId}/message_templates`,{fields:'name,language,status,components',limit:'100'},undefined,fetcher);
  const templates=(result.data||[]).filter(validTemplate).map(t=>({id:t.name+'|'+t.language,name:t.name,language:t.language,text:t.components.find(c=>c.type==='BODY')?.text||t.name}));
  return {phoneDisplay:String(number.display_phone_number||''),wabaStatus:'verified',templates};
}
export async function send(cfg,chat,text,images,templateId,fetcher=fetch){
  if(!id(cfg.phoneId)||chat.waPhoneId!==cfg.phoneId||!phone(chat.externalChatId))fail('Диалог не относится к подключённому номеру WhatsApp.');
  const payload={messaging_product:'whatsapp',recipient_type:'individual',to:chat.externalChatId};
  const tpl=(cfg.templates||[]).find(t=>t.id===templateId);
  if(templateId){if(!tpl||images.length)fail('Выберите одобренный текстовый шаблон без вложений.');payload.type='template';payload.template={name:tpl.name,language:{code:tpl.language}};}
  else {
    if(!(Date.parse(chat.wabaWindowUntil)>Date.now()))fail('24-часовое окно закрыто: выберите одобренный шаблон.',409);
    if(images.length>1)fail('WhatsApp: отправляйте по одной фотографии за сообщение.');
    if(images.length){const img=images[0];if(!img.buffer||!imageMime.has(img.mime)||img.buffer.length>5_000_000)fail('WhatsApp: загрузите JPEG или PNG до 5 МБ.');if(text.length>1024)fail('Подпись к фото до 1024 символов.');const form=new FormData();form.append('messaging_product','whatsapp');form.append('type',img.mime);form.append('file',new Blob([img.buffer],{type:img.mime}),img.filename||'photo.jpg');const media=await graph(cfg,`${cfg.phoneId}/media`,{},form,fetcher);if(!id(media.id))fail('WhatsApp: фото не принято Meta.',502);payload.type='image';payload.image={id:media.id,...(text?{caption:text}:{})};}
    else{if(!text||text.length>4096)fail('Введите текст до 4096 символов.');payload.type='text';payload.text={body:text,preview_url:false};}
  }
  const result=await graph(cfg,`${cfg.phoneId}/messages`,{},payload,fetcher);
  const externalId=result.messages?.[0]?.id;
  if(typeof externalId!=='string'||!externalId)fail('WhatsApp: Meta не вернула ID сообщения; проверьте историю перед повтором.',502);
  return {live:true,mode:'live_meta',externalId, ...(tpl?{text:tpl.text}:{})};
}
export async function downloadImage(cfg,mediaId,fetcher=fetch){
  if(!id(mediaId))fail('Фото не найдено.',404);
  const meta=await graph(cfg,mediaId,{phone_number_id:cfg.phoneId},undefined,fetcher);
  if(!imageMime.has(meta.mime_type)||Number(meta.file_size)>5_000_000)fail('Фото недоступно или слишком большое.',422);
  let url;try{url=new URL(meta.url)}catch{fail('Некорректная ссылка Meta.',502)}
  if(url.protocol!=='https:'||url.username||url.password||!['lookaside.fbsbx.com','graph.facebook.com','lookaside.facebook.com'].includes(url.hostname))fail('Неизвестный адрес медиа Meta.',502);
  const r=await fetcher(url,{headers:{Authorization:'Bearer '+cfg.token},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok||!r.body)fail('Фото недоступно у Meta.',502);
  const chunks=[];let size=0;for await(const chunk of r.body){size+=chunk.length;if(size>5_000_000)fail('Фото слишком большое.');chunks.push(chunk)}
  return {buffer:Buffer.concat(chunks),mime:meta.mime_type};
}
function eventValues(cfg,body){
  const values=[];if(body?.object!=='whatsapp_business_account')return values;
  for(const e of body.entry||[]){if(String(e.id)!==cfg.wabaId)continue;for(const c of e.changes||[]){if(c.field==='messages'&&String(c.value?.metadata?.phone_number_id)===cfg.phoneId)values.push(c.value)}}return values;
}
// Pure staged update: commit batch and new leads together, retry safely on storage failure.
export function ingest(store,body,commit,now=Date.now()){
  const cfg=store.integrations.whatsapp,chats=[...store.chats],orders=[...store.crmState.orders];
  const staged=new Set();
  const mutable=index=>{const current=chats[index];if(staged.has(current.id))return current;const next={...current,messages:structuredClone(current.messages)};chats[index]=next;staged.add(next.id);return next;};
  let changed=false,lastNumber=store.lastNumber??Math.max(0,...orders.map(o=>o.number||0));
  const rank={sent:1,delivered:2,read:3};
  for(const v of eventValues(cfg,body)){
    for(const s of v.statuses||[]){for(let index=0;index<chats.length;index++){const c=chats[index];if(c.waPhoneId!==cfg.phoneId||(s.recipient_id&&String(s.recipient_id)!==String(c.externalChatId)))continue;const mi=c.messages.findIndex(m=>m.dir==='out'&&m.externalId===s.id);if(mi<0)continue;const m=c.messages[mi],status=String(s.status);if((rank[status]||0)>(rank[m.status]||0)||status==='failed'&&!(rank[m.status]>=2)){mutable(index).messages[mi].status=status;changed=true}}}
    for(const m of v.messages||[]){
      if(!phone(m.from)||typeof m.id!=='string'||!m.id||m.id.length>512)continue;
      const peer=String(m.from),chatId='wa-'+cfg.phoneId+'-'+peer;
      const index=chats.findIndex(c=>c.id===chatId);let c=chats[index];if(c?.messages.some(x=>x.externalId===m.id&&x.dir==='in'))continue;if(c)c=mutable(index);
      const name=String(v.contacts?.find(x=>String(x.wa_id)===peer)?.profile?.name||'WhatsApp · +'+peer).slice(0,200);
      if(!c){c={id:chatId,channel:'whatsapp',externalChatId:peer,waPhoneId:cfg.phoneId,clientName:name,clientPhone:'+'+peer,carHint:'',orderId:'',unread:0,messages:[],listingTitle:'WhatsApp Business API'};chats.unshift(c);staged.add(c.id)}
      const ts=Number(m.timestamp)*1000,at=new Date(Number.isFinite(ts)&&ts>0?Math.min(ts,now):now).toISOString();
      if(Number.isFinite(ts)&&ts>0){const until=Math.min(ts,now)+86400000;if(until>(Date.parse(c.wabaWindowUntil)||0))c.wabaWindowUntil=new Date(until).toISOString()}
      let text='',attachments=[];
      if(m.type==='text')text=String(m.text?.body||'');else if(m.type==='image'&&id(m.image?.id)){text=String(m.image.caption||'');attachments=[{type:'image',mediaId:String(m.image.id),url:'/api/ops/wa-media/'+m.image.id,name:'Фото WhatsApp'}]}
      else text='[WhatsApp: '+({audio:'голосовое',document:'документ',video:'видео',location:'геолокация',interactive:'интерактивный ответ',button:'ответ на кнопку'}[m.type]||'вложение')+']';
      c.messages.push({id:'wa-'+randomUUID(),externalId:m.id,dir:'in',sender:c.clientName,text,at,...(attachments.length?{attachments}:{})});c.unread++;if(!c.updatedAt||c.updatedAt<at)c.updatedAt=at;
      const previous=orders.find(o=>o.id===c.orderId);
      if(!previous||previous.stage==='ready'){
        if(previous)c.pastOrders=[...new Set([...(c.pastOrders||[]),previous.id])];
        c.orderId='RD-'+randomUUID();orders.unshift({id:c.orderId,number:++lastNumber,version:1,source:'WhatsApp',stage:'new',clientName:c.clientName,clientPhone:c.clientPhone,carModel:'Запрос из WhatsApp',masterName:'Не назначен',services:['Уточнить услуги'],price:0,prepayment:0,bonusRedeemed:0,payments:[],filmMeters:0,filmWasteMeters:0,masterPct:30,consumablesCost:0,rollId:'',defects:{},createdAt:at,updatedAt:at,notes:'WhatsApp · '+(text||'Фото в переписке')});
      }changed=true;
    }
  }
  if(changed){chats.sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''));const next={...store,chats,lastNumber,crmState:{...store.crmState,orders}};commit(next);store.chats=chats;store.lastNumber=lastNumber;store.crmState=next.crmState}
  return changed;
}
