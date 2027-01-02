(() => {
  'use strict';

  const CHANNEL_META = {
    vk: {label:L.text('ВКонтакте'), badgeClass:'ch-vk',note:L.text('Сообщения сообщества')},
    avito: { label: L.text('Авито'), badgeClass: 'ch-avito', note: L.text('Авито Messenger API') },
    max: { label: 'MAX', badgeClass: 'ch-max', note: 'MAX Business Bot API' },
    whatsapp: { label: 'WhatsApp', badgeClass: 'ch-wa', note: 'WhatsApp Business API' },
  };

  const WABA_TEMPLATES = [
    { id: 'ready', label: L.text('Авто готов к выдаче'), text: L.text('Здравствуйте! Работы по вашему автомобилю завершены, контроль качества пройден. Подскажите, в какое время вам удобно забрать машину?') },
    { id: 'remind', label: L.text('Напоминание о записи'), text: L.text('Добрый день! Напоминаем о записи в нашу детейлинг-студию. Бокс зарезервирован за вами: ждём вас!') },
    { id: 'bonus', label: L.text('Бонусы начислены'), text: L.text('Здравствуйте! На ваш бонусный счёт студии начислен кэшбэк за последний визит. Бонусами можно оплатить следующий визит или мойку.') },
  ];

  const QUICK_REPLIES = [
    L.text('Есть свободное окно в боксе на завтра в 10:00.'),
    L.text('Стоимость зон риска PPF: от 85 000 ₽, полная оклейка: от 240 000 ₽.'),
    L.text('Записал вас! Пришлите, пожалуйста, марку, год и удобное время.'),
    L.text('Передал мастеру, фотоотчёт отправим сразу после осмотра.'),
  ];

  const ops = {
    loaded: false,
    sessionUser: null,
    security: { requireLogin: false, backupNote: '', lastBackupAt: '' },
    staff: [],
    integrations: { avito: {}, max: {}, megafon: {}, whatsapp: {} },
    loyalty: { rules: { enabled: true, cashbackPct: 5, maxRedeemPct: 25, welcomeBonus: 1000, expireDays: 180, minOrderSum: 5000, autoCreditOnReady: true }, balances: {}, creditedOrderIds: [], ledger: [] },
    chats: [], // At most 100 active summaries; the archive stays on the server.
    inboxMeta:{inboxCount:0,archivedCount:0,unreadCount:0}, listPage:null, thread:null, threadTotal:0,threadNext:null,threadError:'',
    calls: [],
    auditLogs: [],
    autoLeads: [],
    activeInboxTab: 'chats', // 'chats' | 'calls'
    chatFilter: 'all', // 'all' | 'avito' | 'max' | 'whatsapp'
    callFilter: 'all', // 'all' | 'in' | 'out' | 'missed'
    callArchive:false, callPage:0, callSearch:'',
    activeChatId: '',
    mobileThreadOpen: false,
    selectedWabaTpl: 'ready',
    pendingPhotos: [], // [{ dataUrl?, url?, name }]
    draftText: '',
    chatSearch: '',
    unreadOnly: false,
    waitingOnly:false, archivedOnly:false, remindersOnly:false, archivePage:0,
    kpOpen: false,
    kpClassId: 'suv',
    kpSelected: new Set(['ppf_risk']),
    kpChatId: '',
    sidePanelOpen: false,
    sideTab: 'deal', // 'deal' | 'calc'
    editingStaffId: '',
    rev: 0,
    incomingCall: null,
    lastNotifiedCallId: '',
    blockedInfo: null,
  };

  function playSoftPing() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(980, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.24);
    } catch {}
  }

  function renderIncomingCallBanner() {
    const ic = ops.incomingCall;
    let el = document.getElementById('incoming-call-banner');
    if (!ic) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'incoming-call-banner';
      el.className = 'incoming-call-banner';
      document.body.appendChild(el);
    }
    el.innerHTML = L.ui`
      <div class="icb-top">
        <span class="icb-dot"></span>
        <strong>Входящий звонок МегаФон ВАТС</strong>
        <span class="mono icb-ext">доб. ${esc(ic.ext || '101')}</span>
      </div>
      <div class="icb-client">${esc(L.display(ic.clientName || L.text('Клиент')))} · <span class="mono">${esc(ic.phone)}</span></div>
      <div class="icb-car">${esc(ic.carHint || L.text('Новый вызов'))}</div>
      <div class="icb-actions">
        ${ic.orderId
          ? L.ui`<button type="button" class="btn btn-primary btn-xs" id="btn-icb-open-ord">Открыть заказ #${esc(ic.orderId)}</button>`
          : L.ui`<button type="button" class="btn btn-primary btn-xs" id="btn-icb-to-ord">+ Создать заказ</button>`}
        <button type="button" class="btn btn-ghost btn-xs" id="btn-icb-close">Скрыть</button>
      </div>
    `;
    const openOrd = el.querySelector('#btn-icb-open-ord');
    if (openOrd) {
      openOrd.onclick = () => {
        ops.dismissedCallId = ic.id;
        B().openOrderDrawer?.(ic.orderId);
        ops.incomingCall = null;
        renderIncomingCallBanner();
      };
    }
    const toOrd = el.querySelector('#btn-icb-to-ord');
    if (toOrd) {
      toOrd.onclick = () => {
        ops.dismissedCallId = ic.id;
        const ord = B().createOrderFromChannel?.({
          carModel: ic.carHint && ic.carHint !== 'Новый вызов' ? ic.carHint : L.text('Входящий звонок'),
          clientName: ic.clientName || L.text('Клиент'),
          clientPhone: ic.phone,
          services: [L.text('Уточнить по звонку')],
          price: 0,
          source: 'МегаФон ВАТС',
          notes: `Входящий звонок ${ic.phone}`,
        });
        ops.incomingCall = null;
        renderIncomingCallBanner();
        if (ord) B().openOrderDrawer?.(ord.id);
      };
    }
    const cls = el.querySelector('#btn-icb-close');
    if (cls) {
      cls.onclick = () => {
        ops.dismissedCallId = ic.id;
        ops.incomingCall = null;
        renderIncomingCallBanner();
      };
    }
  }

  function compressImageFile(file) {
    return new Promise((resolve) => {
      if (!file || !String(file.type || '').startsWith('image/')) return resolve(null);
      const reader = new FileReader();
      reader.onerror = () => resolve(null);
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve({ dataUrl: String(reader.result || ''), name: file.name || L.text('Фото') });
        img.onload = () => {
          const maxSide = 1400;
          const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve({ dataUrl: c.toDataURL('image/jpeg', 0.82), name: file.name || L.text('Фото') });
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  async function queueChatPhotoFiles(fileList) {
    const files = [...(fileList || [])].filter((f) => f && String(f.type || '').startsWith('image/'));
    if (!files.length) return;
    const slots = Math.max(0, 4 - ops.pendingPhotos.length);
    if (!slots) {
      toast(L.text('Можно прикрепить до 4 фото за одно сообщение'));
      return;
    }
    const inp = document.getElementById('chat-reply-input');
    if (inp) ops.draftText = inp.value;
    for (const f of files.slice(0, slots)) {
      const compressed = await compressImageFile(f);
      if (compressed?.dataUrl) ops.pendingPhotos.push(compressed);
    }
    renderInbox();
    const newInp = document.getElementById('chat-reply-input');
    if (newInp) newInp.focus();
  }

  function openChatLightbox(url, caption = '') {
    let lb = document.getElementById('chat-photo-lightbox');
    if (!lb) {
      lb = document.createElement('div');
      lb.id = 'chat-photo-lightbox';
      lb.className = 'chat-lightbox';
      lb.innerHTML = L.ui`
        <div class="chat-lb-inner">
          <div class="chat-lb-bar">
            <span class="chat-lb-cap" id="chat-lb-cap"></span>
            <div style="display:flex;gap:8px;align-items:center;">
              <a class="btn btn-ghost btn-sm" id="chat-lb-open" target="_blank" rel="noopener">Оригинал ↗</a>
              <button type="button" class="btn btn-ghost btn-sm" id="chat-lb-close">Закрыть</button>
            </div>
          </div>
          <img id="chat-lb-img" alt="" />
        </div>
      `;
      document.body.appendChild(lb);
      lb.onclick = (e) => {
        if (e.target === lb || e.target.id === 'chat-lb-close') lb.classList.remove('open');
      };
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') lb.classList.remove('open');
      });
    }
    lb.querySelector('#chat-lb-img').src = url;
    lb.querySelector('#chat-lb-open').href = url;
    lb.querySelector('#chat-lb-cap').textContent = caption || L.text('Фото из переписки');
    lb.classList.add('open');
  }

  const B = () => window.CRM_BRIDGE || {};
  const esc = (s) => (B().esc ? B().esc(s) : String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const rub = (n) => (B().rub ? B().rub(n) : L.ui`${Math.round(Number(n) || 0).toLocaleString(L.locale)} ₽`);
  const toast = (m, undoFn) => (B().toast ? B().toast(m, undoFn) : null);

  function chatOrderNumber(id) {
    const order=B().getOrders?.().find(o=>o.id===id);
    return order?B().displayNumber(order):'…';
  }

  function normPhone(p) {
    return String(p || '').replace(/\D/g, '').replace(/^8(\d{10})$/, '7$1');
  }

  function fmtTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      const now = new Date();
      const sameDay = d.toDateString() === now.toDateString();
      if (sameDay) return d.toLocaleTimeString(L.locale, { hour: '2-digit', minute: '2-digit' });
      return d.toLocaleDateString(L.locale, { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString(L.locale, { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  function fmtDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function getActiveStaffActor() {
    const role = B().getRole ? B().getRole() : 'owner';
    if (ops.sessionUser) {
      const live = ops.staff.find((u) => u.id === ops.sessionUser.id);
      if (live) return live;
    }
    if (role === 'manager') {
      const id = B().getActiveManagerId ? B().getActiveManagerId() : 'st-mgr-1';
      return ops.staff.find((u) => u.id === id) || ops.staff.find((u) => u.role === 'manager') || null;
    }
    if (role === 'master') {
      return ops.staff.find((u) => u.role === 'master') || null;
    }
    return ops.staff.find((u) => u.role === 'owner') || null;
  }

  function buildHeaders(extra = {}) {
    const h = { ...extra };
    const role = B().getRole ? B().getRole() : 'owner';
    if (role === 'manager') {
      const mgrId = B().getActiveManagerId ? B().getActiveManagerId() : '';
      if (mgrId) h['X-CRM-Staff-Id'] = mgrId;
    } else if (role === 'master') {
      const mst = ops.staff.find((u) => u.role === 'master'&&u.name===B().getMaster?.());
      if (mst) h['X-CRM-Staff-Id'] = mst.id;
    } else {
      const own = ops.staff.find((u) => u.role === 'owner');
      if (own) h['X-CRM-Staff-Id'] = own.id;
    }
    return h;
  }

  async function apiJson(url, options = {}) {
    const headers = buildHeaders(options.headers || {});
    if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    let resp;
    try{resp=await fetch(url,{...options,headers,cache:'no-store'})}
    catch{return {ok:false,status:503,data:{error:L.text('Нет связи с сервером')}}}
    let data = {};
    try { data = await resp.json(); } catch {}
    if (resp.status === 403 && data.blocked) {
      showBlockedOverlay(data.error || L.text('Доступ заблокирован владельцем студии'));
      return { ok: false, blocked: true, status: 403, data };
    }
    if (resp.status === 401 && data.authRequired) {
      if(ops.sessionUser){ops.sessionUser=null;location.reload()}
      ops.security.requireLogin = true;
      CrmSync.reset();
      ops.sessionUser = null;
      openAuthModal(true);
      return { ok: false, authRequired: true, status: 401, data };
    }
    return { ok: resp.ok, status: resp.status, data };
  }

  function applySessionRoleLock() {
    if (ops.sessionUser) {
      const targetRole = ops.sessionUser.role;
      const curRole = B().getRole ? B().getRole() : 'owner';
      if (curRole !== targetRole || targetRole==='master'&&B().getMaster?.()!==ops.sessionUser.name) {
        if(targetRole==='owner')B().setRole?.('owner');
        else if (targetRole === 'manager') B().setRole?.('manager', { managerId: ops.sessionUser.id });
        else if (targetRole === 'master') B().setRole?.('master', { masterName: ops.sessionUser.name });
      }
      B().setSessionLock?.(true);
    } else {
      B().setSessionLock?.(false);
    }
  }

  function showBlockedOverlay(msg) {
    ops.blockedInfo = msg;
    const ov = document.getElementById('blocked-overlay');
    const txt = document.getElementById('blocked-overlay-msg');
    if (txt && msg) txt.textContent = msg + L.text('. Чаты, звонки и база клиентов отключены мгновенно.');
    if (ov) ov.hidden = false;
  }

  function hideBlockedOverlay() {
    ops.blockedInfo = null;
    const ov = document.getElementById('blocked-overlay');
    if (ov) ov.hidden = true;
  }

  function checkCurrentRoleBlocked() {
    const role = B().getRole ? B().getRole() : 'owner';
    if (role === 'manager') {
      const mgrId = B().getActiveManagerId ? B().getActiveManagerId() : '';
      const u = ops.staff.find((x) => x.id === mgrId);
      if (u && !u.active) {
        showBlockedOverlay(L.ui`Доступ сотрудника «${L.staffName(u.name)}» заблокирован владельцем студии`);
        return true;
      }
    }
    hideBlockedOverlay();
    return false;
  }

  function findClientBalance(phone, name) {
    const balances = ops.loyalty?.balances || {};
    const pKey = normPhone(phone);
    if (pKey && balances[pKey]) return { key: pKey, ...balances[pKey] };
    const lowName = String(name || '').trim().toLowerCase();
    return { key: pKey || lowName, name: name || L.text('Клиент'), phone: phone || '', balance: 0, totalEarned: 0, totalSpent: 0 };
  }

  function wabaTemplates(){return document.body.dataset.demo==='true'?WABA_TEMPLATES:(ops.integrations?.whatsapp?.templates||[]).map(t=>({...t,label:t.name+' · '+t.language}));}
  function getWabaState(chat) {
    if(chat.channel==='whatsapp'&&ops.inboxMeta.demoPreview&&chat.demoSample)return {isWaba:true,open:true,label:L.text('Без отправки')};
    if (!chat || chat.channel !== 'whatsapp') return { isWaba: false, open: true, label: '' };
    if (!(Date.parse(chat.wabaWindowUntil)>Date.now())) return {isWaba:true,open:false,label:L.text('Окно 24ч закрыто · нужен шаблон WABA')};
    const diffMs = new Date(chat.wabaWindowUntil).getTime() - Date.now();
    if (diffMs <= 0) {
      return { isWaba: true, open: false, label: L.text('Окно 24ч закрыто · нужен шаблон WABA') };
    }
    const hrs = Math.max(1, Math.round(diffMs / 3_600_000));
    return { isWaba: true, open: true, label: L.ui`Окно 24ч открыто · осталось ~${hrs} ч` };
  }

  function syncManagerDropdown() {
    const sel = document.getElementById('active-manager-select');
    if (!sel || !ops.staff.length) return;
    const managers = ops.staff.filter((u) => u.role === 'manager');
    if (!managers.length) return;
    const curVal = B().getActiveManagerId ? B().getActiveManagerId() : sel.value;
    sel.innerHTML = managers.map((m) => (
      L.ui`<option value="${esc(m.id)}">Менеджер: ${esc(L.staffName(m.name))}${m.active ? '' : L.text(' (Заблокирован)')}</option>`
    )).join('');
    if (managers.some((m) => m.id === curVal)) sel.value = curVal;
  }

  function syncBadges() {
    const unreadChats = ops.inboxMeta.unreadCount ?? ops.chats.reduce((s, c) => s + (Number(c.unread) || 0), 0);
    const missedCalls = ops.calls.filter((c) => c.status === 'missed').length;
    const inboxTotal = unreadChats + missedCalls;

    const navInb = document.getElementById('nav-count-inbox');
    if (navInb) {
      navInb.textContent = inboxTotal;
      navInb.style.display = inboxTotal > 0 ? '' : '';
    }
    const mobInb = document.getElementById('mob-count-inbox');
    if (mobInb) {
      mobInb.textContent = inboxTotal;
      mobInb.style.display = inboxTotal > 0 ? '' : 'none';
    }
    const tabChats = document.getElementById('inbox-tab-chats-cnt');
    if (tabChats) {tabChats.textContent=String(unreadChats);tabChats.hidden=!unreadChats;}
    const tabCalls = document.getElementById('inbox-tab-calls-cnt');
    if (tabCalls) {tabCalls.textContent=String(missedCalls);tabCalls.hidden=!missedCalls;}

    const secBadge = document.getElementById('nav-sec-badge');
    if (secBadge) {
      const activeCnt = ops.staff.filter((u) => u.active).length;
      secBadge.textContent = `${activeCnt}/${ops.staff.length}`;
    }

    const authBtn = document.getElementById('btn-open-auth-modal');
    if (authBtn) {
      authBtn.textContent = ops.sessionUser ? L.ui`Аккаунт: ${L.staffName(ops.sessionUser.name).split(' ')[0]}` : L.text('Вход по логину');
    }

    if (B().renderBrand) B().renderBrand();
  }

  function getConnectedApiCount() {
    const it = ops.integrations || {};
    return [it.vk?.enabled, it.avito?.enabled, it.max?.enabled, it.megafon?.enabled, it.whatsapp?.enabled].filter(Boolean).length;
  }

  async function refreshBootstrap({ silent = true, poll = false } = {}) {
    if (!window.location.protocol.startsWith('http')) return false;
    const url = poll && ops.rev ? `/api/ops/bootstrap?rev=${ops.rev}` : '/api/ops/bootstrap';
    const res = await apiJson(url, poll && typeof AbortSignal.timeout==='function' ? {signal:AbortSignal.timeout(10000)} : {});
    if (res.blocked || res.authRequired) return false;
    if (!res.ok || !res.data?.ok) {
      CrmSync.offline();
      if (!silent) toast(res.data?.error || L.text('Не удалось загрузить серверный модуль'));
      return false;
    }
    const d = res.data;
    if(d.unchanged){if(Array.isArray(d.dueReminders))ops.inboxMeta.dueReminders=d.dueReminders;return true;}
    if(poll&&d.rev&&d.rev<ops.rev)return true;

    const prevUnread = ops.inboxMeta.unreadCount ?? 0;
    const activeEl = document.activeElement;
    const wasInReply = activeEl && activeEl.id === 'chat-reply-input';
    const wasInSearch = activeEl && activeEl.id === 'chat-search-input';
    if (wasInReply) ops.draftText = activeEl.value;
    if (wasInSearch) ops.chatSearch = activeEl.value;

    ops.loaded = true;
    ops.rev = d.rev || ops.rev;
    ops.sessionUser = d.sessionUser || null;
    ops.security = d.security || ops.security;
    ops.staff = Array.isArray(d.staff) ? d.staff : [];
    ops.integrations = d.integrations || ops.integrations;
    ops.loyalty = d.loyalty || ops.loyalty;
    const previousInstance=ops.inboxMeta.instanceId,previousUser=ops.inboxMeta.userId;
    if((previousInstance&&previousInstance!==d.instanceId)||(previousUser!==undefined&&previousUser!==(d.sessionUser?.id||''))){
      ops.thread=null;ops.threadTotal=0;ops.threadNext=null;ops.listPage=null;ops.activeChatId='';ops.mobileThreadOpen=false;ops.pendingPhotos=[];ops.draftText='';listSequence++;threadSequence++;
    }
    ops.chats = Array.isArray(d.chats) ? d.chats : [];
    ops.inboxMeta={...d,instanceId:d.instanceId,userId:d.sessionUser?.id||'',chats:undefined,loyalty:undefined,calls:undefined,auditLogs:undefined,autoLeads:undefined,staff:undefined,integrations:undefined,unreadCount:d.unreadCount??ops.chats.reduce((n,c)=>n+(Number(c.unread)||0),0)};
    ops.calls = Array.isArray(d.calls) ? d.calls : [];
    ops.auditLogs = Array.isArray(d.auditLogs) ? d.auditLogs : [];
    ops.incomingCall = (d.incomingCall && d.incomingCall.id !== ops.dismissedCallId) ? d.incomingCall : null;
    B().setTeam?.(ops.staff,d.demo);

    syncManagerDropdown();
    syncBadges();
    applySessionRoleLock();
    checkCurrentRoleBlocked();
    renderIncomingCallBanner();

    if (poll) {
      const nextUnread = ops.inboxMeta.unreadCount ?? 0;
      if (nextUnread > prevUnread) {
        playSoftPing();
        toast(L.text('Новое входящее сообщение в чатах'));
      }
      if (ops.incomingCall && ops.incomingCall.id !== ops.lastNotifiedCallId) {
        ops.lastNotifiedCallId = ops.incomingCall.id;
        playSoftPing();
      }
    }

    if (ops.security.requireLogin && !ops.sessionUser) {
      openAuthModal(true);
    }

    await CrmSync.connect(d);
    if(!poll && d.sessionUser?.role==='owner' && location.hash==='#vk'){
      history.replaceState(null,'',location.pathname+location.search);
      WorkUI.expandVk();
      B().switchView('integrations');
    }
    if(B().getActiveView?.()==='inbox'&&ops.activeInboxTab==='chats'){
      if(remoteListRequired())void fetchChatList(true);
      if(ops.activeChatId&&ops.thread?.id===ops.activeChatId&&(ops.mobileThreadOpen||window.innerWidth>875))void fetchThread(ops.activeChatId,{refresh:true});
    }
    if(poll && B().getActiveView?.()==='integrations'){
      const status=document.getElementById('vk-status');
      if(status)status.textContent=L.text(ops.integrations.vk?.status)||L.text('Не подключено');
    }else if(!poll || !activeEl?.closest?.('#side-create-deal-form, #view-security form'))renderCurrentViewIfOps();

    if (wasInReply) {
      const inp = document.getElementById('chat-reply-input');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    } else if (wasInSearch) {
      const inp = document.getElementById('chat-search-input');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }
    return true;
  }

  function renderCurrentViewIfOps() {
    const v = B().getActiveView ? B().getActiveView() : 'pipeline';
    if (v === 'inbox') renderInbox();
    if(v==='analytics')renderManagerStats();
    if (v === 'clients') { renderLoyaltyPanel(); enhanceClientCards(); }
    if (v === 'security') renderSecurityView();
    if (v === 'integrations') renderOpsIntegrations();
  }

  // ── 1. OMNICHANNEL INBOX (AVITO / MAX / WHATSAPP) & MEGAFON VATS ───────────
  function fitMobileChat(){
    if(window.innerWidth>875||document.body?.dataset.activeView!=='inbox'||!ops.mobileThreadOpen||ops.activeInboxTab!=='chats')return;
    const panel=document.querySelector('.inbox-split.is-thread-open .inbox-thread-panel');
    if(!panel)return;
    const viewport=window.visualViewport;
    const bottom=(viewport?.offsetTop||0)+(viewport?.height||window.innerHeight);
    const dock=document.getElementById('mobile-tabbar');
    const dockTop=dock?.getBoundingClientRect().top;
    const limit=dockTop>0&&dockTop<bottom?dockTop-8:bottom-8;
    const top=Math.max(viewport?.offsetTop||0,panel.getBoundingClientRect().top);
    panel.style.setProperty('--mobile-chat-height',Math.max(180,Math.floor(limit-top))+'px');
  }
  function renderInbox() {
    const chatsPane = document.getElementById('inbox-chats-pane');
    const callsPane = document.getElementById('inbox-calls-pane');
    if (!chatsPane || !callsPane) return;
    const previewOwner=document.getElementById('btn-manager-preview-owner');
    if(previewOwner)previewOwner.hidden=!!ops.sessionUser||document.body.dataset.demo!=='true';

    document.querySelectorAll('#inbox-mode-tabs [data-inbox-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.inboxTab === ops.activeInboxTab);
    });

    chatsPane.hidden = ops.activeInboxTab !== 'chats';
    callsPane.hidden = ops.activeInboxTab !== 'calls';

    if (ops.activeInboxTab === 'chats') renderChatsPane(chatsPane);
    else renderCallsPane(callsPane);
  }

  function getCalcCatalogSafe() {
    return B().getCalcCatalog?.() || {
      classes: [
        { id: 'sedan', label: L.text('Седан / Купе'), mult: 1.0 },
        { id: 'suv', label: L.text('Кроссовер'), mult: 1.18 },
        { id: 'big', label: L.text('Внедорожник'), mult: 1.32 },
        { id: 'sport', label: L.text('Премиум / Спорт'), mult: 1.25 },
      ],
      services: [
        { id: 'ppf_risk', title: L.text('Зоны риска (PPF)'), base: 85000, days: 1 },
        { id: 'ppf_full', title: L.text('Полная оклейка PPF'), base: 235000, days: 4 },
        { id: 'polish', title: L.text('Восстановительная полировка'), base: 34000, days: 1 },
        { id: 'ceramic', title: L.text('Керамика 9H (2 слоя)'), base: 38000, days: 1 },
        { id: 'windshield', title: L.text('Броня лобового стекла'), base: 22000, days: 0.5 },
        { id: 'shumka', title: L.text('Шумоизоляция салона'), base: 54000, days: 2 },
      ],
    };
  }

  function guessClassForCar(carStr) {
    const s = String(carStr || '').toLowerCase();
    if (/g63|гелик|l9|l7|range|land|x7|gls|escalade|tank|lc|cruiser|tahoe/.test(s)) return 'big';
    if (/x5|x6|cayenne|macan|q7|q8|gle|touareg|sorento|rx|nx/.test(s)) return 'suv';
    if (/911|amg|m4|m3|m5|rs6|rs7|zeekr|taycan|panamera|gt/.test(s)) return 'sport';
    return 'sedan';
  }

  // Incoming messages are kept verbatim. Only translate the built-in sample conversations.
  function messageText(m) {
    return document.body.dataset.demo==='true' && /-msg-\d+$/.test(m.id) ? L.display(m.text) : m.text;
  }

  function buildInlineKpForChat(chat) {
    const catalog = getCalcCatalogSafe();
    const cl = catalog.classes.find((c) => c.id === ops.kpClassId) || catalog.classes[0];
    const {picked,total,days,meters} = Studio.quote(catalog.services.filter(s=>ops.kpSelected.has(s.id)),cl.mult);
    const firstName = (chat?.clientName || L.text('Добрый день')).split(' ')[0];
    const carName = chat?.carHint || L.text('вашего автомобиля');
    const brand = L.display(B().getBrand?.() || 'Детейлинг');
    const lines = picked.map((p, i) => `${i + 1}. ${L.text(p.title)}: ${rub(p.price)}`);
    const text = [
      L.ui`${firstName}, подготовили расчёт для ${carName} в ${brand}:`,
      '',
      ...(lines.length ? lines : [L.text('• Выберите услуги для расчёта')]),
      '',
      L.ui`Итого: ${rub(total)}`,
      L.english ? `Estimated time: ${days} ${days===1?'day':'days'}` : `Ориентировочный срок: ${days} дн.`,
      L.text('В стоимость входит приёмка с картой осмотра ЛКП, фотоотчёт по этапам и контрольный осмотр через 14 дней.'),
      '',
      L.text('Подсказать ближайший свободный бокс?'),
    ].join('\n');
    return { catalog, cl, picked, total, days, meters, text };
  }

  function waitingSince(c){
    if(Object.hasOwn(c,'waitingSince')){const ms=Date.parse(c.waitingSince);return Number.isFinite(ms)?ms:null;}
    let first=null;
    for(const m of [...(c.messages||[])].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))){
      if(m.dir==='in'&&!['system','deleted'].includes(m.providerType)){if(first===null)first=Date.parse(m.at);}
      else if(m.dir==='out'&&m.status!=='failed')first=null;
    }
    return Number.isFinite(first)?first:null;
  }
  const reminderNotified=new Set();
  function updateChatClock(){
    for(const el of document.querySelectorAll('[data-wait-since]')){const ms=Number(el.dataset.waitSince);el.textContent=L.text('Ждёт ')+waitLabel(ms);el.title=L.text('Клиент ждёт ответа');el.classList.toggle('is-late',Date.now()-ms>15*60000);}
    for(const el of document.querySelectorAll('[data-remind-at]'))el.classList.toggle('is-due',Number(el.dataset.remindAt)<=Date.now());
    if(!document.hidden)for(const chat of [...ops.chats,...(ops.inboxMeta.dueReminders||[])]){
      const key=chat.id+'|'+chat.remindAt;
      if(chat.remindAt&&Date.parse(chat.remindAt)<=Date.now()&&!reminderNotified.has(key)){
        reminderNotified.add(key);toast(L.text('Напоминание: ')+L.display(chat.clientName));
      }
    }
  }
  function waitLabel(ms){const mins=Math.max(0,Math.floor((Date.now()-ms)/60000));return mins<1?L.text('только что'):mins<60?mins+L.text(' мин'):mins<1440?Math.floor(mins/60)+L.text(' ч'):Math.floor(mins/1440)+L.text(' дн.');}
  function phoneMarkup(value){
    const text=String(value||'');let out='',last=0;
    for(const m of text.matchAll(/(?:\+?[78][\s(.-]*\d{3}[\s).–-]*\d{3}[\s.–-]*\d{2}[\s.–-]*\d{2}|(?<!\d)9\d{9})(?!\d)/g)){
      out+=esc(L.display(text.slice(last,m.index)))+'<button type="button" class="inline-phone" data-chat-phone="'+esc(L.display(m[0]))+'">'+esc(L.display(m[0]))+'</button>';last=m.index+m[0].length;
    }
    return out+esc(L.display(text.slice(last)));
  }
  async function chatWorkflow(chat,patch){
    const r=await apiJson('/api/ops/chats/'+encodeURIComponent(chat.id)+'/workflow',{method:'PATCH',body:JSON.stringify(patch)});
    if(!r.ok){toast(r.data?.error||L.text('Не удалось сохранить'));return false;}
    patchChatSummary(chat.id,r.data.chat);syncBadges();renderInbox();await refreshBootstrap();return true;
  }
  let listSequence=0,threadSequence=0,listInFlight='',threadInFlight='',listSearchTimer;
  const listScope=()=>ops.archivedOnly?'archive':ops.remindersOnly?'reminders':ops.waitingOnly?'waiting':ops.unreadOnly?'unread':'active';
  const remoteListRequired=()=>listScope()!=='active'||ops.chatFilter!=='all'||Boolean(ops.chatSearch.trim());
  const listKey=()=>JSON.stringify([listScope(),ops.chatFilter,ops.chatSearch.trim(),ops.archivePage]);
  function findChat(id){return ops.thread?.id===id?ops.thread:ops.listPage?.chats?.find(c=>c.id===id)||ops.chats.find(c=>c.id===id);}
  function allShownChats(){return [...new Map([...ops.chats,...(ops.listPage?.chats||[]),...(ops.thread?[ops.thread]:[])].map(c=>[c.id,c])).values()];}
  function patchChatSummary(id,patch){
    if(!patch)return;
    const {messages,...meta}=patch;
    for(const c of [...ops.chats,...(ops.listPage?.chats||[]),...(ops.thread?[ops.thread]:[])])if(c.id===id)Object.assign(c,meta);
  }
  async function fetchChatList(force=false){
    if(!remoteListRequired()){ops.listPage=null;return;}
    const key=listKey();
    if(listInFlight===key||(!force&&ops.listPage?.key===key))return;
    const seq=++listSequence;listInFlight=key;
    const p=new URLSearchParams({scope:listScope()==='active'&&ops.chatSearch.trim()?'all':listScope(),channel:ops.chatFilter,q:ops.chatSearch.trim(),offset:String(ops.archivePage*50),limit:'50'});
    const res=await apiJson('/api/ops/chats/list?'+p,{signal:AbortSignal.timeout(10000)});
    if(seq!==listSequence)return;listInFlight='';
    if(key!==listKey()||!remoteListRequired())return;
    if(!res.ok){ops.listPage={key,chats:[],total:0,error:res.data?.error||L.text('Не удалось загрузить список')};}
    else {
      const total=Number(res.data.total)||0;
      if(ops.archivePage>0&&ops.archivePage*50>=total){ops.archivePage=Math.max(0,Math.ceil(total/50)-1);void fetchChatList(true);return;}
      ops.listPage={key,chats:res.data.chats||[],total,error:''};
    }
    if(B().getActiveView?.()==='inbox'&&ops.activeInboxTab==='chats')renderInbox();
  }
  async function fetchThread(id,{older=false,refresh=false}={}){
    if(!id||threadInFlight===id||ops.activeChatId!==id)return;
    if(older&&ops.threadNext==null)return;
    const seq=++threadSequence,previous=ops.thread?.id===id?ops.thread:null;
    const offset=older?ops.threadNext:0;
    threadInFlight=id;
    const res=await apiJson('/api/ops/chats/'+encodeURIComponent(id)+'/thread?offset='+offset+'&limit=50',{signal:AbortSignal.timeout(10000)});
    if(seq!==threadSequence)return;threadInFlight='';
    if(ops.activeChatId!==id)return;
    if(!res.ok){ops.threadError=res.data?.error||L.text('Не удалось загрузить переписку');renderInbox();if(previous)toast(ops.threadError);return;}
    const chat=res.data.chat;
    const latest=Array.isArray(chat.messages)?chat.messages:[];
    const combined=(older||refresh)&&previous?[...previous.messages,...latest]:latest;
    const messages=[...new Map(combined.map(m=>[m.id||m.externalId,m])).values()].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
    if(previous?.sendError)chat.sendError=previous.sendError;
    const total=Number(res.data.total)||0;
    const next=older||refresh?(messages.length<total?messages.length:null):res.data.nextOffset??null;
    const currentScroll=document.getElementById('chat-messages-scroll'),oldHeight=currentScroll?.scrollHeight||0,oldTop=currentScroll?.scrollTop||0;
    ops.thread={...chat,messages};ops.threadTotal=total;ops.threadNext=next;ops.threadError='';
    patchChatSummary(id,chat);
    if(!refresh||!previous||!Studio.eq(previous,ops.thread))renderInbox();
    if(older){const sc=document.getElementById('chat-messages-scroll');if(sc)sc.scrollTop=oldTop+Math.max(0,sc.scrollHeight-oldHeight);}
  }
  function changeList(){
    ops.archivePage=0;ops.mobileThreadOpen=false;ops.activeChatId='';ops.thread=null;ops.threadTotal=0;ops.threadNext=null;ops.threadError='';
    listSequence++;threadSequence++;listInFlight='';threadInFlight='';ops.listPage=null;
    renderInbox();
  }
  function selectChat(id){
    if(ops.activeChatId!==id){
      ops.pendingPhotos=[];ops.draftText='';ops.thread=null;ops.threadTotal=0;ops.threadNext=null;ops.threadError='';threadSequence++;threadInFlight='';
    }
    ops.activeChatId=id;ops.mobileThreadOpen=true;
    if(window.innerWidth<=875)window.scrollTo({top:0,behavior:'instant'});
    renderInbox();
    void fetchThread(id);
    const ch=findChat(id);
    if(ch?.unread>0)void apiJson('/api/ops/chats/'+encodeURIComponent(id)+'/read',{method:'POST'}).then(read=>{
      if(read.ok){const old=Number(ch.unread)||0;patchChatSummary(id,{unread:0});ops.inboxMeta.unreadCount=Math.max(0,ops.inboxMeta.unreadCount-old);syncBadges();void refreshBootstrap();}
      else toast(read.data?.error||L.text('Не удалось отметить прочитанным'));
    });
  }
  function avatarHtml(c,small=false){
    const name=String(c.crmClientName||c.clientName||L.text('Клиент'));
    const initials=L.display(name).trim().split(/\s+/).filter(p=>/^\p{L}/u.test(p)).slice(0,2).map(p=>p[0]||'').join('').toUpperCase()||L.text('К');
    const hue=([...String(c.id||name)].reduce((n,ch)=>Math.imul(n^ch.charCodeAt(0),16777619),2166136261)>>>0)%360;
    const channel=CHANNEL_META[c.channel]||{label:c.channel||'',badgeClass:''};
    const logo={vk:'/assets/channel-vk.svg',avito:'/assets/channel-avito.svg',max:'/assets/channel-max.png',whatsapp:'/assets/channel-whatsapp.png'}[c.channel];
    const img=/^https:\/\//i.test(String(c.avatar||''))?'<img class="dialog-avatar-photo" loading="lazy" src="'+esc(c.avatar)+'" alt="" referrerpolicy="no-referrer">':'';
    const badge=logo?'<span class="avatar-channel '+esc(channel.badgeClass)+'" title="'+esc(L.display(channel.label))+'"><img class="channel-logo" src="'+logo+'" alt="'+esc(L.display(channel.label))+'"></span>':'';
    return '<span class="dialog-avatar '+(small?'is-small':'')+'" style="--avatar-hue:'+hue+'"><span>'+esc(initials)+'</span>'+img+badge+'</span>';

  }
  function renderChatsPane(container) {
    const oldScroll=container.querySelector("#chat-messages-scroll");
    const oldTop=oldScroll?.scrollTop||0;
    const listTop=container.querySelector('.chat-list')?.scrollTop||0;
    const wasAtBottom=!oldScroll||oldScroll.scrollHeight-oldScroll.clientHeight-oldTop<80;
    const oldThread=oldScroll?.dataset.threadId;
    const replyFocused=document.activeElement?.id==='chat-reply-input';
    const replySelection=replyFocused?document.activeElement.selectionStart:0;
    const searchFocused=document.activeElement?.id==='chat-search-input';
    const searchSelection=searchFocused?document.activeElement.selectionStart:0;
    const remote=remoteListRequired(),key=listKey();
    const page=remote&&ops.listPage?.key===key?ops.listPage:null;
    const filtered=remote?(page?.chats||[]):ops.chats;
    const total=remote?(page?.total||0):ops.chats.length;
    const pageCount=Math.max(1,Math.ceil(total/50));
    if(remote&&!page)queueMicrotask(()=>void fetchChatList());
    if(!ops.activeChatId&&filtered.length&&window.innerWidth>875){ops.activeChatId=filtered[0].id;}
    const wantsThread=Boolean(ops.activeChatId)&&(ops.mobileThreadOpen||window.innerWidth>875);
    if(wantsThread&&ops.thread?.id!==ops.activeChatId&&!ops.threadError)queueMicrotask(()=>void fetchThread(ops.activeChatId));
    const activeChat=wantsThread&&ops.thread?.id===ops.activeChatId?ops.thread:null;
    const counts={
      all:ops.inboxMeta.inboxCount??ops.chats.length,
      archived:ops.inboxMeta.archivedCount??0,
      waiting:ops.inboxMeta.waitingCount??ops.chats.filter(c=>waitingSince(c)!==null).length,
      reminders:ops.inboxMeta.reminderCount??ops.chats.filter(c=>c.remindAt).length,
      unread:ops.inboxMeta.unreadChatCount??ops.chats.filter(c=>Number(c.unread)>0).length,
      ...(ops.inboxMeta.channelCounts||{})
    };
    const listHtml = filtered.length
      ? filtered.map((c) => {
          const ch = CHANNEL_META[c.channel] || { label: c.channel, badgeClass: '' };
          const lastMsg = c.messages?.[c.messages.length - 1];
          const isAct = ops.activeChatId === c.id;
          const waiting=waitingSince(c);
          return `
            <button type="button" class="chat-item ${isAct ? 'is-active' : ''}" data-chat-id="${esc(c.id)}">
              ${avatarHtml(c)}
              <div class="dialog-row-content">
                <div class="dialog-row-top">
                  <strong class="dialog-name">${esc(L.display(c.crmClientName||c.clientName||L.text('Клиент')))}</strong>
                  <span class="chat-item-time">${esc(fmtTime(c.updatedAt))}</span>
                </div>
                <div class="dialog-row-middle">
                  <span class="chat-item-preview">${lastMsg?(lastMsg.dir==='out'?L.ui('<span class="dialog-you">Вы: </span>'):'')+(lastMsg.attachments?.some(a=>a.type==='audio')?'🎙 ':lastMsg.attachments?.length?'📎 ':'')+esc(messageText(lastMsg)||(lastMsg.attachments?.some(a=>a.type==='audio')?L.text('Голосовое сообщение'):lastMsg.attachments?.length?L.text('Фотография'):'')):L.text('Нет сообщений')}</span>
                  ${c.unread>0?'<span class="chat-unread">'+esc(String(c.unread))+'</span>':''}
                </div>
                <div class="dialog-row-bottom"><span class="chat-item-car">${esc(c.carHint||c.listingTitle||'')}${c.orderId?' · #'+esc(chatOrderNumber(c.orderId)):''}</span>
                  <span class="chat-workflow-tags">${waiting!==null?'<span data-wait-since="'+waiting+'" class="chat-wait-tag '+(Date.now()-waiting>15*60000?'is-late':'')+L.ui('">Ждёт ')+esc(waitLabel(waiting))+'</span>':''}${c.remindAt?'<span data-remind-at="'+Date.parse(c.remindAt)+'" class="chat-remind-tag '+(Date.parse(c.remindAt)<=Date.now()?'is-due':'')+'">⏰ '+esc(fmtTime(c.remindAt))+'</span>':''}</span>
                </div>
              </div>
            </button>
          `;
        }).join('')
      : '<div class="ops-empty">'+esc(remote&&!page?L.text('Загружаем диалоги…'):page?.error||L.text('Нет диалогов по заданному фильтру'))+'</div>';

    let threadHtml = '<div class="empty-chat-state">'+(wantsThread?L.ui('<button class="btn btn-ghost chat-back-mob" id="btn-chat-back-mob">← Чаты</button><span>')+esc(ops.threadError||L.text('Загружаем переписку…'))+'</span>'+(ops.threadError?L.ui('<button class="btn btn-ghost" id="btn-thread-retry">Повторить</button>'):''):L.ui('<span class="empty-chat-icon">✉</span><strong>Выберите диалог</strong><span>Переписка откроется здесь</span>'))+'</div>';
    if (activeChat) {
      const ch = CHANNEL_META[activeChat.channel] || { label: activeChat.channel, badgeClass: '', note: '' };
      const waba = getWabaState(activeChat);
      let priorDay='';
      const msgsHtml = (activeChat.messages || []).map((m) => {
        const date=Number.isFinite(Date.parse(m.at))?Studio.day(new Date(m.at)):'';
        const separator=date&&date!==priorDay?'<div class="chat-date-divider"><span>'+esc(date===Studio.day()?L.text('Сегодня'):date.split('-').reverse().join('.'))+'</span></div>':'';priorDay=date;
        const author = m.dir==='out' ? L.staffName(m.sender || 'Менеджер') : L.display(m.sender || activeChat.clientName);
        const imgs = Array.isArray(m.attachments) ? m.attachments.filter((a) => a && a.url && a.type!=='audio') : [];
        const imgsHtml = imgs.length
          ? `<div class="msg-photos ${imgs.length === 1 ? 'is-single' : 'is-grid'}">${imgs.map((im) => (
              `<img class="msg-photo-img" src="${esc(im.url)}" alt="${esc(L.display(im.name || L.text('Фото')))}" data-lightbox-src="${esc(im.url)}" data-lightbox-cap="${esc((author || '') + (im.name ? ' · ' + L.display(im.name) : ''))}" loading="lazy" />`
            )).join('')}</div>`
          : '';
        return `
        ${separator}<div class="msg-row ${m.dir === 'out' ? 'is-out' : 'is-in'}">
          <div class="msg-bubble">
            <div class="msg-meta">
              <span class="msg-author">${esc(author)}</span>
              ${m.dir === 'out' && m.senderRole ? `<span class="msg-role-tag">${m.senderRole === 'owner' ? L.text('Владелец') : L.text('Менеджер')}</span>` : ''}
              ${m.template ? L.ui('<span class="msg-role-tag is-tpl">Шаблон WABA</span>') : ''}
              <span class="msg-time mono">${esc(L.display(fmtTime(m.at)))}${m.dir === 'out' ? ` <span class="msg-tick ${m.status === 'read' ? 'is-read' : ''}">${m.status==='saved'?L.text('Только в CRM'):m.status==='failed'?L.text('Не доставлено'):m.status==='delivered'||m.status==='read'?'✓✓':'✓'}</span>` : ''}</span>
            </div>
            ${imgsHtml}
            ${(m.attachments||[]).filter(a=>a.type==='audio'&&a.url).map(a=>`<audio controls preload="none" style="width:100%;max-width:100%;" src="${esc(a.url)}"></audio>`).join('')}
            ${m.text ? `<div class="msg-text">${phoneMarkup(messageText(m))}</div>` : ''}
          </div>
        </div>
      `;
      }).join('');

      const linkedOrder = activeChat.orderId ? (B().getOrders?.() || []).find((x) => x.id === activeChat.orderId) : null;
      const orderPhotoUrl = linkedOrder
        ? ((linkedOrder.photos && linkedOrder.photos.length ? linkedOrder.photos[linkedOrder.photos.length - 1].src : '') || '')
        : '';

      if (ops.kpChatId !== activeChat.id) {
        ops.pendingPhotos=[];
        ops.draftText='';
        ops.kpSelected=new Set(['ppf_risk']);
        ops.kpChatId = activeChat.id;
        ops.kpClassId = guessClassForCar(linkedOrder?.carModel || activeChat.carHint);
      }

      const pendingStripHtml = ops.pendingPhotos.length
        ? `<div class="chat-attach-strip">${ops.pendingPhotos.map((p, idx) => L.ui`
            <div class="chat-attach-thumb">
              <img src="${esc(p.dataUrl || p.url)}" alt="${esc(L.display(p.name || L.text('Фото')))}" />
              <button type="button" class="chat-attach-rm" data-rm-photo="${idx}" title="Убрать фото">×</button>
            </div>
          `).join('')}</div>`
        : '';

      const composerHtml = waba.isWaba && !waba.open
        ? L.ui`
          <div class="waba-lock-box">
            <div class="waba-lock-top">
              <span class="st-badge st-tone-amber">${esc(L.display(waba.label))}</span>
            </div>
            <div class="waba-tpl-row">
              <select id="waba-tpl-select" class="input" style="flex:1;">
                ${wabaTemplates().map((t) => `<option value="${esc(t.id)}" ${ops.selectedWabaTpl === t.id ? 'selected' : ''}>${esc(L.display(t.label))}</option>`).join('')}
              </select>
              <button type="button" class="btn btn-primary btn-sm" id="btn-send-waba-tpl" ${wabaTemplates().length?'':'disabled'}>Отправить шаблон</button>
            </div>
            ${!wabaTemplates().length?L.ui('<p class="page-sub">Владелец должен загрузить одобренные текстовые шаблоны через проверку WhatsApp.</p>'):''}
          </div>
        `
        : L.ui`
          ${orderPhotoUrl ? L.ui`<div class="quick-reply-row"><button type="button" class="qr-chip is-photo-qr" id="btn-attach-order-photo">+ Фото из заказа #${esc(chatOrderNumber(activeChat.orderId))}</button></div>` : ''}
          ${pendingStripHtml}
          ${activeChat.sendError?`<div role="alert" class="vk-send-error">${esc(activeChat.sendError)}</div>`:''}
          <form class="chat-composer"  id="chat-reply-form">
            <input type="file" id="chat-photo-input" accept="image/*" multiple hidden />
            <button type="button" class="composer-attach" id="btn-chat-attach-photo" title="Прикрепить фото" aria-label="Прикрепить фото">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.4 11.6l-9.2 9.2a5.6 5.6 0 0 1-7.9-7.9l10-10a3.7 3.7 0 0 1 5.2 5.2L9.4 18.2a1.75 1.75 0 0 1-2.5-2.5l9.1-9.2"/></svg>
            </button>
            <textarea id="chat-reply-input" class="input chat-reply-textarea" rows="1" placeholder="Написать в ${esc(L.display(ch.label))}...">${esc(ops.draftText)}</textarea>
            <button type="submit" class="composer-send" title="Отправить сообщение" aria-label="Отправить сообщение" ${ops.draftText.trim()||ops.pendingPhotos.length?'':'disabled'}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.3 3.1a.9.9 0 0 1 1-.17l17.8 8.25a.9.9 0 0 1 0 1.64L4.3 21.07a.9.9 0 0 1-1.25-1.02l1.58-6.57 9.06-1.48-9.06-1.48-1.58-6.57a.9.9 0 0 1 .25-.85Z"/></svg>
            </button>
          </form>
        `;

      threadHtml = L.ui`
        <div class="chat-thread-head">
          <div class="chat-thread-who">
            <button type="button" class="btn btn-ghost btn-sm chat-back-mob" id="btn-chat-back-mob" aria-label="Назад к списку чатов">‹</button>
            ${avatarHtml(activeChat,true)}
            <div class="chat-thread-person">
              <div class="chat-thread-title">
                <strong>${esc(L.display(activeChat.crmClientName||activeChat.clientName))}</strong>
                <span class="ch-pill ${ch.badgeClass}">${esc(L.display(ch.label))}</span>
              </div>
              <div class="chat-thread-sub">
                <span>${esc(linkedOrder?.carModel || activeChat.carHint || activeChat.listingTitle)}</span>
                ${activeChat.clientPhone ? ` · <span class="mono">${esc(activeChat.clientPhone)}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="chat-thread-actions-shell">
            <button type="button" class="btn btn-ghost btn-sm chat-actions-toggle" id="btn-chat-actions-toggle" aria-label="Действия с чатом" aria-expanded="false" aria-controls="chat-thread-actions">⋯</button>
            <div class="chat-thread-actions" id="chat-thread-actions">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-chat-assign">
              ${activeChat.assignedTo ? `${esc(L.staffName(activeChat.assignedTo).split(' ')[0])}` : L.text('Взять')}
            </button>
            ${activeChat.clientPhone ? L.ui`<button type="button" class="btn btn-live btn-sm" id="btn-chat-call">Позвонить</button>` : ''}
            <button type="button" class="btn btn-ghost btn-sm" id="btn-chat-client-lookup">Найти клиента</button>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-chat-bays">Боксы</button>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-chat-workflow">Заметка / напоминание</button>
            <button type="button" class="btn ${ops.sidePanelOpen && ops.sideTab === 'calc' ? 'btn-primary' : 'btn-ghost'} btn-sm" id="btn-toggle-side-calc">Калькулятор</button>
            <button type="button" class="btn ${ops.sidePanelOpen && ops.sideTab === 'deal' ? 'btn-primary' : 'btn-ghost'} btn-sm" id="btn-toggle-side-deal">${linkedOrder ? `#${esc(B().displayNumber(linkedOrder))}` : L.text('+ В воронку')}</button>
            </div>
          </div>
        </div>

        ${activeChat.internalNote||activeChat.remindAt?'<button type="button" class="chat-note-strip" id="btn-chat-note-strip">'+(activeChat.internalNote?L.text('Заметка: ')+esc(activeChat.internalNote):'')+(activeChat.remindAt?' · ⏰ '+esc(fmtTime(activeChat.remindAt)):'')+'</button>':''}
        <div class="chat-messages" id="chat-messages-scroll" data-thread-id="${esc(activeChat.id)}">
          ${ops.threadNext!==null?L.ui('<button type="button" class="chat-load-older" id="btn-chat-older">Загрузить предыдущие сообщения</button>'):''}
          ${activeChat.channel==='avito' && document.body.dataset.demo!=='true' ? `<div style="padding:8px;display:flex;justify-content:center;gap:8px"><button type="button" class="btn btn-ghost btn-sm" id="btn-avito-history" ${activeChat.historyNext===null?'disabled':''}>${activeChat.historyNext===undefined?L.text('Загрузить историю Авито'):activeChat.historyNext===null?L.text('История загружена'):L.text('Загрузить более ранние сообщения')}</button>${activeChat.historyLimited?L.ui('<span class="page-sub">Предел истории API</span>'):''}</div>`:''}
          ${msgsHtml}
        </div>

        <div class="chat-composer-wrap">
          ${composerHtml}
        </div>
      `;
    }

    // Build right-side Deal & Live Calculator dock panel (Desktop 3rd column / Mobile sheet)
    let sidePanelHtml = '';
    if (activeChat && ops.sidePanelOpen) {
      const linkedOrder = activeChat.orderId ? (B().getOrders?.() || []).find((x) => x.id === activeChat.orderId) : null;
      const stages = B().getStages?.() || [];
      const bays = B().getBays?.() || [];
      const masters = B().getMasters?.() || [];
      const kpData = buildInlineKpForChat({
        ...activeChat,
        carHint: linkedOrder?.carModel || activeChat.carHint,
      });

      const dealBodyHtml = linkedOrder
        ? L.ui`
          <div class="side-deal-body">
            <div class="side-deal-head">
              <div>
                <div class="mono" style="font-size:11.5px;color:var(--accent);font-weight:700;">#${esc(B().displayNumber(linkedOrder))}</div>
                <div style="font-size:15px;font-weight:700;margin-top:2px;">${esc(linkedOrder.carModel)}</div>
              </div>
              <span class="tag">${esc(L.display(linkedOrder.source || 'CRM'))}</span>
            </div>

            <div class="field" style="margin:0;">
              <label>Этап воронки</label>
              <select id="side-deal-stage" class="input">
                ${stages.map((st) => `<option value="${esc(st.id)}" ${linkedOrder.stage === st.id ? 'selected' : ''}>${esc(L.display(st.label))}</option>`).join('')}
              </select>
            </div>

            <div class="field-row" style="gap:8px;">
              <div class="field" style="margin:0;">
                <label>Бокс</label>
                <select id="side-deal-bay" class="input">
                  <option value="">Без бокса</option>
                  ${bays.map((b) => `<option value="${b.id}" ${Number(linkedOrder.bayId) === b.id ? 'selected' : ''}>${esc(L.display(b.name))}</option>`).join('')}
                </select>
              </div>
              <div class="field" style="margin:0;">
                <label>Мастер</label>
                <select id="side-deal-master" class="input">
                  <option value="Не назначен" ${(!linkedOrder.masterName || linkedOrder.masterName === 'Не назначен') ? 'selected' : ''}>Не назначен</option>
                  ${masters.map((m) => `<option value="${esc(m)}" ${linkedOrder.masterName === m ? 'selected' : ''}>${esc(L.staffName(m))}</option>`).join('')}
                </select>
              </div>
            </div>

            <div class="field" style="margin:0;">
              <label>Сумма заказа (₽)</label>
              <div style="display:flex;gap:6px;">
                <input type="number" id="side-deal-price" class="input mono" value="${L.input(linkedOrder.price)}" step="0.01" />
                <button type="button" class="btn btn-ghost btn-sm" id="btn-side-save-price">Ок</button>
              </div>
            </div>

            <div class="side-deal-svcs">
              <div class="side-lbl">Услуги</div>
              <div class="tag-row">
                ${(linkedOrder.services || []).length
                  ? (linkedOrder.services || []).map((s) => `<span class="tag">${esc(L.display(s))}</span>`).join('')
                  : L.ui('<span class="page-sub" style="margin:0;">Не выбраны</span>')}
              </div>
            </div>

            <div class="side-deal-actions">
              <button type="button" class="btn btn-primary btn-sm" id="btn-side-open-drawer">Открыть карточку</button>
              <button type="button" class="btn btn-ghost btn-sm" id="btn-side-goto-calc">Посчитать КП →</button>
            </div>
          </div>
        `
        : L.ui`
          <form class="side-deal-body" id="side-create-deal-form">
            <div style="font-size:14px;font-weight:700;">Создать заявку в воронке</div>
            <div class="field" style="margin:0;">
              <label>Автомобиль</label>
              <input id="side-new-car" class="input" value="${esc(activeChat.carHint || '')}" placeholder="Например: BMW X5 G05" required />
            </div>
            <div class="field" style="margin:0;">
              <label>Услуги</label>
              <input id="side-new-svcs" class="input" placeholder="Зоны риска PPF, керамика..." />
            </div>
            <div class="field" style="margin:0;">
              <label>Сумма (₽)</label>
              <input id="side-new-price" class="input mono" type="number" value="0" step="0.01" />
            </div>
            <div class="side-deal-actions">
              <button type="submit" class="btn btn-primary btn-sm">Добавить в воронку</button>
              <button type="button" class="btn btn-ghost btn-sm" id="btn-side-goto-calc">Калькулятор →</button>
            </div>
          </form>
        `;

      const calcBodyHtml = L.ui`
        <div class="side-calc-body">
          <div class="chat-kp-classes">
            ${kpData.catalog.classes.map((c) => `<button type="button" class="pf-chip ${ops.kpClassId === c.id ? 'is-active' : ''}" data-kp-cls="${esc(c.id)}">${esc(L.display(c.label))}</button>`).join('')}
          </div>
          <div class="side-calc-svcs">
            ${kpData.catalog.services.map((s) => {
              const pr = Math.round((s.base * kpData.cl.mult) / 1000) * 1000;
              const on = ops.kpSelected.has(s.id);
              return `<button type="button" class="kp-svc-chip ${on ? 'is-on' : ''}" data-kp-svc="${esc(s.id)}"><span>${esc(L.display(s.title))}</span><strong class="mono">${rub(pr)}</strong></button>`;
            }).join('')}
          </div>
          <div class="side-calc-foot">
            <div class="side-calc-total">
              <span>Итого (${kpData.days} дн.)</span>
              <strong class="mono">${rub(kpData.total)}</strong>
            </div>
            <div class="side-calc-btns">
              <button type="button" class="btn btn-ghost btn-sm" id="btn-kp-insert-draft">В поле</button>
              <button type="button" class="btn btn-primary btn-sm" id="btn-kp-send-now">В чат</button>
              <button type="button" class="btn btn-live btn-sm" id="btn-kp-apply-deal">${linkedOrder ? L.text('В сделку') : L.text('+ В воронку')}</button>
            </div>
          </div>
        </div>
      `;

      sidePanelHtml = L.ui`
        <aside class="panel inbox-side-panel">
          <div class="side-panel-top">
            <div class="seg-pills" style="flex:1;">
              <button type="button" class="seg-btn ${ops.sideTab === 'deal' ? 'is-active' : ''}" data-side-tab="deal" style="flex:1;">Сделка</button>
              <button type="button" class="seg-btn ${ops.sideTab === 'calc' ? 'is-active' : ''}" data-side-tab="calc" style="flex:1;">Калькулятор</button>
            </div>
            <button type="button" class="btn btn-ghost btn-xs" id="btn-close-side-panel" title="Свернуть">×</button>
          </div>
          ${ops.sideTab === 'calc' ? calcBodyHtml : dealBodyHtml}
        </aside>
      `;
    }

    container.innerHTML = L.ui`
      <div class="inbox-split ${ops.mobileThreadOpen ? 'is-thread-open' : ''} ${activeChat && ops.sidePanelOpen ? 'has-side' : ''}">
        <div class="panel inbox-list-panel">
          <div class="chat-search-wrap">
            ${ops.inboxMeta.demoPreview?L.ui('<div class="demo-inbox-label">Ответы сохраняются в CRM без отправки клиентам</div>'):''}
            <input type="text" id="chat-search-input" class="input" value="${esc(ops.chatSearch)}" placeholder="Поиск по чатам..." />
          </div>
          <div class="inbox-folder-tabs" aria-label="Папки чатов">
            ${[['active',L.text('Все'),counts.all],['unread',L.text('Новые'),counts.unread],['waiting',L.text('Без ответа'),counts.waiting],['reminders',L.text('Напомнить'),counts.reminders],['archive',L.text('Архив'),counts.archived]].map(([scope,label,n])=>'<button type="button" class="inbox-folder '+(scope===listScope()?'is-active':'')+'" data-list-scope="'+scope+'" aria-pressed="'+(scope===listScope())+'">'+label+(n?' <span>'+esc(n)+'</span>':'')+'</button>').join('')}
          </div>
          <div class="inbox-channel-row"><label for="chat-channel-filter">Канал</label><select class="input" id="chat-channel-filter">${[['all',L.text('Все каналы')],['vk',L.text('ВКонтакте')],['avito',L.text('Авито')],['max','MAX'],['whatsapp','WhatsApp']].map(([id,name])=>'<option value="'+id+'" '+(ops.chatFilter===id?'selected':'')+'>'+name+'</option>').join('')}</select><span>${remote&&page?esc(String(total))+L.text(' диалогов'):''}</span></div>
          ${ops.archivedOnly?L.ui('<div class="chat-archive-banner">Архив · ')+total+L.ui(' диалогов. Новое сообщение возвращает чат в основной список.</div>'):''}
          <div class="chat-list">${listHtml}</div>
          ${remote&&pageCount>1?'<div class="chat-archive-pages"><button type="button" class="btn btn-ghost btn-sm" data-archive-page="-1" '+(ops.archivePage===0?'disabled':'')+L.ui('>Назад</button><span>')+(ops.archivePage+1)+' / '+pageCount+'</span><button type="button" class="btn btn-ghost btn-sm" data-archive-page="1" '+(ops.archivePage+1>=pageCount?'disabled':'')+L.ui('>Далее</button></div>'):''}
        </div>
        <div class="panel inbox-thread-panel">
          ${threadHtml}
        </div>
        ${sidePanelHtml}
      </div>
    `;

    const listEl=container.querySelector('.chat-list');
    if(listEl && container.dataset.listKey===key)listEl.scrollTop=listTop;
    container.dataset.listKey=key;
    if(searchFocused){const inp=document.getElementById('chat-search-input');inp?.focus();inp?.setSelectionRange(searchSelection,searchSelection);}
    if(replyFocused&&oldThread===activeChat?.id){const inp=document.getElementById('chat-reply-input');inp?.focus();inp?.setSelectionRange(replySelection,replySelection);}
    // Scroll messages to bottom (and re-scroll once any newly loaded photo finishes decoding)
    const sc = container.querySelector('#chat-messages-scroll');
    if (sc) {
      const followBottom=wasAtBottom||oldThread!==sc.dataset.threadId;
      sc.scrollTop = followBottom ? sc.scrollHeight : oldTop;
      sc.querySelectorAll('img').forEach((im) => {
        if (followBottom && !im.complete) im.addEventListener('load', () => { if(sc.scrollHeight-sc.clientHeight-sc.scrollTop<160)sc.scrollTop = sc.scrollHeight; }, { once: true });
      });
    }
    if(window.innerWidth<=875&&ops.mobileThreadOpen)requestAnimationFrame(fitMobileChat);
    const actionToggle=container.querySelector('#btn-chat-actions-toggle');
    const actionMenu=container.querySelector('#chat-thread-actions');
    if(actionToggle&&actionMenu){
      actionToggle.onclick=()=>{const open=actionMenu.classList.toggle('is-open');actionToggle.setAttribute('aria-expanded',String(open));};
      actionMenu.addEventListener('click',()=>{actionMenu.classList.remove('is-open');actionToggle.setAttribute('aria-expanded','false');});
    }

    // Server-side archive/search; list state stays separate from the open thread.
    const searchInp=container.querySelector('#chat-search-input');
    if(searchInp)searchInp.oninput=()=>{
      ops.chatSearch=searchInp.value;ops.archivePage=0;ops.listPage=null;listSequence++;listInFlight='';
      clearTimeout(listSearchTimer);listSearchTimer=setTimeout(()=>{if(B().getActiveView?.()==='inbox')renderInbox();},220);
    };
    const channelSelect=container.querySelector('#chat-channel-filter');
    if(channelSelect)channelSelect.onchange=()=>{ops.chatFilter=channelSelect.value;changeList();};
    container.querySelectorAll('[data-list-scope]').forEach(btn=>btn.onclick=()=>{
      const scope=btn.dataset.listScope;
      ops.archivedOnly=scope==='archive';ops.remindersOnly=scope==='reminders';ops.waitingOnly=scope==='waiting';ops.unreadOnly=scope==='unread';ops.chatSearch='';changeList();
    });
    container.querySelectorAll('[data-archive-page]').forEach(btn=>btn.onclick=()=>{
      ops.archivePage+=Number(btn.dataset.archivePage);ops.mobileThreadOpen=false;ops.activeChatId='';ops.thread=null;ops.threadError='';listSequence++;threadSequence++;listInFlight='';threadInFlight='';ops.listPage=null;renderInbox();
    });
    container.querySelectorAll('[data-chat-id]').forEach(btn=>btn.onclick=()=>selectChat(btn.dataset.chatId));
    const retry=container.querySelector('#btn-thread-retry');if(retry)retry.onclick=()=>{ops.threadError='';void fetchThread(ops.activeChatId);};
    const backBtn = container.querySelector('#btn-chat-back-mob');
    if (backBtn) {
      backBtn.onclick = () => {
        ops.mobileThreadOpen = false;
        if(window.innerWidth<=875){ops.sidePanelOpen=false;window.scrollTo({top:0,behavior:'instant'});}
        renderInbox();
      };
    }

    if (activeChat) {
      const olderBtn=container.querySelector('#btn-chat-older');if(olderBtn)olderBtn.onclick=()=>{olderBtn.disabled=true;void fetchThread(activeChat.id,{older:true});};
      const clientLookup=container.querySelector('#btn-chat-client-lookup');
      if(clientLookup)clientLookup.onclick=()=>openClientLookup(activeChat);
      container.querySelectorAll('[data-chat-phone]').forEach(btn=>btn.onclick=()=>openClientLookup(activeChat,btn.dataset.chatPhone,true));
      const bays=container.querySelector('#btn-chat-bays');if(bays)bays.onclick=openBays;
      for(const id of ['#btn-chat-workflow','#btn-chat-note-strip']){const b=container.querySelector(id);if(b)b.onclick=()=>openWorkflow(activeChat);}
      const history=container.querySelector('#btn-avito-history');
      if(history)history.onclick=async()=>{history.disabled=true;const res=await apiJson('/api/ops/chats/'+encodeURIComponent(activeChat.id)+'/history?offset='+(activeChat.historyNext??0));if(res.ok){await fetchThread(activeChat.id,{refresh:true});toast(res.data.limited?L.text('Достигнут предел загрузки истории API Авито'):L.text('История сохранена'));}else{history.disabled=false;toast(res.data?.error||L.text('Не удалось загрузить историю'));}};
      const callBtn = container.querySelector('#btn-chat-call');
      if (callBtn) {
        callBtn.onclick = () => makeMegafonCall({
          phone: activeChat.clientPhone,
          clientName: activeChat.clientName,
          carHint: activeChat.carHint,
          orderId: activeChat.orderId,
        });
      }

      async function createDeal(fields={}){
        const result=await apiJson(`/api/ops/chats/${encodeURIComponent(activeChat.id)}/deal`,{
          method:'POST',body:JSON.stringify(fields)
        });
        if(!result.ok||!result.data?.orderId) return toast(result.data?.error||L.text('Не удалось создать заявку'));
        activeChat.orderId=result.data.orderId;
        ops.sideTab='deal';
        await CrmSync.pull(true);
        await refreshBootstrap();
        toast(result.data.created?L.text('Заявка №')+result.data.number+L.text(' создана в воронке'):L.text('Для этого чата уже есть заявка'));
      }

      container.querySelectorAll('.msg-photo-img').forEach((img) => {
        img.onclick = () => openChatLightbox(img.dataset.lightboxSrc, img.dataset.lightboxCap);
      });

      const photoBtn = container.querySelector('#btn-chat-attach-photo');
      const photoInp = container.querySelector('#chat-photo-input');
      if (photoBtn && photoInp) {
        photoBtn.onclick = () => photoInp.click();
        photoInp.onchange = () => {
          if (photoInp.files?.length) queueChatPhotoFiles(photoInp.files);
          photoInp.value = '';
        };
      }

      container.querySelectorAll('[data-rm-photo]').forEach((btn) => {
        btn.onclick = () => {
          const inp = container.querySelector('#chat-reply-input');
          if (inp) ops.draftText = inp.value;
          ops.pendingPhotos.splice(Number(btn.dataset.rmPhoto), 1);
          renderInbox();
        };
      });

      const orderPhotoBtn = container.querySelector('#btn-attach-order-photo');
      if (orderPhotoBtn) {
        orderPhotoBtn.onclick = () => {
          const linkedOrder = (B().getOrders?.() || []).find((x) => x.id === activeChat.orderId);
          const src = linkedOrder
            ? ((linkedOrder.photos && linkedOrder.photos.length ? linkedOrder.photos[linkedOrder.photos.length - 1].src : '') || linkedOrder.carImage || '')
            : '';
          if (!src) return;
          if (ops.pendingPhotos.length >= 4) { toast(L.text('Максимум 4 фото за сообщение')); return; }
          const inp = container.querySelector('#chat-reply-input');
          if (inp) ops.draftText = inp.value;
          if (src.startsWith('data:')) {
            ops.pendingPhotos.push({ dataUrl: src, name: `${linkedOrder.carModel} (#${B().displayNumber(linkedOrder)})` });
          } else {
            ops.pendingPhotos.push({ url: src, name: `${linkedOrder.carModel} (#${B().displayNumber(linkedOrder)})` });
          }
          renderInbox();
        };
      }

      // Auto-growing textarea + Enter to send / Shift+Enter newline + Ctrl+V photo paste
      const replyInp = container.querySelector('#chat-reply-input');
      const autoResizeReply = () => {
        if (!replyInp) return;
        replyInp.style.height = 'auto';
        replyInp.style.height = Math.min(window.innerWidth<=875?110:160, Math.max(44,replyInp.scrollHeight)) + 'px';
        if(window.innerWidth<=875)requestAnimationFrame(fitMobileChat);
      };
      if (replyInp) {
        autoResizeReply();
        replyInp.oninput = () => {
          ops.draftText = replyInp.value;
          const send=container.querySelector('.composer-send');if(send)send.disabled=!ops.draftText.trim()&&!ops.pendingPhotos.length;
          autoResizeReply();
        };
        replyInp.onkeydown = (e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            container.querySelector('#chat-reply-form')?.requestSubmit();
          }
        };
        replyInp.onpaste = (e) => {
          const items = [...(e.clipboardData?.items || [])];
          const imgFiles = items.filter((it) => it.type && it.type.startsWith('image/')).map((it) => it.getAsFile()).filter(Boolean);
          if (imgFiles.length) {
            e.preventDefault();
            queueChatPhotoFiles(imgFiles);
          }
        };
      }

      const threadPanel = container.querySelector('.inbox-thread-panel');
      if (threadPanel) {
        threadPanel.ondragover = (e) => {
          if ([...(e.dataTransfer?.types || [])].includes('Files')) {
            e.preventDefault();
            threadPanel.classList.add('is-drop-active');
          }
        };
        threadPanel.ondragleave = () => threadPanel.classList.remove('is-drop-active');
        threadPanel.ondrop = (e) => {
          threadPanel.classList.remove('is-drop-active');
          if (e.dataTransfer?.files?.length) {
            e.preventDefault();
            queueChatPhotoFiles(e.dataTransfer.files);
          }
        };
      }

      const assignBtn = container.querySelector('#btn-chat-assign');
      if (assignBtn) {
        assignBtn.onclick = async () => {
          const actor = getActiveStaffActor();
          const alreadyMine = activeChat.assignedId && actor && activeChat.assignedId === actor.id;
          const res = await apiJson(`/api/ops/chats/${encodeURIComponent(activeChat.id)}/assign`, {
            method: 'POST',
            body: JSON.stringify(alreadyMine
              ? { clear: true }
              : { assignedTo: actor?.name || L.text('Менеджер'), assignedId: actor?.id || '' }),
          });
          if (res.ok && res.data?.ok) {
            activeChat.assignedTo = res.data.chat.assignedTo || '';
            activeChat.assignedId = res.data.chat.assignedId || '';
            renderInbox();
            toast(activeChat.assignedTo ? L.ui`Чат закреплён за: ${L.staffName(activeChat.assignedTo)}` : L.text('Назначение снято'));
          }
        };
      }

      const toggleSideCalc = container.querySelector('#btn-toggle-side-calc');
      if (toggleSideCalc) {
        toggleSideCalc.onclick = () => {
          if (ops.sidePanelOpen && ops.sideTab === 'calc') ops.sidePanelOpen = false;
          else { ops.sidePanelOpen = true; ops.sideTab = 'calc'; }
          renderInbox();
        };
      }
      const toggleSideDeal = container.querySelector('#btn-toggle-side-deal');
      if (toggleSideDeal) {
        toggleSideDeal.onclick = () => {
          if (ops.sidePanelOpen && ops.sideTab === 'deal') ops.sidePanelOpen = false;
          else { ops.sidePanelOpen = true; ops.sideTab = 'deal'; }
          renderInbox();
        };
      }
      container.querySelectorAll('[data-side-tab]').forEach((b) => {
        b.onclick = () => { ops.sideTab = b.dataset.sideTab; ops.sidePanelOpen = true; renderInbox(); };
      });
      const closeSideBtn = container.querySelector('#btn-close-side-panel');
      if (closeSideBtn) {
        closeSideBtn.onclick = () => { ops.sidePanelOpen = false; renderInbox(); };
      }
      const gotoCalcBtn = container.querySelector('#btn-side-goto-calc');
      if (gotoCalcBtn) {
        gotoCalcBtn.onclick = () => { ops.sideTab = 'calc'; ops.sidePanelOpen = true; renderInbox(); };
      }
      const openDrawerSide = container.querySelector('#btn-side-open-drawer');
      if (openDrawerSide && activeChat.orderId) {
        openDrawerSide.onclick = () => B().openOrderDrawer?.(activeChat.orderId);
      }

      // Live Pipeline updates directly from Chat Side Panel
      async function saveDeal(patch,message){
        const saved=await B().updateOrderFromChat?.(activeChat.orderId,patch);
        if(ops.activeChatId===activeChat.id)renderInbox();
        if(saved)toast(message);
      }
      if(activeChat.orderId){
        const bind=(selector,field,message,convert=value=>value)=>{
          const control=container.querySelector(selector);
          if(control)control.onchange=()=>saveDeal({[field]:convert(control.value)},message);
        };
        bind('#side-deal-stage','stage',L.text('Этап сделки обновлён в воронке'));
        bind('#side-deal-bay','bayId',L.text('Бокс обновлён'),value=>value?Number(value):null);
        bind('#side-deal-master','masterName',L.text('Мастер назначен'));
        const savePriceBtn=container.querySelector('#btn-side-save-price');
        const priceInp=container.querySelector('#side-deal-price');
        if(savePriceBtn&&priceInp)savePriceBtn.onclick=()=>saveDeal({price:L.base(priceInp.value,B().getOrders?.().find(o=>o.id===activeChat.orderId)?.price)},L.text('Сумма обновлена в воронке'));
      }

      const createDealForm = container.querySelector('#side-create-deal-form');
      if (createDealForm) {
        createDealForm.onsubmit = async (e) => {
          e.preventDefault();
          const carVal = (container.querySelector('#side-new-car')?.value || '').trim() || activeChat.carHint || L.text('Новый авто');
          const svcsRaw = (container.querySelector('#side-new-svcs')?.value || '').trim();
          const svcs = svcsRaw ? svcsRaw.split(',').map((s) => s.trim()).filter(Boolean) : [L.text('Уточнить услуги')];
          const priceVal = L.base(container.querySelector('#side-new-price')?.value);
          await createDeal({carModel:carVal,services:svcs,price:priceVal});
        };
      }

      container.querySelectorAll('[data-kp-cls]').forEach((b) => {
        b.onclick = () => { ops.kpClassId = b.dataset.kpCls; renderInbox(); };
      });
      container.querySelectorAll('[data-kp-svc]').forEach((b) => {
        b.onclick = () => {
          const sid = b.dataset.kpSvc;
          if (ops.kpSelected.has(sid)) ops.kpSelected.delete(sid);
          else ops.kpSelected.add(sid);
          renderInbox();
        };
      });

      const kpInsertBtn = container.querySelector('#btn-kp-insert-draft');
      if (kpInsertBtn) {
        kpInsertBtn.onclick = () => {
          const built = buildInlineKpForChat(activeChat);
          if (!built.picked.length) { toast(L.text('Выберите хотя бы 1 услугу')); return; }
          ops.draftText = built.text;
          if (window.innerWidth < 1120) ops.sidePanelOpen = false;
          renderInbox();
          const inp = document.getElementById('chat-reply-input');
          if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
          toast(L.ui`КП на ${rub(built.total)} вставлено`);
        };
      }

      const kpSendBtn = container.querySelector('#btn-kp-send-now');
      if (kpSendBtn) {
        kpSendBtn.onclick = async () => {
          const built = buildInlineKpForChat(activeChat);
          if (!built.picked.length) { toast(L.text('Выберите хотя бы 1 услугу')); return; }
          if (window.innerWidth < 1120) ops.sidePanelOpen = false;
          await sendChatReply(activeChat, built.text, false, [...ops.pendingPhotos]);
        };
      }

      const kpApplyDealBtn = container.querySelector('#btn-kp-apply-deal');
      if (kpApplyDealBtn) {
        kpApplyDealBtn.onclick = async () => {
          const built = buildInlineKpForChat(activeChat);
          if (!built.picked.length) { toast(L.text('Выберите хотя бы 1 услугу')); return; }
          const svcs = built.picked.map((p) => p.title);
          if (activeChat.orderId && (B().getOrders?.() || []).some((x) => x.id === activeChat.orderId)) {
            ops.sideTab='deal';
            await saveDeal({price:built.total,services:svcs,filmMeters:built.meters},L.ui`Сделка #${chatOrderNumber(activeChat.orderId)} обновлена (${rub(built.total)})`);
          } else {
            await createDeal({services:svcs,price:built.total,filmMeters:built.meters,rollId:B().rollForQuote(built.meters)});
          }
        };
      }

      const replyForm = container.querySelector('#chat-reply-form');
      if (replyForm) {
        replyForm.onsubmit = async (e) => {
          e.preventDefault();
          const inp = container.querySelector('#chat-reply-input');
          const text = (inp?.value || '').trim();
          const photosToSend = [...ops.pendingPhotos];
          if (!text && !photosToSend.length) return;
          if (inp) inp.disabled = true;
          const send=replyForm.querySelector('.composer-send');if(send)send.disabled=true;
          await sendChatReply(activeChat, text, false, photosToSend);
        };
      }

      const tplSel = container.querySelector('#waba-tpl-select');
      if (tplSel) tplSel.onchange = (e) => { ops.selectedWabaTpl = e.target.value; };
      const tplBtn = container.querySelector('#btn-send-waba-tpl');
      if (tplBtn) {
        tplBtn.onclick = async () => {
          const tpl = wabaTemplates().find(t=>t.id===tplSel?.value)||wabaTemplates()[0];
          if(tpl)await sendChatReply(activeChat,tpl.text,true,[],tpl.id);
        };
      }
    }
  }

  const pendingReplies=new Map();
  async function sendChatReply(chat,text,asTemplate,images=[],templateId=''){
    if(chat.channel==='whatsapp'&&document.body.dataset.demo!=='true'&&asTemplate&&!templateId){toast(L.text('Откройте диалог и выберите одобренный шаблон WhatsApp'));return;}
    const signature=JSON.stringify([text,asTemplate,images,templateId]);
    const old=pendingReplies.get(chat.id);
    if(old?.busy)return;
    const requestId=old?.signature===signature?old.requestId:CrmSync.uid();
    pendingReplies.set(chat.id,{signature,requestId,busy:true});
    const res=await apiJson('/api/ops/chats/'+encodeURIComponent(chat.id)+'/reply',{
      method:'POST',body:JSON.stringify({requestId,text,images,asTemplate:Boolean(asTemplate),templateId})
    });
    if(res.blocked||res.authRequired){pendingReplies.delete(chat.id);return}
    const current=findChat(chat.id);
    if(!res.ok||!res.data?.message){
      pendingReplies.set(chat.id,{signature,requestId,busy:false});
      if(current)current.sendError=res.data?.error||L.text('Нет подтверждения отправки. Проверьте переписку.');
      toast(current?.sendError||L.text('Ошибка отправки'));
      renderInbox();
      return;
    }
    pendingReplies.delete(chat.id);
    if(ops.activeChatId===chat.id && ops.draftText.trim()===text.trim()){
      ops.draftText='';ops.pendingPhotos=[];
    }
    const m=res.data.message;
    if(current){
      delete current.sendError;
      if(!current.messages.some(x=>x.id===m.id))current.messages.push(m);
      current.unread=0;
      current.updatedAt=m.at;
    }
    syncBadges();
    renderInbox();
    void refreshBootstrap();
    toast(res.data.delivery?.live?L.text('Ответ принят каналом ')+CHANNEL_META[chat.channel].label:L.text('Ответ сохранён в CRM. Клиенту не отправлен.'));
  }

  function renderCallsPane(container) {
    const all=[...ops.calls].sort((a,b)=>(b.at||'').localeCompare(a.at||''));
    const source=ops.callArchive?all.slice(80):all.slice(0,80);
    const needle=ops.callSearch.trim().toLowerCase();
    const matching=source.filter(c=>{const direction=ops.callFilter==='all'||(ops.callFilter==='missed'?c.status==='missed':c.direction===ops.callFilter);return direction&&(!needle||[c.clientName,L.display(c.clientName),c.phone,c.managerName,L.staffName(c.managerName),c.at,c.carHint].some(x=>String(x||'').toLowerCase().includes(needle)))});
    const pageCount=Math.max(1,Math.ceil(matching.length/40));ops.callPage=Math.min(ops.callPage,pageCount-1);
    const filtered=matching.slice(ops.callPage*40,(ops.callPage+1)*40);

    container.innerHTML = L.ui`
      <details class="call-routing-bar work-fold">
        <summary>Переадресация</summary>
        <div class="crb-steps">
          <span class="st-badge st-tone-blue">1. Менеджер (101)</span>
          <span class="crb-arr">→</span>
          <span class="st-badge st-tone-amber">2. Управляющий (102)</span>
          <span class="crb-arr">→</span>
          <span class="st-badge st-tone-green">3. Директор (100)</span>
        </div>
      </details>

      <div class="panel">
        <div class="calls-toolbar">
          <div class="inbox-filters" style="padding:0;border:0;">
            <button type="button" class="pf-chip ${!ops.callArchive?'is-active':''}" data-call-archive="recent">Недавние (${Math.min(all.length,80)})</button>
            <button type="button" class="pf-chip ${ops.callArchive?'is-active':''}" data-call-archive="archive">Архив (${Math.max(0,all.length-80)})</button>
          </div>
          <input id="call-search" class="input" placeholder="Поиск по номеру, имени, сотруднику, дате" value="${esc(ops.callSearch)}" />
          <div class="inbox-filters" style="padding:0;border:0;">
            <button type="button" class="pf-chip ${ops.callFilter === 'all' ? 'is-active' : ''}" data-call-filter="all">Все <b>${source.length}</b></button>
            <button type="button" class="pf-chip ${ops.callFilter === 'in' ? 'is-active' : ''}" data-call-filter="in">Входящие <b>${source.filter(c=>c.direction==='in').length}</b></button>
            <button type="button" class="pf-chip ${ops.callFilter === 'out' ? 'is-active' : ''}" data-call-filter="out">Исходящие <b>${source.filter(c=>c.direction==='out').length}</b></button>
            <button type="button" class="pf-chip ${ops.callFilter === 'missed' ? 'is-active' : ''}" data-call-filter="missed">Пропущенные <b>${source.filter(c=>c.status==='missed').length}</b></button>
          </div>
        </div>

        <div class="calls-list">
          ${filtered.length ? filtered.map((c) => {
            const isMissed = c.status === 'missed';
            const dirLabel = isMissed ? L.text('Пропущен') : (c.direction === 'in' ? L.text('Входящий') : L.text('Исходящий'));
            const toneClass = isMissed ? 'st-tone-orange' : (c.direction === 'in' ? 'st-tone-green' : 'st-tone-blue');
            return L.ui`
              <article class="call-row ${isMissed ? 'is-missed' : ''}">
                <div class="call-row-main">
                  <div class="call-row-head">
                    <span class="st-badge ${toneClass}">${dirLabel}</span>
                    <strong>${esc(L.display(c.clientName || L.text('Клиент')))}</strong>
                    <button type="button" class="inline-phone mono call-phone" data-call-phone="${esc(c.phone)}">${esc(c.phone)}</button>
                    ${c.carHint ? `<span class="tag">${esc(c.carHint)}</span>` : ''}
                  </div>
                  <div class="call-row-meta">
                    <span>${esc(L.staffName(c.managerName))} (доб. ${esc(c.ext || '101')})</span>
                    <span>·</span>
                    <span class="mono">${isMissed ? '00:00' : fmtDuration(c.durationSec)}</span>
                    <span>·</span>
                    <span class="mono">${esc(fmtTime(c.at))}</span>
                  </div>
                  ${c.note ? `<div class="call-row-note">${esc(L.display(c.note))}</div>` : ''}
                </div>
                <div class="call-row-controls">
                  ${!isMissed && (c.recordingUrl||document.body.dataset.demo==='true') ? `<audio class="call-audio" controls preload="none" src="/api/ops/calls/${encodeURIComponent(c.id)}/audio"></audio>` : L.ui('<span class="page-sub" style="margin:0;">Без записи</span>')}
                  <div class="call-row-btns">
                    ${c.recordingUrl&&document.body.dataset.demo!=='true'?L.ui`<a class="btn btn-ghost btn-sm" href="/api/ops/calls/${encodeURIComponent(c.id)}/audio?download=1">Скачать запись</a>`:''}
                    <button type="button" class="btn btn-live btn-sm" data-call-back="${esc(c.id)}">Позвонить</button>
                    ${c.orderId
                      ? `<button type="button" class="btn btn-ghost btn-sm" data-call-open-ord="${esc(c.orderId)}">#${esc(chatOrderNumber(c.orderId))}</button>`
                      : L.ui`<button type="button" class="btn btn-ghost btn-sm" data-call-to-ord="${esc(c.id)}">+ В воронку</button>`}
                  </div>
                </div>
              </article>
            `;
          }).join('') : L.ui('<div class="ops-empty">Звонков пока нет</div>')}
        </div>
        <div class="ops-api-foot"><button type="button" class="btn btn-ghost btn-sm" id="call-prev" ${ops.callPage===0?'disabled':''}>Назад</button><span class="page-sub">${matching.length} звонков · ${ops.callPage+1} / ${pageCount}</span><button type="button" class="btn btn-ghost btn-sm" id="call-next" ${ops.callPage+1>=pageCount?'disabled':''}>Далее</button></div>
      </div>
    `;
    container.querySelectorAll('[data-call-archive]').forEach(btn=>{btn.onclick=()=>{ops.callArchive=btn.dataset.callArchive==='archive';ops.callPage=0;renderInbox();};});
    container.querySelector('#call-prev').onclick=()=>{ops.callPage=Math.max(0,ops.callPage-1);renderInbox();};
    container.querySelector('#call-next').onclick=()=>{ops.callPage++;renderInbox();};
    const search=container.querySelector('#call-search');search.oninput=()=>{ops.callSearch=search.value;ops.callPage=0;renderInbox();const fresh=document.getElementById('call-search');if(fresh){fresh.focus();fresh.setSelectionRange(fresh.value.length,fresh.value.length);}};
    container.querySelectorAll('[data-call-filter]').forEach((btn) => {
      btn.onclick = () => { ops.callFilter = btn.dataset.callFilter;ops.callPage=0;renderInbox(); };
    });

    container.querySelectorAll('[data-call-phone]').forEach(btn=>btn.onclick=()=>openClientLookup(null,btn.dataset.callPhone,true));
    container.querySelectorAll('[data-call-back]').forEach((btn) => {
      btn.onclick = () => {
        const c = ops.calls.find((x) => x.id === btn.dataset.callBack);
        if (c) makeMegafonCall({ phone: c.phone, clientName: c.clientName, carHint: c.carHint, orderId: c.orderId });
      };
    });

    container.querySelectorAll('[data-call-open-ord]').forEach((btn) => {
      btn.onclick = () => B().openOrderDrawer?.(btn.dataset.callOpenOrd);
    });

    container.querySelectorAll('[data-call-to-ord]').forEach(btn=>{btn.onclick=async()=>{btn.disabled=true;const res=await apiJson('/api/ops/calls/'+encodeURIComponent(btn.dataset.callToOrd)+'/deal',{method:'POST',body:'{}'});if(res.ok){await refreshBootstrap();B().openOrderDrawer?.(res.data.orderId);toast(L.text('Заявка связана со звонком'));}else{btn.disabled=false;toast(res.data?.error||L.text('Не удалось создать заявку'));}};});
  }

  async function makeMegafonCall({ phone, clientName, carHint, orderId }) {
    if (!phone) {
      toast(L.text('У клиента не указан номер телефона'));
      return;
    }
    const actor = getActiveStaffActor();
    const res = await apiJson('/api/ops/calls/make', {
      method: 'POST',
      body: JSON.stringify({
        phone,
        clientName: clientName || L.text('Клиент'),
        carHint: carHint || '',
        orderId: orderId || '',
        ext: actor?.ext || '101',
        managerName: actor?.name || L.text('Менеджер'),
      }),
    });
    if (res.blocked) return;
    if (!res.ok || !res.data?.ok) {
      toast(res.data?.error || L.text('Ошибка вызова МегаФон ВАТС'));
      return;
    }
    if(res.data.call)ops.calls.unshift(res.data.call);
    syncBadges();
    if (B().getActiveView?.() === 'inbox' && ops.activeInboxTab === 'calls') renderInbox();
    const liveTxt = res.data.dispatch?.live ? L.text('звонок пошёл на ваш телефон ВАТС') : L.ui`исходящий записан в журнал (доб. ${actor?.ext || '101'})`;
    toast(L.ui`МегаФон ВАТС → ${phone}: ${liveTxt}`);
  }

  // ── 2. LOYALTY PROGRAM (COMPACT SUMMARY + SETTINGS MODAL + DRAWER REDEEM) ──
  function renderLoyaltyPanel() {
    const host = document.getElementById('loyalty-panel');
    if (!host) return;
    const r = ops.loyalty?.rules || {};
    const balances = Object.values(ops.loyalty?.balances || {});
    const totalActive = balances.reduce((s, b) => s + (Number(b.balance) || 0), 0);
    const totalEarned = balances.reduce((s, b) => s + (Number(b.totalEarned) || 0), 0);
    const totalSpent = balances.reduce((s, b) => s + (Number(b.totalSpent) || 0), 0);
    const ledger = (ops.loyalty?.ledger || []).slice(0, 4);
    document.getElementById('reward-amount').textContent=rub(totalActive);

    host.innerHTML = L.ui`
      <div class="loyalty-shell">
        <div class="kpi-grid" style="margin-bottom:14px;">
          <div class="kpi-card">
            <div class="kpi-label">Кэшбэк</div>
            <div class="kpi-value" style="color:var(--live);">${r.enabled ? (Number(r.cashbackPct) || 0) + '%' : L.text('Выкл')}</div>
            <div class="kpi-foot">Списание до ${Number(r.maxRedeemPct) || 0}% · бонус ${rub(r.welcomeBonus || 0)}</div>
          </div>
          <div class="kpi-card"><div class="kpi-label">На счетах клиентов</div><div class="kpi-value">${StudioMotion.figure(totalActive,'money','totalActive')}</div><div class="kpi-foot">${balances.length} участников</div></div>
          <div class="kpi-card"><div class="kpi-label">Начислено</div><div class="kpi-value">${StudioMotion.figure(totalEarned,'money','totalEarned')}</div><div class="kpi-foot good">За завершённые заказы</div></div>
          <div class="kpi-card"><div class="kpi-label">Списано бонусами</div><div class="kpi-value">${StudioMotion.figure(totalSpent,'money','totalSpent')}</div><div class="kpi-foot">На повторных визитах</div></div>
        </div>

        ${ledger.length ? L.ui`
          <details class="panel loyalty-ledger-details" style="margin-bottom:14px;padding:12px 16px;">
            <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-weight:600;font-size:13px;list-style:none;">
              <span>История начислений и списаний (${ops.loyalty?.ledger?.length || 0})</span>
              <span class="page-sub" style="margin:0;">Развернуть</span>
            </summary>
            <div class="ledger-list" style="margin-top:12px;">
              ${ledger.map((tx) => `
                <div class="ledger-row">
                  <div class="ledger-main">
                    <div class="ledger-who"><strong>${esc(L.display(tx.clientName))}</strong>${tx.orderId ? ` · <span class="mono">#${esc(tx.orderId)}</span>` : ''}</div>
                    <div class="ledger-note">${esc(L.display(tx.note))} · ${esc(fmtTime(tx.at))}</div>
                  </div>
                  <span class="mono ledger-amt ${tx.amount >= 0 ? 'is-plus' : 'is-minus'}">${tx.amount >= 0 ? '+' : ''}${rub(tx.amount)}</span>
                </div>
              `).join('')}
            </div>
          </details>
        ` : ''}
      </div>
    `;
  }

  function openLoyaltySettingsModal() {
    const modal = document.getElementById('loyalty-settings-modal');
    const body = document.getElementById('loyalty-settings-modal-body');
    if (!modal || !body) return;
    const r = ops.loyalty?.rules || {};
    body.innerHTML = L.ui`
      <div class="drawer-head" style="margin-bottom:14px;">
        <div>
          <h2 class="page-title" style="font-size:18px;">Настройки программы лояльности</h2>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-close-loyalty-modal">Закрыть</button>
      </div>
      <form id="loyalty-rules-form" class="loyalty-form">
        <div class="loyalty-inputs-grid">
          <div class="field" style="margin:0;">
            <label>Кэшбэк (%)</label>
            <input type="number" id="lr-cashback" class="input mono" min="0" max="50" value="${Number(r.cashbackPct) || 0}" />
          </div>
          <div class="field" style="margin:0;">
            <label>Макс. списание (%)</label>
            <input type="number" id="lr-max-redeem" class="input mono" min="0" max="100" value="${Number(r.maxRedeemPct) || 0}" />
          </div>
          <div class="field" style="margin:0;">
            <label>Приветственный (₽)</label>
            <input type="number" id="lr-welcome" class="input mono" min="0" step="0.01" value="${L.input(r.welcomeBonus)}" />
          </div>
          <div class="field" style="margin:0;">
            <label>Сгорание (дней)</label>
            <input type="number" id="lr-expire" class="input mono" min="0" value="${Number(r.expireDays) || 0}" />
          </div>
          <div class="field" style="margin:0;">
            <label>Мин. чек (₽)</label>
            <input type="number" id="lr-min-order" class="input mono" min="0" step="0.01" value="${L.input(r.minOrderSum)}" />
          </div>
          <div class="field" style="margin:0;justify-content:center;gap:8px;">
            <label class="ops-check-row"><input type="checkbox" id="lr-auto-ready" ${r.autoCreditOnReady ? 'checked' : ''} /><span>Начисление после готовности и полной оплаты</span></label>
            <label class="ops-check-row"><input type="checkbox" id="lr-enabled" ${r.enabled ? 'checked' : ''} /><span>Программа включена</span></label>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
          <button type="button" class="btn btn-ghost btn-sm" id="btn-cancel-loyalty-modal">Отмена</button>
          <button type="submit" class="btn btn-primary btn-sm">Сохранить</button>
        </div>
      </form>
    `;

    const closeModal = () => modal.classList.remove('open');
    body.querySelector('#btn-close-loyalty-modal').onclick = closeModal;
    body.querySelector('#btn-cancel-loyalty-modal').onclick = closeModal;

    const form = body.querySelector('#loyalty-rules-form');
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const prev = { ...ops.loyalty.rules };
        const next = {
          enabled: form.querySelector('#lr-enabled').checked,
          cashbackPct: Number(form.querySelector('#lr-cashback').value) || 0,
          maxRedeemPct: Number(form.querySelector('#lr-max-redeem').value) || 0,
          welcomeBonus: L.base(form.querySelector('#lr-welcome').value,r.welcomeBonus),
          expireDays: Number(form.querySelector('#lr-expire').value) || 0,
          minOrderSum: L.base(form.querySelector('#lr-min-order').value,r.minOrderSum),
          autoCreditOnReady: form.querySelector('#lr-auto-ready').checked,
        };
        const res = await apiJson('/api/ops/loyalty/rules', {
          method: 'PATCH',
          body: JSON.stringify(next),
        });
        if (res.ok && res.data?.ok) {
          ops.loyalty.rules = res.data.rules;
          closeModal();
          renderLoyaltyPanel();
          toast(L.ui`Условия сохранены: кэшбэк ${next.cashbackPct}%`, async () => {
            const uRes = await apiJson('/api/ops/loyalty/rules', { method: 'PATCH', body: JSON.stringify(prev) });
            if (uRes.ok && uRes.data?.ok) {
              ops.loyalty.rules = uRes.data.rules;
              renderLoyaltyPanel();
            }
          });
        } else if (!res.blocked) {
          toast(res.data?.error || L.text('Не удалось сохранить условия'));
        }
      };
    }
    modal.classList.add('open');
  }

  async function findRelatedChat(orderIds=[],phone=''){
    const existing=allShownChats().find(c=>orderIds.includes(c.orderId)||c.pastOrders?.some(id=>orderIds.includes(id)))||
      allShownChats().find(c=>normPhone(phone)&&normPhone(c.clientPhone)===normPhone(phone));
    if(existing)return existing;
    const queries=[...orderIds.map(id=>({orderId:id})),...(phone?[{phone}]:[])];
    for(const query of queries){
      const params=new URLSearchParams({scope:'all',limit:'1',...query});
      const result=await apiJson('/api/ops/chats/list?'+params);
      if(result.ok&&result.data.chats?.length)return result.data.chats[0];
    }
    return null;
  }
  function jumpToChat(chat){
    if(!chat){toast(L.text('У этого клиента пока нет переписки в CRM'));return;}
    ops.activeInboxTab='chats';ops.chatFilter='all';ops.archivedOnly=false;ops.waitingOnly=false;ops.remindersOnly=false;ops.unreadOnly=false;ops.chatSearch='';ops.archivePage=0;ops.listPage=null;listSequence++;listInFlight='';
    B().switchView?.('inbox');selectChat(chat.id);
  }

  function enhanceClientCards() {
    const cards = document.querySelectorAll('#vip-grid .client-card');
    const isOwner = (B().getRole ? B().getRole() : 'owner') === 'owner';
    cards.forEach((card) => {
      card.querySelector('.client-loyalty-bar')?.remove();
      const phone = card.dataset.clientPhone || '';
      const name = card.dataset.clientName || '';
      const acct = findClientBalance(phone, name);
      const clientCalls = ops.calls.filter((c) => (phone && normPhone(c.phone) === normPhone(phone)) || (name && c.clientName && c.clientName.toLowerCase() === name.toLowerCase()));
      const orders=JSON.parse(card.dataset.orders||'[]');
      const clientChat = allShownChats().find(c=>orders.includes(c.orderId) || c.pastOrders?.some(id=>orders.includes(id))) ||
        allShownChats().find(c=>normPhone(phone)&&normPhone(c.clientPhone)===normPhone(phone));
      const bar = document.createElement('div');
      bar.className = 'client-loyalty-bar';
      bar.innerHTML = L.ui`
        <div class="clb-left">
          <span class="clb-lbl">Бонусы</span>
          <strong class="mono clb-val">${rub(acct.balance)}</strong>
          ${clientCalls.length ? L.ui`<span class="tag" style="font-size:10.5px;">Звонков: ${clientCalls.length}</span>` : ''}
        </div>
        <div class="clb-btns">
          ${clientChat||phone||orders.length ? L.ui('<button type="button" class="btn btn-ghost btn-xs" data-cl-chat="1">Чат</button>') : ''}
          ${phone ? L.ui('<button type="button" class="btn btn-ghost btn-xs" data-cl-call="1">Позвонить</button>') : ''}
          ${isOwner ? L.ui('<button type="button" class="btn btn-live btn-xs" data-cl-adj="500">+500 ₽</button>') : ''}
        </div>
      `;
      const chatJump = bar.querySelector('[data-cl-chat]');
      if(chatJump)chatJump.onclick=async()=>{chatJump.disabled=true;jumpToChat(clientChat||await findRelatedChat(orders,phone));chatJump.disabled=false;};
      const callBtn = bar.querySelector('[data-cl-call]');
      if (callBtn) {
        callBtn.onclick = () => makeMegafonCall({ phone, clientName: name });
      }
      const adjBtn = bar.querySelector('[data-cl-adj]');
      if (adjBtn) {
        adjBtn.onclick = async () => {
          const res = await apiJson('/api/ops/loyalty/tx', {
            method: 'POST',
            body: JSON.stringify({
              type: 'adjust',requestId:CrmSync.uid(),
              phone: acct.phone || phone,
              clientName: acct.name || name,
              amount: 500,
              note: L.text('Ручное начисление владельцем'),
            }),
          });
          if(!res.ok){toast(res.data?.error||L.text('Бонусы не начислены'));return}
          if (res.ok && res.data?.ok) {
            ops.loyalty = res.data.loyalty;
            renderLoyaltyPanel();
            enhanceClientCards();
            toast(L.ui`Начислено +${rub(500)} (${name})`);
          }
        };
      }
      const actions = card.querySelector('.client-actions');
      if (actions) card.insertBefore(bar, actions);
      else card.appendChild(bar);
    });
  }

  function enhanceOrderDrawer(drawer, order, { role }) {
    if (!drawer || !order || role === 'master') return;

    // 1. Call + Open Chat actions right below Client/Phone fields
    const actSlot = drawer.querySelector('#dr-ops-actions');
    if (actSlot) {
      const matchChat = allShownChats().find(c=>c.orderId===order.id || c.pastOrders?.includes(order.id)) ||
        allShownChats().find(c=>normPhone(order.clientPhone)&&normPhone(c.clientPhone)===normPhone(order.clientPhone));
      actSlot.innerHTML = `
        ${order.clientPhone ? L.ui('<button type="button" class="btn btn-live btn-sm" id="btn-dr-megafon-call">Позвонить (МегаФон ВАТС)</button>') : ''}
        ${matchChat||order.id ? L.ui('<button type="button" class="btn btn-ghost btn-sm" id="btn-dr-open-chat">Открыть чат')+(matchChat?' ('+esc(L.display(CHANNEL_META[matchChat.channel]?.label||matchChat.channel))+')':'')+'</button>' : ''}
      `;
      const callBtn = actSlot.querySelector('#btn-dr-megafon-call');
      if (callBtn) {
        callBtn.onclick = () => makeMegafonCall({
          phone: order.clientPhone,
          clientName: order.clientName,
          carHint: order.carModel,
          orderId: order.id,
        });
      }
      const chatBtn = actSlot.querySelector('#btn-dr-open-chat');
      if(chatBtn)chatBtn.onclick=async()=>{chatBtn.disabled=true;const chat=matchChat||await findRelatedChat([order.id],order.clientPhone);if(!chat){chatBtn.disabled=false;toast(L.text('У этого клиента пока нет переписки в CRM'));return;}document.getElementById('btn-close-drawer')?.click();jumpToChat(chat);};

    }

    // 1.5 Unified client calls & chat history inside Order Drawer!
    const commsSlot = drawer.querySelector('#dr-ops-comms');
    if (commsSlot) {
      const pNorm = normPhone(order.clientPhone);
      const lowName = String(order.clientName || '').trim().toLowerCase();
      const matchedCalls = ops.calls.filter((c) => (
        (c.orderId && c.orderId === order.id) ||
        (pNorm && normPhone(c.phone) === pNorm) ||
        (lowName && c.clientName && c.clientName.toLowerCase() === lowName)
      ));
      const matchedChat = allShownChats().find(c=>c.orderId===order.id || c.pastOrders?.includes(order.id)) ||
        allShownChats().find(c=>normPhone(order.clientPhone)&&normPhone(c.clientPhone)===normPhone(order.clientPhone));
      const acct = findClientBalance(order.clientPhone, order.clientName);

      if (matchedCalls.length || matchedChat) {
        commsSlot.innerHTML = L.ui`
          <div class="drawer-section">
            <div class="section-title">
              <span>История звонков и чата клиента</span>
              <span class="page-sub" style="margin:0;">Звонков: ${matchedCalls.length}${matchedChat ? L.ui` · Чат: ${esc(L.display(CHANNEL_META[matchedChat.channel]?.label || matchedChat.channel))}` : ''}</span>
            </div>
            ${matchedCalls.length ? `
              <div class="dr-calls-list">
                ${matchedCalls.slice(0, 3).map((c) => L.ui`
                  <div class="dr-call-item">
                    <div class="dr-call-top">
                      <span class="st-badge ${c.status === 'missed' ? 'st-tone-orange' : c.direction === 'in' ? 'st-tone-green' : 'st-tone-blue'}">${c.status === 'missed' ? L.text('Пропущен') : c.direction === 'in' ? L.text('Входящий') : L.text('Исходящий')}</span>
                      <span style="font-size:12px;"><strong>${esc(L.staffName(c.managerName))}</strong> (доб. ${esc(c.ext || '101')})</span>
                      <span class="mono" style="margin-left:auto;font-size:11px;color:var(--muted);">${fmtDuration(c.durationSec)} · ${esc(fmtTime(c.at))}</span>
                    </div>
                    ${c.note ? `<div class="page-sub" style="margin:4px 0;">${esc(L.display(c.note))}</div>` : ''}
                    ${c.status !== 'missed' && (c.recordingUrl||document.body.dataset.demo==='true') ? `<audio class="call-audio" style="width:100%;height:34px;margin-top:4px;" controls preload="none" src="/api/ops/calls/${encodeURIComponent(c.id)}/audio"></audio>` : ''}
                  </div>
                `).join('')}
              </div>
            ` : L.ui('<div class="page-sub">По этому клиенту пока нет записей звонков МегаФон ВАТС.</div>')}
            ${matchedChat && acct.balance > 0 ? L.ui`
              <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-live btn-sm" id="btn-dr-notify-bonus">Отправить баланс бонусов (${rub(acct.balance)}) в ${esc(L.display(CHANNEL_META[matchedChat.channel]?.label || L.text('чат')))}</button>
              </div>
            ` : ''}
          </div>
        `;
        const notifyBtn = commsSlot.querySelector('#btn-dr-notify-bonus');
        if (notifyBtn && matchedChat) {
          notifyBtn.onclick = async () => {
            const firstName = (order.clientName || L.text('Добрый день')).split(' ')[0];
            const msgText = L.ui`${firstName}, на вашем бонусном счёте студии ${B().getBrand?.() || ''} сейчас ${rub(acct.balance)}! Вы можете списать их на текущем или следующем визите (${order.carModel}).`;
            const waba = getWabaState(matchedChat);
            await sendChatReply(matchedChat, msgText, waba.isWaba && !waba.open);
          };
        }
      }
    }

    // 2. Loyalty balance & 1-click redeem inside Economics / Payment section
    const loySlot = drawer.querySelector('#dr-ops-loyalty');
    if (loySlot) {
      const rules = ops.loyalty?.rules || {};
      const acct = findClientBalance(order.clientPhone, order.clientName);
      const price = Number(order.price) || 0;
      const maxAllowed=rules.enabled?Math.max(0,Math.min(Studio.due(order),acct.balance,Math.round(price*Number(rules.maxRedeemPct||0)/100)-Number(order.bonusRedeemed||0))):0;
      const estCashback = rules.enabled && rules.autoCreditOnReady && price >= (Number(rules.minOrderSum) || 0)
        ? Math.round((price-(order.bonusRedeemed||0))*Number(rules.cashbackPct||0)/100)
        : 0;
      const alreadyCredited = (ops.loyalty?.creditedOrderIds || []).includes(order.id);

      loySlot.innerHTML = L.ui`
        <div class="dr-loyalty-box">
          <div class="dr-loy-top">
            <div>
              <div class="dr-loy-title">Программа лояльности клиента</div>
              <div class="dr-loy-sub">
                Баланс: <strong class="mono" style="color:var(--ink);">${rub(acct.balance)}</strong>
                · ${!normPhone(order.clientPhone)?L.text('Укажите телефон для бонусов'):alreadyCredited
                  ? L.ui('<span style="color:var(--live);">Кэшбэк по заказу начислен</span>')
                  : (estCashback > 0 ? L.ui`После полной оплаты и готовности начислим <strong class="mono" style="color:var(--live);">+${rub(estCashback)}</strong> (${Number(rules.cashbackPct) || 0}%)` : L.text('Кэшбэк не начисляется'))}
              </div>
            </div>
            ${maxAllowed > 0 ? L.ui`
              <button type="button" class="btn btn-live btn-sm" id="btn-dr-redeem-bonus">Списать ${rub(maxAllowed)}</button>
            ` : ''}
          </div>
        </div>
      `;

      const redBtn = loySlot.querySelector('#btn-dr-redeem-bonus');
      if (redBtn) {
        redBtn.onclick = async () => {
          if(CrmSync.pending()){toast(L.text('Дождитесь сохранения заказа'));return}
          redBtn.disabled=true;
          const res = await apiJson('/api/ops/loyalty/tx', {
            method: 'POST',
            body: JSON.stringify({
              type: 'redeem',requestId:CrmSync.uid(),
              phone: acct.phone || order.clientPhone,
              clientName: acct.name || order.clientName,
              amount: maxAllowed,
              orderId: order.id,
              note: L.ui`Списание бонусов по заказу ${order.carModel}`,
            }),
          });
          if (res.ok && res.data?.ok) {
            ops.loyalty = res.data.loyalty;
            await CrmSync.pull(true);
            toast(L.ui`Списано ${rub(maxAllowed)} бонусов в счёт заказа #${order.id}`);
          } else if (!res.blocked) {
            redBtn.disabled=false;
            toast(res.data?.error || L.text('Не удалось списать бонусы'));
          }
        };
      }
    }
  }


  // ── 3. TEAM, ROLES & 1-CLICK BLOCK (#view-security) ────────────────────────
  function renderSecurityView() {
    const host = document.getElementById('security-workspace');
    if (!host) return;

    const roleLabel = { owner: L.text('Владелец'), manager: L.text('Менеджер'), master: L.text('Мастер') };

    host.innerHTML = L.ui`
      <div class="sec-main-grid">
        <div class="panel staff-panel">
          <div class="section-title">
            <span>Сотрудники (${ops.staff.length})</span>
            <span class="staff-active">${L.text('Активны')} · ${ops.staff.filter(u=>u.active).length}</span>
          </div>

          <div class="staff-list">
            ${ops.staff.map((u) => L.ui`
              <div class="staff-row ${u.active ? '' : 'is-blocked'}" style="flex-wrap:wrap;">
                <span class="staff-avatar" aria-hidden="true">${esc(L.staffName(u.name||u.login).trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase())}</span>
                <div class="staff-info">
                  <div class="staff-head">
                    <strong>${esc(L.staffName(u.name))}</strong>
                    <span class="st-badge ${u.role === 'owner' ? 'st-tone-amber' : u.role === 'manager' ? 'st-tone-blue' : 'st-tone-muted'}">${esc(L.display(roleLabel[u.role] || u.role))}</span>
                    <span class="st-badge ${u.active ? 'st-tone-green' : 'st-tone-orange'}">${u.active ? L.text('Активен') : L.text('Заблокирован')}</span>
                  </div>
                  <div class="staff-meta">
                    <span class="mono">${esc(u.login)}</span>
                    ${u.ext ? L.ui` · <span class="mono">доб. ${esc(u.ext)}</span>` : ''}
                    ${u.lastLoginAt ? L.ui` · вход ${esc(fmtTime(u.lastLoginAt))}` : ''}
                  </div>
                </div>
                <div class="staff-actions" style="display:flex;gap:6px;align-items:center;">
                  <button type="button" class="btn btn-ghost btn-sm" data-edit-staff="${esc(u.id)}">Изменить</button>
                  ${u.role !== 'owner' && (ops.editingStaffId===u.id || !u.active) ? `
                    <button type="button" class="btn ${u.active ? 'btn-danger' : 'btn-live'} btn-sm" data-toggle-staff="${esc(u.id)}" data-next-active="${u.active ? '0' : '1'}">
                      ${u.active ? L.text('Заблокировать') : L.text('Разблокировать')}
                    </button>
                  ` : ''}
                </div>
                ${ops.editingStaffId === u.id ? L.ui`
                  <form class="staff-edit-inline" data-save-staff-form="${esc(u.id)}" style="width:100%;margin-top:10px;padding-top:10px;border-top:1px solid var(--border);display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                    <input name="password" type="password" class="input mono" placeholder="Новый пароль (пусто: не менять)" style="flex:1;min-width:190px;" />
                    <input name="ext" type="text" class="input mono" value="${esc(u.ext || '')}" placeholder="Доб. (101)" style="width:110px;" />
                    <button type="submit" class="btn btn-primary btn-sm">Сохранить</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-cancel-edit-staff="1">Отмена</button>
                  </form>
                ` : ''}
              </div>
            `).join('')}
          </div>

          <form id="add-staff-form" class="add-staff-form">
            <div class="section-title" style="margin-bottom:8px;">Добавить сотрудника</div>
            <div class="add-staff-grid">
              <input name="name" class="input" placeholder="Имя и фамилия *" required />
              <input name="login" class="input mono" placeholder="Логин *" required />
              <input name="password" class="input mono" type="password" placeholder="Пароль *" required />
              <select name="role" class="input">
                <option value="manager">Менеджер</option>
                <option value="master">Мастер</option>
              </select>
              <input name="ext" class="input mono" placeholder="Доб. номер (103)" />
              <button type="submit" class="btn btn-primary">Добавить</button>
            </div>
          </form>
        </div>

        <div class="panel">
          <div class="section-title">
            <span>Журнал действий</span>
            ${ops.security.latestBackup ? L.ui`<span class="page-sub" style="margin:0;">Бэкап: ${esc(fmtTime(ops.security.latestBackup.at))}</span>` : ''}
          </div>
          <div class="audit-list">
            ${ops.auditLogs.length ? ops.auditLogs.slice(0, 18).map((a) => `
              <div class="audit-row">
                <div class="audit-top">
                  <strong>${esc(L.staffName(a.actor))}</strong>
                  <span class="mono audit-time">${esc(fmtTime(a.at))}</span>
                </div>
                <div class="audit-act">${esc(L.audit(a.action))}</div>
              </div>
            `).join('') : L.ui('<div class="ops-empty">Событий пока нет</div>')}
          </div>
        </div>
      </div>
    `;

    host.querySelectorAll('[data-edit-staff]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.editStaff;
        ops.editingStaffId = ops.editingStaffId === id ? '' : id;
        renderSecurityView();
      };
    });
    host.querySelectorAll('[data-cancel-edit-staff]').forEach((btn) => {
      btn.onclick = () => {
        ops.editingStaffId = '';
        renderSecurityView();
      };
    });
    host.querySelectorAll('[data-save-staff-form]').forEach((form) => {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const id = form.dataset.saveStaffForm;
        const fd = new FormData(form);
        const password = String(fd.get('password') || '').trim();
        const ext = String(fd.get('ext') || '').trim();
        const payload = { ext };
        if (password) payload.password = password;
        const res = await apiJson(`/api/ops/staff/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        if (res.ok && res.data?.ok) {
          ops.staff = res.data.staff;
          ops.editingStaffId = '';
          await refreshBootstrap();
          renderSecurityView();
          toast(password ? L.text('Пароль и добавочный обновлены') : L.text('Добавочный номер обновлён'));
        } else if (!res.blocked) {
          toast(res.data?.error || L.text('Не удалось сохранить изменения'));
        }
      };
    });

    host.querySelectorAll('[data-toggle-staff]').forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.dataset.toggleStaff;
        const nextActive = btn.dataset.nextActive === '1';
        const res = await apiJson(`/api/ops/staff/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ active: nextActive }),
        });
        if (res.ok && res.data?.ok) {
          ops.staff = res.data.staff;
          await refreshBootstrap();
          renderSecurityView();
          const st = ops.staff.find((x) => x.id === id);
          toast(nextActive
            ? L.ui`Доступ разблокирован: ${st?.name || ''}`
            : L.ui`Сотрудник «${st?.name || ''}» заблокирован: все его сессии сброшены`);
        } else if (!res.blocked) {
          toast(res.data?.error || L.text('Не удалось изменить доступ'));
        }
      };
    });

    const addForm = host.querySelector('#add-staff-form');
    if (addForm) {
      addForm.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(addForm);
        const res = await apiJson('/api/ops/staff', {
          method: 'POST',
          body: JSON.stringify({
            name: fd.get('name'),
            login: fd.get('login'),
            password: fd.get('password'),
            role: fd.get('role'),
            ext: fd.get('ext'),
          }),
        });
        if (res.ok && res.data?.ok) {
          ops.staff = res.data.staff;
          addForm.reset();
          WorkUI.staffPane('staff');
          await refreshBootstrap();
          renderSecurityView();
          toast(L.text('Сотрудник добавлен: можно входить по его логину и паролю'));
        } else if (!res.blocked) {
          toast(res.data?.error || L.text('Не удалось добавить сотрудника'));
        }
      };
    }
  }

  // ── 4. REAL API CONFIGURATION CARDS (#ops-api-cards in #view-integrations) ─
  function renderOpsIntegrations() {
    const host = document.getElementById('ops-api-cards');
    if (!host) return;
    const origin = window.location.origin.startsWith('http') ? window.location.origin : L.text('https://ваш-домен.ru');
    const av = ops.integrations?.avito || {};
    const mx = ops.integrations?.max || {};
    const mf = ops.integrations?.megafon || {};
    const wa = ops.integrations?.whatsapp || {};
    window.mountVk(document.getElementById('vk-panel'),ops.integrations?.vk||{},apiJson,refreshBootstrap,toast);

    host.innerHTML = L.ui`
      <!-- Avito Messenger API -->
      <div class="panel">
        <div class="section-title">
          <span>Авито Messenger API</span>
          <span class="st-badge ${av.enabled ? 'st-tone-green' : 'st-tone-muted'}">${av.enabled ? L.text('Подключён') : L.text('Не подключён')}</span>
        </div>
        <p class="page-sub" style="margin-bottom:10px;">Приём и отправка сообщений Авито через OAuth2 API.</p>
        <div class="webhook-copy-row">
          <code class="mono">${esc(origin)}/api/webhooks/avito</code>
          <span class="page-sub">Секретный адрес регистрируется при синхронизации автоматически</span>
        </div>
        <div class="field-row">
          <div class="field"><label>Client ID</label><input id="api-av-cid" class="input mono" value="${esc(av.clientId || '')}" placeholder="client_id" /></div>
          <div class="field"><label>Account User ID</label><input id="api-av-uid" class="input mono" value="${esc(av.userId || '')}" placeholder="123456789" /></div>
        </div>
        <div class="field">
          <label>Client Secret ${av.hasSecret ? L.ui`(сохранён: ${esc(av.clientSecretMasked)})` : ''}</label>
          <input id="api-av-sec" class="input mono" type="password" placeholder="${av.hasSecret ? L.text('Оставьте пустым, чтобы не менять') : 'Client Secret'}" />
        </div>
        <div class="ops-api-foot">
          <label class="ops-check-row"><input type="checkbox" id="api-av-on" ${av.enabled ? 'checked' : ''} /><span>Активен</span></label>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-avito-sync">Подписать вебхук</button>
            <button type="button" class="btn btn-primary btn-sm" data-save-api="avito">Сохранить</button>
          </div>
        </div>
      </div>

      <!-- MAX Business Bot API -->
      <div class="panel">
        <div class="section-title">
          <span>MAX Бизнес-бот API</span>
          <span class="st-badge ${mx.enabled ? 'st-tone-green' : 'st-tone-muted'}">${mx.enabled ? L.text('Подключён') : L.text('Не подключён')}</span>
        </div>
        <p class="page-sub" style="margin-bottom:10px;">Подключение бизнес-бота MAX (<code>platform-api2.max.ru</code>).</p>
        <div class="webhook-copy-row">
          <code class="mono">${esc(origin)}/api/webhooks/max</code>
          <button type="button" class="btn btn-ghost btn-xs" data-copy-wh="${esc(origin)}/api/webhooks/max">Копировать</button>
        </div>
        <div class="field">
          <label>Bot Access Token ${mx.hasToken ? L.ui`(сохранён: ${esc(mx.botTokenMasked)})` : ''}</label>
          <input id="api-mx-tok" class="input mono" type="password" placeholder="${mx.hasToken ? L.text('Оставьте пустым, чтобы не менять') : 'Access Token'}" />
        </div>
        <div class="field">
          <label>Секрет вебхука</label>
          <input id="api-mx-sec" class="input mono" value="${esc(mx.webhookSecret || '')}" readonly />
        </div>
        <div class="ops-api-foot">
          <label class="ops-check-row"><input type="checkbox" id="api-mx-on" ${mx.enabled ? 'checked' : ''} /><span>Активен</span></label>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-max-subscribe">Подписать вебхук</button>
            <button type="button" class="btn btn-primary btn-sm" data-save-api="max">Сохранить</button>
          </div>
        </div>
      </div>

      <!-- Megafon VATS REST API -->
      <div class="panel">
        <div class="section-title">
          <span>МегаФон ВАТС</span>
          <span class="st-badge ${mf.enabled ? 'st-tone-green' : 'st-tone-muted'}">${mf.enabled ? L.text('Подключён') : L.text('Не подключён')}</span>
        </div>
        <p class="page-sub" style="margin-bottom:10px;">Исходящие звонки из CRM, карточка входящего вызова и записи разговоров.</p>
        <div class="webhook-copy-row">
          <code class="mono">${esc(origin)}/api/webhooks/megafon</code>
          <button type="button" class="btn btn-ghost btn-xs" data-copy-wh="${esc(origin)}/api/webhooks/megafon">Копировать</button>
        </div>
        <div class="field">
          <label>HTTPS-адрес API из кабинета ВАТС</label>
          <input id="api-mf-dom" class="input mono" value="${esc(mf.vatsDomain || '')}" placeholder="https://studio.megapbx.ru/sys/crm_api.wcgp" />
        </div>
        <div class="field">
          <label>Ключ CRM API ${mf.hasToken ? L.ui`(сохранён: ${esc(mf.crmTokenMasked)})` : ''}</label>
          <input id="api-mf-tok" class="input mono" type="password" placeholder="${mf.hasToken ? L.text('Оставьте пустым, чтобы не менять') : L.text('Ключ авторизации')}" />
        </div>
        <div class="field"><label>Ключ для авторизации в вашей CRM ${mf.hasCallbackToken?L.text('· сохранён'):''}</label><input id="api-mf-callback" class="input mono" type="password" placeholder="Отдельный секрет от 12 символов, тот же в ВАТС" /></div>
        <div class="ops-api-foot">
          <label class="ops-check-row"><input type="checkbox" id="api-mf-on" ${mf.enabled ? 'checked' : ''} /><span>Активен</span></label>
          <button type="button" class="btn btn-primary btn-sm" data-save-api="megafon">Сохранить</button><button type="button" id="btn-mega-check" class="btn btn-ghost btn-sm">Проверить АТС</button>
        </div>
      </div>

      <!-- Direct WhatsApp Business Cloud API -->
      <div class="panel">
        <div class="section-title">
          <span>WhatsApp Business · Cloud API</span>
          <span class="st-badge ${wa.enabled && wa.wabaStatus==='verified' ? 'st-tone-green' : 'st-tone-muted'}">${wa.enabled ? (wa.wabaStatus==='verified'?L.text('Ключ проверен'):L.text('Требуется проверка')) : L.text('Не подключён')}</span>
        </div>
        <p class="page-sub" style="margin-bottom:10px;">Прямое подключение через Meta, без посредников. ${document.body.dataset.demo==='true'?L.text('Подключение ключей отключено.'):''} Клиент настраивает свой бизнес-аккаунт и подписку на события messages.</p>
        <div class="webhook-copy-row">
          <code class="mono">${esc(origin)}/api/webhooks/whatsapp</code>
          <button type="button" class="btn btn-ghost btn-xs" data-copy-wh="${esc(origin)}/api/webhooks/whatsapp">Копировать</button>
        </div>
        <div class="field-row">
          <div class="field"><label>Phone Number ID (не номер телефона)</label><input id="api-wa-phone" class="input mono" inputmode="numeric" value="${esc(wa.phoneId||'')}" /></div>
          <div class="field"><label>WhatsApp Business Account ID (WABA ID)</label><input id="api-wa-waba" class="input mono" inputmode="numeric" value="${esc(wa.wabaId||'')}" /></div>
        </div>
        <div class="field"><label>Access Token ${wa.hasKey?L.text('· сохранён'):''}</label><input id="api-wa-key" class="input mono" type="password" autocomplete="off" placeholder="${wa.hasKey?L.text('Оставьте пустым, чтобы не менять'):L.text('Токен Meta')}" /></div>
        <div class="field"><label>App Secret ${wa.hasAppSecret?L.text('· сохранён'):''}</label><input id="api-wa-app-secret" class="input mono" type="password" autocomplete="off" placeholder="Секрет приложения Meta" /></div>
        <div class="field"><label>Verify Token ${wa.hasVerifyToken?L.text('· сохранён'):''}</label><input id="api-wa-verify" class="input mono" type="password" autocomplete="off" placeholder="Придумайте случайную строку от 12 символов и укажите в Meta" /></div>
        <div class="field"><label>Версия Graph API</label><input id="api-wa-version" class="input mono" value="${esc(wa.apiVersion||'v27.0')}" /></div>
        <p class="page-sub">${wa.phoneDisplay?esc(wa.phoneDisplay)+' · ':''}Загружено одобренных текстовых шаблонов: ${wa.templates?.length||0}. Без переменных и кнопок.</p>
        <div class="ops-api-foot">
          <label class="ops-check-row"><input type="checkbox" id="api-wa-on" ${wa.enabled ? 'checked' : ''} /><span>Активен</span></label>
          <button type="button" class="btn btn-primary btn-sm" data-save-api="whatsapp">Сохранить</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-wa-check">Проверить ключ</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-wa-forget">Удалить ключ</button>
        </div>
      </div>
    `;

    WorkUI.integrations();
    host.querySelectorAll('[data-copy-wh]').forEach((btn) => {
      btn.onclick = async () => {
        await B().copyToClipboard?.(btn.dataset.copyWh);
        toast(L.text('Webhook URL скопирован'));
      };
    });

    const avSyncBtn = host.querySelector('#btn-avito-sync');
    if (avSyncBtn) {
      avSyncBtn.onclick = async () => {
        avSyncBtn.disabled = true;
        const res = await apiJson('/api/ops/integrations/avito/sync', { method: 'POST', body: JSON.stringify({}) });
        avSyncBtn.disabled = false;
        if (res.ok && res.data?.ok) {
          await refreshBootstrap();
          toast(L.ui`Авито: добавлено ${res.data.imported}, всего ${res.data.total}${res.data.webhookSubscribed ? L.text(', вебхук активен') : L.text(', вебхук не подтверждён')}${res.data.warning ? ' · '+res.data.warning : ''}`);
        } else if (!res.blocked && !res.authRequired) {
          toast(res.data?.error || L.text('Сохраните ключи Авито перед синхронизацией'));
        }
      };
    }

    const maxSubBtn = host.querySelector('#btn-max-subscribe');
    if (maxSubBtn) {
      maxSubBtn.onclick = async () => {
        maxSubBtn.disabled = true;
        const res = await apiJson('/api/ops/integrations/max/subscribe', { method: 'POST', body: JSON.stringify({}) });
        maxSubBtn.disabled = false;
        if (res.ok && res.data?.ok) {
          await refreshBootstrap();
          toast(L.text('Боевой вебхук MAX успешно зарегистрирован'));
        } else if (!res.blocked && !res.authRequired) {
          toast(res.data?.error || L.text('Сохраните Bot Token MAX перед подпиской'));
        }
      };
    }

    const megaCheck=host.querySelector('#btn-mega-check');megaCheck.onclick=async()=>{megaCheck.disabled=true;const res=await apiJson('/api/ops/integrations/megafon/check',{method:'POST',body:'{}'});megaCheck.disabled=false;toast(res.ok?L.text('АТС ответила, внутренних номеров: ')+res.data.accounts.length:res.data?.error||L.text('Ошибка АТС'));};
    const waCheck=host.querySelector('#btn-wa-check');
    waCheck.onclick=async()=>{waCheck.disabled=true;const res=await apiJson('/api/ops/integrations/whatsapp/check',{method:'POST',body:'{}'});waCheck.disabled=false;if(res.ok){ops.integrations=res.data.integrations;renderOpsIntegrations();toast(res.data.message)}else toast(res.data?.error||L.text('Не удалось проверить WhatsApp'));};
    host.querySelector('#btn-wa-forget').onclick=async()=>{if(!confirm(L.text('Отключить WhatsApp и удалить сохранённые ключи? История останется.')))return;const res=await apiJson('/api/ops/integrations',{method:'PATCH',body:JSON.stringify({channel:'whatsapp',config:{forget:true}})});if(res.ok){ops.integrations=res.data.integrations;renderOpsIntegrations();toast(L.text('Ключи удалены'))}else toast(res.data?.error||L.text('Не удалось удалить ключи'));};
    host.querySelectorAll('[data-save-api]').forEach((btn) => {
      btn.onclick = async () => {
        const ch = btn.dataset.saveApi;
        let config = {};
        if (ch === 'avito') {
          config = {
            enabled: host.querySelector('#api-av-on').checked,
            clientId: host.querySelector('#api-av-cid').value,
            userId: host.querySelector('#api-av-uid').value,
            clientSecret: host.querySelector('#api-av-sec').value,
          };
        } else if (ch === 'max') {
          config = {
            enabled: host.querySelector('#api-mx-on').checked,
            botToken: host.querySelector('#api-mx-tok').value,
          };
        } else if (ch === 'megafon') {
          config = {
            enabled: host.querySelector('#api-mf-on').checked,
            vatsDomain: host.querySelector('#api-mf-dom').value,
            crmToken: host.querySelector('#api-mf-tok').value,
            callbackToken:host.querySelector('#api-mf-callback').value,
          };
        } else if (ch === 'whatsapp') {
          config = {
            enabled: host.querySelector('#api-wa-on').checked,
            phoneId:host.querySelector('#api-wa-phone').value,
            wabaId:host.querySelector('#api-wa-waba').value,
            token:host.querySelector('#api-wa-key').value,
            appSecret:host.querySelector('#api-wa-app-secret').value,
            verifyToken:host.querySelector('#api-wa-verify').value,
            apiVersion:host.querySelector('#api-wa-version').value,
          };
        }
        const res = await apiJson('/api/ops/integrations', {
          method: 'PATCH',
          body: JSON.stringify({ channel: ch, config }),
        });
        if (res.ok && res.data?.ok) {
          ops.integrations = res.data.integrations;
          syncBadges();
          renderOpsIntegrations();
          toast(L.ui`Настройки ${ch.toUpperCase()} сохранены на сервере`);
        } else if (!res.blocked) {
          toast(res.data?.error || L.text('Не удалось сохранить настройки'));
        }
      };
    });
  }

  // ── 5. AUTH LOGIN MODAL & BLOCKED OVERLAY HANDLERS ─────────────────────────
  function openAuthModal(locked = false) {
    const modal = document.getElementById('auth-login-modal');
    const closeBtn = document.getElementById('btn-close-auth-modal');
    const errEl = document.getElementById('auth-login-err');
    if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
    if (closeBtn) closeBtn.style.display = locked ? 'none' : '';
    document.getElementById('btn-auth-logout').style.display=ops.sessionUser?'':'none';
    modal?.classList.add('open');
  }

  function closeAuthModal() {
    if (ops.security.requireLogin && !ops.sessionUser) return;
    document.getElementById('auth-login-modal')?.classList.remove('open');
  }

  let lookupChatId='',lookupSequence=0;
  function openClientLookup(chat=null,phone=null,auto=false){
    const modal=document.getElementById('chat-client-lookup-modal'),inp=document.getElementById('chat-client-phone'),out=document.getElementById('chat-client-lookup-result');
    if(!modal||!inp||!out)return;
    lookupSequence++;lookupChatId=chat?.id||'';inp.value=phone||chat?.clientPhone||'';out.textContent='';
    const btn=document.querySelector('#chat-client-lookup-form button[type=submit]');if(btn)btn.disabled=false;
    modal.classList.add('open');inp.focus();if(auto)document.getElementById('chat-client-lookup-form')?.requestSubmit();
  }
  let workflowId='';
  function openWorkflow(chat){
    workflowId=chat.id;
    document.getElementById('chat-internal-note').value=chat.internalNote||'';
    const when=document.getElementById('chat-remind-at');when.value=chat.remindAt?new Date(Date.parse(chat.remindAt)-new Date(chat.remindAt).getTimezoneOffset()*60000).toISOString().slice(0,16):'';
    document.getElementById('chat-workflow-modal').classList.add('open');
  }
  function renderBays(){
    const day=document.getElementById('chat-bay-date').value,out=document.getElementById('chat-bay-availability');
    const start=day===Studio.day()?Math.max(540,Studio.nowMinutes()):540;
    out.innerHTML=(B().getBays?.()||[]).map(b=>{
      const orders=B().getOrders?.()||[];
      const booked=Studio.busySlots(orders,b.id,day);
      const free=Studio.freeSlots(orders,b.id,day,start);
      const blocks=booked.map(slot=>'<span class="bay-busy" style="left:'+((slot.start-540)/7.2)+'%;width:'+((slot.end-slot.start)/7.2)+'%"></span>').join('');
      return '<div class="bay-availability-card"><strong>'+esc(L.display(b.name))+'</strong><span class="page-sub">'+esc(L.display(b.spec))+'</span><div class="bay-track">'+blocks+'</div><div class="bay-ticks"><span>09:00</span><span>15:00</span><span>21:00</span></div><div class="bay-free-times">'+(free.length?free.map(s=>'<span>'+Studio.clock(s.start)+'–'+Studio.clock(s.end)+'</span>').join(''):L.ui('<span class="bay-no-free">Нет свободных окон</span>'))+'</div></div>';
    }).join('');
  }
  async function openBays(){
    const inp=document.getElementById('chat-bay-date');inp.min=Studio.day();inp.value=Studio.day();
    document.getElementById('chat-bays-modal').classList.add('open');renderBays();
    await CrmSync.pull(true);if(document.getElementById('chat-bays-modal').classList.contains('open'))renderBays();
  }
  let statsSeq=0;
  const statsFilter={days:7,channel:'all',manager:'all'};
  async function renderManagerStats(){
    const root=document.getElementById('manager-stats-panel');
    if(!root || root.hidden || B().getRole?.()!=='owner')return;
    if(!root.querySelector('#manager-stat-period')){
      root.innerHTML=L.ui`
        <div class="team-tools">
          <div id="manager-stat-period" role="group" aria-label="Период отчёта">
            ${[1,7,30].map((n,i)=>`<button type="button" data-days="${n}" aria-pressed="${statsFilter.days===n}">${L.text(['Сегодня','7 дней','30 дней'][i])}</button>`).join('')}
          </div>
          <select class="input" id="manager-stat-channel" aria-label="Канал">
            <option value="all">Все каналы</option><option value="vk">ВК</option><option value="avito">Авито</option>
            <option value="max">MAX</option><option value="whatsapp">WhatsApp</option><option value="calls">Звонки</option>
          </select>
          <select class="input" id="manager-stat-person" aria-label="Сотрудник"><option value="all">Все сотрудники</option></select>
        </div>
        <div id="manager-stat-rows"></div>
        <details class="team-method">
          <summary>Как считаются показатели</summary>
          <p>Ответы и обращения · рабочие часы 09:00–21:00</p>
          <p>Ответы считаются с первого входящего сообщения до ответа сотрудника. Запись — связанная заявка с бронью или принятая в работу. Ответы без известного сотрудника выделяются отдельно.</p>
          <p>В общей конверсии каждый обработанный диалог учитывается один раз.</p>
        </details>`;
      const picker=root.querySelector('#manager-stat-period');
      picker.onclick=e=>{
        const option=e.target.closest('[data-days]');
        if(!option || statsFilter.days===+option.dataset.days)return;
        statsFilter.days=+option.dataset.days;
        picker.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===option)));
        renderManagerStats();
      };
      for(const [id,key] of [['channel','channel'],['person','manager']]){
        const field=root.querySelector('#manager-stat-'+id);
        field.value=statsFilter[key];
        field.onchange=()=>{
          statsFilter[key]=field.value;
          renderManagerStats();
        };
      }
      root.querySelector('#manager-stat-rows').onclick=e=>{
        const btn=e.target.closest('button');
        if(!btn || B().getRole?.()!=='owner')return;
        if(btn.dataset.statChannel){
          const field=root.querySelector('#manager-stat-channel');
          field.value=btn.dataset.statChannel;
          field.dispatchEvent(new Event('change'));
          picker.scrollIntoView({block:'nearest'});
        }else if(btn.dataset.queue){
          const list=root.querySelector('#queue-'+btn.dataset.queue);
          const show=list.hidden;
          root.querySelectorAll('[data-queue]').forEach(item=>item.setAttribute('aria-expanded',String(item===btn&&show)));
          root.querySelectorAll('.team-queue').forEach(item=>item.hidden=item!==list||!show);
          if(show)list.scrollIntoView({block:'nearest'});
        }else if(btn.dataset.statChat){
          jumpToChat({id:btn.dataset.statChat});
        }else if(btn.dataset.statCall){
          const calls=[...ops.calls].sort((a,b)=>(b.at||'').localeCompare(a.at||''));
          const index=calls.findIndex(c=>c.id===btn.dataset.statCall);
          if(index<0)return;
          ops.activeInboxTab='calls';
          ops.callArchive=index>=80;
          ops.callSearch=calls[index].phone||L.display(calls[index].clientName)||calls[index].at;
          ops.callFilter='missed';
          ops.callPage=0;
          B().switchView('inbox');
        }
      };
    }
    const seq=++statsSeq,params=new URLSearchParams({from:Studio.day(new Date(),1-statsFilter.days),to:Studio.day(),channel:statsFilter.channel});
    const out=root.querySelector('#manager-stat-rows');
    out.setAttribute('aria-busy','true');
    const result=await apiJson('/api/ops/manager-stats?'+params);
    if(seq!==statsSeq || B().getRole?.()!=='owner')return;
    out.setAttribute('aria-busy','false');
    if(!result.ok || !result.data?.summary){
      out.textContent=L.error(result.data?.error)||L.text('Не удалось загрузить статистику');
      return;
    }
    const {rows,summary,breakdown}=result.data;
    const employees=rows.filter(r=>r.id!=='unassigned');
    const person=root.querySelector('#manager-stat-person');
    const choices=L.ui('<option value="all">Все сотрудники</option>')+
      employees.map(r=>`<option value="${esc(r.id)}">${esc(L.staffName(r.name))}</option>`).join('');
    if(person.innerHTML!==choices)person.innerHTML=choices;
    const manager=employees.find(r=>r.id===statsFilter.manager);
    statsFilter.manager=manager?.id||'all';
    person.value=statsFilter.manager;
    const selected=manager?[manager]:rows.slice().sort((a,b)=>
      (statsFilter.channel==='calls' ? b.accepted+b.missed-a.accepted-a.missed : b.handled-a.handled || b.unanswered-a.unanswered)
      || (b.role==='manager')-(a.role==='manager'));
    const detail=manager ? breakdown?.staff.find(r=>r.id===manager.id) : breakdown?.team;
    const missedIds=new Set(breakdown?.missedCalls.filter(c=>!manager||c.staffId===manager.id).map(c=>c.id));
    const missed=ops.calls.filter(c=>missedIds.has(c.id)).sort((a,b)=>b.at.localeCompare(a.at));
    const snapshot=JSON.stringify([statsFilter,selected,summary,detail,missed]);
    if(out._snapshot===snapshot && out.children.length)return;
    const expanded=new Set([...out.querySelectorAll('details[open]')].map(el=>el.dataset.staffId));
    if(manager)expanded.add(manager.id);
    const queue=out.querySelector('[data-queue][aria-expanded=true]')?.dataset.queue;
    out.innerHTML=ReportUI.team(manager||summary,selected,statsFilter.channel,esc,expanded,
      {...detail,missed,fmtTime,queue});
    out._snapshot=snapshot;
    StudioMotion.enter(out,'.report-hero,.report-kpi,.team-person,.report-unassigned');
  }
  function wireStaticEvents() {
    const wf=document.getElementById('chat-workflow-modal'),wfClose=()=>{workflowId='';wf?.classList.remove('open');};
    wf?.querySelector('[data-close-workflow]')?.addEventListener('click',wfClose);
    wf?.addEventListener('click',e=>{if(e.target===wf)wfClose();});
    const wfForm=document.getElementById('chat-workflow-form');
    if(wfForm)wfForm.onsubmit=async e=>{e.preventDefault();const chat=findChat(workflowId);if(!chat)return;const value=document.getElementById('chat-remind-at').value;const btn=wfForm.querySelector('[type=submit]');btn.disabled=true;const ok=await chatWorkflow(chat,{internalNote:document.getElementById('chat-internal-note').value,remindAt:value?new Date(value).toISOString():null});btn.disabled=false;if(ok)wfClose();};
    const clear=document.getElementById('chat-reminder-clear');if(clear)clear.onclick=()=>{document.getElementById('chat-remind-at').value='';};
    const bm=document.getElementById('chat-bays-modal'),closeBays=()=>bm?.classList.remove('open');
    bm?.querySelector('[data-close-bays]')?.addEventListener('click',closeBays);bm?.addEventListener('click',e=>{if(e.target===bm)closeBays();});
    document.getElementById('chat-bay-date')?.addEventListener('change',renderBays);

    const lookupModal=document.getElementById('chat-client-lookup-modal');
    const closeLookup=()=>{lookupSequence++;lookupChatId='';lookupModal?.classList.remove('open');};
    const closeLookupBtn=document.getElementById('btn-close-chat-client-lookup');if(closeLookupBtn)closeLookupBtn.onclick=closeLookup;
    if(lookupModal)lookupModal.onclick=e=>{if(e.target===lookupModal)closeLookup();};
    const managerLookup=document.getElementById('btn-manager-client-lookup');if(managerLookup)managerLookup.onclick=()=>openClientLookup(null);
    const account=document.getElementById('btn-manager-account');if(account)account.onclick=()=>{account.closest('details').open=false;openAuthModal(false);};
    const previewOwner=document.getElementById('btn-manager-preview-owner');if(previewOwner)previewOwner.onclick=()=>{if(!ops.sessionUser&&document.body.dataset.demo==='true'){previewOwner.closest('details').open=false;B().setRole?.('owner');}};
    const lookupForm=document.getElementById('chat-client-lookup-form');
    let lookupPage=null,lookupQuery='';
    const lookupOut=()=>document.getElementById('chat-client-lookup-result');
    const phoneKey=p=>{const n=normPhone(p);return /^9\d{9}$/.test(n)?'7'+n:n};
    function renderLookupCard(c,seq){
      const out=lookupOut();if(!out||lookupSequence!==seq)return;
      const chat=findChat(lookupChatId);
      const phone=phoneKey(c.phone),verified=Boolean(phone&&chat?.clientPhone&&phoneKey(chat.clientPhone)===phone);
      const canLink=Boolean(phone&&chat&&!chat.clientPhone);
      const back=lookupPage?.total>1?L.ui('<button type="button" class="btn btn-ghost btn-sm" id="btn-lookup-back">‹ К результатам</button>'):'';
      const history=(c.history||[]).map(v=>'<div><span class="page-sub">'+esc(v.date||'')+(v.number?' · '+esc(v.number):'')+'</span><br>'+esc(v.car||L.text('Автомобиль'))+' · '+esc(L.display((v.services||[]).join(', ')))+'</div>').join('');
      out.innerHTML=back+'<div class="lookup-client-card"><div class="lookup-client-name">'+esc(L.display(c.name))+'</div><div class="page-sub mono">'+esc(c.phone||L.text('Телефон не указан'))+L.ui('</div><div class="lookup-bonus"><span>Доступно бонусов</span><strong>')+rub(c.balance)+'</strong></div>'+(c.cars?.length?'<div class="lookup-cars">'+c.cars.map(car=>'<div>🚘 '+esc(car)+'</div>').join('')+'</div>':'')+(c.lastVisit?L.ui('<div class="page-sub">Последний визит: ')+esc(c.lastVisit)+(c.lastService?' · '+esc(c.lastService):'')+'</div>':'')+(c.services?.length?L.ui('<div class="lookup-services"><strong>Услуги</strong><div>')+c.services.map(x=>'<span>'+esc(x)+'</span>').join('')+'</div></div>':'')+(history?L.ui('<div class="lookup-history"><strong>Последние визиты</strong>')+history+'</div>':'')+(canLink?L.ui('<button type="button" class="btn btn-primary" id="btn-link-chat-client">Связать с диалогом</button>'):'')+(verified?L.ui('<button type="button" class="btn btn-ghost" id="btn-draft-bonus">Баланс в сообщение</button>'):'')+(chat&&phone&&!canLink&&!verified?L.ui('<p class="page-sub">Номер не совпадает с текущим диалогом. Отправка баланса недоступна.</p>'):'')+'</div>';
      const backBtn=document.getElementById('btn-lookup-back');if(backBtn)backBtn.onclick=()=>renderLookupResults(seq);
      const link=document.getElementById('btn-link-chat-client'),chatId=lookupChatId;
      const bonus=document.getElementById('btn-draft-bonus');if(bonus)bonus.onclick=()=>{if(ops.activeChatId===chatId){ops.draftText=[ops.draftText,L.text('Ваш баланс бонусов: ')+rub(c.balance)+'.'].filter(Boolean).join('\n');closeLookup();renderInbox();document.getElementById('chat-reply-input')?.focus();}};
      if(link)link.onclick=async()=>{link.disabled=true;const r=await apiJson('/api/ops/chats/'+encodeURIComponent(chatId)+'/link-client',{method:'POST',body:JSON.stringify({phone:c.phone})});if(seq!==lookupSequence)return;if(r.ok){closeLookup();await CrmSync.pull(true);await refreshBootstrap();toast(L.text('Клиент связан с диалогом'));}else{link.disabled=false;toast(r.data?.error||L.text('Не удалось связать клиента'));}};
    }
    function renderLookupResults(seq){
      const out=lookupOut();if(!lookupPage||!out||seq!==lookupSequence)return;
      const {clients,total,offset,limit}=lookupPage;
      if(!total){out.textContent=L.text('По этому запросу клиентов не найдено.');return;}
      if(total===1&&clients.length===1){renderLookupCard(clients[0],seq);return;}
      out.innerHTML=L.ui('<div class="lookup-result-count">Найдено: ')+esc(String(total))+'</div><div class="lookup-results">'+clients.map((c,i)=>'<button type="button" class="lookup-result-row" data-lookup-index="'+i+'"><span class="lookup-result-avatar">'+esc(String(c.name||L.text('К')).split(/\s+/).slice(0,2).map(p=>p[0]||'').join('').toUpperCase())+'</span><span class="lookup-result-text"><strong>'+esc(L.display(c.name))+'</strong><span>'+esc(c.phone||L.text('Телефон не указан'))+'</span><small>'+esc((c.cars||[]).join(', ')||c.lastService||'')+'</small></span><span class="lookup-result-arrow">›</span></button>').join('')+'</div>'+(total>limit?'<div class="chat-archive-pages"><button type="button" class="btn btn-ghost btn-sm" id="btn-lookup-prev" '+(offset===0?'disabled':'')+L.ui('>Назад</button><span>')+String(Math.floor(offset/limit)+1)+' / '+String(Math.ceil(total/limit))+'</span><button type="button" class="btn btn-ghost btn-sm" id="btn-lookup-next" '+(offset+limit>=total?'disabled':'')+L.ui('>Далее</button></div>'):'');
      out.querySelectorAll('[data-lookup-index]').forEach(btn=>btn.onclick=()=>renderLookupCard(clients[Number(btn.dataset.lookupIndex)],seq));
      const prev=document.getElementById('btn-lookup-prev'),next=document.getElementById('btn-lookup-next');
      if(prev)prev.onclick=()=>searchClients(lookupQuery,Math.max(0,offset-limit));
      if(next)next.onclick=()=>searchClients(lookupQuery,offset+limit);
    }
    async function searchClients(query,offset=0){
      const seq=++lookupSequence,out=lookupOut(),btn=lookupForm.querySelector('button[type=submit]');
      lookupQuery=query;btn.disabled=true;out.textContent=L.text('Ищем клиента…');
      const res=await apiJson('/api/ops/clients/search',{method:'POST',body:JSON.stringify({query,offset,limit:20})});
      if(seq!==lookupSequence)return;btn.disabled=false;
      if(!res.ok){out.textContent=res.data?.error||L.text('Не удалось найти клиента');return;}
      lookupPage=res.data;renderLookupResults(seq);
    }
    if(lookupForm)lookupForm.onsubmit=e=>{e.preventDefault();void searchClients(document.getElementById('chat-client-phone').value.trim());};
    // Inbox mode tabs (Chats | Calls)
    document.querySelectorAll('#inbox-mode-tabs [data-inbox-tab]').forEach((btn) => {
      btn.onclick = () => {
        ops.activeInboxTab = btn.dataset.inboxTab;
        renderInbox();
      };
    });

    // Open Loyalty Settings Modal button
    const openLoyBtn = document.getElementById('btn-open-loyalty-settings');
    if (openLoyBtn) openLoyBtn.onclick = () => openLoyaltySettingsModal();
    const loyBackdrop = document.getElementById('loyalty-settings-modal');
    if (loyBackdrop) {
      loyBackdrop.onclick = (e) => {
        if (e.target.id === 'loyalty-settings-modal') loyBackdrop.classList.remove('open');
      };
    }

    // Top backup button in Team view
    const topBackupBtn = document.getElementById('btn-run-backup-top');
    if (topBackupBtn) {
      topBackupBtn.onclick = async () => {
        topBackupBtn.disabled = true;
        const res = await apiJson('/api/ops/backup', { method: 'POST' });
        topBackupBtn.disabled = false;
        if (res.ok && res.data?.ok) {
          await refreshBootstrap();
          renderSecurityView();
          toast(L.ui`Резервная копия создана: ${res.data.file}`);
        } else if (!res.blocked && !res.authRequired) {
          toast(res.data?.error || L.text('Не удалось создать бэкап'));
        }
      };
    }

    // Open Auth Modal button
    const openBtn1 = document.getElementById('btn-open-auth-modal');
    if (openBtn1) openBtn1.onclick = () => openAuthModal(false);

    const closeBtn = document.getElementById('btn-close-auth-modal');
    if (closeBtn) closeBtn.onclick = closeAuthModal;
    const authBackdrop = document.getElementById('auth-login-modal');
    if (authBackdrop) {
      authBackdrop.onclick = (e) => {
        if (e.target.id === 'auth-login-modal') closeAuthModal();
      };
    }

    // Real server login form
    const loginForm = document.getElementById('auth-login-form');
    if (loginForm) {
      loginForm.onsubmit = async (e) => {
        e.preventDefault();
        const errEl = document.getElementById('auth-login-err');
        const login = document.getElementById('auth-login-inp').value.trim();
        const password = document.getElementById('auth-pass-inp').value.trim();
        const resp = await fetch('/api/ops/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ login, password }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.ok) {
          if (errEl) {
            errEl.textContent = data.error || L.text('Ошибка входа');
            errEl.style.display = 'block';
          }
          if (data.blocked) {
            document.getElementById('auth-login-modal')?.classList.remove('open');
            showBlockedOverlay(data.error);
          }
          return;
        }
        ops.sessionUser = data.user;
        hideBlockedOverlay();
        document.getElementById('auth-login-modal')?.classList.remove('open');
        loginForm.reset();
        if (data.user.role === 'manager') {
          B().setRole?.('manager', { managerId: data.user.id });
          B().setSessionLock?.(true);
        } else if (data.user.role === 'master') {
          B().setRole?.('master', { masterName: data.user.name });
          B().setSessionLock?.(true);
        } else {
          B().setSessionLock?.(false);
          B().setRole?.('owner');
        }
        ops.rev = 0;
        await refreshBootstrap();
        toast(L.ui`Выполнен вход: ${L.staffName(data.user.name)}`);
      };
    }

    // Logout button
    const logoutBtn = document.getElementById('btn-auth-logout');
    if (logoutBtn) {
      logoutBtn.onclick = async () => {
        const result=await apiJson('/api/ops/auth/logout',{method:'POST'});
        if(result.ok)location.reload();
        else toast(L.text('Выход не подтверждён. Повторите после восстановления связи.'));
      };
    }

    // Blocked overlay recovery buttons
    const swOwner = document.getElementById('btn-blocked-switch-owner');
    if (swOwner) {
      swOwner.onclick = async () => {
        await fetch('/api/ops/auth/logout', { method: 'POST' });
        ops.sessionUser = null;
        B().setSessionLock?.(false);
        hideBlockedOverlay();
        B().setRole?.('owner');
        ops.rev = 0;
        await refreshBootstrap();
        toast(L.text('Возврат в режим Владельца студии'));
      };
    }
    const relogBtn = document.getElementById('btn-blocked-relogin');
    if (relogBtn) {
      relogBtn.onclick = () => {
        hideBlockedOverlay();
        openAuthModal(false);
      };
    }
  }

  window.OPS_MODULE = {
    refreshBootstrap,
    apiJson,
    updateLoyalty: data=>{ops.loyalty=data},
    getConnectedApiCount,
    balanceFor:findClientBalance,
    renderView: (viewId) => {
      if (viewId === 'inbox') renderInbox();
      if(viewId==='analytics')renderManagerStats();
      if (viewId === 'clients') { renderLoyaltyPanel(); enhanceClientCards(); }
      if (viewId === 'security') renderSecurityView();
      if (viewId === 'integrations') renderOpsIntegrations();
    },
    renderLoyaltyPanel,
    enhanceClientCards,
    enhanceOrderDrawer,
    onRoleChanged: (role, managerId) => {
      if (!ops.loaded) return;
      if (role === 'manager') {
        const u = ops.staff.find((x) => x.id === managerId);
        if (u && !u.active) {
          showBlockedOverlay(L.ui`Доступ сотрудника «${L.staffName(u.name)}» заблокирован владельцем студии`);
          return;
        }
      }
      hideBlockedOverlay();
      renderCurrentViewIfOps();
    },
  };

  document.addEventListener('DOMContentLoaded', () => {
    CrmSync.reset();
    wireStaticEvents();
    let refreshing = true, resumePending = false;
    const liveRefresh = async (onResume = false) => {
      if (document.hidden || ops.blockedInfo || (ops.security.requireLogin && !ops.sessionUser)) return;
      if (refreshing) { if(onResume) resumePending=true; return; }
      refreshing=true;
      try { await refreshBootstrap({silent:true,poll:true}); }
      catch { CrmSync.offline(); }
      finally {
        refreshing=false;
        if(resumePending){resumePending=false;void liveRefresh();}
      }
    };
    refreshBootstrap().catch(()=>CrmSync.offline()).finally(()=>{
      refreshing=false;
      if(resumePending){resumePending=false;void liveRefresh();}
    });
    // Mobile browsers suspend background timers; catch up immediately on returning.
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)void liveRefresh(true);});
    window.addEventListener('focus',()=>void liveRefresh(true));
    window.addEventListener('pageshow',()=>void liveRefresh(true));
    window.addEventListener('online',()=>void liveRefresh(true));
    window.addEventListener('resize',()=>requestAnimationFrame(fitMobileChat));
    window.visualViewport?.addEventListener('resize',()=>requestAnimationFrame(fitMobileChat));
    setInterval(()=>{updateChatClock();void liveRefresh();}, 4000);
  });
})();
