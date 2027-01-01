import test from 'node:test';
import assert from 'node:assert/strict';
import {applyChanges,changeStore} from '../crm-service.mjs';

const user={role:'owner'};
const empty=()=>({orders:[],clients:[],rolls:[],settings:[]});
const make=(id,fields={})=>({kind:'orders',id,op:'add',values:{carModel:'Машина '+id,clientName:'Клиент',stage:'new',price:90000,...fields}});
const edit=(o,changes)=>({kind:'orders',id:o.id,op:'patch',values:changes,was:Object.fromEntries(Object.keys(changes).map(k=>[k,o[k]??null]))});
const commit=(s,c,u=user,at)=>applyChanges(s,[c],u,at);
const base=()=>commit(empty(),make('one'));

test('A stale manager can create a second order without replacing an advance',()=>{
  const state=base();
  const next=commit(state,edit(state.orders[0],{prepayment:30000}));
  const second=commit(state,make('two'));
  const commands=Studio.changes(state,second);
  assert.equal(commands.length,1);
  const merged=applyChanges(next,commands,{role:'manager'});
  assert.equal(merged.orders.length,2);
  assert.equal(merged.orders[1].prepayment,30000);
});
test('Different fields merge and concurrent edits to the same field conflict',()=>{
  const s=base(),order=s.orders[0];
  const next=commit(s,edit(order,{notes:'Правка 1'}));
  const merged=commit(next,edit(order,{carPlate:'А001'}));
  assert.equal(merged.orders[0].notes,'Правка 1');
  assert.throws(()=>commit(merged,edit(order,{notes:'Правка 2'})),{status:409});
  assert.equal(merged.orders[0].carPlate,'А001');
});
test('Only payment movements contribute to daily receipts, including adjustments',()=>{
  const first=base();
  const a=commit(first,edit(first.orders[0],{prepayment:30000}),user,'2026-03-10T09:00:00Z');
  const b=commit(a,edit(a.orders[0],{prepayment:90000}),user,'2026-03-11T09:00:00Z');
  const c=commit(b,edit(b.orders[0],{prepayment:89000}),user,'2026-03-11T10:00:00Z');
  for(const [state,payment] of [[first,0],[a,30000],[b,90000],[c,89000]]){
    assert.equal(Studio.due(state.orders[0]),90000-payment);
    assert.equal(Studio.payments(state.orders[0],'2026-03-01','2026-03-31'),payment);
  }
  assert.equal(Studio.payments(c.orders[0],'2026-03-11','2026-03-11'),59000);
  assert.throws(()=>commit(b,edit(b.orders[0],{prepayment:100000})),{status:422});
  assert.throws(()=>commit(b,{kind:'orders',id:'one',op:'remove',version:b.orders[0].version}),{status:422});
});
test('A retry never inserts a duplicate, a failed write does not update memory',()=>{
  const store={crmState:empty()};
  const request={requestId:'same',changes:[make('x')]};
  let saved=0;
  assert.throws(()=>changeStore(store,request,user,()=>{throw Error('Disk unavailable')}));
  assert.equal(store.crmState.orders.length,0);
  for(let i=0;i<2;i++)changeStore(store,request,user,()=>saved++);
  assert.equal(store.crmState.orders.length,1);
  assert.equal(saved,1);
});
test('Future slots, overlap, adjacent appointments and release of a bay',()=>{
  const day=Studio.day(new Date(),4);
  const plan=(id,start,end,bayId=4)=>make(id,{stage:'inspect',bayId,slot:{day,start,end}});
  const a=commit(empty(),plan('a',540,660));
  assert.equal(Studio.active(a.orders[0]),false);
  assert.throws(()=>commit(a,plan('b',600,690)),{status:409});
  assert.throws(()=>commit(a,plan('b',720,720)),{status:409});
  assert.equal(commit(a,plan('b',660,780)).orders.length,2);
  assert.equal(commit(a,plan('b',540,660,3)).orders.length,2);
  const released=commit(a,edit(a.orders[0],{stage:'ready'}));
  assert.equal(commit(released,plan('b',540,660)).orders.length,2);
});
test('Estimate, reserve, consumption, waste and stock deficit',()=>{
  const roll={id:'film',name:'PPF',totalM:10,baseUsedM:0,costPerM:900};
  const s=commit({...empty(),rolls:[roll]},make('a',{rollId:'film',filmMeters:6}));
  const b=commit(s,edit(s.orders[0],{stage:'inspect'}));
  const c=commit(b,edit(b.orders[0],{stage:'work',filmWasteMeters:0.5}));
  for(const [state,used,reserved,left] of [[s,0,0,10],[b,0,6,4],[c,6.5,0,3.5]]){
    const stock=Studio.inventory(roll,state.orders);
    assert.deepEqual([stock.used,stock.reserved,stock.left],[used,reserved,left]);
  }
  assert.throws(()=>commit(c,make('b',{stage:'work',filmMeters:4,rollId:'film'})),/не хватает/);
  assert.throws(()=>commit(c,make('b',{stage:'work',filmMeters:2})),/рулон/);
  assert.equal(commit(c,make('polish',{stage:'work'})).orders[0].filmMeters,0);
});
test('A role-specific view does not erase purchase prices and salary',()=>{
  const start=commit(empty(),make('o',{consumablesCost:8000,masterPct:28}));
  const current=start.orders[0];
  const edited=commit(start,edit(current,{notes:'По звонку',consumablesCost:0,masterPct:0}),{role:'manager'});
  assert.deepEqual([edited.orders[0].consumablesCost,edited.orders[0].masterPct],[8000,28]);
});

