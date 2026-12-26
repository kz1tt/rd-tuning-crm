import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleOpsRoutes, checkOpsAccess } from './ops-store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 10000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.sql': 'text/plain; charset=utf-8',
};

const PROTECTED_DEMO_IDS = new Set(['RD-2418', 'RD-2419', 'RD-2420', 'RD-2421', 'RD-2422', 'RD-2423']);

const BAYS = [
  { id: 1, name: 'Бокс 1', spec: 'Полиуретан PPF' },
  { id: 2, name: 'Бокс 2', spec: 'Полировка / Керамика' },
  { id: 3, name: 'Бокс 3', spec: 'Шумоизоляция / Тонировка' },
  { id: 4, name: 'Бокс 4', spec: 'Контроль / Выдача' },
];

const MASTERS_LIST = ['Денис Кравцов', 'Артём Громов', 'Максим Лебедев'];
const MASTER_SLUGS = {
  denis: 'Денис Кравцов',
  artem: 'Артём Громов',
  maksim: 'Максим Лебедев',
  maxim: 'Максим Лебедев',
};

const STAGE_LABELS = {
  new: 'Новые заявки',
  inspect: 'Приёмка и осмотр',
  work: 'В боксе (работа)',
  qc: 'Контроль качества',
  ready: 'Готово к выдаче',
};

const DEFAULT_ROLLS = [
  { id: 'roll-suntek', name: 'SunTek PPF Gloss', costPerM: 4800, totalM: 45, baseUsedM: 4.5 },
  { id: 'roll-llumar', name: 'LLumar Valor Matte', costPerM: 5400, totalM: 35, baseUsedM: 2.0 },
  { id: 'roll-quantum', name: 'Quantum Pro Gloss', costPerM: 3900, totalM: 30, baseUsedM: 5.0 },
  { id: 'roll-clearplex', name: 'ClearPlex Лобовое', costPerM: 3200, totalM: 15, baseUsedM: 1.5 },
];

const DEFAULT_CHECKLIST = [
  { text: 'Двухфазная мойка и очистка от битума/металлических вкраплений', done: false },
  { text: 'Осмотр ЛКП под толщиномером и заполнение карты кузова', done: false },
  { text: 'Внести фактический расход плёнки и обрезков по рулону', done: false },
  { text: 'Контроль кромок, подворотов и глянца под лампой Scangrip', done: false },
  { text: 'Фото «после» и отправка отчёта клиенту', done: false },
];

const OWNER_MENU_KB = {
  keyboard: [
    [{ text: '➕ Новая заявка' }, { text: '🛠 Принять (мастер)' }],
    [{ text: '🚗 Машины в работе' }, { text: '📊 Касса и маржа' }],
    [{ text: '📦 Боксы сейчас' }, { text: '🎞 Остатки плёнки' }],
    [{ text: '🔗 Ссылки: CRM и Мастера' }],
  ],
  resize_keyboard: true,
};

const MASTER_MENU_KB = {
  keyboard: [
    [{ text: '🛠 Принять авто в бокс' }, { text: '🚗 Мои машины' }],
    [{ text: '📦 Свободные боксы' }, { text: '🌐 Панель мастера (сайт)' }],
  ],
  resize_keyboard: true,
};

// In-memory sessions per chat_id
const drafts = new Map();
const chatProfiles = new Map(); // chatId -> { mode: 'owner' | 'master', masterName: '' }

function getEnv() {
  return {
    sbUrl: (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, ''),
    sbKey: (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim(),
    tgToken: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    tgChat: (process.env.TELEGRAM_CHAT_ID || '').trim(),
    publicUrl: (process.env.RENDER_EXTERNAL_URL || 'https://rd-tuning-crm.onrender.com').replace(/\/$/, ''),
  };
}

function getProfile(chatId) {
  return chatProfiles.get(chatId) || { mode: 'owner', masterName: '' };
}

function getMenuForChat(chatId) {
  return getProfile(chatId).mode === 'master' ? MASTER_MENU_KB : OWNER_MENU_KB;
}

function getMasterWebUrl(publicUrl, masterName) {
  const base = `${publicUrl}/?role=master`;
  return masterName ? `${base}&master=${encodeURIComponent(masterName)}` : base;
}

function getMasterTgUrl(masterName) {
  const entry = Object.entries(MASTER_SLUGS).find(([, n]) => n === masterName);
  return entry ? `https://t.me/rd_tuningbot?start=master_${entry[0]}` : 'https://t.me/rd_tuningbot?start=master';
}

function pickCarImage(carModel) {
  const m = String(carModel || '').toLowerCase();
  if (/bmw|бмв|m3|m4|m5|x5|x6|x7/.test(m)) return 'assets/bmw-m4.jpg';
  if (/merc|мерс|g63|гелик|gle|gls|li\s*auto|lixiang|l9|l7|range|land|tank/.test(m)) return 'assets/merc-g63.jpg';
  if (/audi|ауди|rs6|rs7|q8|zeekr|taycan|911|panamera/.test(m)) return 'assets/audi-rs6.jpg';
  if (/cayenne|macan|porsche|порш/.test(m)) return 'assets/porsche-cayenne.jpg';
  const list = ['assets/bmw-m4.jpg', 'assets/merc-g63.jpg', 'assets/audi-rs6.jpg', 'assets/porsche-cayenne.jpg'];
  let h = 0;
  for (let i = 0; i < m.length; i++) h = (h * 31 + m.charCodeAt(i)) >>> 0;
  return list[h % list.length];
}

function rub(n) {
  return Math.round(Number(n) || 0).toLocaleString('ru-RU') + ' ₽';
}

function escHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function parsePriceSafe(text) {
  const phoneRegex = /(\+?\d[\d\s\-()]{9,17}\d)/;
  const phoneMatch = text.match(phoneRegex);
  const clientPhone = phoneMatch ? phoneMatch[1].trim() : '';
  const textNoPhone = phoneMatch ? text.replace(phoneMatch[0], ' ') : text;

  let price = 0;
  // Support Cyrillic "240к" or Latin "240k" without broken ASCII \b word boundary
  const kMatch = textNoPhone.match(/(?:^|[\s,])(\d{2,4})\s*[кk](?=$|[\s,.;:!?₽])/i);
  const rubMatch = textNoPhone.match(/(?:^|[\s,])(\d{1,3}(?:[\s\u00a0]\d{3})+|\d{4,7})\s*(?:₽|р\.?|руб\.?)?(?=$|[\s,.;:!?])/i);
  if (kMatch) {
    price = Number(kMatch[1]) * 1000;
  } else if (rubMatch) {
    const candidate = Number(rubMatch[1].replace(/[\s\u00a0]+/g, ''));
    if (candidate >= 3000 && candidate <= 5000000) price = candidate;
  }
  return { clientPhone, price, textNoPhone };
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size < 6_000_000) chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', () => resolve(''));
  });
}

