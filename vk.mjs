// VK community inbox. Credentials and Long Poll keys never go to the browser.
import { randomInt, timingSafeEqual } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const VERSION = '5.199';
const fail = (message, status = 422) => { throw Object.assign(new Error(message), { status }); };
const validId = n => Number.isSafeInteger(Number(n)) && Number(n) > 0;
const same = (a,b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && timingSafeEqual(x,y);
};

export function settings(old = {}, fields = {}) {
  if (fields.forget) return { enabled: false };
  const groupId = String(fields.groupId ?? old.groupId ?? '').trim();
  const mode = fields.mode === 'callback' ? 'callback' : 'poll';
  const keep = old.groupId === groupId ? old : {};
  const cfg = { groupId, mode, enabled: !!fields.enabled, autoLead: (fields.autoLead ?? keep.autoLead) !== false };
  for (const key of ['token', 'secret', 'confirmation']) {
    cfg[key] = String(fields[key] || '').trim() || keep[key] || '';
    if (cfg[key].length > 4096) fail('Слишком длинное значение в настройках ВК.');
  }
  if (cfg.enabled) {
    if (!/^[1-9]\d{0,14}$/.test(groupId) || !cfg.token) fail('Введите числовой ID сообщества и ключ доступа к сообщениям.');
    if (mode === 'callback' && (!cfg.confirmation || cfg.secret.length < 12))
      fail('Укажите строку подтверждения и секрет Callback API длиной от 12 символов.');
  }
  if (keep.mode === mode && keep.token === cfg.token && keep.enabled && cfg.enabled) {
    if (mode === 'poll') cfg.ts = keep.ts;
    else if (keep.secret === cfg.secret && keep.confirmation === cfg.confirmation) cfg.confirmed = keep.confirmed;
  }
  return cfg;
}

export function describe(cfg = {}, allowed, owner, status) {
  const result = { enabled: allowed && !!cfg.enabled };
  if (owner) Object.assign(result, {
    allowed, groupId: cfg.groupId || '', mode: cfg.mode || 'poll', autoLead: cfg.autoLead !== false,
    hasToken: !!cfg.token, hasSecret: !!cfg.secret, hasConfirmation: !!cfg.confirmation,
    status: !result.enabled ? 'Отключено' : cfg.mode === 'callback'
      ? cfg.confirmed ? 'Адрес подтверждён' : 'Ждём подтверждения ВК' : status || 'Подключение…'
  });
  return result;
}

async function json(url, options, timeout=10000) {
  try {
    const response = await fetch(url,{...options, redirect:'error',signal:options.signal || AbortSignal.timeout(timeout)});
    if (response.ok) return await response.json();
  } catch {}
  fail('Нет подтверждения от ВК. Проверьте соединение и историю переписки.',502);
}

async function call(cfg, method, params={}) {
  const body = new URLSearchParams({...params,v:VERSION,access_token:cfg.token});
  const data = await json('https://api.vk.ru/method/' + method,{method:'POST',body});
  if (data?.error) {
    const n = Number(data.error.error_code) || 0;
    const hint = n===15&&method.startsWith('photos.') ? 'Проверьте права ключа на фотографии и сообщения.' : [5,7,15,27,28,917].includes(n) ? 'Проверьте ключ, группу и права на сообщения.'
      : [900,901,902].includes(n) ? 'Клиент ограничил приём сообщений.' :
        n===6 ? 'Слишком частые запросы. Повторите позже.' : 'Проверьте настройки сообщества.';
    fail('ВК, ошибка ' + n + ' (' + method + '). ' + hint);
  }
  if (data?.response == null) fail('ВК не подтвердил операцию.',502);
  return data.response;
}

