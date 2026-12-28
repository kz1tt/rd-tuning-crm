import {listChats} from './avito-import.mjs';
import {avitoMessage} from './messenger-inbox.mjs';
const fail=(msg,status=502)=>{throw Object.assign(Error(msg),{status})};
// Messenger methods, request/response shapes and page sizes are based on the
// supplied official Avito Messenger swagger.json. Do not retry sends blindly.
export async function oauth(cfg,fetcher=fetch){
  if(!cfg.clientId||!cfg.clientSecret||!cfg.userId)fail('Сохраните Client ID, Client Secret и ID аккаунта Авито.',422);
  if(cfg.oauthToken&&Date.now()<(cfg.oauthExpiresAt||0)-60000)return;
  const r=await fetcher('https://api.avito.ru/token/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:cfg.clientId,client_secret:cfg.clientSecret}),signal:AbortSignal.timeout(12000)});
  const j=await r.json().catch(()=>({}));if(!r.ok||!j.access_token)fail('Авито OAuth: проверьте ключи и права доступа.',422);
  cfg.oauthToken=j.access_token;cfg.oauthExpiresAt=Date.now()+(Number(j.expires_in)||86400)*1000;
}
export async function request(cfg,endpoint,{method='GET',body}={},fetcher=fetch){
  await oauth(cfg,fetcher);
  const multipart=body instanceof FormData;
  const r=await fetcher('https://api.avito.ru'+endpoint,{method,headers:{Authorization:'Bearer '+cfg.oauthToken,...(body===undefined||multipart?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:multipart?body:JSON.stringify(body),signal:AbortSignal.timeout(12000),redirect:'error'});
  const j=await r.json().catch(()=>null);
  if(!r.ok||!j||j.error)fail('Авито API: '+r.status+'. Проверьте права, тариф и лимиты запросов.');
  return j;
}
const acct=cfg=>encodeURIComponent(cfg.userId),chat=externalId=>encodeURIComponent(externalId);
const base=cfg=>`/messenger/v1/accounts/${acct(cfg)}`;
export const details=(cfg,id,fetcher=fetch)=>request(cfg,`/messenger/v2/accounts/${acct(cfg)}/chats/${chat(id)}`,{},fetcher);
export async function history(cfg,id,offset,fetcher=fetch){
  if(!Number.isInteger(offset)||offset<0||offset>1000)fail('Предел смещения Авито — 1000.',422);
  const result=await request(cfg,`/messenger/v3/accounts/${acct(cfg)}/chats/${chat(id)}/messages/?limit=100&offset=${offset}`,{},fetcher);
  if(!Array.isArray(result))fail('Авито вернул неизвестный формат истории.');
  return {messages:result.map(m=>avitoMessage(m)).filter(Boolean),nextOffset:result.length===100&&offset<1000?offset+100:null,limited:result.length===100&&offset===1000};
}
export const markRead=(cfg,id,fetcher=fetch)=>request(cfg,`${base(cfg)}/chats/${chat(id)}/read`,{method:'POST'},fetcher);
export async function send(cfg,c,text,images,fetcher=fetch){
  if(c.avitoAccountId!==String(cfg.userId))fail('Сначала синхронизируйте этот диалог с подключённым аккаунтом Авито.',409);
  if(text.length>1000)fail('Авито: сообщение не более 1000 символов.',422);
  if(images.length>1||images.length&&text)fail('Авито: текст и одну фотографию отправляйте отдельными сообщениями.',422);
  const endpoint=`${base(cfg)}/chats/${chat(c.externalChatId)}/messages`;
  let result;
  if(images.length){const im=images[0];if(!im.buffer||!['image/jpeg','image/png','image/gif','image/bmp','image/heic'].includes(im.mime))fail('Авито: загрузите поддерживаемое изображение.',422);const fd=new FormData();fd.append('uploadfile[]',new Blob([im.buffer],{type:im.mime}),im.filename||'photo.jpg');const uploaded=await request(cfg,`${base(cfg)}/uploadImages`,{method:'POST',body:fd},fetcher);const imageId=Object.keys(uploaded)[0];if(!imageId)fail('Авито не вернул ID изображения.');result=await request(cfg,endpoint+'/image',{method:'POST',body:{image_id:imageId}},fetcher);}
  else result=await request(cfg,endpoint,{method:'POST',body:{type:'text',message:{text}}},fetcher);
  if(!result.id)fail('Авито не подтвердил ID сообщения; перед повтором проверьте переписку.');
  return {live:true,mode:'live_avito',externalId:String(result.id)};
}
export {listChats};

export async function voice(cfg,id,fetcher=fetch){
  const data=await request(cfg,`${base(cfg)}/getVoiceFiles?voice_ids=${encodeURIComponent(id)}`,{},fetcher);
  let url;try{url=new URL(data.voices_urls?.[id])}catch{fail('Авито не вернул ссылку на голосовое сообщение.',404)}
  if(url.protocol!=='https:'||url.username||url.password||url.port||!/(^|\.)(avito\.ru|avito\.st)$/.test(url.hostname))fail('Авито вернул неподтверждённый адрес аудио.',502);
  const r=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok||!r.body||Number(r.headers.get('content-length'))>20_000_000)fail('Голосовое сообщение недоступно.',404);
  const type=r.headers.get('content-type')||'';if(!/^(audio\/|video\/mp4|application\/octet-stream)/i.test(type))fail('Авито вернул неизвестный формат аудио.',502);
  let size=0;const chunks=[];for await(const chunk of r.body){size+=chunk.length;if(size>20_000_000)fail('Голосовое сообщение слишком большое.',413);chunks.push(chunk)}return Buffer.concat(chunks);
}
