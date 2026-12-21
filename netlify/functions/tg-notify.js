// Netlify Function: Отправка уведомлений в Telegram (токен бота безопасно хранится в Env Vars Netlify)
export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: corsHeaders() };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: corsHeaders(), body: JSON.stringify({ ok: false, error: 'Method Not Allowed' }) };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, headers: corsHeaders(), body: JSON.stringify({ ok: false, error: 'Invalid JSON' }) };
  }

  const token = (body.token || process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = String(body.chatId || process.env.TELEGRAM_CHAT_ID || '').trim();
  const text = String(body.text || '').trim();

  if (!token || !chatId || !text) {
    return {
      statusCode: 400,
      headers: corsHeaders(),
      body: JSON.stringify({ ok: false, error: 'Нужны token, chatId и text (или TELEGRAM_BOT_TOKEN в Netlify Env Vars)' }),
    };
  }

  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    const data = await resp.json();
    return {
      statusCode: resp.ok ? 200 : 400,
      headers: corsHeaders(),
      body: JSON.stringify({ ok: Boolean(data.ok), description: data.description || '' }),
    };
  } catch (e) {
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ ok: false, error: e.message }),
    };
  }
}

function corsHeaders() {
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
}