export async function check(cfg) {
  if (!cfg?.enabled) fail('Сначала сохраните активное подключение.');
  await call(cfg,'groups.getTokenPermissions');
  await call(cfg,'messages.getConversations',{group_id:cfg.groupId,count:1});
  if (cfg.mode === 'poll') {
    await call(cfg,'groups.getLongPollServer',{group_id:cfg.groupId});
    let info;
    try{info=await call(cfg,'groups.getLongPollSettings',{group_id:cfg.groupId});}
    catch(e){if(!String(e.message).includes('ошибка 15'))throw e;return 'Ключ и сервер Long Poll доступны. У ключа нет доступа к чтению настроек: вручную убедитесь, что включено событие «Входящее сообщение».';}
    if (!Number(info.is_enabled ?? info.enabled) || !Number(info.events?.message_new))
      fail('Включите Long Poll API и событие «Входящее сообщение» в группе.');
  }
  return 'Ключ и доступ к сообщениям проверены. Напишите сообществу с личной страницы.';
}

export function checkCallback(cfg, body) {
  if (!cfg?.enabled || cfg.mode !== 'callback') fail('Канал выключен.',404);
  if (String(body?.group_id) !== cfg.groupId || !same(cfg.secret,body?.secret)) fail('Проверьте сообщество и секрет.',403);
}

function photoURL(value) {
  try {
    const u = new URL(value);
    if (u.protocol==='https:' && !u.username && !u.password) return u.href;
  } catch {}
  return '';
}

// One chat per (community, peer). Keep the original message ID for durable deduplication.
export function parseEvent(cfg, event) {
  if (event?.type !== 'message_new' || String(event.group_id)!==cfg.groupId) return null;
  const m = event.object?.message || event.object;
  const peer = Number(m?.peer_id);
  if (!validId(peer) || peer>=2_000_000_000 || Number(m.from_id)!==peer || Number(m.out)) return null;
  const key = validId(m.conversation_message_id) ? 'c'+m.conversation_message_id :
    validId(m.id) ? 'm'+m.id : event.event_id ? 'e'+String(event.event_id).slice(0,100) : '';
  if (!key) return null;
  const chatId='vk-'+cfg.groupId+'-'+peer;
  const attachments=[];
  const lines=[String(m.text||'').trim()];
  for (const a of Array.isArray(m.attachments) ? m.attachments : []) {
    if (a?.type==='photo' && Array.isArray(a.photo?.sizes)) {
      const best = [...a.photo.sizes].filter(s=>photoURL(s?.url)).sort((x,y)=>y.width-x.width)[0];
      if (best) { attachments.push({type:'image',url:photoURL(best.url),name:'Фото ВК'}); continue; }
    }
    if (a?.type==='audio_message') {
      const audio=a.audio_message;
      const url=photoURL(audio?.link_mp3)||photoURL(audio?.link_ogg);
      if(url){attachments.push({type:'audio',url,name:'Голосовое ВК'});continue;}
    }
    const names={audio_message:'Голосовое сообщение',video:'Видео',doc:'Документ',sticker:'Стикер',link:'Ссылка'};
    lines.push('['+(names[a?.type]||'Вложение')+' — откройте ВК]');
  }
  const time = new Date(Number(m.date)*1000);
  return {chatId,peer, groupId:cfg.groupId, message:{
    id:chatId+'-'+key, externalId:String(m.id || ''),dir:'in',attachments,
    text:lines.filter(Boolean).join('\n') || (attachments.length ? '' : '[Сообщение ВК]'),
    at:validId(m.date)&&Number.isFinite(time.getTime()) ? time.toISOString() : new Date().toISOString()
  }};
}

export async function profile(cfg,id) {
  const [user] = await call(cfg,'users.get',{user_ids:id,fields:'photo_100'});
  if (Number(user?.id)!==id) return null;
  const name=[user.first_name,user.last_name].filter(Boolean).join(' ').trim();
  return name ? {name, avatar:photoURL(user.photo_100)} : null;
}

function providerUrl(value) {
  let u;
  try { u=new URL(value); } catch {}
  if (!u || u.protocol!=='https:' || u.username || u.password ||
      !/(^|\.)(vk\.com|vk\.ru|vk\.me|vkuserphoto\.ru|vk-cdn\.net|userapi\.com|vkuseraudio\.net|vkuserlive\.net|vkuserphoto\.com|vkuser\.net|vkuser\.ru)$/.test(u.hostname))
    fail('ВК вернул неизвестный адрес сервера.',502);
  return u;
}

