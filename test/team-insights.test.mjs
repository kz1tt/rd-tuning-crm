import test from 'node:test';
import assert from 'node:assert/strict';
import {managerReport} from '../manager-stats.mjs';

const at=m=>new Date(Date.UTC(2027,0,1,7,m)).toISOString();
const message=(m,senderId)=>({dir:senderId?'out':'in',senderId,at:at(m),text:'private message'});
const data={
  staff:[{id:'a',role:'owner',name:'A'},{id:'b',role:'manager',name:'B',ext:'101'}],
  chats:[
    {id:'shared',channel:'vk',orderId:'1',assignedId:'b',clientName:'Lee',
      messages:[message(1),message(2,'a'),message(3),message(4,'b'),message(8),message(10)]},
    {id:'another',channel:'avito',messages:[message(1),message(2,'b')]},
    {id:'waiting',channel:'max',messages:[message(6)]}
  ],
  crmState:{orders:[{id:'1',stage:'work'}]},
  calls:[{id:'miss',at:at(12),direction:'in',status:'missed',ext:'101'},
    {id:'out',at:at(12),direction:'out',status:'missed'}]
};
const opts={from:'2027-01-01',to:'2027-01-01',now:Date.parse(at(20))};

test('Channel totals follow the original conversation and staff attribution rules',()=>{
  const {summary,breakdown}=managerReport(data,opts);
  assert.deepEqual(breakdown.team.channels,[
    {channel:'vk',handled:1,booked:1},{channel:'avito',handled:1,booked:0}
  ]);
  for(const key of ['handled','booked']){
    assert.equal(breakdown.team.channels.reduce((sum,row)=>sum+row[key],0),summary[key]);
  }
  assert.equal(breakdown.staff.find(r=>r.id==='a').channels[0].booked,1);
  assert.equal(breakdown.staff.find(r=>r.id==='b').channels.find(c=>c.channel==='vk').booked,0);
});

test('Pending chats keep the first unanswered timestamp and open in oldest-first order',()=>{
  const {breakdown}=managerReport(data,opts);
  assert.deepEqual(breakdown.team.waiting.map(c=>c.id),['waiting','shared']);
  assert.equal(breakdown.staff.find(r=>r.id==='b').waiting[0].at,Date.parse(at(8)));
  assert.equal(breakdown.staff.find(r=>r.id==='unassigned').waiting[0].id,'waiting');
  assert.doesNotMatch(JSON.stringify(breakdown),/private message/);
  const vk=managerReport(data,{...opts,channel:'vk'}).breakdown;
  assert.deepEqual(vk.team.waiting.map(c=>c.id),['shared']);
  assert.deepEqual(vk.missedCalls,[]);
});

test('Calls and empty periods contain no stale chat or call links',()=>{
  const calls=managerReport(data,{...opts,channel:'calls'}).breakdown;
  assert.deepEqual(calls.team,{channels:[],waiting:[]});
  assert.deepEqual(calls.missedCalls,[{id:'miss',staffId:'b'}]);
  const empty=managerReport(data,{...opts,from:'2027-01-02',to:'2027-01-02'}).breakdown;
  assert.deepEqual(empty.team,{channels:[],waiting:[]});
  assert.deepEqual(empty.missedCalls,[]);
});