function jsonRes(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS, HEAD',
  });
  res.end(JSON.stringify(obj));
}

async function tgApi(token, method, payload) {
  if (!token) return { ok: false, description: 'missing token' };
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await resp.json();
  } catch (e) {
    return { ok: false, description: e.message };
  }
}

async function sendTg(token, chatId, text, extra = {}) {
  return tgApi(token, 'sendMessage', { chat_id: chatId, text, ...extra });
}

async function fetchTgPhotoAsDataUri(token, photosArr) {
  if (!token || !Array.isArray(photosArr) || !photosArr.length) return '';
  try {
    // Pick medium size (~320px) so DB stays light & loads instantly
    const pick = photosArr[Math.min(1, photosArr.length - 1)];
    if (!pick?.file_id) return '';
    const info = await tgApi(token, 'getFile', { file_id: pick.file_id });
    if (!info?.ok || !info?.result?.file_path) return '';
    const fResp = await fetch(`https://api.telegram.org/file/bot${token}/${info.result.file_path}`);
    if (!fResp.ok) return '';
    const buf = Buffer.from(await fResp.arrayBuffer());
    if (buf.length > 180_000) return '';
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}

async function sbGetOrders() {
  const { sbUrl, sbKey } = getEnv();
  if (!sbUrl || !sbKey) return [];
  try {
    const r = await fetch(`${sbUrl}/rest/v1/detailing_orders?select=*&order=updated_at.desc`, {
      headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` },
    });
    if (!r.ok) return [];
    const rows = await r.json();
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

async function sbUpsertOrderRow(row) {
  const { sbUrl, sbKey } = getEnv();
  if (!sbUrl || !sbKey) return false;
  try {
    const r = await fetch(`${sbUrl}/rest/v1/detailing_orders`, {
      method: 'POST',
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify(row),
    });
    return r.ok;
  } catch {
    return false;
  }
}

async function sbPatchOrder(orderId, fields) {
  const { sbUrl, sbKey } = getEnv();
  if (!sbUrl || !sbKey) return false;
  try {
    const r = await fetch(`${sbUrl}/rest/v1/detailing_orders?id=eq.${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...fields, updated_at: new Date().toISOString() }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

function calcRowEcon(r) {
  const price = Number(r.price) || 0;
  const meters = (Number(r.film_meters) || 0) + (Number(r.film_waste_meters) || 0);
  const costPerM = Number(r.film_cost_per_m) || 4800;
  const filmCost = Math.round(meters * costPerM);
  const cons = Number(r.consumables_cost) || 0;
  const masterPay = Math.round(price * ((Number(r.master_pct) || 30) / 100));
  const profit = price - filmCost - cons - masterPay;
  return { price, meters, filmCost, cons, masterPay, profit };
}

function getRollById(id) {
  return DEFAULT_ROLLS.find((r) => r.id === id) || null;
}

async function createOrderFromDraft(chatId, fromUser, d) {
  const { tgToken, tgChat, publicUrl } = getEnv();
  const isMaster = d.flow === 'master';
  const orderId = 'RD-' + String(Math.floor(3000 + Math.random() * 6500));
  const svc = d.service || (isMaster ? 'Приёмка / уточнить' : 'Полиуретан PPF / уточнить');
  const isFilm = /ppf|пл[её]нк|оклейк|полиурет|брон/i.test(svc);

  const rollObj = getRollById(d.rollId) || (isFilm && !isMaster ? DEFAULT_ROLLS[0] : null);
  const meters = d.meters !== undefined
    ? Number(d.meters) || 0
    : (!isMaster ? (/полн/i.test(svc) ? 17 : /зон|риск/i.test(svc) ? 6.5 : isFilm ? 10 : 0) : 0);

  const bayId = d.bayId ? Number(d.bayId) : null;
  const bayObj = BAYS.find((b) => b.id === bayId);
  const masterName = d.masterName || (isMaster ? getProfile(chatId).masterName : '') || 'Не назначен';
  const photos = d.photoUri ? [{ tag: 'До', src: d.photoUri }] : [];
  const checklist = DEFAULT_CHECKLIST.map((item, idx) => ({ ...item, done: idx === 0 && Boolean(bayId) }));

  const row = {
    id: orderId,
    studio_brand: 'RD Tuning',
    car_model: d.car || 'Новая заявка',
    car_plate: d.plate || (isMaster ? 'Приёмка ТГ' : 'Из Telegram'),
    car_color: 'Уточнить',
    car_image: d.photoUri || pickCarImage(d.car),
    client_name: d.client || (isMaster ? 'Клиент (приёмка мастера)' : (fromUser?.first_name ? `Заявка (${fromUser.first_name})` : 'Заявка из Telegram')),
    client_phone: isMaster ? '' : (d.phone || ''),
    services: [svc],
    stage: bayId ? 'work' : (isMaster ? 'inspect' : 'new'),
    bay_id: bayId,
    master_name: masterName,
    price: isMaster ? 0 : (Number(d.price) || 0),
    roll_id: rollObj ? rollObj.id : '',
    film_meters: meters,
    film_waste_meters: 0,
    film_cost_per_m: rollObj ? rollObj.costPerM : 4800,
    consumables_cost: isMaster ? 0 : 4000,
    master_pct: 30,
    due_date: bayId ? 'В работе' : 'Согласовать бокс',
    source: isMaster ? 'Мастер (TG)' : 'Telegram Bot',
    bitrix_id: '',
    notes: d.notes || (isMaster ? `Принял мастер ${masterName} через @rd_tuningbot` : 'Создано в конструкторе @rd_tuningbot'),
    defects: {},
    checklist,
    photos,
    updated_at: new Date().toISOString(),
  };

  const saved = await sbUpsertOrderRow(row);
  drafts.delete(chatId);

  const openUrl = isMaster ? getMasterWebUrl(publicUrl, masterName) : publicUrl;
  const summary = isMaster
    ? [
        `✅ <b>Машина #${escHtml(orderId)} принята в работу!</b>`,
        `🚗 Авто: ${escHtml(row.car_model)}`,
        `👷 Мастер: ${escHtml(masterName)}`,
        `📦 Бокс: ${escHtml(bayObj ? `${bayObj.name} (${bayObj.spec})` : 'Приёмка и осмотр')}`,
        `🛠 Услуга: ${escHtml(svc)}`,
        rollObj ? `🎞 Плёнка: ${escHtml(rollObj.name)} (${meters} м)` : null,
        photos.length ? '📷 Фото «До» прикреплено к карточке' : null,
        '',
        saved ? `Карточка уже в системе — <a href="${escHtml(openUrl)}">открыть панель мастера</a>.` : 'Ошибка сохранения в Supabase.',
      ].filter(Boolean).join('\n')
    : [
        `✅ <b>Заявка #${escHtml(orderId)} создана в RD Tuning CRM!</b>`,
        `🚗 Авто: ${escHtml(row.car_model)}`,
        `🛠 Услуга: ${escHtml(svc)}`,
        `👷 Мастер: ${escHtml(masterName)}`,
        row.client_phone ? `📞 Телефон: ${escHtml(row.client_phone)}` : null,
        row.price ? `💰 Ориентир: ${escHtml(rub(row.price))}` : '💰 Сумма: уточнить при осмотре',
        '',
        saved ? `Карточка уже в воронке — <a href="${escHtml(publicUrl)}">открыть RD Tuning CRM</a>.` : 'Внимание: не удалось сохранить в Supabase.',
      ].filter(Boolean).join('\n');

  await sendTg(tgToken, chatId, summary, {
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [[{ text: isMaster ? '🌐 Открыть панель мастера' : '🌐 Открыть CRM', url: openUrl }]],
    },
  });

  // Notify Owner chat(s) when another person submits
  const ownerChats = tgChat.split(',').map((s) => s.trim()).filter(Boolean);
  for (const oc of ownerChats) {
    if (oc && oc !== chatId) {
      const alertText = isMaster
        ? [
            `🛠 Мастер ${masterName} принял авто #${orderId}!`,
            `🚗 ${row.car_model}`,
            `📦 ${bayObj ? bayObj.name : 'Приёмка'} · ${svc}`,
            rollObj ? `🎞 ${rollObj.name}: ${meters} м` : null,
            '💰 Откройте карточку на сайте, чтобы указать сумму клиенту.',
          ].filter(Boolean).join('\n')
        : `🔔 Новая заявка #${orderId} из @rd_tuningbot:\n🚗 ${row.car_model}\n🛠 ${svc}${row.client_phone ? `\n📞 ${row.client_phone}` : ''}${row.price ? `\n💰 ${rub(row.price)}` : ''}`;
      await sendTg(tgToken, oc, alertText);
    }
  }
}

// ── Reports & Lists ──────────────────────────────────────────────────────────
async function sendOwnerCars(token, chatId) {
  const rows = await sbGetOrders();
  if (!rows.length) {
    return sendTg(token, chatId, 'В воронке пока нет активных машин. Нажмите «➕ Новая заявка».', { reply_markup: OWNER_MENU_KB });
  }
  const active = rows.slice(0, 8);
  const lines = active.map((r, i) => {
    const st = STAGE_LABELS[r.stage] || r.stage;
    const bay = r.bay_id ? `Бокс ${r.bay_id}` : 'без бокса';
    const cl = Array.isArray(r.checklist) && r.checklist.length
      ? ` · ✓ ${r.checklist.filter((x) => x.done).length}/${r.checklist.length}`
      : '';
    const svcs = Array.isArray(r.services) ? r.services.slice(0, 2).join(', ') : '';
    const priceTxt = Number(r.price) > 0 ? rub(r.price) : 'указать цену';
    return `${i + 1}. ${r.car_model} (#${r.id})\n   ${st} · ${bay}${cl}\n   👷 ${r.master_name || 'Не назначен'} · ${priceTxt}${svcs ? '\n   ' + svcs : ''}`;
  });

  const inlineRows = [];
  active.filter((r) => r.stage !== 'ready').slice(0, 3).forEach((r) => {
    const nextStage = r.stage === 'new' ? 'work' : r.stage === 'inspect' ? 'work' : r.stage === 'work' ? 'qc' : 'ready';
    inlineRows.push([{ text: `➡️ ${r.car_model}: в «${STAGE_LABELS[nextStage]}»`, callback_data: `stage:${r.id}:${nextStage}` }]);
  });
  const unassigned = active.find((r) => !r.master_name || r.master_name === 'Не назначен');
  if (unassigned) {
    inlineRows.push([{ text: `👷 Назначить мастера на ${unassigned.car_model}`, callback_data: `assign_pick:${unassigned.id}` }]);
  }

  await sendTg(token, chatId, `🚗 Машины в работе (${rows.length}):\n\n${lines.join('\n\n')}`, {
    reply_markup: inlineRows.length ? { inline_keyboard: inlineRows } : OWNER_MENU_KB,
  });
}

async function sendMasterCars(token, chatId) {
  const { publicUrl } = getEnv();
  const profile = getProfile(chatId);
  if (!profile.masterName) {
    return askChooseMasterProfile(token, chatId, 'Чтобы увидеть только свои машины, выберите ваше имя:');
  }
  const rows = (await sbGetOrders()).filter((r) => r.master_name === profile.masterName);
  if (!rows.length) {
    return sendTg(
      token,
      chatId,
      `За вами (${profile.masterName}) пока нет активных машин.\nНажмите «🛠 Принять авто в бокс», чтобы добавить машину.`,
      { reply_markup: MASTER_MENU_KB }
    );
  }
  const active = rows.slice(0, 6);
  const lines = active.map((r, i) => {
    const st = STAGE_LABELS[r.stage] || r.stage;
    const bay = r.bay_id ? `Бокс ${r.bay_id}` : 'без бокса';
    const meters = (Number(r.film_meters) || 0) + (Number(r.film_waste_meters) || 0);
    const svcs = Array.isArray(r.services) ? r.services.slice(0, 2).join(', ') : '';
    return `${i + 1}. ${r.car_model} (#${r.id})\n   ${st} · ${bay}${meters > 0 ? ` · 🎞 ${meters} м` : ''}${svcs ? '\n   ' + svcs : ''}`;
  });

  const inlineRows = active.filter((r) => r.stage !== 'ready').slice(0, 3).map((r) => {
    const nextStage = r.stage === 'new' || r.stage === 'inspect' ? 'work' : r.stage === 'work' ? 'qc' : 'ready';
    return [
      { text: `➡️ ${r.car_model}: ${STAGE_LABELS[nextStage]}`, callback_data: `stage:${r.id}:${nextStage}` },
      { text: '🎞 +Метраж', callback_data: `film_add:${r.id}` },
    ];
  });
  inlineRows.push([{ text: '🌐 Открыть панель мастера', url: getMasterWebUrl(publicUrl, profile.masterName) }]);

  await sendTg(token, chatId, `🚗 Ваши машины (${profile.masterName} · ${rows.length}):\n\n${lines.join('\n\n')}`, {
    reply_markup: { inline_keyboard: inlineRows },
  });
}

async function sendOwnerCashflow(token, chatId) {
  if (getProfile(chatId).mode === 'master') {
    return sendTg(token, chatId, 'Раздел финансов доступен только владельцу студии.', { reply_markup: MASTER_MENU_KB });
  }
  const rows = await sbGetOrders();
  const rev = rows.reduce((s, r) => s + calcRowEcon(r).price, 0);
  const film = rows.reduce((s, r) => s + calcRowEcon(r).filmCost, 0);
  const masters = rows.reduce((s, r) => s + calcRowEcon(r).masterPay, 0);
  const profit = rows.reduce((s, r) => s + calcRowEcon(r).profit, 0);
  const marginPct = rev > 0 ? Math.round((profit / rev) * 100) : 0;
  const busyBays = BAYS.filter((b) => rows.some((r) => Number(r.bay_id) === b.id && r.stage !== 'ready')).length;
  const readyCnt = rows.filter((r) => r.stage === 'ready').length;

  const text = [
    '📊 Касса и чистая маржа — RD Tuning',
    '',
    `Машин в воронке: ${rows.length} (готово к выдаче: ${readyCnt})`,
    `Загружено боксов: ${busyBays} из ${BAYS.length}`,
    '',
    `💵 Общая касса: ${rub(rev)}`,
    `🎞 Закупка плёнки: ${rub(film)}`,
    `👷 Выплаты мастерам: ${rub(masters)}`,
    `✅ Чистая прибыль: ${rub(profit)} (${marginPct}%)`,
  ].join('\n');

  await sendTg(token, chatId, text, { reply_markup: OWNER_MENU_KB });
}

async function sendBays(token, chatId) {
  const isMaster = getProfile(chatId).mode === 'master';
  const myName = getProfile(chatId).masterName;
  const rows = await sbGetOrders();
  const lines = BAYS.map((b) => {
    const car = rows.find((r) => Number(r.bay_id) === b.id && r.stage !== 'ready');
    if (!car) return `🟢 ${b.name} (${b.spec}) — СВОБОДЕН`;
    if (isMaster && car.master_name !== myName) {
      return `🔴 ${b.name} (${b.spec}) — Занят (${(car.master_name || 'мастер').split(' ')[0]})`;
    }
    return `🔴 ${b.name} (${b.spec}) — ${car.car_model}\n   Этап: ${STAGE_LABELS[car.stage] || car.stage} · Мастер: ${car.master_name || 'не назначен'}`;
  });
  await sendTg(token, chatId, `📦 Загрузка боксов RD Tuning:\n\n${lines.join('\n\n')}`, { reply_markup: getMenuForChat(chatId) });
}

async function sendOwnerRolls(token, chatId) {
  const isMaster = getProfile(chatId).mode === 'master';
  const rows = await sbGetOrders();
  const lines = DEFAULT_ROLLS.map((roll) => {
    const usedOrders = rows
      .filter((r) => r.roll_id === roll.id)
      .reduce((s, r) => s + (Number(r.film_meters) || 0) + (Number(r.film_waste_meters) || 0), 0);
    const used = Number((roll.baseUsedM + usedOrders).toFixed(1));
    const left = Number(Math.max(0, roll.totalM - used).toFixed(1));
    const warn = left <= 6 ? ' ⚠️ ПОРА ДОКУПИТЬ' : '';
    const moneyPart = isMaster ? '' : ` (${rub(left * roll.costPerM)})`;
    return `• ${roll.name}: осталось ${left} м из ${roll.totalM} м${moneyPart}${warn}`;
  });
  await sendTg(token, chatId, `🎞 Остатки плёнки на складе:\n\n${lines.join('\n')}`, { reply_markup: getMenuForChat(chatId) });
}

async function sendAllLinks(token, chatId) {
  const { publicUrl } = getEnv();
  const generalMasterUrl = getMasterWebUrl(publicUrl, '');
  const masterLines = MASTERS_LIST.map((m) =>
    `• <b>${escHtml(m)}</b> — <a href="${escHtml(getMasterWebUrl(publicUrl, m))}">Панель на сайте</a> · <a href="${escHtml(getMasterTgUrl(m))}">Вход в Telegram</a>`
  ).join('\n');
  const text = [
    '🔗 <b>Ссылки RD Tuning CRM</b>',
    '',
    `👑 <a href="${escHtml(publicUrl)}">Полная CRM владельца</a>`,
    `🛠 <a href="${escHtml(generalMasterUrl)}">Общая панель для мастеров</a> (без цен и телефонов)`,
    '🤖 <a href="https://t.me/rd_tuningbot?start=master">Вход для мастеров в Telegram-боте</a>',
    '',
    '<b>Личные доступы мастерам</b> (можно сразу переслать):',
    masterLines,
  ].join('\n');

  await sendTg(token, chatId, text, {
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [
        [{ text: '👑 Открыть CRM владельца', url: publicUrl }],
        [{ text: '🛠 Открыть панель мастера', url: generalMasterUrl }],
      ],
    },
  });
}

// ── Interactive Wizard Steps ─────────────────────────────────────────────────
async function askChooseMasterProfile(token, chatId, promptText) {
  await sendTg(token, chatId, promptText, {
    reply_markup: {
      inline_keyboard: [
        MASTERS_LIST.map((m) => ({ text: m.split(' ')[0], callback_data: `mprof:${m}` })),
      ],
    },
  });
}

async function askServiceStep(token, chatId, d) {
  const label = d.flow === 'master' ? 'Шаг 2/4' : 'Шаг 2/4';
  await sendTg(token, chatId, `🚗 Авто: ${d.car}${d.photoUri ? ' (📷 фото прикреплено)' : ''}\n\n${label} · Выберите услугу (или напишите свою):`, {
    reply_markup: {
      inline_keyboard: [
        [{ text: '🛡 Полная оклейка PPF', callback_data: 'wiz:svc:Полная оклейка PPF' }, { text: '🛡 Зоны риска PPF', callback_data: 'wiz:svc:Зоны риска PPF' }],
        [{ text: '✨ Полировка + Керамика', callback_data: 'wiz:svc:Полировка + Керамика' }, { text: '🔇 Шумоизоляция', callback_data: 'wiz:svc:Шумоизоляция' }],
        [{ text: '🕶 Тонировка / Антихром', callback_data: 'wiz:svc:Тонировка + Антихром' }, { text: '✍️ Написать свою', callback_data: 'wiz:svc:custom' }],
        [{ text: '❌ Отмена', callback_data: 'wiz:cancel' }],
      ],
    },
  });
}

async function askMasterBayStep(token, chatId, d) {
  const rows = await sbGetOrders();
  const bayBtns = BAYS.map((b) => {
    const busy = rows.find((r) => Number(r.bay_id) === b.id && r.stage !== 'ready');
    const icon = busy ? '🔴' : '🟢';
    return [{ text: `${icon} ${b.name} · ${b.spec}${busy ? ' (занят)' : ' (свободен)'}`, callback_data: `wiz:bay:${b.id}` }];
  });
  bayBtns.push([{ text: '📋 Без бокса (приёмка и осмотр)', callback_data: 'wiz:bay:0' }]);
  bayBtns.push([{ text: '❌ Отмена', callback_data: 'wiz:cancel' }]);
  await sendTg(token, chatId, `🛠 Услуга: ${d.service}\n\nШаг 3/4 · В какой бокс ставите ${d.car}?`, {
    reply_markup: { inline_keyboard: bayBtns },
  });
}

async function askMasterRollStep(token, chatId, d) {
  const rollBtns = [
    [{ text: 'SunTek PPF Gloss', callback_data: 'wiz:roll:roll-suntek' }, { text: 'LLumar Matte', callback_data: 'wiz:roll:roll-llumar' }],
    [{ text: 'Quantum Pro Gloss', callback_data: 'wiz:roll:roll-quantum' }, { text: 'ClearPlex Лобовое', callback_data: 'wiz:roll:roll-clearplex' }],
    [{ text: 'Без плёнки (полировка / шумка)', callback_data: 'wiz:roll:none' }],
    [{ text: '❌ Отмена', callback_data: 'wiz:cancel' }],
  ];
  await sendTg(token, chatId, 'Шаг 4/4 · Какой рулон плёнки берёте в работу?', {
    reply_markup: { inline_keyboard: rollBtns },
  });
}

async function askMasterMetersStep(token, chatId, d) {
  const rObj = getRollById(d.rollId);
  await sendTg(token, chatId, `🎞 Рулон: ${rObj ? rObj.name : 'PPF'}\n\nСколько метров списать сейчас? Выберите кнопку или напишите число (например: 7.5):`, {
    reply_markup: {
      inline_keyboard: [
        [{ text: '6.5 м (зоны риска)', callback_data: 'wiz:meters:6.5' }, { text: '10 м', callback_data: 'wiz:meters:10' }],
        [{ text: '16 м (кузов)', callback_data: 'wiz:meters:16' }, { text: '18.5 м (кроссовер)', callback_data: 'wiz:meters:18.5' }],
        [{ text: 'Внести позже (0 м)', callback_data: 'wiz:meters:0' }, { text: '❌ Отмена', callback_data: 'wiz:cancel' }],
      ],
    },
  });
}

async function askPriceStep(token, chatId, d) {
  await sendTg(token, chatId, `Шаг 4/4 · Выберите ориентир суммы для ${d.car} или введите цифру (например: 115000 или 115к):`, {
    reply_markup: {
      inline_keyboard: [
        [{ text: '95 000 ₽', callback_data: 'wiz:price:95000' }, { text: '150 000 ₽', callback_data: 'wiz:price:150000' }],
        [{ text: '250 000 ₽', callback_data: 'wiz:price:250000' }, { text: '320 000 ₽', callback_data: 'wiz:price:320000' }],
        [{ text: 'Уточнить позже', callback_data: 'wiz:price:skip' }, { text: '❌ Отмена', callback_data: 'wiz:cancel' }],
      ],
    },
  });
}

async function askConfirmStep(token, chatId, d) {
  const isMaster = d.flow === 'master';
  const bayObj = BAYS.find((b) => b.id === Number(d.bayId));
  const rollObj = getRollById(d.rollId);
  const preview = isMaster
    ? [
        'Проверьте приёмку автомобиля:',
        `🚗 Авто: ${d.car}`,
        `👷 Мастер: ${d.masterName || getProfile(chatId).masterName}`,
        `🛠 Услуга: ${d.service}`,
        `📦 Бокс: ${bayObj ? bayObj.name : 'Приёмка (без бокса)'}`,
        `🎞 Плёнка: ${rollObj ? `${rollObj.name} (${d.meters || 0} м)` : 'без плёнки'}`,
        d.photoUri ? '📷 Фото «До» прикреплено' : null,
      ].filter(Boolean).join('\n')
    : [
        'Проверьте новую заявку:',
        `🚗 Авто: ${d.car}`,
        `🛠 Услуга: ${d.service}`,
        `📞 Телефон: ${d.phone || 'не указан'}`,
        `💰 Сумма: ${d.price ? rub(d.price) : 'уточнить при осмотре'}`,
        `👷 Мастер: ${d.masterName || 'Не назначен'}`,
      ].join('\n');

  const kb = isMaster
    ? [
        [{ text: '✅ Принять в работу', callback_data: 'wiz:confirm' }],
        [{ text: '❌ Отмена', callback_data: 'wiz:cancel' }],
      ]
    : [
        [{ text: '✅ Сохранить в воронку', callback_data: 'wiz:confirm' }],
        MASTERS_LIST.map((m) => ({ text: `👷 ${m.split(' ')[0]}`, callback_data: `wiz:master:${m}` })),
        [{ text: '❌ Отмена', callback_data: 'wiz:cancel' }],
      ];

  await sendTg(token, chatId, preview, { reply_markup: { inline_keyboard: kb } });
}

async function startMasterIntake(token, chatId) {
  const profile = getProfile(chatId);
  if (profile.masterName) {
    drafts.set(chatId, { flow: 'master', step: 'car', masterName: profile.masterName });
    return sendTg(
      token,
      chatId,
      `🛠 Приёмка авто (Мастер: ${profile.masterName})\n\nШаг 1/4 · Напишите марку/модель авто (можно с госномером) ИЛИ отправьте фото машины с подписью:`,
      { reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'wiz:cancel' }]] } }
    );
  }
  drafts.set(chatId, { flow: 'master', step: 'pick_master' });
  return sendTg(token, chatId, '🛠 Приёмка авто мастером.\nВыберите, кто принимает машину:', {
    reply_markup: {
      inline_keyboard: [
        MASTERS_LIST.map((m) => ({ text: m.split(' ')[0], callback_data: `wiz:pickm:${m}` })),
        [{ text: '❌ Отмена', callback_data: 'wiz:cancel' }],
      ],
    },
  });
}

