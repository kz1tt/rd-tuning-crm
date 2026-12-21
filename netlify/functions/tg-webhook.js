// Netlify Function: Приём заявок из Telegram-бота прямо в Supabase (воронка RD Tuning CRM)
export async function handler(event) {
  if (event.httpMethod === 'GET') {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ ok: true, service: 'RD Tuning CRM Telegram Webhook' }),
    };
  }
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };

  const botToken = process.env.TELEGRAM_BOT_TOKEN || '';
  const allowedChats = (process.env.TELEGRAM_CHAT_ID || '').split(',').map((s) => s.trim()).filter(Boolean);
  const sbUrl = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const sbKey = process.env.SUPABASE_ANON_KEY || '';

  let update;
  try {
    update = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, body: 'Invalid JSON' };
  }

  const msg = update.message || update.edited_message;
  if (!msg || !msg.text) return { statusCode: 200, body: 'OK' };

  const chatId = String(msg.chat?.id || '');
  const text = msg.text.trim();

  if (text === '/start') {
    await sendTg(
      botToken,
      chatId,
      `RD Tuning CRM на связи.\nВаш Chat ID: ${chatId}\n\nВставьте этот Chat ID в CRM во вкладке «Интеграции» -> Telegram, чтобы получать отчёты дня и уведомления.\n\nЧтобы создать заявку в воронке, напишите:\nPorsche Macan, зоны риска PPF, +79880000000, 95000`
    );
    return { statusCode: 200, body: 'OK' };
  }

  if (allowedChats.length > 0 && !allowedChats.includes(chatId)) {
    await sendTg(botToken, chatId, `Ваш Chat ID: ${chatId}. Добавьте его в настройки CRM для приёма заявок.`);
    return { statusCode: 200, body: 'OK' };
  }

  const phoneRegex = /(\+?\d[\d\s\-()]{9,17}\d)/;
  const phoneMatch = text.match(phoneRegex);
  const clientPhone = phoneMatch ? phoneMatch[1].trim() : '';
  const textNoPhone = phoneMatch ? text.replace(phoneMatch[0], ' ') : text;

  let price = 0;
  const kMatch = textNoPhone.match(/(?:^|[\s,])(\d{2,4})\s*[кk](?=$|[\s,.;:!?₽])/i);
  const rubMatch = textNoPhone.match(/(?:^|[\s,])(\d{1,3}(?:[\s\u00a0]\d{3})+|\d{4,7})\s*(?:₽|р\.?|руб\.?)?(?=$|[\s,.;:!?])/i);
  if (kMatch) {
    price = Number(kMatch[1]) * 1000;
  } else if (rubMatch) {
    const candidate = Number(rubMatch[1].replace(/[\s\u00a0]+/g, ''));
    if (candidate >= 3000 && candidate <= 5000000) price = candidate;
  }

  const rawParts = text.split(',').map((p) => p.trim()).filter(Boolean);
  const carModel = rawParts[0] || textNoPhone.trim().slice(0, 48) || 'Новая заявка';
  const cleanParts = rawParts.slice(1).filter((p) => {
    if (clientPhone && p.includes(clientPhone)) return false;
    if (/^\+?\d[\d\s\-()]{8,}$/.test(p)) return false;
    if (/^\d[\d\s]{2,7}\s*(?:₽|р\.?|руб\.?|к|k)?$/i.test(p)) return false;
    return true;
  });
  const serviceText = cleanParts.join(', ') || 'Полиуретан / уточнить';
  const orderId = 'RD-' + String(Math.floor(1000 + Math.random() * 9000));

  const order = {
    id: orderId,
    studio_brand: 'RD Tuning',
    car_model: carModel,
    car_plate: '',
    car_color: 'Уточнить',
    car_image: 'assets/porsche-cayenne.jpg',
    client_name: msg.from?.first_name ? 'Заявка от ' + msg.from.first_name : 'Заявка из Telegram',
    client_phone: clientPhone,
    services: [serviceText],
    stage: 'new',
    bay_id: null,
    master_name: 'Не назначен',
    price,
    roll_id: 'roll-suntek',
    film_meters: /ppf|пл[её]нк|оклейк|полиурет/i.test(serviceText) ? 14 : 0,
    film_waste_meters: 0,
    film_cost_per_m: 4800,
    consumables_cost: 4000,
    master_pct: 30,
    due_date: 'Уточнить',
    source: 'Telegram Bot',
    notes: 'Принято из Telegram: ' + text,
    defects: {},
  };

  let saved = false;
  if (sbUrl && sbKey) {
    try {
      const resp = await fetch(`${sbUrl}/rest/v1/detailing_orders`, {
        method: 'POST',
        headers: {
          apikey: sbKey,
          Authorization: `Bearer ${sbKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(order),
      });
      saved = resp.ok;
    } catch {}
  }

  await sendTg(
    botToken,
    chatId,
    `Заявка #${orderId} принята в воронку RD Tuning.\nАвто: ${carModel}\nУслуга: ${serviceText}${price ? `\nОриентир: ${price.toLocaleString('ru-RU')} ₽` : ''}\n${saved ? 'Сохранено в Supabase.' : 'Готово (подключите Supabase для облачной синхронизации).'}`
  );
  return { statusCode: 200, body: 'OK' };
}

async function sendTg(token, chatId, text) {
  if (!token || !chatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
  } catch {}
}