test('Main board excludes all new requests, including priced leads, while full funnel keeps them',()=>{
  const rows=['new','inspect','work','qc','ready'].map((stage,i)=>({id:i,stage,price:i?10:50000}));
  const home=Studio.boardOrders(rows);
  assert.deepEqual(home.map(r=>r.stage),['inspect','work','qc','ready']);
  assert.equal(home.filter(o=>!Studio.finished(o)).reduce((sum,o)=>sum+o.price,0),30);
  assert.equal(Studio.boardOrders(rows,'all').length,5);
  rows[0].stage='inspect';
  assert.equal(Studio.boardOrders(rows).length,5);
  rows[0].stage='new';
  assert.equal(Studio.boardOrders(rows).length,4);
});
test('Follow-up is calculated from release date in the studio timezone',()=>{
  const state=empty();
  state.orders.push({id:'check',clientName:'Тест',clientPhone:'71111111111',stage:'ready',
    completedAt:'2026-01-01T22:00:00Z',prepayment:5000,carModel:'Тест'});
  const contact=when=>Studio.customers(state,new Date(when))[0];
  assert.equal(contact('2026-01-01T22:02:00Z').nextTouchDays,14);
  assert.equal(contact('2026-01-15T20:59:59Z').nextTouchDays,1);
  assert.equal(contact('2026-01-15T21:00:00Z').nextTouchDays,0);
});

test('VK chat, first lead and Long Poll cursor commit together and recover after write failure',async()=>{
  const {ingest}=await import('../vk-inbox.mjs');
  const db={chats:[],crmState:empty(),integrations:{vk:{groupId:'789',ts:'1'}}};
  const event={type:'message_new',group_id:789,object:{message:{from_id:100,peer_id:100,id:1,text:'Полировка'}}};
  const before=structuredClone(db);
  assert.throws(()=>ingest(db,[event],'2',()=>{throw Error('Storage unavailable')}));
  assert.deepEqual(db,before);
  let snapshot;
  ingest(db,[event,event],'2',next=>{snapshot=structuredClone(next)});
  assert.equal(snapshot.integrations.vk.ts,'2');
  assert.equal(snapshot.chats.length,1);
  assert.equal(snapshot.crmState.orders.length,1);
  assert.equal(Studio.boardOrders(snapshot.crmState.orders).length,0);
  assert.equal(Studio.boardOrders(snapshot.crmState.orders,'all')[0].id,snapshot.chats[0].orderId);
  const updated=commit(snapshot.crmState,edit(snapshot.crmState.orders[0],{stage:'inspect'}));
  assert.equal(Studio.boardOrders(updated.orders)[0].id,snapshot.chats[0].orderId);
});

test('Avito chat list traverses pages and exposes partial failures',async()=>{
  const {listChats}=await import('../avito-import.mjs');
  const cfg={userId:'123',oauthToken:'synthetic'};
  const offsets=[];
  const fetcher=async url=>{const offset=Number(new URL(url).searchParams.get('offset'));offsets.push(offset);return new Response(JSON.stringify({chats:Array.from({length:Math.min(100,235-offset)},(_,i)=>({id:String(offset+i)}))}));};
  const result=await listChats(cfg,fetcher);assert.deepEqual(offsets,[0,100,200]);assert.equal(result.chats.length,235);assert.equal(result.complete,true);
  const incomplete=await listChats(cfg,async url=>new URL(url).searchParams.get('offset')==='0'?fetcher(url):new Response('{}',{status:429}));assert.equal(incomplete.chats.length,100);assert.equal(incomplete.complete,false);assert.match(incomplete.error,/429/);
});

