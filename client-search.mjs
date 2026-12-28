// Search only CRM-owned customer records. Returned cards deliberately omit
// LTV, prices, margins, staff/private notes and loyalty transaction history.
const str=value=>typeof value==='string'?value.trim():'';
const normalize=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/ё/g,'е').trim();
const digits=value=>String(value??'').replace(/\D/g,'');
const compact=value=>normalize(value).replace(/[^\p{L}\p{N}]/gu,'');
const plateLetters={а:'a',в:'b',е:'e',к:'k',м:'m',н:'h',о:'o',р:'p',с:'c',т:'t',у:'y',х:'x'};
const plateKey=value=>compact(value).replace(/[авекмнорстух]/g,c=>plateLetters[c]);
function phoneKey(value){
  let n=digits(value);
  if(/^8\d{10}$/.test(n))n='7'+n.slice(1);
  if(/^9\d{9}$/.test(n))n='7'+n;
  return /^\d{10,15}$/.test(n)?n:'';
}
function phoneLabel(key){return key?'+'+key:''}
function phoneAliases(value){
  const n=digits(value),k=phoneKey(value);
  const variants=[n,k];
  if(/^7\d{10}$/.test(k))variants.push('8'+k.slice(1),k.slice(1));
  return variants.filter(Boolean);
}
function uniq(values){return [...new Set(values.filter(Boolean))]}
const orderNumber=o=>o.number?'RD-'+String(o.number).padStart(4,'0'):str(o.id).length>12?'RD-'+o.id.slice(-7).toUpperCase():str(o.id);
const dateValue=value=>str(value)&&Number.isFinite(Date.parse(value))?Date.parse(value):0;
function addCar(g,car,plate){
  const c=str(car),p=str(plate);
  if(!c&&!p)return;
  g.cars.push([c,p].filter(Boolean).join(' · '));
  g.fields.push(c,p);
  if(p)g.plates.push(p);
}
function groupClients(store,day){
  const groups=new Map();
  const group=(key,phone,name)=>{
    if(!groups.has(key))groups.set(key,{key,name:str(name)||'Клиент',phone:str(phone),cars:[],plates:[],fields:[],orders:[],services:[],latest:0,lastVisit:'',lastService:'',lastOrderAt:0,balance:0});
    const g=groups.get(key);
    if(str(name))g.fields.push(str(name));
    if(!g.phone&&str(phone))g.phone=str(phone);
    return g;
  };
  for(const c of store.crmState?.clients||[]){
    const k=phoneKey(c.phone),g=group(k?'phone:'+k:'client:'+c.id,k?str(c.phone):'',c.name);
    if(str(c.name))g.name=str(c.name);
    // Keep an invalid legacy phone searchable, but never offer it for linking.
    g.fields.push(c.phone,c.lastService,c.lastVisitDate,c.email,c.id,c.notes);
    addCar(g,c.car,c.plate);
    if(c.lastVisitDate)g.lastVisit=str(c.lastVisitDate);
    if(c.lastService){g.lastService=str(c.lastService);g.services.push(g.lastService)}
  }
  for(const o of store.crmState?.orders||[]){
    const k=phoneKey(o.clientPhone);
    if(!k&&!str(o.clientName))continue;
    const g=group(k?'phone:'+k:'order:'+o.id,k?str(o.clientPhone):'',o.clientName);
    const created=Math.max(dateValue(o.createdAt),dateValue(o.updatedAt),dateValue(o.completedAt));
    g.lastOrderAt=Math.max(created,g.lastOrderAt);
    g.fields.push(o.clientPhone,o.id,orderNumber(o),o.carVin,o.carColor,o.createdAt,o.completedAt,o.dueDate,o.notes);
    for(const d of [o.createdAt,o.completedAt])if(dateValue(d)){const iso=day(new Date(d));g.fields.push(iso,iso.split('-').reverse().join('.'));}
    addCar(g,o.carModel,o.carPlate);
    const services=Array.isArray(o.services)?o.services.map(str).filter(Boolean):[];
    g.services.push(...services);
    g.orders.push({number:orderNumber(o),stage:str(o.stage),date:o.completedAt||'',car:str(o.carModel),services});
    if(o.stage==='ready'&&dateValue(o.completedAt)>=g.latest&&dateValue(o.completedAt)){
      g.latest=dateValue(o.completedAt);
      g.lastVisit=day(new Date(g.latest));
      g.lastService=services[0]||'Детейлинг';
    }
    if(!g.lastVisit)g.lastVisit='Активный заказ';
    if(!g.lastService&&services.length)g.lastService=services[0];
  }
  for(const [key,a] of Object.entries(store.loyalty?.balances||{})){
    const k=phoneKey(a.phone)||phoneKey(key);
    if(!k)continue;
    const g=group('phone:'+k,str(a.phone)||phoneLabel(k),a.name);
    g.balance=Math.max(0,Number(a.balance)||0);
  }
  return [...groups.values()];
}
function score(g,query){
  const fields=uniq([g.name,...g.fields,...g.services]).map(normalize);
  const q=normalize(query);
  const allDigits=digits(q);
  const onlyPhone=/^[\d\s()+.\-]+$/.test(q)&&allDigits.length>=3;
  const phones=phoneAliases(g.phone);
  if(onlyPhone){
    const normalizedPhone=phoneKey(q);
    if(normalizedPhone&&phones.includes(normalizedPhone))return 1000;
    if(phones.some(p=>p.includes(allDigits)))return 550+allDigits.length;
  }
  if(normalize(g.name)===q)return 900;
  const plate=plateKey(q);
  if(plate.length>=3&&g.plates.some(p=>plateKey(p)===plate))return 850;
  const compactQ=compact(q);
  // Compact matching handles VIN, registration number and order number.
  const compactFields=fields.map(compact);
  const hasCompact=compactQ.length>=3&&(compactFields.some(f=>f.includes(compactQ))||g.plates.some(p=>plateKey(p).includes(plate)));
  const tokens=q.split(/[\s,;]+/).filter(Boolean);
  if(!tokens.length)return -1;
  let points=0;
  for(const token of tokens){
    const t=compact(token),numeric=/^\d+$/.test(t);
    if(normalize(g.name).includes(token))points+=30;
    else if(fields.some(f=>f.includes(token)))points+=12;
    else if(t.length>=2&&compactFields.some(f=>f.includes(t)))points+=10;
    else if(numeric&&t.length>=2&&phones.some(p=>p.includes(t)))points+=18;
    else if(t.length>=2&&g.plates.some(p=>plateKey(p).includes(plateKey(t))))points+=15;
    else return hasCompact?40:-1;
  }
  return points+(hasCompact?30:0);
}
export function searchClients(store,query,{offset=0,limit=20,day=(d)=>d.toISOString().slice(0,10)}={}){
  if(typeof query!=='string'||query.length>160||compact(query).length<2)throw new TypeError('Введите не менее двух символов для поиска (не более 160).');
  if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>50)throw new TypeError('Проверьте параметры страницы.');
  const found=groupClients(store,day).map(g=>({g,score:score(g,query)})).filter(x=>x.score>=0).sort((a,b)=>b.score-a.score||b.g.lastOrderAt-a.g.lastOrderAt||a.g.name.localeCompare(b.g.name,'ru')||a.g.key.localeCompare(b.g.key));
  const clients=found.slice(offset,offset+limit).map(({g})=>({
    key:g.key,name:g.name,phone:g.phone,cars:uniq(g.cars).slice(0,10),
    lastVisit:g.lastVisit,lastService:g.lastService,balance:g.balance,services:uniq(g.services).slice(0,10),
    history:g.orders.filter(o=>o.stage==='ready'&&dateValue(o.date)).sort((a,b)=>dateValue(b.date)-dateValue(a.date)).slice(0,10).map(o=>({date:day(new Date(o.date)),car:o.car,services:o.services}))
  }));
  return {clients,total:found.length,offset,limit};
}
