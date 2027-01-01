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
  const OPEN = 540, CLOSE = 1260;
  const DAY_MS = 86400000, LAST_DATE = Date.parse('9999-12-31');
  const slot = o => o.slot || {day:day(),start:OPEN,end:CLOSE};
  const spanDays = o => Number(o.spanDays ?? 1);
  // Calendar days in the studio's timezone. A vehicle stays in its bay from
  // check-in on the first day until pickup on the last day, inclusive.
  function lastDay(o) {
    const first = slot(o).day;
    const duration = spanDays(o);
    if (duration===1) return first;
    const utc = Date.parse(first)+(duration-1)*DAY_MS;
    if (!Number.isSafeInteger(duration) || duration<1 || !Number.isFinite(utc) || utc>LAST_DATE) return '';
    return new Date(utc).toISOString().slice(0,10);
  }
  // The utilization report also includes completed appointments.
  function bookedMinutes(o,from,to) {
    if (!o.bayId || !o.slot || o.slot.day>to) return 0;
    const final = lastDay(o);
    if (final<from) return 0;
    const first = o.slot.day<from ? from : o.slot.day;
    const last = final>to ? to : final;
    const days = (Date.parse(last)-Date.parse(first))/DAY_MS;
    const start = first===o.slot.day ? o.slot.start : OPEN;
    const end = last===final ? o.slot.end : CLOSE;
    return days*(CLOSE-OPEN)+end-start;
  }
  function slotOn(o,date) {
    if (!o.bayId || finished(o)) return null;
    // Legacy undated cars remain unavailable until dated or released.
    if (!o.slot) return {day:date,start:OPEN,end:CLOSE};
    const s = o.slot;
    if (date<s.day) return null;
    const last = lastDay(o);
    if (date>last) return null;
    return {day:date,start:date===s.day?s.start:OPEN,end:date===last?s.end:CLOSE};
  }
  const occupied = (o,date=day()) => !!slotOn(o,date);
  function active(o,date=day(),at=nowMinutes()) {
    const interval = slotOn(o,date);
    return !!interval && at>=interval.start && at<interval.end;
  }
  function busySlots(orders,bayId,date) {
    return orders.filter(o=>+o.bayId===+bayId).map(o=>slotOn(o,date)).filter(Boolean).sort((a,b)=>a.start-b.start);
  }
  // Touching bookings do not overlap.
  function freeSlots(orders, bayId, date, after=OPEN) {
    const slots = [];
    let start = Math.max(OPEN,after);
    const busy = busySlots(orders,bayId,date);
    for (const interval of [...busy,{start:CLOSE,end:CLOSE}]) {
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
      s.start<OPEN || s.start>=CLOSE || s.end<=OPEN || s.end>CLOSE || (spanDays(o)===1 && s.start>=s.end))
      return 'Укажите дату и время работы бокса с 09:00 до 21:00';
    if (!lastDay(o)) return 'Укажите длительность заказа в целых днях';
    if (s.day>day() && ['work','qc'].includes(o.stage)) return 'Для будущей записи выберите этап заявки или приёмки';
    for (const other of orders) {
      if (other===o || (o.id && other.id===o.id) || +other.bayId!==+o.bayId || finished(other)) continue;
      // Continuous stays can intersect only if they overlap on their first common date.
      const date = other.slot?.day>s.day ? other.slot.day : s.day;
      const proposed = slotOn(o,date);
      const busy = slotOn(other,date);
      if (proposed && busy && busy.start<proposed.end && busy.end>proposed.start) {
        const onDay = spanDays(o)>1 || spanDays(other)>1 ? ' '+date : '';
        return 'Бокс '+o.bayId+' занят'+onDay+' с '+clock(busy.start)+' до '+clock(busy.end)+'. Выберите другое время.';
      }
    }
    return '';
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
  globalThis.Studio={chatArchive,accepted,boardOrders,customers,keys,day,setZone(z){zone=z||zone},clock,minutes,nowMinutes,eq,due,finished,slot,spanDays,lastDay,slotOn,occupied,active,busySlots,bookedMinutes,
    freeSlots,firstSlot,quote,bookingError,inventory,mode,stockError,changes,payments,serverFields,meters};
})();
