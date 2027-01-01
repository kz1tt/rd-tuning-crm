import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {managerReport,managerStats} from '../manager-stats.mjs';

const source=['locale.js','studio-ui.js'].map(file=>
  readFileSync(new URL('../'+file,import.meta.url),'utf8')).join('\n');
function renderers(search='?lang=en&cur=USD'){
  return vm.runInNewContext(source+'\n;({L,ReportUI})',{location:{search},URLSearchParams});
}

test('Overall conversion deduplicates shared chats without changing individual credits',()=>{
  const at=m=>new Date(Date.UTC(2027,0,1,7,m)).toISOString();
  const msg=(minute,senderId)=>({dir:senderId?'out':'in',senderId,at:at(minute)});
  const store={
    staff:[{id:'a',name:'A',role:'owner'},{id:'b',name:'B',role:'manager'}],
    crmState:{orders:[{id:'job',stage:'work'}]},
    chats:[
      {id:'one',orderId:'job',channel:'vk',messages:[msg(0),msg(1,'a'),msg(2),msg(3,'b')]},
      {id:'two',channel:'vk',messages:[msg(4),msg(14,'b')]},
      {id:'three',channel:'max',messages:[msg(16)]}
    ],
    calls:[{at:at(2),direction:'in',managerName:'A',durationSec:45},
      {at:at(4),direction:'in',managerName:'B',status:'missed'}]
  };
  const filter={from:'2027-01-01',to:'2027-01-01',now:Date.parse(at(30))};
  const {summary,rows}=managerReport(store,filter);
  assert.deepEqual(rows,managerStats(store,filter));
  assert.deepEqual(rows.map(r=>[r.id,r.handled,r.booked,r.conversion]),
    [['a',1,1,100],['b',2,0,0],['unassigned',0,0,null]]);
  assert.deepEqual(summary,{handled:2,booked:1,unanswered:1,conversion:50,accepted:1,missed:1,
    avgMinutes:4,samples:3});
  const onlyVK=managerReport(store,{...filter,channel:'vk'}).summary;
  assert.equal(onlyVK.accepted+onlyVK.missed+onlyVK.unanswered,0);
  const calls=managerReport(store,{...filter,channel:'calls'}).summary;
  assert.equal(calls.conversion,null);
  assert.equal(calls.avgMinutes,null);
  const {ReportUI}=renderers();
  assert.equal(ReportUI.rate(calls,true),50);
  assert.equal(ReportUI.rate(onlyVK,true),null);
  assert.equal(ReportUI.rate(onlyVK,false),50);
});

test('English reports localize unassigned staff, periods and workflow text without mutating records',()=>{
  const {L,ReportUI}=renderers();
  const row={id:'unassigned',name:'Не определён',handled:0,unanswered:3,booked:0,conversion:null,accepted:0,missed:0,avgMinutes:null};
  const html=ReportUI.team(row,[row],'all',String,new Set());
  assert.match(html,/Unassigned/);
  assert.doesNotMatch(html,/[а-яА-ЯёЁ]|NaN|undefined/u);
  assert.equal(row.name,'Не определён');
  assert.equal(L.staffName('Не определен'),'Unassigned');
  assert.equal(L.audit('Входящий звонок 777 (доб. 02)'),'Incoming call 777 (ext. 02)');
  assert.equal(ReportUI.duration(61),'1 h 1 min');
  assert.equal(ReportUI.duration(0),'0 min');
  assert.equal(ReportUI.duration(null),'—');
  const ru=renderers('?lang=ru&cur=RUB');
  assert.equal(ru.L.staffName(row.name),row.name);
  assert.equal(ru.ReportUI.duration(61),'1 ч 1 мин');
});

test('Charts include zero and losses, keep an empty series flat and use both series for scaling',()=>{
  const {ReportUI}=renderers();
  for (const data of [[0,0],[-400,0,-10],[-45,11,2050],[0.06,0.12],[600,700]]){
    const {low,high,ticks}=ReportUI.scale(data);
    assert.ok(high>low && low<=Math.min(...data) && high>=Math.max(...data));
    assert.ok(ticks.includes(0));
    assert.ok(ticks.every(n=>n>=low && n<=high));
    if(data.every(v=>!v))assert.equal(ticks.length,1);
  }
  const numbers={price:1100,profit:350,masterPay:308,filmCost:380,cons:55,taxAmount:0};
  const bar=ReportUI.costBar(numbers,7);
  const widths=[...bar.matchAll(/flex:([\d.]+)/g)].map(m=>Number(m[1]));
  assert.equal(widths.length,5);
  assert.ok(Math.abs(widths.reduce((sum,n)=>sum+n,0)-1)<1e-10);
  assert.equal(ReportUI.costBar({...numbers,profit:-50}),'');
  assert.equal(ReportUI.costBar({...numbers,price:0}),'');
});

test('Unassigned activity has its own channel-aware card outside the employee list',()=>{
  const {ReportUI}=renderers();
  const person={id:'j',name:'Jo',handled:1,booked:1,conversion:100,unanswered:0,avgMinutes:0,accepted:0,missed:0};
  const inbox={...person,id:'unassigned',name:'Не определён',unanswered:2,accepted:1,missed:3};
  const team=(rows,channel)=>ReportUI.team(person,rows,channel,String,new Set());
  const html=team([person,inbox],'all');
  assert.equal(html.match(/class="team-person"/g).length,1);
  assert.doesNotMatch(html,/data-staff-id="unassigned"/);
  const [roster,card]=html.split('<aside class="report-unassigned">');
  assert.doesNotMatch(roster,/Unassigned/);
  assert.match(card,/Unassigned inquiries/);
  assert.match(card,/Unanswered chats/);
  assert.match(card,/Answer rate/);
  assert.match(card,/25%/);
  assert.doesNotMatch(card,/report-avatar|report-track|team-person/);
  assert.doesNotMatch(team([inbox],'calls'),/Unanswered chats|team-list/);
  assert.doesNotMatch(team([inbox],'avito'),/Calls answered|Answer rate/);
  assert.doesNotMatch(team([person],'all'),/report-unassigned/);
});

test('Orders without a detailer retain value and estimated pay outside the personal revenue scale',()=>{
  const {ReportUI}=renderers();
  const report=orders=>ReportUI.detailerPay(orders,o=>({masterPay:o.price*.28}),String);
  const jo={masterName:'Jo',price:10000};
  const pending=[{masterName:'Не назначен',price:85000},{masterName:'',price:10000},{price:5000}];
  const {staff,unassigned}=report([jo,...pending]);
  assert.equal(staff,report([jo]).staff);
  assert.match(staff,/width:100%/);
  assert.match(unassigned,/Orders without a detailer/);
  assert.match(unassigned,/\$1,100/);
  assert.match(unassigned,/\$308/);
  assert.doesNotMatch(unassigned,/pay-line|report-track/);
  assert.equal(report([jo]).unassigned,'');
  assert.equal(report(pending).staff,'');
  assert.equal(report([]).unassigned,'');
  assert.match(renderers('?lang=ru').ReportUI.detailerPay(pending,()=>({masterPay:0}),String).unassigned,/Заказы без мастера/);
});
