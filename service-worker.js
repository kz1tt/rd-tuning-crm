// Installable online-first CRM. Do not cache authenticated pages, API responses, or customer data.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||req.mode!=='navigate'||new URL(req.url).origin!==self.location.origin)return;
  const path=new URL(req.url).pathname;
  if(path!=='/'&&path!=='/index.html')return;
  event.respondWith(fetch(req,{cache:'no-store'}).catch(()=>new Response('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Нет связи | LSK Detailing</title><body style="background:#101216;color:#eee;font:16px system-ui;padding:28px"><h1>Нет подключения</h1><p>Для безопасной работы с клиентами и чатами CRM нужен интернет.</p><a style="display:inline-block;padding:12px 16px;border-radius:8px;background:#d94151;color:white;text-decoration:none" href="/">Повторить подключение</a></body></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
