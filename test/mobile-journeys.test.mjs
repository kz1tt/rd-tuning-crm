import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import '../crm-domain.js';

test('Quote uses line prices rounded to thousands and rounds combined film only once',()=>{
  const services = [{id:'front',base:85000, meters:6.5,days:1},{id:'glass',base:22000,meters:1.8,days:0.5}];
  const q = Studio.quote(services,1.18);
  assert.deepEqual(q.picked.map(s=>s.price),[100000,26000]);
  assert.deepEqual([q.total,q.days,q.meters],[126000,2,9.1]);
  assert.equal(Studio.quote(services.slice(0,1),1.18).meters,7.2);
  assert.equal(Studio.quote(services,1).meters,8.3);
  assert.equal(Studio.quote([],1).total,0);
  assert.equal(services[0].price,undefined);
});

test('Daily availability excludes past times, other dates and completed visits, clips to nearest booking',()=>{
  const day = '2027-01-03';
  const visit = (start,end,bayId=1,stage='inspect',date=day)=>({stage,bayId,slot:{day:date,start,end}});
  const orders = [visit(900,990),visit(800,900),visit(610,660),visit(600,930,2),visit(720,760,1,'ready'),visit(670,800,1,'work','2027-01-02')];
  assert.deepEqual(Studio.freeSlots(orders,1,day,630),[{day,start:660,end:800},{day,start:990,end:1260}]);
  assert.deepEqual(Studio.firstSlot(orders,[1],day,780),{day,start:780,end:800});
  assert.deepEqual(Studio.freeSlots(orders,1,day,1260),[]);
  assert.deepEqual(Studio.freeSlots(orders,4,day,0),[{day,start:540,end:1260}]);
  assert.deepEqual(Studio.freeSlots([{stage:'work',bayId:2}],2,day),[]);
  for (const slot of Studio.freeSlots(orders,1,day,540)) assert.equal(Studio.bookingError({id:'new',stage:'inspect',bayId:1,slot},orders),'');
});

const source=readFileSync(new URL('../locale.js',import.meta.url),'utf8');
const locale=(search='',pref={})=>vm.runInNewContext(source+'\nL',{location:{search},localStorage:{getItem:()=>JSON.stringify(pref)},URLSearchParams});
test('Language and currency are independent and URLs can override saved settings',()=>{
  const l=locale('?lang=en&cur=USD',{lang:'ru',cur:'RUB'});
  assert.equal(l.money(100000),'$1,100');
  assert.equal(l.base(1100),100000);
  assert.equal(l.money(4800),'$52.80');
  assert.equal(l.base(l.input(12345.67),12345.67),12345.67);
  assert.equal(l.input(l.base(99.95)),99.95);
  assert.equal(l.text('Новый заказ'),'New order');
  assert.equal(locale('?lang=en&cur=RUB').money(100000),'100,000 ₽');
  assert.equal(locale('?lang=ru&cur=USD').text('Новый заказ'),'Новый заказ');
  assert.equal(locale('',{lang:'en',cur:'USD'}).cur,'USD');
  assert.equal(locale().cur,'RUB');
  assert.equal(l.ui`<option value="Заказ">${'Заказ'}</option><span>Новый заказ</span>`,'<option value="Заказ">Заказ</option><span>New order</span>');
});

test('English detailer labels leave checklist data and staff identifiers intact',async()=>{
  const {demoState}=await import('../demo-seed.mjs');
  const car=demoState().orders.find(o=>o.id==='RD-2419');
  const en=locale('?lang=en'),ru=locale('?lang=ru');
  const before=structuredClone(car);
  assert.deepEqual(car.checklist.map(item=>en.display(item.text)),[
    'Wash the car','Inspect the vehicle and mark any damage','Record materials used','Quality check','Take after photos'
  ]);
  assert.equal(en.staffName(car.masterName),'Denis Kravtsov');
  assert.equal(ru.staffName(car.masterName),'Денис Кравцов');
  assert.equal(en.staffName('Иван Петров'),'Ivan Petrov');
  assert.equal(en.staffName('Ben Smith'),'Ben Smith');
  assert.equal(en.text('Чистая маржа'),'Estimated job margin');
  assert.equal(ru.text('Чистая маржа'),'Чистая маржа');
  assert.deepEqual(car,before);
});
