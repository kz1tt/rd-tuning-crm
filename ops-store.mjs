import {seedPublicInbox} from './demo-chat-seed.mjs';
import {managerReport} from './manager-stats.mjs';
import {searchClients} from './client-search.mjs';
import {settle, expire, transact} from './loyalty.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';


import * as vk from './vk.mjs';
import * as wa from './whatsapp.mjs';
import * as avito from './avito-api.mjs';
import * as max from './max-api.mjs';
import * as mega from './megafon-api.mjs';
import {avitoEvent,maxEvent,ingestMessenger,equalSecret} from './messenger-inbox.mjs';
import { ingest } from './vk-inbox.mjs';
import { privateDemo, openStore, dataDir as DATA_DIR, mediaDir as UPLOADS_DIR, backupDir as BACKUPS_DIR, demo, exportSnapshot,filename } from './storage.mjs';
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

function saveChatImageDataUrl(dataUrl, rawName = '') {
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) return null;
  const mime = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const ext = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : mime === 'image/gif' ? '.gif' : '.jpg';
  const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
  if (!buf.length || buf.length > 3_500_000) return null;
  const filename = `chat-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buf);
  return {
    type: 'image',
    url: `/api/ops/media/${filename}`,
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
        passHash: hashPassword(crypto.randomBytes(32).toString('hex')),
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
        passHash: hashPassword(crypto.randomBytes(32).toString('hex')),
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
        passHash: hashPassword(crypto.randomBytes(32).toString('hex')),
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
        passHash: hashPassword(crypto.randomBytes(32).toString('hex')),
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
      whatsapp: { enabled:false, provider:'meta', phoneId:'', wabaId:'', templates:[], wabaStatus:'pending_check' },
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
  fs.writeFileSync(dest+'.tmp', exportSnapshot({...store,chats:storage.fullSnapshot(store.chats)}), {mode:0o600});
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
  if(demo) {
    init.crmState=demoState();
    if(privateDemo) {
      init.security.requireLogin=true;
      init.security.privateDemo=true;
      init.chats=[];init.calls=[];init.autoLeads=[];init.auditLogs=[];
      init.staff=init.staff.filter(u=>u.role==='owner');
      init.staff[0].passHash=hashPassword(process.env.CRM_OWNER_PASSWORD.trim());
    }else seedPublicInbox(init);
  }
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
  if(privateDemo && !fs.existsSync(filename) && (process.env.CRM_OWNER_PASSWORD||'').trim().length<12)
    throw Error('Закрытая демонстрация требует отдельный CRM_OWNER_PASSWORD длиной от 12 символов.');
  if(!demo&&!fs.existsSync(filename)&&!fs.existsSync(path.join(DATA_DIR,'ops-db.json'))&&(process.env.CRM_OWNER_PASSWORD||'').trim().length<12)
    throw Error('Для первого запуска рабочей базы задайте CRM_OWNER_PASSWORD длиной от 12 символов.');
  storage=openStore();
  db=storage.snapshot || newStudio();
  if(demo && (privateDemo!==!!db.security.privateDemo || (!privateDemo && (db.integrations.vk?.token || db.chats.some(c=>c.vkGroupId)))))
    throw Error('Для закрытой и открытой демонстраций нужны разные каталоги CRM_DATA_DIR.');
  db.instanceId ||= crypto.randomUUID();
  db.security.mediaSecret ||= crypto.randomBytes(16).toString('hex');
  db.security.backupNote='Копирование каждые 24 часа, последние 30 копий';
  db.crmState ||= {orders:[],rolls:[],clients:[]};
  db.crmState.settings ||= [{id:'studio',brand:'Детейлинг',city:'',taxPct:0,planTarget:2500000}];
  db.autoLeads ||= [];
  if(demo&&!privateDemo&&Number(db.seedVersion||0)<3)seedPublicInbox(db);
  db.integrations.avito.webhookSecret ||= crypto.randomBytes(24).toString('hex');
  if(!db.integrations.megafon.callbackToken)db.integrations.megafon.enabled=false;
  if(db.integrations.whatsapp?.provider!=='meta' || !db.integrations.whatsapp?.token) db.integrations.whatsapp={enabled:false,provider:'meta',templates:[],wabaStatus:'pending_check'};
  for(const o of db.crmState.orders){
    o.version ||= 1;
    o.payments ||= [];
    if(o.bayId&&!o.slot&&!Studio.finished(o))o.slot=Studio.slot(o);
  }
  saveOpsDb();
  if(!listBackupFiles().length)runDatabaseBackup('boot');
  configurePoll();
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
  expire(loyalty);
  for(const order of next.crmState.orders){
    const was=current.get(order.id);
    if(order===was)continue;
    if(!was)order.number=++next.lastNumber;
    storeOrderImages(order);
    settle(loyalty,order,was);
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
  return !demo || privateDemo || Boolean(store?.security?.requireLogin);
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
          id:o.id, stage:o.stage, slot:o.slot, spanDays:o.spanDays, bayId:o.bayId, masterName:'Другой мастер',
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

let expiryCheck=0;
function refreshBalances(store){
  if(Date.now()<expiryCheck)return;
  const loyalty=structuredClone(store.loyalty);
  if(expire(loyalty)){
    saveOpsDb({...store,loyalty});
    store.loyalty=loyalty;
  }
  expiryCheck=Date.now()+60000;
}

// ── Real Outbound API Dispatchers (Avito / MAX / Megafon VATS / WABA) ────────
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
  const view=vk.describe(integ.vk, !demo||privateDemo, isOwner, vkStatus);
  if (!isOwner) {
    return {
      vk:view, avito: { enabled: !!integ.avito.enabled },
      max: { enabled: !!integ.max.enabled },
      megafon: { enabled: !!integ.megafon.enabled },
      whatsapp: wa.describe(integ.whatsapp,false),
    };
  }
  return {
    vk:view,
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
      hasCallbackToken:!!integ.megafon.callbackToken,
    },
    whatsapp: wa.describe(integ.whatsapp,true),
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

let stopPoll, vkStatus='';
function updateInbox(events,ts) {
  const cfg=db.integrations.vk;
  const ids=ingest(db,events,ts,(next,changed)=>changed?saveOpsDb(next):storage.commit(next));
  for (const id of ids) {
    const chat=db.chats.find(c=>c.id===id);
    vk.profile(cfg,Number(chat.externalChatId)).then(profile=>{
      if(!profile || db.integrations.vk!==cfg) return;
      const current=db.chats.find(c=>c.id===id);
      if(!current)return;
      const lead=db.crmState.orders.find(o=>o.id===current.orderId);
      if(lead && lead.clientName===current.clientName)lead.clientName=profile.name;
      current.clientName=profile.name;
      current.avatar=profile.avatar;
      for(const m of current.messages) if(m.dir==='in')m.sender=profile.name;
      saveOpsDb();
    }).catch(()=>{}); // A name lookup must never block the incoming message.
  }
}
function configurePoll(){
  stopPoll?.();
  vkStatus='';
  const cfg=db.integrations.vk;
  if ((!demo||privateDemo) && cfg?.enabled && cfg.mode==='poll') {
    stopPoll=vk.startPolling(cfg,updateInbox,status=>{
      if(status!==vkStatus){vkStatus=status;dbRev++}
    });
  }
}
function orderPhoto(chat,url){
  const order=db.crmState.orders.find(o=>o.id===chat.orderId);
  if(!order?.photos?.some(p=>p.src===url))return null;
  const filename=String(url).match(/^\/api\/ops\/media\/([\w-]+\.(?:png|webp|gif|jpe?g))$/i)?.[1];
  if(!filename)return null;
  const local=path.join(UPLOADS_DIR,filename);
  if(!fs.existsSync(local))return null;
  return {url, filename, mime:IMG_MIME_BY_EXT[path.extname(filename)],buffer:fs.readFileSync(local)};
}

const sending=new Set();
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

  if (pathname==='/api/webhooks/vk' && req.method==='POST') {
    const body=parseReqBody(await readBody(req),req.headers['content-type']||'');
    const cfg=store.integrations.vk;
    if(demo && !privateDemo)return jsonOut(res,404,{ok:false});
    vk.checkCallback(cfg,body);
    const confirmation=body.type==='confirmation';
    if(confirmation){cfg.confirmed=true;saveOpsDb()}
    else updateInbox([body]);
    res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
    res.end(confirmation?cfg.confirmation:'ok');
    return true;
  }
  if(pathname==='/api/webhooks/whatsapp'){
    if(demo)return jsonOut(res,404,{ok:false});
    const cfg=store.integrations.whatsapp;
    if(req.method==='GET'){
      const challenge=wa.verify(cfg,urlObj.searchParams);
      res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end(challenge);return true;
    }
    if(req.method==='POST'){
      const raw=await readBody(req);
      wa.authenticate(cfg,raw,req.headers['x-hub-signature-256']);
      let body;try{body=JSON.parse(raw)}catch{return jsonOut(res,400,{ok:false,error:'Неверный формат уведомления.'})}
      wa.ingest(store,body,saveOpsDb);
      return jsonOut(res,200,{ok:true});
    }
    return jsonOut(res,405,{ok:false});
  }
  if(pathname.startsWith('/api/webhooks/')){
    const ch=pathname.slice('/api/webhooks/'.length);
    if(demo || !store.integrations[ch]?.enabled)return jsonOut(res,404,{ok:false});
  }
  if(pathname==='/api/webhooks/avito' && req.method==='POST'){
    const cfg=store.integrations.avito;
    if(!equalSecret(cfg.webhookSecret,urlObj.searchParams.get('key')))return jsonOut(res,403,{ok:false,error:'Неверный секрет вебхука Авито.'});
    const raw=await readBody(req),body=parseReqBody(raw,req.headers['content-type']||'');
    const event=avitoEvent(cfg,body);
    const chat=ingestMessenger(store,event,saveOpsDb);
    if(chat && chat.clientName==='Клиент Авито'){
      avito.details(cfg,chat.externalChatId).then(c=>{
        if(store.integrations.avito!==cfg)return;
        const current=store.chats.find(x=>x.id===chat.id);if(!current)return;
        const other=(c.users||[]).find(u=>String(u.id)!==String(cfg.userId));
        const name=String(other?.name||'').trim();const title=String(c.context?.value?.title||'').trim();
        if(!name&&!title)return;
        const previous=current.clientName;
        if(name&&previous==='Клиент Авито')current.clientName=name;
        if(title)current.listingTitle=title;
        const order=store.crmState.orders.find(o=>o.id===current.orderId);
        if(order&&name&&order.clientName===previous)order.clientName=name;
        for(const m of current.messages)if(m.dir==='in'&&m.sender===previous)m.sender=current.clientName;
        saveOpsDb();
      }).catch(()=>{});
    }
    return jsonOut(res,200,{ok:true});
  }
  if(pathname==='/api/webhooks/max' && req.method==='POST'){
    const cfg=store.integrations.max;
    if(!equalSecret(cfg.webhookSecret,req.headers['x-max-bot-api-secret']))return jsonOut(res,403,{ok:false,error:'Неверный секрет вебхука MAX.'});
    const body=parseReqBody(await readBody(req),req.headers['content-type']||'');
    if(cfg.botId&&body.message?.recipient?.user_id&&String(body.message.recipient.user_id)!==cfg.botId)return jsonOut(res,200,{ok:true});
    const item=maxEvent(body,cfg);
    ingestMessenger(store,item,saveOpsDb);
    return jsonOut(res,200,{ok:true});
  }

  if(pathname==='/api/webhooks/megafon'&&req.method==='POST'){
    const body=parseReqBody(await readBody(req),req.headers['content-type']||'');
    const cfg=store.integrations.megafon;
    mega.authenticate(cfg,body,req.headers.authorization);
    const cmd=String(body.cmd||'').toLowerCase(),phone=mega.phoneKey(body.phone),ext=String(body.ext||body.user||'');
    const pNorm=phone;
    const orderHit=pNorm&&store.crmState.orders.find(o=>mega.phoneKey(o.clientPhone)===pNorm&&o.stage!=='ready');
    const clientHit=pNorm&&store.crmState.clients.find(c=>mega.phoneKey(c.phone)===pNorm);
    const foundName=orderHit?.clientName||clientHit?.name||'';
    if(cmd==='contact')return jsonOut(res,200,{contact_name:foundName||'Клиент студии',responsible_user:ext});
    if(cmd==='event'){
      const evType=String(body.type||'').toUpperCase();
      if(evType==='INCOMING'&&phone){activeIncomingCall={id:'ring-'+crypto.randomUUID(),phone:'+'+phone,clientName:foundName||'Входящий клиент',carHint:orderHit?.carModel||'',orderId:orderHit?.id||'',ext,at:new Date().toISOString()};dbRev++;}
      else if(['ACCEPTED','COMPLETED','CANCELLED'].includes(evType)&&activeIncomingCall&&mega.phoneKey(activeIncomingCall.phone)===phone){activeIncomingCall=null;dbRev++;}
      return jsonOut(res,200,{ok:true});
    }
    if(cmd==='history'){
      const call=mega.ingestHistory(store,{...body,cmd},saveOpsDb);
      if(!call)return jsonOut(res,422,{ok:false,error:'Нужны callid, phone и направление in/out.'});
      if(activeIncomingCall&&mega.phoneKey(activeIncomingCall.phone)===phone)activeIncomingCall=null;
      return jsonOut(res,200,{ok:true});
    }
    return jsonOut(res,200,{ok:true});
  }

  // ── 3. MEDIA & AUDIO STREAMS (Auth / Signed-URL Protected!) ────────────────
  const mediaMatch = pathname.match(/^\/api\/ops\/media\/([a-zA-Z0-9._-]+)$/);
  if (mediaMatch && (req.method === 'GET' || req.method === 'HEAD')) {
    const file = path.basename(mediaMatch[1]);
    const mActor=resolveActor(req,{});
    if(mActor.blocked)return jsonOut(res,403,{ok:false,blocked:true});
    if(mActor.authRequired || !mActor.user)return jsonOut(res,401,{ok:false,authRequired:true});
    if(mActor.user.role==='master'){
      const permitted=sanitizeCrmStateForRole(store.crmState,mActor.user).orders;
      const url='/api/ops/media/'+file;
      if(!permitted.some(o=>[o.carImage,o.clientSignature,...(o.photos||[]).map(p=>p.src)].some(v=>typeof v==='string'&&v.split('?')[0]===url)))return jsonOut(res,403,{ok:false,error:'Нет доступа к фотографии.'});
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
    if(aActor.user?.role==='master')return jsonOut(res,403,{ok:false});
    const call = store.calls.find((c) => c.id === decodeURIComponent(audioMatch[1]));
    if (!call) return jsonOut(res, 404, { ok: false, error: 'Запись не найдена' });
    if(!demo&&call.recordingUrl){
      const audio=await mega.recording(store.integrations.megafon,call.recordingUrl);
      res.writeHead(200,{'Content-Type':audio.mime,'Content-Length':audio.buffer.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...(urlObj.searchParams.get('download')==='1'?{'Content-Disposition':'attachment; filename="call-'+String(call.id).replace(/[^a-z0-9_-]/gi,'')+'.'+(audio.mime==='audio/wav'?'wav':'mp3')+'"'}:{})});
      return res.end(audio.buffer);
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

  const master=actor.user?.role==='master';
  if(master && !['/api/ops/crm-state','/api/ops/bootstrap'].includes(pathname))
    return jsonOut(res,403,{ok:false,error:'У мастера нет доступа к этому разделу.'});
  const vkChange=pathname==='/api/ops/integrations' && body.channel==='vk' && req.method==='PATCH';
  const vkTest=pathname==='/api/ops/integrations/vk/check' && req.method==='POST';
  if(demo&&pathname.startsWith('/api/ops/integrations')&&!(privateDemo&&(vkChange||vkTest)))return jsonOut(res,409,{ok:false,error:'Внешние подключения отключены.'});

  if (vkChange || vkTest) {
    if(!isOwner || !actor.authenticated) return jsonOut(res,403,{ok:false,error:'Войдите как владелец.'});
    if(vkTest) return jsonOut(res,200,{ok:true,message:await vk.check(store.integrations.vk)});
    const cfg=vk.settings(store.integrations.vk,body.config||{});
    const integrations={...store.integrations,vk:cfg};
    saveOpsDb({...store,integrations});
    store.integrations=integrations;
    configurePoll();
    addAudit(actor.user.name,'owner',cfg.enabled?'Включён ВК, группа '+cfg.groupId:'ВК отключён');
    return jsonOut(res,200,{ok:true,integrations:sanitizeIntegrations(integrations,true)});
  }

  const avVoice=pathname.match(/^\/api\/ops\/avito-voice\/([^/]+)$/);
  if(avVoice&&req.method==='GET'){
    const voiceId=decodeURIComponent(avVoice[1]),cfg=store.integrations.avito;
    if(demo||!cfg.enabled||!store.chats.some(c=>c.avitoAccountId===String(cfg.userId)&&c.messages.some(m=>m.attachments?.some(a=>a.voiceId===voiceId))))return jsonOut(res,404,{ok:false});
    const audio=await avito.voice(cfg,voiceId);
    res.writeHead(200,{'Content-Type':'audio/mp4','Content-Length':audio.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(audio);return true;
  }
  const waMedia=pathname.match(/^\/api\/ops\/wa-media\/(\d{1,32})$/);
  if(waMedia && req.method==='GET'){
    const cfg=store.integrations.whatsapp;
    if(demo||!cfg.enabled||!store.chats.some(c=>c.waPhoneId===cfg.phoneId&&c.messages.some(m=>m.attachments?.some(a=>a.mediaId===waMedia[1]))))return jsonOut(res,404,{ok:false});
    const image=await wa.downloadImage(cfg,waMedia[1]);
    res.writeHead(200,{'Content-Type':image.mime,'Content-Length':image.buffer.length,'Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'});res.end(image.buffer);return true;
  }
  if(pathname==='/api/ops/integrations/megafon/check'&&req.method==='POST'){
    if(!isOwner || !actor.authenticated)return jsonOut(res,403,{ok:false,error:'Войдите как владелец.'});
    const accounts=await mega.call(store.integrations.megafon,'accounts');
    return jsonOut(res,200,{ok:true,accounts:accounts.map(a=>({name:String(a.name||''),ext:String(a.ext||'')})),message:'АТС ответила. Сопоставьте внутренние номера сотрудников.'});
  }
  if(pathname==='/api/ops/integrations/whatsapp/check' && req.method==='POST'){
    if(!isOwner || !actor.authenticated)return jsonOut(res,403,{ok:false,error:'Войдите как владелец.'});
    const old=store.integrations.whatsapp, checked=await wa.check(old);
    if(store.integrations.whatsapp!==old)return jsonOut(res,409,{ok:false,error:'Настройки изменились, повторите проверку.'});
    const integrations={...store.integrations,whatsapp:{...old,...checked}};
    saveOpsDb({...store,integrations});store.integrations=integrations;
    return jsonOut(res,200,{ok:true,integrations:sanitizeIntegrations(integrations,true),message:'Номер и токен проверены. Проверьте подписку Webhook и обмен сообщениями.'});
  }

  // Bootstrap all ops data (supports lightweight ?rev=N polling!)
  if (pathname === '/api/ops/bootstrap' && req.method === 'GET') {
    refreshBalances(store);
    const clientRev = Number(urlObj.searchParams.get('rev') || 0);
    if (clientRev && clientRev === dbRev) {
      return jsonOut(res, 200, { ok: true, unchanged: true, rev: dbRev, dueReminders:master?[]:storage.dueReminders() });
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
      demo,demoPreview:demo&&!privateDemo, instanceId:store.instanceId, timeZone,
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
      loyalty: master?{rules:{},balances:{},ledger:[]}:store.loyalty,
      chats: master?[]:storage.list({scope:'active',limit:100}).chats,
      ...(master?{inboxCount:0,archivedCount:0,activeCount:0,archiveCount:0,unreadCount:0,unreadChatCount:0,waitingCount:0,reminderCount:0,channelCounts:{},dueReminders:[]}:storage.counts()),
      calls: master?[]:store.calls.map(c=>({...c,recordingUrl:!!c.recordingUrl})),
      autoLeads: master?[]:store.autoLeads || [],
      incomingCall: master?null:activeIncomingCall,
      auditLogs: isOwner ? store.auditLogs : [],
    });
  }

  if(pathname==='/api/ops/chats/list'&&req.method==='GET'){
    const scope=urlObj.searchParams.get('scope')||'active',channel=urlObj.searchParams.get('channel')||'all';
    const q=(urlObj.searchParams.get('q')||'').trim().slice(0,200),orderId=(urlObj.searchParams.get('orderId')||'').slice(0,200),phone=(urlObj.searchParams.get('phone')||'').slice(0,40);
    const offset=Number(urlObj.searchParams.get('offset')||0),limit=Number(urlObj.searchParams.get('limit')||50);
    if(!['active','archive','waiting','unread','reminders','all'].includes(scope)||!['all','vk','avito','max','whatsapp'].includes(channel)||
      !Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)return jsonOut(res,422,{ok:false,error:'Проверьте параметры списка диалогов.'});
    return jsonOut(res,200,{ok:true,...storage.list({scope,channel,q,orderId,phone,offset,limit})});
  }
  const threadMatch=pathname.match(/^\/api\/ops\/chats\/([^/]+)\/thread$/);
  if(threadMatch&&req.method==='GET'){
    const offset=Number(urlObj.searchParams.get('offset')||0),limit=Number(urlObj.searchParams.get('limit')||50);
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)return jsonOut(res,422,{ok:false,error:'Проверьте параметры истории диалога.'});
    const result=storage.thread(decodeURIComponent(threadMatch[1]),offset,limit);
    return result?jsonOut(res,200,{ok:true,...result}):jsonOut(res,404,{ok:false,error:'Диалог не найден.'});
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
        return jsonOut(res,200,{ok:true,rev:dbRev,state:view(),loyalty:master?null:store.loyalty});
      }catch(e){
        if(!e.status)throw e;
        return jsonOut(res,e.status,{ok:false,error:e.message,state:view(),rev:dbRev});
      }
    }
    return jsonOut(res,405,{ok:false,error:'Обновите вкладку CRM.'});
  }
  if(pathname==='/api/ops/reset-demo'&&req.method==='POST'&&demo&&!privateDemo&&isOwner){
    const fresh=newStudio();
    fresh.instanceId=crypto.randomUUID();
    fresh.security.mediaSecret=store.security.mediaSecret;
    fresh.crmState.settings=[{id:'studio',brand:'Детейлинг',city:'',planTarget:2500000,taxPct:0}];
    fresh.recentChanges=[];fresh.lastNumber=2424;
    saveOpsDb(fresh);
    Object.assign(store,fresh);
    return jsonOut(res,200,{ok:true});
  }

  if(pathname==='/api/ops/manager-stats'&&req.method==='GET'){
    if(!isOwner)return jsonOut(res,403,{ok:false,error:'Статистика доступна только владельцу.'});
    const from=urlObj.searchParams.get('from')||Studio.day(new Date(),-6),to=urlObj.searchParams.get('to')||Studio.day(),channel=urlObj.searchParams.get('channel')||'all';
    const valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
    if(!valid(from)||!valid(to)||from>to||Date.parse(to)-Date.parse(from)>366*86400000||!['all','vk','avito','max','whatsapp','calls'].includes(channel))return jsonOut(res,422,{ok:false,error:'Проверьте период и канал.'});
    const report=managerReport(store,{from,to,channel,zone:timeZone});storage.releaseReads(store.chats);
    return jsonOut(res,200,{ok:true,...report});
  }

  const workflowMatch=pathname.match(/^\/api\/ops\/chats\/([^/]+)\/workflow$/);
  if(workflowMatch&&req.method==='PATCH'){
    const chat=store.chats.find(c=>c.id===decodeURIComponent(workflowMatch[1]));
    if(!chat)return jsonOut(res,404,{ok:false,error:'Диалог не найден.'});
    const patch={};
    if(Object.hasOwn(body,'internalNote')){
      if(typeof body.internalNote!=='string'||body.internalNote.length>2000)return jsonOut(res,422,{ok:false,error:'Заметка не должна превышать 2000 символов.'});
      patch.internalNote=body.internalNote.trim();
    }
    if(Object.hasOwn(body,'remindAt')){
      if(body.remindAt!==null&&(!Number.isFinite(Date.parse(body.remindAt))||Date.parse(body.remindAt)<Date.now()-60000))return jsonOut(res,422,{ok:false,error:'Укажите будущую дату напоминания.'});
      patch.remindAt=body.remindAt?new Date(body.remindAt).toISOString():null;
    }
    if(!Object.keys(patch).length)return jsonOut(res,422,{ok:false,error:'Нет изменений.'});
    const next={...chat,...patch};const chats=store.chats.map(c=>c===chat?next:c);
    saveOpsDb({...store,chats});store.chats=chats;
    return jsonOut(res,200,{ok:true,chat:storage.oneSummary(next.id)});
  }

  // Search results are safe client cards. The exact phone lookup/link route below
  // remains the only way to attach a client to a conversation.
  if(pathname==='/api/ops/clients/search'&&req.method==='POST'){
    try{
      refreshBalances(store);
      const result=searchClients(store,body.query,{offset:body.offset??0,limit:body.limit??20,day:d=>Studio.day(d)});
      return jsonOut(res,200,{ok:true,...result});
    }catch(error){
      if(!(error instanceof TypeError))throw error;
      return jsonOut(res,422,{ok:false,error:error.message});
    }
  }

  // Exact phone lookup avoids exposing unrelated financial or personal details in the result.
  const lookupPhone=value=>{let key=normPhone(value);if(/^9\d{9}$/.test(key))key='7'+key;return /^\d{10,15}$/.test(key)?key:'';};
  const lookupClient=phone=>{
    const key=lookupPhone(phone);if(!key)return null;
    refreshBalances(store);
    const client=Studio.customers(store.crmState).find(c=>lookupPhone(c.phone)===key);
    const acct=store.loyalty.balances[key]||Object.values(store.loyalty.balances).find(a=>lookupPhone(a.phone)===key);
    if(!client&&!acct)return undefined;
    return {name:client?.name||acct?.name||'Клиент',phone:client?.phone||acct?.phone||'+'+key,
      balance:Math.max(0,Number(acct?.balance)||0),cars:(client?.cars||[]).filter(Boolean).slice(0,10),lastVisit:client?.lastVisitDate||'',lastService:client?.lastService||'',history:store.crmState.orders.filter(o=>lookupPhone(o.clientPhone)===key&&o.stage==='ready'&&o.completedAt).sort((a,b)=>String(b.completedAt).localeCompare(String(a.completedAt))).slice(0,10).map(o=>({date:Studio.day(new Date(o.completedAt)),car:o.carModel,services:o.services||[]}))};
  };
  if(pathname==='/api/ops/clients/lookup'&&req.method==='POST'){
    const client=lookupClient(body.phone);
    if(client===null)return jsonOut(res,422,{ok:false,error:'Укажите полный номер телефона с кодом страны.'});
    return jsonOut(res,200,{ok:true,found:!!client,client:client||null});
  }
  const linkClient=pathname.match(/^\/api\/ops\/chats\/([^/]+)\/link-client$/);
  if(linkClient&&req.method==='POST'){
    const chat=store.chats.find(c=>c.id===decodeURIComponent(linkClient[1]));
    if(!chat)return jsonOut(res,404,{ok:false,error:'Диалог не найден.'});
    const client=lookupClient(body.phone);
    if(!client)return jsonOut(res,404,{ok:false,error:'Клиент не найден.'});
    const key=lookupPhone(client.phone),order=store.crmState.orders.find(o=>o.id===chat.orderId);
    if((chat.clientPhone&&lookupPhone(chat.clientPhone)!==key)||(order?.clientPhone&&lookupPhone(order.clientPhone)!==key))return jsonOut(res,409,{ok:false,error:'В диалоге или заявке уже указан другой номер. Проверьте клиента.'});
    const chats=store.chats.map(c=>c===chat?{...c,clientPhone:client.phone,crmClientName:client.name}:c);
    if(order?.stage==='new'&&!order.clientPhone){
      changeStore(store,{requestId:crypto.randomUUID(),changes:[{kind:'orders',op:'patch',id:order.id,values:{clientPhone:client.phone,clientName:client.name},was:{clientPhone:order.clientPhone,clientName:order.clientName}}]},actor.user,next=>{next.chats=chats;commitChanges(store,next);});
    }else{saveOpsDb({...store,chats});store.chats=chats;}
    addAudit(actor.user?.name,actor.user?.role,'Связал диалог с карточкой клиента');
    return jsonOut(res,200,{ok:true,client});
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
    return jsonOut(res, 200, { ok: true, chat:storage.oneSummary(chat.id) });
  }

  // Chats: send reply (text and/or photos: NEVER allows deleting messages!)
  const replyMatch = pathname.match(/^\/api\/ops\/chats\/([^/]+)\/reply$/);
  if (replyMatch && req.method === 'POST') {
    const chatId = decodeURIComponent(replyMatch[1]);
    let chat = store.chats.find((c) => c.id === chatId);
    if (!chat) return jsonOut(res, 404, { ok: false, error: 'Диалог не найден' });
    const requestId=String(body.requestId||'').slice(0,100);
    const old=requestId && chat.messages.find(m=>m.dir==='out'&&m.requestId===requestId);
    if(old)return jsonOut(res,200,{ok:true,message:old,delivery:{live:old.status!=='saved',mode:old.delivery}});
    if(sending.has(chatId))return jsonOut(res,409,{ok:false,error:'В этом чате уже отправляется ответ.'});
    const text = String(body.text || '').trim();
    const rawImages = Array.isArray(body.images)
      ? body.images.slice(0, 4)
      : (body.imageDataUrl ? [{ dataUrl: body.imageDataUrl, name: body.imageName || 'Фото' }] : []);

    if ((body.images?.length||0)>4)return jsonOut(res,422,{ok:false,error:'Выберите до четырёх фотографий.'});
    const savedImages = [];
    for (const item of rawImages) {
      if (item?.dataUrl) {
        const saved = saveChatImageDataUrl(item.dataUrl, item.name);
        if (saved) savedImages.push(saved);
      } else if (item?.url && /^(assets\/|\/api\/ops\/media\/|https?:\/\/)/i.test(String(item.url))) {
        const img=['vk','whatsapp','avito','max'].includes(chat.channel)?orderPhoto(chat,item.url):{url:String(item.url)};
        if(img)savedImages.push({...img,type:'image',name:String(item.name||'Фото').slice(0,80)});
      }
    }

    if (rawImages.length!==savedImages.length)return jsonOut(res,422,{ok:false,error:'Проверьте фото. Поддерживаются файлы до 3,5 МБ.'});
    if (!text && !savedImages.length && !(chat.channel==='whatsapp'&&body.asTemplate)) {
      return jsonOut(res, 400, { ok: false, error: 'Введите текст или прикрепите фото' });
    }

    if (chat.channel === 'whatsapp' && !(demo&&!privateDemo&&chat.demoSample) && !(Date.parse(chat.wabaWindowUntil)>Date.now()) && !body.asTemplate) {
      return jsonOut(res, 409, { ok: false, wabaExpired: true, error: '24-часовое окно WhatsApp закрыто: отправьте одобренный шаблон WABA' });
    }

    const proto = req.headers['x-forwarded-proto'] || 'http';
    const host = req.headers.host || '';
    const publicOrigin = (process.env.RENDER_EXTERNAL_URL || (host ? `${proto}://${host}` : '')).replace(/\/$/, '');

    let delivery = { live: false, mode: 'demo' };
    sending.add(chatId);
    try {
    if(chat.channel==='vk'&&(!demo||privateDemo)){
      const randomId=requestId ? (crypto.createHash('sha256').update(chatId+'|'+requestId).digest().readUInt32BE(0) % 2147483646)+1 : undefined;
      delivery=await vk.reply(store.integrations.vk,chat,text,savedImages,randomId);
    }else if(!demo){
    if (chat.channel === 'avito') delivery = await avito.send(store.integrations.avito,chat,text,savedImages);
    else if (chat.channel === 'max') delivery = await max.send(store.integrations.max,chat,text,savedImages);
    else if (chat.channel === 'whatsapp') {
      if(body.asTemplate&&!body.templateId)return jsonOut(res,422,{ok:false,error:'Выберите одобренный шаблон в чате.'});
      delivery=await wa.send(store.integrations.whatsapp,chat,text,savedImages,body.asTemplate?String(body.templateId):'');
    }

    }
    if(!demo && !delivery.live)
      return jsonOut(res,502,{ok:false,error:'Нет подтверждения отправки. Проверьте подключение канала и диалог у провайдера.'});
    chat=store.chats.find(c=>c.id===chatId);
    const senderName = actor.user.name;
    const senderRole = actor.user.role;
    if (!chat.assignedTo) {
      chat.assignedTo = senderName;
      chat.assignedId = actor.user?.id || '';
    }
    const publicAttachments = savedImages.map((im) => ({ type: 'image', url: im.url, name: im.name }));
    const msg = {
      id: 'm-' + Date.now(),
      dir: 'out',
      text:delivery.text || text,
      at: new Date().toISOString(),
      sender: senderName,
      senderId: actor.user.id,
      senderRole,
      requestId, externalId:delivery.externalId || '',
      status: delivery.live ? 'sent' : 'saved',
      template: Boolean(body.asTemplate),
      delivery: delivery.live ? delivery.mode : 'saved',
      ...(publicAttachments.length ? { attachments: publicAttachments } : {}),
    };
    const echo=chat.channel==='avito'&&msg.externalId&&chat.messages.find(m=>m.dir==='out'&&m.externalId===msg.externalId);
    if(echo) Object.assign(echo,msg);else chat.messages.push(msg);
    chat.unread = 0;
    chat.updatedAt = msg.at;
    saveOpsDb();
    const photoNote = publicAttachments.length ? ` (+${publicAttachments.length} фото)` : '';
    addAudit(senderName, senderRole, `Ответил в ${chat.channel.toUpperCase()} (${chat.clientName})${photoNote}`);
    return jsonOut(res, 200, { ok: true, message: msg, delivery });
    } finally {sending.delete(chatId)}
  }

  const historyMatch=pathname.match(/^\/api\/ops\/chats\/([^/]+)\/history$/);
  if(historyMatch&&req.method==='GET'){
    const id=decodeURIComponent(historyMatch[1]),cfg=store.integrations.avito;
    const chat=store.chats.find(c=>c.id===id);
    if(demo||!cfg.enabled||!chat||chat.channel!=='avito'||chat.avitoAccountId!==String(cfg.userId))return jsonOut(res,404,{ok:false,error:'Диалог не относится к подключённому Авито.'});
    const offset=Number(urlObj.searchParams.get('offset')||0),result=await avito.history(cfg,chat.externalChatId,offset);
    const current=store.chats.find(c=>c.id===id);if(!current||store.integrations.avito!==cfg)return jsonOut(res,409,{ok:false,error:'Подключение изменилось.'});
    const ids=new Set(current.messages.map(m=>m.externalId).filter(Boolean));
    for(const m of result.messages)if(!ids.has(m.externalId)){current.messages.push({id:'m-av-'+crypto.randomUUID(),sender:m.dir==='in'?current.clientName:'Студия',...m});ids.add(m.externalId)}
    current.messages.sort((a,b)=>(a.at||'').localeCompare(b.at||''));
    if(offset===0)current.historyNext=result.nextOffset;else if(current.historyNext===offset)current.historyNext=result.nextOffset;
    current.historyLimited=result.limited;saveOpsDb();
    return jsonOut(res,200,{ok:true,chat:storage.thread(current.id,0,50).chat,nextOffset:result.nextOffset,limited:result.limited});
  }
  const readMatch = pathname.match(/^\/api\/ops\/chats\/([^/]+)\/read$/);
  if (readMatch && req.method === 'POST') {
    const chat = store.chats.find((c) => c.id === decodeURIComponent(readMatch[1]));
    if (chat) {
      const cfg=store.integrations.avito;
      if(!demo&&chat.channel==='avito'&&cfg.enabled&&chat.avitoAccountId===String(cfg.userId))await avito.markRead(cfg,chat.externalChatId);
      const current=store.chats.find(c=>c.id===chat.id);if(current){current.unread=0;saveOpsDb();}
    }
    return jsonOut(res, 200, { ok: true });
  }

  // Check for an existing order and link the new one in the same commit.
  const dealMatch = pathname.match(/^\/api\/ops\/chats\/([^/]+)\/deal$/);
  if(dealMatch && req.method==='POST') {
    const chat=store.chats.find(c=>c.id===dealMatch[1]);
    if(!chat)return jsonOut(res,404,{ok:false,error:'Диалог не найден'});
    let order=store.crmState.orders.find(o=>o.id===chat.orderId);
    const created=!order;
    if(!order){
      const id='RD-'+crypto.randomUUID();
      const source=({vk:'ВКонтакте',avito:'Авито',max:'MAX',whatsapp:'WhatsApp'})[chat.channel]||'Чат';
      const first=chat.messages.find(m=>m.dir==='in');
      const values={
        stage:'new',source,clientName:chat.clientName||'Новый клиент',clientPhone:chat.clientPhone||'',
        carModel:String(body.carModel||chat.carHint||'Запрос из '+source).trim(),
        services:Array.isArray(body.services)&&body.services.length?body.services.map(String):['Уточнить услуги'],
        price:body.price??0,masterName:'Не назначен',masterPct:30,defects:{},
        filmMeters:body.filmMeters??0,rollId:String(body.rollId||''),
        notes:source+' · '+(first?.text||'См. переписку')
      };
      changeStore(store,{requestId:crypto.randomUUID(),changes:[{kind:'orders',op:'add',id,values}]},actor.user,next=>{
        next.chats=store.chats.map(c=>c===chat?{...c,orderId:id,carHint:values.carModel}:c);
        commitChanges(store,next);
      });
      order=store.crmState.orders.find(o=>o.id===id);
    }
    return jsonOut(res,200,{ok:true,created,orderId:order.id,number:order.number});
  }

  const callDeal=pathname.match(/^\/api\/ops\/calls\/([^/]+)\/deal$/);
  if(callDeal&&req.method==='POST'){
    const c=store.calls.find(x=>x.id===decodeURIComponent(callDeal[1]));if(!c)return jsonOut(res,404,{ok:false,error:'Звонок не найден.'});
    let order=store.crmState.orders.find(o=>o.id===c.orderId)||store.crmState.orders.find(o=>!Studio.finished(o)&&normPhone(c.phone)&&normPhone(o.clientPhone)===normPhone(c.phone));
    if(order){const calls=store.calls.map(x=>x===c?{...c,orderId:order.id}:x);saveOpsDb({...store,calls});store.calls=calls;return jsonOut(res,200,{ok:true,orderId:order.id});}
    const id='RD-'+crypto.randomUUID();const values={stage:'new',source:'Звонок МегаФон',clientName:c.clientName||'Клиент',clientPhone:c.phone,carModel:c.carHint||'Заявка по звонку',services:['Уточнить услуги'],price:0,masterName:'Не назначен',masterPct:30,rollId:'',notes:c.note||'Обращение по звонку'};
    changeStore(store,{requestId:crypto.randomUUID(),changes:[{kind:'orders',op:'add',id,values}]},actor.user,next=>{next.calls=store.calls.map(x=>x===c?{...c,orderId:id}:x);commitChanges(store,next);store.calls=next.calls});
    return jsonOut(res,200,{ok:true,orderId:id});
  }

  // Calls: outbound Click-to-Call via Megafon VATS API
  if (pathname === '/api/ops/calls/make' && req.method === 'POST') {
    const digits=mega.phoneKey(body.phone),phone=digits?'+'+digits:'';
    if(!phone)return jsonOut(res,400,{ok:false,error:'Проверьте номер телефона.'});
    const ext=String(actor.user?.ext||'');
    if(!demo){
      if(!ext)return jsonOut(res,422,{ok:false,error:'В профиле сотрудника не задан внутренний номер ВАТС.'});
      await mega.call(store.integrations.megafon,'makeCall',{phone,user:ext});
      addAudit(actor.user?.name,actor.user?.role,'Запросил исходящий звонок ВАТС');
      return jsonOut(res,200,{ok:true,call:null,dispatch:{live:true,mode:'live_megafon'}});
    }
    const dispatch={live:false,mode:'demo'};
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
      note: dispatch.live ? 'Исходящий вызов через МегаФон ВАТС API' : 'Вызов записан в журнал без звонка клиенту.',
    };
    store.calls.unshift(callRec);
    saveOpsDb();
    addAudit(callRec.managerName, actor.user?.role || 'manager', `Позвонил клиенту ${phone} (МегаФон ВАТС доб. ${ext})`);
    return jsonOut(res, 200, { ok: true, call: callRec, dispatch });
  }

  // Loyalty: update rules (Owner only)
  if (pathname === '/api/ops/loyalty/rules' && req.method === 'PATCH') {
    if (!isOwner) return jsonOut(res, 403, { ok: false, error: 'Правила лояльности редактирует только владелец' });
    const r = store.loyalty.rules;
    if(['cashbackPct','maxRedeemPct','welcomeBonus','expireDays','minOrderSum'].some(key=>
        key in body && (!Number.isFinite(Number(body[key])) || Number(body[key])<0 || Number(body[key])>1e9)))
      return jsonOut(res,422,{ok:false,error:'Проверьте правила программы.'});
    expiryCheck=0;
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

  if (pathname === '/api/ops/loyalty/tx' && req.method === 'POST') {
    if(body.type!=='redeem'&&!isOwner)return jsonOut(res,403,{ok:false,error:'Только владелец может корректировать бонусы.'});
    const next={...store,crmState:{...store.crmState,orders:store.crmState.orders.map(o=>({...o}))},
      loyalty:structuredClone(store.loyalty)};
    expire(next.loyalty);
    const tx=transact(next,body,actor.user);
    saveOpsDb(next);
    Object.assign(store,next);
    return jsonOut(res,200,{ok:true,tx,balance:store.loyalty.balances[normPhone(tx.phone)]?.balance,loyalty:store.loyalty});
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
    if((!demo||privateDemo)&&body.requireLogin===false)return jsonOut(res,409,{ok:false,error:'Вход обязателен.'});
    if (body.requireLogin !== undefined) store.security.requireLogin = Boolean(body.requireLogin);
    saveOpsDb();
    addAudit(actor.user?.name, 'owner', store.security.requireLogin ? 'Включил обязательный вход по логину/паролю' : 'Отключил обязательный вход');
    return jsonOut(res, 200, { ok: true, security: {requireLogin:isRequireLoginActive(store)} });
  }

  // Integrations config save (Owner only: secrets stay strictly server-side!)
  if (pathname === '/api/ops/integrations' && req.method === 'PATCH') {
    if (!isOwner) return jsonOut(res, 403, { ok: false, error: 'Ключи API доступны только владельцу' });
    const ch = String(body.channel || '');
    const d = body.config || {};
    if(ch==='avito'){
      const old=store.integrations.avito,cfg={...old};
      if(d.clientId!==undefined&&String(d.clientId).trim()!==cfg.clientId || d.userId!==undefined&&String(d.userId).trim()!==cfg.userId || d.clientSecret){cfg.oauthToken='';cfg.oauthExpiresAt=0;}
      if(d.clientId!==undefined)cfg.clientId=String(d.clientId).trim();
      if(d.clientSecret)cfg.clientSecret=String(d.clientSecret).trim();
      if(d.userId!==undefined)cfg.userId=String(d.userId).trim();
      cfg.enabled=Boolean(d.enabled);
      if(cfg.enabled&&(!cfg.clientId||!cfg.clientSecret||!/^\d+$/.test(cfg.userId)))return jsonOut(res,422,{ok:false,error:'Проверьте Client ID, Client Secret и числовой ID аккаунта Авито.'});
      const integrations={...store.integrations,avito:cfg};saveOpsDb({...store,integrations});store.integrations=integrations;
      addAudit(actor.user?.name,'owner','Обновил настройки Авито API');
    } else if (ch === 'max') {
      store.integrations.max.enabled = Boolean(d.enabled);
      if(d.botToken){store.integrations.max.botToken=String(d.botToken).trim();store.integrations.max.botId='';}
      store.integrations.max.apiBase = 'https://platform-api2.max.ru';
      addAudit(actor.user?.name, 'owner', `Обновил настройки MAX Bot API (${store.integrations.max.enabled ? 'вкл' : 'выкл'})`);
    } else if(ch==='megafon'){
      const cfg=mega.settings(store.integrations.megafon,d),integrations={...store.integrations,megafon:cfg};
      saveOpsDb({...store,integrations});store.integrations=integrations;
      addAudit(actor.user?.name,'owner','Обновил настройки ВАТС МегаФон');
    } else if (ch === 'whatsapp') {
      const cfg=wa.settings(store.integrations.whatsapp,d);
      const integrations={...store.integrations,whatsapp:cfg};
      saveOpsDb({...store,integrations});store.integrations=integrations;
      addAudit(actor.user?.name,'owner',cfg.enabled?'Включён WhatsApp Cloud API':'WhatsApp отключён');
      return jsonOut(res,200,{ok:true,integrations:sanitizeIntegrations(integrations,true)});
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
      await avito.oauth(cfg);
      cfg.enabled=true;saveOpsDb();
      const origin=process.env.CRM_PUBLIC_URL||process.env.RENDER_EXTERNAL_URL||`${req.headers['x-forwarded-proto']||'https'}://${req.headers.host||''}`;
      const callback=new URL('/api/webhooks/avito',origin);callback.searchParams.set('key',cfg.webhookSecret);
      let webhookSubscribed=false,subscribeWarning='';
      if(callback.protocol==='https:'){
        try{await avito.request(cfg,'/messenger/v3/webhook',{method:'POST',body:{url:callback.href}});const subscriptions=await avito.request(cfg,'/messenger/v1/subscriptions',{method:'POST'});webhookSubscribed=(subscriptions.subscriptions||[]).some(x=>x.url===callback.href);}catch{subscribeWarning='Подписку Авито подтвердить не удалось.';}
      }else subscribeWarning='Для уведомлений Авито нужен HTTPS.';
      // Import every page available from the API; never delete existing conversations.
      let imported=0;
      const listing=await avito.listChats(cfg);
      for(const c of listing.chats){
        const existing=store.chats.find(x=>x.channel==='avito'&&String(x.externalChatId)===String(c.id)&&(!x.avitoAccountId||x.avitoAccountId===String(cfg.userId)));
        if(existing){existing.avitoAccountId=String(cfg.userId);continue;}
        const other=(c.users||[]).find(u=>String(u.id)!==String(cfg.userId));
        const last=c.last_message;
        const lastText=String(last?.content?.text||'').trim();
        const time=Number(c.updated)*1000;
        const updatedAt=new Date(Number.isFinite(time)&&time>0?time:Date.now()).toISOString();
        const messages=last?[{id:'m-av-'+crypto.randomUUID(),externalId:String(last.id||''),dir:last.direction==='out'?'out':'in',text:lastText||'[Сообщение Авито]',at:updatedAt,sender:last.direction==='out'?'Студия':other?.name||'Клиент Авито'}]:[];
        store.chats.push({id:'ch-avito-'+crypto.randomUUID(),channel:'avito',externalChatId:String(c.id),avitoAccountId:String(cfg.userId),listingTitle:c.context?.value?.title||'Объявление Авито',clientName:other?.name||'Клиент Авито',clientPhone:'',carHint:c.context?.value?.title||'Запрос с Авито',orderId:'',unread:last?.direction==='in'?1:0,wabaWindowUntil:null,updatedAt,messages});
        imported++;
      }
      store.chats.sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''));
      const warning=[subscribeWarning,listing.error||(listing.limited?'Достигнут предел пагинации Авито; ранее сохранённые диалоги не удалены.':'')].filter(Boolean).join(' ');
      cfg.enabled = true;
      saveOpsDb();
      addAudit(actor.user?.name, 'owner', `Синхронизировал Авито API (вебхук: ${webhookSubscribed ? 'да' : 'нужен HTTPS'}, импорт чатов: ${imported})`);
      return jsonOut(res, 200, { ok: true, webhookSubscribed, imported, total:store.chats.filter(c=>c.channel==='avito').length, complete:listing.complete, warning });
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
      const origin=process.env.CRM_PUBLIC_URL||process.env.RENDER_EXTERNAL_URL||`${req.headers['x-forwarded-proto']||'https'}://${req.headers.host||''}`;
      const webhookUrl=new URL('/api/webhooks/max',origin).href;
      if(!webhookUrl.startsWith('https://'))return jsonOut(res,422,{ok:false,error:'Для MAX нужен HTTPS.'});
      cfg.enabled=true;saveOpsDb();
      cfg.botId=await max.subscribe(cfg,webhookUrl);saveOpsDb();
      addAudit(actor.user?.name, 'owner', 'Зарегистрировал боевой вебхук бизнес-бота MAX');
      return jsonOut(res, 200, { ok: true, webhookUrl });
    } catch (e) {
      return jsonOut(res, 502, { ok: false, error: 'Ошибка сети MAX: ' + e.message });
    }
  }

  return jsonOut(res, 404, { ok: false, error: 'Unknown ops endpoint' });
}
