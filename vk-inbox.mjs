import * as vk from './vk.mjs';
import {randomUUID} from 'node:crypto';

// Stage incoming messages and any new leads together. A failed disk write must
// neither acknowledge the event nor leave its ID in the live deduplication set.
export function ingest(store,events,ts,commit) {
  const cfg=store.integrations.vk;
  const chats=[...store.chats], orders=[...store.crmState.orders], added=[];
  let changed=false;
  let lastNumber=store.lastNumber ?? Math.max(0,...orders.map(o=>o.number||(/^RD-\d{1,8}$/.test(o.id)?Number(o.id.slice(3)):0)));
  for(const event of events) {
    const item=vk.parseEvent(cfg,event);
    if(!item)continue;
    const {chatId,peer,groupId,message}=item;
    const index=chats.findIndex(c=>c.id===chatId);
    const old=chats[index];
    if(old?.messages.some(m=>m.id===message.id))continue;
    const c=old ? {...old, messages:[...old.messages]} : {
      id:chatId,channel:'vk',externalChatId:String(peer),vkGroupId:groupId,
      clientName:'ВК · id'+peer,clientPhone:'',carHint:'',orderId:'',unread:0,messages:[],
      listingTitle:'ВКонтакте · сообщения группы'
    };
    if (!old) added.push(c.id);
    c.unread++;
    message.sender=c.clientName;
    c.messages.push(message);
    c.updatedAt=new Date().toISOString();
    if(index>=0) chats.splice(index,1);
    chats.unshift(c);
    const previous=orders.find(o=>o.id===c.orderId);
    if(cfg.autoLead!==false && (!previous || previous.stage==='ready')) {
      if(previous)c.pastOrders=[...new Set([...(c.pastOrders||[]),previous.id])];
      c.orderId='RD-'+randomUUID();
      orders.unshift({
        id:c.orderId, number:++lastNumber,version:1,source:'ВКонтакте',stage:'new',
        clientName:previous?.clientName||c.clientName,clientPhone:previous?.clientPhone||c.clientPhone||'',carModel:'Запрос из ВК',masterName:'Не назначен',
        services:['Уточнить услуги'],price:0,prepayment:0,bonusRedeemed:0,payments:[],
        filmMeters:0,filmWasteMeters:0,masterPct:30,consumablesCost:0,rollId:'',defects:{},
        createdAt:c.updatedAt,updatedAt:c.updatedAt,notes:'ВКонтакте · '+(message.text || 'Фото в переписке')
      });
    }
    changed=true;
  }
  if(changed || (ts && ts!==cfg.ts)) {
    const next={...store,chats,lastNumber,crmState:{...store.crmState,orders},
      integrations:{...store.integrations,vk:{...cfg,ts}}};
    commit(next,changed);
    // Keep the configuration reference stable for the running poller.
    cfg.ts=ts;
    store.chats=chats;
    store.lastNumber=lastNumber;
    store.crmState=next.crmState;
  }
  return added;
}