async function handleCallbackQuery(cb) {
  const { tgToken, publicUrl } = getEnv();
  const chatId = String(cb.message?.chat?.id || '');
  const data = String(cb.data || '');
  await tgApi(tgToken, 'answerCallbackQuery', { callback_query_id: cb.id });

  if (data === 'wiz:cancel') {
    drafts.delete(chatId);
    return sendTg(tgToken, chatId, 'Отменено.', { reply_markup: getMenuForChat(chatId) });
  }

  // Master profile selection via /start master
  if (data.startsWith('mprof:')) {
    const mName = data.slice(6);
    chatProfiles.set(chatId, { mode: 'master', masterName: mName });
    const webUrl = getMasterWebUrl(publicUrl, mName);
    return sendTg(
      tgToken,
      chatId,
      `Готово! Вы вошли как мастер: ${mName}.\n\nТеперь вы можете принимать машины прямо здесь через «🛠 Принять авто в бокс» или открыть удобную панель на сайте.`,
      {
        reply_markup: MASTER_MENU_KB,
      }
    ).then(() => sendTg(tgToken, chatId, `Ваша личная <a href="${escHtml(webUrl)}">веб-панель мастера</a> (без цен и телефонов):`, {
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [[{ text: '🌐 Открыть панель мастера', url: webUrl }]] },
    }));
  }

  // Stage advance button
  if (data.startsWith('stage:')) {
    const [, orderId, nextStage] = data.split(':');
    const ok = await sbPatchOrder(orderId, { stage: nextStage });
    return sendTg(
      tgToken,
      chatId,
      ok ? `✅ Заказ #${orderId} переведён на этап «${STAGE_LABELS[nextStage] || nextStage}» (на сайте обновится за пару секунд).` : 'Не удалось обновить статус.',
      { reply_markup: getMenuForChat(chatId) }
    );
  }

  // Owner quick-assign master from "Машины в работе"
  if (data.startsWith('assign_pick:')) {
    const orderId = data.slice(12);
    return sendTg(tgToken, chatId, `Выберите мастера для заказа #${orderId}:`, {
      reply_markup: {
        inline_keyboard: [
          MASTERS_LIST.map((m) => ({ text: m.split(' ')[0], callback_data: `assign_set:${orderId}:${m}` })),
        ],
      },
    });
  }
  if (data.startsWith('assign_set:')) {
    const [, orderId, mName] = data.split(':');
    const ok = await sbPatchOrder(orderId, { master_name: mName });
    return sendTg(tgToken, chatId, ok ? `✅ Мастер ${mName} назначен на заказ #${orderId}.` : 'Не удалось назначить мастера.', { reply_markup: OWNER_MENU_KB });
  }

  // Master quick film write-off from "Мои машины"
  if (data.startsWith('film_add:')) {
    const orderId = data.slice(9);
    drafts.set(chatId, { flow: 'film_patch', step: 'meters_input', orderId });
    return sendTg(tgToken, chatId, `🎞 Введите фактический расход плёнки (пог. м) для заказа #${orderId}, например: 12.5`, {
      reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'wiz:cancel' }]] },
    });
  }

  const d = drafts.get(chatId);
  if (!d) return;

  if (data.startsWith('wiz:pickm:')) {
    d.masterName = data.slice(10);
    d.step = 'car';
    return sendTg(
      tgToken,
      chatId,
      `Мастер: ${d.masterName}\n\nШаг 1/4 · Напишите марку/модель авто (можно с госномером) ИЛИ отправьте фото машины с подписью:`,
      { reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'wiz:cancel' }]] } }
    );
  }

  if (data.startsWith('wiz:svc:')) {
    const choice = data.slice(8);
    if (choice === 'custom') {
      d.step = 'service_text';
      return sendTg(tgToken, chatId, 'Напишите нужную услугу текстом (например: Оклейка капота + антихром):');
    }
    d.service = choice;
    if (d.flow === 'master') {
      d.step = 'bay';
      return askMasterBayStep(tgToken, chatId, d);
    }
    d.step = 'phone';
    return sendTg(tgToken, chatId, `Услуга: ${choice}\n\nШаг 3/4 · Введите телефон клиента (или нажмите «Пропустить»):`, {
      reply_markup: {
        inline_keyboard: [[{ text: 'Пропустить телефон', callback_data: 'wiz:phone:skip' }, { text: '❌ Отмена', callback_data: 'wiz:cancel' }]],
      },
    });
  }

  if (data.startsWith('wiz:bay:')) {
    const val = Number(data.slice(8)) || 0;
    d.bayId = val || null;
    d.step = 'roll';
    return askMasterRollStep(tgToken, chatId, d);
  }

  if (data.startsWith('wiz:roll:')) {
    const val = data.slice(9);
    if (val === 'none') {
      d.rollId = '';
      d.meters = 0;
      d.step = 'confirm';
      return askConfirmStep(tgToken, chatId, d);
    }
    d.rollId = val;
    d.step = 'meters';
    return askMasterMetersStep(tgToken, chatId, d);
  }

  if (data.startsWith('wiz:meters:')) {
    d.meters = Number(data.slice(11)) || 0;
    d.step = 'confirm';
    return askConfirmStep(tgToken, chatId, d);
  }

  if (data === 'wiz:phone:skip') {
    d.phone = '';
    d.step = 'price';
    return askPriceStep(tgToken, chatId, d);
  }

  if (data.startsWith('wiz:price:')) {
    const val = data.slice(10);
    d.price = val === 'skip' ? 0 : Number(val) || 0;
    d.step = 'confirm';
    return askConfirmStep(tgToken, chatId, d);
  }

  if (data.startsWith('wiz:master:')) {
    d.masterName = data.slice(11);
    return askConfirmStep(tgToken, chatId, d);
  }

  if (data === 'wiz:confirm') {
    return createOrderFromDraft(chatId, cb.from, d);
  }
}

