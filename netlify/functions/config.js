// Netlify Function: Отдаёт публичные настройки облака (Supabase URL + Anon Key + флаг серверного TG-бота)
// Секретный TELEGRAM_BOT_TOKEN НИКОГДА не отдаётся наружу — он остаётся только на сервере в /api/tg-notify и /api/tg-webhook.
export async function handler() {
  const sbUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const sbKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const tgServerMode = Boolean(process.env.TELEGRAM_BOT_TOKEN);
  const tgChat = (process.env.TELEGRAM_CHAT_ID || '').split(',')[0].trim();

  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify({
      sbUrl,
      sbKey,
      tgServerMode,
      tgChat,
    }),
  };
}
