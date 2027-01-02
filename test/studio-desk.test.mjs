import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import '../crm-domain.js';

const source=readFileSync(new URL('../studio-ui.js',import.meta.url),'utf8');
const desk=vm.runInNewContext(source+'\n;StudioDesk',{Studio,L:{}});
const now=new Date('2027-01-02T10:00:00Z');
const bays=[{id:1},{id:2},{id:3}];
const jobs=[
  {id:'Porsche',stage:'work',bayId:1,slot:{day:'2027-01-01',start:540,end:600},spanDays:4},
  {id:'Audi',stage:'ready',bayId:2,slot:{day:'2027-01-02',start:540,end:1260}},
  {id:'BMW',stage:'new',bayId:3,slot:{day:'2027-01-02',start:780,end:960}}
];

test('Overview respects multi-day reservations, rounds to the next selectable time and clips at the next booking',()=>{
  const {free,rows}=desk.availability(jobs,bays,731,now);
  assert.equal(free.length,2);
  assert.equal(rows[0].order.id,'Porsche');
  assert.equal(rows[0].slot,null);
  assert.equal(rows[1].order,undefined);
  assert.equal(rows[1].slot.start,735);
  assert.equal(rows[2].slot.end,780);
  for(const bay of free){
    assert.equal(Studio.bookingError({stage:'inspect',bayId:bay.id,slot:bay.slot},jobs),'');
  }
  assert.equal(desk.availability(jobs,bays,780,now).free.length,1);
  assert.equal(desk.availability(jobs,bays,960,now).free.length,2);
});

test('After hours the dashboard shows tomorrow at opening and keeps the Porsche bay occupied',()=>{
  const {free,tomorrow,rows}=desk.availability(jobs,bays,1260,now);
  assert.ok(tomorrow);
  assert.equal(rows[0].order.id,'Porsche');
  assert.equal(free[0].slot.day,'2027-01-03');
  assert.equal(free[0].slot.start,540);
  const morning=desk.availability(jobs,bays,300,now);
  assert.ok(morning.beforeOpen);
  assert.equal(morning.rows[0].order.id,'Porsche');
  assert.equal(morning.free[0].slot.day,'2027-01-02');
});

test('Action groups respect roles, counts and payment state',()=>{
  const orders=[...jobs,{stage:'new'},{stage:'qc'}];
  const tasks=desk.tasks(orders,[{id:'one'},{id:'two'}],false);
  assert.equal(tasks.length,4);
  assert.equal(tasks[0].count,2);
  assert.equal(tasks[1].section,'work');
  assert.equal(tasks[2].section,'summary');
  assert.equal(tasks[3].count,2);
  const unpaid=[{stage:'ready',price:3400,prepayment:100}];
  assert.equal(desk.tasks(unpaid,[],false)[0].section,'payment');
  const master=desk.tasks([...unpaid,{stage:'new'}],[{}],true);
  assert.equal(master.length,1);
  assert.equal(master[0].section,'summary');
  assert.equal(desk.tasks([],[],false).length,0);
});
