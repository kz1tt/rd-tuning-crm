// Shared by the browser and the server. Studio slots use local wall time, in minutes.
(() => {
  const keys = ['orders', 'clients', 'rolls', 'settings'];
  let zone = 'Europe/Moscow';
  function day(date = new Date(), offset = 0) {
    const s = new Intl.DateTimeFormat('sv-SE', { timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit' }).format(date);
    return offset ? new Date(Date.parse(s) + 86400000 * offset).toISOString().slice(0,10) : s;
  }
  function clock(min) {return String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0')}
  function minutes(value) {const [h,m] = String(value).split(':').map(Number); return h*60+m}
  function nowMinutes() {
    return minutes(new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit'}).format(new Date()));
  }
  const eq = (a,b) => JSON.stringify(a??null) === JSON.stringify(b??null);
  const due = o => Math.max(0, (Number(o.price)||0)-(Number(o.bonusRedeemed)||0)-(Number(o.prepayment)||0));
  const finished = o => o.stage === 'ready';
  const accepted = o => ['inspect','work','qc','ready'].includes(o.stage);
  function boardOrders(orders,scope='home'){
    return scope==='all'?orders:orders.filter(accepted);
  }
  const occupied = (o, date=day()) => !!o.bayId && !finished(o) && (!o.slot || o.slot.day===date);
  const active = o => occupied(o) && (!o.slot || (nowMinutes()>=o.slot.start && nowMinutes()<o.slot.end));
  const slot = o => o.slot || {day:day(),start:540,end:1260};
  // Opening hours are expressed in studio-local minutes. Touching bookings do not overlap.
  function freeSlots(orders, bayId, date, after=540) {
    const slots = [];
    let start = Math.max(540,after);
    const busy = orders.filter(o=>+o.bayId===bayId && occupied(o,date)).map(slot).sort((a,b)=>a.start-b.start);
    for (const interval of [...busy,{start:1260,end:1260}]) {
      if (start < interval.start) slots.push({day:date,start,end:interval.start});
      start = Math.max(start,interval.end);
    }
    return slots;
  }
  function firstSlot(orders, bayIds, date, after) {
    const options = bayIds.flatMap(id=>freeSlots(orders,id,date,after));
    const first = options.sort((a,b)=>a.start-b.start || b.end-a.end)[0];
    return first ? {...first,end:Math.min(first.start+120,first.end)} : null;
  }

  function quote(services, mult) {
    const picked = services.map(s=>({...s,price:Math.round(s.base*mult/1000)*1000}));
    const total = picked.reduce((sum,s)=>sum+s.price,0);
    const meters = picked.reduce((sum,s)=>sum+(s.meters||0)*(mult>1.15?1.1:1),0);
    const days = picked.reduce((sum,s)=>sum+s.days,0);
    return {picked,total,meters:Math.round((meters+1e-9)*10)/10,days:Math.max(1,Math.ceil(days))};
  }

  function bookingError(o,orders) {
    if (!o.bayId || finished(o)) return '';
    const s=slot(o);
    if (!/^\d{4}-\d\d-\d\d$/.test(s.day) || !Number.isFinite(Date.parse(s.day)) ||
      new Date(s.day).toISOString().slice(0,10)!==s.day || !Number.isInteger(s.start) || !Number.isInteger(s.end) ||
      s.start<540 || s.end>1260 || s.start>=s.end) return 'Укажите дату и время работы бокса с 09:00 до 21:00';
    if (s.day>day() && ['work','qc'].includes(o.stage)) return 'Для будущей записи выберите этап заявки или приёмки';
    const clash=orders.find(x=>x.id!==o.id && +x.bayId===+o.bayId && occupied(x,s.day) && slot(x).start<s.end && slot(x).end>s.start);
    return clash ? 'Бокс '+o.bayId+' занят с '+clock(slot(clash).start)+' до '+clock(slot(clash).end)+'. Выберите другое время.' : '';
  }
  const meters = n => Math.round(n*100)/100;
  const mode = o => !o.rollId || o.stage==='new' ? 'estimate' : o.stage==='inspect' ? 'reserve' : 'used';
  function inventory(roll,orders) {
    let used=Number(roll.baseUsedM)||0,reserved=0;
    for(const o of orders) {
      if(o.rollId!==roll.id)continue;
      const n=(Number(o.filmMeters)||0)+(Number(o.filmWasteMeters)||0);
      if(mode(o)==='used')used+=n;
      if(mode(o)==='reserve')reserved+=n;
    }
    const total=Number(roll.totalM)||0;
    const left=meters(total-used-reserved);
    return {used:meters(used),reserved:meters(reserved),left,total,pct:total?Math.min(100,Math.max(0,Math.round(left/total*100))):0};
  }
  function stockError(next,prior) {
    for(const roll of next.rolls){
      const stock=inventory(roll,next.orders);
      const old=prior?.rolls.find(r=>r.id===roll.id);
      if(stock.left<0 && (!old || inventory(old,prior.orders).left>stock.left))
        return roll.name+': не хватает '+meters(-stock.left)+' м. Выберите другой рулон или уменьшите расход.';
    }
    return '';
  }
  const serverFields = new Set(['version','number','payments','createdAt','updatedAt','completedAt','__proto__','prototype','constructor']);
  function changes(before,after) {
    const result=[];
    for(const kind of keys) {
      const byId=new Map((before[kind]||[]).map(r=>[r.id,r]));
      for(const row of after[kind]||[]) {
        const old=byId.get(row.id);
        byId.delete(row.id);
        const values={},was={};
        for(const [k,v] of Object.entries(row)){
          if(k==='id'||serverFields.has(k)||v===undefined)continue;
          if(!old||!eq(old[k],v)){values[k]=v;if(old)was[k]=old[k]??null}
        }
        if(!old||Object.keys(values).length) result.push({kind,id:row.id,op:old?'patch':'add',values,was});
      }
      for(const old of byId.values())result.push({kind,id:old.id,op:'remove',version:old.version||0});
    }
    return structuredClone(result);
  }
  function payments(o,from,to) {
    return (o.payments||[]).reduce((sum,p)=>{
      if(!p.at)return sum;
      const d=day(new Date(p.at));
      return d>=from && d<=to ? sum+Number(p.amount) : sum;
    },0);
  }
  // Compare calendar dates in the studio's zone, not the manager's device zone.
  function customers(state,now=new Date()){
    const byKey=new Map();
    const key=(phone,id)=>String(phone||'').replace(/\D/g,'').replace(/^8(\d{10})$/,'7$1') || 'order:'+id;
    const label=(car,plate)=>car+(plate?' · '+plate:'');
    for(const c of state.clients){
      byKey.set(key(c.phone,c.id),{...c,cars:[label(c.car,c.plate)],orderIds:[]});
    }
    const today=Date.parse(day(now));
    for(const o of state.orders){
      if(!o.clientName || o.clientName.startsWith('Заявка'))continue;
      const k=key(o.clientPhone,o.id);
      const c=byKey.get(k)||{id:'CL-'+o.id,name:o.clientName,phone:o.clientPhone||'',
        car:o.carModel,plate:o.carPlate,cars:[],orderIds:[],ltv:0,visits:0,nextTouchDays:null,
        lastVisitDate:'Активный заказ',touchReason:'Контрольный осмотр после выдачи'};
      c.orderIds.push(o.id);
      const car=label(o.carModel,o.carPlate);
      if(!c.cars.includes(car))c.cars.push(car);
      c.ltv=(Number(c.ltv)||0)+(Number(o.prepayment)||0);
      if(finished(o) && Number.isFinite(Date.parse(o.completedAt))){
        c.visits=(c.visits||0)+1;
        const at=Date.parse(o.completedAt);
        if(c.latest==null || at>c.latest){
          c.latest=at;
          c.car=o.carModel;c.plate=o.carPlate;
          c.lastService=o.services?.[0]||'Детейлинг';
          const date=day(new Date(at));
          c.lastVisitDate=date.split('-').reverse().join('.');
          c.nextTouchDays=14-Math.round((today-Date.parse(date))/86400000);
          c.touchReason='Контрольный осмотр через 14 дней после выдачи авто';
        }
      }
      byKey.set(k,c);
    }
    return [...byKey.values()];
  }
  // Keep the entire history; only the 100 most recently active conversations
  // are presented in the inbox. New messages change updatedAt on each channel.
  function chatArchive(chats,limit=100){
    const sorted=[...chats].sort((a,b)=>(Date.parse(b.updatedAt)||0)-(Date.parse(a.updatedAt)||0)||String(a.id).localeCompare(String(b.id)));
    return {active:sorted.slice(0,limit),archive:sorted.slice(limit)};
  }
  globalThis.Studio={chatArchive,accepted,boardOrders,customers,keys,day,setZone(z){zone=z||zone},clock,minutes,nowMinutes,eq,due,finished,slot,occupied,active,
    freeSlots,firstSlot,quote,bookingError,inventory,mode,stockError,changes,payments,serverFields,meters};
})();
