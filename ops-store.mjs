import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';


import { openStore, dataDir as DATA_DIR, mediaDir as UPLOADS_DIR, backupDir as BACKUPS_DIR, demo, exportSnapshot,filename } from './storage.mjs';
import { changeStore } from './crm-service.mjs';
import { demoState } from './demo-seed.mjs';
export const timeZone = process.env.CRM_TIMEZONE || 'Europe/Moscow';
globalThis.Studio.setZone(timeZone);
const SESSIONS_PATH = path.join(DATA_DIR, 'ops-sessions.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });

const IMG_MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function signMediaToken(filename, secret) {
  return crypto.createHmac('sha256', String(secret || 'crm_media_key')).update(String(filename)).digest('hex').slice(0, 24);
}

function verifyMediaToken(filename, sig, secret) {
  if (!sig) return false;
  const expected = signMediaToken(filename, secret);
  try {
    return crypto.timingSafeEqual(Buffer.from(String(sig)), Buffer.from(expected));
  } catch {
    return false;
  }
}

function saveChatImageDataUrl(dataUrl, rawName = '', mediaSecret = '') {
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) return null;
  const mime = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const ext = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : mime === 'image/gif' ? '.gif' : '.jpg';
  const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
  if (!buf.length || buf.length > 3_500_000) return null;
  const filename = `chat-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buf);
  const sig = mediaSecret ? `?sig=${signMediaToken(filename, mediaSecret)}` : '';
  return {
    type: 'image',
    url: `/api/ops/media/${filename}${sig}`,
    name: String(rawName || 'Фото').slice(0, 80),
    mime,
    buffer: buf,
    filename,
  };
}

// ── Password Hashing (scrypt + salt, zero external deps) ─────────────────────
function hashPassword(plain, salt = crypto.randomBytes(12).toString('hex')) {
  const hash = crypto.scryptSync(String(plain), salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(plain, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expected] = stored.split(':');
  const actual = crypto.scryptSync(String(plain), salt, 32).toString('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

function nowIso(offsetMin = 0) {
  return new Date(Date.now() + offsetMin * 60_000).toISOString();
}

function normPhone(p) {
  return String(p || '').replace(/\D/g, '').replace(/^8(\d{10})$/, '7$1');
}

function maskSecret(s) {
  const str = String(s || '').trim();
  if (!str) return '';
  if (str.length <= 6) return '••••••';
  return `${str.slice(0, 3)}••••${str.slice(-4)}`;
}

// ── Synthesized clean PCM WAV audio for demo call playback ───────────────────
export function buildDemoCallWav(seed = 1, durationSec = 8) {
  const sampleRate = 8000;
  const numSamples = sampleRate * durationSec;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  // Subtle pleasant telephony cadence (ringback + soft voice-like modulated syllables)
  const baseFreq = 210 + (seed % 4) * 35;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    if (t < 1.1) {
      // Short telephony tone
      const env = Math.sin(Math.PI * (t / 1.1));
      sample = Math.sin(2 * Math.PI * 425 * t) * 0.16 * env;
    } else {
      // Soft modulated cadence simulating call audio
      const phrase = Math.sin(2 * Math.PI * 2.2 * t) > -0.25 ? 1 : 0.08;
      const f = baseFreq + 40 * Math.sin(2 * Math.PI * 1.3 * t);
      sample = (Math.sin(2 * Math.PI * f * t) * 0.11 + Math.sin(2 * Math.PI * f * 1.5 * t) * 0.05) * phrase;
    }
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sample * 32767))), 44 + i * 2);
  }
  return buf;
}

// ── Default Seed Data (realistic Detailing Studio demo) ──────────────────────
function defaultOpsDb() {
  const webhookSecret = 'dt_' + crypto.randomBytes(6).toString('hex');
  return {
    security: {
      requireLogin: false, // Turn ON in production on VPS; kept OFF in public demo + testable via Login Modal
      webhookSecret,
      backupNote: 'Копирование каждые 24 часа, последние 30 копий',
      lastBackupAt: null,
    },
    staff: [
      {
        id: 'st-owner',
        name: 'Владелец студии',
        login: 'owner',
        role: 'owner',
        ext: '100',
        active: true,
        tokenVersion: 1,
        passHash: hashPassword('2026'),
        lastLoginAt: nowIso(-18),
      },
      {
        id: 'st-mgr-1',
        name: 'Алексей Соколов',
        login: 'alexey',
        role: 'manager',
        ext: '101',
        active: true,
        tokenVersion: 1,
        passHash: hashPassword('1234'),
        lastLoginAt: nowIso(-9),
      },
      {
        id: 'st-mgr-2',
        name: 'Мария Орлова',
        login: 'maria',
        role: 'manager',
        ext: '102',
        active: true,
        tokenVersion: 1,
        passHash: hashPassword('1234'),
        lastLoginAt: nowIso(-52),
      },
      {
        id: 'st-mst-1',
        name: 'Денис Кравцов',
        login: 'denis',
        role: 'master',
        ext: '201',
        active: true,
        tokenVersion: 1,
        passHash: hashPassword('1234'),
        lastLoginAt: nowIso(-35),
      },
    ],
    integrations: {
      avito: {
        enabled: false,
        clientId: '',
        clientSecret: '',
        userId: '',
        oauthToken: '',
        oauthExpiresAt: 0,
      },
      max: {
        enabled: false,
        botToken: '',
        webhookSecret: 'max_' + crypto.randomBytes(6).toString('hex'),
        apiBase: 'https://platform-api2.max.ru',
      },
      megafon: {
        enabled: false,
        vatsDomain: '',
        crmToken: '',
      },
      whatsapp: {
        enabled: false,
        provider: 'wazzup', // 'wazzup' | 'chat2desk' | 'meta'
        apiKey: '',
        channelId: '',
        phoneDisplay: '',
        wabaStatus: 'pending_check', // 'pending_check' | 'verified' | 'limited'
      },
    },
    loyalty: {
      rules: {
        enabled: true,
        cashbackPct: 5,
        maxRedeemPct: 25,
        welcomeBonus: 1000,
        expireDays: 180,
        minOrderSum: 5000,
        autoCreditOnReady: true,
      },
      balances: {
        '79187714090': { name: 'Елена Волкова', phone: '+7 918 771-40-90', balance: 14750, totalEarned: 20750, totalSpent: 6000 },
        '79185120963': { name: 'Игорь Савельев', phone: '+7 918 512-09-63', balance: 24000, totalEarned: 34000, totalSpent: 10000 },
        '79283098811': { name: 'Сергей Тихонов', phone: '+7 928 309-88-11', balance: 7400, totalEarned: 7400, totalSpent: 0 },
      },
      creditedOrderIds: ['RD-2421'],
      ledger: [
        { id: 'lg-1', at: nowIso(-180), phone: '+7 928 309-88-11', clientName: 'Сергей Тихонов', type: 'credit', amount: 7400, orderId: 'RD-2421', note: 'Кэшбэк 5% · Audi RS6 Avant', by: 'Система' },
        { id: 'lg-2', at: nowIso(-1440), phone: '+7 918 512-09-63', clientName: 'Игорь Савельев', type: 'redeem', amount: -10000, orderId: 'RD-2420', note: 'Списание при оплате', by: 'Владелец студии' },
      ],
    },
    chats: [
      {
        id: 'ch-avito-1',
        channel: 'avito',
        externalChatId: 'u2i-491820411',
        listingTitle: 'Оклейка авто полиуретановой плёнкой PPF',
        clientName: 'Дмитрий К.',
        clientPhone: '+7 916 322-18-40',
        carHint: 'BMW X5 G05',
        orderId: 'RD-2424',
        unread: 1,
        wabaWindowUntil: null,
        updatedAt: nowIso(-8),
        messages: [
          {
            id: 'm-101',
            dir: 'in',
            text: 'Здравствуйте, подскажите цену на оклейку зон риска BMW X5 G05?',
            at: nowIso(-14),
            sender: 'Дмитрий К.',
          },
          {
            id: 'm-102',
            dir: 'out',
            text: 'Добрый день! От 100 000 ₽, по сроку 1-2 дня. Подсказать ближайшую свободную дату?',
            at: nowIso(-8),
            sender: 'Алексей Соколов',
            senderRole: 'manager',
          },
        ],
      },
    ],
    calls: [
      {
        id: 'call-501',
        direction: 'in',
        status: 'answered',
        phone: '+7 916 322-18-40',
        clientName: 'Дмитрий К.',
        carHint: 'BMW X5 G05',
        orderId: 'RD-2424',
        managerName: 'Алексей Соколов',
        ext: '101',
        durationSec: 112,
        recordingUrl: '',
        at: nowIso(-22),
        note: '',
      },
    ],
    auditLogs: [
      { id: 'au-1', at: nowIso(-8), actor: 'Алексей Соколов', role: 'manager', action: 'Ответ в чате Авито (Дмитрий К.)' },
      { id: 'au-2', at: nowIso(-22), actor: 'МегаФон ВАТС', role: 'system', action: 'Входящий звонок +7 916 322-18-40 (доб. 101)' },
    ],
    autoLeads: [
      {
        id: 'RD-2424',
        carModel: 'BMW X5 G05',
        clientName: 'Дмитрий К.',
        clientPhone: '+7 916 322-18-40',
        services: ['Зоны риска (PPF)'],
        price: 100000,
        source: 'Авито',
        notes: 'Запрос по оклейке зон риска из Авито',
        at: nowIso(-14),
      },
    ],
    seedVersion: 2,
  };
}

let db = null;
let dbRev = Date.now();
let storage;
const sessions = new Map(); // sid -> { staffId, tokenVersion, createdAt }
let activeIncomingCall = null; // { phone, clientName, carHint, ext, at }

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SESSION_TTL_SEC = 24 * 60 * 60;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 5;
const loginAttempts = new Map(); // key -> { count, resetAt }

function describeClient(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const rawIp = xff || req.socket?.remoteAddress || '';
  const ip = rawIp.replace(/^::ffff:/, '') || 'local';
  const ua = String(req.headers['user-agent'] || '');
  let device = 'Браузер';
  if (/iPhone/i.test(ua)) device = 'iPhone';
  else if (/iPad/i.test(ua)) device = 'iPad';
  else if (/Android/i.test(ua)) device = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) device = 'macOS';
  else if (/Windows/i.test(ua)) device = 'Windows';
  else if (/Linux/i.test(ua)) device = 'Linux';
  return { ip, device };
}

function isHttpsReq(req) {
  return String(req.headers['x-forwarded-proto'] || '').toLowerCase().includes('https') || Boolean(req.socket?.encrypted);
}

function loadSessionsFromDisk() {
  if (!fs.existsSync(SESSIONS_PATH)) return;
  try {
    const raw = JSON.parse(fs.readFileSync(SESSIONS_PATH, 'utf8'));
    if (raw && typeof raw === 'object') {
      const now = Date.now();
      for (const [sid, s] of Object.entries(raw)) {
        if (s && s.staffId && now - (s.createdAt || 0) < SESSION_TTL_MS) {
          sessions.set(sid, s);
        }
      }
    }
  } catch {}
}

function saveSessionsToDisk() {
  try {
    const obj = Object.fromEntries(sessions.entries());
    const tmp = SESSIONS_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
    fs.renameSync(tmp, SESSIONS_PATH);
  } catch {}
}

loadSessionsFromDisk();

function listBackupFiles() {
  try {
    return fs.readdirSync(BACKUPS_DIR)
      .filter((f) => f.startsWith('ops-db-') && f.endsWith('.json'))
      .sort()
      .reverse()
      .map((name) => {
        const st = fs.statSync(path.join(BACKUPS_DIR, name));
        return { name, sizeKb: Math.max(1, Math.round(st.size / 1024)), at: st.mtime.toISOString() };
      });
  } catch {
    return [];
  }
}

function runDatabaseBackup(reason = 'auto') {
  const store = loadOpsDb();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = `ops-db-${stamp}.json`;
  const dest = path.join(BACKUPS_DIR, file);
  fs.writeFileSync(dest+'.tmp', exportSnapshot(store), {mode:0o600});
  fs.renameSync(dest+'.tmp',dest);
  store.security.lastBackupAt = new Date().toISOString();
  // Keep latest 30 backups
  const all = listBackupFiles();
  for (const old of all.slice(30)) {
    try { fs.unlinkSync(path.join(BACKUPS_DIR, old.name)); } catch {}
  }
  saveOpsDb();
  if (reason !== 'boot') {
    addAudit('Система бэкапа', 'system', `Создана резервная копия БД (${file})`);
  }
  return { file, backups: listBackupFiles() };
}

function newStudio(){
  const init=defaultOpsDb();
  if(demo) init.crmState=demoState();
  else {
    init.security.requireLogin=true;
    const owner=init.staff.find(u=>u.role==='owner');
    owner.passHash=hashPassword(process.env.CRM_OWNER_PASSWORD.trim());
    owner.lastLoginAt='';
    init.staff=[owner];
    init.crmState={orders:[],clients:[],rolls:[]};
    init.auditLogs=[];init.chats=[];init.calls=[];init.autoLeads=[];
    Object.assign(init.loyalty,{balances:{},ledger:[],creditedOrderIds:[]});
  }
  return init;
}
export function loadOpsDb(){
  if(db)return db;
  if(!demo&&!fs.existsSync(filename)&&!fs.existsSync(path.join(DATA_DIR,'ops-db.json'))&&!process.env.CRM_OWNER_PASSWORD?.trim())
    throw Error('Для первого запуска рабочей базы задайте CRM_OWNER_PASSWORD.');
  storage=openStore();
  db=storage.snapshot || newStudio();
  db.instanceId ||= crypto.randomUUID();
  db.security.mediaSecret ||= crypto.randomBytes(16).toString('hex');
  db.security.backupNote='Копирование каждые 24 часа, последние 30 копий';
  db.crmState ||= {orders:[],rolls:[],clients:[]};
  db.crmState.settings ||= [{id:'studio',brand:'Detailing Studio',city:'',taxPct:0,planTarget:2500000}];
  db.autoLeads ||= [];
  for(const o of db.crmState.orders){
    o.version ||= 1;
    o.payments ||= [];
    if(o.bayId&&!o.slot&&!Studio.finished(o))o.slot=Studio.slot(o);
  }
  saveOpsDb();
  if(!listBackupFiles().length)runDatabaseBackup('boot');
  return db;
}

setInterval(()=>{
  try{runDatabaseBackup('scheduled')}catch(e){console.error('Не удалось создать резервную копию',e.message)}
},86400000).unref();

function saveOpsDb(next=db){
  storage.commit(next);
  dbRev++;
}
// Store photo bytes once. Order records and future updates contain only URLs.
function storeOrderImages(record){
  const paths=new Map();
  function storeOne(src){
    if(typeof src!=='string'||!src.startsWith('data:image/'))return src;
    if(paths.has(src))return paths.get(src);
    const stored=saveChatImageDataUrl(src);
    if(!stored)throw Object.assign(Error('Фото не сохранено. Выберите изображение до 3,5 МБ.'),{status:422});
    paths.set(src,stored.url);
    return stored.url;
  }
  if(record.carImage)record.carImage=storeOne(record.carImage);
  if(record.clientSignature)record.clientSignature=storeOne(record.clientSignature);
  if(record.photos?.length)record.photos=record.photos.map(p=>({...p,src:storeOne(p.src)}));
}

function commitChanges(store,next){
  const current=new Map(store.crmState.orders.map(o=>[o.id,o]));
  const loyalty=structuredClone(store.loyalty);
  next.lastNumber=store.lastNumber??Math.max(0,...store.crmState.orders.map(o=>o.number||(/^RD-\d{1,8}$/.test(o.id)?Number(o.id.slice(3)):0)));
  const rules=loyalty.rules;
  for(const order of next.crmState.orders){
    const was=current.get(order.id);
    if(order===was)continue;
    if(!was)order.number=++next.lastNumber;
    storeOrderImages(order);
    if(!Studio.finished(order)||was?.stage==='ready'||!rules.enabled||!rules.autoCreditOnReady)continue;
    if(loyalty.creditedOrderIds.includes(order.id)||order.price<rules.minOrderSum)continue;
    const bonus=Math.round(order.price*rules.cashbackPct/100);
    const key=normPhone(order.clientPhone)||order.clientName.trim().toLowerCase();
    if(!bonus||!key)continue;
    const welcome=Number(rules.welcomeBonus)||0;
    const account=loyalty.balances[key]??={name:order.clientName,phone:order.clientPhone||'',balance:welcome,totalEarned:welcome,totalSpent:0};
    account.balance+=bonus;
    account.totalEarned+=bonus;
    loyalty.creditedOrderIds.push(order.id);
    loyalty.ledger.unshift({id:crypto.randomUUID(),at:nowIso(),orderId:order.id,phone:account.phone,clientName:account.name,
      type:'credit',amount:bonus,note:'Завершён заказ '+order.carModel,by:'Система лояльности'});
  }
  next.loyalty=loyalty;
  saveOpsDb(next);
}

export function submitChanges(body,user){
  const store=loadOpsDb();
  changeStore(store,body,user,next=>commitChanges(store,next));
  return dbRev;
}
export function currentRolls(){return loadOpsDb().crmState.rolls}
export function integrationOrders(){
  return loadOpsDb().crmState.orders.map(o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k.replace(/[A-Z]/g,c=>'_'+c.toLowerCase()),v])));
}
export function integrationWrite({id,...fields},op){
  const camel=obj=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k.replace(/_([a-z])/g,(_,c)=>c.toUpperCase()),v]));
  try {
    const current=loadOpsDb().crmState.orders.find(o=>o.id===id);
    submitChanges({requestId:crypto.randomUUID(),changes:[{kind:'orders',id,op,values:camel(fields),was:Object.fromEntries(Object.keys(camel(fields)).map(k=>[k,current?.[k]??null]))}]},{role:'owner'});
    return true;
  }catch(e){console.error('Ошибка записи из канала',e.message);return false}
}

function addAudit(actor, role, action) {
  const store = loadOpsDb();
  store.auditLogs.unshift({
    id: 'au-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    at: new Date().toISOString(),
    actor: actor || 'Система',
    role: role || 'system',
    action: String(action || ''),
  });
  store.auditLogs = store.auditLogs.slice(0, 60);
  saveOpsDb();
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || '';
  raw.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  });
  return out;
}

function getSessionUser(req) {
  const store = loadOpsDb();
  const cookies = parseCookies(req);
  const sid = cookies.crm_sid;
  if (!sid || !sessions.has(sid)) return null;
  const s = sessions.get(sid);
  if (Date.now() - (s.createdAt || 0) >= SESSION_TTL_MS) {
    sessions.delete(sid);
    saveSessionsToDisk();
    return null;
  }
  const user = store.staff.find((u) => u.id === s.staffId);
  if (!user) {
    sessions.delete(sid);
    saveSessionsToDisk();
    return null;
  }
  if (!user.active || user.tokenVersion !== s.tokenVersion) {
    sessions.delete(sid);
    saveSessionsToDisk();
    return { blocked: true, user };
  }
  return { blocked: false, user };
}

function isRequireLoginActive(store) {
  const envVal = String(process.env.CRM_REQUIRE_LOGIN || '').trim().toLowerCase();
  if (envVal === '1' || envVal === 'true' || envVal === 'yes') return true;
  return !demo || Boolean(store?.security?.requireLogin);
}

export function checkOpsAccess(req) {
  return resolveActor(req, {});
}

function resolveActor(req, body) {
  const sess = getSessionUser(req);
  if (sess && sess.blocked) return { blocked: true, user: sess.user };
  if (sess && sess.user) return { blocked: false, user: sess.user, authenticated: true };
  const store = loadOpsDb();
  // STRICT SERVER ENFORCEMENT: when requireLogin / CRM_REQUIRE_LOGIN=1 is ON, never fall back to open headers!
  if (isRequireLoginActive(store)) {
    return { blocked: false, authRequired: true, user: null };
  }
  // Open demo mode: allow header/body actor matching for role preview (still enforcing blocked flag!)
  const actorId = req.headers['x-crm-staff-id'] || body?.actorStaffId;
  if (actorId) {
    const u = store.staff.find((x) => x.id === actorId);
    if (u) {
      if (!u.active) return { blocked: true, user: u };
      return { blocked: false, user: u, authenticated: false };
    }
  }
  const owner = store.staff.find((x) => x.role === 'owner') || store.staff[0];
  return { blocked: false, user: owner, authenticated: false };
}

function sanitizeCrmStateForRole(crmState, user) {
  if (!crmState || typeof crmState !== 'object') return null;
  const role = user?.role || 'owner';
  if (role === 'owner') return crmState;
  const rawOrders = Array.isArray(crmState.orders) ? crmState.orders : [];
  const rawClients = Array.isArray(crmState.clients) ? crmState.clients : [];
  const rawRolls = Array.isArray(crmState.rolls) ? crmState.rolls : [];

  if (role === 'master') {
    const mName = user?.name || '';
    return {
      settings: crmState.settings,
      orders: rawOrders.map(o=>o.masterName!==mName ? {
          id:o.id, stage:o.stage, slot:o.slot, bayId:o.bayId, masterName:'Другой мастер',
          carModel:'Занят', clientName:'', rollId:o.rollId, filmMeters:o.filmMeters, filmWasteMeters:o.filmWasteMeters,
        } : ({
          ...o,
          clientPhone: '',
          filmCostPerM: 0,
          consumablesCost: 0,
        })),
      clients: [],
      rolls: rawRolls.map((r) => ({ ...r, costPerM: 0 })),
    };
  }
  // Manager: full orders/clients visibility, ZERO purchase cost / consumables / master %
  return {
    settings: crmState.settings,
    orders: rawOrders.map((o) => ({
      ...o,
      filmCostPerM: 0,
      consumablesCost: 0,
      masterPct: 0,
    })),
    clients: rawClients,
    rolls: rawRolls.map((r) => ({ ...r, costPerM: 0 })),
  };
}

function computeLoyaltyWithExpiry(loyalty) {
  const days = Number(loyalty?.rules?.expireDays) || 0;
  if (!days || !loyalty?.ledger?.length) return loyalty;
  const cutoff = Date.now() - days * 86400_000;
  let expiredSum = 0;
  for (const tx of loyalty.ledger) {
    if (tx.amount > 0 && tx.at && new Date(tx.at).getTime() < cutoff) {
      expiredSum += tx.amount;
    }
  }
  return { ...loyalty, expiredCheckedAt: new Date().toISOString(), expiredTotal: expiredSum };
}

// ── Real Outbound API Dispatchers (Avito / MAX / Megafon VATS / WABA) ────────
async function dispatchAvitoReply(chat, text, savedImages = []) {
  const cfg = loadOpsDb().integrations.avito;
  if (!cfg.enabled || !cfg.clientId || !cfg.clientSecret || !cfg.userId || !chat.externalChatId) {
    return { live: false, mode: 'demo' };
  }
  try {
    if (!cfg.oauthToken || Date.now() > (cfg.oauthExpiresAt || 0) - 60_000) {
      const form = new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
      });
      const tr = await fetch('https://api.avito.ru/token/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      const tj = await tr.json();
      if (!tr.ok || !tj.access_token) return { live: false, error: tj.error_description || 'Avito OAuth error' };
      cfg.oauthToken = tj.access_token;
      cfg.oauthExpiresAt = Date.now() + (Number(tj.expires_in) || 86400) * 1000;
      saveOpsDb();
    }
    let lastStatus = 200;
    let allOk = true;
    for (const img of savedImages) {
      if (!img.buffer) continue;
      const fd = new FormData();
      fd.append('uploadfile[]', new Blob([img.buffer], { type: img.mime || 'image/jpeg' }), img.filename || 'photo.jpg');
      const up = await fetch(`https://api.avito.ru/messenger/v1/accounts/${encodeURIComponent(cfg.userId)}/uploadImages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.oauthToken}` },
        body: fd,
      });
      const upJson = await up.json().catch(() => ({}));
      const imageId = Object.keys(upJson || {})[0];
      if (up.ok && imageId) {
        const ir = await fetch(`https://api.avito.ru/messenger/v1/accounts/${encodeURIComponent(cfg.userId)}/chats/${encodeURIComponent(chat.externalChatId)}/messages/image`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${cfg.oauthToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ image_id: imageId }),
        });
        lastStatus = ir.status;
        if (!ir.ok) allOk = false;
      } else {
        allOk = false;
      }
    }
    if (text) {
      const url = `https://api.avito.ru/messenger/v1/accounts/${encodeURIComponent(cfg.userId)}/chats/${encodeURIComponent(chat.externalChatId)}/messages`;
      const r = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.oauthToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: { text }, type: 'text' }),
      });
      lastStatus = r.status;
      if (!r.ok) allOk = false;
    }
    return { live: allOk, status: lastStatus, mode: 'live_avito' };
  } catch (e) {
    return { live: false, error: e.message };
  }
}

