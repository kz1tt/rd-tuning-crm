// Historic response timing is based on the first unanswered incoming message,
// not on opening/reading the conversation. Work hours match the studio planner.
export function workingMinutes(start,end,zone='Europe/Moscow'){
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return 0;
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const wall=t=>{const p=Object.fromEntries(fmt.formatToParts(t).map(x=>[x.type,x.value]));return {day:Date.UTC(+p.year,+p.month-1,+p.day),min:+p.hour*60 + +p.minute+(t%60000)/60000}};
  const a=wall(start),b=wall(end);
  if(a.day===b.day)return Math.max(0,Math.min(1260,b.min)-Math.max(540,a.min));
  return Math.max(0,1260-Math.max(540,a.min))+Math.max(0,Math.min(1260,b.min)-540)+Math.max(0,(b.day-a.day)/86400000-1)*720;
}
const isIncoming=m=>m.dir==='in'&&!['system','deleted'].includes(m.providerType);
const isAnswer=m=>m.dir==='out'&&!['failed'].includes(m.status);
export function managerReport(store,{from,to,channel='all',zone='Europe/Moscow',now=Date.now()}){
  const dayFmt=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
  const inPeriod=ms=>Number.isFinite(ms)&&ms<=now&&dayFmt.format(ms)>=from&&dayFmt.format(ms)<=to;
  const rows=new Map();
  const staff=store.staff.filter(s=>['manager','owner'].includes(s.role));
  const rowFor=(id,name)=>{
    const s=staff.find(x=>x.id===id)||(!id&&name?staff.find(x=>x.name===name):null);
    const key=s?.id||'unassigned';
    if(!rows.has(key))rows.set(key,{id:key,name:s?.name||'Не определён',role:s?.role||'',handled:new Set(),unanswered:new Set(),responses:[],booked:new Set(),accepted:0,missed:0});
    return rows.get(key);
  };
  staff.forEach(s=>rowFor(s.id,s.name));
  const orders=new Map(store.crmState.orders.map(o=>[o.id,o]));
  // Index only the cohort already counted below. An open conversation can
  // have both earlier replies and a more recent, unanswered message.
  const chatsById=new Map(), waitingAt=new Map(), missedCalls=[];
  for(const chat of store.chats){
    if(channel!=='all'&&chat.channel!==channel)continue;
    chatsById.set(chat.id,chat);
    let pending=null,first=null;
    for(const m of [...chat.messages].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))){
      const at=Date.parse(m.at);if(!Number.isFinite(at)||at>now)continue;
      if(isIncoming(m)){if(pending===null)pending=at;continue;}
      if(!isAnswer(m))continue;
      if(pending!==null){
        if(inPeriod(pending)){
          const r=rowFor(m.senderId,m.sender);
          r.handled.add(chat.id);r.responses.push(workingMinutes(pending,at,zone));
          if(!first)first=r;
        }
        pending=null;
      }
    }
    if(pending!==null&&inPeriod(pending)){
      rowFor(chat.assignedId,chat.assignedTo).unanswered.add(chat.id);
      waitingAt.set(chat.id,pending);
    }
    // Conversion is a chat cohort, not message count: one chat with a linked
    // real reservation or accepted order. Unassigned/external answers stay separate.
    const order=orders.get(chat.orderId);
    if(first&&order&&(order.bayId&&order.slot||['inspect','work','qc','ready'].includes(order.stage)))first.booked.add(chat.id);
  }
  if(channel==='all'||channel==='calls')for(const c of store.calls){
    if(!inPeriod(Date.parse(c.at))||c.direction!=='in')continue;
    const s=staff.find(x=>c.ext&&String(x.ext)===String(c.ext));
    const r=rowFor(s?.id,c.managerName);
    if(c.status==='missed'){
      r.missed++;
      missedCalls.push({id:c.id,staffId:r.id});
    }
    else if(Number(c.durationSec)>0)r.accepted++;
  }
  // Multiple people can answer the same chat. Count that conversation once
  // in the team total, and average the original response samples before rounding.
  const team={handled:new Set(),unanswered:new Set(),booked:new Set(),responses:[],accepted:0,missed:0};
  const metrics=r=>({
    handled:r.handled.size,unanswered:r.unanswered.size,booked:r.booked.size,
    conversion:r.handled.size?Math.round(r.booked.size*100/r.handled.size):null,
    avgMinutes:r.responses.length?Math.round(r.responses.reduce((a,b)=>a+b,0)/r.responses.length):null,
    samples:r.responses.length,accepted:r.accepted,missed:r.missed
  });
  const staffRows=[...rows.values()].map(r=>{
    for(const key of ['handled','unanswered','booked'])for(const id of r[key])team[key].add(id);
    for(const duration of r.responses)team.responses.push(duration);
    team.accepted+=r.accepted;
    team.missed+=r.missed;
    return {id:r.id,name:r.name,role:r.role,...metrics(r)};
  });
  function detail(r){
    const channels=new Map();
    for(const id of r.handled){
      const channel=chatsById.get(id).channel;
      if(!channels.has(channel))channels.set(channel,{channel,handled:0,booked:0});
      const item=channels.get(channel);
      item.handled++;
      if(r.booked.has(id))item.booked++;
    }
    const waiting=[...r.unanswered].map(id=>{
      const chat=chatsById.get(id);
      return {id,channel:chat.channel,name:chat.crmClientName||chat.clientName||'',at:waitingAt.get(id)};
    }).sort((a,b)=>a.at-b.at);
    return {channels:[...channels.values()].sort((a,b)=>b.booked-a.booked||b.handled-a.handled),waiting};
  }
  const breakdown={team:detail(team),staff:[...rows.values()].map(r=>({id:r.id,...detail(r)})),missedCalls};
  return {rows:staffRows,summary:metrics(team),breakdown};
}

export function managerStats(store,options){
  return managerReport(store,options).rows;
}
