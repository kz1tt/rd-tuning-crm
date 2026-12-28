import test from 'node:test';
import assert from 'node:assert/strict';
import {workingMinutes,managerStats} from '../manager-stats.mjs';
test('Work hours ignore night and count first unanswered message, not each new message',()=>{
 const t=s=>Date.parse(s+'+03:00');
 assert.equal(workingMinutes(t('2026-12-27T20:50'),t('2026-12-28T09:10')),20);
 assert.equal(workingMinutes(t('2026-12-27T22:00'),t('2026-12-28T08:55')),0);
 const m=(dir,at,more={})=>({dir,at:at+'+03:00',...more});
 const store={staff:[{id:'m1',name:'Менеджер',role:'manager',ext:'101'}],crmState:{orders:[{id:'ord',stage:'new',bayId:1,slot:{day:'2026-12-30'}}]},calls:[
 {at:'2026-12-28T10:00+03:00',direction:'in',status:'answered',ext:'101',durationSec:40},
 {at:'2026-12-28T10:01+03:00',direction:'in',status:'missed',ext:'101',durationSec:0}],
 chats:[{id:'a',channel:'vk',orderId:'ord',messages:[m('in','2026-12-27T20:50'),m('in','2026-12-27T20:55'),m('out','2026-12-28T09:10',{senderId:'m1'})]},
 {id:'b',channel:'vk',assignedId:'m1',messages:[m('in','2026-12-28T10:00'),m('out','2026-12-28T10:05',{status:'failed'})]},
 {id:'c',channel:'vk',assignedId:'m1',archivedAt:'2026-12-28T10:30+03:00',messages:[m('in','2026-12-28T10:00')]}]};
 const filters={from:'2026-12-27',to:'2026-12-28',now:t('2026-12-28T11:00')};
 const [r]=managerStats(store,filters);
 assert.deepEqual([r.handled,r.unanswered,r.avgMinutes,r.booked,r.conversion,r.accepted,r.missed],[1,2,20,1,100,1,1]);
 assert.equal(managerStats(store,{...filters,channel:'vk'})[0].accepted,0);
 assert.equal(managerStats(store,{...filters,channel:'calls'})[0].handled,0);
});
import '../crm-domain.js';
test('Automatic archive keeps every dialog, promotes old dialog when a new message arrives',()=>{
 const chats=Array.from({length:135},(_,i)=>({id:String(i),updatedAt:new Date(1000+i*1000).toISOString(),messages:[{text:'История '+i}]}));
 const first=Studio.chatArchive(chats);assert.equal(first.active.length,100);assert.equal(first.archive.length,35);assert.equal(first.archive.at(-1).id,'0');
 chats[0].updatedAt=new Date(500000).toISOString();chats[0].messages.push({text:'Новое'});
 const next=Studio.chatArchive(chats);
 assert.equal(next.active[0].id,'0');assert.equal(next.active[0].messages.length,2);
 assert.equal(next.archive.length,35);assert.equal(next.active.length+next.archive.length,135);
});