async function handleTgWebhook(req, res) {
  const { tgToken, publicUrl } = getEnv();
  const raw = await readBody(req);
  let update = {};
  try { update = JSON.parse(raw || '{}'); } catch { return jsonRes(res, 200, { ok: true }); }

  if (update.callback_query) {
    await handleCallbackQuery(update.callback_query);
    return jsonRes(res, 200, { ok: true });
  }

  const msg = update.message || update.edited_message;
  if (!msg) return jsonRes(res, 200, { ok: true });

  const chatId = String(msg.chat?.id || '');
  const text = String(msg.text || msg.caption || '').trim();
  const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
  if (!text && !hasPhoto) return jsonRes(res, 200, { ok: true });

  // Deep-link /start master[_slug] -> Master Mode!
  if (text.startsWith('/start master')) {
    drafts.delete(chatId);
    const param = text.slice('/start '.length).trim().toLowerCase();
    const slug = param.startsWith('master_') ? param.slice('master_'.length) : '';
    const mName = MASTER_SLUGS[slug] || '';
    chatProfiles.set(chatId, { mode: 'master', masterName: mName });
    if (mName) {
      const webUrl = getMasterWebUrl(publicUrl, mName);
      await sendTg(
        tgToken,
        chatId,
        [
          `🛠 Панель мастера RD Tuning — ${mName}`,
          '',
          'Пользуйтесь кнопками внизу:',
          '• 🛠 Принять авто в бокс — за 15 секунд (можно с фото!)',
          '• 🚗 Мои машины — сменить этап и списать расход плёнки',
          '• 📦 Свободные боксы — посмотреть, куда загнать авто',
          '• 🌐 Панель мастера (сайт) — карта кузова и чек-лист',
        ].join('\n'),
        { reply_markup: MASTER_MENU_KB }
      );
      await sendTg(tgToken, chatId, `Личная <a href="${escHtml(webUrl)}">веб-панель мастера (${escHtml(mName)})</a>:`, {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: { inline_keyboard: [[{ text: '🌐 Открыть панель мастера', url: webUrl }]] },
      });
    } else {
      await sendTg(tgToken, chatId, '🛠 Вход в режим мастера RD Tuning.\nВыберите ваше имя:', {
        reply_markup: {
          inline_keyboard: [MASTERS_LIST.map((m) => ({ text: m, callback_data: `mprof:${m}` }))],
        },
      });
    }
    return jsonRes(res, 200, { ok: true });
  }

  if (text === '/start' || text === '/owner' || text === '/menu') {
    drafts.delete(chatId);
    chatProfiles.set(chatId, { mode: 'owner', masterName: '' });
    await sendTg(
      tgToken,
      chatId,
      [
        'RD Tuning CRM — пульт владельца и приёмка мастеров в Telegram.',
        `Ваш Chat ID: ${chatId}`,
        '',
        'Кнопки внизу:',
        '• ➕ Новая заявка — конструктор заявки с ценой и мастером',
        '• 🛠 Принять (мастер) — быстрая приёмка авто в бокс с фото и плёнкой',
        '• 🚗 Машины в работе — список, прогресс чек-листа и смена этапа',
        '• 📊 Касса и маржа · 📦 Боксы сейчас · 🎞 Остатки плёнки',
        '• 🔗 Ссылки: CRM и Мастера — личные ссылки мастерам (сайт + бот)',
        '',
        'Также работает быстрый ввод строкой: Porsche Macan, зоны риска PPF, +79881112233, 115к',
      ].join('\n'),
      { reply_markup: OWNER_MENU_KB }
    );
    return jsonRes(res, 200, { ok: true });
  }

  // Menu triggers
  if (text === '➕ Новая заявка' || text === '/new') {
    drafts.set(chatId, { flow: 'owner', step: 'car' });
    await sendTg(tgToken, chatId, 'Шаг 1/4 · Напишите марку и модель автомобиля (например: BMW X5 G05) или отправьте фото с подписью:', {
      reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'wiz:cancel' }]] },
    });
    return jsonRes(res, 200, { ok: true });
  }
  if (text === '🛠 Принять авто в бокс' || text === '🛠 Принять (мастер)' || text === '/master_add') {
    await startMasterIntake(tgToken, chatId);
    return jsonRes(res, 200, { ok: true });
  }
  if (text === '🚗 Машины в работе' || text === '/cars') {
    drafts.delete(chatId);
    await sendOwnerCars(tgToken, chatId);
    return jsonRes(res, 200, { ok: true });
  }
  if (text === '🚗 Мои машины') {
    drafts.delete(chatId);
    await sendMasterCars(tgToken, chatId);
    return jsonRes(res, 200, { ok: true });
  }
  if (text === '📊 Касса и маржа' || text === '/report') {
    drafts.delete(chatId);
    await sendOwnerCashflow(tgToken, chatId);
    return jsonRes(res, 200, { ok: true });
  }
  if (text === '📦 Боксы сейчас' || text === '📦 Свободные боксы' || text === '/bays') {
    drafts.delete(chatId);
    await sendBays(tgToken, chatId);
    return jsonRes(res, 200, { ok: true });
  }
  if (text === '🎞 Остатки плёнки' || text === '/rolls') {
    drafts.delete(chatId);
    await sendOwnerRolls(tgToken, chatId);
    return jsonRes(res, 200, { ok: true });
  }
  if (text === '🔗 Ссылки: CRM и Мастера' || text === '🌐 Открыть CRM' || text === '/links') {
    drafts.delete(chatId);
    await sendAllLinks(tgToken, chatId);
    return jsonRes(res, 200, { ok: true });
  }
  if (text === '🌐 Панель мастера (сайт)') {
    drafts.delete(chatId);
    const mName = getProfile(chatId).masterName;
    const url = getMasterWebUrl(publicUrl, mName);
    await sendTg(tgToken, chatId, `Ваша <a href="${escHtml(url)}">веб-панель мастера</a> — бокс, карта кузова и фото «До/После»:`, {
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [[{ text: '🌐 Открыть панель мастера', url }]] },
    });
    return jsonRes(res, 200, { ok: true });
  }

  // Active wizard steps
  const d = drafts.get(chatId);
  if (d) {
    if (d.flow === 'film_patch' && d.step === 'meters_input') {
      const mVal = Number(text.replace(',', '.').replace(/[^\d.]/g, ''));
      if (!Number.isFinite(mVal) || mVal < 0 || mVal > 200) {
        await sendTg(tgToken, chatId, 'Введите число метров, например: 12.5');
        return jsonRes(res, 200, { ok: true });
      }
      const ok = await sbPatchOrder(d.orderId, { film_meters: mVal });
      drafts.delete(chatId);
      await sendTg(tgToken, chatId, ok ? `✅ По заказу #${d.orderId} списано ${mVal} пог. м плёнки (остаток склада и маржа обновлены).` : 'Не удалось обновить метраж.', {
        reply_markup: getMenuForChat(chatId),
      });
      return jsonRes(res, 200, { ok: true });
    }

    if (d.step === 'car') {
      if (hasPhoto) d.photoUri = await fetchTgPhotoAsDataUri(tgToken, msg.photo);
      d.car = (text || 'Авто по фото').slice(0, 60);
      d.step = 'service';
      await askServiceStep(tgToken, chatId, d);
      return jsonRes(res, 200, { ok: true });
    }
    if (d.step === 'service' || d.step === 'service_text') {
      d.service = text.slice(0, 90);
      if (d.flow === 'master') {
        d.step = 'bay';
        await askMasterBayStep(tgToken, chatId, d);
      } else {
        d.step = 'phone';
        await sendTg(tgToken, chatId, `Услуга: ${d.service}\n\nШаг 3/4 · Введите телефон клиента (или нажмите «Пропустить»):`, {
          reply_markup: { inline_keyboard: [[{ text: 'Пропустить телефон', callback_data: 'wiz:phone:skip' }, { text: '❌ Отмена', callback_data: 'wiz:cancel' }]] },
        });
      }
      return jsonRes(res, 200, { ok: true });
    }
    if (d.step === 'meters') {
      const mVal = Number(text.replace(',', '.').replace(/[^\d.]/g, '')) || 0;
      d.meters = mVal;
      d.step = 'confirm';
      await askConfirmStep(tgToken, chatId, d);
      return jsonRes(res, 200, { ok: true });
    }
    if (d.step === 'phone') {
      d.phone = text.slice(0, 32);
      d.step = 'price';
      await askPriceStep(tgToken, chatId, d);
      return jsonRes(res, 200, { ok: true });
    }
    if (d.step === 'price') {
      const { price } = parsePriceSafe(text);
      d.price = price;
      d.step = 'confirm';
      await askConfirmStep(tgToken, chatId, d);
      return jsonRes(res, 200, { ok: true });
    }
  }

  // Master photo/text fast intake if in Master mode
  const profile = getProfile(chatId);
  if (profile.mode === 'master') {
    const photoUri = hasPhoto ? await fetchTgPhotoAsDataUri(tgToken, msg.photo) : '';
    const dNew = { flow: 'master', step: 'service', masterName: profile.masterName || 'Денис Кравцов', car: (text || 'Авто по фото').slice(0, 60), photoUri };
    drafts.set(chatId, dNew);
    await askServiceStep(tgToken, chatId, dNew);
    return jsonRes(res, 200, { ok: true });
  }

  // Fast 1-line lead entry fallback for Owner
  const photoUri = hasPhoto ? await fetchTgPhotoAsDataUri(tgToken, msg.photo) : '';
  const { clientPhone, price, textNoPhone } = parsePriceSafe(text);
  const rawParts = text.split(',').map((p) => p.trim()).filter(Boolean);
  const carModel = rawParts[0] || textNoPhone.trim().slice(0, 48) || 'Новая заявка';
  const cleanParts = rawParts.slice(1).filter((p) => {
    if (clientPhone && p.includes(clientPhone)) return false;
    if (/^\+?\d[\d\s\-()]{8,}$/.test(p)) return false;
    if (/^\d[\d\s]{1,7}\s*(?:₽|р\.?|руб\.?|к|k)?$/i.test(p)) return false;
    return true;
  });
  await createOrderFromDraft(chatId, msg.from, {
    flow: 'owner',
    car: carModel,
    service: cleanParts.join(', ') || 'Полиуретан PPF / уточнить',
    phone: clientPhone,
    price,
    photoUri,
    notes: 'Быстрая заявка из @rd_tuningbot: ' + text,
  });
  return jsonRes(res, 200, { ok: true });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS, HEAD',
    });
    return res.end();
  }

  if (pathname === '/health') {
    return jsonRes(res, 200, { ok: true, service: 'rd-tuning-crm' });
  }

  if (pathname === '/api/config') {
    const { sbUrl, sbKey, tgToken, tgChat } = getEnv();
    return jsonRes(res, 200, {
      sbProxy: Boolean(sbUrl && sbKey),
      tgServerMode: Boolean(tgToken),
      tgBotUsername: 'rd_tuningbot',
      tgChat: tgChat.split(',')[0].trim(),
    });
  }

  if (pathname === '/api/orders') {
    const access = checkOpsAccess(req);
    if (access.blocked) return jsonRes(res, 403, { ok: false, blocked: true, error: 'Доступ заблокирован' });
    if (access.authRequired) return jsonRes(res, 401, { ok: false, authRequired: true, error: 'Требуется вход' });
    if (req.method === 'DELETE' && access.authenticated && access.user?.role !== 'owner') {
      return jsonRes(res, 403, { ok: false, error: 'Удаление заказов доступно только владельцу' });
    }
    const { sbUrl, sbKey } = getEnv();
    if (!sbUrl || !sbKey) return jsonRes(res, 503, { ok: false, error: 'Supabase not configured' });
    try {
      if (req.method === 'GET') {
        const r = await fetch(`${sbUrl}/rest/v1/detailing_orders?select=*&order=updated_at.desc`, {
          headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` },
        });
        const text = await r.text();
        res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(text);
      }
      if (req.method === 'POST') {
        const raw = await readBody(req);
        const r = await fetch(`${sbUrl}/rest/v1/detailing_orders`, {
          method: 'POST',
          headers: {
            apikey: sbKey,
            Authorization: `Bearer ${sbKey}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates',
          },
          body: raw,
        });
        const text = await r.text();
        res.writeHead(r.ok ? 200 : r.status, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(text || '{"ok":true}');
      }
      if (req.method === 'DELETE') {
        const id = urlObj.searchParams.get('id') || '';
        const force = urlObj.searchParams.get('force') === '1';
        if (!id) return jsonRes(res, 400, { ok: false });
        if (PROTECTED_DEMO_IDS.has(id) && !force) {
          return jsonRes(res, 200, { ok: true, demoProtected: true });
        }
        const r = await fetch(`${sbUrl}/rest/v1/detailing_orders?id=eq.${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` },
        });
        return jsonRes(res, r.ok ? 200 : r.status, { ok: r.ok });
      }
    } catch (e) {
      return jsonRes(res, 502, { ok: false, error: e.message });
    }
  }

  if (pathname === '/api/tg-notify' && req.method === 'POST') {
    const access = checkOpsAccess(req);
    if (access.blocked) return jsonRes(res, 403, { ok: false, blocked: true });
    if (access.authRequired) return jsonRes(res, 401, { ok: false, authRequired: true });
    const { tgToken, tgChat } = getEnv();
    const raw = await readBody(req);
    let body = {};
    try { body = JSON.parse(raw || '{}'); } catch {}
    const token = (body.token || tgToken || '').trim();
    const chatId = String(body.chatId || tgChat.split(',')[0] || '').trim();
    const text = String(body.text || '').trim();
    if (!token || !chatId || !text) {
      return jsonRes(res, 400, { ok: false, description: 'Укажите Chat ID (нажмите /start в @rd_tuningbot)' });
    }
    const r = await sendTg(token, chatId, text);
    return jsonRes(res, r.ok ? 200 : 400, { ok: Boolean(r.ok), description: r.description || '' });
  }

  if (pathname === '/api/tg-webhook') {
    if (req.method === 'GET' || req.method === 'HEAD') return jsonRes(res, 200, { ok: true, webhook: 'ready' });
    if (req.method === 'POST') return await handleTgWebhook(req, res);
  }

  if (pathname.startsWith('/api/ops/') || pathname.startsWith('/api/webhooks/')) {
    const handled = await handleOpsRoutes(req, res, pathname, urlObj, readBody);
    if (handled !== false) return;
  }

  let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  if (relPath.includes('..') || relPath.startsWith('.git') || relPath.startsWith('netlify') || relPath.startsWith('data') || relPath === 'server.mjs' || relPath === 'ops-store.mjs') {
    res.writeHead(404);
    return res.end('Not found');
  }
  const fullPath = path.join(__dirname, relPath);
  if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(fullPath).pipe(res);
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`RD Tuning CRM server listening on http://0.0.0.0:${PORT}`);
});