async function dispatchMaxReply(chat, text, savedImages = []) {
  const cfg = loadOpsDb().integrations.max;
  if (!cfg.enabled || !cfg.botToken || !chat.externalChatId) {
    return { live: false, mode: 'demo' };
  }
  try {
    const base = (cfg.apiBase || 'https://platform-api2.max.ru').replace(/\/$/, '');
    const attachments = [];
    for (const img of savedImages) {
      if (!img.buffer) continue;
      const upReq = await fetch(`${base}/uploads?type=image`, {
        method: 'POST',
        headers: { Authorization: cfg.botToken },
      });
      const upInfo = await upReq.json().catch(() => ({}));
      if (upReq.ok && upInfo.url) {
        const fd = new FormData();
        fd.append('data', new Blob([img.buffer], { type: img.mime || 'image/jpeg' }), img.filename || 'photo.jpg');
        const putRes = await fetch(upInfo.url, { method: 'POST', body: fd });
        const putJson = await putRes.json().catch(() => ({}));
        if (putRes.ok && putJson.photos) {
          const firstPhoto = Object.values(putJson.photos)[0];
          if (firstPhoto?.token) attachments.push({ type: 'image', payload: { token: firstPhoto.token } });
        }
      }
    }
    const payload = { text: text || '' };
    if (attachments.length) payload.attachments = attachments;
    const sendOnce = () => fetch(`${base}/messages?chat_id=${encodeURIComponent(chat.externalChatId)}`, {
      method: 'POST',
      headers: {
        Authorization: cfg.botToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    let r = await sendOnce();
    if (!r.ok && attachments.length) {
      const errTxt = await r.text().catch(() => '');
      if (errTxt.includes('not.ready') || r.status === 400) {
        await new Promise((res) => setTimeout(res, 650));
        r = await sendOnce();
      }
    }
    return { live: r.ok, status: r.status, mode: 'live_max' };
  } catch (e) {
    return { live: false, error: e.message };
  }
}

async function dispatchWhatsappReply(chat, text, savedImages = [], publicOrigin = '', tplOpts = {}) {
  const cfg = loadOpsDb().integrations.whatsapp;
  if (!cfg.enabled || !cfg.apiKey || !chat.externalChatId) {
    return { live: false, mode: 'demo' };
  }
  try {
    if (cfg.provider === 'wazzup') {
      let lastStatus = 200;
      let allOk = true;
      for (const img of savedImages) {
        const absUrl = /^https?:\/\//i.test(img.url) ? img.url : (publicOrigin ? `${publicOrigin}${img.url}` : '');
        if (!absUrl || absUrl.includes('127.0.0.1') || absUrl.includes('localhost')) continue;
        const ir = await fetch('https://api.wazzup24.com/v3/message', {
          method: 'POST',
          headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            channelId: cfg.channelId,
            chatType: 'whatsapp',
            chatId: normPhone(chat.clientPhone || chat.externalChatId),
            contentUri: absUrl,
          }),
        });
        lastStatus = ir.status;
        if (!ir.ok) allOk = false;
      }
      if (text) {
        const msgBody = {
          channelId: cfg.channelId,
          chatType: 'whatsapp',
          chatId: normPhone(chat.clientPhone || chat.externalChatId),
        };
        if (tplOpts.asTemplate && tplOpts.templateGuid) {
          msgBody.templateId = tplOpts.templateGuid;
          msgBody.templateValues = tplOpts.templateValues || [chat.clientName || 'Клиент'];
        } else {
          msgBody.text = text;
        }
        const r = await fetch('https://api.wazzup24.com/v3/message', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(msgBody),
        });
        lastStatus = r.status;
        if (!r.ok) allOk = false;
      }
      return { live: allOk, status: lastStatus, mode: 'live_wazzup' };
    }
    return { live: false, mode: 'configured_' + cfg.provider };
  } catch (e) {
    return { live: false, error: e.message };
  }
}

