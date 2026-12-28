import {randomUUID,timingSafeEqual} from 'node:crypto';
export const equalSecret=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length>0&&x.length===y.length&&timingSafeEqual(x,y)};
function time(value,now=Date.now()){const n=Number(value);const ms=n>0&&Number.isFinite(n)?n:now;return new Date(Math.min(ms,now)).toISOString()}
function imageURL(value){try{const u=new URL(String(value));return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}}
function bestImage(sizes){return Object.entries(sizes||{}).filter(([,v])=>imageURL(v)).sort(([k],[l])=>{const area=x=>x.split('x').map(Number).reduce((a,b)=>a*b,1);return area(l)-area(k)})[0]?.[1]||''}
export function avitoMessage(m,now=Date.now()){
  if(!m||typeof m.id!=='string'||!m.id)return null;
  const kind=String(m.type||'');
  const text=String(m.content?.text||'').trim();
  const img=bestImage(m.content?.image?.sizes);
  const voiceId=typeof m.content?.voice?.voice_id==='string'&&m.content.voice.voice_id.length<=200?m.content.voice.voice_id:'';
  return {externalId:m.id,dir:m.direction==='out'?'out':'in',at:time(Number(m.created)*1000,now),text:text||(m.content?.link?.url?String(m.content.link.url):img?'':'['+({voice:'Голосовое Авито',location:'Геолокация',call:'Звонок Авито',item:'Объявление',deleted:'Сообщение удалено',system:'Служебное сообщение'}[kind]||'Вложение Авито')+']'),...(img?{attachments:[{type:'image',url:img,name:'Фото Авито'}]}:voiceId?{attachments:[{type:'audio',voiceId,url:'/api/ops/avito-voice/'+encodeURIComponent(voiceId),name:'Голосовое Авито'}]}:{}),providerType:kind};
}
export function avitoEvent(cfg,body){
  if(body?.payload?.type!=='message')return null;
  const m=body.payload.value;
  if(!m||String(m.user_id)!==String(cfg.userId)||typeof m.chat_id!=='string'||!m.chat_id||!Number.isFinite(Number(m.author_id)))return null;
  if(!['u2i','u2u','a2u'].includes(m.chat_type))return null;
  const outgoing=String(m.author_id)===String(cfg.userId);
  const msg=avitoMessage({...m,direction:outgoing?'out':'in'});
  if(!msg||m.type==='deleted')return null;
  return {channel:'avito',extId:m.chat_id,clientName:'Клиент Авито',listingTitle:'Объявление Авито',message:msg,autoLead:!outgoing&&m.chat_type!=='a2u'&&m.type!=='system',avitoAccountId:String(cfg.userId)};
}
export function maxEvent(body,cfg={}){
  if(body?.update_type!=='message_created')return null;
  const m=body.message;
  if(!m?.sender||m.sender.is_bot||!m.sender.user_id||!m.body?.mid)return null;
  // Direct bot dialogues only; group/channel discussion is not a customer inquiry.
  if(m.recipient?.chat_type&&m.recipient.chat_type!=='dialog')return null;
  const chatId=m.recipient?.chat_id,peer=chatId??m.sender.user_id;
  const extId=String(peer),maxPeerType=chatId==null?'user_id':'chat_id';
  if(!/^-?\d+$/.test(extId))return null;
  const clientName=[m.sender.first_name,m.sender.last_name].filter(Boolean).join(' ')||m.sender.name||'Клиент MAX';
  const attachments=(m.body.attachments||[]).filter(a=>a.type==='image'&&imageURL(a.payload?.url)).map(a=>({type:'image',url:imageURL(a.payload.url),name:'Фото MAX'}));
  const text=String(m.body.text||'').trim()||(!attachments.length?'[Вложение MAX]':'');
  return {channel:'max',extId,maxPeerType,maxBotId:cfg.botId,clientName,listingTitle:'Бизнес-бот студии в MAX',autoLead:true,message:{externalId:String(m.body.mid),dir:'in',text,at:time(m.timestamp||body.timestamp),...(attachments.length?{attachments}:{})}};
}
// Incoming content and its lead are committed in the same transaction. No
// mutation or acknowledgment is made before the write succeeds.
export function ingestMessenger(store,event,commit){
  if(!event)return null;
  const {channel,extId,clientName,listingTitle,message,autoLead}=event;
  const current=store.chats.find(c=>c.channel===channel&&String(c.externalChatId)===extId&&(!c.avitoAccountId||!event.avitoAccountId||c.avitoAccountId===event.avitoAccountId)&&(!c.maxBotId||!event.maxBotId||c.maxBotId===event.maxBotId));
  if(current?.messages.some(m=>m.externalId===message.externalId||m.externalIds?.includes(message.externalId)))return current;
  const source=channel==='avito'?'Авито':'MAX';
  const chat=current?{...current,messages:[...current.messages]}:{id:'ch-'+channel+'-'+randomUUID(),channel,externalChatId:extId,clientName,listingTitle,clientPhone:'',carHint:'',orderId:'',unread:0,messages:[]};
  if(event.maxPeerType)chat.maxPeerType=event.maxPeerType;
  if(event.maxBotId)chat.maxBotId=event.maxBotId;
  if(event.avitoAccountId)chat.avitoAccountId=event.avitoAccountId;
  chat.messages.push({id:'m-'+randomUUID(),sender:message.dir==='out'?'Студия':chat.clientName,...message});
  if(message.dir==='in')chat.unread=(chat.unread||0)+1;
  if(!chat.updatedAt||chat.updatedAt<message.at)chat.updatedAt=message.at;
  chat.messages.sort((a,b)=>(a.at||'').localeCompare(b.at||''));
  const orders=[...store.crmState.orders];let lastNumber=store.lastNumber??Math.max(0,...orders.map(o=>o.number||0));
  if(autoLead&&message.dir==='in'){
    const prev=orders.find(o=>o.id===chat.orderId);
    if(!prev||prev.stage==='ready'){
      if(prev)chat.pastOrders=[...new Set([...(chat.pastOrders||[]),prev.id])];
      chat.orderId='RD-'+randomUUID();
      orders.unshift({id:chat.orderId,number:++lastNumber,version:1,source,stage:'new',clientName:prev?.clientName||chat.clientName,clientPhone:prev?.clientPhone||chat.clientPhone||'',carModel:'Запрос из '+source,masterName:'Не назначен',services:['Уточнить услуги'],price:0,prepayment:0,bonusRedeemed:0,payments:[],filmMeters:0,filmWasteMeters:0,masterPct:30,consumablesCost:0,rollId:'',defects:{},createdAt:message.at,updatedAt:message.at,notes:source+' · '+(message.text||'Фото в переписке')});
    }
  }
  const chats=[chat,...store.chats.filter(c=>c!==current)].sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''));
  const next={...store,chats,lastNumber,crmState:{...store.crmState,orders}};
  commit(next);store.chats=chats;store.lastNumber=lastNumber;store.crmState=next.crmState;
  return chat;
}
