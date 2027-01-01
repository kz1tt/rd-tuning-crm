import './crm-domain.js';
import {randomUUID} from 'node:crypto';

const D=globalThis.Studio;
const reject=(message,status=422)=>{throw Object.assign(Error(message),{status})};
const conflict=()=>reject('Карточка уже изменена. Открыта свежая версия. Проверьте поля и повторите правку.',409);
const numeric=(row,key,max=1e9)=>{
  const n=Number(row[key]??0);
  if(!Number.isFinite(n)||n<0||n>max)reject('Проверьте сумму или количество. Отрицательные значения недопустимы.');
  row[key]=n;
};
const staffCosts=['masterPct','filmCostPerM','consumablesCost'];
const masterLocked=['price','prepayment','bonusRedeemed','clientPhone','masterName'];
function normalizeOrder(row,old,at,state){
  if(!String(row.carModel||'').trim()||!String(row.clientName||'').trim())reject('Заполните автомобиль и имя клиента.');
  if(!['new','inspect','work','qc','ready'].includes(row.stage))reject('Неизвестный этап заказа.');
  if(row.bayId!=null&&![1,2,3,4].includes(row.bayId))reject('Укажите существующий бокс.');
  if(!row.bayId)row.slot=null;
  if(row.bayId&&!row.slot)row.slot=D.slot(row);
  if(row.spanDays!=null && (!Number.isSafeInteger(Number(row.spanDays)) || Number(row.spanDays)<1))
    reject('Укажите длительность заказа в целых днях');
  for(const key of ['price','prepayment','bonusRedeemed','filmMeters','filmWasteMeters','filmCostPerM','consumablesCost','masterPct'])numeric(row,key,key==='masterPct'?100:1e9);
  if(row.prepayment+row.bonusRedeemed>row.price)reject('Оплата и списанные бонусы превышают сумму заказа.');
  if(!row.rollId){
    if(row.stage!=='new'&&(row.filmMeters||row.filmWasteMeters))reject('Выберите рулон для резерва или списания плёнки.');
  }else{
    const roll=state.rolls.find(x=>x.id===row.rollId);
    if(!roll)reject('Выбранный рулон отсутствует на складе.');
    if(!old||row.rollId!==old.rollId)row.filmCostPerM=roll.costPerM;
  }
  const delta=D.meters(row.prepayment-Number(old?.prepayment||0));
  const history=old?.payments||[];
  row.payments=delta?[...history,{id:randomUUID(),amount:delta,at}]:history;
  row.completedAt=D.finished(row)?old?.completedAt||at:null;
}

// One atomic command may affect several records. Compare only edited fields,
// retaining current values for every field the operator did not touch.
export function applyChanges(state,commands,user,at=new Date().toISOString()){
  if(!Array.isArray(commands)||!commands.length)reject('Ожидался список изменений.',400);
  const next=Object.fromEntries(D.keys.map(k=>[k,[...(state[k]||[])]]));
  const owner=user.role==='owner',master=user.role==='master';
  const rescheduled=new Set();
  for(const cmd of commands){
    const {kind,id,op,values={},was={}}=cmd;
    if(!D.keys.includes(kind)||!['add','patch','remove'].includes(op)||typeof id!=='string'||!id||id.length>120)reject('Неверное изменение.');
    if(!owner&&(op==='remove'||kind==='rolls'||kind==='settings'||master&&kind==='clients'))reject('Недостаточно прав для этой операции.',403);
    const rows=next[kind],index=rows.findIndex(o=>o.id===id),old=rows[index];
    if((op==='add')===Boolean(old))conflict();
    if(master&&old&&old.masterName!==user.name)reject('Заказ назначен другому мастеру.',403);
    if(op==='remove'){
      if((old.version||0)!==cmd.version)conflict();
      if(kind==='orders'&&(old.prepayment||old.payments?.length||old.bonusRedeemed))reject('Заказ с историей платежей нельзя удалить.');
      if(kind==='rolls'&&next.orders.some(o=>o.rollId===id))reject('Рулон используется в заказах.');
      rows.splice(index,1);
      continue;
    }
    const row=old?{...old}:{id,createdAt:at};
    for(const [field,value] of Object.entries(values)){
      if(D.serverFields.has(field)||field==='id'||field==='bonusRedeemed')continue;
      if(kind==='orders'&&!owner && (staffCosts.includes(field)||master&&masterLocked.includes(field)))continue;
      if(old&&(!Object.hasOwn(was,field)||!D.eq(old[field],was[field])&&!D.eq(old[field],value)))conflict();
      row[field]=value;
    }
    if(kind==='orders'){
      if(!owner&&!old)Object.assign(row,{masterPct:30,consumablesCost:0,filmCostPerM:0});
      if(master&&!old)Object.assign(row,{masterName:user.name,price:0,clientPhone:'',prepayment:0});
      normalizeOrder(row,old,at,next);
      if(!old || ['slot','stage','bayId','spanDays'].some(k=>k in values))rescheduled.add(id);
    }
    if(kind==='rolls'){
      for(const field of ['costPerM','totalM','baseUsedM'])numeric(row,field);
      if(!row.totalM||!String(row.name||'').trim())reject('Укажите длину и название рулона.');
    }
    if(kind==='settings'){
      if(id!=='studio')reject('Неизвестная настройка.');
      numeric(row,'taxPct',50); numeric(row,'planTarget');
    }
    row.version=(old?.version||0)+1;
    row.updatedAt=at;
    if(old)rows[index]=row;
    else if(kind==='orders')rows.unshift(row);
    else rows.push(row);
  }
  // The planner can move a chain of orders in a single transaction.
  // Validate their final positions, not temporary overlaps during the move.
  for(const order of next.orders){
    if(!rescheduled.has(order.id))continue;
    const error=D.bookingError(order,next.orders);
    if(error)reject(error,409);
  }
  const error=D.stockError(next,state);
  if(error)reject(error,409);
  return next;
}

export function changeStore(store,body,user,commit){
  if(typeof body?.requestId!=='string'||!body.requestId)reject('Отсутствует номер изменения.',400);
  const recent=store.recentChanges||[];
  if(recent.includes(body.requestId))return;
  const before=store.crmState;
  const next=applyChanges(before,body.changes,user);
  const updated={...store,crmState:next,recentChanges:[body.requestId,...recent].slice(0,2000)};
  commit(updated);
  Object.assign(store,updated);
}
