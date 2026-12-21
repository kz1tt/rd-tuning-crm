import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 10000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.sql': 'text/plain; charset=utf-8',
};

function getEnv() {
  return {
    sbUrl: (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, ''),
    sbKey: (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim(),
    tgToken: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    tgChat: (process.env.TELEGRAM_CHAT_ID || '').trim(),
  };
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size < 1_000_000) chunks.push(chunk);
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
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, HEAD',
  });
  res.end(JSON.stringify(obj));
}

async function sendTg(token, chatId, text) {
  if (!token || !chatId) return { ok: false, description: 'missing token or chat_id' };
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    return await resp.json();
  } catch (e) {
    return { ok: false, description: e.message };
  }
}

async function handleTgWebhook(req, res) {
  const { sbUrl, sbKey, tgToken, tgChat } = getEnv();
  const raw = await readBody(req);
  let update = {};
  try {
    update = JSON.parse(raw || '{}');
  } catch {
    return jsonRes(res, 200, { ok: true });
  }

  const msg = update.message || update.edited_message;
  if (!msg || !msg.text) return jsonRes(res, 200, { ok: true });

  const chatId = String(msg.chat?.id || '');
  const text = msg.text.trim();

  if (text === '/start' || text.startsWith('/start ')) {
    await sendTg(
      tgToken,
      chatId,
      [
        'RD Tuning CRM на связи.',
        `Ваш Chat ID: ${chatId}`,
        '',
        '1. Вставьте этот Chat ID в CRM (вкладка «Интеграции» -> Telegram) и нажмите «Проверить связь» или «Отчёт дня».',
        '2. Чтобы закинуть заявку прямо в воронку CRM, просто напишите сюда в формате:',
        'Porsche Macan, зоны риска PPF, +79881112233, 115000',
      ].join('\n')
    );
    return jsonRes(res, 200, { ok: true });
  }

  // Parse incoming lead text from Telegram
  const parts = text.split(',').map((p) => p.trim()).filter(Boolean);
  const phoneMatch = text.match(/(\+?\d[\d\s\-()]{9,16}\d)/);
  const priceMatch = text.match(/(\d{2,3}[\s]?\d{3})\b/);

  const carModel = parts[0] || text.slice(0, 48);
  const serviceText = parts[1] || 'Полиуретан PPF / уточнить';
  const clientPhone = phoneMatch ? phoneMatch[1].trim() : '';
  const price = priceMatch ? Number(priceMatch[1].replace(/\s+/g, '')) : 0;
  const orderId = 'RD-' + String(Math.floor(3000 + Math.random() * 6500));
  const isFilm = /ppf|пл[её]нк|оклейк|полиурет|брон/i.test(serviceText);

  const orderRow = {
    id: orderId,
    studio_brand: 'RD Tuning',
    car_model: carModel,
    car_plate: 'Из Telegram',
    car_color: 'Уточнить',
    car_image: 'assets/porsche-cayenne.jpg',
    client_name: msg.from?.first_name ? `Заявка (${msg.from.first_name})` : 'Заявка из Telegram',
    client_phone: clientPhone,
    services: [serviceText],
    stage: 'new',
    bay_id: null,
    master_name: 'Не назначен',
    price,
    roll_id: isFilm ? 'roll-suntek' : '',
    film_meters: isFilm ? 12 : 0,
    film_waste_meters: 0,
    film_cost_per_m: 4800,
    consumables_cost: 4000,
    master_pct: 30,
    due_date: 'Согласовать бокс',
    source: 'Telegram Bot',
    bitrix_id: '',
    notes: 'Принято из @rd_tuningbot: ' + text,
    defects: {},
    checklist: [],
    photos: [],
    updated_at: new Date().toISOString(),
  };

  let savedToCloud = false;
  if (sbUrl && sbKey) {
    try {
      const sbResp = await fetch(`${sbUrl}/rest/v1/detailing_orders`, {
        method: 'POST',
        headers: {
          apikey: sbKey,
          Authorization: `Bearer ${sbKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(orderRow),
      });
      savedToCloud = sbResp.ok;
    } catch {}
  }

  const replyText = [
    `✅ Заявка #${orderId} принята в воронку RD Tuning!`,
    `Авто: ${carModel}`,
    `Услуга: ${serviceText}`,
    clientPhone ? `Телефон: ${clientPhone}` : null,
    price ? `Ориентир: ${price.toLocaleString('ru-RU')} ₽` : null,
    savedToCloud
      ? 'Карточка уже появилась в колонке «Новые заявки» (обновится в CRM автоматически за 5 секунд).'
      : 'Внимание: не удалось записать в Supabase — проверьте переменные SUPABASE_URL / SUPABASE_ANON_KEY.',
  ]
    .filter(Boolean)
    .join('\n');

  await sendTg(tgToken, chatId, replyText);

  // Also notify default owner chat if lead came from another person (e.g. RD Tuning owner testing)
  const ownerChats = tgChat.split(',').map((s) => s.trim()).filter(Boolean);
  for (const oc of ownerChats) {
    if (oc && oc !== chatId) {
      await sendTg(tgToken, oc, `🔔 Новая заявка из @rd_tuningbot от @${msg.from?.username || chatId}:\n${carModel} · ${serviceText}${price ? ` · ${price.toLocaleString('ru-RU')} ₽` : ''}`);
    }
  }

  return jsonRes(res, 200, { ok: true, id: orderId, savedToCloud });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, HEAD',
    });
    return res.end();
  }

  if (pathname === '/health') {
    return jsonRes(res, 200, { ok: true, service: 'rd-tuning-crm' });
  }

  if (pathname === '/api/config') {
    const { sbUrl, sbKey, tgToken, tgChat } = getEnv();
    return jsonRes(res, 200, {
      sbUrl,
      sbKey,
      tgServerMode: Boolean(tgToken),
      tgBotUsername: 'rd_tuningbot',
      tgChat: tgChat.split(',')[0].trim(),
    });
  }

  if (pathname === '/api/orders') {
    const { sbUrl, sbKey } = getEnv();
    if (!sbUrl || !sbKey) {
      return jsonRes(res, 503, { ok: false, error: 'Supabase not configured' });
    }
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
        if (!id) return jsonRes(res, 400, { ok: false });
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
    if (req.method === 'GET' || req.method === 'HEAD') {
      return jsonRes(res, 200, { ok: true, webhook: 'ready' });
    }
    if (req.method === 'POST') {
      return await handleTgWebhook(req, res);
    }
  }

  // Static files
  let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  if (relPath.includes('..') || relPath.startsWith('.git') || relPath.startsWith('netlify') || relPath === 'server.mjs') {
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
