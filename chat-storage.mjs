// SQLite stores chat metadata and messages separately. The in-process chat
// directory stays lightweight; ingestion accesses one conversation lazily.
// All writes participate in the studio revision transaction.
const ACTIVE_LIMIT=100;
const dateNum=s=>Date.parse(s)||0;
const normalized=s=>String(s??'').toLocaleLowerCase('ru').replace(/ё/g,'е');
const phone=s=>String(s??'').replace(/\D/g,'').replace(/^8(\d{10})$/,'7$1');
const newest='updated_ms DESC,position ASC,id ASC';
const chronological=(a,b)=>dateNum(a.m.at)-dateNum(b.m.at)||a.i-b.i;
function summaryFields(messages){
  let pending=null;
  const ordered=messages.map((m,i)=>({m,i})).sort(chronological);
  for(const {m} of ordered){
    const t=Date.parse(m.at);
    if(m.dir==='in'&&!['system','deleted'].includes(m.providerType)){
      if(pending===null&&Number.isFinite(t))pending=t;
    }else if(m.dir==='out'&&m.status!=='failed')pending=null;
  }
  return {total_messages:messages.length,last_document:ordered.length?JSON.stringify(ordered.at(-1).m):null,waiting_ms:pending};
}
const fields=chat=>Object.fromEntries(Object.keys(chat).filter(k=>k!=='messages').map(k=>[k,chat[k]]));
const searchChat=c=>normalized([c.id,c.channel,c.clientName,c.crmClientName,c.clientPhone,phone(c.clientPhone),c.carHint,c.listingTitle,c.orderId,c.internalNote,c.assignedTo,...(c.pastOrders||[])].join(' '));
const searchMessage=m=>normalized([m.text,m.sender].join(' '));
export function openChatStorage(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS crm_chats (
      id TEXT PRIMARY KEY NOT NULL,
      position INTEGER NOT NULL,
      channel TEXT NOT NULL,
      updated_ms INTEGER NOT NULL,
      unread INTEGER NOT NULL,
      remind_ms INTEGER,
      waiting_ms INTEGER,
      total_messages INTEGER NOT NULL,
      last_document TEXT CHECK(last_document IS NULL OR json_valid(last_document)),
      search_text TEXT NOT NULL,
      phone TEXT NOT NULL,
      document TEXT NOT NULL CHECK(json_valid(document))
    );
    CREATE INDEX IF NOT EXISTS crm_chats_rank ON crm_chats(updated_ms DESC,position ASC,id ASC);
    CREATE INDEX IF NOT EXISTS crm_chats_channel_rank ON crm_chats(channel,updated_ms DESC,position ASC,id ASC);
    CREATE INDEX IF NOT EXISTS crm_chats_phone ON crm_chats(phone);
    CREATE INDEX IF NOT EXISTS crm_chats_reminders ON crm_chats(remind_ms) WHERE remind_ms IS NOT NULL;
    CREATE TABLE IF NOT EXISTS crm_chat_messages (
      chat_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      created_ms INTEGER NOT NULL,
      search_text TEXT NOT NULL,
      document TEXT NOT NULL CHECK(json_valid(document)),
      PRIMARY KEY(chat_id,position),
      FOREIGN KEY(chat_id) REFERENCES crm_chats(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS crm_chat_messages_history ON crm_chat_messages(chat_id,created_ms DESC,position DESC);
  `);
  db.exec('PRAGMA foreign_keys=ON');
  // The cache contains metadata only. Message arrays are fetched on demand and
  // released after a successful transaction, avoiding a full-history rewrite.
  let cache=new Map(db.prepare('SELECT * FROM crm_chats').all().map(row=>[row.id,row]));
  const states=new WeakMap();
  const readAll=db.prepare('SELECT position,document FROM crm_chat_messages WHERE chat_id=? ORDER BY position');
  function readMessages(id){return readAll.all(id).map(row=>JSON.parse(row.document));}
  function makeLazy(chat){
    // Avoid reading the old getter: the transaction has already persisted it.
    const state={messages:null};
    Object.defineProperty(chat,'messages',{enumerable:true,configurable:true,get(){
      return state.messages??=readMessages(chat.id);
    },set(value){state.messages=value;}});
    states.set(chat,state);
    return chat;
  }
  function load(){return [...cache.values()].sort((a,b)=>b.updated_ms-a.updated_ms||a.position-b.position).map(row=>makeLazy(JSON.parse(row.document)));}
  function releaseReads(chats){for(const c of chats){const st=states.get(c);if(st) st.messages=null;}}
  const upsertChat=db.prepare(`INSERT INTO crm_chats(id,position,channel,updated_ms,unread,remind_ms,waiting_ms,total_messages,last_document,search_text,phone,document)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET position=excluded.position,channel=excluded.channel,
      updated_ms=excluded.updated_ms,unread=excluded.unread,remind_ms=excluded.remind_ms,waiting_ms=excluded.waiting_ms,
      total_messages=excluded.total_messages,last_document=excluded.last_document,search_text=excluded.search_text,phone=excluded.phone,document=excluded.document`);
  const upsertMsg=db.prepare(`INSERT INTO crm_chat_messages(chat_id,position,created_ms,search_text,document) VALUES(?,?,?,?,?)
      ON CONFLICT(chat_id,position) DO UPDATE SET created_ms=excluded.created_ms,search_text=excluded.search_text,document=excluded.document`);
  const dropTail=db.prepare('DELETE FROM crm_chat_messages WHERE chat_id=? AND position>=?');
  const dropChat=db.prepare('DELETE FROM crm_chats WHERE id=?');
  function stage(chats){
    if(!Array.isArray(chats)||chats.some(c=>!c?.id)||new Set(chats.map(c=>String(c.id))).size!==chats.length)throw Error('Проверьте номера диалогов в архиве.');
    const next=new Map();
    let minPosition=0;for(const row of cache.values())minPosition=Math.min(minPosition,row.position);
    const rankStart=minPosition-chats.length-1;
    for(const [index,c] of chats.entries()){
      const id=String(c.id),before=cache.get(id),st=states.get(c);
      // A lazy array which has not been opened is unchanged. For plain/staged
      // objects, compare individual message documents, not the entire database.
      const messages=st&&st.messages===null&&before?null:c.messages;
      if(messages!==null&&!Array.isArray(messages))throw Error('Проверьте сообщения диалога '+id);
      const sums=messages===null?before:summaryFields(messages);
      const meta=fields(c),document=JSON.stringify(meta);
      const touched=!before||dateNum(c.updatedAt)!==before.updated_ms||sums.last_document!==before.last_document;
      const position=touched?rankStart+index:before.position;
      const row={id,position,channel:String(c.channel||''),updated_ms:dateNum(c.updatedAt),unread:Math.max(0,Number(c.unread)||0),
        remind_ms:Number.isFinite(Date.parse(c.remindAt))?Date.parse(c.remindAt):null,
        waiting_ms:sums.waiting_ms,total_messages:sums.total_messages,last_document:sums.last_document,search_text:searchChat(c),phone:phone(c.clientPhone),document};
      if(!before||Object.keys(row).some(k=>row[k]!==before[k]))upsertChat.run(...Object.values(row));
      if(messages!==null){
        const prior=before?readAll.all(id):[];
        for(const [i,m] of messages.entries()){
          const doc=JSON.stringify(m);
          if(prior[i]?.position!==i||prior[i].document!==doc)upsertMsg.run(id,i,dateNum(m.at),searchMessage(m),doc);
        }
        if(prior.length>messages.length)dropTail.run(id,messages.length);
      }
      next.set(id,row);
    }
    for(const id of cache.keys())if(!next.has(id))dropChat.run(id);
    return ()=>{cache=next;for(const c of chats){if(states.has(c))states.get(c).messages=null;else makeLazy(c);}};
  }
  function summary(row){
    return {...JSON.parse(row.document),messages:row.last_document?[JSON.parse(row.last_document)]:[],
      totalMessages:row.total_messages,waitingSince:row.waiting_ms===null?null:new Date(row.waiting_ms).toISOString()};
  }
  const countsQuery=db.prepare(`WITH active AS (SELECT * FROM crm_chats ORDER BY ${newest} LIMIT ${ACTIVE_LIMIT})
    SELECT (SELECT count(*) FROM crm_chats) AS total,
      (SELECT coalesce(sum(unread),0) FROM crm_chats) AS unreadCount,
      (SELECT count(*) FROM active WHERE unread>0) AS unreadChatCount,
      (SELECT count(*) FROM active WHERE waiting_ms IS NOT NULL) AS waitingCount,
      (SELECT count(*) FROM crm_chats WHERE remind_ms IS NOT NULL) AS reminderCount`);
  const channelCountQuery=db.prepare(`SELECT channel,count(*) AS count FROM (SELECT channel,position,updated_ms,id FROM crm_chats ORDER BY ${newest} LIMIT ${ACTIVE_LIMIT}) GROUP BY channel`);
  const dueQuery=db.prepare('SELECT id,document,remind_ms FROM crm_chats WHERE remind_ms<=? ORDER BY remind_ms,id LIMIT 25');
  function dueReminders(){return dueQuery.all(Date.now()).map(r=>({id:r.id,clientName:JSON.parse(r.document).clientName,remindAt:new Date(r.remind_ms).toISOString()}));}
  function counts(){
    const m=countsQuery.get(),activeCount=Math.min(ACTIVE_LIMIT,m.total),archiveCount=Math.max(0,m.total-ACTIVE_LIMIT);
    return {inboxCount:activeCount,archivedCount:archiveCount,activeCount,archiveCount,unreadCount:m.unreadCount,
      unreadChatCount:m.unreadChatCount,waitingCount:m.waitingCount,reminderCount:m.reminderCount,
      channelCounts:Object.fromEntries(channelCountQuery.all().map(r=>[r.channel,r.count])),
      dueReminders:dueReminders()};
  }
  // SQL applies the 100-chat boundary before any secondary channel/search
  // filters. A message on an archived chat updates its rank automatically.
  function list({scope='active',channel='all',q='',orderId='',phone:clientPhone='',offset=0,limit=50}={}){
    const base=scope==='archive'?`SELECT * FROM crm_chats ORDER BY ${newest} LIMIT -1 OFFSET ${ACTIVE_LIMIT}`:
      ['active','waiting','unread'].includes(scope)?`SELECT * FROM crm_chats ORDER BY ${newest} LIMIT ${ACTIVE_LIMIT}`:'SELECT * FROM crm_chats';
    const where=[],args=[];
    if(channel!=='all'){where.push('c.channel=?');args.push(channel);}
    if(scope==='waiting')where.push('c.waiting_ms IS NOT NULL');
    if(scope==='unread')where.push('c.unread>0');
    if(scope==='reminders')where.push('c.remind_ms IS NOT NULL');
    if(orderId){where.push("(json_extract(c.document,'$.orderId')=? OR EXISTS(SELECT 1 FROM json_each(c.document,'$.pastOrders') WHERE value=?))");args.push(orderId,orderId);}
    if(clientPhone){where.push('c.phone=?');args.push(phone(clientPhone));}
    const query=normalized(q.trim());
    if(query){
      where.push("(instr(c.search_text,?)>0 OR EXISTS(SELECT 1 FROM crm_chat_messages AS m WHERE m.chat_id=c.id AND instr(m.search_text,?)>0) OR (?<>'' AND instr(c.phone,?)>0))");
      const digits=phone(q);const asPhone=/^[\d+()\s.-]+$/.test(q)?digits:'';
      args.push(query,query,asPhone,asPhone);
    }
    const source=' FROM ('+base+') AS c'+(where.length?' WHERE '+where.join(' AND '):'');
    const total=db.prepare('SELECT count(*) AS total'+source).get(...args).total;
    const chats=db.prepare('SELECT c.*'+source+' ORDER BY c.updated_ms DESC,c.position ASC,c.id ASC LIMIT ? OFFSET ?').all(...args,limit,offset).map(summary);
    return {chats,total,offset,limit,...counts()};
  }
  const one=db.prepare('SELECT * FROM crm_chats WHERE id=?');
  const history=db.prepare('SELECT document FROM crm_chat_messages WHERE chat_id=? ORDER BY created_ms DESC,position DESC LIMIT ? OFFSET ?');
  function thread(id,offset=0,limit=50){
    const row=one.get(id);if(!row)return null;
    const messages=history.all(id,limit,offset).reverse().map(r=>JSON.parse(r.document));
    return {chat:{...summary(row),messages},total:row.total_messages,nextOffset:offset+messages.length<row.total_messages?offset+messages.length:null};
  }
  function oneSummary(id){const row=one.get(id);return row?summary(row):null;}
  function fullSnapshot(chats){return chats.map(c=>({...fields(c),messages:cache.has(String(c.id))?readMessages(c.id):c.messages}));}
  return {load,stage,list,thread,counts,dueReminders,oneSummary,fullSnapshot,releaseReads};
}