async function dispatchMegafonMakeCall(ext, phone) {
  const cfg = loadOpsDb().integrations.megafon;
  if (!cfg.enabled || !cfg.vatsDomain || !cfg.crmToken) {
    return { live: false, mode: 'demo' };
  }
  try {
    const host = cfg.vatsDomain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const form = new URLSearchParams({
      cmd: 'makeCall',
      phone: normPhone(phone),
      user: ext || '101',
      token: cfg.crmToken,
    });
    const r = await fetch(`https://${host}/crmapi/v1/makecall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    return { live: r.ok, status: r.status, mode: 'live_megafon' };
  } catch (e) {
    return { live: false, error: e.message };
  }
}

function parseReqBody(raw, contentType = '') {
  if (!raw) return {};
  if (contentType.includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(raw).entries());
  }
  try {
    return JSON.parse(raw);
  } catch {
    try {
      return Object.fromEntries(new URLSearchParams(raw).entries());
    } catch {
      return {};
    }
  }
}

function jsonOut(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

function sanitizeIntegrations(integ, isOwner) {
  if (!isOwner) {
    return {
      avito: { enabled: !!integ.avito.enabled },
      max: { enabled: !!integ.max.enabled },
      megafon: { enabled: !!integ.megafon.enabled },
      whatsapp: { enabled: !!integ.whatsapp.enabled, provider: integ.whatsapp.provider, wabaStatus: integ.whatsapp.wabaStatus },
    };
  }
  return {
    avito: {
      enabled: !!integ.avito.enabled,
      clientId: integ.avito.clientId || '',
      clientSecretMasked: maskSecret(integ.avito.clientSecret),
      hasSecret: !!integ.avito.clientSecret,
      userId: integ.avito.userId || '',
    },
    max: {
      enabled: !!integ.max.enabled,
      botTokenMasked: maskSecret(integ.max.botToken),
      hasToken: !!integ.max.botToken,
      webhookSecret: integ.max.webhookSecret || '',
      apiBase: integ.max.apiBase || 'https://platform-api2.max.ru',
    },
    megafon: {
      enabled: !!integ.megafon.enabled,
      vatsDomain: integ.megafon.vatsDomain || '',
      crmTokenMasked: maskSecret(integ.megafon.crmToken),
      hasToken: !!integ.megafon.crmToken,
    },
    whatsapp: {
      enabled: !!integ.whatsapp.enabled,
      provider: integ.whatsapp.provider || 'wazzup',
      apiKeyMasked: maskSecret(integ.whatsapp.apiKey),
      hasKey: !!integ.whatsapp.apiKey,
      channelId: integ.whatsapp.channelId || '',
      phoneDisplay: integ.whatsapp.phoneDisplay || '',
      wabaStatus: integ.whatsapp.wabaStatus || 'pending_check',
    },
  };
}

function publicStaffList(staff) {
  return staff.map((u) => ({
    id: u.id,
    name: u.name,
    login: u.login,
    role: u.role,
    ext: u.ext || '',
    active: !!u.active,
    lastLoginAt: u.lastLoginAt || '',
  }));
}

function createAutoPipelineLead(store, { source, clientName, clientPhone, carModel, notes }) {
  store.autoLeads = Array.isArray(store.autoLeads) ? store.autoLeads : [];
  // Reuse existing open order by phone if present
  const pNorm = normPhone(clientPhone);
  if (pNorm) {
    const existingOrder = (store.crmState?.orders || []).find((o) => normPhone(o.clientPhone) === pNorm && o.stage !== 'ready');
    if (existingOrder) return existingOrder.id;

  }
  const id = 'RD-'+crypto.randomUUID();
  const lead = {
    id,
    source: source || 'Чат',
    carModel: String(carModel || `Новая заявка (${source || 'Чат'})`).trim(),
    clientName: String(clientName || 'Новый клиент').trim(),
    clientPhone: String(clientPhone || '').trim(),
    services: [`Обращение (${source || 'Чат'})`],
    price: 0,
    notes: String(notes || '').trim(),
    at: new Date().toISOString(),
  };
  store.autoLeads.unshift(lead);
  store.autoLeads = store.autoLeads.slice(0, 40);
  if (store.crmState && Array.isArray(store.crmState.orders) && !store.crmState.orders.some((o) => o.id === id)) {
    store.crmState.orders.unshift({
      id,
      carModel: lead.carModel,
      carPlate: lead.source,
      carColor: 'Уточнить при приёмке',
      carImage: '',
      clientName: lead.clientName,
      clientPhone: lead.clientPhone,
      services: lead.services,
      stage: 'new',
      bayId: null,
      masterName: 'Не назначен',
      price: 0,
      prepayment: 0,
      bonusRedeemed: 0,
      rollId: '',
      filmMeters: 0,
      filmWasteMeters: 0,
      filmCostPerM: 4800,
      consumablesCost: 0,
      masterPct: 28,
      dueDate: 'Обработать заявку',
      source: lead.source,
      bitrixId: '',
      notes: lead.notes,
      defects: {},
    });
  }
  addAudit('Автоворонка', 'system', `Автозаявка #${id} (${lead.source}): ${lead.clientName} · ${lead.carModel}`);
  return id;
}

// ── Main HTTP Router for /api/ops/* and /api/webhooks/* ──────────────────────
export async function handleOpsRoutes(req, res, pathname, urlObj, readBody) {
  const store = loadOpsDb();

  // ── 1. AUTH ENDPOINTS ──────────────────────────────────────────────────────
  if (pathname === '/api/ops/auth/status' && req.method === 'GET') {
    const sess = getSessionUser(req);
    if (sess && sess.blocked) {
      return jsonOut(res, 403, { ok: false, blocked: true, requireLogin: isRequireLoginActive(store), error: `Доступ сотрудника «${sess.user?.name || ''}» заблокирован владельцем` });
    }
    return jsonOut(res, 200, {
      ok: true,
      requireLogin: isRequireLoginActive(store),
      sessionUser: sess && sess.user ? { id: sess.user.id, name: sess.user.name, login: sess.user.login, role: sess.user.role, ext: sess.user.ext } : null,
    });
  }

  if (pathname === '/api/ops/auth/login' && req.method === 'POST') {
    const raw = await readBody(req);
    const body = parseReqBody(raw, req.headers['content-type'] || '');
    const login = String(body.login || '').trim().toLowerCase();
    const pass = String(body.password || '').trim();
    const { ip, device } = describeClient(req);
    const rlKey = `${ip}:${login || '*'}`;
    const now = Date.now();
    const rl = loginAttempts.get(rlKey);
    if (rl && rl.resetAt > now && rl.count >= LOGIN_MAX_FAILS) {
      const minsLeft = Math.max(1, Math.ceil((rl.resetAt - now) / 60_000));
      return jsonOut(res, 429, { ok: false, error: `Слишком много неудачных попыток. Повторите через ${minsLeft} мин.` });
    }
    const user = store.staff.find((u) => u.login.toLowerCase() === login);
    if (!user || !verifyPassword(pass, user.passHash)) {
      const nextCnt = (rl && rl.resetAt > now ? rl.count : 0) + 1;
      loginAttempts.set(rlKey, { count: nextCnt, resetAt: now + LOGIN_WINDOW_MS });
      addAudit('Авторизация', 'system', `Неудачный вход: «${login || '-'}» (${device} · IP ${ip})`);
      return jsonOut(res, 401, { ok: false, error: 'Неверный логин или пароль' });
    }
    if (!user.active) {
      addAudit(user.name, user.role, `Отклонён вход заблокированного сотрудника (${device} · IP ${ip})`);
      return jsonOut(res, 403, { ok: false, blocked: true, error: 'Доступ заблокирован владельцем студии' });
    }
    loginAttempts.delete(rlKey);
    const sid = crypto.randomBytes(24).toString('hex');
    const createdAt = Date.now();
    sessions.set(sid, { staffId: user.id, tokenVersion: user.tokenVersion, createdAt, ip, device });
    saveSessionsToDisk();
    user.lastLoginAt = new Date().toISOString();
    saveOpsDb();
    addAudit(user.name, user.role, `Вход в систему (${device} · IP ${ip} · сессия 24 ч)`);
    const secFlag = isHttpsReq(req) ? '; Secure' : '';
    return jsonOut(
      res,
      200,
      {
        ok: true,
        expiresAt: new Date(createdAt + SESSION_TTL_MS).toISOString(),
        user: { id: user.id, name: user.name, login: user.login, role: user.role, ext: user.ext, active: user.active },
      },
      { 'Set-Cookie': `crm_sid=${sid}; Path=/; HttpOnly; SameSite=Lax${secFlag}; Max-Age=${SESSION_TTL_SEC}` }
    );
  }

  if (pathname === '/api/ops/auth/logout' && req.method === 'POST') {
    const cookies = parseCookies(req);
    const { ip, device } = describeClient(req);
    if (cookies.crm_sid) {
      const s = sessions.get(cookies.crm_sid);
      const u = s ? store.staff.find((x) => x.id === s.staffId) : null;
      sessions.delete(cookies.crm_sid);
      saveSessionsToDisk();
      if (u) addAudit(u.name, u.role, `Выход из системы (${device} · IP ${ip})`);
    }
    const secFlag = isHttpsReq(req) ? '; Secure' : '';
    return jsonOut(res, 200, { ok: true }, { 'Set-Cookie': `crm_sid=; Path=/; HttpOnly; SameSite=Lax${secFlag}; Max-Age=0` });
  }

  // ── 2. REAL INBOUND WEBHOOKS (Avito / MAX / Megafon VATS / WhatsApp WABA) ─
  if (pathname === '/api/webhooks/avito' && req.method === 'POST') {
    const raw = await readBody(req);
    const body = parseReqBody(raw, req.headers['content-type'] || '');
    const val = body.payload?.value || body;
    const extId = String(val.chat_id || body.chatId || 'avito_' + Date.now());
    const msgType = String(val.type || 'text').toLowerCase();
    let text = String(val.content?.text || body.text || '').trim();
    if (!text) {
      if (msgType === 'voice') text = '[Голосовое сообщение Авито]';
      else if (msgType === 'location') text = '[Геолокация клиента]';
      else if (val.content?.link?.url) text = `Ссылка: ${val.content.link.url}`;
      else if (!val.content?.image && !body.imageUrl) text = 'Интересует оклейка авто плёнкой PPF';
    }
    let clientName = String(body.clientName || val.author_name || '').trim();
    const clientPhone = String(body.clientPhone || '');
    let carHint = String(body.carHint || val.item_title || '').trim();

    // If live Avito API is configured and author_name/item_title missing, fetch chat metadata!
    const avCfg = store.integrations.avito;
    if ((!clientName || !carHint) && avCfg.enabled && avCfg.oauthToken && avCfg.userId && extId) {
      try {
        const cr = await fetch(`https://api.avito.ru/messenger/v2/accounts/${encodeURIComponent(avCfg.userId)}/chats/${encodeURIComponent(extId)}`, {
          headers: { Authorization: `Bearer ${avCfg.oauthToken}` },
        });
        if (cr.ok) {
          const cj = await cr.json();
          const other = (cj.users || []).find((u) => String(u.id) !== String(avCfg.userId));
          if (other?.name && !clientName) clientName = other.name;
          if (cj.context?.value?.title && !carHint) carHint = cj.context.value.title;
        }
      } catch {}
    }
    clientName = clientName || 'Клиент с Авито';
    carHint = carHint || 'Запрос с Авито';

    let chat = store.chats.find((c) => c.channel === 'avito' && c.externalChatId === extId);
    if (!chat) {
      chat = {
        id: 'ch-avito-' + Date.now(),
        channel: 'avito',
        externalChatId: extId,
        listingTitle: String(body.listingTitle || val.item_title || 'Объявление Авито · Детейлинг'),
        clientName,
        clientPhone,
        carHint,
        orderId: '',
        unread: 0,
        wabaWindowUntil: null,
        updatedAt: new Date().toISOString(),
        messages: [],
      };
      store.chats.unshift(chat);
    }
    const imgSizes = val.content?.image?.sizes;
    const avitoImgUrl = body.imageUrl || (imgSizes ? Object.values(imgSizes)[Object.values(imgSizes).length - 1] : '');
    const attachments = avitoImgUrl ? [{ type: 'image', url: String(avitoImgUrl), name: 'Фото из Авито' }] : [];
    chat.messages.push({ id: 'm-' + Date.now(), dir: 'in', text, at: new Date().toISOString(), sender: chat.clientName, ...(attachments.length ? { attachments } : {}) });
    chat.unread = (chat.unread || 0) + 1;
    chat.updatedAt = new Date().toISOString();
    if (!chat.orderId) {
      chat.orderId = createAutoPipelineLead(store, {
        source: 'Авито',
        clientName: chat.clientName,
        clientPhone: chat.clientPhone,
        carModel: chat.carHint,
        notes: `Авито: ${text}`,
      });
    }
    store.chats.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    saveOpsDb();
    addAudit('Авито API', 'system', `Новое обращение в Авито: ${chat.clientName}`);
    return jsonOut(res, 200, { ok: true, chatId: chat.id, orderId: chat.orderId });
  }

  if (pathname === '/api/webhooks/max' && req.method === 'POST') {
    const raw = await readBody(req);
    const body = parseReqBody(raw, req.headers['content-type'] || '');
    const secHeader = req.headers['x-max-bot-api-secret'];
    if (store.integrations.max.enabled && store.integrations.max.webhookSecret && secHeader && secHeader !== store.integrations.max.webhookSecret) {
      return jsonOut(res, 403, { ok: false, error: 'Invalid X-Max-Bot-Api-Secret' });
    }
    const msg = body.message || body;
    const extId = String(msg.recipient?.chat_id || msg.sender?.user_id || body.chatId || 'max_' + Date.now());
    const text = String(msg.body?.text || body.text || 'Здравствуйте! Можно записаться на керамику?').trim();
    const clientName = String(body.clientName || msg.sender?.name || 'Клиент из MAX');
    const clientPhone = String(body.clientPhone || '');
    const carHint = String(body.carHint || 'Уточнить авто');

    let chat = store.chats.find((c) => c.channel === 'max' && c.externalChatId === extId);
    if (!chat) {
      chat = {
        id: 'ch-max-' + Date.now(),
        channel: 'max',
        externalChatId: extId,
        listingTitle: 'Бизнес-бот студии в MAX',
        clientName,
        clientPhone,
        carHint,
        orderId: '',
        unread: 0,
        wabaWindowUntil: null,
        updatedAt: new Date().toISOString(),
        messages: [],
      };
      store.chats.unshift(chat);
    }
    const maxImgAtt = Array.isArray(msg.body?.attachments) ? msg.body.attachments.find((a) => a.type === 'image' && a.payload?.url) : null;
    const maxImgUrl = body.imageUrl || maxImgAtt?.payload?.url || '';
    const attachments = maxImgUrl ? [{ type: 'image', url: String(maxImgUrl), name: 'Фото из MAX' }] : [];
    chat.messages.push({ id: 'm-' + Date.now(), dir: 'in', text, at: new Date().toISOString(), sender: chat.clientName, ...(attachments.length ? { attachments } : {}) });
    chat.unread = (chat.unread || 0) + 1;
    chat.updatedAt = new Date().toISOString();
    if (!chat.orderId) {
      chat.orderId = createAutoPipelineLead(store, {
        source: 'MAX',
        clientName: chat.clientName,
        clientPhone: chat.clientPhone,
        carModel: chat.carHint,
        notes: `MAX: ${text}`,
      });
    }
    store.chats.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    saveOpsDb();
    addAudit('MAX Bot API', 'system', `Новое сообщение в MAX: ${chat.clientName}`);
    return jsonOut(res, 200, { ok: true, chatId: chat.id, orderId: chat.orderId });
  }

  if (pathname === '/api/webhooks/whatsapp' && req.method === 'POST') {
    const raw = await readBody(req);
    const body = parseReqBody(raw, req.headers['content-type'] || '');
    // Wazzup v3 webhook verification ping
    if (body.test === true) {
      return jsonOut(res, 200, { ok: true });
    }
    // Wazzup v3 message delivery status callbacks (sent / delivered / read)
    if (Array.isArray(body.statuses) && body.statuses.length && !Array.isArray(body.messages)) {
      for (const st of body.statuses) {
        for (const ch of store.chats) {
          const target = (ch.messages || []).find((m) => m.externalId && m.externalId === st.messageId);
          if (target) target.status = st.status || 'delivered';
        }
      }
      saveOpsDb();
      return jsonOut(res, 200, { ok: true });
    }
    const msg0 = Array.isArray(body.messages) ? body.messages[0] : body;
    const phone = String(msg0.chatId || msg0.phone || body.clientPhone || '+7 915 410-22-90');
    const extId = normPhone(phone) + '@c.us';
    const text = String(msg0.text || body.text || 'Добрый день! Подскажите по записи на полировку.').trim();
    const clientName = String(msg0.contact?.name || body.clientName || 'Клиент WhatsApp');
    const carHint = String(body.carHint || 'Запрос WhatsApp');

    let chat = store.chats.find((c) => c.channel === 'whatsapp' && (c.externalChatId === extId || normPhone(c.clientPhone) === normPhone(phone)));
    if (!chat) {
      chat = {
        id: 'ch-wa-' + Date.now(),
        channel: 'whatsapp',
        externalChatId: extId,
        listingTitle: 'WhatsApp Business API',
        clientName,
        clientPhone: phone,
        carHint,
        orderId: '',
        unread: 0,
        wabaWindowUntil: nowIso(24 * 60),
        updatedAt: new Date().toISOString(),
        messages: [],
      };
      store.chats.unshift(chat);
    }
    chat.wabaWindowUntil = nowIso(24 * 60); // Refresh 24h WABA window on client reply!
    const waImgUrl = body.imageUrl || msg0.contentUri || '';
    const attachments = waImgUrl ? [{ type: 'image', url: String(waImgUrl), name: 'Фото WhatsApp' }] : [];
    chat.messages.push({ id: 'm-' + Date.now(), dir: 'in', text, at: new Date().toISOString(), sender: chat.clientName, ...(attachments.length ? { attachments } : {}) });
    chat.unread = (chat.unread || 0) + 1;
    chat.updatedAt = new Date().toISOString();
    if (!chat.orderId) {
      chat.orderId = createAutoPipelineLead(store, {
        source: 'WhatsApp',
        clientName: chat.clientName,
        clientPhone: chat.clientPhone,
        carModel: chat.carHint,
        notes: `WhatsApp: ${text}`,
      });
    }
    store.chats.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    saveOpsDb();
    addAudit('WhatsApp WABA', 'system', `Входящее WhatsApp (окно 24ч открыто): ${chat.clientName}`);
    return jsonOut(res, 200, { ok: true, chatId: chat.id, orderId: chat.orderId });
  }

  if (pathname === '/api/webhooks/megafon' && req.method === 'POST') {
    const raw = await readBody(req);
    const body = parseReqBody(raw, req.headers['content-type'] || '');
    // Verify Megafon VATS crm_token when live telephony is enabled!
    if (store.integrations.megafon.enabled && store.integrations.megafon.crmToken) {
      const incTok = String(body.crm_token || body.token || '');
      if (incTok && incTok !== store.integrations.megafon.crmToken) {
        return jsonOut(res, 403, { ok: false, error: 'Invalid Megafon crm_token' });
      }
    }
    const cmd = String(body.cmd || 'history').toLowerCase();
    const phone = String(body.phone || '+7 916 555-33-11');
    const ext = String(body.user || body.ext || '101');
    const pNorm = normPhone(phone);

    // Unified lookup across Chats + CRM Orders + CRM Clients!
    const chatHit = store.chats.find((c) => normPhone(c.clientPhone) === pNorm);
    const orderHit = (store.crmState?.orders || []).find((o) => normPhone(o.clientPhone) === pNorm);
    const clientHit = (store.crmState?.clients || []).find((c) => normPhone(c.phone) === pNorm);
    const foundName = orderHit?.clientName || clientHit?.name || chatHit?.clientName || '';
    const foundCar = orderHit?.carModel || clientHit?.car || chatHit?.carHint || '';

    if (cmd === 'contact') {
      return jsonOut(res, 200, {
        contact_name: foundName ? `${foundName}${foundCar ? ' (' + foundCar + ')' : ''}` : 'Клиент студии',
        responsible_user: ext,
      });
    }

    if (cmd === 'event') {
      const evType = String(body.type || '').toUpperCase();
      if (evType === 'INCOMING' || evType === 'RINGING') {
        activeIncomingCall = {
          id: 'ring-' + Date.now(),
          phone,
          clientName: String(body.clientName || foundName || 'Входящий клиент'),
          carHint: String(body.carHint || foundCar || 'Новый вызов'),
          orderId: orderHit?.id || chatHit?.orderId || '',
          ext,
          at: new Date().toISOString(),
        };
        dbRev += 1;
      } else if (evType === 'COMPLETED' || evType === 'CANCELLED' || evType === 'ACCEPTED') {
        activeIncomingCall = null;
        dbRev += 1;
      }
      return jsonOut(res, 200, { ok: true, ringing: activeIncomingCall });
    }

    const mgr = store.staff.find((u) => u.ext === ext);
    const direction = String(body.type || body.direction || 'in').toLowerCase().startsWith('out') ? 'out' : 'in';
    const status = String(body.status || 'answered').toLowerCase() === 'missed' || Number(body.duration) === 0 ? 'missed' : 'answered';
    const durationSec = status === 'missed' ? 0 : (Number(body.duration) || 118);

    let resolvedOrderId = String(body.orderId || orderHit?.id || chatHit?.orderId || '');
    if (!resolvedOrderId && direction === 'in') {
      resolvedOrderId = createAutoPipelineLead(store, {
        source: 'Звонок МегаФон',
        clientName: String(body.clientName || foundName || 'Входящий звонок'),
        clientPhone: phone,
        carModel: String(body.carHint || foundCar || 'Входящий звонок · Уточнить авто'),
        notes: String(body.note || (status === 'missed' ? 'Пропущенный вызов МегаФон (ступень: Менеджер → Управляющий)' : 'Входящий звонок МегаФон ВАТС')),
      });
    }

    const callRec = {
      id: 'call-' + Date.now(),
      direction,
      status,
      phone,
      clientName: String(body.clientName || foundName || 'Входящий клиент'),
      carHint: String(body.carHint || foundCar || 'Уточнить авто'),
      orderId: resolvedOrderId,
      managerName: status === 'missed' ? 'Не принят (101 → 102)' : (mgr ? mgr.name : `Оператор (${ext})`),
      ext,
      durationSec,
      recordingUrl: String(body.link || ''),
      at: new Date().toISOString(),
      note: String(body.note || (status === 'missed' ? 'Пропущенный вызов МегаФон ВАТС: автозаявка создана в воронке' : 'Запись звонка МегаФон ВАТС')),
    };
    activeIncomingCall = null;
    store.calls.unshift(callRec);
    store.calls = store.calls.slice(0, 80);
    saveOpsDb();
    addAudit('МегаФон ВАТС', 'system', `${direction === 'in' ? 'Входящий' : 'Исходящий'} звонок ${phone} (${status === 'missed' ? 'пропущен' : durationSec + 'с'})`);
    return jsonOut(res, 200, { ok: true, call: callRec });
  }

  // ── 3. MEDIA & AUDIO STREAMS (Auth / Signed-URL Protected!) ────────────────
  const mediaMatch = pathname.match(/^\/api\/ops\/media\/([a-zA-Z0-9._-]+)$/);
  if (mediaMatch && (req.method === 'GET' || req.method === 'HEAD')) {
    const file = path.basename(mediaMatch[1]);
    const sig = urlObj.searchParams.get('sig') || '';
    const hasValidSig = verifyMediaToken(file, sig, store.security.mediaSecret);
    if (!hasValidSig) {
      const mActor = resolveActor(req, {});
      if (mActor.blocked) return jsonOut(res, 403, { ok: false, blocked: true });
      if (mActor.authRequired) return jsonOut(res, 401, { ok: false, authRequired: true });
    }
    const full = path.join(UPLOADS_DIR, file);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
      return jsonOut(res, 404, { ok: false, error: 'Файл не найден' });
    }
    const ext = path.extname(file).toLowerCase();
    const stat = fs.statSync(full);
    res.writeHead(200, {
      'Content-Type': IMG_MIME_BY_EXT[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'private, max-age=86400',
    });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(full).pipe(res);
  }

  // Audio stream for call recordings (Protected when requireLogin is ON!)
  const audioMatch = pathname.match(/^\/api\/ops\/calls\/([^/]+)\/audio$/);
  if (audioMatch && req.method === 'GET') {
    const aActor = resolveActor(req, {});
    if (aActor.blocked) return jsonOut(res, 403, { ok: false, blocked: true });
    if (aActor.authRequired) return jsonOut(res, 401, { ok: false, authRequired: true });
    const call = store.calls.find((c) => c.id === decodeURIComponent(audioMatch[1]));
    if (!call) return jsonOut(res, 404, { ok: false, error: 'Запись не найдена' });
    if (call.recordingUrl && /^https?:\/\//i.test(call.recordingUrl)) {
      try {
        const up = await fetch(call.recordingUrl, { headers: { 'User-Agent': 'DetailingCRM/1.0' } });
        if (up.ok) {
          const ab = Buffer.from(await up.arrayBuffer());
          res.writeHead(200, { 'Content-Type': up.headers.get('content-type') || 'audio/mpeg', 'Content-Length': ab.length });
          return res.end(ab);
        }
      } catch {}
    }
    if(!demo)return jsonOut(res,404,{ok:false,error:'Запись звонка недоступна'});
    const seed = call.id.split('').reduce((a, ch) => a + ch.charCodeAt(0), 0);
    const wav = buildDemoCallWav(seed, 7);
    res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=300' });
    return res.end(wav);
  }

  // ── 4. PROTECTED CRM OPS API (/api/ops/*) ──────────────────────────────────
  if (!pathname.startsWith('/api/ops/')) return false;

  const rawBody = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) ? await readBody(req) : '';
  const body = parseReqBody(rawBody, req.headers['content-type'] || '');
  const actor = resolveActor(req, body);

  if (actor.blocked) {
    return jsonOut(res, 403, { ok: false, blocked: true, error: `Доступ сотрудника «${actor.user?.name || ''}» заблокирован владельцем` });
  }
  if (actor.authRequired) {
    return jsonOut(res, 401, { ok: false, authRequired: true, requireLogin: true, error: 'Требуется вход по логину и паролю' });
  }

  const isOwner = actor.user?.role === 'owner';

  if(demo&&pathname.startsWith('/api/ops/integrations'))return jsonOut(res,409,{ok:false,error:'Внешние подключения выключены в деморежиме.'});

  // Bootstrap all ops data (supports lightweight ?rev=N polling!)
  if (pathname === '/api/ops/bootstrap' && req.method === 'GET') {
    const clientRev = Number(urlObj.searchParams.get('rev') || 0);
    if (clientRev && clientRev === dbRev) {
      return jsonOut(res, 200, { ok: true, unchanged: true, rev: dbRev });
    }
    const sess = getSessionUser(req);
    const backups = isOwner ? listBackupFiles() : [];
    // Clear stale incoming call older than 45s
    if (activeIncomingCall && Date.now() - new Date(activeIncomingCall.at).getTime() > 45_000) {
      activeIncomingCall = null;
    }
    return jsonOut(res, 200, {
      ok: true,
      rev: dbRev,
      demo, instanceId:store.instanceId, timeZone,
      sessionUser: sess && !sess.blocked ? { id: sess.user.id, name: sess.user.name, login: sess.user.login, role: sess.user.role, ext: sess.user.ext } : null,
      security: {
        requireLogin: isRequireLoginActive(store),
        backupNote: store.security.backupNote,
        lastBackupAt: store.security.lastBackupAt,
        backupCount: backups.length,
        latestBackup: backups[0] || null,
      },
      staff: publicStaffList(store.staff),
      integrations: sanitizeIntegrations(store.integrations, isOwner),
      loyalty: computeLoyaltyWithExpiry(store.loyalty),
      chats: store.chats,
      calls: store.calls,
      autoLeads: store.autoLeads || [],
      incomingCall: activeIncomingCall,
      auditLogs: isOwner ? store.auditLogs : [],
    });
  }

  if(pathname==='/api/ops/crm-state'){
    const view=()=>sanitizeCrmStateForRole(store.crmState,actor.user);
    if(req.method==='GET'){
      if(Number(urlObj.searchParams.get('rev'))===dbRev)return jsonOut(res,200,{ok:true,unchanged:true,rev:dbRev});
      return jsonOut(res,200,{ok:true,rev:dbRev,state:view()});
    }
    if(req.method==='PATCH'){
      try{
        submitChanges(body,actor.user);
        return jsonOut(res,200,{ok:true,rev:dbRev,state:view(),loyalty:computeLoyaltyWithExpiry(store.loyalty)});
      }catch(e){
        if(!e.status)throw e;
        return jsonOut(res,e.status,{ok:false,error:e.message,state:view(),rev:dbRev});
      }
    }
    return jsonOut(res,405,{ok:false,error:'Обновите вкладку CRM.'});
  }
  if(pathname==='/api/ops/reset-demo'&&req.method==='POST'&&demo&&isOwner){
    const fresh=newStudio();
    fresh.instanceId=crypto.randomUUID();
    fresh.security.mediaSecret=store.security.mediaSecret;
    fresh.crmState.settings=[{id:'studio',brand:'Detailing Studio',city:'',planTarget:2500000,taxPct:0}];
    fresh.recentChanges=[];fresh.lastNumber=2424;
    saveOpsDb(fresh);
    Object.assign(store,fresh);
    return jsonOut(res,200,{ok:true});
  }

  // Real manual backup trigger (Owner only)
  if (pathname === '/api/ops/backup' && req.method === 'POST') {
    if (!isOwner) return jsonOut(res, 403, { ok: false, error: 'Резервное копирование доступно только владельцу' });
    const result = runDatabaseBackup('manual');
    return jsonOut(res, 200, { ok: true, ...result });
  }

  // Chat assignment ("Взял в работу" so managers never collide!)
  const assignMatch = pathname.match(/^\/api\/ops\/chats\/([^/]+)\/assign$/);
  if (assignMatch && req.method === 'POST') {
    const chat = store.chats.find((c) => c.id === decodeURIComponent(assignMatch[1]));
    if (!chat) return jsonOut(res, 404, { ok: false, error: 'Диалог не найден' });
    const targetName = body.clear ? '' : String(body.assignedTo || actor.user?.name || '');
    const targetId = body.clear ? '' : String(body.assignedId || actor.user?.id || '');
    chat.assignedTo = targetName;
    chat.assignedId = targetId;
    saveOpsDb();
    addAudit(actor.user?.name || 'Сотрудник', actor.user?.role || 'manager', targetName ? `Взял чат в работу: ${chat.clientName}` : `Снял назначение с чата: ${chat.clientName}`);
    return jsonOut(res, 200, { ok: true, chat });
  }

  // Chats: send reply (text and/or photos: NEVER allows deleting messages!)
  const replyMatch = pathname.match(/^\/api\/ops\/chats\/([^/]+)\/reply$/);
  if (replyMatch && req.method === 'POST') {
    const chatId = decodeURIComponent(replyMatch[1]);
    const chat = store.chats.find((c) => c.id === chatId);
    if (!chat) return jsonOut(res, 404, { ok: false, error: 'Диалог не найден' });
    const text = String(body.text || '').trim();
    const rawImages = Array.isArray(body.images)
      ? body.images.slice(0, 4)
      : (body.imageDataUrl ? [{ dataUrl: body.imageDataUrl, name: body.imageName || 'Фото' }] : []);

    const savedImages = [];
    for (const item of rawImages) {
      if (item?.dataUrl) {
        const saved = saveChatImageDataUrl(item.dataUrl, item.name, store.security.mediaSecret);
        if (saved) savedImages.push(saved);
      } else if (item?.url && /^(assets\/|\/api\/ops\/media\/|https?:\/\/)/i.test(String(item.url))) {
        savedImages.push({ type: 'image', url: String(item.url), name: String(item.name || 'Фото').slice(0, 80) });
      }
    }

    if (!text && !savedImages.length) {
      return jsonOut(res, 400, { ok: false, error: 'Введите текст или прикрепите фото' });
    }

    if (chat.channel === 'whatsapp' && chat.wabaWindowUntil && new Date(chat.wabaWindowUntil).getTime() < Date.now() && !body.asTemplate) {
      return jsonOut(res, 409, { ok: false, wabaExpired: true, error: '24-часовое окно WhatsApp закрыто: отправьте одобренный шаблон WABA' });
    }

    const proto = req.headers['x-forwarded-proto'] || 'http';
    const host = req.headers.host || '';
    const publicOrigin = (process.env.RENDER_EXTERNAL_URL || (host ? `${proto}://${host}` : '')).replace(/\/$/, '');

    let delivery = { live: false, mode: 'demo' };
    if(!demo){
    if (chat.channel === 'avito') delivery = await dispatchAvitoReply(chat, text, savedImages);
    else if (chat.channel === 'max') delivery = await dispatchMaxReply(chat, text, savedImages);
    else if (chat.channel === 'whatsapp') {
      delivery = await dispatchWhatsappReply(chat, text, savedImages, publicOrigin, {
        asTemplate: Boolean(body.asTemplate),
        templateGuid: body.templateGuid || '',
        templateValues: Array.isArray(body.templateValues) ? body.templateValues : [chat.clientName || 'Клиент'],
      });
    }

    }
    const senderName = String(body.senderName || actor.user?.name || 'Менеджер');
    const senderRole = String(body.senderRole || actor.user?.role || 'manager');
    if (!chat.assignedTo) {
      chat.assignedTo = senderName;
      chat.assignedId = actor.user?.id || '';
    }
    const publicAttachments = savedImages.map((im) => ({ type: 'image', url: im.url, name: im.name }));
    const msg = {
      id: 'm-' + Date.now(),
      dir: 'out',
      text,
      at: new Date().toISOString(),
      sender: senderName,
      senderRole,
      status: delivery.live ? 'sent' : 'saved',
      template: Boolean(body.asTemplate),
      delivery: delivery.live ? delivery.mode : 'saved',
      ...(publicAttachments.length ? { attachments: publicAttachments } : {}),
    };
    chat.messages.push(msg);
    chat.unread = 0;
    chat.updatedAt = msg.at;
    saveOpsDb();
    const photoNote = publicAttachments.length ? ` (+${publicAttachments.length} фото)` : '';
    addAudit(senderName, senderRole, `Ответил в ${chat.channel.toUpperCase()} (${chat.clientName})${photoNote}`);
    return jsonOut(res, 200, { ok: true, message: msg, delivery });
  }

  const readMatch = pathname.match(/^\/api\/ops\/chats\/([^/]+)\/read$/);
  if (readMatch && req.method === 'POST') {
    const chat = store.chats.find((c) => c.id === decodeURIComponent(readMatch[1]));
    if (chat) {
      chat.unread = 0;
      saveOpsDb();
    }
    return jsonOut(res, 200, { ok: true });
  }

  const linkMatch = pathname.match(/^\/api\/ops\/chats\/([^/]+)\/link$/);
  if (linkMatch && req.method === 'POST') {
    const chat = store.chats.find((c) => c.id === decodeURIComponent(linkMatch[1]));
    if (chat && body.orderId) {
      chat.orderId = String(body.orderId);
      saveOpsDb();
    }
    return jsonOut(res, 200, { ok: true });
  }

  // Calls: outbound Click-to-Call via Megafon VATS API
  if (pathname === '/api/ops/calls/make' && req.method === 'POST') {
    const phone = String(body.phone || '').trim();
    if (!phone) return jsonOut(res, 400, { ok: false, error: 'Не указан номер телефона' });
    const ext = String(body.ext || actor.user?.ext || '101');
    const dispatch = demo?{live:false,mode:'demo'}:await dispatchMegafonMakeCall(ext, phone);
    if(!dispatch.live&&!demo)return jsonOut(res,422,{ok:false,error:'Технический вызов не состоялся. Проверьте подключение ВАТС.'});
    const callRec = {
      id: 'call-' + Date.now(),
      direction: 'out',
      status: dispatch.live ? 'initiated' : 'demo',
      phone,
      clientName: String(body.clientName || 'Клиент'),
      carHint: String(body.carHint || ''),
      orderId: String(body.orderId || ''),
      managerName: String(body.managerName || actor.user?.name || 'Менеджер'),
      ext,
      durationSec: 0,
      recordingUrl: '',
      at: new Date().toISOString(),
      note: dispatch.live ? 'Исходящий вызов через МегаФон ВАТС API' : 'Демонстрация исходящего вызова. Вызов клиенту не отправлялся.',
    };
    store.calls.unshift(callRec);
    store.calls = store.calls.slice(0, 80);
    saveOpsDb();
    addAudit(callRec.managerName, actor.user?.role || 'manager', `Позвонил клиенту ${phone} (МегаФон ВАТС доб. ${ext})`);
    return jsonOut(res, 200, { ok: true, call: callRec, dispatch });
  }

  // Loyalty: update rules (Owner only)
  if (pathname === '/api/ops/loyalty/rules' && req.method === 'PATCH') {
    if (!isOwner) return jsonOut(res, 403, { ok: false, error: 'Правила лояльности редактирует только владелец' });
    const r = store.loyalty.rules;
    if (body.enabled !== undefined) r.enabled = Boolean(body.enabled);
    if (body.cashbackPct !== undefined) r.cashbackPct = Math.max(0, Math.min(50, Number(body.cashbackPct) || 0));
    if (body.maxRedeemPct !== undefined) r.maxRedeemPct = Math.max(0, Math.min(100, Number(body.maxRedeemPct) || 0));
    if (body.welcomeBonus !== undefined) r.welcomeBonus = Math.max(0, Number(body.welcomeBonus) || 0);
    if (body.expireDays !== undefined) r.expireDays = Math.max(0, Number(body.expireDays) || 0);
    if (body.minOrderSum !== undefined) r.minOrderSum = Math.max(0, Number(body.minOrderSum) || 0);
    if (body.autoCreditOnReady !== undefined) r.autoCreditOnReady = Boolean(body.autoCreditOnReady);
    saveOpsDb();
    addAudit(actor.user?.name, 'owner', `Обновил правила лояльности: кэшбэк ${r.cashbackPct}%, списание до ${r.maxRedeemPct}%`);
    return jsonOut(res, 200, { ok: true, rules: r });
  }

  // Loyalty: credit / redeem / adjust bonus points (with double-credit lock per orderId!)
  if (pathname === '/api/ops/loyalty/tx' && req.method === 'POST') {
    const key = normPhone(body.phone) || String(body.clientName || '').trim().toLowerCase();
    if (!key) return jsonOut(res, 400, { ok: false, error: 'Не указан клиент' });

    const type = String(body.type || 'credit'); // 'credit' | 'redeem' | 'adjust'
    const orderId = String(body.orderId || '');
    if (type === 'credit' && orderId && body.auto && store.loyalty.creditedOrderIds.includes(orderId)) {
      return jsonOut(res, 200, { ok: true, skippedDuplicate: true, loyalty: store.loyalty });
    }
    if (type === 'adjust' && !isOwner) {
      return jsonOut(res, 403, { ok: false, error: 'Ручная корректировка бонусов доступна только владельцу' });
    }

    const loyaltyBefore=structuredClone(store.loyalty);
    if (!store.loyalty.balances[key]) {
      store.loyalty.balances[key] = {
        name: String(body.clientName || 'Клиент'),
        phone: String(body.phone || ''),
        balance: Number(store.loyalty.rules.welcomeBonus) || 0,
        totalEarned: Number(store.loyalty.rules.welcomeBonus) || 0,
        totalSpent: 0,
      };
    }
    const acct = store.loyalty.balances[key];
    let delta = Math.round(Number(body.amount) || 0);
    if (type === 'redeem') {
      const order=store.crmState.orders.find(o=>o.id===orderId);
      if(orderId){
        const limit=order?Math.min(Studio.due(order),Math.round(order.price*store.loyalty.rules.maxRedeemPct/100)-(order.bonusRedeemed||0)):0;
        if(!order||!store.loyalty.rules.enabled||Math.abs(delta)>limit||Math.abs(delta)>acct.balance||!delta){
          store.loyalty=loyaltyBefore;
          return jsonOut(res,409,{ok:false,error:'Проверьте доступный остаток и лимит бонусов.'});
        }
        order.bonusRedeemed=(order.bonusRedeemed||0)+Math.abs(delta);
        order.version=(order.version||0)+1;
        order.updatedAt=nowIso();
      }
      delta = -Math.min(acct.balance, Math.abs(delta));
      if (delta === 0) return jsonOut(res, 400, { ok: false, error: 'Недостаточно бонусов для списания' });
    }
    acct.balance = Math.max(0, acct.balance + delta);
    if (delta > 0) acct.totalEarned += delta;
    if (delta < 0) acct.totalSpent += Math.abs(delta);
    if (type === 'credit' && orderId && !store.loyalty.creditedOrderIds.includes(orderId)) {
      store.loyalty.creditedOrderIds.push(orderId);
    }

    const tx = {
      id: 'lg-' + Date.now(),
      at: new Date().toISOString(),
      phone: acct.phone || String(body.phone || ''),
      clientName: acct.name,
      type,
      amount: delta,
      orderId,
      note: String(body.note || (delta >= 0 ? 'Начисление бонусов' : 'Списание бонусов')),
      by: String(body.by || actor.user?.name || 'Система'),
    };
    store.loyalty.ledger.unshift(tx);

    saveOpsDb();
    addAudit(tx.by, actor.user?.role || 'system', `${delta >= 0 ? 'Начислил +' : 'Списал '}${delta} бонусов (${acct.name})`);
    return jsonOut(res, 200, { ok: true, tx, balance: acct.balance, loyalty: store.loyalty });
  }

  // Staff Management & 1-Click Block (Owner only)
  if (pathname === '/api/ops/staff' && req.method === 'POST') {
    if (!isOwner) return jsonOut(res, 403, { ok: false, error: 'Только владелец может добавлять сотрудников' });
    const name = String(body.name || '').trim();
    const login = String(body.login || '').trim().toLowerCase();
    const password=String(body.password||'').trim();
    if(!password)return jsonOut(res,400,{ok:false,error:'Введите пароль сотрудника'});
    const role = ['owner', 'manager', 'master'].includes(body.role) ? body.role : 'manager';
    const ext = String(body.ext || '').trim();
    if (!name || !login) return jsonOut(res, 400, { ok: false, error: 'Укажите имя и логин сотрудника' });
    if (store.staff.some((u) => u.login.toLowerCase() === login)) {
      return jsonOut(res, 409, { ok: false, error: 'Такой логин уже занят' });
    }
    const newStaff = {
      id: 'st-' + Date.now(),
      name,
      login,
      role,
      ext,
      active: true,
      tokenVersion: 1,
      passHash: hashPassword(password),
      lastLoginAt: '',
    };
    store.staff.push(newStaff);
    saveOpsDb();
    addAudit(actor.user?.name, 'owner', `Добавил сотрудника ${name} (${role}, логин ${login})`);
    return jsonOut(res, 200, { ok: true, staff: publicStaffList(store.staff) });
  }

  const staffMatch = pathname.match(/^\/api\/ops\/staff\/([^/]+)$/);
  if (staffMatch && req.method === 'PATCH') {
    if (!isOwner) return jsonOut(res, 403, { ok: false, error: 'Только владелец управляет доступом' });
    const u = store.staff.find((x) => x.id === decodeURIComponent(staffMatch[1]));
    if (!u) return jsonOut(res, 404, { ok: false, error: 'Сотрудник не найден' });
    if (u.role === 'owner' && body.active === false) {
      return jsonOut(res, 400, { ok: false, error: 'Нельзя заблокировать владельца студии' });
    }
    if (body.active !== undefined) {
      u.active = Boolean(body.active);
      u.tokenVersion += 1; // Instantly invalidates every open session on phone & desktop!
      for (const [sid, s] of sessions.entries()) {
        if (s.staffId === u.id) sessions.delete(sid);
      }
      saveSessionsToDisk();
      addAudit(actor.user?.name, 'owner', u.active ? `Разблокировал доступ: ${u.name}` : `Заблокировал доступ в 1 клик: ${u.name}`);
    }
    if (body.ext !== undefined && String(body.ext).trim() !== String(u.ext || '')) {
      u.ext = String(body.ext).trim();
      addAudit(actor.user?.name, 'owner', `Обновил доб. номер (${u.ext || '-'}): ${u.name}`);
    }
    if (body.password && String(body.password).trim()) {
      u.passHash = hashPassword(String(body.password).trim());
      u.tokenVersion += 1;
      if (u.id !== actor.user?.id) {
        for (const [sid, s] of sessions.entries()) {
          if (s.staffId === u.id) sessions.delete(sid);
        }
        saveSessionsToDisk();
      }
      addAudit(actor.user?.name, 'owner', `Сменил пароль сотрудника: ${u.name}`);
    }
    saveOpsDb();
    return jsonOut(res, 200, { ok: true, staff: publicStaffList(store.staff) });
  }

  // Security settings (Require Login toggle)
  if (pathname === '/api/ops/security' && req.method === 'PATCH') {
    if (!isOwner) return jsonOut(res, 403, { ok: false, error: 'Доступно только владельцу' });
    if (body.requireLogin !== undefined) store.security.requireLogin = Boolean(body.requireLogin);
    saveOpsDb();
    addAudit(actor.user?.name, 'owner', store.security.requireLogin ? 'Включил обязательный вход по логину/паролю' : 'Отключил обязательный вход (режим демо)');
    return jsonOut(res, 200, { ok: true, security: store.security });
  }

  // Integrations config save (Owner only: secrets stay strictly server-side!)
  if (pathname === '/api/ops/integrations' && req.method === 'PATCH') {
    if (!isOwner) return jsonOut(res, 403, { ok: false, error: 'Ключи API доступны только владельцу' });
    const ch = String(body.channel || '');
    const d = body.config || {};
    if (ch === 'avito') {
      store.integrations.avito.enabled = Boolean(d.enabled);
      if (d.clientId !== undefined) store.integrations.avito.clientId = String(d.clientId).trim();
      if (d.clientSecret) store.integrations.avito.clientSecret = String(d.clientSecret).trim();
      if (d.userId !== undefined) store.integrations.avito.userId = String(d.userId).trim();
      addAudit(actor.user?.name, 'owner', `Обновил настройки Авито API (${store.integrations.avito.enabled ? 'вкл' : 'выкл'})`);
    } else if (ch === 'max') {
      store.integrations.max.enabled = Boolean(d.enabled);
      if (d.botToken) store.integrations.max.botToken = String(d.botToken).trim();
      if (d.apiBase) store.integrations.max.apiBase = String(d.apiBase).trim();
      addAudit(actor.user?.name, 'owner', `Обновил настройки MAX Bot API (${store.integrations.max.enabled ? 'вкл' : 'выкл'})`);
    } else if (ch === 'megafon') {
      store.integrations.megafon.enabled = Boolean(d.enabled);
      if (d.vatsDomain !== undefined) store.integrations.megafon.vatsDomain = String(d.vatsDomain).trim();
      if (d.crmToken) store.integrations.megafon.crmToken = String(d.crmToken).trim();
      addAudit(actor.user?.name, 'owner', `Обновил настройки МегаФон ВАТС API (${store.integrations.megafon.enabled ? 'вкл' : 'выкл'})`);
    } else if (ch === 'whatsapp') {
      store.integrations.whatsapp.enabled = Boolean(d.enabled);
      if (d.provider) store.integrations.whatsapp.provider = String(d.provider).trim();
      if (d.apiKey) store.integrations.whatsapp.apiKey = String(d.apiKey).trim();
      if (d.channelId !== undefined) store.integrations.whatsapp.channelId = String(d.channelId).trim();
      if (d.phoneDisplay !== undefined) store.integrations.whatsapp.phoneDisplay = String(d.phoneDisplay).trim();
      if (d.wabaStatus) store.integrations.whatsapp.wabaStatus = String(d.wabaStatus).trim();
      addAudit(actor.user?.name, 'owner', `Обновил настройки WhatsApp WABA (${store.integrations.whatsapp.provider})`);
    } else {
      return jsonOut(res, 400, { ok: false, error: 'Неизвестный канал' });
    }
    saveOpsDb();
    return jsonOut(res, 200, { ok: true, integrations: sanitizeIntegrations(store.integrations, true) });
  }

  // Real Avito Webhook Subscription + Initial Chat History Sync (Owner only)
  if (pathname === '/api/ops/integrations/avito/sync' && req.method === 'POST') {
    if (!isOwner) return jsonOut(res, 403, { ok: false, error: 'Доступно только владельцу' });
    const cfg = store.integrations.avito;
    if (!cfg.clientId || !cfg.clientSecret || !cfg.userId) {
      return jsonOut(res, 400, { ok: false, error: 'Сначала сохраните Client ID, Client Secret и User ID Авито' });
    }
    try {
      const form = new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
      });
      const tr = await fetch('https://api.avito.ru/token/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      const tj = await tr.json();
      if (!tr.ok || !tj.access_token) {
        return jsonOut(res, 400, { ok: false, error: tj.error_description || 'Ошибка OAuth Авито: проверьте ключи' });
      }
      cfg.oauthToken = tj.access_token;
      cfg.oauthExpiresAt = Date.now() + (Number(tj.expires_in) || 86400) * 1000;
      const proto = req.headers['x-forwarded-proto'] || 'https';
      const host = req.headers.host || '';
      const webhookUrl = String(body.webhookUrl || `${process.env.RENDER_EXTERNAL_URL || `${proto}://${host}`}/api/webhooks/avito`).replace(/([^:]\/)\/+/g, '$1');
      let webhookSubscribed = false;
      if (/^https:\/\//i.test(webhookUrl)) {
        const wr = await fetch('https://api.avito.ru/messenger/v3/webhook', {
          method: 'POST',
          headers: { Authorization: `Bearer ${cfg.oauthToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: webhookUrl }),
        });
        webhookSubscribed = wr.ok;
      }
      // Pull latest chats history from Avito
      let imported = 0;
      const lr = await fetch(`https://api.avito.ru/messenger/v2/accounts/${encodeURIComponent(cfg.userId)}/chats?limit=20`, {
        headers: { Authorization: `Bearer ${cfg.oauthToken}` },
      });
      if (lr.ok) {
        const lj = await lr.json();
        for (const c of (lj.chats || [])) {
          if (store.chats.some((x) => x.channel === 'avito' && x.externalChatId === c.id)) continue;
          const other = (c.users || []).find((u) => String(u.id) !== String(cfg.userId));
          const lastText = c.last_message?.content?.text || 'Диалог из Авито';
          store.chats.unshift({
            id: 'ch-avito-' + c.id,
            channel: 'avito',
            externalChatId: c.id,
            listingTitle: c.context?.value?.title || 'Объявление Авито',
            clientName: other?.name || 'Клиент Авито',
            clientPhone: '',
            carHint: c.context?.value?.title || 'Запрос с Авито',
            orderId: '',
            unread: c.last_message?.direction === 'in' ? 1 : 0,
            wabaWindowUntil: null,
            updatedAt: c.updated ? new Date(c.updated * 1000).toISOString() : new Date().toISOString(),
            messages: [{ id: 'm-av-' + Date.now() + imported, dir: c.last_message?.direction === 'out' ? 'out' : 'in', text: lastText, at: new Date().toISOString(), sender: other?.name || 'Клиент Авито' }],
          });
          imported += 1;
        }
      }
      cfg.enabled = true;
      saveOpsDb();
      addAudit(actor.user?.name, 'owner', `Синхронизировал Авито API (вебхук: ${webhookSubscribed ? 'да' : 'нужен HTTPS'}, импорт чатов: ${imported})`);
      return jsonOut(res, 200, { ok: true, webhookSubscribed, imported });
    } catch (e) {
      return jsonOut(res, 502, { ok: false, error: 'Ошибка сети Авито: ' + e.message });
    }
  }

  // Real MAX Bot Webhook Subscription (Owner only)
  if (pathname === '/api/ops/integrations/max/subscribe' && req.method === 'POST') {
    if (!isOwner) return jsonOut(res, 403, { ok: false, error: 'Доступно только владельцу' });
    const cfg = store.integrations.max;
    if (!cfg.botToken) {
      return jsonOut(res, 400, { ok: false, error: 'Сначала сохраните Bot Access Token MAX' });
    }
    try {
      const base = (cfg.apiBase || 'https://platform-api2.max.ru').replace(/\/$/, '');
      const proto = req.headers['x-forwarded-proto'] || 'https';
      const host = req.headers.host || '';
      const webhookUrl = String(body.webhookUrl || `${process.env.RENDER_EXTERNAL_URL || `${proto}://${host}`}/api/webhooks/max`);
      const r = await fetch(`${base}/subscriptions`, {
        method: 'POST',
        headers: { Authorization: cfg.botToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: webhookUrl, secret: cfg.webhookSecret }),
      });
      const rj = await r.json().catch(() => ({}));
      if (!r.ok) return jsonOut(res, 400, { ok: false, error: rj.message || `Ошибка подписки MAX (${r.status})` });
      cfg.enabled = true;
      saveOpsDb();
      addAudit(actor.user?.name, 'owner', 'Зарегистрировал боевой вебхук бизнес-бота MAX');
      return jsonOut(res, 200, { ok: true, webhookUrl });
    } catch (e) {
      return jsonOut(res, 502, { ok: false, error: 'Ошибка сети MAX: ' + e.message });
    }
  }

  return jsonOut(res, 404, { ok: false, error: 'Unknown ops endpoint' });
}
