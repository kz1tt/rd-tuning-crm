(() => {
  'use strict';

  const CHANNEL_META = {
    avito: { label: 'Авито', badgeClass: 'ch-avito', note: 'Авито Messenger API' },
    max: { label: 'MAX', badgeClass: 'ch-max', note: 'MAX Business Bot API' },
    whatsapp: { label: 'WhatsApp', badgeClass: 'ch-wa', note: 'WhatsApp Business API' },
  };

  const WABA_TEMPLATES = [
    { id: 'ready', label: 'Авто готов к выдаче', text: 'Здравствуйте! Работы по вашему автомобилю завершены, контроль качества пройден. Подскажите, в какое время вам удобно забрать машину?' },
    { id: 'remind', label: 'Напоминание о записи', text: 'Добрый день! Напоминаем о записи в нашу детейлинг-студию. Бокс зарезервирован за вами — ждём вас!' },
    { id: 'bonus', label: 'Бонусы начислены', text: 'Здравствуйте! На ваш бонусный счёт студии начислен кэшбэк за последний визит. Бонусами можно оплатить следующий визит или мойку.' },
  ];

  const QUICK_REPLIES = [
    'Есть свободное окно в боксе на завтра в 10:00.',
    'Стоимость зон риска PPF — от 85 000 ₽, полная оклейка — от 240 000 ₽.',
    'Записал вас! Пришлите, пожалуйста, марку, год и удобное время.',
    'Передал мастеру, фотоотчёт отправим сразу после осмотра.',
  ];

  const ops = {
    loaded: false,
    sessionUser: null,
    security: { requireLogin: false, backupNote: '', lastBackupAt: '' },
    staff: [],
    integrations: { avito: {}, max: {}, megafon: {}, whatsapp: {} },
    loyalty: { rules: { enabled: true, cashbackPct: 5, maxRedeemPct: 25, welcomeBonus: 1000, expireDays: 180, minOrderSum: 5000, autoCreditOnReady: true }, balances: {}, creditedOrderIds: [], ledger: [] },
    chats: [],
    calls: [],
    auditLogs: [],
    autoLeads: [],
    activeInboxTab: 'chats', // 'chats' | 'calls'
    chatFilter: 'all', // 'all' | 'avito' | 'max' | 'whatsapp'
    callFilter: 'all', // 'all' | 'in' | 'out' | 'missed'
    activeChatId: '',
    mobileThreadOpen: false,
    selectedWabaTpl: 'ready',
    pendingPhotos: [], // [{ dataUrl?, url?, name }]
    draftText: '',
    chatSearch: '',
    unreadOnly: false,
    kpOpen: false,
    kpClassId: 'suv',
    kpSelected: new Set(['ppf_risk']),
    kpChatId: '',
    sidePanelOpen: typeof window !== 'undefined' ? window.innerWidth >= 1120 : true,
    sideTab: 'deal', // 'deal' | 'calc'
    editingStaffId: '',
    rev: 0,
    incomingCall: null,
    lastNotifiedCallId: '',
    crmStateSynced: false,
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
    el.innerHTML = `
      <div class="icb-top">
        <span class="icb-dot"></span>
        <strong>Входящий звонок МегаФон ВАТС</strong>
        <span class="mono icb-ext">доб. ${esc(ic.ext || '101')}</span>
      </div>
      <div class="icb-client">${esc(ic.clientName || 'Клиент')} · <span class="mono">${esc(ic.phone)}</span></div>
      <div class="icb-car">${esc(ic.carHint || 'Новый вызов')}</div>
      <div class="icb-actions">
        ${ic.orderId
          ? `<button type="button" class="btn btn-primary btn-xs" id="btn-icb-open-ord">Открыть заказ #${esc(ic.orderId)}</button>`
          : `<button type="button" class="btn btn-primary btn-xs" id="btn-icb-to-ord">+ Создать заказ</button>`}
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
          carModel: ic.carHint && ic.carHint !== 'Новый вызов' ? ic.carHint : 'Входящий звонок',
          clientName: ic.clientName || 'Клиент',
          clientPhone: ic.phone,
          services: ['Уточнить по звонку'],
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
        img.onerror = () => resolve({ dataUrl: String(reader.result || ''), name: file.name || 'Фото' });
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
          resolve({ dataUrl: c.toDataURL('image/jpeg', 0.82), name: file.name || 'Фото' });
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
      toast('Можно прикрепить до 4 фото за одно сообщение');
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
      lb.innerHTML = `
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
    lb.querySelector('#chat-lb-cap').textContent = caption || 'Фото из переписки';
    lb.classList.add('open');
  }

  const B = () => window.CRM_BRIDGE || {};
  const esc = (s) => (B().esc ? B().esc(s) : String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const rub = (n) => (B().rub ? B().rub(n) : `${Math.round(Number(n) || 0).toLocaleString('ru-RU')} ₽`);
  const toast = (m, undoFn) => (B().toast ? B().toast(m, undoFn) : null);

  function normPhone(p) {
    return String(p || '').replace(/\D/g, '').replace(/^8(\d{10})$/, '7$1');
  }

  function fmtTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      const now = new Date();
      const sameDay = d.toDateString() === now.toDateString();
      if (sameDay) return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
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
      const mst = ops.staff.find((u) => u.role === 'master');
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
    const resp = await fetch(url, { ...options, headers, cache: 'no-store' });
    let data = {};
    try { data = await resp.json(); } catch {}
    if (resp.status === 403 && data.blocked) {
      showBlockedOverlay(data.error || 'Доступ заблокирован владельцем студии');
      return { ok: false, blocked: true, status: 403, data };
    }
    if (resp.status === 401 && data.authRequired) {
      ops.security.requireLogin = true;
      ops.sessionUser = null;
      openAuthModal(true);
      return { ok: false, authRequired: true, status: 401, data };
    }
    return { ok: resp.ok, status: resp.status, data };
  }

  function applySessionRoleLock() {
    if (ops.sessionUser && ops.sessionUser.role !== 'owner') {
      const targetRole = ops.sessionUser.role;
      const curRole = B().getRole ? B().getRole() : 'owner';
      if (curRole !== targetRole) {
        if (targetRole === 'manager') B().setRole?.('manager', { managerId: ops.sessionUser.id });
        else if (targetRole === 'master') B().setRole?.('master', { masterName: ops.sessionUser.name });
      }
      B().setSessionLock?.(true);
    } else {
      B().setSessionLock?.(false);
    }
  }

  let pushStateTimer = null;
  function scheduleServerStatePush(crmState) {
    if (!ops.loaded || !crmState || !window.location.protocol.startsWith('http')) return;
    clearTimeout(pushStateTimer);
    pushStateTimer = setTimeout(() => {
      apiJson('/api/ops/crm-state', {
        method: 'POST',
        body: JSON.stringify({
          orders: crmState.orders || [],
          clients: crmState.clients || [],
          rolls: crmState.rolls || [],
        }),
      }).catch(() => {});
    }, 350);
  }

  async function syncServerCrmState() {
    if (!ops.loaded || ops.crmStateSynced) return;
    ops.crmStateSynced = true;
    const res = await apiJson('/api/ops/crm-state');
    if (!res.ok || !res.data?.ok) return;
    if (res.data.hasState && res.data.state && Array.isArray(res.data.state.orders) && res.data.state.orders.length) {
      B().applyServerCrmState?.(res.data.state);
      if (ops.autoLeads.length) B().ingestAutoLeads?.(ops.autoLeads);
    } else {
      const local = B().getState?.();
      if (local && Array.isArray(local.orders) && local.orders.length) {
        scheduleServerStatePush(local);
      }
    }
  }

  function showBlockedOverlay(msg) {
    ops.blockedInfo = msg;
    const ov = document.getElementById('blocked-overlay');
    const txt = document.getElementById('blocked-overlay-msg');
    if (txt && msg) txt.textContent = msg + '. Чаты, звонки и база клиентов отключены мгновенно.';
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
        showBlockedOverlay(`Доступ сотрудника «${u.name}» заблокирован владельцем студии`);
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
    if (lowName) {
      for (const [k, v] of Object.entries(balances)) {
        if (String(v.name || '').trim().toLowerCase() === lowName) {
          return { key: k, ...v };
        }
      }
    }
    return { key: pKey || lowName, name: name || 'Клиент', phone: phone || '', balance: 0, totalEarned: 0, totalSpent: 0 };
  }

  function getWabaState(chat) {
    if (!chat || chat.channel !== 'whatsapp') return { isWaba: false, open: true, label: '' };
    if (!chat.wabaWindowUntil) return { isWaba: true, open: true, label: 'Окно 24ч открыто' };
    const diffMs = new Date(chat.wabaWindowUntil).getTime() - Date.now();
    if (diffMs <= 0) {
      return { isWaba: true, open: false, label: 'Окно 24ч закрыто · нужен шаблон WABA' };
    }
    const hrs = Math.max(1, Math.round(diffMs / 3_600_000));
    return { isWaba: true, open: true, label: `Окно 24ч открыто · осталось ~${hrs} ч` };
  }

  function syncManagerDropdown() {
    const sel = document.getElementById('active-manager-select');
    if (!sel || !ops.staff.length) return;
    const managers = ops.staff.filter((u) => u.role === 'manager');
    if (!managers.length) return;
    const curVal = B().getActiveManagerId ? B().getActiveManagerId() : sel.value;
    sel.innerHTML = managers.map((m) => (
      `<option value="${esc(m.id)}">Менеджер: ${esc(m.name)}${m.active ? '' : ' (Заблокирован)'}</option>`
    )).join('');
    if (managers.some((m) => m.id === curVal)) sel.value = curVal;
  }

  function syncBadges() {
    const unreadChats = ops.chats.reduce((s, c) => s + (Number(c.unread) || 0), 0);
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
    if (tabChats) tabChats.textContent = ops.chats.length;
    const tabCalls = document.getElementById('inbox-tab-calls-cnt');
    if (tabCalls) tabCalls.textContent = ops.calls.length;

    const secBadge = document.getElementById('nav-sec-badge');
    if (secBadge) {
      const activeCnt = ops.staff.filter((u) => u.active).length;
      secBadge.textContent = `${activeCnt}/${ops.staff.length}`;
    }

    const authBtn = document.getElementById('btn-open-auth-modal');
    if (authBtn) {
      authBtn.textContent = ops.sessionUser ? `Аккаунт: ${ops.sessionUser.name.split(' ')[0]}` : 'Вход по логину';
    }

    if (B().renderBrand) B().renderBrand();
  }

  function getConnectedApiCount() {
    const it = ops.integrations || {};
    return [it.avito?.enabled, it.max?.enabled, it.megafon?.enabled, it.whatsapp?.enabled].filter(Boolean).length;
  }

  async function refreshBootstrap({ silent = true, poll = false } = {}) {
    if (!window.location.protocol.startsWith('http')) return false;
    const url = poll && ops.rev ? `/api/ops/bootstrap?rev=${ops.rev}` : '/api/ops/bootstrap';
    const res = await apiJson(url);
    if (res.blocked || res.authRequired) return false;
    if (!res.ok || !res.data?.ok) {
      if (!silent) toast(res.data?.error || 'Не удалось загрузить серверный модуль');
      return false;
    }
    const d = res.data;
    if (d.unchanged) return true;

    const prevUnread = ops.chats.reduce((s, c) => s + (Number(c.unread) || 0), 0);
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
    ops.chats = Array.isArray(d.chats) ? d.chats : [];
    ops.calls = Array.isArray(d.calls) ? d.calls : [];
    ops.auditLogs = Array.isArray(d.auditLogs) ? d.auditLogs : [];
    ops.incomingCall = (d.incomingCall && d.incomingCall.id !== ops.dismissedCallId) ? d.incomingCall : null;
    if (Array.isArray(d.autoLeads)) {
      ops.autoLeads = d.autoLeads;
      if (d.autoLeads.length) B().ingestAutoLeads?.(d.autoLeads);
    }

    if (!ops.activeChatId && ops.chats.length) {
      ops.activeChatId = ops.chats[0].id;
    } else if (ops.activeChatId && !ops.chats.some((c) => c.id === ops.activeChatId) && ops.chats.length) {
      ops.activeChatId = ops.chats[0].id;
    }

    syncManagerDropdown();
    syncBadges();
    applySessionRoleLock();
    checkCurrentRoleBlocked();
    renderIncomingCallBanner();

    if (poll) {
      const nextUnread = ops.chats.reduce((s, c) => s + (Number(c.unread) || 0), 0);
      if (nextUnread > prevUnread) {
        playSoftPing();
        toast('Новое входящее сообщение в чатах');
      }
      if (ops.incomingCall && ops.incomingCall.id !== ops.lastNotifiedCallId) {
        ops.lastNotifiedCallId = ops.incomingCall.id;
        playSoftPing();
      }
    }

    if (ops.security.requireLogin && !ops.sessionUser) {
      openAuthModal(true);
    }

    syncServerCrmState();
    renderCurrentViewIfOps();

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
    if (v === 'clients') { renderLoyaltyPanel(); enhanceClientCards(); }
    if (v === 'security') renderSecurityView();
    if (v === 'integrations') renderOpsIntegrations();
  }

  // ── 1. OMNICHANNEL INBOX (AVITO / MAX / WHATSAPP) & MEGAFON VATS ───────────
  function renderInbox() {
    const chatsPane = document.getElementById('inbox-chats-pane');
    const callsPane = document.getElementById('inbox-calls-pane');
    if (!chatsPane || !callsPane) return;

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
        { id: 'sedan', label: 'Седан / Купе', mult: 1.0 },
        { id: 'suv', label: 'Кроссовер', mult: 1.18 },
        { id: 'big', label: 'Внедорожник', mult: 1.32 },
        { id: 'sport', label: 'Премиум / Спорт', mult: 1.25 },
      ],
      services: [
        { id: 'ppf_risk', title: 'Зоны риска (PPF)', base: 85000, days: 1 },
        { id: 'ppf_full', title: 'Полная оклейка PPF', base: 235000, days: 4 },
        { id: 'polish', title: 'Восстановительная полировка', base: 34000, days: 1 },
        { id: 'ceramic', title: 'Керамика 9H (2 слоя)', base: 38000, days: 1 },
        { id: 'windshield', title: 'Броня лобового стекла', base: 22000, days: 0.5 },
        { id: 'shumka', title: 'Шумоизоляция салона', base: 54000, days: 2 },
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

  function buildInlineKpForChat(chat) {
    const catalog = getCalcCatalogSafe();
    const cl = catalog.classes.find((c) => c.id === ops.kpClassId) || catalog.classes[0];
    const picked = catalog.services
      .filter((s) => ops.kpSelected.has(s.id))
      .map((s) => ({ ...s, price: Math.round((s.base * cl.mult) / 1000) * 1000 }));
    const total = picked.reduce((a, b) => a + b.price, 0);
    const days = Math.max(1, Math.ceil(picked.reduce((a, b) => a + (b.days || 1), 0)));
    const firstName = (chat?.clientName || 'Добрый день').split(' ')[0];
    const carName = chat?.carHint || 'ваш автомобиль';
    const brand = B().getBrand?.() || 'Detailing Studio';
    const lines = picked.map((p, i) => `${i + 1}. ${p.title} — ${rub(p.price)}`);
    const text = [
      `${firstName}, подготовили расчёт для ${carName} в ${brand}:`,
      '',
      ...(lines.length ? lines : ['• Выберите услуги для расчёта']),
      '',
      `Итого: ${rub(total)}`,
      `Ориентировочный срок: ${days} дн.`,
      'В стоимость входит приёмка с картой осмотра ЛКП, фотоотчёт по этапам и контрольный осмотр через 14 дней.',
      '',
      'Подсказать ближайший свободный бокс?',
    ].join('\n');
    return { catalog, cl, picked, total, days, text };
  }

  function renderChatsPane(container) {
    const q = (ops.chatSearch || '').trim().toLowerCase();
    const filtered = ops.chats.filter((c) => {
      if (ops.chatFilter !== 'all' && c.channel !== ops.chatFilter) return false;
      if (ops.unreadOnly && !(Number(c.unread) > 0)) return false;
      if (q) {
        const hay = [
          c.clientName, c.clientPhone, c.carHint, c.listingTitle, c.orderId, c.assignedTo,
          ...(c.messages || []).map((m) => m.text),
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    let activeChat = filtered.find((c) => c.id === ops.activeChatId) || filtered[0] || null;
    if (activeChat) ops.activeChatId = activeChat.id;

    const counts = {
      all: ops.chats.length,
      unread: ops.chats.filter((c) => Number(c.unread) > 0).length,
      avito: ops.chats.filter((c) => c.channel === 'avito').length,
      max: ops.chats.filter((c) => c.channel === 'max').length,
      whatsapp: ops.chats.filter((c) => c.channel === 'whatsapp').length,
    };

    const listHtml = filtered.length
      ? filtered.map((c) => {
          const ch = CHANNEL_META[c.channel] || { label: c.channel, badgeClass: '' };
          const lastMsg = c.messages?.[c.messages.length - 1];
          const isAct = activeChat && activeChat.id === c.id;
          return `
            <button type="button" class="chat-item ${isAct ? 'is-active' : ''}" data-chat-id="${esc(c.id)}">
              <div class="chat-item-top">
                <span class="ch-pill ${ch.badgeClass}">${esc(ch.label)}</span>
                ${c.assignedTo ? `<span class="chat-assignee">${esc(c.assignedTo.split(' ')[0])}</span>` : ''}
                <span class="chat-item-time mono">${esc(fmtTime(c.updatedAt))}</span>
              </div>
              <div class="chat-item-name">
                <span>${esc(c.clientName)}</span>
                ${c.unread > 0 ? `<span class="chat-unread">${c.unread}</span>` : ''}
              </div>
              <div class="chat-item-car">${esc(c.carHint || c.listingTitle || '')}${c.orderId ? ` · <span class="mono" style="color:var(--live);">#${esc(c.orderId)}</span>` : ''}</div>
              <div class="chat-item-preview">${lastMsg ? (lastMsg.dir === 'out' ? `<span style="color:var(--muted);">Вы: </span>` : '') + (lastMsg.attachments?.length ? '<span class="chat-prev-photo">[Фото] </span>' : '') + esc(lastMsg.text || (lastMsg.attachments?.length ? 'Фотография' : '')) : 'Нет сообщений'}</div>
            </button>
          `;
        }).join('')
      : '<div class="ops-empty">Нет диалогов по заданному фильтру</div>';

    let threadHtml = '<div class="ops-empty" style="padding:48px 20px;">Выберите диалог слева</div>';
    if (activeChat) {
      const ch = CHANNEL_META[activeChat.channel] || { label: activeChat.channel, badgeClass: '', note: '' };
      const waba = getWabaState(activeChat);
      const msgsHtml = (activeChat.messages || []).map((m) => {
        const imgs = Array.isArray(m.attachments) ? m.attachments.filter((a) => a && a.url) : [];
        const imgsHtml = imgs.length
          ? `<div class="msg-photos ${imgs.length === 1 ? 'is-single' : 'is-grid'}">${imgs.map((im) => (
              `<img class="msg-photo-img" src="${esc(im.url)}" alt="${esc(im.name || 'Фото')}" data-lightbox-src="${esc(im.url)}" data-lightbox-cap="${esc((m.sender || '') + (im.name ? ' · ' + im.name : ''))}" loading="lazy" />`
            )).join('')}</div>`
          : '';
        return `
        <div class="msg-row ${m.dir === 'out' ? 'is-out' : 'is-in'}">
          <div class="msg-bubble">
            <div class="msg-meta">
              <span class="msg-author">${esc(m.sender || (m.dir === 'out' ? 'Менеджер' : activeChat.clientName))}</span>
              ${m.dir === 'out' && m.senderRole ? `<span class="msg-role-tag">${m.senderRole === 'owner' ? 'Владелец' : 'Менеджер'}</span>` : ''}
              ${m.template ? '<span class="msg-role-tag is-tpl">Шаблон WABA</span>' : ''}
              <span class="msg-time mono">${esc(fmtTime(m.at))}${m.dir === 'out' ? ` <span class="msg-tick ${m.status === 'read' ? 'is-read' : ''}">${m.status === 'delivered' || m.status === 'read' ? '✓✓' : '✓'}</span>` : ''}</span>
            </div>
            ${imgsHtml}
            ${m.text ? `<div class="msg-text">${esc(m.text)}</div>` : ''}
          </div>
        </div>
      `;
      }).join('');

      const linkedOrder = activeChat.orderId ? (B().getOrders?.() || []).find((x) => x.id === activeChat.orderId) : null;
      const orderPhotoUrl = linkedOrder
        ? ((linkedOrder.photos && linkedOrder.photos.length ? linkedOrder.photos[linkedOrder.photos.length - 1].src : '') || '')
        : '';

      const pendingStripHtml = ops.pendingPhotos.length
        ? `<div class="chat-attach-strip">${ops.pendingPhotos.map((p, idx) => `
            <div class="chat-attach-thumb">
              <img src="${esc(p.dataUrl || p.url)}" alt="${esc(p.name || 'Фото')}" />
              <button type="button" class="chat-attach-rm" data-rm-photo="${idx}" title="Убрать фото">×</button>
            </div>
          `).join('')}</div>`
        : '';

      if (ops.kpChatId !== activeChat.id) {
        ops.kpChatId = activeChat.id;
        ops.kpClassId = guessClassForCar(linkedOrder?.carModel || activeChat.carHint);
      }

      const composerHtml = waba.isWaba && !waba.open
        ? `
          <div class="waba-lock-box">
            <div class="waba-lock-top">
              <span class="st-badge st-tone-amber">${esc(waba.label)}</span>
            </div>
            <div class="waba-tpl-row">
              <select id="waba-tpl-select" class="input" style="flex:1;">
                ${WABA_TEMPLATES.map((t) => `<option value="${esc(t.id)}" ${ops.selectedWabaTpl === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
              </select>
              <button type="button" class="btn btn-primary btn-sm" id="btn-send-waba-tpl">Отправить шаблон</button>
            </div>
          </div>
        `
        : `
          ${orderPhotoUrl ? `<div class="quick-reply-row"><button type="button" class="qr-chip is-photo-qr" id="btn-attach-order-photo">+ Фото из заказа #${esc(activeChat.orderId)}</button></div>` : ''}
          ${pendingStripHtml}
          <form class="chat-composer" id="chat-reply-form">
            <input type="file" id="chat-photo-input" accept="image/*" multiple hidden />
            <button type="button" class="btn btn-ghost btn-attach-photo" id="btn-chat-attach-photo" title="Прикрепить фото">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10.5" r="1.5"/><path d="m21 16-5-5-6 6-2.5-2.5L3 19"/></svg>
            </button>
            <textarea id="chat-reply-input" class="input chat-reply-textarea" rows="2" placeholder="Написать в ${esc(ch.label)}...">${esc(ops.draftText)}</textarea>
            <button type="submit" class="btn btn-primary chat-send-btn">Отправить</button>
          </form>
        `;

      threadHtml = `
        <div class="chat-thread-head">
          <div class="chat-thread-who">
            <button type="button" class="btn btn-ghost btn-sm chat-back-mob" id="btn-chat-back-mob">← Чаты</button>
            <div>
              <div class="chat-thread-title">
                <strong>${esc(activeChat.clientName)}</strong>
                <span class="ch-pill ${ch.badgeClass}">${esc(ch.label)}</span>
              </div>
              <div class="chat-thread-sub">
                <span>${esc(linkedOrder?.carModel || activeChat.carHint || activeChat.listingTitle)}</span>
                ${activeChat.clientPhone ? ` · <span class="mono">${esc(activeChat.clientPhone)}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="chat-thread-actions">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-chat-assign">
              ${activeChat.assignedTo ? `${esc(activeChat.assignedTo.split(' ')[0])}` : 'Взять'}
            </button>
            ${activeChat.clientPhone ? `<button type="button" class="btn btn-live btn-sm" id="btn-chat-call">Позвонить</button>` : ''}
            <button type="button" class="btn ${ops.sidePanelOpen && ops.sideTab === 'calc' ? 'btn-primary' : 'btn-ghost'} btn-sm" id="btn-toggle-side-calc">Калькулятор</button>
            <button type="button" class="btn ${ops.sidePanelOpen && ops.sideTab === 'deal' ? 'btn-primary' : 'btn-ghost'} btn-sm" id="btn-toggle-side-deal">${linkedOrder ? `#${esc(linkedOrder.id)}` : '+ В воронку'}</button>
          </div>
        </div>

        <div class="chat-messages" id="chat-messages-scroll">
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
        ? `
          <div class="side-deal-body">
            <div class="side-deal-head">
              <div>
                <div class="mono" style="font-size:11.5px;color:var(--accent);font-weight:700;">#${esc(linkedOrder.id)}</div>
                <div style="font-size:15px;font-weight:700;margin-top:2px;">${esc(linkedOrder.carModel)}</div>
              </div>
              <span class="tag">${esc(linkedOrder.source || 'CRM')}</span>
            </div>

            <div class="field" style="margin:0;">
              <label>Этап воронки</label>
              <select id="side-deal-stage" class="input">
                ${stages.map((st) => `<option value="${esc(st.id)}" ${linkedOrder.stage === st.id ? 'selected' : ''}>${esc(st.label)}</option>`).join('')}
              </select>
            </div>

            <div class="field-row" style="gap:8px;">
              <div class="field" style="margin:0;">
                <label>Бокс</label>
                <select id="side-deal-bay" class="input">
                  <option value="">Без бокса</option>
                  ${bays.map((b) => `<option value="${b.id}" ${Number(linkedOrder.bayId) === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}
                </select>
              </div>
              <div class="field" style="margin:0;">
                <label>Мастер</label>
                <select id="side-deal-master" class="input">
                  <option value="Не назначен" ${(!linkedOrder.masterName || linkedOrder.masterName === 'Не назначен') ? 'selected' : ''}>Не назначен</option>
                  ${masters.map((m) => `<option value="${esc(m)}" ${linkedOrder.masterName === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
                </select>
              </div>
            </div>

            <div class="field" style="margin:0;">
              <label>Сумма заказа (₽)</label>
              <div style="display:flex;gap:6px;">
                <input type="number" id="side-deal-price" class="input mono" value="${Number(linkedOrder.price) || 0}" step="1000" />
                <button type="button" class="btn btn-ghost btn-sm" id="btn-side-save-price">Ок</button>
              </div>
            </div>

            <div class="side-deal-svcs">
              <div class="side-lbl">Услуги</div>
              <div class="tag-row">
                ${(linkedOrder.services || []).length
                  ? (linkedOrder.services || []).map((s) => `<span class="tag">${esc(s)}</span>`).join('')
                  : '<span class="page-sub" style="margin:0;">Не выбраны</span>'}
              </div>
            </div>

            <div class="side-deal-actions">
              <button type="button" class="btn btn-primary btn-sm" id="btn-side-open-drawer">Открыть карточку</button>
              <button type="button" class="btn btn-ghost btn-sm" id="btn-side-goto-calc">Посчитать КП →</button>
            </div>
          </div>
        `
        : `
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
              <input id="side-new-price" class="input mono" type="number" value="0" step="1000" />
            </div>
            <div class="side-deal-actions">
              <button type="submit" class="btn btn-primary btn-sm">Добавить в воронку</button>
              <button type="button" class="btn btn-ghost btn-sm" id="btn-side-goto-calc">Калькулятор →</button>
            </div>
          </form>
        `;

      const calcBodyHtml = `
        <div class="side-calc-body">
          <div class="chat-kp-classes">
            ${kpData.catalog.classes.map((c) => `<button type="button" class="pf-chip ${ops.kpClassId === c.id ? 'is-active' : ''}" data-kp-cls="${esc(c.id)}">${esc(c.label)}</button>`).join('')}
          </div>
          <div class="side-calc-svcs">
            ${kpData.catalog.services.map((s) => {
              const pr = Math.round((s.base * kpData.cl.mult) / 1000) * 1000;
              const on = ops.kpSelected.has(s.id);
              return `<button type="button" class="kp-svc-chip ${on ? 'is-on' : ''}" data-kp-svc="${esc(s.id)}"><span>${esc(s.title)}</span><strong class="mono">${rub(pr)}</strong></button>`;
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
              <button type="button" class="btn btn-live btn-sm" id="btn-kp-apply-deal">${linkedOrder ? 'В сделку' : '+ В воронку'}</button>
            </div>
          </div>
        </div>
      `;

      sidePanelHtml = `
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

    container.innerHTML = `
      <div class="inbox-split ${ops.mobileThreadOpen ? 'is-thread-open' : ''} ${activeChat && ops.sidePanelOpen ? 'has-side' : ''}">
        <div class="panel inbox-list-panel">
          <div class="chat-search-wrap">
            <input type="text" id="chat-search-input" class="input" value="${esc(ops.chatSearch)}" placeholder="Поиск по чатам..." />
          </div>
          <div class="inbox-filters">
            <button type="button" class="pf-chip ${ops.chatFilter === 'all' && !ops.unreadOnly ? 'is-active' : ''}" data-ch-filter="all">Все <span class="sp-cnt">${counts.all}</span></button>
            <button type="button" class="pf-chip ${ops.unreadOnly ? 'is-active' : ''}" id="btn-ch-unread-only">Новые <span class="sp-cnt">${counts.unread}</span></button>
            <button type="button" class="pf-chip ${ops.chatFilter === 'avito' ? 'is-active' : ''}" data-ch-filter="avito">Авито</button>
            <button type="button" class="pf-chip ${ops.chatFilter === 'max' ? 'is-active' : ''}" data-ch-filter="max">MAX</button>
            <button type="button" class="pf-chip ${ops.chatFilter === 'whatsapp' ? 'is-active' : ''}" data-ch-filter="whatsapp">WA</button>
          </div>
          <div class="chat-list">${listHtml}</div>
        </div>
        <div class="panel inbox-thread-panel">
          ${threadHtml}
        </div>
        ${sidePanelHtml}
      </div>
    `;

    // Scroll messages to bottom (and re-scroll once any newly loaded photo finishes decoding)
    const sc = container.querySelector('#chat-messages-scroll');
    if (sc) {
      sc.scrollTop = sc.scrollHeight;
      sc.querySelectorAll('img').forEach((im) => {
        if (!im.complete) im.addEventListener('load', () => { sc.scrollTop = sc.scrollHeight; }, { once: true });
      });
    }

    // Search & filter chips
    const searchInp = container.querySelector('#chat-search-input');
    if (searchInp) {
      searchInp.oninput = () => {
        ops.chatSearch = searchInp.value;
        renderInbox();
        const fresh = document.getElementById('chat-search-input');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }
    const unreadBtn = container.querySelector('#btn-ch-unread-only');
    if (unreadBtn) {
      unreadBtn.onclick = () => {
        ops.unreadOnly = !ops.unreadOnly;
        renderInbox();
      };
    }
    container.querySelectorAll('[data-ch-filter]').forEach((btn) => {
      btn.onclick = () => {
        ops.chatFilter = btn.dataset.chFilter;
        if (ops.chatFilter === 'all') ops.unreadOnly = false;
        ops.mobileThreadOpen = false;
        renderInbox();
      };
    });

    // Webhook simulators (hit REAL server webhook endpoints!)
    container.querySelectorAll('[data-sim-ch]').forEach((btn) => {
      btn.onclick = () => simulateInboundWebhook(btn.dataset.simCh);
    });

    // Thread selection
    container.querySelectorAll('[data-chat-id]').forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.dataset.chatId;
        if (ops.activeChatId !== id) {
          ops.pendingPhotos = [];
          ops.draftText = '';
        }
        ops.activeChatId = id;
        ops.mobileThreadOpen = true;
        const chObj = ops.chats.find((x) => x.id === id);
        if (chObj && chObj.unread > 0) {
          chObj.unread = 0;
          apiJson(`/api/ops/chats/${encodeURIComponent(id)}/read`, { method: 'POST' });
          syncBadges();
        }
        renderInbox();
      };
    });

    const backBtn = container.querySelector('#btn-chat-back-mob');
    if (backBtn) {
      backBtn.onclick = () => {
        ops.mobileThreadOpen = false;
        renderInbox();
      };
    }

    if (activeChat) {
      const callBtn = container.querySelector('#btn-chat-call');
      if (callBtn) {
        callBtn.onclick = () => makeMegafonCall({
          phone: activeChat.clientPhone,
          clientName: activeChat.clientName,
          carHint: activeChat.carHint,
          orderId: activeChat.orderId,
        });
      }

      const openOrdBtn = container.querySelector('#btn-chat-open-order');
      if (openOrdBtn) {
        openOrdBtn.onclick = () => B().openOrderDrawer?.(activeChat.orderId);
      }

      const toOrdBtn = container.querySelector('#btn-chat-to-order');
      if (toOrdBtn) {
        toOrdBtn.onclick = async () => {
          const chLbl = CHANNEL_META[activeChat.channel]?.label || activeChat.channel;
          const lastIn = [...(activeChat.messages || [])].reverse().find((m) => m.dir === 'in');
          const order = B().createOrderFromChannel?.({
            carModel: activeChat.carHint || 'Новый авто (' + chLbl + ')',
            clientName: activeChat.clientName,
            clientPhone: activeChat.clientPhone,
            services: ['Оклейка / Детейлинг (из ' + chLbl + ')'],
            price: 0,
            source: chLbl,
            notes: lastIn ? `Запрос из ${chLbl}: ${lastIn.text}` : `Создано из чата ${chLbl}`,
          });
          if (order) {
            activeChat.orderId = order.id;
            await apiJson(`/api/ops/chats/${encodeURIComponent(activeChat.id)}/link`, {
              method: 'POST',
              body: JSON.stringify({ orderId: order.id }),
            });
            renderInbox();
            toast(`Заказ #${order.id} создан в воронке из ${chLbl}`);
          }
        };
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
          if (ops.pendingPhotos.length >= 4) { toast('Максимум 4 фото за сообщение'); return; }
          const inp = container.querySelector('#chat-reply-input');
          if (inp) ops.draftText = inp.value;
          if (src.startsWith('data:')) {
            ops.pendingPhotos.push({ dataUrl: src, name: `${linkedOrder.carModel} (#${linkedOrder.id})` });
          } else {
            ops.pendingPhotos.push({ url: src, name: `${linkedOrder.carModel} (#${linkedOrder.id})` });
          }
          renderInbox();
        };
      }

      // Auto-growing textarea + Enter to send / Shift+Enter newline + Ctrl+V photo paste
      const replyInp = container.querySelector('#chat-reply-input');
      const autoResizeReply = () => {
        if (!replyInp) return;
        replyInp.style.height = 'auto';
        replyInp.style.height = Math.min(180, Math.max(58, replyInp.scrollHeight)) + 'px';
      };
      if (replyInp) {
        autoResizeReply();
        replyInp.oninput = () => {
          ops.draftText = replyInp.value;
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
              : { assignedTo: actor?.name || 'Менеджер', assignedId: actor?.id || '' }),
          });
          if (res.ok && res.data?.ok) {
            activeChat.assignedTo = res.data.chat.assignedTo || '';
            activeChat.assignedId = res.data.chat.assignedId || '';
            renderInbox();
            toast(activeChat.assignedTo ? `Чат закреплён за: ${activeChat.assignedTo}` : 'Назначение снято');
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
      const stageSel = container.querySelector('#side-deal-stage');
      if (stageSel && activeChat.orderId) {
        stageSel.onchange = () => {
          B().updateOrderFromChat?.(activeChat.orderId, { stage: stageSel.value });
          renderInbox();
          toast('Этап сделки обновлён в воронке');
        };
      }
      const baySel = container.querySelector('#side-deal-bay');
      if (baySel && activeChat.orderId) {
        baySel.onchange = () => {
          B().updateOrderFromChat?.(activeChat.orderId, { bayId: baySel.value ? Number(baySel.value) : null });
          renderInbox();
          toast('Бокс обновлён');
        };
      }
      const masterSel = container.querySelector('#side-deal-master');
      if (masterSel && activeChat.orderId) {
        masterSel.onchange = () => {
          B().updateOrderFromChat?.(activeChat.orderId, { masterName: masterSel.value });
          renderInbox();
          toast('Мастер назначен');
        };
      }
      const savePriceBtn = container.querySelector('#btn-side-save-price');
      const priceInp = container.querySelector('#side-deal-price');
      if (savePriceBtn && priceInp && activeChat.orderId) {
        savePriceBtn.onclick = () => {
          B().updateOrderFromChat?.(activeChat.orderId, { price: Number(priceInp.value) || 0 });
          renderInbox();
          toast('Сумма обновлена в воронке');
        };
      }

      const createDealForm = container.querySelector('#side-create-deal-form');
      if (createDealForm) {
        createDealForm.onsubmit = async (e) => {
          e.preventDefault();
          const chLbl = CHANNEL_META[activeChat.channel]?.label || activeChat.channel;
          const carVal = (container.querySelector('#side-new-car')?.value || '').trim() || activeChat.carHint || 'Новый авто';
          const svcsRaw = (container.querySelector('#side-new-svcs')?.value || '').trim();
          const svcs = svcsRaw ? svcsRaw.split(',').map((s) => s.trim()).filter(Boolean) : ['Уточнить услуги'];
          const priceVal = Number(container.querySelector('#side-new-price')?.value) || 0;
          const order = B().createOrderFromChannel?.({
            carModel: carVal,
            clientName: activeChat.clientName,
            clientPhone: activeChat.clientPhone,
            services: svcs,
            price: priceVal,
            source: chLbl,
            notes: '',
          });
          if (order) {
            activeChat.orderId = order.id;
            activeChat.carHint = carVal;
            await apiJson(`/api/ops/chats/${encodeURIComponent(activeChat.id)}/link`, {
              method: 'POST',
              body: JSON.stringify({ orderId: order.id }),
            });
            renderInbox();
            toast(`Заявка #${order.id} создана в воронке`);
          }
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
          if (!built.picked.length) { toast('Выберите хотя бы 1 услугу'); return; }
          ops.draftText = built.text;
          if (window.innerWidth < 1120) ops.sidePanelOpen = false;
          renderInbox();
          const inp = document.getElementById('chat-reply-input');
          if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
          toast(`КП на ${rub(built.total)} вставлено`);
        };
      }

      const kpSendBtn = container.querySelector('#btn-kp-send-now');
      if (kpSendBtn) {
        kpSendBtn.onclick = async () => {
          const built = buildInlineKpForChat(activeChat);
          if (!built.picked.length) { toast('Выберите хотя бы 1 услугу'); return; }
          if (window.innerWidth < 1120) ops.sidePanelOpen = false;
          await sendChatReply(activeChat, built.text, false, [...ops.pendingPhotos]);
        };
      }

      const kpApplyDealBtn = container.querySelector('#btn-kp-apply-deal');
      if (kpApplyDealBtn) {
        kpApplyDealBtn.onclick = async () => {
          const built = buildInlineKpForChat(activeChat);
          if (!built.picked.length) { toast('Выберите хотя бы 1 услугу'); return; }
          const svcs = built.picked.map((p) => p.title);
          if (activeChat.orderId && (B().getOrders?.() || []).some((x) => x.id === activeChat.orderId)) {
            B().updateOrderFromChat?.(activeChat.orderId, { price: built.total, services: svcs });
            ops.sideTab = 'deal';
            renderInbox();
            toast(`Сделка #${activeChat.orderId} обновлена (${rub(built.total)})`);
          } else {
            const chLbl = CHANNEL_META[activeChat.channel]?.label || activeChat.channel;
            const order = B().createOrderFromChannel?.({
              carModel: activeChat.carHint || 'Новый авто',
              clientName: activeChat.clientName,
              clientPhone: activeChat.clientPhone,
              services: svcs,
              price: built.total,
              source: chLbl,
              notes: '',
            });
            if (order) {
              activeChat.orderId = order.id;
              await apiJson(`/api/ops/chats/${encodeURIComponent(activeChat.id)}/link`, {
                method: 'POST',
                body: JSON.stringify({ orderId: order.id }),
              });
              ops.sideTab = 'deal';
              renderInbox();
              toast(`Создана сделка #${order.id} (${rub(built.total)})`);
            }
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
          await sendChatReply(activeChat, text, false, photosToSend);
        };
      }

      const tplSel = container.querySelector('#waba-tpl-select');
      if (tplSel) tplSel.onchange = (e) => { ops.selectedWabaTpl = e.target.value; };
      const tplBtn = container.querySelector('#btn-send-waba-tpl');
      if (tplBtn) {
        tplBtn.onclick = async () => {
          const tpl = WABA_TEMPLATES.find((t) => t.id === ops.selectedWabaTpl) || WABA_TEMPLATES[0];
          await sendChatReply(activeChat, tpl.text, true);
        };
      }
    }
  }

  async function sendChatReply(chat, text, asTemplate, images = []) {
    const actor = getActiveStaffActor();
    const role = B().getRole ? B().getRole() : 'owner';
    const res = await apiJson(`/api/ops/chats/${encodeURIComponent(chat.id)}/reply`, {
      method: 'POST',
      body: JSON.stringify({
        text,
        images,
        asTemplate: Boolean(asTemplate),
        senderName: actor?.name || (role === 'owner' ? 'Владелец студии' : 'Менеджер'),
        senderRole: role,
      }),
    });
    if (res.blocked) return;
    if (!res.ok || !res.data?.ok) {
      toast(res.data?.error || 'Не удалось отправить сообщение');
      renderInbox();
      return;
    }
    ops.pendingPhotos = [];
    ops.draftText = '';
    chat.messages.push(res.data.message);
    chat.unread = 0;
    chat.updatedAt = res.data.message.at;
    syncBadges();
    renderInbox();
    const modeHint = res.data.delivery?.live ? 'отправлено через живой API' : 'сохранено в CRM';
    const phNote = images.length ? ` + ${images.length} фото` : '';
    toast(`Ответ в ${CHANNEL_META[chat.channel]?.label || chat.channel}${phNote} (${modeHint})`);
  }

  async function simulateInboundWebhook(channel) {
    const samples = {
      avito: {
        chatId: 'avito_demo_' + Math.floor(100 + Math.random() * 899),
        clientName: 'Александр М.',
        clientPhone: '+7 916 408-72-19',
        carHint: 'BMW X6 G06 2024',
        listingTitle: 'Оклейка полиуретановой плёнкой PPF SunTek',
        text: 'Добрый день! Сколько стоит оклеить зоны риска и лобовое на BMW X6? Прикрепил фото машины.',
        imageUrl: 'assets/bmw-m4.jpg',
      },
      max: {
        chatId: 'max_demo_' + Math.floor(100 + Math.random() * 899),
        clientName: 'Кирилл Денисов',
        clientPhone: '+7 926 710-44-31',
        carHint: 'Li Auto L7 Ultra',
        text: 'Здравствуйте! Пишу через MAX — нужна полная оклейка матовым полиуретаном и шумоизоляция арок.',
      },
      whatsapp: {
        clientName: 'Игорь Савельев',
        clientPhone: '+7 903 511-20-30',
        carHint: 'Mercedes-AMG G63',
        text: 'Добрый день! Подскажите, во сколько сегодня можно забрать Гелик? Хочу списать накопленные бонусы.',
      },
    };
    const payload = samples[channel] || samples.avito;
    const resp = await fetch(`/api/webhooks/${channel}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data.ok) {
      await refreshBootstrap();
      if (data.chatId) {
        ops.activeChatId = data.chatId;
        ops.chatFilter = 'all';
        ops.activeInboxTab = 'chats';
        ops.mobileThreadOpen = true;
      }
      renderInbox();
      const ordTag = data.orderId ? ` · заявка #${data.orderId} сразу в воронке` : '';
      toast(`Новое сообщение (${CHANNEL_META[channel]?.label || channel})${ordTag}`);
    }
  }

  function renderCallsPane(container) {
    const filtered = ops.calls.filter((c) => {
      if (ops.callFilter === 'all') return true;
      if (ops.callFilter === 'missed') return c.status === 'missed';
      return c.direction === ops.callFilter;
    });

    container.innerHTML = `
      <div class="call-routing-bar">
        <div class="crb-steps">
          <span class="crb-title" style="margin:0 4px 0 0;">Переадресация:</span>
          <span class="st-badge st-tone-blue">1. Менеджер (101)</span>
          <span class="crb-arr">→</span>
          <span class="st-badge st-tone-amber">2. Управляющий (102)</span>
          <span class="crb-arr">→</span>
          <span class="st-badge st-tone-green">3. Директор (100)</span>
        </div>
      </div>

      <div class="panel">
        <div class="calls-toolbar">
          <div class="inbox-filters" style="padding:0;border:0;">
            <button type="button" class="pf-chip ${ops.callFilter === 'all' ? 'is-active' : ''}" data-call-filter="all">Все</button>
            <button type="button" class="pf-chip ${ops.callFilter === 'in' ? 'is-active' : ''}" data-call-filter="in">Входящие</button>
            <button type="button" class="pf-chip ${ops.callFilter === 'out' ? 'is-active' : ''}" data-call-filter="out">Исходящие</button>
            <button type="button" class="pf-chip ${ops.callFilter === 'missed' ? 'is-active' : ''}" data-call-filter="missed">Пропущенные</button>
          </div>
        </div>

        <div class="calls-list">
          ${filtered.length ? filtered.map((c) => {
            const isMissed = c.status === 'missed';
            const dirLabel = isMissed ? 'Пропущен' : (c.direction === 'in' ? 'Входящий' : 'Исходящий');
            const toneClass = isMissed ? 'st-tone-orange' : (c.direction === 'in' ? 'st-tone-green' : 'st-tone-blue');
            return `
              <article class="call-row ${isMissed ? 'is-missed' : ''}">
                <div class="call-row-main">
                  <div class="call-row-head">
                    <span class="st-badge ${toneClass}">${dirLabel}</span>
                    <strong>${esc(c.clientName || 'Клиент')}</strong>
                    <span class="mono call-phone">${esc(c.phone)}</span>
                    ${c.carHint ? `<span class="tag">${esc(c.carHint)}</span>` : ''}
                  </div>
                  <div class="call-row-meta">
                    <span>${esc(c.managerName)} (доб. ${esc(c.ext || '101')})</span>
                    <span>·</span>
                    <span class="mono">${isMissed ? '00:00' : fmtDuration(c.durationSec)}</span>
                    <span>·</span>
                    <span class="mono">${esc(fmtTime(c.at))}</span>
                  </div>
                  ${c.note ? `<div class="call-row-note">${esc(c.note)}</div>` : ''}
                </div>
                <div class="call-row-controls">
                  ${!isMissed ? `<audio class="call-audio" controls preload="none" src="/api/ops/calls/${encodeURIComponent(c.id)}/audio"></audio>` : '<span class="page-sub" style="margin:0;">Без записи</span>'}
                  <div class="call-row-btns">
                    <button type="button" class="btn btn-live btn-sm" data-call-back="${esc(c.id)}">Позвонить</button>
                    ${c.orderId
                      ? `<button type="button" class="btn btn-ghost btn-sm" data-call-open-ord="${esc(c.orderId)}">#${esc(c.orderId)}</button>`
                      : `<button type="button" class="btn btn-ghost btn-sm" data-call-to-ord="${esc(c.id)}">+ В воронку</button>`}
                  </div>
                </div>
              </article>
            `;
          }).join('') : '<div class="ops-empty">Звонков пока нет</div>'}
        </div>
      </div>
    `;

    container.querySelectorAll('[data-call-filter]').forEach((btn) => {
      btn.onclick = () => { ops.callFilter = btn.dataset.callFilter; renderInbox(); };
    });

    container.querySelectorAll('[data-call-back]').forEach((btn) => {
      btn.onclick = () => {
        const c = ops.calls.find((x) => x.id === btn.dataset.callBack);
        if (c) makeMegafonCall({ phone: c.phone, clientName: c.clientName, carHint: c.carHint, orderId: c.orderId });
      };
    });

    container.querySelectorAll('[data-call-open-ord]').forEach((btn) => {
      btn.onclick = () => B().openOrderDrawer?.(btn.dataset.callOpenOrd);
    });

    container.querySelectorAll('[data-call-to-ord]').forEach((btn) => {
      btn.onclick = () => {
        const c = ops.calls.find((x) => x.id === btn.dataset.callToOrd);
        if (!c) return;
        const order = B().createOrderFromChannel?.({
          carModel: c.carHint && c.carHint !== 'Уточнить авто' ? c.carHint : 'Заявка по звонку',
          clientName: c.clientName || 'Клиент по звонку',
          clientPhone: c.phone,
          services: ['Уточнить по записи звонка'],
          price: 0,
          source: 'МегаФон ВАТС',
          notes: c.note || `Обращение по звонку ${c.phone}`,
        });
        if (order) {
          c.orderId = order.id;
          renderInbox();
          toast(`Создан заказ #${order.id} из звонка МегаФон`);
        }
      };
    });
  }

  async function makeMegafonCall({ phone, clientName, carHint, orderId }) {
    if (!phone) {
      toast('У клиента не указан номер телефона');
      return;
    }
    const actor = getActiveStaffActor();
    const res = await apiJson('/api/ops/calls/make', {
      method: 'POST',
      body: JSON.stringify({
        phone,
        clientName: clientName || 'Клиент',
        carHint: carHint || '',
        orderId: orderId || '',
        ext: actor?.ext || '101',
        managerName: actor?.name || 'Менеджер',
      }),
    });
    if (res.blocked) return;
    if (!res.ok || !res.data?.ok) {
      toast(res.data?.error || 'Ошибка вызова МегаФон ВАТС');
      return;
    }
    ops.calls.unshift(res.data.call);
    syncBadges();
    if (B().getActiveView?.() === 'inbox' && ops.activeInboxTab === 'calls') renderInbox();
    const liveTxt = res.data.dispatch?.live ? 'звонок пошёл на ваш телефон ВАТС' : `исходящий записан в журнал (доб. ${actor?.ext || '101'})`;
    toast(`МегаФон ВАТС → ${phone}: ${liveTxt}`);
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

    host.innerHTML = `
      <div class="loyalty-shell">
        <div class="kpi-grid" style="margin-bottom:14px;">
          <div class="kpi-card">
            <div class="kpi-label">Кэшбэк</div>
            <div class="kpi-value" style="color:var(--live);">${r.enabled ? (Number(r.cashbackPct) || 0) + '%' : 'Выкл'}</div>
            <div class="kpi-foot">Списание до ${Number(r.maxRedeemPct) || 0}% · бонус ${rub(r.welcomeBonus || 0)}</div>
          </div>
          <div class="kpi-card"><div class="kpi-label">На счетах клиентов</div><div class="kpi-value">${rub(totalActive)}</div><div class="kpi-foot">${balances.length} участников</div></div>
          <div class="kpi-card"><div class="kpi-label">Начислено</div><div class="kpi-value">${rub(totalEarned)}</div><div class="kpi-foot good">За завершённые заказы</div></div>
          <div class="kpi-card"><div class="kpi-label">Списано бонусами</div><div class="kpi-value">${rub(totalSpent)}</div><div class="kpi-foot">На повторных визитах</div></div>
        </div>

        ${ledger.length ? `
          <details class="panel loyalty-ledger-details" style="margin-bottom:14px;padding:12px 16px;">
            <summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-weight:600;font-size:13px;list-style:none;">
              <span>История начислений и списаний (${ops.loyalty?.ledger?.length || 0})</span>
              <span class="page-sub" style="margin:0;">Развернуть</span>
            </summary>
            <div class="ledger-list" style="margin-top:12px;">
              ${ledger.map((tx) => `
                <div class="ledger-row">
                  <div class="ledger-main">
                    <div class="ledger-who"><strong>${esc(tx.clientName)}</strong>${tx.orderId ? ` · <span class="mono">#${esc(tx.orderId)}</span>` : ''}</div>
                    <div class="ledger-note">${esc(tx.note)} · ${esc(fmtTime(tx.at))}</div>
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
    body.innerHTML = `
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
            <input type="number" id="lr-welcome" class="input mono" min="0" step="100" value="${Number(r.welcomeBonus) || 0}" />
          </div>
          <div class="field" style="margin:0;">
            <label>Сгорание (дней)</label>
            <input type="number" id="lr-expire" class="input mono" min="0" value="${Number(r.expireDays) || 0}" />
          </div>
          <div class="field" style="margin:0;">
            <label>Мин. чек (₽)</label>
            <input type="number" id="lr-min-order" class="input mono" min="0" step="500" value="${Number(r.minOrderSum) || 0}" />
          </div>
          <div class="field" style="margin:0;justify-content:center;gap:8px;">
            <label class="ops-check-row"><input type="checkbox" id="lr-auto-ready" ${r.autoCreditOnReady ? 'checked' : ''} /><span>Автоначисление на «Готово»</span></label>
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
          welcomeBonus: Number(form.querySelector('#lr-welcome').value) || 0,
          expireDays: Number(form.querySelector('#lr-expire').value) || 0,
          minOrderSum: Number(form.querySelector('#lr-min-order').value) || 0,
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
          toast(`Условия сохранены: кэшбэк ${next.cashbackPct}%`, async () => {
            const uRes = await apiJson('/api/ops/loyalty/rules', { method: 'PATCH', body: JSON.stringify(prev) });
            if (uRes.ok && uRes.data?.ok) {
              ops.loyalty.rules = uRes.data.rules;
              renderLoyaltyPanel();
            }
          });
        } else if (!res.blocked) {
          toast(res.data?.error || 'Не удалось сохранить условия');
        }
      };
    }
    modal.classList.add('open');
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
      const clientChat = ops.chats.find((c) => (phone && normPhone(c.clientPhone) === normPhone(phone)) || (name && c.clientName && c.clientName.toLowerCase() === name.toLowerCase()));
      const bar = document.createElement('div');
      bar.className = 'client-loyalty-bar';
      bar.innerHTML = `
        <div class="clb-left">
          <span class="clb-lbl">Бонусы</span>
          <strong class="mono clb-val">${rub(acct.balance)}</strong>
          ${clientCalls.length ? `<span class="tag" style="font-size:10.5px;">Звонков: ${clientCalls.length}</span>` : ''}
        </div>
        <div class="clb-btns">
          ${clientChat ? '<button type="button" class="btn btn-ghost btn-xs" data-cl-chat="1">Чат</button>' : ''}
          ${phone ? '<button type="button" class="btn btn-ghost btn-xs" data-cl-call="1">Позвонить</button>' : ''}
          ${isOwner ? '<button type="button" class="btn btn-live btn-xs" data-cl-adj="500">+500 ₽</button>' : ''}
        </div>
      `;
      const chatJump = bar.querySelector('[data-cl-chat]');
      if (chatJump && clientChat) {
        chatJump.onclick = () => {
          ops.activeInboxTab = 'chats';
          ops.activeChatId = clientChat.id;
          ops.mobileThreadOpen = true;
          B().switchView?.('inbox');
        };
      }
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
              type: 'adjust',
              phone: acct.phone || phone,
              clientName: acct.name || name,
              amount: 500,
              note: 'Ручное начисление владельцем',
            }),
          });
          if (res.ok && res.data?.ok) {
            ops.loyalty = res.data.loyalty;
            renderLoyaltyPanel();
            enhanceClientCards();
            toast(`Начислено +500 бонусов (${name})`);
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
      const matchChat = ops.chats.find((c) => (
        (c.orderId && c.orderId === order.id) ||
        (order.clientPhone && normPhone(c.clientPhone) === normPhone(order.clientPhone)) ||
        (c.clientName && order.clientName && c.clientName.toLowerCase() === order.clientName.toLowerCase())
      ));
      actSlot.innerHTML = `
        ${order.clientPhone ? '<button type="button" class="btn btn-live btn-sm" id="btn-dr-megafon-call">Позвонить (МегаФон ВАТС)</button>' : ''}
        ${matchChat ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-dr-open-chat">Открыть чат (${esc(CHANNEL_META[matchChat.channel]?.label || matchChat.channel)})</button>` : ''}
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
      if (chatBtn && matchChat) {
        chatBtn.onclick = () => {
          document.getElementById('order-drawer-backdrop')?.classList.remove('open');
          ops.activeInboxTab = 'chats';
          ops.activeChatId = matchChat.id;
          ops.mobileThreadOpen = true;
          B().switchView?.('inbox');
        };
      }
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
      const matchedChat = ops.chats.find((c) => (
        (c.orderId && c.orderId === order.id) ||
        (pNorm && normPhone(c.clientPhone) === pNorm) ||
        (lowName && c.clientName && c.clientName.toLowerCase() === lowName)
      ));
      const acct = findClientBalance(order.clientPhone, order.clientName);

      if (matchedCalls.length || matchedChat) {
        commsSlot.innerHTML = `
          <div class="drawer-section">
            <div class="section-title">
              <span>История звонков и чата клиента</span>
              <span class="page-sub" style="margin:0;">Звонков: ${matchedCalls.length}${matchedChat ? ` · Чат: ${esc(CHANNEL_META[matchedChat.channel]?.label || matchedChat.channel)}` : ''}</span>
            </div>
            ${matchedCalls.length ? `
              <div class="dr-calls-list">
                ${matchedCalls.slice(0, 3).map((c) => `
                  <div class="dr-call-item">
                    <div class="dr-call-top">
                      <span class="st-badge ${c.status === 'missed' ? 'st-tone-orange' : c.direction === 'in' ? 'st-tone-green' : 'st-tone-blue'}">${c.status === 'missed' ? 'Пропущен' : c.direction === 'in' ? 'Входящий' : 'Исходящий'}</span>
                      <span style="font-size:12px;"><strong>${esc(c.managerName)}</strong> (доб. ${esc(c.ext || '101')})</span>
                      <span class="mono" style="margin-left:auto;font-size:11px;color:var(--muted);">${fmtDuration(c.durationSec)} · ${esc(fmtTime(c.at))}</span>
                    </div>
                    ${c.note ? `<div class="page-sub" style="margin:4px 0;">${esc(c.note)}</div>` : ''}
                    ${c.status !== 'missed' ? `<audio class="call-audio" style="width:100%;height:34px;margin-top:4px;" controls preload="none" src="/api/ops/calls/${encodeURIComponent(c.id)}/audio"></audio>` : ''}
                  </div>
                `).join('')}
              </div>
            ` : '<div class="page-sub">По этому клиенту пока нет записей звонков МегаФон ВАТС.</div>'}
            ${matchedChat && acct.balance > 0 ? `
              <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-live btn-sm" id="btn-dr-notify-bonus">Отправить баланс бонусов (${rub(acct.balance)}) в ${esc(CHANNEL_META[matchedChat.channel]?.label || 'чат')}</button>
              </div>
            ` : ''}
          </div>
        `;
        const notifyBtn = commsSlot.querySelector('#btn-dr-notify-bonus');
        if (notifyBtn && matchedChat) {
          notifyBtn.onclick = async () => {
            const firstName = (order.clientName || 'Добрый день').split(' ')[0];
            const msgText = `${firstName}, на вашем бонусном счёте студии ${B().getBrand?.() || ''} сейчас ${rub(acct.balance)}! Вы можете списать их на текущем или следующем визите (${order.carModel}).`;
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
      const maxAllowed = Math.min(acct.balance, Math.round(price * ((Number(rules.maxRedeemPct) || 25) / 100)));
      const estCashback = rules.enabled && price >= (Number(rules.minOrderSum) || 0)
        ? Math.round(price * ((Number(rules.cashbackPct) || 5) / 100))
        : 0;
      const alreadyCredited = (ops.loyalty?.creditedOrderIds || []).includes(order.id);

      loySlot.innerHTML = `
        <div class="dr-loyalty-box">
          <div class="dr-loy-top">
            <div>
              <div class="dr-loy-title">Программа лояльности клиента</div>
              <div class="dr-loy-sub">
                Баланс: <strong class="mono" style="color:var(--ink);">${rub(acct.balance)}</strong>
                · ${alreadyCredited
                  ? '<span style="color:var(--live);">Кэшбэк по заказу начислен</span>'
                  : (estCashback > 0 ? `После выдачи начислим <strong class="mono" style="color:var(--live);">+${rub(estCashback)}</strong> (${Number(rules.cashbackPct) || 5}%)` : 'Кэшбэк не начисляется')}
              </div>
            </div>
            ${maxAllowed > 0 ? `
              <button type="button" class="btn btn-live btn-sm" id="btn-dr-redeem-bonus">Списать ${rub(maxAllowed)}</button>
            ` : ''}
          </div>
        </div>
      `;

      const redBtn = loySlot.querySelector('#btn-dr-redeem-bonus');
      if (redBtn) {
        redBtn.onclick = async () => {
          const res = await apiJson('/api/ops/loyalty/tx', {
            method: 'POST',
            body: JSON.stringify({
              type: 'redeem',
              phone: acct.phone || order.clientPhone,
              clientName: acct.name || order.clientName,
              amount: maxAllowed,
              orderId: order.id,
              note: `Списание бонусов по заказу ${order.carModel}`,
            }),
          });
          if (res.ok && res.data?.ok) {
            ops.loyalty = res.data.loyalty;
            B().applyOrderBonus?.(order.id, maxAllowed);
            toast(`Списано ${rub(maxAllowed)} бонусов в счёт заказа #${order.id}`);
          } else if (!res.blocked) {
            toast(res.data?.error || 'Не удалось списать бонусы');
          }
        };
      }
    }
  }

  async function onOrderCompleted(order) {
    if (!order || !ops.loyalty?.rules?.enabled || !ops.loyalty?.rules?.autoCreditOnReady) return;
    const price = Number(order.price) || 0;
    const minSum = Number(ops.loyalty.rules.minOrderSum) || 0;
    const pct = Number(ops.loyalty.rules.cashbackPct) || 0;
    if (price < minSum || pct <= 0) return;
    const bonus = Math.round((price * pct) / 100);
    if (bonus <= 0) return;

    const acct = findClientBalance(order.clientPhone, order.clientName);
    const res = await apiJson('/api/ops/loyalty/tx', {
      method: 'POST',
      body: JSON.stringify({
        type: 'credit',
        auto: true,
        phone: acct.phone || order.clientPhone,
        clientName: acct.name || order.clientName,
        amount: bonus,
        orderId: order.id,
        note: `${pct}% кэшбэк за ${order.carModel} (заказ завершён)`,
        by: 'Система лояльности',
      }),
    });
    if (res.ok && res.data?.ok && !res.data.skippedDuplicate) {
      ops.loyalty = res.data.loyalty;
      if (B().getActiveView?.() === 'clients') {
        renderLoyaltyPanel();
        enhanceClientCards();
      }
      toast(`Начислено +${rub(bonus)} бонусов клиенту ${order.clientName}`);
    }
  }

  // ── 3. TEAM, ROLES & 1-CLICK BLOCK (#view-security) ────────────────────────
  function renderSecurityView() {
    const host = document.getElementById('security-workspace');
    if (!host) return;

    const roleLabel = { owner: 'Владелец', manager: 'Менеджер', master: 'Мастер' };

    host.innerHTML = `
      <div class="sec-main-grid">
        <div class="panel">
          <div class="section-title">
            <span>Сотрудники (${ops.staff.length})</span>
          </div>

          <div class="staff-list">
            ${ops.staff.map((u) => `
              <div class="staff-row ${u.active ? '' : 'is-blocked'}" style="flex-wrap:wrap;">
                <div class="staff-info">
                  <div class="staff-head">
                    <strong>${esc(u.name)}</strong>
                    <span class="st-badge ${u.role === 'owner' ? 'st-tone-amber' : u.role === 'manager' ? 'st-tone-blue' : 'st-tone-muted'}">${esc(roleLabel[u.role] || u.role)}</span>
                    <span class="st-badge ${u.active ? 'st-tone-green' : 'st-tone-orange'}">${u.active ? 'Активен' : 'Заблокирован'}</span>
                  </div>
                  <div class="staff-meta">
                    <span class="mono">${esc(u.login)}</span>
                    ${u.ext ? ` · <span class="mono">доб. ${esc(u.ext)}</span>` : ''}
                    ${u.lastLoginAt ? ` · вход ${esc(fmtTime(u.lastLoginAt))}` : ''}
                  </div>
                </div>
                <div class="staff-actions" style="display:flex;gap:6px;align-items:center;">
                  <button type="button" class="btn btn-ghost btn-sm" data-edit-staff="${esc(u.id)}">Изменить</button>
                  ${u.role !== 'owner' ? `
                    <button type="button" class="btn ${u.active ? 'btn-danger' : 'btn-live'} btn-sm" data-toggle-staff="${esc(u.id)}" data-next-active="${u.active ? '0' : '1'}">
                      ${u.active ? 'Заблокировать' : 'Разблокировать'}
                    </button>
                  ` : ''}
                </div>
                ${ops.editingStaffId === u.id ? `
                  <form class="staff-edit-inline" data-save-staff-form="${esc(u.id)}" style="width:100%;margin-top:10px;padding-top:10px;border-top:1px solid var(--border);display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                    <input name="password" type="password" class="input mono" placeholder="Новый пароль (пусто — не менять)" style="flex:1;min-width:190px;" />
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
            ${ops.security.latestBackup ? `<span class="page-sub" style="margin:0;">Бэкап: ${esc(fmtTime(ops.security.latestBackup.at))}</span>` : ''}
          </div>
          <div class="audit-list">
            ${ops.auditLogs.length ? ops.auditLogs.slice(0, 18).map((a) => `
              <div class="audit-row">
                <div class="audit-top">
                  <strong>${esc(a.actor)}</strong>
                  <span class="mono audit-time">${esc(fmtTime(a.at))}</span>
                </div>
                <div class="audit-act">${esc(a.action)}</div>
              </div>
            `).join('') : '<div class="ops-empty">Событий пока нет</div>'}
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
          toast(password ? 'Пароль и добавочный обновлены' : 'Добавочный номер обновлён');
        } else if (!res.blocked) {
          toast(res.data?.error || 'Не удалось сохранить изменения');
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
            ? `Доступ разблокирован: ${st?.name || ''}`
            : `Сотрудник «${st?.name || ''}» заблокирован — все его сессии сброшены`);
        } else if (!res.blocked) {
          toast(res.data?.error || 'Не удалось изменить доступ');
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
          await refreshBootstrap();
          renderSecurityView();
          toast('Сотрудник добавлен — можно входить по его логину и паролю');
        } else if (!res.blocked) {
          toast(res.data?.error || 'Не удалось добавить сотрудника');
        }
      };
    }
  }

  // ── 4. REAL API CONFIGURATION CARDS (#ops-api-cards in #view-integrations) ─
  function renderOpsIntegrations() {
    const host = document.getElementById('ops-api-cards');
    if (!host) return;
    const origin = window.location.origin.startsWith('http') ? window.location.origin : 'https://ваш-домен.ru';
    const av = ops.integrations?.avito || {};
    const mx = ops.integrations?.max || {};
    const mf = ops.integrations?.megafon || {};
    const wa = ops.integrations?.whatsapp || {};

    host.innerHTML = `
      <!-- Avito Messenger API -->
      <div class="panel">
        <div class="section-title">
          <span>Авито Messenger API</span>
          <span class="st-badge ${av.enabled ? 'st-tone-green' : 'st-tone-muted'}">${av.enabled ? 'Подключён' : 'Не подключён'}</span>
        </div>
        <p class="page-sub" style="margin-bottom:10px;">Приём и отправка сообщений Авито через OAuth2 API.</p>
        <div class="webhook-copy-row">
          <code class="mono">${esc(origin)}/api/webhooks/avito</code>
          <button type="button" class="btn btn-ghost btn-xs" data-copy-wh="${esc(origin)}/api/webhooks/avito">Копировать</button>
        </div>
        <div class="field-row">
          <div class="field"><label>Client ID</label><input id="api-av-cid" class="input mono" value="${esc(av.clientId || '')}" placeholder="client_id" /></div>
          <div class="field"><label>Account User ID</label><input id="api-av-uid" class="input mono" value="${esc(av.userId || '')}" placeholder="123456789" /></div>
        </div>
        <div class="field">
          <label>Client Secret ${av.hasSecret ? `(сохранён: ${esc(av.clientSecretMasked)})` : ''}</label>
          <input id="api-av-sec" class="input mono" type="password" placeholder="${av.hasSecret ? 'Оставьте пустым, чтобы не менять' : 'Client Secret'}" />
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
          <span class="st-badge ${mx.enabled ? 'st-tone-green' : 'st-tone-muted'}">${mx.enabled ? 'Подключён' : 'Не подключён'}</span>
        </div>
        <p class="page-sub" style="margin-bottom:10px;">Подключение бизнес-бота MAX (<code>platform-api2.max.ru</code>).</p>
        <div class="webhook-copy-row">
          <code class="mono">${esc(origin)}/api/webhooks/max</code>
          <button type="button" class="btn btn-ghost btn-xs" data-copy-wh="${esc(origin)}/api/webhooks/max">Копировать</button>
        </div>
        <div class="field">
          <label>Bot Access Token ${mx.hasToken ? `(сохранён: ${esc(mx.botTokenMasked)})` : ''}</label>
          <input id="api-mx-tok" class="input mono" type="password" placeholder="${mx.hasToken ? 'Оставьте пустым, чтобы не менять' : 'Access Token'}" />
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
          <span class="st-badge ${mf.enabled ? 'st-tone-green' : 'st-tone-muted'}">${mf.enabled ? 'Подключён' : 'Не подключён'}</span>
        </div>
        <p class="page-sub" style="margin-bottom:10px;">Исходящие звонки из CRM, карточка входящего вызова и записи разговоров.</p>
        <div class="webhook-copy-row">
          <code class="mono">${esc(origin)}/api/webhooks/megafon</code>
          <button type="button" class="btn btn-ghost btn-xs" data-copy-wh="${esc(origin)}/api/webhooks/megafon">Копировать</button>
        </div>
        <div class="field">
          <label>Домен ВАТС</label>
          <input id="api-mf-dom" class="input mono" value="${esc(mf.vatsDomain || '')}" placeholder="studio.megapbx.ru" />
        </div>
        <div class="field">
          <label>Ключ CRM API ${mf.hasToken ? `(сохранён: ${esc(mf.crmTokenMasked)})` : ''}</label>
          <input id="api-mf-tok" class="input mono" type="password" placeholder="${mf.hasToken ? 'Оставьте пустым, чтобы не менять' : 'Ключ авторизации'}" />
        </div>
        <div class="ops-api-foot">
          <label class="ops-check-row"><input type="checkbox" id="api-mf-on" ${mf.enabled ? 'checked' : ''} /><span>Активен</span></label>
          <button type="button" class="btn btn-primary btn-sm" data-save-api="megafon">Сохранить</button>
        </div>
      </div>

      <!-- WhatsApp Business API (WABA) -->
      <div class="panel">
        <div class="section-title">
          <span>WhatsApp Business API</span>
          <span class="st-badge ${wa.enabled ? 'st-tone-green' : 'st-tone-muted'}">${wa.enabled ? 'Подключён' : 'Не подключён'}</span>
        </div>
        <p class="page-sub" style="margin-bottom:10px;">Официальная интеграция через Wazzup, Chat2Desk или Meta Cloud API.</p>
        <div class="webhook-copy-row">
          <code class="mono">${esc(origin)}/api/webhooks/whatsapp</code>
          <button type="button" class="btn btn-ghost btn-xs" data-copy-wh="${esc(origin)}/api/webhooks/whatsapp">Копировать</button>
        </div>
        <div class="field-row">
          <div class="field">
            <label>Провайдер</label>
            <select id="api-wa-prov" class="input">
              <option value="wazzup" ${wa.provider === 'wazzup' ? 'selected' : ''}>Wazzup v3</option>
              <option value="chat2desk" ${wa.provider === 'chat2desk' ? 'selected' : ''}>Chat2Desk</option>
              <option value="meta" ${wa.provider === 'meta' ? 'selected' : ''}>Meta Cloud API</option>
            </select>
          </div>
          <div class="field">
            <label>Channel ID</label>
            <input id="api-wa-chid" class="input mono" value="${esc(wa.channelId || '')}" placeholder="channel_id" />
          </div>
        </div>
        <div class="field">
          <label>API Key ${wa.hasKey ? `(сохранён: ${esc(wa.apiKeyMasked)})` : ''}</label>
          <input id="api-wa-key" class="input mono" type="password" placeholder="${wa.hasKey ? 'Оставьте пустым, чтобы не менять' : 'API ключ'}" />
        </div>
        <div class="ops-api-foot">
          <label class="ops-check-row"><input type="checkbox" id="api-wa-on" ${wa.enabled ? 'checked' : ''} /><span>Активен</span></label>
          <button type="button" class="btn btn-primary btn-sm" data-save-api="whatsapp">Сохранить</button>
        </div>
      </div>
    `;

    host.querySelectorAll('[data-copy-wh]').forEach((btn) => {
      btn.onclick = async () => {
        await B().copyToClipboard?.(btn.dataset.copyWh);
        toast('Webhook URL скопирован');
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
          toast(`Авито подключён: загружено чатов ${res.data.imported}${res.data.webhookSubscribed ? ', вебхук активен' : ''}`);
        } else if (!res.blocked && !res.authRequired) {
          toast(res.data?.error || 'Сохраните ключи Авито перед синхронизацией');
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
          toast('Боевой вебхук MAX успешно зарегистрирован');
        } else if (!res.blocked && !res.authRequired) {
          toast(res.data?.error || 'Сохраните Bot Token MAX перед подпиской');
        }
      };
    }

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
          };
        } else if (ch === 'whatsapp') {
          config = {
            enabled: host.querySelector('#api-wa-on').checked,
            provider: host.querySelector('#api-wa-prov').value,
            channelId: host.querySelector('#api-wa-chid').value,
            apiKey: host.querySelector('#api-wa-key').value,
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
          toast(`Настройки ${ch.toUpperCase()} сохранены на сервере`);
        } else if (!res.blocked) {
          toast(res.data?.error || 'Не удалось сохранить настройки');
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
    modal?.classList.add('open');
  }

  function closeAuthModal() {
    if (ops.security.requireLogin && !ops.sessionUser) return;
    document.getElementById('auth-login-modal')?.classList.remove('open');
  }

  function wireStaticEvents() {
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
          toast(`Резервная копия создана: ${res.data.file}`);
        } else if (!res.blocked && !res.authRequired) {
          toast(res.data?.error || 'Не удалось создать бэкап');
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
            errEl.textContent = data.error || 'Ошибка входа';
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
        ops.crmStateSynced = false;
        await refreshBootstrap();
        toast(`Выполнен вход: ${data.user.name}`);
      };
    }

    // Logout button
    const logoutBtn = document.getElementById('btn-auth-logout');
    if (logoutBtn) {
      logoutBtn.onclick = async () => {
        await fetch('/api/ops/auth/logout', { method: 'POST' });
        ops.sessionUser = null;
        B().setSessionLock?.(false);
        document.getElementById('auth-login-modal')?.classList.remove('open');
        B().setRole?.('owner');
        ops.rev = 0;
        await refreshBootstrap();
        toast('Сессия завершена');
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
        toast('Возврат в режим Владельца студии');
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
    reapplyAutoLeads: () => {
      if (ops.autoLeads.length) B().ingestAutoLeads?.(ops.autoLeads);
    },
    scheduleServerStatePush,
    getConnectedApiCount,
    renderView: (viewId) => {
      if (viewId === 'inbox') renderInbox();
      if (viewId === 'clients') { renderLoyaltyPanel(); enhanceClientCards(); }
      if (viewId === 'security') renderSecurityView();
      if (viewId === 'integrations') renderOpsIntegrations();
    },
    renderLoyaltyPanel,
    enhanceClientCards,
    enhanceOrderDrawer,
    onOrderCompleted,
    onRoleChanged: (role, managerId) => {
      if (!ops.loaded) return;
      if (role === 'manager') {
        const u = ops.staff.find((x) => x.id === managerId);
        if (u && !u.active) {
          showBlockedOverlay(`Доступ сотрудника «${u.name}» заблокирован владельцем студии`);
          return;
        }
      }
      hideBlockedOverlay();
      renderCurrentViewIfOps();
    },
  };

  document.addEventListener('DOMContentLoaded', () => {
    wireStaticEvents();
    refreshBootstrap();
    // Lightweight 4-second live polling for real-time chats & Megafon incoming call popup!
    setInterval(() => {
      if (document.hidden || ops.blockedInfo) return;
      if (ops.security.requireLogin && !ops.sessionUser) return;
      refreshBootstrap({ silent: true, poll: true });
    }, 4000);
  });
})();