async function upload(cfg,peer,image) {
  if (!image.buffer) fail('Выберите фотографию с устройства или из заказа.');
  const server=await call(cfg,'photos.getMessagesUploadServer',{peer_id:peer});
  const body=new FormData();
  body.append('photo',new Blob([image.buffer],{type:image.mime}),image.filename);
  const {server:id,photo,hash}=await json(providerUrl(server.upload_url),{method:'POST',body},18000);
  if (!id || !photo || !hash || photo==='[]') fail('ВК не принял фотографию. Попробуйте JPEG или PNG.');
  const [p]=await call(cfg,'photos.saveMessagesPhoto',{server:id,photo,hash});
  if (!p?.owner_id || !p?.id) fail('ВК не сохранил фотографию.');
  return 'photo'+p.owner_id+'_'+p.id+(p.access_key?'_'+p.access_key:'');
}

export async function reply(cfg,chat,text,images,randomId) {
  if (!cfg?.enabled || chat.vkGroupId!==cfg.groupId || !validId(chat.externalChatId))
    fail('Подключите исходное сообщество ВК для этого диалога.',409);
  if (text.length>4096) fail('Разделите ответ на сообщения до 4096 символов.');
  const peer=chat.externalChatId, attachments=[];
  for (const image of images) attachments.push(await upload(cfg,peer,image));
  const args={peer_id:peer, random_id:randomId || randomInt(1,2147483647)};
  if (text) args.message=text;
  if (attachments.length) args.attachment=attachments.join(',');
  const id=await call(cfg,'messages.send',args);
  if (!validId(id)) fail('ВК не подтвердил отправку. Проверьте диалог.',502);
  return {live:true,mode:'vk',externalId:String(id)};
}

// One cancellable consumer per server. Only advance after the batch is durably stored.
export function startPolling(cfg,onBatch,onStatus) {
  const controller = new AbortController();
  const {signal}=controller;
  async function run() {
    let server,ts=cfg.ts,delay=1000;
    while (!signal.aborted) {
      try {
        if (!server) {
          server=await call(cfg,'groups.getLongPollServer',{group_id:cfg.groupId});
          ts=ts || server.ts;
          if (!server.key || !ts) fail('Проверьте настройки Long Poll API.');
          if (signal.aborted) break;
          if (!cfg.ts) onBatch([],String(ts));
          onStatus('Long Poll запущен');
        }
        const u=providerUrl(server.server);
        u.search=new URLSearchParams({act:'a_check',key:server.key,ts,wait:25});
        const data=await json(u,{signal:AbortSignal.any([signal,AbortSignal.timeout(35000)])});
        if(signal.aborted) break;
        if(data.failed) {
          if (data.failed===1 && data.ts) {ts=String(data.ts); onBatch([],ts);}
          else {server=null; if(data.failed!==2) ts=null;}
          if(data.failed!==2) onStatus('Есть пропуск событий. Сверьте переписку в ВК.');
          await sleep(1000,null,{signal});
          continue;
        }
        if(!data.ts || !Array.isArray(data.updates)) fail('ВК не вернул события.');
        if (String(data.ts)!==String(cfg.ts) || data.updates.length) onBatch(data.updates,String(data.ts));
        ts=String(data.ts);
        delay=1000;
        onStatus('Long Poll запущен');
        if(!data.updates.length) await sleep(300,null,{signal});
      } catch(error) {
        if(signal.aborted) break;
        server=null;
        onStatus(error.status ? error.message : 'Ошибка обработки ВК. Повторяем подключение.');
        await sleep(delay,null,{signal});
        delay=Math.min(30000,delay*2);
      }
    }
  }
  run().catch(()=>{if(!signal.aborted) onStatus('Перезапустите подключение ВК.')});
  return ()=>controller.abort();
}
