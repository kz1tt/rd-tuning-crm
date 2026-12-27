import { randomUUID } from 'node:crypto';

const reject = message => { throw Object.assign(Error(message), {status:409}); };
const stamp = () => new Date().toISOString();
export const phoneKey = phone => String(phone||'').replace(/\D/g,'').replace(/^8(\d{10})$/,'7$1');
const accountKey = o => phoneKey(o.clientPhone || o.phone);

function post(book,account,entry){
  if (account.balance+entry.amount<0) reject('Недостаточно бонусов. Проверьте уже списанные суммы.');
  account.balance+=entry.amount;
  if(entry.amount>0)account.totalEarned+=entry.amount;
  else if(entry.type==='redeem')account.totalSpent-=entry.amount;
  else if(entry.type==='expire')account.expired=(account.expired||0)-entry.amount;
  else account.totalEarned+=entry.amount;
  const tx={id:randomUUID(),at:stamp(),phone:account.phone,clientName:account.name,...entry};
  book.ledger.unshift(tx);
  return tx;
}

function accountFor(book,key,name,phone){
  if(book.balances[key])return book.balances[key];
  const a=book.balances[key]={name,phone,balance:0,totalEarned:0,totalSpent:0};
  const welcome=Math.round(book.rules.welcomeBonus||0);
  if(welcome)post(book,a,{amount:welcome,type:'welcome',note:'Приветственные бонусы',by:'Система'});
  return a;
}

// The unspent portion is the newest tail of credits (FIFO).
// An opening balance without a dated entry is never silently written off.
export function expire(book,now=Date.now()){
  const days=book.rules.expireDays;
  if(!days)return false;
  const cutoff=now-days*86400000;
  const pending=new Map(),due=new Map();
  for(const tx of book.ledger) {
    if(tx.amount<=0)continue;
    const k=accountKey(tx),a=book.balances[k];
    if(!a)continue;
    const remaining=pending.get(k)??a.balance;
    const amount=Math.min(remaining,tx.amount);
    pending.set(k,remaining-amount);
    if(amount>0 && Date.parse(tx.at)<=cutoff)due.set(k,(due.get(k)||0)+amount);
  }
  for(const [k,n] of due)post(book,book.balances[k],{
    amount:-n,type:'expire',by:'Система',note:'Истёк срок бонусов',at:new Date(now).toISOString()
  });
  return due.size>0;
}

// A ready car and a fully settled invoice are independent transitions.
export function settle(book,order,old){
  const k=accountKey(order),rules=book.rules, id=order.id;
  const eligible=o=>o && o.stage==='ready' && o.price>0 && !globalThis.Studio.due(o);
  const existing=book.creditedOrderIds.includes(id);
  if(old && (existing||old.bonusRedeemed) && k!==accountKey(old))
    reject('Телефон связан с бонусной операцией. Проверьте карточку клиента.');
  if(existing){
    // Historical credits lack the original rate. Do not silently recalculate them.
    const original=book.ledger.find(tx=>tx.orderId===id && tx.type==='credit' && tx.rate!=null);
    if(!original)return;
    const desired=eligible(order)&&order.price>=original.min
      ? Math.round(order.prepayment*original.rate/100) : 0;
    const delta=desired-(original.net??original.amount);
    if(delta) {
      post(book,book.balances[k],{orderId:id,type:'correction',amount:delta,note:'Перерасчёт кэшбэка',by:'Система'});
      original.net=desired;
    }
    return;
  }
  if(!rules.enabled||!rules.autoCreditOnReady||!eligible(order)||order.price<rules.minOrderSum||!k)return;
  if(eligible(old)&&accountKey(old))return;
  const amount=Math.round(order.prepayment*rules.cashbackPct/100);
  if(!amount)return;
  const a=accountFor(book,k,order.clientName,order.clientPhone);
  post(book,a,{type:'credit',rate:rules.cashbackPct,min:rules.minOrderSum,orderId:id,amount,
    note:'Оплачен заказ '+order.carModel,by:'Система'});
  book.creditedOrderIds.push(id);
}

export function transact(next,body,actor){
  const book=next.loyalty;
  const by=actor.name;
  const key=accountKey(body);
  const amount=Number(body.amount);
  const id=String(body.requestId||'').slice(0,100);
  if(!key||!Number.isSafeInteger(amount)||!amount)reject('Проверьте номер телефона и сумму.');
  const repeat=id && book.ledger.find(tx=>tx.requestId===id);
  if(repeat)return repeat;
  if(body.type==='adjust' && actor.role==='owner'){
    const a=accountFor(book,key,String(body.clientName||'Клиент'),body.phone);
    return post(book,a,{type:'adjust',amount,note:'Ручная корректировка',by,requestId:id});
  }
  if(body.type!=='redeem'||!book.rules.enabled||amount<=0)reject('Операция недоступна.');
  const order=next.crmState.orders.find(o=>o.id===body.orderId);
  const a=book.balances[key];
  if(!order||!a||key!==accountKey(order))reject('Проверьте клиента и заказ.');
  const limit=Math.round(order.price*book.rules.maxRedeemPct/100)-(order.bonusRedeemed||0);
  if(amount>Math.min(limit,globalThis.Studio.due(order),a.balance))reject('Проверьте остаток и лимит бонусов.');
  const old={...order};
  order.bonusRedeemed=(order.bonusRedeemed||0)+amount;
  order.version=(order.version||0)+1;
  order.updatedAt=stamp();
  const tx=post(book,a,{type:'redeem',amount:-amount,orderId:order.id,requestId:id,by,note:'Списание за '+order.carModel});
  settle(book,order,old);
  return tx;
}