test('Intake offers free time and respects existing reservations, opening hours and adjacent slots',()=>{
  const day=Studio.day();
  const booking=(bayId,start,end,stage='inspect')=>({bayId,stage,slot:{day,start,end}});
  const cars=[booking(1,540,720),booking(1,700,780),booking(1,840,960),booking(2,540,1260,'ready')];
  assert.deepEqual(Studio.firstSlot(cars,[1],day,600),{day,start:780,end:840});
  assert.deepEqual(Studio.firstSlot(cars,[1,2],day,300),{day,start:540,end:660});
  assert.deepEqual(Studio.firstSlot(cars,[1],day,1240),{day,start:1240,end:1260});
  assert.equal(Studio.firstSlot(cars,[1],day,1260),null);
  assert.equal(Studio.firstSlot([booking(1,540,1260)],[1],day,540),null);
  assert.equal(Studio.bookingError({id:'new',bayId:1,stage:'inspect',slot:Studio.firstSlot(cars,[1],day,600)},cars),'');
});

test('Multi-day bookings block interior days and both edges, including when a shorter visit already exists',()=>{
  const d=n=>Studio.day(new Date(),n);
  const stay=(id,offset,start,end,spanDays=1,bayId=1)=>make(id,{bayId,stage:'inspect',spanDays,slot:{day:d(offset),start,end}});
  const long=stay('long',1,720,660,4);
  const booked=commit(empty(),long);
  const car=booked.orders[0];
  assert.equal(Studio.bookedMinutes(car,d(1),d(4)),(9+12+12+2)*60);
  assert.equal(Studio.bookedMinutes(car,d(2),d(3)),24*60);
  assert.deepEqual(Studio.freeSlots([car],1,d(1)),[{day:d(1),start:540,end:720}]);
  for(const n of [2,3]){
    assert.deepEqual(Studio.freeSlots([car],1,d(n)),[]);
    assert.equal(Studio.firstSlot([car],[1],d(n),540),null);
    assert.equal(Studio.active(car,d(n),1000),true);
  }
  assert.deepEqual(Studio.freeSlots([car],1,d(4)),[{day:d(4),start:660,end:1260}]);
  assert.equal(Studio.active(car,d(4),660),false);
  assert.equal(Studio.occupied(car,d(5)),false);
  for(const inside of [stay('short',2,640,695),stay('last',4,659,760,2),stay('first',0,600,721,2)]){
    assert.throws(()=>commit(booked,inside),{status:409});
    assert.throws(()=>commit(commit(empty(),inside),long),{status:409});
  }
  assert.equal(commit(booked,stay('after',4,660,730)).orders.length,2);
  assert.equal(commit(booked,stay('before',1,600,720)).orders.length,2);
  assert.equal(commit(booked,stay('other',2,650,790,2,2)).orders.length,2);
  const done=commit(booked,edit(car,{stage:'ready'}));
  assert.equal(commit(done,stay('released',2,540,1260)).orders.length,2);
});

test('Changing only duration is validated against the final state of an atomic planner move',()=>{
  const d=n=>Studio.day(new Date(),n);
  const visit=(id,n)=>make(id,{stage:'inspect',bayId:1,spanDays:2,slot:{day:d(n),start:540,end:1260}});
  const original=applyChanges(empty(),[visit('a',1),visit('b',3)],user);
  const a=original.orders.find(o=>o.id==='a'),b=original.orders.find(o=>o.id==='b');
  const extend=edit(a,{spanDays:3}), move=edit(b,{slot:{...b.slot,day:d(4)}});
  assert.throws(()=>commit(original,extend),{status:409});
  for(const changes of [[extend,move],[move,extend]]){
    const changed=applyChanges(original,changes,user);
    assert.equal(Studio.lastDay(changed.orders.find(o=>o.id==='a')),d(3));
    assert.equal(Studio.lastDay(changed.orders.find(o=>o.id==='b')),d(5));
  }
  for(const duration of [-1,0,1.5,'NaN'])assert.throws(()=>commit(original,edit(a,{spanDays:duration})));
  assert.equal(a.spanDays,2);
});
