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

  const parts = text.split(',').map((p) => p.trim()).filter(Boolean);
  const phoneMatch = text.match(/(\+?\d[\d\s\-()]{9,16}\d)/);
  const priceMatch = text.match(/(\d{2,3}[\s]?\d{3})\b/);

  const carModel = parts[0] || text.slice(0, 48);
  const serviceText = parts[1] || 'Полиуретан / уточнить';
  const clientPhone = phoneMatch ? phoneMatch[1].trim() : '';
  const price = priceMatch ? Number(priceMatch[1].replace(/\s+/g, '')) : 0;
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
