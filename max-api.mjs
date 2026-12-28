const base='https://platform-api2.max.ru';
const fail=(msg,status=502,code='')=>{throw Object.assign(Error(msg),{status,code})};
async function call(cfg,endpoint,options={},fetcher=fetch){
  if(!cfg.botToken)fail('Сохраните токен бизнес-бота MAX.',422);
  let response,j;try{response=await fetcher(base+endpoint,{...options,headers:{Authorization:cfg.botToken,...options.headers},redirect:'error',signal:AbortSignal.timeout(15000)});j=await response.json()}catch{fail('MAX не подтвердил запрос. Проверьте сеть и историю диалога.');}
  if(!response.ok||j.error||j.success===false)fail('MAX: ошибка '+String(j.code||response.status)+'. Проверьте настройки бота и права.',502,j.code);
  return j;
}
const post=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
export const identity=(cfg,fetcher=fetch)=>call(cfg,'/me',{},fetcher);
export async function subscribe(cfg,url,fetcher=fetch){
  const me=await identity(cfg,fetcher);if(!me.user_id)fail('MAX не вернул идентификатор бота.');
  const r=await call(cfg,'/subscriptions',post({url,secret:cfg.webhookSecret,update_types:['message_created']}),fetcher);
  if(r.success!==true)fail('MAX не подтвердил подписку.');
  return String(me.user_id);
}
export async function send(cfg,chat,text,images,fetcher=fetch){
  if(!cfg.enabled||!cfg.botId||chat.maxBotId!==cfg.botId||!['chat_id','user_id'].includes(chat.maxPeerType)||!chat.externalChatId)fail('MAX: дождитесь нового сообщения в этом диалоге.',409);
  const attachments=[];
  for(const img of images){
    if(!img.buffer)fail('MAX: выберите локальную фотографию.',422);
    const info=await call(cfg,'/uploads?type=image',{method:'POST'},fetcher);
    let url;try{url=new URL(info.url)}catch{fail('MAX не вернул адрес загрузки.');}
    if(url.protocol!=='https:'||url.username||url.password||!/(^|\.)(max\.ru|oneme\.ru|okcdn\.ru|mycdn\.me|cdnvideo\.ru|ok\.ru)$/.test(url.hostname))fail('MAX вернул неподтверждённый адрес загрузки.');
    const form=new FormData();form.append('data',new Blob([img.buffer],{type:img.mime||'image/jpeg'}),img.filename||'photo.jpg');
    const uploaded=await fetcher(url,{method:'POST',headers:{Authorization:cfg.botToken},body:form,redirect:'error',signal:AbortSignal.timeout(15000)});
    const payload=await uploaded.json().catch(()=>({}));const token=Object.values(payload.photos||{})[0]?.token||payload.token||info.token;if(!uploaded.ok||!token)fail('MAX не подтвердил загрузку фото.');
    attachments.push({type:'image',payload:{token}});
  }
  const send=()=>call(cfg,'/messages?'+chat.maxPeerType+'='+encodeURIComponent(chat.externalChatId),post({text:text||'',...(attachments.length?{attachments}:{})}),fetcher);
  let data;for(let i=0;i<3;i++){try{data=await send();break}catch(e){if(e.code!=='attachment.not.ready'||i===2)throw e;await new Promise(r=>setTimeout(r,500*(i+1)))}}
  const externalId=data.message?.body?.mid;if(!externalId)fail('MAX не вернул ID ответа; проверьте историю перед повтором.');
  return {live:true,mode:'live_max',externalId:String(externalId)};
}
