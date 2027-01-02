(() => {
  'use strict';

  const DEFAULT_BRAND = 'Детейлинг';
  function studioName(value) {
    const name = String(value || '').trim();
    return !name || /^(?:(?:LSK|ЛСК)[\s_.-]*(?:Detailing|Детейлинг)?|RD Tuning|Detailing Studio)$/i.test(name)
      ? DEFAULT_BRAND : name;
  }

  const CFG_KEY = 'rd_tuning_crm_cfg_v2';
  const BAYS = [
    { id: 1, name: 'Бокс 1', spec: 'Полиуретан PPF' },
    { id: 2, name: 'Бокс 2', spec: 'Полировка / Керамика' },
    { id: 3, name: 'Бокс 3', spec: 'Шумоизоляция / Тонировка' },
    { id: 4, name: 'Бокс 4', spec: 'Контроль / Выдача' },
  ];

  const STAGES = [
    { id: 'new', label: L.text('Новые заявки'), color: '#60a5fa', pct: 15 },
    { id: 'inspect', label: L.text('Приёмка и осмотр'), color: '#f59e0b', pct: 35 },
    { id: 'work', label: L.text('В боксе (работа)'), color: '#34d399', pct: 68 },
    { id: 'qc', label: L.text('Контроль качества'), color: '#d4a15e', pct: 88 },
    { id: 'ready', label: L.text('Готово к выдаче'), color: '#a7f3d0', pct: 100 },
  ];

  const BODY_ZONES = [
    { id: 'front_bumper', label: L.text('Передний бампер') },
    { id: 'hood', label: L.text('Капот') },
    { id: 'windshield', label: L.text('Лобовое стекло') },
    { id: 'left_fender', label: L.text('Левое крыло') },
    { id: 'right_fender', label: L.text('Правое крыло') },
    { id: 'left_doors', label: L.text('Левые двери') },
    { id: 'right_doors', label: L.text('Правые двери') },
    { id: 'roof', label: L.text('Крыша') },
    { id: 'trunk', label: L.text('Багажник / зад. дверь') },
    { id: 'rear_bumper', label: L.text('Задний бампер') },
  ];

  const MARK_CYCLE = ['', 'ppf', 'chip', 'scratch', 'polish'];
  const MARK_LABELS = {
    '': L.text('Без замечаний'),
    ppf: L.text('Оклейка PPF'),
    chip: L.text('Скол ЛКП'),
    scratch: L.text('Царапина'),
    polish: 'Полировка',
  };

  const DEFAULT_CHECKLIST = [
    { text: 'Двухфазная мойка и очистка от битума/металлических вкраплений', done: true },
    { text: 'Осмотр ЛКП под толщиномером и заполнение карты кузова', done: true },
    { text: 'Внести фактический расход плёнки и обрезков по рулону', done: false },
    { text: 'Контроль кромок, подворотов и глянца под лампой Scangrip', done: false },
    { text: 'Фото «после» и отправка отчёта клиенту', done: false },
  ];

  const UPSELL_CATALOG = [
    { key: 'лобов', title: 'Бронирование лобового стекла', price: 24000, desc: L.text('Защита от сколов на трассе в 1 визит: пока авто уже в боксе') },
    { key: 'антидожд', title: 'Антидождь на все стёкла', price: 9500, desc: L.text('Наносится за 40 минут, маржа студии выше 80%') },
    { key: 'шумоиз', title: 'Шумоизоляция колёсных арок', price: 28000, desc: L.text('Популярная допуслуга студии: комфортная тишина на трассе') },
    { key: 'кож', title: 'Керамическая защита кожи и экранов', price: 18000, desc: L.text('Защита салона от окрашивания и царапин глянца') },
  ];

  const CALC_CLASSES = [
    { id: 'sedan', label: L.text('Седан / Купе'), sub: 'BMW 3/4, C-Class', mult: 1.0 },
    { id: 'suv', label: L.text('Кроссовер'), sub: 'X5, Cayenne, Q7', mult: 1.18 },
    { id: 'big', label: L.text('Внедорожник'), sub: 'G63, Li L9, RR', mult: 1.32 },
    { id: 'sport', label: L.text('Премиум / Спорт'), sub: '911, AMG GT, M4', mult: 1.25 },
  ];

  const CALC_SERVICES = [
    { id: 'ppf_risk', title: 'Зоны риска (PPF)', meta: L.text('Бампер, капот, крылья, фары, стойки'), base: 85000, meters: 6.5, days: 1 },
    { id: 'ppf_full', title: 'Полная оклейка PPF', meta: L.text('Весь кузов в полиуретан с подворотами'), base: 235000, meters: 17.5, days: 4 },
    { id: 'polish', title: 'Восстановительная полировка', meta: L.text('Устранение паутинки и глубокого глянца'), base: 34000, meters: 0, days: 1 },
    { id: 'ceramic', title: 'Керамика 9H (2 слоя)', meta: L.text('Гидрофоб + защита от реагентов и УФ'), base: 38000, meters: 0, days: 1 },
    { id: 'windshield', title: 'Броня лобового стекла', meta: L.text('Прозрачная защитная плёнка от сколов'), base: 22000, meters: 1.8, days: 0.5 },
    { id: 'shumka', title: 'Шумоизоляция салона', meta: L.text('Премиум-материалы: двери, арки, пол, багажник'), base: 54000, meters: 0, days: 2 },
    { id: 'antichrome', title: 'Антихром молдингов', meta: L.text('Оклейка в чёрный глянец / покраска'), base: 26000, meters: 1.2, days: 1 },
    { id: 'tint', title: 'Атермальная тонировка', meta: L.text('Защита салона от солнца и жары'), base: 16000, meters: 2.0, days: 0.5 },
  ];

  const MASTERS_LIST = ['Артём Громов', 'Денис Кравцов', 'Максим Лебедев'];
  const MASTER_SLUGS = {
    artem: 'Артём Громов',
    denis: 'Денис Кравцов',
    maksim: 'Максим Лебедев',
    maxim: 'Максим Лебедев',
  };
  const serviceChips = ['Зоны риска PPF','Полная оклейка PPF','Полировка кузова','Керамика 9H',
    'Броня лобового','Шумоизоляция','Антихром','Тонировка'];

  let cfg = loadCfg();
  let state={orders:[],clients:[],rolls:[],settings:[]};
  let activeView = 'pipeline';
  let boardMode = 'all';
  let activeOrderId = null;
  let calcClassId = 'suv';
  let calcSelected = new Set();
  const initUrlParams = new URLSearchParams(window.location.search);
  const urlRoleParam = (initUrlParams.get('role') || initUrlParams.get('mode') || '').trim().toLowerCase();
  const urlMasterParam = (initUrlParams.get('master') || '').trim();
  const resolvedUrlMaster = MASTER_SLUGS[urlMasterParam.toLowerCase()] || urlMasterParam;
  let roleLocked = urlRoleParam === 'master';
  let sessionRoleLocked = false;
  let masterNameLocked = Boolean(roleLocked && resolvedUrlMaster);
  let currentRole = roleLocked ? 'master' : (urlRoleParam === 'manager' ? 'manager' : 'owner');
  let activeManagerId = localStorage.getItem('rd_tuning_manager_id') || 'st-mgr-1';
  let activeMasterName = resolvedUrlMaster || localStorage.getItem('rd_tuning_master_name') || 'Денис Кравцов';

  function isRoleSwitchLocked() {
    return roleLocked || sessionRoleLocked;
  }
  let draggedOrderId = null;
  let newOrderPhotoData = null;
  let activeZoneBrush = '';
  let bitrixLogs=[];

  function resolveCarImage(order) {
    const model = String(order.carModel || '');
    const image = order.carImage || '';
    const photo = order.photos?.find(p => p.src && p.tag === 'До') || order.photos?.find(p => p.src);
    if (photo) return photo.src;
    if (image && !image.startsWith('assets/')) return image;
    if (!image && document.body.dataset.demo === 'true' && order.id === 'RD-2422' && model === 'Li Auto L9 Max') return 'assets/li-l9.jpg';
    // Keep a sample photograph only if it depicts the model on the card.
    const examples = {
      'assets/bmw-m4.jpg': /m4/i,
      'assets/merc-g63.jpg': /g[ -]?63/i,
      'assets/audi-rs6.jpg': /rs[ -]?6/i,
      'assets/porsche-cayenne.jpg': /cayenne|кайен/i,
    };
    if (examples[image]?.test(model)) return image;
    return /li\s*auto|lixiang|l9|l7|tank|range|suv|gls|gle|tahoe/i.test(model)
      ? 'assets/suv-preview.svg' : 'assets/car-preview.svg';
  }

  function loadCfg() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch {}
    const params = new URLSearchParams(window.location.search);
    const urlBrand = (params.get('brand') || '').trim();
    const urlCity = (params.get('city') || '').trim();
    const urlTaxRaw = params.get('tax');
    const urlTax = urlTaxRaw !== null && urlTaxRaw !== '' ? Math.max(0, Math.min(50, Number(urlTaxRaw) || 0)) : null;
    const savedCity = (saved.city || '').trim();
    const cleanSavedCity = savedCity === 'Краснодар' ? '' : savedCity;
    const cur = L.cur;
    return {
      brand: studioName(urlBrand || saved.brand),
      city: urlCity || (urlBrand ? '' : cleanSavedCity),
      cur,
      taxPct: urlTax !== null ? urlTax : Math.max(0, Math.min(50, Number(saved.taxPct) || 0)),
      planTarget: Number(saved.planTarget) || 2500000,
      tgToken: saved.tgToken || '',
      tgChat: saved.tgChat || '',
      tgConnected: Boolean(saved.tgConnected && (saved.tgToken || saved.tgServerMode) && saved.tgChat),
      tgServerMode: Boolean(saved.tgServerMode),
      b24Webhook: saved.b24Webhook || '',
      b24Connected: Boolean(saved.b24Connected),
      aiKey: saved.aiKey || '',
      aiModel: saved.aiModel || 'gemini-2.5-flash',
      aiConnected: Boolean(saved.aiConnected && saved.aiKey),
    };
  }

  function saveCfg() {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch {}
  }

  function displayNumber(o){return o.number?'RD-'+String(o.number).padStart(4,'0'):o.id.length>12?'RD-'+o.id.slice(-7).toUpperCase():o.id}
  function saveState() {
    return CrmSync.save(state);
  }
  function saveStudioSettings(){
    const target=state.settings[0];
    if(!target)return;
    const {brand,city,taxPct,planTarget}=cfg;
    Object.assign(target,{brand,city,taxPct,planTarget});
    return saveState();
  }
  function requireValid(o){
    const error=Studio.bookingError(o,state.orders);
    if(error){toast(error);return false}
    if(Number(o.prepayment||0)+Number(o.bonusRedeemed||0)>Number(o.price||0)){
      toast(L.text('Оплата и бонусы превышают сумму заказа'));return false;
    }
    if(!o.rollId&&o.stage!=='new'&&(o.filmMeters||o.filmWasteMeters)){
      toast(L.text('Укажите рулон для резерва или списания'));return false;
    }
    const roll=getRoll(o.rollId);
    if(roll){
      const stock=Studio.inventory(roll,[o,...state.orders.filter(r=>r.id!==o.id)]);
      if(stock.left<0){toast(L.text('На рулоне не хватает ')+(-stock.left)+L.text(' м'));return false}
    }
    return true;
  }

  const rub = L.money;

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function getRoll(rollId) {
    return (state.rolls || []).find((r) => r.id === rollId) || null;
  }

  function getRollUsage(rollId) {
    const roll=getRoll(rollId);
    return roll?Studio.inventory(roll,state.orders):{used:0,reserved:0,left:0,pct:0};
  }

  function calcOrderEcon(o) {
    const price = Number(o.price) || 0;
    const roll = getRoll(o.rollId);
    const costPerM = Number(o.filmCostPerM) || Number(roll?.costPerM) || 4800;
    const totalMeters = Number(((Number(o.filmMeters) || 0) + (Number(o.filmWasteMeters) || 0)).toFixed(1));
    const filmCost = Math.round(totalMeters * costPerM);
    const cons = Number(o.consumablesCost) || 0;
    const masterPay = Math.round(price * ((Number(o.masterPct) || 0) / 100));
    const taxPct = Math.max(0, Math.min(50, Number(cfg && cfg.taxPct) || 0));
    const taxAmount = Math.round(price * (taxPct / 100));
    const profit = price - (Number(o.bonusRedeemed)||0) - filmCost - cons - masterPay - taxAmount;
    const marginPct = price > 0 ? Math.round((profit / price) * 100) : 0;
    return { price, costPerM, totalMeters, filmCost, cons, masterPay, masterPct:Number(o.masterPct)||0, taxPct, taxAmount, profit, marginPct, rollName: roll ? roll.name : L.text('Без плёнки') };
  }

  function toast(msg, undoFn) {
    msg = L.error(msg);
    const el = document.getElementById('toast');
    if (!el) return;
    clearTimeout(window.__t);
    if (typeof undoFn === 'function') {
      el.classList.add('toast-undo');
      el.innerHTML = L.ui`<span class="toast-check" aria-hidden="true">✓</span><span class="toast-msg">${esc(msg)}</span><button type="button" class="toast-undo-btn" id="btn-toast-undo">Отменить</button>`;
      const btn = el.querySelector('#btn-toast-undo');
      if (btn) {
        btn.onclick = (e) => {
          e.stopPropagation();
          clearTimeout(window.__t);
          el.classList.remove('show', 'toast-undo');
          undoFn();
        };
      }
      el.classList.add('show');
      window.__t = setTimeout(() => el.classList.remove('show', 'toast-undo'), 5400);
      return;
    }
    el.classList.remove('toast-undo');
    el.textContent = msg;
    el.classList.add('show');
    window.__t = setTimeout(() => el.classList.remove('show'), 2600);
  }

  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
  }

  function isOwnerMode() {
    return currentRole === 'owner';
  }

  function isManagerMode() {
    return currentRole === 'manager';
  }

  function isMasterMode() {
    return currentRole === 'master';
  }

  function getVisibleOrders() {
    if (!isMasterMode()) return state.orders;
    return state.orders.filter((o) => o.masterName === activeMasterName);
  }

  function ensureChecklist(o) {
    if (!Array.isArray(o.checklist) || !o.checklist.length) {
      return DEFAULT_CHECKLIST.map(item=>({...item,done:false}));
    }
    return o.checklist;
  }

  // ── Dynamic Injection of RD Tuning Extra Panels (Zero conflicts with ChatGPT HTML/CSS!) ──
  function ensureDynamicContainers() {
    // 1. Add "Склад плёнки" nav tab + view if not already in HTML
    if (!document.querySelector('[data-view="rolls"]')) {
      const pipelineNav = document.querySelector('[data-view="calc"]');
      if (pipelineNav) {
        const rollsBtn = document.createElement('button');
        rollsBtn.type = 'button';
        rollsBtn.className = 'nav-item';
        rollsBtn.dataset.view = 'rolls';
        rollsBtn.dataset.ownerOnly = '1';
        rollsBtn.innerHTML = L.ui('<span>Склад плёнки</span><span class="nav-badge" id="nav-count-rolls">4</span>');
        pipelineNav.insertAdjacentElement('afterend', rollsBtn);
      }
    }

    if (!document.getElementById('view-rolls')) {
      const main = document.querySelector('main.main');
      if (main) {
        const sec = document.createElement('section');
        sec.className = 'view';
        sec.id = 'view-rolls';
        sec.innerHTML = L.ui`
          <div class="page-head">
            <div>
              <h1 class="page-title">Склад плёнки</h1>
            </div>
            <button type="button" class="btn btn-primary" id="btn-add-roll">+ Добавить рулон</button>
          </div>
          <div class="kpi-grid" id="rolls-kpi-grid"></div>
          <div class="work-toolbar"><input class="input" id="stock-query" type="search" placeholder="Название плёнки" aria-label="Название плёнки">
            <div class="work-switch" id="stock-scope"><button data-stock="all" aria-pressed="true">Все <b></b></button>
            <button data-stock="low" aria-pressed="false">Остаток ≤ 6 м <b></b></button></div>
          </div>
          <div id="stock-empty" class="work-empty" hidden>Ничего не найдено <button type="button">Сбросить фильтры</button></div>
          <div class="vip-grid" id="rolls-grid"></div>
        `;
        main.appendChild(sec);
      }
    }

    // 3. Target static integrations grid (below #ops-api-cards)
    const intGrid = document.querySelector('#view-integrations .int-grid:not(#ops-api-cards)');

    // 4. Add Daily Report / Preview modal if not present
    if (!document.getElementById('tg-preview-modal')) {
      const m = document.createElement('div');
      m.className = 'modal-backdrop';
      m.id = 'tg-preview-modal';
      m.innerHTML = '<div class="modal" id="tg-preview-body"></div>';
      document.body.appendChild(m);
      m.onclick = (e) => {
        if (e.target.id === 'tg-preview-modal') m.classList.remove('open');
      };
    }

    // 5. Add New Roll modal if not present
    if (!document.getElementById('new-roll-modal')) {
      const rm = document.createElement('div');
      rm.className = 'modal-backdrop';
      rm.id = 'new-roll-modal';
      rm.innerHTML = L.ui`
        <div class="modal">
          <div class="drawer-head" style="margin-bottom:12px;">
            <div>
              <h2 class="page-title" style="font-size:18px;">Добавить рулон плёнки</h2>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-close-roll-modal">Закрыть</button>
          </div>
          <form id="new-roll-form">
            <div class="field">
              <label>Название рулона *</label>
              <input name="name" class="input" required placeholder="Например: Stek DYNOshield Gloss (1.52м)" />
            </div>
            <div class="field-row">
              <div class="field">
                <label>Закупочная цена за 1 пог. м (₽) *</label>
                <input name="costPerM" class="input mono" type="number" required step="0.01" value="${L.input(4600)}" />
              </div>
              <div class="field">
                <label>Длина рулона (пог. м) *</label>
                <input name="totalM" class="input mono" type="number" step="0.5" required value="15" />
              </div>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
              <button type="button" class="btn btn-ghost" id="btn-cancel-roll-modal">Отмена</button>
              <button type="submit" class="btn btn-primary">Добавить рулон</button>
            </div>
          </form>
        </div>
      `;
      document.body.appendChild(rm);
      rm.onclick = (e) => { if (e.target.id === 'new-roll-modal') rm.classList.remove('open'); };
    }

    // 6. Add "Ссылки для мастеров" button in sidebar & modal
    const shareBrandBtn = document.getElementById('btn-share-brand');
    if (shareBrandBtn && !document.getElementById('btn-master-links')) {
      const mBtn = document.createElement('button');
      mBtn.type = 'button';
      mBtn.className = 'btn btn-ghost btn-sm';
      mBtn.id = 'btn-master-links';
      mBtn.dataset.ownerOnly = '1';
      mBtn.textContent = L.text('Ссылки для мастеров');
      shareBrandBtn.insertAdjacentElement('beforebegin', mBtn);
    }

    if (!document.getElementById('master-links-modal')) {
      const mlm = document.createElement('div');
      mlm.className = 'modal-backdrop';
      mlm.id = 'master-links-modal';
      mlm.innerHTML = '<div class="modal" id="master-links-body"></div>';
      document.body.appendChild(mlm);
      mlm.onclick = (e) => { if (e.target.id === 'master-links-modal') mlm.classList.remove('open'); };
    }

    // 8. Add Master Access card inside Integrations view
    if (intGrid && !document.getElementById('master-access-card')) {
      const mc = document.createElement('div');
      mc.className = 'panel';
      mc.id = 'master-access-card';
      mc.innerHTML = L.ui`
        <div class="section-title">
          <span>Ссылки для мастеров</span>
        </div>
        <p class="page-sub" style="margin-bottom:10px;">Персональные веб-ссылки для приёмки авто и списания расхода плёнки с телефона.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="btn-int-master-links">Открыть ссылки</button>
        </div>
      `;
      intGrid.appendChild(mc);
    }

    // 9. Add "Выгрузить в Excel (CSV)" button in Analytics header
    const finTgBtn = document.getElementById('btn-daily-tg-fin');
    if (finTgBtn && !document.getElementById('btn-export-csv')) {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;';
      const csvBtn = document.createElement('button');
      csvBtn.type = 'button';
      csvBtn.className = 'btn btn-ghost';
      csvBtn.id = 'btn-export-csv';
      csvBtn.textContent = L.text('Выгрузить базу в Excel (CSV)');
      finTgBtn.parentNode.insertBefore(wrap, finTgBtn);
      wrap.appendChild(csvBtn);
      wrap.appendChild(finTgBtn);
    }
  }

  function exportOrdersCsv() {
    const header = [
      'ID', L.text('Автомобиль'), L.text('Госномер'), L.text('Клиент'), L.text('Телефон'), L.text('Услуги'),
      L.text('Этап'), L.text('Бокс'), L.text('Мастер'), L.text('Сумма (₽)'), L.text('Оплачено (₽)'), L.text('Остаток с клиента (₽)'),
      L.text('Рулон плёнки'), L.text('Расход плёнки (м)'), L.text('Закупка плёнки (₽)'), L.text('Выплата мастеру (₽)'), L.text('Чистая маржа (₽)'),
      L.text('Срок'), L.text('Источник'), L.text('Заметки'),
    ];
    const csvCell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = state.orders.map((o) => {
      const econ = calcOrderEcon(o);
      const stObj = STAGES.find((s) => s.id === o.stage);
      const bayObj = BAYS.find((b) => b.id === Number(o.bayId));
      const prepay = Number(o.prepayment) || 0;
      const balance = Studio.due(o);
      return [
        o.id, o.carModel, o.carPlate, o.clientName, o.clientPhone, (o.services || []).map(L.display).join(', '),
        stObj ? L.display(stObj.label) : o.stage, bayObj ? L.display(bayObj.name) : '', L.staffName(o.masterName),
        L.input(o.price), L.input(prepay), L.input(balance),
        L.display(econ.rollName), econ.totalMeters, L.input(econ.filmCost), L.input(econ.masterPay), L.input(econ.profit),
        L.display(o.dueDate), L.display(o.source), o.notes,
      ].map(csvCell).join(';');
    });
    const content = '\uFEFF' + [header.map(csvCell).join(';'), ...rows].join('\r\n');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dt = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `${L.text(cfg.brand).toLowerCase().replace(/[^a-zа-яё0-9]+/gi, '-')}-crm-${dt}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast(L.ui`Выгружено ${state.orders.length} заказов в Excel (CSV)`);
  }

  // ── Bitrix24 Two-Way Sync Helpers ────────────────────────────────────────
  function logBitrix(msg) {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    bitrixLogs.unshift(`${hh}:${mm}  ${msg}`);
    bitrixLogs = bitrixLogs.slice(0, 12);
    const el = document.getElementById('b24-log');
    if (el) el.textContent = bitrixLogs.join('\n');
  }

  async function syncStageToBitrix(order, stageLabel) {
    if (!order.bitrixId) return;
    logBitrix(L.ui`Bitrix24 #${order.bitrixId} <- Статус «${stageLabel}» (${order.carModel})`);
    if (cfg.b24Webhook) {
      try {
        await fetch(`${cfg.b24Webhook.replace(/\/$/, '')}/crm.timeline.comment.add.json`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fields: {
              ENTITY_ID: order.bitrixId,
              ENTITY_TYPE: 'deal',
              COMMENT: `[${L.text(cfg.brand)} CRM] Авто ${order.carModel} переведено на этап: ${stageLabel}. Расход плёнки: ${calcOrderEcon(order).totalMeters} м.`,
            },
          }),
        });
      } catch {}
    }
  }

  function simulateBitrixPull() {
    const samples = [
      { car: 'Porsche Macan GTS', client: L.text('Вячеслав К.'), phone: '+7 918 334-12-09', svc: L.text('Зоны риска PPF (SunTek)'), price: 115000, roll: 'roll-suntek', m: 6.8 },
      { car: 'BMW X7 M60i', client: L.text('Артём Н.'), phone: '+7 988 901-44-22', svc: L.text('Полная оклейка PPF + Антихром'), price: 320000, roll: 'roll-suntek', m: 19.5 },
      { car: 'Range Rover Sport', client: L.text('Ольга Д.'), phone: '+7 928 770-55-18', svc: L.text('Матовый полиуретан LLumar'), price: 310000, roll: 'roll-llumar', m: 18.0 },
    ];
    const pick = samples[Math.floor(Math.random() * samples.length)];
    const b24Id = String(4812 + Math.floor(Math.random() * 80));
    const order = {
      id: 'RD-'+CrmSync.uid(),
      carModel: pick.car,
      carPlate: L.text('Из Битрикс24'),
      carColor: 'Уточнить при приёмке',
      carImage: '',
      clientName: pick.client,
      clientPhone: pick.phone,
      services: [pick.svc],
      stage: 'new',
      bayId: null,
      masterName: 'Не назначен',
      price: pick.price,
      rollId: state.rolls.some(r=>r.id===pick.roll)?pick.roll:'',
      filmMeters: pick.m,
      filmWasteMeters: 0,
      filmCostPerM: (getRoll(pick.roll) || {}).costPerM || 4800,
      consumablesCost: 6000,
      masterPct: 28,
      dueDate: 'Согласовать бокс',
      source: 'Bitrix24',
      bitrixId: b24Id,
      notes: `Импортировано из Битрикс24 (Сделка #${b24Id})`,
      defects: {},
    };
    state.orders.unshift(order);
    saveState();

    logBitrix(L.ui`Bitrix24 #${b24Id} -> Импортирована сделка: ${pick.car} (${rub(pick.price)})`);
    renderAll();
    toast(L.ui`Сделка #${b24Id} из Битрикс24 добавлена в воронку`);
  }

  async function connectBitrix24() {
    const url = (document.getElementById('b24-url').value || '').trim().replace(/\/$/, '');
    if(document.body.dataset.demo==='true'){toast(L.text('Внешние подключения отключены'));return}
    if (!url) {
      toast(L.text('Укажите адрес подключения Битрикс24'));
      return;
    }
    try {
      const resp = await fetch(`${url}/crm.deal.list.json?ORDER[ID]=DESC&FILTER[CLOSED]=N&SELECT[]=ID&SELECT[]=TITLE&SELECT[]=OPPORTUNITY`);
      const data = await resp.json();
      if (!resp.ok || !data.result) {
        toast(L.text('Битрикс24 не ответил: проверьте права вебхука (crm)'));
        return;
      }
      cfg.b24Webhook = url;
      cfg.b24Connected = true;
      saveCfg();
      let imported = 0;
      (data.result || []).slice(0, 5).forEach((d) => {
        if (state.orders.some((o) => o.bitrixId === String(d.ID))) return;
        state.orders.unshift({
          id: 'B24-' + d.ID,
          carModel: d.TITLE || L.text('Сделка #') + d.ID,
          carPlate: 'Bitrix24 #' + d.ID,
          carColor: 'Из Битрикс24',
          carImage: '',
          clientName: 'Клиент Битрикс24',
          clientPhone: '',
          services: [L.text('Из Битрикс24')],
          stage: 'new',
          bayId: null,
          masterName: 'Не назначен',
          price: Number(d.OPPORTUNITY) || 0,
          rollId: '',
          filmMeters: 0,
          filmWasteMeters: 0,
          filmCostPerM: 4800,
          consumablesCost: 0,
          masterPct: 28,
          dueDate: 'Уточнить',
          source: 'Bitrix24',
          bitrixId: String(d.ID),
          notes: 'Подтянуто напрямую из вашего Битрикс24',
          defects: {},
        });
        imported++;
      });
      saveState();
      logBitrix(L.ui`Подключён реальный Битрикс24 · Импортировано сделок: ${imported}`);
      renderAll();
      toast(L.ui`Битрикс24 подключён! Подтянуто сделок: ${imported}`);
    } catch (e) {
      toast(L.text('Не удалось обратиться к Битрикс24 (CORS/сеть): ') + e.message);
    }
  }

  // ── Daily Report & Period Helpers ───────────────────────────────────────
  function cashFor(from,to){
    return state.orders.reduce((s,o)=>s+Studio.payments(o,from,to),0);
  }
  function period(from,to){
    const done=state.orders.filter(o=>o.completedAt&&Studio.finished(o)&&Studio.day(new Date(o.completedAt))>=from&&Studio.day(new Date(o.completedAt))<=to);
    const sum=k=>done.reduce((s,o)=>s+calcOrderEcon(o)[k],0);
    const booked=state.orders.reduce((s,o)=>s+Studio.bookedMinutes(o,from,to),0);
    const days=(Date.parse(to)-Date.parse(from))/86400000+1;
    return {cash:cashFor(from,to),count:done.length,sales:sum('price'),film:sum('filmCost'),meters:sum('totalMeters'),tax:sum('taxAmount'),
      profit:sum('profit'),masters:sum('masterPay'),load:Math.round(booked/(BAYS.length*12*60*days)*100),
      waste:done.reduce((s,o)=>s+Number(o.filmWasteMeters||0),0)};
  }
  function bayMeter(pct) {
    const filled = Math.round(pct * 24 / 100);
    return `<div class="tick-bar" style="--ticks:24;" aria-hidden="true">${'<span class="tick is-ok"></span>'.repeat(filled)}${'<span class="tick"></span>'.repeat(24 - filled)}</div>`;
  }

  const metres = new Intl.NumberFormat(L.locale, { maximumFractionDigits: 2 });
  const lengthText = n => metres.format(n) + L.text(' м');

  function filmStock() {
    return (state.rolls || []).map(r => ({
      id: r.id, name: r.name || r.brand, costPerM: Number(r.costPerM) || 0,
      ...Studio.inventory(r, state.orders)
    }));
  }

  function rollLabel(roll) {
    const name = L.english ? L.display(roll.name) : roll.name.replace(/\s*\((\d+)[.,](\d+)\s*м\)\s*$/i, ' · $1,$2\u00a0м');
    const spent = Studio.meters(Math.max(0, (Number(roll.total) || 0) - (Number(roll.left) || 0)));
    const leftPct = roll.total > 0 ? Math.max(0, Math.min(100, (roll.left / roll.total) * 100)) : 0;
    const spentPct = roll.total > 0 ? Math.max(0, Math.min(100, 100 - leftPct)) : 0;
    const low = roll.left <= 6;
    return L.ui`
      <svg class="film-outline" viewBox="0 0 46 36" aria-hidden="true" focusable="false"
        fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">
        <g transform="translate(8 20) rotate(-23)">
          <ellipse rx="5.25" ry="9"/>
          <ellipse rx="2.1" ry="4.25"/>
          <path d="M0-9h24a5.25 9 0 0 1 0 18H0"/>
          <path d="M0 9c2 3.5 6 6 11 6h24c-5 0-9-2.5-11-6"/>
        </g>
      </svg>
      <span class="film-detail">
        <strong>${esc(L.display(name))}</strong>
        <span class="client-car">Из ${lengthText(roll.total)} · Списано ${lengthText(roll.used)}${roll.reserved ? L.text(' · Резерв ') + lengthText(roll.reserved) : ''}</span>
        <span class="film-bar" aria-hidden="true">
          ${leftPct > 0 ? `<span class="film-bar-left${low ? ' is-low' : ''}" style="width:${leftPct.toFixed(1)}%"></span>` : ''}
          ${spentPct > 0 ? `<span class="film-bar-spent" style="width:${spentPct.toFixed(1)}%"></span>` : ''}
        </span>
      </span>
      <span class="film-amount${low ? ' is-low' : ''}">
        <strong class="is-left">${lengthText(roll.left)}</strong>
        <small class="is-spent">−${lengthText(spent)}</small>
      </span>`;
  }

  function filmPanel(rolls) {
    const total = field => lengthText(Studio.meters(rolls.reduce((sum, roll) => sum + roll[field], 0)));
    const header = L.ui`
      <div class="film-heading">
        <h2 class="section-title">Плёнка на складе</h2>
        <button id="btn-bento-open-rolls" type="button">На склад
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12 12 4M4.5 4H12v7.5"/></svg>
        </button>
      </div>`;
    if (!rolls.length) return header + L.ui('<p class="film-empty">Добавьте первый рулон на складе, чтобы видеть остатки здесь.</p>');
    return header + L.ui`
      <dl class="film-totals">
        <div><dt>Доступно</dt><dd>${total('left')}</dd></div>
        <div><dt>В резерве</dt><dd>${total('reserved')}</dd></div>
        <div><dt>Списано</dt><dd>${total('used')}</dd></div>
      </dl>
      <div class="film-list">
        ${rolls.map(roll => `
          <button type="button" class="film-row" data-film-id="${esc(roll.id)}">
            ${rollLabel(roll)}
            <svg class="film-chevron" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m6 3.5 4.5 4.5L6 12.5"/></svg>
          </button>`).join('')}
      </div>`;
  }


  function getPeriodWindow(mode) {
    const today = Studio.day();
    if (mode === 'day') {
      const prevDay = Studio.day(new Date(), -1);
      return {
        key: 'day',
        title: L.text('Отчёт за день'),
        cashLabel: L.text('Поступления за сегодня'),
        dateBadge: new Date().toLocaleDateString(L.locale, { day: 'numeric', month: 'long' }),
        from: today,
        to: today,
        prevFrom: prevDay,
        prevTo: prevDay,
        prevLabel: L.text('ко вчера'),
      };
    }
    if (mode === 'week') {
      const mondayOffset = (new Date(today).getUTCDay() + 6) % 7;
      const from = Studio.day(new Date(), -mondayOffset);
      const prevFrom = Studio.day(new Date(), -mondayOffset - 7);
      const prevTo = Studio.day(new Date(), -mondayOffset - 1);
      return {
        key: 'week',
        title: L.text('Отчёт за неделю'),
        cashLabel: L.text('Поступления за неделю'),
        dateBadge: `${new Date(from).toLocaleDateString(L.locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })} - ${new Date(today).toLocaleDateString(L.locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })}`,
        from,
        to: today,
        prevFrom,
        prevTo,
        prevLabel: L.text('к прошлой неделе'),
      };
    }
    const from = today.slice(0, 8) + '01';
    const curMonthDate = new Date(Date.parse(from));
    const prevMonthEnd = new Date(curMonthDate.getTime() - 86400000);
    const prevTo = prevMonthEnd.toISOString().slice(0, 10);
    const prevFrom = prevTo.slice(0, 8) + '01';
    return {
      key: 'month',
      title: L.text('Отчёт за месяц'),
      cashLabel: L.text('Поступления за месяц'),
      dateBadge: new Date().toLocaleDateString(L.locale, { month: 'long', year: 'numeric' }),
      from,
      to: today,
      prevFrom,
      prevTo,
      prevLabel: L.text('к прошлому месяцу'),
    };
  }

  function buildDailyReportData(mode = finReportPeriod) {
    const win = getPeriodWindow(mode);
    const stat = period(win.from, win.to);
    const prevStat = period(win.prevFrom, win.prevTo);
    const busyBays = BAYS.filter(b => state.orders.some(o => +o.bayId === b.id && Studio.active(o))).length;
    const rolls = filmStock();
    const text = [
      `${win.title}: ${L.text(cfg.brand)}${cfg.city ? ' (' + L.display(cfg.city) + ')' : ''}`,
      L.ui`Период: ${win.dateBadge}`,
      L.ui`Активных машин: ${state.orders.filter(o => Studio.accepted(o)&&!Studio.finished(o)).length} (занято боксов: ${busyBays}/${BAYS.length})`,
      `${win.cashLabel}: ${rub(stat.cash)}`,
      L.ui`Расход плёнки (закупка): ${rub(stat.film)} (${stat.meters.toFixed(1)} м)`,
      ...(Number(cfg.taxPct) > 0 ? [L.ui`Налог (${cfg.taxPct}%): ${rub(stat.tax)}`] : []),
      L.ui`Маржа завершённых заказов: ${rub(stat.profit)}`,
      '',
      L.text('Плёнка на складе:'),
      ...rolls.map(r => L.ui`• ${L.display(r.name)} - доступно ${lengthText(r.left)}, в резерве ${lengthText(r.reserved)}, списано ${lengthText(r.used)}`),
    ].join('\n');
    return { win, stat, prevStat, busyBays, rolls, text };
  }

  async function triggerDailyReport() {
    const { text, win } = buildDailyReportData(finReportPeriod);
    await copyToClipboard(text);
    toast(L.ui`${win.title} скопирован`);
  }

  // ── Gemini AI Helpers ────────────────────────────────────────────────────
  async function callGemini(prompt, fallbackText) {
    if (document.body.dataset.demo==='true'||!cfg.aiKey) return fallbackText;
    try {
      const model = cfg.aiModel || 'gemini-2.5-flash';
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.aiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        }
      );
      const data = await resp.json();
      const out = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (out) return out.trim();
      return fallbackText;
    } catch {
      return fallbackText;
    }
  }

  // ── Renderers ────────────────────────────────────────────────────────────
  function renderBrand() {
    const brandNameEl = document.getElementById('brand-name');
    const brandVal = L.text(studioName(cfg.brand));
    brandNameEl.textContent = brandVal;
    document.getElementById('brand-city').textContent = cfg.city ? L.ui`${cfg.city} · Операционная CRM` : L.text('Операционная CRM студии');
    const parts = brandVal.split(/[\s_.]+/).filter(Boolean);
    const initials = /^[A-ZА-ЯЁ]{3}$/.test(parts[0] || '')
      ? parts[0].toUpperCase()
      : parts.slice(0, 2).map((w) => w[0].toUpperCase()).join('');
    const markEl = document.getElementById('brand-initials');
    markEl.innerHTML = brandVal === L.text(DEFAULT_BRAND) ? overviewIcon('car') : `<span class="brand-mark-txt">${esc(initials)}</span><span class="brand-mark-bar"></span>`;
    document.title = brandVal;
    const metaTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (metaTitle) metaTitle.setAttribute('content', brandVal);

    const activeInts = Number(Boolean(cfg.aiConnected));
    const opsIntCount = window.OPS_MODULE?.getConnectedApiCount?.() || 0;
    document.getElementById('nav-int-badge').textContent = `${activeInts + opsIntCount}/6`;
    const rc = document.getElementById('nav-count-rolls');
    if (rc) rc.textContent = (state.rolls || []).length;
  }

  function buildMasterWebUrl(masterName) {
    const u = new URL(window.location.href);
    u.searchParams.set('lang',L.lang);
    u.searchParams.set('cur',L.cur);
    u.searchParams.delete('track');
    u.searchParams.set('role', 'master');
    if (masterName) u.searchParams.set('master', masterName);
    else u.searchParams.delete('master');
    return u.toString();
  }

  function openMasterLinksModal() {
    const body = document.getElementById('master-links-body');
    if (!body) return;
    const generalUrl = buildMasterWebUrl('');
    const rowsHtml = MASTERS_LIST.map((m) => {
      const mUrl = buildMasterWebUrl(m);
      return L.ui`
        <div style="padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-2);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div>
            <div style="font-weight:700;font-size:13.5px;">${esc(L.staffName(m))}</div>
            <div class="page-sub" style="margin:2px 0 0;">Сразу открывается под него · чужие боксы, цены и телефоны заблокированы</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" data-copy-url="${esc(mUrl)}">Скопировать</button>
            <a class="btn btn-ghost btn-sm" href="${esc(mUrl)}" target="_blank" rel="noopener">Открыть ↗</a>
          </div>
        </div>
      `;
    }).join('');

    body.innerHTML = L.ui`
      <div class="drawer-head" style="margin-bottom:12px;">
        <div>
          <h2 class="page-title" style="font-size:18px;">Ссылки для мастеров</h2>
          <p class="page-sub">Персональный доступ с телефона для приёмки авто и списания расхода плёнки.</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-close-mlm">Закрыть</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <div style="padding:10px 12px;border:1px solid rgba(52,211,153,0.35);border-radius:10px;background:rgba(52,211,153,0.06);">
          <div style="font-weight:700;font-size:13.5px;margin-bottom:4px;">Общая ссылка для мастеров</div>
          <div class="mono" style="font-size:11.5px;color:var(--ink-2);word-break:break-all;margin-bottom:8px;">${esc(generalUrl)}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" data-copy-url="${esc(generalUrl)}">Скопировать ссылку</button>
            <a class="btn btn-ghost btn-sm" href="${esc(generalUrl)}" target="_blank" rel="noopener">Открыть ↗</a>
          </div>
        </div>
        <div style="font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.06em;margin-top:4px;">Персональные ссылки</div>
        ${rowsHtml}
      </div>
    `;
    body.querySelector('#btn-close-mlm').onclick = () => document.getElementById('master-links-modal').classList.remove('open');
    body.querySelectorAll('[data-copy-url]').forEach((btn) => {
      btn.onclick = async () => {
        await copyToClipboard(btn.dataset.copyUrl);
        toast(L.text('Ссылка скопирована'));
      };
    });
    document.getElementById('master-links-modal').classList.add('open');
  }

  function renderRoleUi() {
    const ownerMode = isOwnerMode();
    const managerMode = isManagerMode();
    const masterMode = isMasterMode();
    const locked = isRoleSwitchLocked();
    document.body.dataset.crmRole = managerMode ? "manager" : masterMode ? "master" : "owner";
    const roleSwitch = document.querySelector('.role-switch');
    if (roleSwitch) roleSwitch.classList.toggle('hidden-role', locked);
    document.getElementById('role-owner')?.classList.toggle('active', ownerMode);
    document.getElementById('role-manager')?.classList.toggle('active', managerMode);
    document.getElementById('role-master')?.classList.toggle('active', masterMode);

    const mgrPickWrap = document.getElementById('role-manager-pick');
    const mgrSel = document.getElementById('active-manager-select');
    if (mgrPickWrap) mgrPickWrap.classList.toggle('hidden-role', !managerMode || locked);
    if (mgrSel && [...mgrSel.options].some((opt) => opt.value === activeManagerId)) {
      mgrSel.value = activeManagerId;
    }

    const pickWrap = document.getElementById('role-master-pick');
    const masterSel = document.getElementById('active-master-select');
    if (pickWrap) pickWrap.classList.toggle('hidden-role', !masterMode || locked);
    if (masterSel) {
      if (![...masterSel.options].some((opt) => opt.value === activeMasterName)) {
        const opt = document.createElement('option');
        opt.value = activeMasterName;
        opt.textContent = L.text('Мастер: ') + L.staffName(activeMasterName);
        masterSel.appendChild(opt);
      }
      masterSel.value = activeMasterName;
      masterSel.disabled = masterNameLocked;
    }
    const newBtn = document.getElementById('btn-new-order');
    if (newBtn) newBtn.textContent = masterMode ? L.text('+ Принять авто') : L.text('+ Новый заказ');

    document.querySelectorAll('[data-owner-only]').forEach((el) => {
      el.classList.toggle('hidden-role', !ownerMode);
    });
    document.querySelectorAll('[data-hide-master]').forEach((el) => {
      el.classList.toggle('hidden-role', masterMode);
    });
    const csvBtn = document.getElementById('btn-export-csv');
    if (csvBtn) csvBtn.classList.toggle('hidden-role', !ownerMode);
    const mf = document.getElementById('master-filter');
    if (mf) mf.classList.toggle('hidden-role', masterMode);
    const tgTop = document.getElementById('btn-daily-tg-top');
    if (tgTop) tgTop.classList.toggle('hidden-role', !ownerMode);
    ['btn-sim-tg-lead', 'btn-sim-b24-lead'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('hidden-role', masterMode);
    });
    if(masterMode && boardMode==='all'){boardMode='home';mobileStageFilter='all'}
    if (masterMode && ['inbox', 'rolls', 'clients', 'analytics', 'security', 'integrations'].includes(activeView)) {
      switchView('pipeline');
    } else if (managerMode && activeView !== 'inbox') {
      switchView('inbox');
    }
    window.OPS_MODULE?.onRoleChanged?.(currentRole, activeManagerId);
  }

  function calcOrderProgress(o) {
    const list = ensureChecklist(o);
    const done = list.filter((x) => x.done).length;
    const total = Math.max(1, list.length);
    return { done, total, pct: Math.round((done / total) * 100) };
  }

  const BAY_COLORS = ['#14D896', '#E67E35', '#4DA8EE', '#9B87F5'];
  const MASTER_PASTELS = ['#B9F3D0', '#BDD7FF', '#FFE2B3', '#E3C9FF'];

  function getInitials2(name) {
    const parts = String(L.display(name) || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '??';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function applyFairleadTheme(accent, mode) {
    const validAccents = new Set(['wine', 'emerald', 'gold', 'sky', 'red']);
    const acc = validAccents.has(accent) ? accent : 'wine';
    const th = mode === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.accent = acc;
    document.documentElement.dataset.theme = th;
    document.querySelector('meta[name="theme-color"]').content = th === 'light' ? '#f5eee4' : '#171515';
    try {
      localStorage.setItem('lsk_crm_accent', acc);
      localStorage.setItem('lsk_crm_theme', th);
    } catch {}
    document.querySelectorAll('#fl-accent-dots [data-set-accent]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.setAccent === acc);
    });
  }

  function initFairleadChrome() {
    let savedAcc = 'wine';
    let savedTheme = 'light';
    try {
      savedAcc = localStorage.getItem('lsk_crm_accent') || 'wine';
      savedTheme = localStorage.getItem('lsk_crm_theme') || 'light';
    } catch {}
    const urlParams = new URLSearchParams(window.location.search);
    const urlAcc = (urlParams.get('accent') || '').trim().toLowerCase();
    const urlTheme = (urlParams.get('theme') || '').trim().toLowerCase();
    if (['wine', 'emerald', 'gold', 'sky', 'red'].includes(urlAcc)) savedAcc = urlAcc;
    if (urlTheme === 'light' || urlTheme === 'dark') savedTheme = urlTheme;
    applyFairleadTheme(savedAcc, savedTheme);

    document.querySelectorAll('#fl-accent-dots [data-set-accent]').forEach((btn) => {
      btn.onclick = () => {
        applyFairleadTheme(btn.dataset.setAccent, document.documentElement.dataset.theme || 'dark');
      };
    });
    const themeBtn = document.getElementById('btn-theme-mode');
    if (themeBtn) {
      themeBtn.onclick = () => {
        const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
        applyFairleadTheme(document.documentElement.dataset.accent || 'emerald', next);
      };
    }

    const topSearch = document.getElementById('top-quick-search');
    const kanbanSearch = document.getElementById('order-search');
    if (topSearch && kanbanSearch) {
      topSearch.oninput = () => {
        const query = topSearch.value;
        if (query.trim() && activeView !== 'orders') switchView('orders');
        kanbanSearch.value = topSearch.value = query;
        if (query.trim()) mobileStageFilter = 'all';
        renderKanban();
      };
      kanbanSearch.addEventListener('input', () => {
        if (topSearch.value !== kanbanSearch.value) topSearch.value = kanbanSearch.value;
      });
      document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          if (isManagerMode()) return;
          if (!topSearch.offsetWidth && activeView !== 'orders') switchView('orders');
          const input = topSearch.offsetWidth ? topSearch : kanbanSearch;
          input.focus();
          input.select();
        }
      });
    }
  }

  function occupancyKey() {
    const minute=Studio.nowMinutes();
    return [minute<540,minute>=1260,Math.ceil(minute/15),
      ...state.orders.filter(o=>Studio.active(o)).map(o=>o.id)].join('|');
  }
  function bookDeskBay(id) {
    const bay=StudioDesk.availability(state.orders,BAYS).rows.find(b=>b.id===Number(id));
    if (bay && !bay.order && bay.slot) openNewOrderModal(bay.id,bay.slot);
    else { renderKpis(); showSummary('bays'); }
  }
  let lastOccupancy = '';
  function renderBayStrip() {
    lastOccupancy = occupancyKey();
    const strip = document.getElementById('bay-strip');
    if (!strip) return;
    strip.innerHTML = '';
    const masterMode = isMasterMode();
    const {rows,tomorrow,beforeOpen}=StudioDesk.availability(state.orders,BAYS);
    const label=L.text(tomorrow?'Завтра в 09:00':beforeOpen?'Сегодня в 09:00':'Боксы студии');
    strip.previousElementSibling.textContent=label;
    strip.setAttribute('aria-label',label);
    rows.forEach((bay, idx) => {
      const order=bay.order;
      if (order && reservedOnly(order)) {
        const reserved = document.createElement('div');
        reserved.className = 'fl-side-bay is-busy';
        reserved.innerHTML = L.ui`<span class="fl-side-dot" style="background:${BAY_COLORS[idx % BAY_COLORS.length]};"></span><span class="fl-side-bay-copy"><strong>Время забронировано</strong><small>${esc(L.display(bay.name))} · ${esc(L.display(bay.spec))}</small></span>`;
        strip.appendChild(reserved);
        return;
      }
      const isForeign = Boolean(masterMode && order && order.masterName !== activeMasterName);
      const prog = order ? calcOrderProgress(order) : null;
      const dotColor = order ? BAY_COLORS[idx % BAY_COLORS.length] : 'rgba(255,255,255,0.22)';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fl-side-bay' + (order ? ' is-busy' : ' is-free');
      if (isForeign) btn.style.opacity = '0.58';
      btn.innerHTML = `
        <span class="fl-side-dot" style="background:${dotColor};"></span>
        <span class="fl-side-bay-copy">
          <strong>${order ? (isForeign ? L.ui`Бокс ${bay.id} (занят)` : esc(order.carModel)) : L.ui`${esc(L.display(bay.name))} · Свободен`}</strong>
          <small>${order ? `${esc(L.display(bay.name))} · ${isForeign ? L.text('Чужой') : prog.done + '/' + prog.total}` : esc(L.display(bay.spec))}</small>
        </span>
      `;
      btn.onclick = () => {
        if (order) {
          if (isForeign) {
            toast(L.ui`В ${L.display(bay.name)} машина другого мастера (${L.staffName(order.masterName)}): доступ ограничен`);
            return;
          }
          openOrderDrawer(order.id);
        } else {
          bookDeskBay(bay.id);
        }
      };
      strip.appendChild(btn);
    });
  }

  // All figures below are derived from CRM records. Unaccepted leads never count as work.
  function studioSnapshot() {
    const accepted = Studio.boardOrders(getVisibleOrders());
    const active = accepted.filter(o => !Studio.finished(o));
    const ready = accepted.filter(Studio.finished);
    const sum = fn => active.reduce((n, o) => n + fn(o), 0);
    const contacts = isOwnerMode() ? Studio.customers(state).filter(c => c.nextTouchDays != null && c.nextTouchDays <= 0) : [];
    return {
      active, ready, contacts,
      due: sum(Studio.due), revenue: sum(o => Number(o.price) || 0),
      margin: sum(o => calcOrderEcon(o).profit), pay: sum(o => calcOrderEcon(o).masterPay),
    };
  }

  const overviewIcons = {
    search:'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 16l6 6',
    clipboard:'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 14l3 3 5-6',
    next:'M9 6l6 6-6 6',
    phone:'M5 3h4l2 5-3 2c1 3 3 5 6 6l2-3 5 2v4a2 2 0 0 1-2 2C10 21 3 14 3 5a2 2 0 0 1 2-2Z',
    plus:'M12 4v16M4 12h16',
    calculator:'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM8 7h8M8 12h1m3 0h1m3 0h.1M8 17h1m3 0h1m3 0h.1',
    calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 3v4m10-4v4M3 10h18M7 14h2m4 0h2M7 17h2',
    wallet: 'M20 6H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h15V6ZM3 8V6a2 2 0 0 1 2-2l11-2v4m5 5h-5a2 2 0 0 0 0 4h5z',
    chart: 'M3 17l7-7 4 4 7-8m-7 0h7v7',
    bay: 'M3 20V8l9-5 9 5v12M7 20V10h10v10M7 14h10m-10 3h10',
    clients: 'M15 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m6-9a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm7-8a4 4 0 0 1 0 8m5 9v-2a4 4 0 0 0-3-4',
    arrow: 'M6 18 18 6M6 6h12v12',
    check: 'M4 13l5 5L20 6',
    bars: 'M5 20v-7m7 7V4m7 16V9',
    car: 'M3 16v-4l2-2 2-5h10l2 5 2 2v5H3zM5 10h14m-13 4h2m8 0h2M5 17v2m14-2v2',
  };
  function overviewIcon(name) {
    return `<svg class="ov-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${overviewIcons[name]}"/></svg>`;
  }

  function serviceGroup(order) {
    const services = order.services?.[0] || '';
    if (/ppf|оклейк|полиуретан|брон[ьяи]/i.test(services)) return L.text('Оклейка');
    if (/полиров/i.test(services)) return L.text('Полировка');
    if (/керамик/i.test(services)) return L.text('Керамика');
    if (/тониров/i.test(services)) return L.text('Тонировка');
    if (/шумоизол/i.test(services)) return L.text('Шумоизоляция');
    return L.text('Прочее');
  }

  function shortCarName(name) {
    return String(name || L.text('Авто')).replace(/\s+(Competition|Coupe|Max)$/i, '').replace(/^Mercedes-AMG /i, 'AMG ').replace(/^Porsche Cayenne$/i, 'Cayenne');
  }

  const stageNames = {new:L.text('Заявка'), inspect:L.text('Приёмка'), work:L.text('В работе'), qc:L.text('Контроль'), ready:L.text('К выдаче')};

  function jobRow(order, index) {
    const status = stageNames[order.stage];
    const bay = order.bayId && !Studio.finished(order) ? L.text('Бокс ') + order.bayId : '';
    const service = order.services?.[0] || L.text('Услуга не указана');
    const when = bay && order.slot ? (order.slot.day === Studio.day() ? '' : fmtShortRuDay(order.slot.day) + ' · ') + Studio.clock(order.slot.start) + '–' + Studio.clock(order.slot.end) : '';
    const due = order.dueDate && order.dueDate !== 'Уточнить' && !Studio.finished(order) ? order.dueDate : when;
    const caption = [bay, due || L.staffName(order.masterName)].filter(Boolean).join(' · ');
    const secondary = order.stage==='new' ? order.source : order.carPlate;
    const mark = secondary && secondary!==L.text('Новая заявка') && secondary!=='Новая заявка' ? L.display(secondary) : displayNumber(order);
    return `<button type="button" class="job-row" data-car="${esc(order.id)}">
      <img loading="${index < 4 ? 'eager' : 'lazy'}" alt="" src="${esc(resolveCarImage(order))}" />
      <span class="job-label"><strong>${esc(shortCarName(order.carModel))}</strong>
      <span>${esc(L.display(service))}</span><small>${esc(L.display(caption) || L.display(order.carPlate) || displayNumber(order))}</small></span>
      <span class="job-side"><span class="job-state" data-step="${esc(order.stage)}">${esc(L.display(status))}</span>
        <small>${esc(mark)}</small></span>
    </button>`;
  }

  function currentJobs(active) {
    const work = [...active].sort((a,b) => Number(/^сегодня/i.test(b.dueDate)) - Number(/^сегодня/i.test(a.dueDate)));
    return L.ui`<section class="current-jobs" aria-label="Активные заказы">
      <header><h2>В работе <span>${work.length}</span></h2>
      <button type="button" data-summary="board">Все заказы ${overviewIcon('arrow')}</button></header>
      <div class="job-list">${work.slice(0,4).map(jobRow).join('') || L.ui('<span class="jobs-empty">Сейчас нет машин в работе</span>')}</div>
    </section>`;
  }

  let chartGroup = 'cars';
  function paymentChart(active, master) {
    const grouped = !master && chartGroup === 'services';
    // Keep a single scale for both bar series and preserve every order in a scrollable plot.
    const groups = grouped
      ? Object.entries(active.reduce((byService, order) => {
          (byService[serviceGroup(order)] ??= []).push(order);
          return byService;
        }, {}))
      : active.map(o => [o.carModel, [o]]);
    const bars = groups.map(([name, orders]) => {
      const first = orders[0];
      const { total, done } = master ? calcOrderProgress(first) : {
        total: orders.reduce((s,o) => s + (Number(o.price) || 0), 0),
        done: orders.reduce((s,o) => s + (Number(o.prepayment) || 0), 0)
      };
      return {name, total, done, id: first.id};
    });
    const peak = bars.reduce((max, b) => Math.max(max, b.total, b.done), 1);
    const format = master ? String : rub;
    const series = master ? [L.text('Всего'), L.text('Готово')] : [L.text('Стоимость'), L.text('Оплачено')];
    const columns = bars.map(({name, id, total, done}) => {
      const shortName = grouped ? name : shortCarName(name);
      const text = `${name} · ${series[0]} ${format(total)} · ${series[1]} ${format(done)}`;
      return `<button type="button" class="ov-column" ${grouped ? 'data-group="'+esc(L.display(name))+'"' : 'data-car="'+esc(id)+'"'}
        title="${esc(L.display(text))}" aria-label="${esc(L.display(text))}">
        <span class="ov-pair" data-caption="${esc(format(total))}&#10;${esc(format(done))}"><i style="--height:${total/peak*100}%"></i><i style="--height:${done/peak*100}%"></i></span>
        <span class="ov-model">${esc(shortName)}</span>
      </button>`;
    }).join('');
    return `<section class="ov-plot">
      <div class="ov-plot-head"><h2>${overviewIcon('bars')}${master ? L.text('Чек-листы') : L.text('Оплата заказов')}</h2>
      ${master ? '' : L.ui`<div class="ov-group" role="group" aria-label="Группировка графика">
        <button type="button" data-chart="cars" aria-pressed="${!grouped}">Авто</button>
        <button type="button" data-chart="services" aria-pressed="${grouped}">Услуги</button>
      </div>`}</div>
      <div class="ov-key"><span>${series[0]}</span><span>${series[1]}</span></div>
      ${columns ? `<div class="ov-graph">${columns}</div>` : L.ui('<div class="ov-empty">Нет активных заказов</div>')}
    </section>`;
  }

  function deskMetric(action, icon, title, number, note, key, money=false) {
    const value = typeof number==='number'
      ? StudioMotion.figure(number,money?'money':'count','desk-'+key) : esc(number);
    const long=money && rub(number).length>10;
    return `<button type="button" class="desk-kpi" data-summary="${action}" data-stat="${key}">
      <span><i>${overviewIcon(icon)}</i>${L.text(title)}${overviewIcon('arrow')}</span>
      <strong class="${long?'desk-small':''}">${value}</strong><small>${esc(note)}</small></button>`;
  }

  function deskTasks(master,contacts) {
    const tasks=StudioDesk.tasks(getVisibleOrders(),contacts,master);
    const count=tasks.reduce((n,item)=>n+item.count,0);
    const rows=tasks.map(({type,icon,title,first,count,action,section})=>{
      const contact=type==='contacts';
      const target=count>1 ? `data-summary="${type}"` : contact
        ? `data-contact="${esc(first.id)}"` : `data-car="${esc(first.id)}" data-open-tab="${section}"`;
      const name=contact ? first.car || first.name : first.carModel || displayNumber(first);
      const note=section==='payment' ? rub(Studio.due(first))
        : type==='new' ? L.display(first.source) : '';
      return `<button type="button" class="desk-task" data-task="${type}" ${target}>
        <i>${overviewIcon(icon)}</i><span><b>${L.text(title)}${count>1?` · ${count}`:''}</b>
        <small>${esc(L.display(name))}${note?' · '+esc(note):''}</small></span>
        <em>${L.text(action)}${overviewIcon('next')}</em></button>`;
    }).join('');
    return `<section class="desk-panel desk-tasks"><header><h2>${L.text('Требует внимания')}</h2>
      ${count?`<span class="desk-count">${count}</span>`:''}</header>
      ${rows || `<div class="desk-clear">${overviewIcon('check')}${L.text('Срочных дел нет')}</div>`}</section>`;
  }

  function deskBays(availability,master) {
    const {rows,tomorrow,beforeOpen}=availability;
    const title=tomorrow ? 'Завтра в 09:00' : beforeOpen ? 'Боксы в 09:00' : 'Боксы сейчас';
    const cells=[...rows].sort((a,b)=>Number(!!a.order)-Number(!!b.order)).map(({id,name,order,slot})=>{
      const visible=order && Studio.accepted(order) && (!master || order.masterName===activeMasterName);
      const book=!order && slot;
      const target=visible ? `data-car="${esc(order.id)}"` : book ? `data-book="${id}"` : 'data-summary="schedule"';
      const caption=visible ? shortCarName(order.carModel) : order ? L.text('Занят') : book
        ? L.text('Свободен')+' · '+Studio.clock(slot.start) : L.text('Нет свободных окон');
      const detail=visible ? stageNames[order.stage] : book ? L.text('+ Записать') : L.text('Расписание');
      return `<button type="button" class="desk-bay${book?' desk-open':''}" ${target}>
        ${visible?`<img src="${esc(resolveCarImage(order))}" alt="">`:`<i>${overviewIcon(book?'plus':'bay')}</i>`}
        <span><b>${L.text(name)}</b><small>${esc(caption)}</small></span>
        <em>${detail}${overviewIcon('next')}</em></button>`;
    }).join('');
    return `<section class="desk-panel desk-bays"><header><h2>${L.text(title)}</h2>
      <button type="button" data-summary="schedule">${L.text('Расписание')}${overviewIcon('arrow')}</button>
      </header>${cells}</section>`;
  }

  function renderKpis() {
    if (isManagerMode()) {
      document.getElementById('summary-dialog').close();
      document.getElementById('kpi-grid').replaceChildren();
      document.getElementById('fl-hero-header').replaceChildren();
      return;
    }
    const {active, contacts, due, revenue, margin, pay} = studioSnapshot();
    const master = isMasterMode();
    const today = Studio.day();

    document.getElementById('nav-count-orders').textContent = active.length;
    document.getElementById('nav-count-vip').textContent = contacts.length;
    document.getElementById('mob-count-orders').textContent = active.length;
    const date = new Date(today).toLocaleDateString(L.locale, {
      weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC'
    });
    document.getElementById('home-actions').innerHTML = L.ui`
      <button type="button" data-home="create">${overviewIcon('plus')}<span>${master ? L.text('Принять авто') : L.text('Новый заказ')}</span></button>
      <button type="button" data-home="schedule">${overviewIcon('calendar')}<span>Записать клиента</span></button>
      <button type="button" data-home="calc">${overviewIcon('calculator')}<span>Рассчитать стоимость</span></button>`;
    document.getElementById('fl-hero-header').innerHTML = L.ui`
      <div class="ov-title"><h1 class="page-title">${master ? L.text('Мои заказы') : L.text('Сегодня в студии')}</h1>
        <time datetime="${today}">${esc(date)}${master && roleLocked ? ' · '+L.text('Личная ссылка') : ''}</time></div>
      <div class="ov-actions">
        <button type="button" data-find-order aria-label="Поиск заказов">${overviewIcon('search')}Поиск</button>
      </div>`;
    const availability=StudioDesk.availability(state.orders,BAYS);
    const {free,rows,tomorrow,beforeOpen}=availability;
    const opening=tomorrow ? 'Завтра в 09:00' : beforeOpen ? 'Сегодня в 09:00' : 'Свободно сейчас';
    const bayNote=free.length===1 ? [L.text(free[0].name),
      free[0].slot && Studio.clock(free[0].slot.start)].filter(Boolean).join(' · ') : L.text(opening);
    document.getElementById('schedule-bays').textContent=L.text(tomorrow || beforeOpen ? 'Боксы' : 'Боксы сейчас');
    const bayTitle=tomorrow ? 'Свободно завтра' : beforeOpen ? 'Свободно в 09:00' : 'Свободные боксы';
    const grid = document.getElementById('kpi-grid');
    grid.innerHTML = `<div class="desk-metrics">
      ${deskMetric(master?'pay':'orders','car','В работе',active.length,
        master?L.staffName(activeMasterName):rub(revenue),'cars')}
      ${deskMetric('bays','bay',bayTitle,free.length+L.text(' из ')+rows.length,bayNote,'bays')}
      ${master
        ? deskMetric('schedule','calendar','Мои записи',active.filter(o=>Studio.occupied(o,today)).length,L.text('На сегодня'),'visits')
        : deskMetric('due','wallet','Осталось получить',due,L.text('По активным заказам'),'due',true)}
      ${master
        ? deskMetric('pay','wallet','Мои начисления',pay,L.text('По заказам'),'pay',true)
        : deskMetric('margin','chart','Плановая маржа',margin,revenue ? Math.round(margin/revenue*100)+L.text('% по авто в работе') : L.text('Нет активных заказов'),'margin',true)}
      </div>
      <div class="desk-pair">${deskTasks(master,contacts)}${deskBays(availability,master)}</div>
      <div class="desk-pair desk-bottom">${currentJobs(active)}
        <div class="desk-report">
          ${master?'':`<button type="button" data-summary="today">${overviewIcon('wallet')}${L.text('Поступило сегодня')}
          <b>${StudioMotion.figure(cashFor(today,today),'money','desk-today')}</b>${overviewIcon('arrow')}</button>`}
          ${paymentChart(active, master)}
        </div>
      </div>`;
    StudioMotion.play(grid);
    const dialog = document.getElementById('summary-dialog');
    if (dialog.open) {
      if (dialog.dataset.role !== currentRole) dialog.close();
      else showSummary(dialog.dataset.summaryType, dialog.dataset.group);
    }
  }

  function showSummary(type, group='') {
    const dialog = document.getElementById('summary-dialog');
    const master = isMasterMode();
    if (isManagerMode() || (master && !['pay','ready','bays','schedule','board','qc'].includes(type))) return;
    if (type === 'board' || type === 'new' || type === 'qc') {
      dialog.close();
      switchView('orders');
      if (type !== 'board') { mobileStageFilter = type; renderKanban(); }
      return;
    }
    if (type === 'schedule') {
      dialog.close();
      switchView('schedule');
      return;
    }
    if (type === 'today') {
      finReportPeriod = 'day';
      selectReport('finance');
      switchView('analytics');
      return;
    }
    const {active, ready, contacts} = studioSnapshot();
    const titles = {'all-due':L.text('Остаток к оплате'),orders:L.text('Активные заказы'), pay:L.text('Мои заказы'), ready:L.text('К выдаче'), due:L.text('Остаток к оплате'), margin:L.text('Плановая маржа'),
      bays:L.text('Боксы сейчас'), contacts:L.text('Пора связаться'), services:group};
    const row = (attr, title, subtitle, value) => `<button type="button" class="ov-item" ${attr}>
      <span><b>${esc(L.display(title))}</b><small>${esc(L.display(subtitle))}</small></span><strong>${esc(value)}</strong>${overviewIcon('arrow')}</button>`;
    let rows;
    if (type === 'contacts') {
      rows = contacts.map(c => row(`data-contact="${esc(c.id)}"`, c.name, c.car, L.text('Клиент')));
    } else if (type === 'bays') {
      const {tomorrow,beforeOpen,rows:bayList}=StudioDesk.availability(state.orders,BAYS);
      if (tomorrow || beforeOpen) titles.bays=L.text(tomorrow?'Завтра в 09:00':'Сегодня в 09:00');
      rows = bayList.map(({id, name, spec, order,slot}) => {
        if (!order && !slot) return row('data-summary="schedule"', name, spec, L.text('Расписание'));
        if (!order) return row(`data-book="${id}"`, name, spec, L.text('+ Записать'));
        if (reservedOnly(order) || (master && order.masterName !== activeMasterName)) {
          return row('data-summary="schedule"', name, spec, L.text('Занят'));
        }
        return row(`data-car="${esc(order.id)}"`, name, order.carModel, L.text('Заказ'));
      });
    } else {
      const orders = type === 'ready' ? ready : type==='all-due' ? getVisibleOrders() : active;
      rows = orders.filter(o => type !== 'services' || serviceGroup(o) === group)
        .filter(o => !['due','all-due'].includes(type) || Studio.due(o) > 0)
        .map(o => {
          const value = type === 'pay' ? calcOrderEcon(o).masterPay : type === 'margin' ? calcOrderEcon(o).profit :
            ['services','orders'].includes(type) ? o.price : Studio.due(o);
          return row(`data-car="${esc(o.id)}"`, o.carModel, o.carPlate || displayNumber(o),
            type === 'ready' ? L.text('Открыть') : rub(value));
        });
    }
    if (type === 'bays') {
      rows.push(row('data-summary="schedule"', L.text('Расписание боксов'), L.text('Выбрать другой день'), L.text('Открыть')));
    }
    dialog.dataset.summaryType = type;
    dialog.dataset.role = currentRole;
    dialog.dataset.group = group;
    dialog.querySelector('h2').textContent = titles[type];
    const empty = type === 'due' ? L.text('По активным заказам нет задолженности') : L.text('Список пока пуст');
    dialog.querySelector('.ov-list').innerHTML = rows.join('') || `<p>${empty}</p>`;
    if (!dialog.open) dialog.showModal();
  }

  function initOverview() {
    const dialog = document.getElementById('summary-dialog');
    function act(event) {
      const button = event.target.closest('button');
      if (!button) return;
      const d = button.dataset;
      if (button.hasAttribute('data-find-order')) {
        switchView('orders');
        document.getElementById('order-search').focus();
      } else if (d.chart) {
        chartGroup = d.chart;
        const plot = document.querySelector('#kpi-grid .ov-plot');
        plot.outerHTML = paymentChart(studioSnapshot().active, isMasterMode());
        document.querySelector('#kpi-grid [data-chart="'+chartGroup+'"]')?.focus({preventScroll:true});
      } else if (d.summary) {
        if (d.summary==='schedule') {
          scheduleMode=button.dataset.stat==='visits' ? '0' : StudioDesk.dayMode();
        }
        showSummary(d.summary);
      } else if (d.group) showSummary('services', d.group);
      else if (d.car || d.book || d.contact) {
        dialog.close();
        if (d.car && getVisibleOrders().some(o => o.id === d.car)) {
          const source=button.closest('dialog') && dialog.dataset.summaryType;
          const tab=source==='margin' ? 'econ' : ['due','all-due'].includes(source) ? 'payment' : 'summary';
          openOrderDrawer(d.car, d.openTab || tab);
        }
        if (d.book) bookDeskBay(d.book);
        if (d.contact && isOwnerMode()) {
          switchView('clients');
          WorkUI.reset('people');
          const card = [...document.querySelectorAll('#vip-grid .client-card')].find(el => el.dataset.contactId === d.contact);
          card?.scrollIntoView({block:'center'});
          card?.querySelector('[data-gen]')?.focus({preventScroll:true});
        }
      }
    }
    for (const id of ['fl-hero-header','kpi-grid','summary-dialog','order-list']) document.getElementById(id).addEventListener('click', act);
    dialog.querySelector('.ov-close').onclick = () => dialog.close();
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  }

  function renderMasterFilter() {
    const sel = document.getElementById('master-filter');
    const cur = sel.value || 'all';
    const masters = [...new Set(Studio.boardOrders(getVisibleOrders(),boardMode).map(o=>o.masterName).filter(Boolean))];
    sel.innerHTML = L.ui('<option value="all">Все мастера</option>') + masters.map((m) => `<option value="${esc(m)}">${esc(L.staffName(m))}</option>`).join('');
    if (masters.includes(cur)) sel.value = cur;
  }

  let mobileStageFilter = 'all';
  function selectBoard(scope='all'){
    boardMode=scope==='all'&&!isMasterMode()?'all':'home';
    mobileStageFilter='all';
    document.getElementById('order-search').value='';
    document.getElementById('top-quick-search').value='';
    document.getElementById('master-filter').value='all';
    renderMasterFilter();
    renderBayStrip();
    renderKanban();
    document.getElementById('kanban-board').scrollLeft=0;
    document.getElementById('stage-pills').scrollLeft=0;
  }
  function reservedOnly(o){return boardMode==='home' && !Studio.accepted(o)}


  // Progressive clockwise status pie SVG icon (0% -> 25% -> 50% -> 75% -> checkmark, @tranmautritam craft)
  const STAGE_PIE_PCT = { new: 0, inspect: 25, work: 50, qc: 75, ready: 100 };
  const STAGE_TONE = {
    new: 'st-tone-muted',
    inspect: 'st-tone-amber',
    work: 'st-tone-blue',
    qc: 'st-tone-orange',
    ready: 'st-tone-green'
  };

  function statusPieSvg(pct, isDone = false, size = 14) {
    if (isDone || pct >= 100) {
      return `<svg class="st-pie-ic" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.25" stroke="currentColor" stroke-width="1.5"/><path d="M5.1 8.2 7.1 10.1 11 6" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    const p = Math.max(0, Math.min(99, Number(pct) || 0));
    if (p <= 0) {
      return `<svg class="st-pie-ic" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.25" stroke="currentColor" stroke-width="1.5"/></svg>`;
    }
    const r = 4.35;
    const rad = ((p / 100) * 360 - 90) * (Math.PI / 180);
    const x = (8 + r * Math.cos(rad)).toFixed(2);
    const y = (8 + r * Math.sin(rad)).toFixed(2);
    const large = p > 50 ? 1 : 0;
    return `<svg class="st-pie-ic" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.25" stroke="currentColor" stroke-width="1.5"/><path d="M 8 8 L 8 ${(8 - r).toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x} ${y} Z" fill="currentColor"/></svg>`;
  }

  function stagePieIcon(stageId, size = 14) {
    const pct = STAGE_PIE_PCT[stageId] ?? 50;
    return statusPieSvg(pct, stageId === 'ready', size);
  }

  function renderKanban() {
    const q = (document.getElementById('order-search').value || '').trim().toLowerCase();
    const master = isMasterMode() ? activeMasterName : (document.getElementById('master-filter').value || 'all');
    const board = document.getElementById('kanban-board');
    const pillsWrap = document.getElementById('stage-pills');
    board.innerHTML = '';

    board.dataset.boardMode=boardMode;
    document.querySelectorAll('[data-board]').forEach(btn=>{
      const selected=btn.dataset.board===boardMode;
      btn.classList.toggle('is-active',selected);
      btn.setAttribute('aria-pressed',String(selected));
    });
    const orders=Studio.boardOrders(getVisibleOrders(),boardMode);
    const stageCounts = [];
    const listed = [];
    let totalShown = 0;

    STAGES.forEach((st) => {
      if(boardMode==='home' && st.id==='new')return;
      const colOrders = orders.filter((o) => {
        if (o.stage !== st.id) return false;
        if (master !== 'all' && o.masterName !== master) return false;
        if (q) {
          const hay = [o.id,displayNumber(o),o.carModel, o.carPlate, L.display(o.carPlate), o.clientName, L.display(o.clientName), isMasterMode() ? '' : o.clientPhone, o.masterName, o.source, ...(o.services || []), ...(o.services || []).map(L.display), L.staffName(o.masterName)].join(' ').toLowerCase();
          if (!hay.includes(q) && !hay.replace(/[\s()+-]/g,'').includes(q.replace(/[\s()+-]/g,''))) return false;
        }
        return true;
      });
      if (mobileStageFilter === 'all' || mobileStageFilter === st.id) listed.push(...colOrders);
      totalShown += colOrders.length;
      stageCounts.push({ id: st.id, label: st.label, color: st.color, count: colOrders.length });
      const colSum = colOrders.reduce((s, o) => s + (isMasterMode() ? calcOrderEcon(o).masterPay : (Number(o.price) || 0)), 0);

      const col = document.createElement('div');
      col.className = 'col' + (mobileStageFilter !== 'all' && mobileStageFilter !== st.id ? ' mob-col-hidden' : '');
      col.dataset.stage = st.id;
      col.innerHTML = L.ui`
        <div class="col-head">
          <div class="col-title">
            <span class="st-badge ${STAGE_TONE[st.id] || 'st-tone-muted'}">${stagePieIcon(st.id, 13)}<span>${esc(L.display(st.label))}</span></span>
          </div>
          <div class="col-meta">${colOrders.length} · ${rub(colSum)}</div>
        </div>
      `;

      col.ondragover = (e) => { e.preventDefault(); col.classList.add('drag-over'); };
      col.ondragleave = () => col.classList.remove('drag-over');
      col.ondrop = (e) => {
        e.preventDefault();
        col.classList.remove('drag-over');
        const id = e.dataTransfer.getData('text/plain') || draggedOrderId;
        const target = state.orders.find((x) => x.id === id);
        if (!target || target.stage === st.id) return;
        const before = board.querySelector('.dragging')?.getBoundingClientRect();
        const prevStage = target.stage;
        target.stage = st.id;
        if(!requireValid(target)){target.stage=prevStage;return}
        saveState().then(ok=>{if(ok)syncStageToBitrix(target,st.label)});
        renderAll();
        StudioMotion.moveCard([...board.querySelectorAll('.order-card')].find(card=>card.dataset.job===id),before);
        toast(`${target.carModel} → ${st.label}`, () => {
          target.stage = prevStage;
          saveState();

          renderAll();
          toast(L.ui`Возвращено: ${target.carModel}`);
        });
      };

      colOrders.forEach((o) => {
        const econ = calcOrderEcon(o);
        const prog = calcOrderProgress(o);
        const prepay = Number(o.prepayment) || 0;
        const bayObj = BAYS.find((b) => b.id === Number(o.bayId));
        const srcLow = String(o.source || '').toLowerCase();
        const srcClass = srcLow.includes('вконтакте')?'src-vk':srcLow.includes('авито') || srcLow.includes('avito')
          ? 'src-avito'
          : srcLow === 'max'
            ? 'src-max'
            : srcLow.includes('whatsapp')
              ? 'src-wa'
              : srcLow.includes('звонок') || srcLow.includes('мегафон')
                ? 'src-call'
                : srcLow.includes('telegram') || srcLow.includes('bitrix')
                  ? 'tg'
                  : '';
        const card = document.createElement('article');
        card.className = 'order-card';
        card.dataset.job = o.id;
        card.draggable = true;
        card.tabIndex = 0;
        card.setAttribute('role','button');
        card.onkeydown = event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openOrderDrawer(o.id);
          }
        };
        card.ondragstart = (e) => {
          draggedOrderId = o.id;
          card.classList.add('dragging');
          e.dataTransfer.setData('text/plain', o.id);
        };
        card.ondragend = () => { draggedOrderId = null; card.classList.remove('dragging'); };
        card.innerHTML = L.ui`
          <div class="order-thumb">
            <img src="${esc(resolveCarImage(o))}" alt="${esc(o.carModel)}" loading="lazy" />
            <div class="order-thumb-grad"></div>
            <span class="order-plate">${esc(L.display(o.carPlate) || displayNumber(o))}</span>
            ${o.bitrixId || (o.source && o.source !== 'CRM') ? `<span class="order-source ${srcClass}">${esc(L.display(o.bitrixId ? 'Bitrix24 #' + o.bitrixId : o.source))}</span>` : ''}
          </div>
          <div class="order-body">
            <div class="order-car">${esc(o.carModel)}</div>
            <div class="order-service">${esc(L.display(o.services?.[0] || L.text('Услуги не указаны')))}</div>
            <div class="order-client order-client-fl">
              <span class="fl-mini-av" style="background:${MASTER_PASTELS[Math.max(0, MASTERS_LIST.indexOf(o.masterName)) % MASTER_PASTELS.length]};">${esc(getInitials2(L.staffName(o.masterName || L.text('Н'))))}</span>
              <span>${esc(L.display(isMasterMode() ? o.clientName.split(' ')[0] : o.clientName))} · ${esc(L.staffName(o.masterName || L.text('Без мастера')))}</span>
            </div>
            <div class="tag-row">
              ${o.slot && o.bayId && !Studio.finished(o)?'<span class="tag">'+esc(o.slot.day.slice(5).split('-').reverse().join('.'))+' · '+Studio.clock(o.slot.start)+'</span>':''}
              ${bayObj ? `<span class="tag bay">${esc(L.display(bayObj.name))}</span>` : ''}
              <span class="tag" title="Прогресс чек-листа">✓ ${prog.done}/${prog.total}</span>
              ${econ.totalMeters > 0 ? L.ui`<span class="tag">${econ.totalMeters} м</span>` : ''}
              ${!isMasterMode() && prepay > 0 ? L.ui`<span class="tag">Оплачено ${rub(prepay)}</span>` : ''}
            </div>
            <div class="bar-track" style="height:4px;margin:2px 0 0;"><div class="bar-fill" style="width:${prog.pct}%;background:var(--live);"></div></div>
            <div class="order-foot">
              ${isMasterMode()
                ? (Number(o.price) > 0
                    ? L.ui`<span class="order-price" style="font-size:12px;color:var(--muted);">Выплата</span><span class="order-margin">+${rub(econ.masterPay)}</span>`
                    : L.ui`<span class="order-price" style="font-size:12px;color:var(--muted);">Принято мастером</span><span class="order-margin" style="color:var(--accent);">Цена у владельца</span>`)
                : isManagerMode()
                  ? (Number(o.price) > 0
                      ? `<span class="order-price">${rub(o.price)}</span><span class="order-margin" style="color:var(--muted);">${Number(o.bonusRedeemed) > 0 ? L.text('Бонусы −') + rub(o.bonusRedeemed) : (prepay > 0 ? L.text('Аванс ') + rub(prepay) : esc(L.display(o.dueDate || L.text('В работе'))))}</span>`
                      : L.ui`<span class="order-price" style="color:var(--accent);">Указать цену</span><span class="order-margin" style="color:var(--muted);">${esc(L.display(o.source || L.text('Новая заявка')))}</span>`)
                  : (Number(o.price) > 0
                      ? `<span class="order-price">${rub(o.price)}</span><span class="order-margin">${econ.profit>0?'+':''}${rub(econ.profit)} (${econ.marginPct}%)</span>`
                      : L.ui`<span class="order-price" style="color:var(--accent);">Указать цену</span><span class="order-margin" style="color:var(--muted);">${esc(L.display(o.source || L.text('Новая заявка')))}</span>`)}
            </div>
          </div>
        `;
        card.onclick = () => openOrderDrawer(o.id);
        col.appendChild(card);
      });

      board.appendChild(col);
    });

    const list = document.getElementById('order-list');
    list.innerHTML = listed.map((order,index)=>{
      const job=jobRow(order,index);
      if (!isOwnerMode()) return job;
      const due=Studio.due(order);
      const primary=order.stage==='new' ? 'booking' : order.stage==='qc' ? 'work' : due ? 'payment' : 'summary';
      const action={booking:'Запись',work:'Чек-лист',payment:'Оплата',summary:'Заказ'}[primary];
      const cost=primary==='payment' ? L.text('К оплате')+' '+rub(due) : rub(order.price||0);
      return `<article class="order-tile">${job}<div>
        <button data-car="${esc(order.id)}" data-open-tab="${order.stage==='new'?'summary':'payment'}">${cost}</button>
        <button data-car="${esc(order.id)}" data-open-tab="${primary}">${L.text(action)}${overviewIcon('next')}</button>
      </div></article>`;
    }).join('') || L.ui('<div class="jobs-empty">Нет подходящих заказов. <button type="button" id="clear-orders">Сбросить фильтры</button></div>');
    const clear = list.querySelector('#clear-orders');
    if (clear) clear.onclick = () => selectBoard();
    board.dataset.mobileStage = mobileStageFilter;
    if (pillsWrap) {
      const shortLabels = {
        new: L.text('Новые'),
        inspect: L.text('Приёмка'),
        work: L.text('В боксе'),
        qc: L.text('Контроль'),
        ready: L.text('Готово')
      };
      pillsWrap.innerHTML = [
        L.ui`<button type="button" class="stage-pill tactile-chip ${mobileStageFilter === 'all' ? 'active' : ''}" data-stage-pick="all">Все <span class="sp-cnt">${totalShown}</span></button>`,
        ...stageCounts.map((s) => `<button type="button" class="stage-pill tactile-chip ${mobileStageFilter === s.id ? 'active' : ''}" data-stage-pick="${esc(s.id)}"><span class="sp-pie-wrap ${STAGE_TONE[s.id] || ''}">${stagePieIcon(s.id, 14)}</span>${esc(shortLabels[s.id] || s.label)} <span class="sp-cnt">${s.count}</span></button>`)
      ].join('');
      pillsWrap.querySelectorAll('[data-stage-pick]').forEach((btn) => {
        btn.setAttribute('aria-pressed',String(btn.dataset.stagePick===mobileStageFilter));
        btn.onclick = () => {
          mobileStageFilter = btn.dataset.stagePick || 'all';
          renderKanban();
          const selected = pillsWrap.querySelector('.active');
          selected?.focus({preventScroll:true});
          selected?.scrollIntoView({block:'nearest',inline:'nearest'});
        };
      });
    }

    renderBaySchedule();
  }

  let plannerHorizon = 14; // 14 (2 недели) | 28 (4 недели)
  let plannerSpecFilter = 'all'; // 'all' | 'ppf' | 'polish' | 'noise'
  let plannerMasterFilter = 'all';
  let plannerScrubOffset = 0; // offset in days from today (0 = Сегодня)
  let plannerPlayTimer = null;

  function stopPlannerPlayback() {
    if (plannerPlayTimer) {
      clearInterval(plannerPlayTimer);
      plannerPlayTimer = null;
    }
  }

  function dayDiff(fromDay, toDay) {
    return Math.round((Date.parse(toDay + 'T00:00:00Z') - Date.parse(fromDay + 'T00:00:00Z')) / 86400000);
  }
  function addDaysStr(dayStr, delta) {
    return new Date(Date.parse(dayStr + 'T00:00:00Z') + delta * 86400000).toISOString().slice(0, 10);
  }
  function fmtShortRuDay(dayStr) {
    return new Date(dayStr + 'T00:00:00Z')
      .toLocaleDateString(L.locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })
      .replace(/\.$/, '');
  }
  function dayWord(n) {
    if (L.english) return n===1?'day':'days';
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return L.text('день');
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return L.text('дня');
    return L.text('дней');
  }

  function slotFields(s){
    return L.ui`<div class="slot-fields">
      <label class="field">День записи<input class="input" type="date" name="slotDay" value="${esc(s.day)}"></label>
      <label class="field">Начало<input class="input" type="time" min="09:00" max="20:59" name="slotStart" value="${Studio.clock(s.start)}"></label>
      <label class="field">Окончание<input class="input" type="time" min="09:01" max="21:00" name="slotEnd" value="${Studio.clock(s.end)}"></label>
    </div>`;
  }
  function readSlot(root){
    const val=name=>root.querySelector('[name="'+name+'"]').value;
    return {day:val('slotDay'),start:Studio.minutes(val('slotStart')),end:Studio.minutes(val('slotEnd'))};
  }
  let scheduleMode = '0';
  function renderDailySlots() {
    const pane = document.getElementById('daily-slots');
    document.querySelectorAll('#day-toggle [data-day]').forEach(button=>{
      const selected = scheduleMode === button.dataset.day;
      button.classList.toggle('is-active',selected);
      button.setAttribute('aria-pressed',String(selected));
    });
    pane.hidden = scheduleMode === 'plan';
    if (pane.hidden) return;
    const date = Studio.day(new Date(),Number(scheduleMode));
    const start = scheduleMode === '0' ? Math.ceil(Studio.nowMinutes()/15)*15 : 540;
    const display = new Date(date).toLocaleDateString(L.locale,{weekday:'long',month:'long',day:'numeric',timeZone:'UTC'});
    const bays = BAYS.map(bay=> {
      const slots = Studio.freeSlots(state.orders,bay.id,date,start);
      const picks = [];
      for (const range of slots) {
        for (let at=range.start;at<range.end;at=(Math.floor(at/60)+1)*60) {
          picks.push(`<button type="button" class="slot-pick" data-at="${at}" data-end="${Math.min(at+120,range.end)}" data-bay="${bay.id}"
            aria-label="${esc(L.display(bay.name))} · ${Studio.clock(at)}">${Studio.clock(at)}</button>`);
        }
      }
      const periods = slots.map(s=>Studio.clock(s.start)+'–'+Studio.clock(s.end)).join(' · ');
      const visits=state.orders.filter(o=>Number(o.bayId)===bay.id && Studio.occupied(o,date))
        .map(o=>({o,interval:Studio.slotOn(o,date)})).sort((a,b)=>a.interval.start-b.interval.start);
      const agenda=visits.map(({o,interval})=>{
        const canOpen=(!isMasterMode() || o.masterName===activeMasterName) && !reservedOnly(o);
        const car=canOpen ? shortCarName(o.carModel) : L.text('Занят');
        const time=Studio.clock(interval.start)+'–'+Studio.clock(interval.end);
        return `<button type="button" class="day-visit" ${canOpen?`data-visit="${esc(o.id)}"`:'disabled'}>
          <span>${time}</span><b>${esc(car)}</b>${canOpen?overviewIcon('next'):''}</button>`;
      }).join('');
      return {open:slots.length,next:slots[0]?.start??Infinity,html:`<section class="panel bay-day" data-free="${!!slots.length}">
        <header>${overviewIcon('bay')}<strong>${esc(L.display(bay.name))}</strong><span>${esc(L.display(bay.spec))}</span></header>
        ${agenda}
        ${slots.length?`<p>${L.text('Свободно')} · ${periods}</p><div class="daily-hours">${picks.join('')}</div>`
          : !agenda || visits.at(-1).interval.end<1260 ? `<p>${L.text('Нет свободных окон')}</p>` : ''}
      </section>`};
    });
    const first=bays.filter(b=>b.open).sort((a,b)=>a.next-b.next)[0];
    const alternate=scheduleMode==='0' ? '1':'0';
    pane.innerHTML = `<div class="slot-date"><strong>${esc(display)}</strong>
      <span>${first ? L.text('Ближайшее время')+' · '+Studio.clock(first.next) : L.text('Нет свободных окон')}</span></div>
      ${!first ? `<button type="button" class="btn btn-primary day-alternate" data-alternate="${alternate}">${L.text(alternate==='1'?'Показать завтра':'Показать сегодня')}</button>` : ''}
      <div class="day-bays">${bays.sort((a,b)=>a.next-b.next).map(b=>b.html).join('')}</div>`;
    pane.onclick = event=>{
      const target=event.target.closest('button');
      if (target?.dataset.visit) {
        if (getVisibleOrders().some(o=>o.id===target.dataset.visit)) openOrderDrawer(target.dataset.visit);
        return;
      }
      if (target?.dataset.alternate) {scheduleMode=target.dataset.alternate;renderDailySlots();return;}
      const pick=event.target.closest('.slot-pick');
      if(!pick)return;
      openNewOrderModal(Number(pick.dataset.bay),{day:date,start:Number(pick.dataset.at),end:Number(pick.dataset.end)});
    };
  }

  function renderBaySchedule() {
    const view = document.getElementById('view-schedule');
    if (!view) return;
    renderDailySlots();
    let wrap = document.getElementById('bay-schedule-panel');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'bay-schedule-panel';
      wrap.className = 'panel fl-timeline-panel';
      view.appendChild(wrap);
    }

    wrap.hidden = scheduleMode !== 'plan';
    if (wrap.hidden) return;
    const filterMap = [
      { id: 'all', label: L.text('Все боксы') },
      { id: 'ppf', label: 'PPF' },
      { id: 'polish', label: L.text('Полировка') },
      { id: 'noise', label: L.text('Шумка') }
    ];
    const matchSpec = (bay) => {
      if (plannerSpecFilter === 'all') return true;
      const s = (bay.spec || '').toLowerCase();
      if (plannerSpecFilter === 'ppf') return s.includes('ppf') || s.includes('полиуретан');
      if (plannerSpecFilter === 'polish') return s.includes('полиров') || s.includes('керамик');
      if (plannerSpecFilter === 'noise') return s.includes('шумоиз') || s.includes('тониров') || s.includes('контроль');
      return true;
    };

    const filteredBays = BAYS.filter(matchSpec);
    const todayStr = Studio.day();
    const totalDays = plannerHorizon; // 14 or 28
    const leadDays = totalDays === 14 ? 2 : 3;
    const winStartStr = addDaysStr(todayStr, -leadDays);
    const axisDays = Array.from({ length: totalDays }, (_, idx) => {
      const dStr = addDaysStr(winStartStr, idx);
      const dt = new Date(dStr + 'T00:00:00Z');
      const dow = dt.getUTCDay();
      return {
        idx,
        dStr,
        num: dt.getUTCDate(),
        isWeekend: dow === 0 || dow === 6,
        isToday: dStr === todayStr,
        showWeekLbl: dow === 1 || (idx === 0 && dow >= 2 && dow <= 4),
        weekLbl: fmtShortRuDay(dStr),
      };
    });

    const scrubDayOffset = Math.max(-leadDays, Math.min(totalDays - leadDays - 1, plannerScrubOffset));
    const scrubColIdx = leadDays + scrubDayOffset;
    const scrubDateStr = addDaysStr(todayStr, scrubDayOffset);
    const scrubPct = ((scrubColIdx + 0.5) / totalDays) * 100;
    const isScrubbed = scrubDayOffset !== 0;

    const mastersList = MASTERS_LIST.length ? MASTERS_LIST : ['Артём Громов', 'Денис Кравцов', 'Максим Лебедев'];
    const masterPillsHtml = mastersList.map((m, idx) => {
      const act = plannerMasterFilter === m;
      return L.ui`<button type="button" class="fl-tl-av${act ? ' is-active' : ''}" data-pl-master="${esc(m)}" style="background:${MASTER_PASTELS[idx % MASTER_PASTELS.length]};" title="Фильтр: ${esc(L.staffName(m))}">${esc(getInitials2(L.staffName(m)))}</button>`;
    }).join('');

    const rowsHtml = filteredBays.map((bay) => {
      const bayIdx = BAYS.findIndex((b) => b.id === bay.id);
      const bayColor = BAY_COLORS[Math.max(0, bayIdx) % BAY_COLORS.length];
      const bookings = state.orders
        .filter((o) => Number(o.bayId) === bay.id && !Studio.finished(o))
        .filter((o) => plannerMasterFilter === 'all' || o.masterName === plannerMasterFilter)
        .map((o) => {
          const startDay = o.slot?.day || todayStr;
          const span = Studio.spanDays(o);
          const startCol = dayDiff(winStartStr, startDay);
          const endCol = startCol + span;
          return { order: o, startDay, span, startCol, endCol };
        })
        .filter((b) => b.endCol > 0 && b.startCol < totalDays)
        .sort((a, b) => a.startCol - b.startCol || (a.order.slot?.start || 0) - (b.order.slot?.start || 0));

      // Keep several visits on the same day independently selectable in the day grid.
      const trackEnds = [];
      for (const visit of bookings) {
        const freeTrack = trackEnds.findIndex(end=>end<=visit.startCol);
        visit.track = freeTrack<0 ? trackEnds.length : freeTrack;
        trackEnds[visit.track] = visit.endCol;
      }

      const isFree = bookings.length === 0;
      const itemsHtml = bookings.map((blk, bIdx) => {
        const visStart = Math.max(0, blk.startCol);
        const visEnd = Math.min(totalDays, blk.endCol);
        const leftPct = (visStart / totalDays) * 100;
        const widthPct = Math.max((1 / totalDays) * 100, ((visEnd - visStart) / totalDays) * 100);
        const isForeign = isMasterMode() && blk.order.masterName !== activeMasterName;
        const prog = calcOrderProgress(blk.order);
        const mIdx = Math.max(0, mastersList.indexOf(blk.order.masterName));
        const avBg = MASTER_PASTELS[mIdx % MASTER_PASTELS.length];
        const endDateStr = addDaysStr(blk.startDay, blk.span - 1);
        const isFuture = blk.startCol > scrubColIdx;
        const isDone = blk.endCol <= scrubColIdx;
        const appointment = blk.order.slot;
        const rangeLbl = blk.span===1 && appointment
          ? `${fmtShortRuDay(blk.startDay)} · ${Studio.clock(appointment.start)}–${Studio.clock(appointment.end)}`
          : `${fmtShortRuDay(blk.startDay)} - ${fmtShortRuDay(endDateStr)} · ${blk.span} ${dayWord(blk.span)}`;
        const title = isForeign ? L.ui`Занят (${L.staffName(blk.order.masterName || '').split(' ')[0]})` : blk.order.carModel;

        // Dependency connector line to next booking in same bay
        const nextBlk = bookings[bIdx + 1];
        let connHtml = '';
        if (trackEnds.length===1 && nextBlk && nextBlk.startCol >= visEnd) {
          const cLeft = (visEnd / totalDays) * 100;
          const cWidth = Math.max(0.6, ((Math.min(totalDays, nextBlk.startCol) - visEnd) / totalDays) * 100);
          connHtml = `<span class="fl-gantt-conn" style="left:${cLeft.toFixed(2)}%;width:${cWidth.toFixed(2)}%;--bar-c:${bayColor};" aria-hidden="true"></span>`;
        }
        const diamondLeft = Math.min(99.2, ((visEnd / totalDays) * 100));
        const showDiamond = trackEnds.length===1 && bIdx === bookings.length - 1;

        return `
          ${connHtml}
          <div class="fl-gantt-pill ${isFuture ? 'is-outlined' : 'is-solid'}${isDone ? ' is-done' : ''}${isForeign ? ' is-locked' : ''}"
               data-tl-order="${esc(blk.order.id)}"
               data-bay-id="${bay.id}"
               data-start-day="${esc(blk.startDay)}"
               data-span="${blk.span}" data-track="${blk.track}"
               data-start-col="${blk.startCol}"
               style="top:${32+44*blk.track}px;left:${leftPct.toFixed(2)}%;width:${widthPct.toFixed(2)}%;--bar-c:${bayColor};"
               title="${esc(L.display(title))} · ${rangeLbl}">
            ${!isForeign ? '<span class="fl-gantt-handle is-left" data-drag-mode="resize-l" aria-hidden="true"></span>' : ''}
            <span class="fl-gantt-av" style="background:${avBg};">${esc(getInitials2(L.staffName(blk.order.masterName || L.text('М'))))}</span>
            <span class="fl-gantt-title">${esc(L.display(title))}</span>
            <span class="fl-gantt-end">${isDone ? '✓' : (isFuture ? '◔' : `${prog.done}/${prog.total}`)}</span>
            ${!isForeign ? '<span class="fl-gantt-handle is-right" data-drag-mode="resize-r" aria-hidden="true"></span>' : ''}
            <span class="fl-gantt-tip mono">${esc(rangeLbl)}</span>
          </div>
          ${showDiamond ? `<span class="fl-gantt-diamond" style="left:${diamondLeft.toFixed(2)}%;background:${bayColor};" aria-hidden="true"></span>` : ''}
        `;
      }).join('');

      const freeSlotBtn = isFree
        ? L.ui`<button type="button" class="fl-gantt-empty" data-tl-book-bay="${bay.id}" data-day="${esc(scrubDateStr)}" style="--bar-c:${bayColor};">+ Записать в ${esc(L.display(bay.name))}</button>`
        : '';

      const dayColsBg = axisDays.map((d) => `<span class="${d.isWeekend ? 'is-wknd' : ''}${d.isToday ? ' is-today-col' : ''}" data-click-bay="${bay.id}" data-click-day="${esc(d.dStr)}"></span>`).join('');

      return `
        <div class="fl-tl-row">
          <div class="fl-tl-bay">
            <div class="fl-tl-bay-top">
              <span class="fl-tl-dot" style="background:${isFree ? 'rgba(255,255,255,0.22)' : bayColor};"></span>
              <strong>${esc(L.display(bay.name))}</strong>
            </div>
            <span class="fl-tl-spec">${esc(L.display(bay.spec))}</span>
            <span class="fl-tl-meta">${isFree ? L.text('Свободен') : L.ui`${bookings.length} в плане · до ${fmtShortRuDay(addDaysStr(winStartStr, Math.max(...trackEnds)-1))}`}</span>
          </div>
          <div class="fl-tl-lane" data-lane-bay="${bay.id}" style="height:${64+44*Math.max(0,trackEnds.length-1)}px">
            <div class="fl-tl-gridlines" style="--cols:${totalDays};">${dayColsBg}</div>
            ${itemsHtml}
            ${freeSlotBtn}
          </div>
        </div>
      `;
    }).join('');

    const weekHeadersHtml = axisDays.map((d) => (
      `<div class="fl-tl-day-col${d.isWeekend ? ' is-wknd' : ''}${d.isToday ? ' is-today' : ''}">
        <span class="fl-tl-wk">${d.showWeekLbl ? esc(d.weekLbl) : ''}</span>
        <span class="fl-tl-dn">${d.num}</span>
      </div>`
    )).join('');

    const previousScroll = wrap.querySelector('.fl-tl-scroll')?.scrollLeft || 0;
    const previousDay = wrap.querySelector('.fl-tl-board')?.dataset.index;
    wrap.innerHTML = L.ui`
      <div class="fl-tl-head">
        <div class="fl-tl-head-left">
          <div class="section-title" style="margin:0;">Расписание боксов</div>
          <span class="fl-tl-hint">Перетащите запись или её край, чтобы изменить сроки</span>
        </div>
        <div class="fl-tl-toolbar">
          <div class="fl-tl-avatars" role="group" aria-label="Фильтр по мастеру">
            ${masterPillsHtml}
          </div>
          ${isScrubbed ? L.ui('<button type="button" class="fl-tl-action-btn" id="btn-pl-reset-now">↺ К сегодня</button>') : ''}
          <button type="button" class="fl-tl-action-btn${plannerPlayTimer ? ' is-playing' : ''}" id="btn-pl-play">${plannerPlayTimer ? L.text('❚❚ Пауза') : L.text('▷ Проиграть план')}</button>
          <div class="seg-pills">
            <button type="button" class="seg-btn ${plannerHorizon === 14 ? 'is-active' : ''}" data-pl-horizon="14">2 недели</button>
            <button type="button" class="seg-btn ${plannerHorizon === 28 ? 'is-active' : ''}" data-pl-horizon="28">4 недели</button>
          </div>
        </div>
      </div>

      <div class="planner-filters" style="margin-bottom:10px;">
        ${filterMap.map((f) => `<button type="button" class="pf-chip ${plannerSpecFilter === f.id ? 'is-active' : ''}" data-pl-spec="${f.id}">${f.label}</button>`).join('')}
        ${plannerMasterFilter !== 'all' ? L.ui`<button type="button" class="pf-chip is-active" id="btn-pl-clear-master">Мастер: ${esc(L.staffName(plannerMasterFilter))} ×</button>` : ''}
      </div>

      <div class="fl-tl-scroll">
        <div data-index="${scrubColIdx}" class="fl-tl-board${totalDays === 28 ? ' is-wide' : ''}">
          <div class="fl-tl-axis">
            <div class="fl-tl-axis-lbl">Бокс / зона</div>
            <div class="fl-tl-days" id="fl-tl-axis-track" style="--cols:${totalDays};">
              ${weekHeadersHtml}
              <button type="button" class="fl-tl-scrubber mono" id="fl-tl-scrubber" style="left:${scrubPct.toFixed(2)}%;" title="Потяните дату по графику">
                ${isScrubbed ? esc(fmtShortRuDay(scrubDateStr)) : L.text('Сегодня')}
              </button>
            </div>
          </div>
          <div class="fl-tl-rows" id="fl-tl-rows">
            <div class="fl-tl-marker-line" id="fl-tl-marker-line" style="left:calc(var(--lane-label,180px) + (100% - var(--lane-label,180px)) * ${(scrubPct / 100).toFixed(4)});" aria-hidden="true"></div>
            ${rowsHtml}
          </div>
        </div>
      </div>
    `;

    // Toolbar handlers
    wrap.querySelectorAll('[data-pl-horizon]').forEach((b) => {
      b.onclick = () => {
        stopPlannerPlayback();
        plannerHorizon = Number(b.dataset.plHorizon) || 14;
        renderBaySchedule();
      };
    });
    wrap.querySelectorAll('[data-pl-spec]').forEach((b) => {
      b.onclick = () => { plannerSpecFilter = b.dataset.plSpec; renderBaySchedule(); };
    });
    wrap.querySelectorAll('[data-pl-master]').forEach((b) => {
      b.onclick = () => {
        const m = b.dataset.plMaster;
        plannerMasterFilter = plannerMasterFilter === m ? 'all' : m;
        renderBaySchedule();
      };
    });
    const clearM = wrap.querySelector('#btn-pl-clear-master');
    if (clearM) clearM.onclick = () => { plannerMasterFilter = 'all'; renderBaySchedule(); };

    const resetBtn = wrap.querySelector('#btn-pl-reset-now');
    if (resetBtn) resetBtn.onclick = () => { stopPlannerPlayback(); plannerScrubOffset = 0; renderBaySchedule(); };

    const playBtn = wrap.querySelector('#btn-pl-play');
    if (playBtn) {
      playBtn.onclick = () => {
        if (plannerPlayTimer) {
          stopPlannerPlayback();
          renderBaySchedule();
          return;
        }
        const maxOff = totalDays - leadDays - 1;
        if (plannerScrubOffset >= maxOff) plannerScrubOffset = 0;
        plannerPlayTimer = setInterval(() => {
          plannerScrubOffset += 1;
          if (plannerScrubOffset >= maxOff) {
            plannerScrubOffset = maxOff;
            stopPlannerPlayback();
          }
          renderBaySchedule();
        }, 520);
        renderBaySchedule();
      };
    }

    // Draggable White Date Scrubber ("Drag the date. See any day of the plan")
    const scrubber = wrap.querySelector('#fl-tl-scrubber');
    const axisTrack = wrap.querySelector('#fl-tl-axis-track');
    const scroller = wrap.querySelector('.fl-tl-scroll');
    scroller.scrollLeft = previousScroll;
    if (previousDay !== String(scrubColIdx)) {
      const room = scroller.clientWidth - wrap.querySelector('.fl-tl-axis-lbl').offsetWidth;
      const dayX = axisTrack.clientWidth * scrubPct / 100;
      if (dayX - 36 < scroller.scrollLeft || dayX + 36 > scroller.scrollLeft + room) {
        scroller.scrollLeft = Math.max(0, dayX - room / 2);
      }
    }
    if (scrubber && axisTrack) {
      scrubber.onpointerdown = (ev) => {
        ev.preventDefault();
        stopPlannerPlayback();
        scrubber.setPointerCapture?.(ev.pointerId);
        const onMove = (e) => {
          const rect = axisTrack.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / Math.max(1, rect.width)));
          const colIdx = Math.floor(ratio * totalDays);
          const nextOff = colIdx - leadDays;
          if (nextOff !== plannerScrubOffset) {
            plannerScrubOffset = nextOff;
            const pct = ((colIdx + 0.5) / totalDays) * 100;
            const dStr = addDaysStr(todayStr, nextOff);
            scrubber.style.left = pct.toFixed(2) + '%';
            scrubber.textContent = nextOff === 0 ? L.text('Сегодня') : fmtShortRuDay(dStr);
            const line = wrap.querySelector('#fl-tl-marker-line');
            if (line) line.style.left = `calc(var(--lane-label,180px) + (100% - var(--lane-label,180px)) * ${(pct / 100).toFixed(4)})`;
          }
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          renderBaySchedule();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      };
    }

    // Multi-Day Drag-to-Move & Resize + Fairlead Auto-Cascade Push!
    wrap.querySelectorAll('.fl-gantt-pill').forEach((pill) => {
      const oid = pill.dataset.tlOrder;
      const locked = pill.classList.contains('is-locked');
      pill.onpointerdown = (ev) => {
        if (locked) {
          openOrderDrawer(oid);
          return;
        }
        const lane = pill.closest('.fl-tl-lane');
        if (!lane) return;
        const bayId = Number(pill.dataset.bayId);
        const dragMode = ev.target.closest('[data-drag-mode]')?.dataset.dragMode || 'move';
        const origStartCol = Number(pill.dataset.startCol);
        const origSpan = Number(pill.dataset.span) || 2;
        const startX = ev.clientX;
        const laneRect = lane.getBoundingClientRect();
        const colW = Math.max(16, laneRect.width / totalDays);
        let curStartCol = origStartCol;
        let curSpan = origSpan;
        let moved = false;

        // Collect sibling pills in the same bay that follow this order for live cascade preview
        const followingPills = [...lane.querySelectorAll('.fl-gantt-pill')]
          .filter((el) => el !== pill && el.dataset.track === pill.dataset.track && Number(el.dataset.startCol) >= origStartCol)
          .sort((a, b) => Number(a.dataset.startCol) - Number(b.dataset.startCol))
          .map((el) => ({
            el,
            id: el.dataset.tlOrder,
            origStart: Number(el.dataset.startCol),
            span: Number(el.dataset.span) || 2,
            curStart: Number(el.dataset.startCol),
          }));

        const onMove = (e) => {
          const dx = e.clientX - startX;
          if (!moved && Math.abs(dx) < 5) return;
          moved = true;
          pill.classList.add('is-dragging');
          const dCols = Math.round(dx / colW);
          if (dragMode === 'resize-r') {
            curSpan = Math.max(1, Math.min(totalDays - origStartCol, origSpan + dCols));
            curStartCol = origStartCol;
          } else if (dragMode === 'resize-l') {
            const maxShift = origSpan - 1;
            const shift = Math.max(-origStartCol, Math.min(maxShift, dCols));
            curStartCol = origStartCol + shift;
            curSpan = origSpan - shift;
          } else {
            curStartCol = Math.max(0, Math.min(totalDays - origSpan, origStartCol + dCols));
            curSpan = origSpan;
          }

          const lPct = (Math.max(0, curStartCol) / totalDays) * 100;
          const wPct = (curSpan / totalDays) * 100;
          pill.style.left = lPct.toFixed(2) + '%';
          pill.style.width = wPct.toFixed(2) + '%';
          const newStartDay = addDaysStr(winStartStr, curStartCol);
          const newEndDay = addDaysStr(newStartDay, curSpan - 1);
          const tip = pill.querySelector('.fl-gantt-tip');
          if (tip) tip.textContent = `${fmtShortRuDay(newStartDay)} - ${fmtShortRuDay(newEndDay)} · ${curSpan} ${dayWord(curSpan)}`;

          // Fairlead signature: push downstream cars forward live when extended!
          let cursorEnd = curStartCol + curSpan;
          followingPills.forEach((sib) => {
            sib.curStart = Math.max(sib.origStart, cursorEnd);
            cursorEnd = sib.curStart + sib.span;
            sib.el.style.left = ((Math.min(totalDays - 1, sib.curStart) / totalDays) * 100).toFixed(2) + '%';
            sib.el.classList.toggle('is-pushed', sib.curStart !== sib.origStart);
          });
        };

        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          pill.classList.remove('is-dragging');
          followingPills.forEach((sib) => sib.el.classList.remove('is-pushed'));
          if (!moved) {
            if (oid) openOrderDrawer(oid);
            return;
          }
          const ord = state.orders.find((x) => x.id === oid);
          if (!ord) return;
          const newStartDay = addDaysStr(winStartStr, curStartCol);
          const prevSnap = new Map();
          const saveBackup = (o) => prevSnap.set(o.id, { slot: o.slot ? { ...o.slot } : null, spanDays: o.spanDays, stage: o.stage });
          saveBackup(ord);
          ord.slot = { day: newStartDay, start: ord.slot?.start ?? 540, end: ord.slot?.end ?? 1260 };
          ord.spanDays = curSpan;
          if (newStartDay > todayStr && (ord.stage === 'work' || ord.stage === 'qc')) {
            ord.stage = 'inspect';
          }

          let pushedCount = 0;
          followingPills.forEach((sib) => {
            if (sib.curStart !== sib.origStart) {
              const sOrd = state.orders.find((x) => x.id === sib.id);
              if (sOrd) {
                saveBackup(sOrd);
                const sDay = addDaysStr(winStartStr, sib.curStart);
                sOrd.slot = { day: sDay, start: sOrd.slot?.start ?? 540, end: sOrd.slot?.end ?? 1260 };
                if (sDay > todayStr && (sOrd.stage === 'work' || sOrd.stage === 'qc')) sOrd.stage = 'inspect';
                pushedCount++;
              }
            }
          });

          // Validate all touched orders cleanly
          let err = '';
          for (const id of prevSnap.keys()) {
            const checkOrd = state.orders.find((x) => x.id === id);
            const e = Studio.bookingError(checkOrd, state.orders);
            if (e) { err = e; break; }
          }
          if (err) {
            prevSnap.forEach((bak, id) => {
              const o = state.orders.find((x) => x.id === id);
              if (o) { o.slot = bak.slot; o.spanDays = bak.spanDays; o.stage = bak.stage; }
            });
            toast(err);
            renderBaySchedule();
            return;
          }
          saveState();
          renderAll();
          const newEndDay = addDaysStr(newStartDay, curSpan - 1);
          const pushNote = pushedCount > 0 ? L.ui` (сдвинуто далее: ${pushedCount})` : '';
          toast(`${ord.carModel}: ${fmtShortRuDay(newStartDay)} - ${fmtShortRuDay(newEndDay)} (${curSpan} ${dayWord(curSpan)})${pushNote}`);
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      };
    });

    function bookOnDay(bayId, day) {
      const [opening] = Studio.freeSlots(state.orders,bayId,day);
      if (!opening) return toast(L.text('Нет свободных окон'));
      openNewOrderModal(bayId,opening);
    }
    // Click empty day cell or "+ Записать" button to book on that exact date!
    wrap.querySelectorAll('[data-click-day]').forEach((cell) => {
      cell.onclick = () => {
        const bayId = Number(cell.dataset.clickBay);
        const day = cell.dataset.clickDay || todayStr;
        bookOnDay(bayId,day);
      };
    });
    wrap.querySelectorAll('[data-tl-book-bay]').forEach((el) => {
      el.onclick = () => {
        const bayId = Number(el.dataset.tlBookBay);
        const day = el.dataset.day || todayStr;
        bookOnDay(bayId,day);
      };
    });
  }

  // ── Film Rolls Warehouse View (Склад плёнки) ─────────────────────────────
  function renderRolls() {
    const kpi = document.getElementById('rolls-kpi-grid');
    const grid = document.getElementById('rolls-grid');
    if (!kpi || !grid) return;

    const editing=new Set([...grid.querySelectorAll('details[open]')].map(d=>d.closest('[data-roll-id]').dataset.rollId));
    const rolls = filmStock();
    const available = rolls.reduce((sum, r) => sum + r.left, 0);
    const reserved = rolls.reduce((sum, r) => sum + r.reserved, 0);
    const totalLeftRub = rolls.reduce((sum, r) => sum + r.left * r.costPerM, 0);
    const used = rolls.reduce((sum, r) => sum + r.used, 0);
    const totalAll = Math.max(1, available + reserved + used);
    const availPct = Math.round((available / totalAll) * 100);
    const resPct = Math.round((reserved / totalAll) * 100);
    const lowCount = rolls.filter(r => r.left <= 6).length;

    kpi.className='stock-summary';
    const stats=[
      ['Доступно',lengthText(available),'film'],['В резерве',lengthText(reserved),'time'],
      ['Списано',lengthText(used),'clipboard'],['Стоимость остатка',rub(totalLeftRub),'wallet']
    ];
    kpi.innerHTML=`<div class="stock-stats">${stats.map(([label,value,icon])=>`<div><span>${ReportUI.icon(icon)}${L.text(label)}</span><strong>${value}</strong></div>`).join('')}</div>
      <div class="stock-track"><i style="width:${availPct}%"></i><i style="width:${resPct}%"></i></div>
      <div class="stock-caption">${L.text('Доступно')} ${availPct}% · ${L.text('Резерв')} ${resPct}% · ${L.text('Списано')} ${Math.max(0,100-availPct-resPct)}%</div>`;
    document.getElementById('nav-count-rolls').textContent=rolls.length;
    const scope=document.getElementById('stock-scope');
    scope.querySelector('[data-stock=all] b').textContent=rolls.length;
    scope.querySelector('[data-stock=low] b').textContent=lowCount;
    grid.innerHTML = '';
    (state.rolls || []).forEach((r, i) => {
      const u = rolls[i];
      const card = document.createElement('article');
      card.className = 'panel client-card roll-card';
      card.dataset.rollId = r.id;
      card.dataset.match=String(u.left<=6);
      card.dataset.query=WorkUI.key([u.name,L.display(u.name)]);
      card.tabIndex = -1;
      card.setAttribute('aria-label', r.name);
      card.innerHTML = L.ui`
        <div class="roll-card-head">${rollLabel(u)}</div>
        <details class="stock-edit" ${editing.has(r.id)?'open':''}><summary>${L.text('Цена и длина')}<b>${rub(r.costPerM)}${L.text('/м')}</b></summary>
        <div class="field-row" style="margin-top:4px;">
          <div class="field" style="margin:0;">
            <label>Закупка за 1 пог. м (₽)</label>
            <input type="number" class="input mono" data-roll-cost="${esc(r.id)}" step="0.01" value="${L.input(r.costPerM)}" />
          </div>
          <div class="field" style="margin:0;">
            <label>Длина рулона (м)</label>
            <input type="number" step="0.5" class="input mono" data-roll-total="${esc(r.id)}" value="${r.totalM}" />
          </div>
        </div>
        <div style="font-size:12px;color:var(--muted);">Доступный остаток на сумму <strong class="mono" style="color:var(--ink);">${rub(u.left * (Number(r.costPerM) || 0))}</strong></div>
        </details>
      `;
      card.querySelector('[data-roll-cost]').onchange = (e) => {
        r.costPerM = L.base(e.target.value,r.costPerM);
        saveState();
        renderAll();
        toast(L.ui`Закупочная цена «${r.brand}» обновлена: ${rub(r.costPerM)}/м`);
      };
      card.querySelector('[data-roll-total]').onchange = (e) => {
        r.totalM = Number(e.target.value) || 15;
        saveState();
        renderAll();
      };
      grid.appendChild(card);
    });
    WorkUI.filter('stock',grid);
  }

  // ── Vehicle Order Drawer ─────────────────────────────────────────────────
  function showOrderSection(drawer, key, reset = true) {
    const tabs = drawer.querySelectorAll('.dj-pill');
    if (![...tabs].some(tab => tab.dataset.dj === key)) key = 'summary';
    drawer.dataset.section = key;
    for (const tab of tabs) {
      tab.classList.toggle('active', tab.dataset.dj === key);
      tab.setAttribute('aria-pressed',String(tab.dataset.dj === key));
    }
    for (const section of drawer.querySelectorAll(':scope > [data-panel]')) {
      section.hidden = section.dataset.panel !== key;
    }
    if (reset) {
      drawer.scrollTop = 0;
      StudioMotion.enter(drawer,':scope > [data-panel]:not([hidden])');
    }
  }

  function orderOverview(o, econ, owner, master) {
    const slot = o.bayId ? Studio.slot(o) : null;
    const when = !slot ? '' : Studio.spanDays(o)>1
      ? fmtShortRuDay(slot.day)+' '+Studio.clock(slot.start)+' – '+fmtShortRuDay(Studio.lastDay(o))+' '+Studio.clock(slot.end)
      : new Date(slot.day).toLocaleDateString(L.locale,{day:'numeric',month:'short',timeZone:'UTC'})
        + ' · ' + Studio.clock(slot.start) + '–' + Studio.clock(slot.end);
    const canBook = !Studio.finished(o);
    const progress = calcOrderProgress(o);
    return L.ui`<section class="drawer-section order-brief" data-panel="summary">
      <div class="order-services">${esc(L.display((o.services || []).join(' · ') || L.text('Услуга не указана')))}</div>
      <div class="brief-line"><span>Клиент</span><strong>${esc(L.display(master ? o.clientName.split(' ')[0] : o.clientName))}</strong></div>
      <div class="brief-line"><span>Мастер</span><strong>${esc(L.staffName(o.masterName || 'Не назначен'))}</strong></div>
      <div class="brief-line"><span>Выдача</span><strong>${esc(L.display(o.dueDate || 'Уточнить'))}</strong></div>
      ${canBook ? `<button type="button" class="book-link btn ${slot ? 'btn-ghost' : 'btn-primary'}" data-section-link="booking">
        ${overviewIcon('calendar')} ${slot ? L.ui`<span>Бокс ${o.bayId}<small>${esc(when)}</small></span>Изменить` : L.text('Записать в бокс')}
      </button>` : ''}
      <button type="button" class="work-progress" data-section-link="work">
        ${L.text('Чек-лист')} <span aria-hidden="true"><i style="width:${progress.pct}%"></i></span>
        ${progress.done} / ${progress.total} ${overviewIcon('arrow')}
      </button>
      ${master ? '' : L.ui`<div class="brief-money">
        <button type="button" data-section-link="payment"><span>К оплате ${overviewIcon('arrow')}</span><strong>${rub(Studio.due(o))}</strong></button>
        ${owner ? L.ui`<button type="button" data-section-link="econ"><span>Маржа ${overviewIcon('arrow')}</span><strong>${econ.price ? rub(econ.profit) : L.text('Нет цены')}</strong></button>` : ''}
      </div>`}
    </section>`;
  }

  function marginBreakdown(o, econ) {
    const costs = [
      [L.text('Стоимость заказа'),econ.price],[L.text('Работа мастера (') + o.masterPct + '%)',econ.masterPay],
      [L.text('Плёнка'),econ.filmCost],[L.text('Расходники'),econ.cons],
      [L.text('Налог (') + econ.taxPct + '%)',econ.taxAmount],[L.text('Бонусы'),Number(o.bonusRedeemed)||0]
    ];
    return L.ui`<section class="drawer-section margin-view" data-panel="econ">
      <span>Маржа заказа</span>
      <h3 data-cost="margin">${econ.price ? StudioMotion.figure(econ.profit,'money') + ' · ' + econ.marginPct + '%' : L.text('Стоимость не указана')}</h3>
      ${ReportUI.costBar(econ,Number(o.bonusRedeemed)||0)}
      ${costs.map(([label,v],i) => i>=4 && !v ? '' :
        `<div class="brief-line"><span data-cost="${['','pay','film','supplies','tax','bonus'][i]}">${esc(L.display(label))}</span><strong>${i && v ? '−' : ''}${rub(v)}</strong></div>`).join('')}
    </section>`;
  }

  function openOrderDrawer(orderId, section='summary') {
    const o = state.orders.find((x) => x.id === orderId);
    if (!o) return;
    if (isMasterMode() && o.masterName !== activeMasterName) {
      toast(L.ui`Доступ ограничен: наряд закреплён за мастером ${L.staffName(o.masterName) || L.text('не назначен')}`);
      return;
    }
    activeOrderId = orderId;
    delete document.getElementById('order-drawer').dataset.order;
    renderOrderDrawer(o);
    showOrderSection(document.getElementById('order-drawer'), section);
    document.getElementById('order-drawer-backdrop').classList.add('open');
    document.getElementById('order-drawer').scrollTop = 0;
  }

  function closeOrderDrawer() {
    activeOrderId = null;
    document.getElementById('order-drawer-backdrop').classList.remove('open');
    CrmSync.pull();
  }

  function renderOrderDrawer(o) {
    const econ = calcOrderEcon(o);
    const drawer = document.getElementById('order-drawer');
    const defects = o.defects || {};
    const markedZones = BODY_ZONES.filter((z) => defects[z.id]);
    const checklist = ensureChecklist(o);
    const photos = Array.isArray(o.photos) ? o.photos : [];
    const ownerMode = isOwnerMode();
    const managerMode = isManagerMode();
    const masterMode = isMasterMode();

    const svcJoined = (o.services || []).join(' ').toLowerCase();
    const upsells = UPSELL_CATALOG.filter((u) => !svcJoined.includes(u.key)).slice(0, 2);

    const rollOptions = L.ui('<option value="">Без плёнки (полировка / шумка)</option>') +
      (state.rolls || []).map((r) => {
        const u = getRollUsage(r.id);
        const label = !ownerMode
          ? L.ui`${L.display(r.name)} (остаток ${u.left} м)`
          : L.ui`${L.display(r.name)}: ${rub(r.costPerM)}/м (ост. ${u.left} м)`;
        return `<option value="${esc(r.id)}" ${o.rollId === r.id ? 'selected' : ''}>${esc(L.display(label))}</option>`;
      }).join('');

    const imageSrc = resolveCarImage(o);
    drawer.classList.toggle('no-photo', imageSrc.endsWith('-preview.svg'));
    const sameOrder = drawer.dataset.order === o.id;
    const previousSection = sameOrder && drawer.dataset.section;
    const expanded = sameOrder ? [...drawer.querySelectorAll('details[open][data-fold]')].map(el=>el.dataset.fold) : [];
    drawer.dataset.order = o.id;
    drawer.innerHTML = L.ui`
      <div class="drawer-head">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="mono" style="color:var(--accent);font-weight:700;">#${esc(displayNumber(o))}</span>
            <span class="pill pill-ok">${esc(stageNames[o.stage])}</span>
            ${o.bitrixId ? `<span class="pill pill-vip">Bitrix24 #${esc(o.bitrixId)}</span>` : ''}
            ${masterMode ? L.ui('<span class="pill pill-vip">Режим мастера</span>') : ''}
            ${managerMode ? L.ui('<span class="pill pill-vip">Режим менеджера</span>') : ''}
          </div>
          <h2 class="page-title" style="font-size:20px;margin-top:4px;">${esc(o.carModel)}</h2>
          <p class="page-sub">${o.carColor && o.carColor !== 'Уточнить при приёмке' ? esc(L.display(o.carColor)) + ' · ' : ''}<span class="mono">${esc(L.display(o.carPlate || ''))}</span>${o.carVin ? ` · VIN <span class="mono">${esc(o.carVin)}</span>` : ''}</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-close-drawer">Закрыть</button>
      </div>

      <div class="drawer-hero">
        <div class="sheet-grab" aria-hidden="true"></div>
        <img src="${esc(imageSrc)}" alt="${esc(o.carModel)}" />
      </div>

      <div class="drawer-jumps" aria-label="Разделы карточки">
        <button type="button" class="dj-pill" data-dj="summary">Заказ</button>
        ${Studio.finished(o) ? '' : L.ui('<button type="button" class="dj-pill" data-dj="booking">Запись</button>')}
        <button type="button" class="dj-pill" data-dj="work">Работы</button>
        ${masterMode ? '' : L.ui('<button type="button" class="dj-pill" data-dj="payment">Оплата</button>')}
        <button type="button" class="dj-pill" data-dj="econ">${masterMode ? L.text('Плёнка') : managerMode ? L.text('Бонусы') : L.text('Маржа')}</button>
      </div>

      ${orderOverview(o,econ,ownerMode,masterMode)}
      <div class="drawer-section" data-panel="booking">
        <div class="section-title">Запись в бокс</div>
        ${bookingFields(o.bayId ? Studio.slot(o) : defaultBooking(),o.bayId,true)}
        <button type="button" data-save-booking class="btn btn-primary">Записать в бокс</button>
      </div>
      <div class="drawer-section" data-panel="summary">
        <label class="field stage-picker">Этап заказа
          <select id="dr-stage" class="input">
            ${STAGES.map(stage => `<option value="${stage.id}" ${stage.id === o.stage ? 'selected' : ''}>${esc(stageNames[stage.id])}</option>`).join('')}
          </select>
        </label>
        <details data-fold="info" class="intake-more"><summary>Изменить данные заказа</summary>
        <div class="field-row">
          <div class="field">
            <label>Ответственный мастер</label>
            <select id="dr-master" class="input" ${masterMode ? 'disabled' : ''}>
              <option value="Не назначен" ${(!o.masterName || o.masterName === 'Не назначен') ? 'selected' : ''}>Не назначен</option>
              ${[...new Set([...MASTERS_LIST, o.masterName].filter((m) => m && m !== 'Не назначен'))]
                .map((m) => `<option value="${esc(m)}" ${o.masterName === m ? 'selected' : ''}>${esc(L.staffName(m))}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Срок выдачи</label>
            <input id="dr-due" class="input" value="${esc(L.display(o.dueDate || ''))}" placeholder="Например: Завтра, 18:00" />
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label>Клиент</label>
            <input id="dr-client" class="input" value="${esc(L.display(masterMode ? o.clientName.split(' ')[0] : o.clientName))}" ${masterMode ? 'disabled' : ''} />
          </div>
          <div class="field">
            <label>Телефон</label>
            <input id="dr-phone" class="input mono" value="${esc(masterMode ? L.text('Скрыто (режим мастера)') : o.clientPhone)}" ${masterMode ? 'disabled' : ''} />
          </div>
        </div>
        ${masterMode ? '' : '<div id="dr-ops-actions" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;"></div>'}
        <div class="field">
          <label>Услуги в заказе</label>
          <div class="tag-row" style="margin-bottom:6px;">
            ${(o.services || []).map((s, i) => `
              <span class="tag" style="display:inline-flex;align-items:center;gap:5px;">
                ${esc(L.display(s))}
                ${masterMode ? '' : L.ui`<button type="button" data-del-svc="${i}" style="border:none;background:none;color:var(--danger);padding:0;font-weight:700;line-height:1;" title="Убрать услугу">×</button>`}
              </span>
            `).join('') || L.ui('<span class="page-sub">Услуги не выбраны</span>')}
          </div>
          ${masterMode ? '' : L.ui`
            <div style="display:flex;gap:6px;">
              <select id="dr-add-svc" class="input" style="flex:1;">
                <option value="">+ Добавить услугу из прайса...</option>
                ${CALC_SERVICES.map((s) => `<option value="${esc(s.title)}|${s.base}">${esc(L.display(s.title))} (+${rub(s.base)})</option>`).join('')}
              </select>
            </div>
          `}
        </div>
        <div class="field">
          <label>Заметка по машине (пожелания клиента, нюансы оклейки)</label>
          <textarea id="dr-notes" class="input" rows="2" placeholder="Например: аккуратно с кромками капота, клиент забирает после 19:00" style="resize:vertical;">${esc(L.display(o.notes || ''))}</textarea>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;align-items:center;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-open-tracker">Трекер статуса для клиента</button>
            ${masterMode ? '' : L.ui('<button type="button" class="btn btn-ghost btn-sm" id="btn-print-act">Печать / PDF Акт приёмки</button>')}
            ${masterMode ? '' : L.ui('<button type="button" class="btn btn-live btn-sm" id="btn-ask-review">Запросить отзыв (2ГИС / Яндекс)</button>')}
          </div>
          ${ownerMode ? L.ui('<button type="button" class="btn btn-danger btn-sm" id="btn-delete-order">Удалить заказ</button>') : ''}
        </div>
        </details>
      </div>

      ${masterMode?'':L.ui`<section class="drawer-section" data-panel="payment">
        <div class="brief-line"><span>Стоимость заказа</span><strong>${rub(o.price)}</strong></div>
        <div class="brief-line"><span>Оплачено</span><strong>${rub(o.prepayment || 0)}</strong></div>
        ${o.bonusRedeemed ? L.ui`<div class="brief-line"><span>Бонусами</span><strong>${rub(o.bonusRedeemed)}</strong></div>` : ''}
        <button type="button" class="btn btn-ghost btn-sm" data-section-link="econ">Изменить сумму и оплату</button>
      </section>
      <div class="drawer-section payments-row" data-panel="payment">
        <div><span class="page-sub">Осталось оплатить</span><strong class="mono">${rub(Studio.due(o))}</strong></div>
        <button type="button" class="btn btn-primary btn-sm" id="pay-remainder" ${Studio.due(o)?'':'disabled'}>${Studio.due(o)?L.text('Внести остаток'):L.text('Оплачено')}</button>
        ${o.payments?.length?L.ui`<details><summary>История платежей</summary>${o.payments.map(p=>'<p>'+new Date(p.at).toLocaleString(L.locale)+' · '+rub(p.amount)+'</p>').join('')}</details>`:''}
      </div>`}
      ${masterMode ? '' : '<div id="dr-ops-comms" data-panel="summary"></div>'}

      ${masterMode ? L.ui`
        <div class="drawer-section" data-panel="econ">
          <div class="section-title">
            <span>Фактический расход плёнки (вносит мастер)</span>
            <span class="pill pill-ok">Спишется со склада</span>
          </div>
          <div class="field">
            <label>Рулон плёнки</label>
            <select id="ec-roll" class="input">${rollOptions}</select>
          </div>
          <div class="field-row">
            <div class="field" style="margin:0;">
              <label>Ушло на детали (пог. м)</label>
              <input id="ec-meters" class="input mono" type="number" step="0.1" value="${o.filmMeters || 0}" />
            </div>
            <div class="field" style="margin:0;">
              <label>Обрезки / переклейка (пог. м)</label>
              <input id="ec-waste" class="input mono" type="number" step="0.1" value="${o.filmWasteMeters || 0}" />
            </div>
          </div>
          <div class="econ-summary" style="margin-top:10px;">
            <div>
              <div style="font-size:12.5px;color:var(--ink-2);">Расход по карточке: <strong class="mono">${econ.totalMeters} пог. м</strong></div>
              <div style="font-size:12px;color:var(--muted);">Закупочная цена и прибыль студии видны только владельцу</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:11.5px;color:var(--live);">Ваша выплата</div>
              <div class="mono" style="font-size:18px;font-weight:800;color:var(--live);">${Number(o.price) > 0 ? rub(econ.masterPay) : L.text('Укажет владелец')}</div>
            </div>
          </div>
        </div>
      ` : managerMode ? L.ui`
        <div class="drawer-section" data-panel="econ">
          <div class="section-title">
            <span>Оплата клиента и бонусы</span>
            <span class="pill pill-vip">Закупка и маржа скрыты</span>
          </div>
          <div class="field">
            <label for="ec-roll">Рулон для оклейки</label>
            <select id="ec-roll" class="input">${rollOptions}</select>
          </div>
          <div class="field">
            <label for="ec-meters">Плёнка (пог. м)</label>
            <input id="ec-meters" class="input mono" type="number" step="0.1" min="0" value="${o.filmMeters || 0}" />
          </div>
          <div class="field-row" style="margin-bottom:10px;">
            <div class="field" style="margin:0;">
              <label>Сумма клиенту (₽)</label>
              <input id="ec-price" class="input mono" type="number" step="0.01" value="${L.input(o.price)}" />
            </div>
            <div class="field" style="margin:0;">
              <label>Всего оплачено (₽)</label>
              <input id="ec-prepay" class="input mono" type="number" step="0.01" value="${L.input(o.prepayment)}" />
            </div>
          </div>
          <div class="econ-summary">
            <div>
              <div style="font-size:12px;color:var(--ink-2);">Оплачено: <strong class="mono">${rub(o.prepayment || 0)}</strong>${Number(o.bonusRedeemed) > 0 ? L.ui` · Бонусы: <strong class="mono" style="color:var(--live);">−${rub(o.bonusRedeemed)}</strong>` : ''}</div>
              <div style="font-size:12px;color:var(--muted);">Себестоимость плёнки и чистая прибыль доступны только владельцу</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:11.5px;color:var(--ink-2);">Остаток с клиента</div>
              <div class="mono" style="font-size:18px;font-weight:800;color:var(--ink);">${rub(Math.max(0, (Number(o.price) || 0) - (Number(o.prepayment) || 0) - (Number(o.bonusRedeemed) || 0)))}</div>
            </div>
          </div>
          <div id="dr-ops-loyalty"></div>
        </div>
      ` : L.ui`
        ${marginBreakdown(o,econ)}
        <div class="drawer-section" data-panel="econ">
          <div class="section-title">
            <span>Стоимость и расходы</span>
            <span class="page-sub" style="margin:0;">${esc(L.display(econ.rollName))}</span>
          </div>
          <div class="field">
            <label>Рулон со склада</label>
            <select id="ec-roll" class="input">${rollOptions}</select>
          </div>
          <div class="econ-grid">
            <div class="field" style="margin:0;">
              <label>Сумма (₽)</label>
              <input id="ec-price" class="input mono" type="number" step="0.01" value="${L.input(o.price)}" />
            </div>
            <div class="field" style="margin:0;">
              <label>Плёнка (м)</label>
              <input id="ec-meters" class="input mono" type="number" step="0.1" value="${o.filmMeters || 0}" />
            </div>
            <div class="field" style="margin:0;">
              <label>Обрезки (м)</label>
              <input id="ec-waste" class="input mono" type="number" step="0.1" value="${o.filmWasteMeters || 0}" />
            </div>
            <div class="field" style="margin:0;">
              <label>Мастер (%)</label>
              <input id="ec-pct" class="input mono" type="number" value="${o.masterPct}" />
            </div>
          </div>
          <div class="field-row" style="margin-bottom:10px;">
            <div class="field" style="margin:0;">
              <label>Прочие расходники (₽)</label>
              <input id="ec-cons" class="input mono" type="number" step="0.01" value="${L.input(o.consumablesCost)}" />
            </div>
            <div class="field" style="margin:0;">
              <label>Всего оплачено (₽)</label>
              <input id="ec-prepay" class="input mono" type="number" step="0.01" value="${L.input(o.prepayment)}" />
            </div>
          </div>
          <div class="econ-summary">
            <div>
              <div style="font-size:12px;color:var(--ink-2);">Плёнка: <strong class="mono">${metres.format(econ.totalMeters)} м × ${rub(econ.costPerM)} = ${rub(econ.filmCost)}</strong></div>
              <div style="font-size:12px;color:var(--muted);">Мастеру (${o.masterPct}%): <strong class="mono">${rub(econ.masterPay)}</strong>${Number(o.bonusRedeemed) > 0 ? L.ui` · Бонусы: <strong class="mono" style="color:var(--live);">−${rub(o.bonusRedeemed)}</strong>` : ''} · Остаток с клиента: <strong class="mono" style="color:var(--ink);">${rub(Math.max(0, (Number(o.price) || 0) - (Number(o.prepayment) || 0) - (Number(o.bonusRedeemed) || 0)))}</strong></div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:11.5px;color:var(--live);">Маржа (${econ.marginPct}%)</div>
              <div class="mono" style="font-size:18px;font-weight:800;color:var(--live);">${rub(econ.profit)}</div>
            </div>
          </div>
          <div id="dr-ops-loyalty"></div>
        </div>
      `}

      ${masterMode ? '' : L.ui`
        <div class="drawer-section" id="dr-ai-section" data-panel="work">
          <div class="section-title">
            <span>ИИ-ассистент: отчёт или допродажа клиенту</span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-ghost btn-sm" id="btn-ai-upsell">Текст допродажи</button>
              <button type="button" class="btn btn-primary btn-sm" id="btn-ai-order-report">Отчёт «до / после»</button>
            </div>
          </div>
          <div class="ai-box" id="dr-ai-output">${esc(o.lastAiReport || L.text('Нажмите «Отчёт «до / после»» или «Текст допродажи», чтобы за 2 секунды подготовить готовое сообщение клиенту.'))}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-copy-ai-report">Скопировать текст</button>
          </div>
        </div>
      `}

      <div class="drawer-section" data-panel="work">
        <div class="section-title">
          <span>Чек-лист работ мастера</span>
          <span class="page-sub" style="margin:0;">${checklist.filter((x) => x.done).length} / ${checklist.length}</span>
        </div>
        <div class="checklist-list">
          ${checklist.map((item, idx) => `
            <label class="check-row ${item.done ? 'done' : ''}">
              <input type="checkbox" data-check-idx="${idx}" ${item.done ? 'checked' : ''} />
              <span>${esc(L.display(item.text))}</span>
            </label>
          `).join('')}
        </div>
      </div>

      <div class="drawer-section" data-panel="work">
        <div class="section-title">
          <span>Фото «до / после» (${photos.length})</span>
          <div style="display:flex;gap:6px;">
            <label class="btn btn-ghost btn-sm" style="cursor:pointer;">+ Фото «До»<input type="file" accept="image/*" id="inp-photo-before" style="display:none;" /></label>
            <label class="btn btn-live btn-sm" style="cursor:pointer;">+ Фото «После»<input type="file" accept="image/*" id="inp-photo-after" style="display:none;" /></label>
          </div>
        </div>
        ${photos.length
          ? `<div class="photo-grid">${photos.map((p, i) => L.ui`
              <div class="photo-tile">
                <img src="${esc(p.src)}" alt="${esc(L.display(p.tag))}" />
                <span class="photo-tag">${esc(L.display(p.tag))}</span>
                <button type="button" class="photo-del" data-del-photo="${i}" title="Удалить">×</button>
              </div>
            `).join('')}</div>`
          : L.ui('<div class="page-sub">Загрузите фото до/после прямо с телефона мастера: они привяжутся к карточке автомобиля.</div>')}
      </div>

      <div class="drawer-section" data-panel="work">
        <div class="section-title">
          <span>Карта кузова приёмки (нажмите на деталь в списке или на схеме)</span>
          <span class="page-sub" style="margin:0;">Отмечено зон: ${markedZones.length}</span>
        </div>
        <div class="zone-legend">
          <button type="button" class="pill zone-brush ${activeZoneBrush === 'ppf' ? 'is-active' : ''}" data-brush="ppf">PPF</button>
          <button type="button" class="pill zone-brush ${activeZoneBrush === 'chip' ? 'is-active' : ''}" data-brush="chip">Скол</button>
          <button type="button" class="pill zone-brush ${activeZoneBrush === 'scratch' ? 'is-active' : ''}" data-brush="scratch">Царапина</button>
          <button type="button" class="pill zone-brush ${activeZoneBrush === 'polish' ? 'is-active' : ''}" data-brush="polish">Полировка</button>
        </div>
        <div class="body-map-wrap">
          <svg class="car-svg" viewBox="0 0 220 400" aria-label="Схема кузова спорткупе сверху">
            <path d="M52,34 Q110,8 168,34 C186,44 192,70 192,108 L192,292 C192,334 184,364 166,374 Q110,390 54,374 C36,364 28,334 28,292 L28,108 C28,70 34,44 52,34 Z" fill="#161a22" stroke="rgba(255,255,255,0.12)" stroke-width="1.2" />
            <path d="M28,130 L12,138 C9,140 10,147 15,148 L28,144 Z" fill="#232a36" stroke="rgba(255,255,255,0.22)" stroke-width="1" />
            <path d="M192,130 L208,138 C211,140 210,147 205,148 L192,144 Z" fill="#232a36" stroke="rgba(255,255,255,0.22)" stroke-width="1" />
            <path d="M44,44 Q55,34 68,34 L62,48 Q50,50 42,56 Z" fill="rgba(212,161,94,0.35)" />
            <path d="M176,44 Q165,34 152,34 L158,48 Q170,50 178,56 Z" fill="rgba(212,161,94,0.35)" />
            <path class="car-zone" data-zone="front_bumper" data-mark="${esc(defects.front_bumper || '')}" d="M52,30 Q110,12 168,30 L162,54 Q110,42 58,54 Z" />
            <path class="car-zone" data-zone="hood" data-mark="${esc(defects.hood || '')}" d="M58,58 Q110,46 162,58 C164,86 160,114 155,134 L65,134 C60,114 56,86 58,58 Z" />
            <path class="car-zone" data-zone="windshield" data-mark="${esc(defects.windshield || '')}" d="M66,138 Q110,132 154,138 L146,184 Q110,179 74,184 Z" />
            <path class="car-zone" data-zone="left_fender" data-mark="${esc(defects.left_fender || '')}" d="M35,58 C42,52 50,56 54,60 L60,136 L33,136 C32,106 32,76 35,58 Z" />
            <path class="car-zone" data-zone="right_fender" data-mark="${esc(defects.right_fender || '')}" d="M185,58 C178,52 170,56 166,60 L160,136 L187,136 C188,106 188,76 185,58 Z" />
            <path class="car-zone" data-zone="left_doors" data-mark="${esc(defects.left_doors || '')}" d="M33,142 L62,142 L64,282 L34,282 C32,235 32,188 33,142 Z" />
            <path class="car-zone" data-zone="right_doors" data-mark="${esc(defects.right_doors || '')}" d="M187,142 L158,142 L156,282 L186,282 C188,235 188,188 187,142 Z" />
            <path class="car-zone" data-zone="roof" data-mark="${esc(defects.roof || '')}" d="M74,189 Q110,184 146,189 L144,274 Q110,280 76,274 Z" />
            <path class="car-zone" data-zone="trunk" data-mark="${esc(defects.trunk || '')}" d="M66,284 Q110,290 154,284 L166,342 Q110,352 54,342 Z" />
            <path class="car-zone" data-zone="rear_bumper" data-mark="${esc(defects.rear_bumper || '')}" d="M50,348 Q110,358 170,348 L164,372 Q110,384 56,372 Z" />
            <path d="M50,352 L78,356 L76,363 L52,360 Z" fill="rgba(224,108,84,0.45)" />
            <path d="M170,352 L142,356 L144,363 L168,360 Z" fill="rgba(224,108,84,0.45)" />
          </svg>
          <div class="zone-list">
            ${BODY_ZONES.map((z) => {
              const mark = defects[z.id] || '';
              return `<button type="button" class="zone-row zone-btn" data-zone="${esc(z.id)}" data-mark="${esc(mark)}">
                <span>${esc(L.display(z.label))}</span>
                <strong class="zone-badge">${esc(mark ? MARK_LABELS[mark] : L.text('+ Отметить'))}</strong>
              </button>`;
            }).join('')}
          </div>
        </div>
        <div class="sig-box" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);">
          <div class="section-title" style="margin-bottom:8px;">
            <span>Подпись клиента при приёмке (для акта)</span>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-clear-sig">Очистить</button>
          </div>
          <canvas id="sig-canvas" class="sig-canvas" width="520" height="140"></canvas>
          <div class="page-sub" style="margin:6px 0 0;">Клиент расписывается пальцем на экране: подпись сразу встанет в PDF Акт приёмки.</div>
        </div>
      </div>

      ${masterMode ? '' : `
        ${upsells.length ? L.ui`
          <div class="drawer-section" data-panel="work">
            <div class="section-title">
              <span>Умная допродажа к этому авто</span>
              <span class="pill pill-vip">Нет в текущем заказе</span>
            </div>
            ${upsells.map((u, idx) => L.ui`
              <div class="upsell-card">
                <div>
                  <div style="font-weight:700;font-size:13px;">${esc(L.display(u.title))} · <span class="mono" style="color:var(--accent);">+${rub(u.price)}</span></div>
                  <div class="page-sub" style="margin:2px 0 0;">${esc(L.display(u.desc))}</div>
                </div>
                <button type="button" class="btn btn-primary btn-sm" data-add-upsell="${idx}">+ Добавить</button>
              </div>
            `).join('')}
          </div>
        ` : ''}
      `}
    `;

    for (const el of drawer.querySelectorAll('details[data-fold]')) el.open = expanded.includes(el.dataset.fold);
    showOrderSection(drawer, previousSection, false);
    bindBooking(drawer, o);
    drawer.querySelector('#btn-close-drawer').onclick = closeOrderDrawer;

    const persistChange = (ev) => {
      if(ev?.target?.id==='ec-roll'&&!ev.target.value){for(const id of ['#ec-meters','#ec-waste']){const field=drawer.querySelector(id);if(field)field.value=0}}
      const snap = {
        stage: o.stage,
        bayId: o.bayId,
        slot:o.slot,
        rollId: o.rollId,
        filmCostPerM: o.filmCostPerM,
        notes: o.notes,
        dueDate: o.dueDate,
        masterName: o.masterName,
        filmMeters: o.filmMeters,
        filmWasteMeters: o.filmWasteMeters,
        clientName: o.clientName,
        clientPhone: o.clientPhone,
        price: o.price,
        consumablesCost: o.consumablesCost,
        prepayment: o.prepayment,
        masterPct: o.masterPct
      };
      const prevStage = o.stage;
      o.stage = drawer.querySelector('#dr-stage').value;
      const booking = Boolean(ev?.target?.hasAttribute('data-save-booking'));
      if (booking) {
        o.bayId = Number(drawer.querySelector('#dr-bay').value) || null;
        o.slot = o.bayId ? readSlot(drawer) : null;
        if (o.slot && (o.stage === 'new' || o.slot.day > Studio.day())) o.stage = 'inspect';
      }
      const rollSel = drawer.querySelector('#ec-roll');
      if (rollSel) {
        o.rollId = rollSel.value;
        const rObj = getRoll(o.rollId);
        if (rObj) o.filmCostPerM = rObj.costPerM;
      }
      const notesEl = drawer.querySelector('#dr-notes');
      if (notesEl && notesEl.value !== L.display(o.notes || '')) o.notes = notesEl.value;
      const dueEl = drawer.querySelector('#dr-due');
      if (dueEl && dueEl.value !== L.display(o.dueDate || '')) o.dueDate = dueEl.value.trim();
      const masterEl = drawer.querySelector('#dr-master');
      if (masterEl && !masterMode) o.masterName = masterEl.value;
      const mEl = drawer.querySelector('#ec-meters');
      const wEl = drawer.querySelector('#ec-waste');
      if (mEl) o.filmMeters = Number(mEl.value) || 0;
      if (wEl) o.filmWasteMeters = Number(wEl.value) || 0;

      if (!masterMode) {
        const clEl = drawer.querySelector('#dr-client');
        const phEl = drawer.querySelector('#dr-phone');
        const prEl = drawer.querySelector('#ec-price');
        const consEl = drawer.querySelector('#ec-cons');
        const prepayEl = drawer.querySelector('#ec-prepay');
        const pctEl = drawer.querySelector('#ec-pct');
        if (clEl && clEl.value !== L.display(o.clientName)) o.clientName = clEl.value.trim() || o.clientName;
        if (phEl) o.clientPhone = phEl.value.trim();
        if (prEl) o.price = L.base(prEl.value,o.price);
        if (consEl) o.consumablesCost = L.base(consEl.value,o.consumablesCost);
        if (prepayEl) {
          const balance = Number(o.price) - Number(o.bonusRedeemed || 0);
          o.prepayment = Number(prepayEl.value) === L.input(balance) && (ev?.target===prepayEl || !ev)
            ? balance : L.base(prepayEl.value,o.prepayment);
        }
        if (pctEl) o.masterPct = Number(pctEl.value) || 0;
      }
      if(!requireValid(o)){Object.assign(o,snap);renderOrderDrawer(o);return}
      const confirmed = saveState();
      if (prevStage !== o.stage) {
        const stObj = STAGES.find((s) => s.id === o.stage);
        if(stObj)CrmSync.confirmed().then(ok=>{if(ok)syncStageToBitrix(o,stObj.label)});
      }
      renderAll();
      renderOrderDrawer(o);

      const undoEdit = () => {
        Object.assign(o, snap);
        saveState();

        renderAll();
        if (activeOrderId === o.id) renderOrderDrawer(o);
        toast(L.ui`Откатили правку по ${o.carModel}`);
      };
      if (booking) {
        showOrderSection(drawer, 'summary');
        confirmed.then(ok => {
          if (ok && activeOrderId === o.id) toast(o.bayId ? L.text('Запись сохранена · Бокс ') + o.bayId : L.text('Запись снята'), undoEdit);
        });
      } else if (prevStage !== o.stage) {
        const stObj = STAGES.find((s) => s.id === o.stage);
        toast(`${o.carModel} → ${stObj ? L.display(stObj.label) : o.stage}`, undoEdit);
      } else if (masterMode && (mEl || wEl)) {
        toast(L.ui`Списано ${calcOrderEcon(o).totalMeters} м плёнки`, undoEdit);
      } else if (snap.filmMeters !== o.filmMeters || snap.price !== o.price || snap.masterName !== o.masterName) {
        CrmSync.confirmed().then(ok=>{if(ok)toast(L.ui`Сохранено: ${o.carModel}`,undoEdit)});
      }
    };

    ['#dr-stage', '#dr-master', '#dr-due', '#dr-notes', '#ec-roll', '#ec-price', '#ec-meters', '#ec-waste', '#ec-cons', '#ec-prepay', '#ec-pct', '#dr-client', '#dr-phone'].forEach((sel) => {
      const el = drawer.querySelector(sel);
      if (el) el.onchange = persistChange;
    });
    drawer.querySelector('[data-save-booking]').onclick = persistChange;
    const finalPay=drawer.querySelector('#pay-remainder');
    if(finalPay)finalPay.onclick=()=>{
      drawer.querySelector('#ec-prepay').value=L.input(Number(o.prepayment||0)+Studio.due(o));
      persistChange();
    };

    drawer.querySelectorAll('[data-del-svc]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.delSvc);
        const removed = o.services[idx];
        o.services.splice(idx, 1);
        saveState();

        renderAll();
        renderOrderDrawer(o);
        toast(L.ui`Убрана услуга: ${removed}`, () => {
          o.services.splice(idx, 0, removed);
          saveState();

          renderAll();
          if (activeOrderId === o.id) renderOrderDrawer(o);
          toast(L.ui`Вернули услугу: ${removed}`);
        });
      };
    });
    const addSvcSel = drawer.querySelector('#dr-add-svc');
    if (addSvcSel) {
      addSvcSel.onchange = () => {
        if (!addSvcSel.value) return;
        const [title, baseStr] = addSvcSel.value.split('|');
        const addPrice = Number(baseStr) || 0;
        const prevServices = [...(o.services || [])];
        const prevPrice = Number(o.price) || 0;
        o.services = [...prevServices, title];
        o.price = prevPrice + addPrice;
        saveState();

        renderAll();
        renderOrderDrawer(o);
        toast(`+ ${L.display(title)} (+${rub(addPrice)})`, () => {
          o.services = prevServices;
          o.price = prevPrice;
          saveState();

          renderAll();
          if (activeOrderId === o.id) renderOrderDrawer(o);
          toast(L.text('Услуга отменена'));
        });
      };
    }

    const delOrderBtn = drawer.querySelector('#btn-delete-order');
    if (delOrderBtn) {
      delOrderBtn.onclick = async () => {
        if(o.prepayment||o.payments?.length||o.bonusRedeemed){toast(L.text('У заказа есть история платежей. Удаление недоступно.'));return}
        if (!confirm(L.ui`Удалить заказ ${o.carModel} (#${o.id})?`)) return;
        const backupOrder = JSON.parse(JSON.stringify(o));
        const backupIdx = state.orders.findIndex((x) => x.id === o.id);
        state.orders = state.orders.filter((x) => x.id !== o.id);
        saveState();
        closeOrderDrawer();
        renderAll();
        toast(L.ui`Удалён заказ ${backupOrder.carModel}`, () => {
          state.orders.splice(Math.max(0, backupIdx), 0, backupOrder);
          saveState();

          renderAll();
          toast(L.ui`Восстановлен: ${backupOrder.carModel}`);
        });
      };
    }

    drawer.querySelectorAll('[data-check-idx]').forEach((cb) => {
      cb.onchange = () => {
        checklist[Number(cb.dataset.checkIdx)].done = cb.checked;
        o.checklist = checklist;
        saveState();

        renderBayStrip();
        renderKpis();
        renderKanban();
        renderOrderDrawer(o);
      };
    });

    const handlePhotoUpload = (file, tag) => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, 640 / img.width);
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          o.photos = Array.isArray(o.photos) ? o.photos : [];
          o.photos.push({ tag, src: c.toDataURL('image/jpeg', 0.78) });
          saveState();

          renderOrderDrawer(o);
          toast(L.ui`Фото «${tag}» добавлено`);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    };
    const inpBefore = drawer.querySelector('#inp-photo-before');
    const inpAfter = drawer.querySelector('#inp-photo-after');
    if (inpBefore) inpBefore.onchange = (e) => handlePhotoUpload(e.target.files?.[0], 'До');
    if (inpAfter) inpAfter.onchange = (e) => handlePhotoUpload(e.target.files?.[0], 'После');

    drawer.querySelectorAll('[data-del-photo]').forEach((btn) => {
      btn.onclick = () => {
        const [removed] = o.photos.splice(Number(btn.dataset.delPhoto), 1);
        if (removed?.src === o.carImage) o.carImage = '';
        saveState();

        renderOrderDrawer(o);
      };
    });

    drawer.querySelectorAll('[data-add-upsell]').forEach((btn) => {
      btn.onclick = () => {
        const u = upsells[Number(btn.dataset.addUpsell)];
        if (!u) return;
        o.services = [...(o.services || []), u.title];
        o.price = (Number(o.price) || 0) + u.price;
        saveState();

        renderAll();
        renderOrderDrawer(o);
        toast(L.ui`Добавлено в заказ: ${L.display(u.title)} (+${rub(u.price)})`);
      };
    });

    drawer.querySelectorAll('.zone-brush').forEach((b) => {
      b.onclick = () => {
        const val = b.dataset.brush || '';
        activeZoneBrush = activeZoneBrush === val ? '' : val;
        renderOrderDrawer(o);
      };
    });

    const toggleBodyZone = (zId) => {
      o.defects = o.defects || {};
      const cur = o.defects[zId] || '';
      const next = activeZoneBrush
        ? (cur === activeZoneBrush ? '' : activeZoneBrush)
        : MARK_CYCLE[(MARK_CYCLE.indexOf(cur) + 1) % MARK_CYCLE.length];
      if (next) o.defects[zId] = next;
      else delete o.defects[zId];
      saveState();

      renderOrderDrawer(o);
    };

    drawer.querySelectorAll('.car-zone, .zone-btn').forEach((zoneEl) => {
      zoneEl.onclick = () => toggleBodyZone(zoneEl.dataset.zone);
    });

    const aiBtn = drawer.querySelector('#btn-ai-order-report');
    if (aiBtn) {
      aiBtn.onclick = async () => {
        const box = drawer.querySelector('#dr-ai-output');
        box.textContent = L.text('Генерируем живой отчёт по автомобилю...');
        const stage = stageNames[o.stage] || STAGES[0].label;
        const services = (o.services || []).map(L.display).join(', ');
        const fallback = L.english
          ? `Hi ${L.display(o.clientName).split(' ')[0]}, here’s an update from ${L.text(cfg.brand)}.\n\n${o.carModel} · ${stage}${services ? '\n'+services : ''}\nEstimated pickup · ${L.display(o.dueDate || 'Уточнить')}\n\nWe’ll let you know when the final check is complete.`
          : `${o.clientName.split(' ')[0]}, добрый день! На связи ${L.text(cfg.brand)}.\n\nПо вашему ${o.carModel} (${o.carColor || L.text('кузов')}) работы идут по графику: сейчас этап «${(STAGES.find((s) => s.id === o.stage) || STAGES[0]).label}» (${(o.services || []).join(', ')}). Сделали фото под студийным светом: кромки и глянец выглядят идеально.\n\nОриентир по выдаче: ${o.dueDate || L.text('завтра вечером')}. Как закончим финальный контроль, сразу напишем!`;
        const prompt = L.english
          ? `Write a friendly three-sentence update in English from ${L.text(cfg.brand)} to ${L.display(o.clientName)} about the work on their ${o.carModel}. Services: ${services}. Stage: ${stage}. Expected pickup: ${L.display(o.dueDate)}.`
          : `Напиши короткое, вежливое, живое сообщение от управляющего студии "${L.text(cfg.brand)}"${cfg.city ? ' (' + L.display(cfg.city) + ')' : ''} клиенту ${o.clientName} о ходе работ с ${o.carModel}. Услуги: ${(o.services || []).join(', ')}. Этап: ${(STAGES.find((s) => s.id === o.stage) || STAGES[0]).label}. Срок: ${o.dueDate}. 3 предложения.`;
        const text = await callGemini(prompt, fallback);
        o.lastAiReport = text;
        saveState();
        box.textContent = text;
        toast(cfg.aiKey ? L.text('Отчёт сгенерирован через Gemini') : L.text('Отчёт готов'));
      };
    }

    const aiUpBtn = drawer.querySelector('#btn-ai-upsell');
    if (aiUpBtn) {
      aiUpBtn.onclick = async () => {
        const box = drawer.querySelector('#dr-ai-output');
        const targetUp = upsells[0] || UPSELL_CATALOG[0];
        box.textContent = L.text('Подбираем деликатную допродажу...');
        const fallback = L.english
          ? `Hi ${L.display(o.clientName).split(' ')[0]}, while your ${o.carModel} is here at ${L.text(cfg.brand)}, we can also add ${L.display(targetUp.title).toLowerCase()} for ${rub(targetUp.price)}. Would you like us to include it in this visit?`
          : `${o.clientName.split(' ')[0]}, добрый день! Пока ваш ${o.carModel} стоит у нас в боксе ${L.text(cfg.brand)}, можем заодно сделать «${targetUp.title}» (${rub(targetUp.price)}). ${targetUp.desc}, и вам не придётся отдельно загонять машину второй раз. Добавить к текущему наряду?`;
        const text = await callGemini(L.ui`Напиши короткое предложение допродажи "${L.display(targetUp.title)}" (${rub(targetUp.price)}) для ${o.carModel} в студии "${L.text(cfg.brand)}". 2-3 предложения.`, fallback);
        o.lastAiReport = text;
        saveState();
        box.textContent = text;
        toast(L.text('Текст допродажи готов'));
      };
    }

    const cpAi = drawer.querySelector('#btn-copy-ai-report');
    if (cpAi) cpAi.onclick = async () => { await copyToClipboard(drawer.querySelector('#dr-ai-output').textContent); toast(L.text('Текст скопирован')); };

    drawer.querySelector('#btn-open-tracker').onclick = () => openTrackerModal(o);
    const printBtn = drawer.querySelector('#btn-print-act');
    if (printBtn) printBtn.onclick = () => printAcceptanceAct(o);

    // Interactive touch/mouse signature pad for acceptance act
    const sigCanvas = drawer.querySelector('#sig-canvas');
    if (sigCanvas) {
      const ctx = sigCanvas.getContext('2d');
      ctx.strokeStyle = '#f3f5f8';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (o.clientSignature) {
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0, sigCanvas.width, sigCanvas.height);
        img.src = o.clientSignature;
      }
      let drawing = false;
      const getPos = (ev) => {
        const r = sigCanvas.getBoundingClientRect();
        const pt = ev.touches ? ev.touches[0] : ev;
        return {
          x: (pt.clientX - r.left) * (sigCanvas.width / r.width),
          y: (pt.clientY - r.top) * (sigCanvas.height / r.height),
        };
      };
      const startDraw = (ev) => {
        ev.preventDefault();
        drawing = true;
        const p = getPos(ev);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
      };
      const moveDraw = (ev) => {
        if (!drawing) return;
        ev.preventDefault();
        const p = getPos(ev);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      };
      const endDraw = () => {
        if (!drawing) return;
        drawing = false;
        o.clientSignature = sigCanvas.toDataURL('image/png');
        saveState();

      };
      sigCanvas.addEventListener('mousedown', startDraw);
      sigCanvas.addEventListener('mousemove', moveDraw);
      window.addEventListener('mouseup', endDraw);
      sigCanvas.addEventListener('touchstart', startDraw, { passive: false });
      sigCanvas.addEventListener('touchmove', moveDraw, { passive: false });
      sigCanvas.addEventListener('touchend', endDraw);
      const clearSig = drawer.querySelector('#btn-clear-sig');
      if (clearSig) {
        clearSig.onclick = () => {
          ctx.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
          o.clientSignature = '';
          saveState();

          toast(L.text('Подпись очищена'));
        };
      }
    }

    // Smart review request with negative-feedback interception
    const reviewBtn = drawer.querySelector('#btn-ask-review');
    if (reviewBtn) {
      reviewBtn.onclick = () => openReviewModal(o);
    }
    window.OPS_MODULE?.enhanceOrderDrawer?.(drawer, o, { role: currentRole });
  }

  function openReviewModal(o) {
    const firstName = (o.clientName || L.text('Добрый день')).split(' ')[0];
    const msg = L.ui`${firstName}, добрый день! На связи ${L.text(cfg.brand)}.\n\nКак вам результат по вашему ${o.carModel}? Если всё на 5 из 5: будем очень благодарны за пару слов на Яндекс.Картах или в 2ГИС, это сильно помогает нашей студии!\n\nА если вдруг заметили хоть малейшее замечание: напишите сразу сюда, всё оперативно проверим и поправим без вопросов.`;
    const digits = String(o.clientPhone || '').replace(/\D/g, '');
    const waUrl = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    const body = document.getElementById('tg-preview-body');
    if (!body) return;
    body.innerHTML = L.ui`
      <div class="drawer-head" style="margin-bottom:10px;">
        <div>
          <div class="page-sub" style="margin:0;">Сбор отзывов + перехват негатива до карт</div>
          <h2 class="page-title" style="font-size:18px;margin-top:3px;">Запрос отзыва · ${esc(o.carModel)}</h2>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-close-rev">Закрыть</button>
      </div>
      <div style="background:#17212b;border:1px solid rgba(52,211,153,0.35);border-radius:12px;padding:14px;font-size:13px;line-height:1.55;white-space:pre-wrap;color:#e6eef8;margin:10px 0;">${esc(msg)}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
        <button type="button" class="btn btn-ghost btn-sm" id="btn-copy-rev">Скопировать текст</button>
        <a class="btn btn-live btn-sm" href="${esc(waUrl)}" target="_blank" rel="noopener">Открыть в WhatsApp</a>
      </div>
    `;
    body.querySelector('#btn-close-rev').onclick = () => document.getElementById('tg-preview-modal').classList.remove('open');
    body.querySelector('#btn-copy-rev').onclick = async () => { await copyToClipboard(msg); toast(L.text('Текст запроса отзыва скопирован')); };
    document.getElementById('tg-preview-modal').classList.add('open');
  }

  function openTrackerModal(o) {
    const idx = STAGES.findIndex((s) => s.id === o.stage);
    const body = document.getElementById('tracker-modal-body');
    const url = new URL(window.location.href);
    url.hash='';
    url.searchParams.set('lang',L.lang);
    url.searchParams.set('cur',L.cur);
    url.searchParams.set('brand', cfg.brand);
    if (cfg.city) url.searchParams.set('city', cfg.city);
    else url.searchParams.delete('city');
    url.searchParams.set('track', o.id);

    body.innerHTML = L.ui`
      <div class="drawer-head" style="margin-bottom:12px;">
        <div>
          <div class="page-sub" style="margin:0;">Так клиент видит статус своей машины с телефона</div>
          <h2 class="page-title" style="font-size:18px;margin-top:3px;">${esc(L.display(cfg.brand))} · Трекер #${esc(displayNumber(o))}</h2>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-close-tracker">Закрыть</button>
      </div>
      <div class="tracker-card">
        <img src="${esc(resolveCarImage(o))}" alt="${esc(o.carModel)}" style="width:100%;height:170px;object-fit:cover;" />
        <div style="padding:14px;">
          <div style="font-size:16px;font-weight:700;">${esc(o.carModel)}</div>
          <div class="page-sub">${esc(L.display(o.carPlate || ''))} · ${(o.services || []).map(L.display).map(esc).join(', ')}</div>
          <div class="tracker-steps">
            ${STAGES.map((s, i) => `
              <div class="tracker-step ${i < idx ? 'done' : i === idx ? 'current' : ''}">
                <span class="mono">${i < idx ? '✓' : i === idx ? '●' : '○'}</span>
                <span>${esc(L.display(s.label))}</span>
              </div>
            `).join('')}
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:8px;border-top:1px solid var(--border);">
            <span class="page-sub" style="margin:0;">Ориентир выдачи: <strong style="color:var(--ink);">${esc(L.display(o.dueDate || L.text('Уточняется')))}</strong></span>
            <button type="button" class="btn btn-primary btn-sm" id="btn-copy-tracker-link">Скопировать ссылку клиенту</button>
          </div>
        </div>
      </div>
    `;
    body.querySelector('#btn-close-tracker').onclick = () => document.getElementById('tracker-modal').classList.remove('open');
    body.querySelector('#btn-copy-tracker-link').onclick = async () => { await copyToClipboard(url.toString()); toast(L.text('Ссылка трекера скопирована')); };
    document.getElementById('tracker-modal').classList.add('open');
  }

  function printAcceptanceAct(o) {
    const defects = o.defects || {};
    const rows = BODY_ZONES.filter((z) => defects[z.id])
      .map((z) => `<tr><td style="border:1px solid #bbb;padding:6px;">${esc(L.display(z.label))}</td><td style="border:1px solid #bbb;padding:6px;">${esc(MARK_LABELS[defects[z.id]])}</td></tr>`)
      .join('');
    document.getElementById('print-act').innerHTML = L.ui`
      <h2 style="margin:0 0 6px;">АКТ ПРИЁМКИ-ПЕРЕДАЧИ АВТОМОБИЛЯ #${esc(displayNumber(o))}</h2>
      <p style="margin:0 0 14px;color:#444;">Студия: <strong>${esc(L.display(cfg.brand))}</strong>${cfg.city ? ' (' + esc(L.display(cfg.city)) + ')' : ''} · Дата: ${new Date().toLocaleDateString(L.locale)}</p>
      <table style="width:100%;border-collapse:collapse;margin-bottom:14px;">
        <tr><td style="border:1px solid #bbb;padding:6px;"><strong>Автомобиль</strong></td><td style="border:1px solid #bbb;padding:6px;">${esc(o.carModel)} (${esc(L.display(o.carColor))})</td></tr>
        <tr><td style="border:1px solid #bbb;padding:6px;"><strong>Госномер / VIN</strong></td><td style="border:1px solid #bbb;padding:6px;">${esc(o.carPlate)} / ${esc(o.carVin || '-')}</td></tr>
        <tr><td style="border:1px solid #bbb;padding:6px;"><strong>Клиент</strong></td><td style="border:1px solid #bbb;padding:6px;">${esc(L.display(o.clientName))}, ${esc(o.clientPhone)}</td></tr>
        <tr><td style="border:1px solid #bbb;padding:6px;"><strong>Согласованные работы</strong></td><td style="border:1px solid #bbb;padding:6px;">${(o.services || []).map(L.display).map(esc).join(', ')}</td></tr>
        <tr><td style="border:1px solid #bbb;padding:6px;"><strong>Стоимость</strong></td><td style="border:1px solid #bbb;padding:6px;"><strong>${rub(o.price)}</strong></td></tr>
      </table>
      <h3 style="margin:12px 0 6px;">Осмотр кузова при приёмке</h3>
      <table style="width:100%;border-collapse:collapse;margin-bottom:24px;">
        <tr><th style="border:1px solid #bbb;padding:6px;text-align:left;">Элемент</th><th style="border:1px solid #bbb;padding:6px;text-align:left;">Отметка</th></tr>
        ${rows || L.ui('<tr><td colspan="2" style="border:1px solid #bbb;padding:6px;">Видимых повреждений ЛКП при приёмке не зафиксировано</td></tr>')}
      </table>
      <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:36px;gap:20px;">
        <div>
          ${o.clientSignature ? L.ui`<div style="margin-bottom:4px;"><img src="${esc(o.clientSignature)}" alt="Подпись клиента" style="height:56px;filter:invert(1);" /></div>` : ''}
          <div>Сдал (Клиент): _______________________</div>
        </div>
        <div>Принял (Мастер ${esc(L.staffName(o.masterName))}): _______________________</div>
      </div>
    `;
    window.print();
  }

  // ── Clients & VIP View ───────────────────────────────────────────────────
  function renderClients() {
    const grid = document.getElementById('vip-grid');
    grid.innerHTML = '';

    const customers=Studio.customers(state);
    const scope=document.getElementById('people-scope');
    scope.querySelector('[data-people=all] b').textContent=customers.length;
    scope.querySelector('[data-people=due] b').textContent=customers.filter(c=>c.nextTouchDays!=null && c.nextTouchDays<=0).length;
    customers.forEach((c, idx) => {
      const isDue = c.nextTouchDays != null && c.nextTouchDays <= 0;
      const multiCars = c.cars && c.cars.length > 1;
      const card = document.createElement('article');
      card.className = 'panel client-card';
      card.dataset.orders=JSON.stringify(c.orderIds);
      card.dataset.clientPhone = c.phone || '';
      card.dataset.clientName = c.name || '';
      card.dataset.contactId = c.id;
      card.dataset.match=String(isDue);
      card.dataset.query=WorkUI.key([c.name,L.display(c.name),c.phone,c.plate,L.display(c.plate),c.car,...c.cars,...c.orderIds]);
      card.innerHTML = L.ui`
        <div class="client-top">
          <div class="fl-client-id">
            <span class="fl-av fl-client-av" style="background:${MASTER_PASTELS[idx % MASTER_PASTELS.length]};">${esc(L.display(getInitials2(c.name)))}</span>
            <div style="min-width:0;">
              <div class="client-name">${esc(L.display(c.name))} ${multiCars ? L.ui`<span class="pill pill-vip" style="margin-left:4px;">${c.cars.length} авто</span>` : ''}</div>
              <div class="client-car">${multiCars ? c.cars.map((x) => esc(x)).join(' / ') : `${esc(c.car)} · <span class="mono">${esc(L.display(c.plate||''))}</span>`}</div>
            </div>
          </div>
          <span class="pill ${isDue ? 'pill-due' : 'pill-ok'}">${isDue ? L.text('Пора вернуть') : c.nextTouchDays==null ? L.text('В работе') : L.text('Через ') + c.nextTouchDays + L.text(' дн.')}</span>
        </div>
        <details class="client-more"><summary>${L.text('Детали клиента')}<span>${esc(c.phone || '')}</span></summary>
        <div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--ink-2);">
          <span>LTV: <strong class="mono" style="color:var(--ink);">${rub(c.ltv)}</strong> (${c.visits} виз.)</span>
          <span class="mono">${esc(L.display(c.lastVisitDate))}</span>
        </div>
        <div style="font-size:12.5px;color:var(--muted);background:var(--surface-2);padding:8px 10px;border-radius:8px;border:1px solid var(--border);">
          ${esc(L.display(c.touchReason))}
        </div>
        <div class="people-orders">${c.orderIds.map(id=>`<button type="button" data-client-job="${esc(id)}">#${esc(id)}${overviewIcon('next')}</button>`).join('')}</div>
        </details>
        <div class="ai-box" id="vip-msg-${esc(c.id)}" style="${c.lastMsg ? '' : 'display:none;'}">${esc(c.lastMsg || '')}</div>
        <div class="client-actions" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:auto;">
          <button type="button" class="btn btn-primary btn-sm" data-gen="${esc(c.id)}">Сообщение возврата</button>
          <button type="button" class="btn btn-ghost btn-sm" data-wa="${esc(c.id)}">WhatsApp</button>
        </div>
      `;
      card.querySelectorAll('[data-client-job]').forEach(btn=>btn.onclick=()=>{
        if (isOwnerMode()) openOrderDrawer(btn.dataset.clientJob);
      });
      card.querySelector('[data-gen]').onclick = async () => {
        const box = card.querySelector(`#vip-msg-${c.id}`);
        box.style.display = 'block';
        box.textContent = L.text('Подбираем деликатное сообщение для VIP-клиента...');
        const balance=window.OPS_MODULE?.balanceFor?.(c.phone,c.name)?.balance||0;
        const bonus=balance?L.text(' У вас на счёте ')+rub(balance)+L.text(' бонусами.'):'';
        const purpose=c.nextTouchDays==null?L.text('Уточним детали записи?'):L.text('Приглашаем на обслуживание. ')+L.display(c.touchReason)+L.text('. Подобрать удобное время?');
        const msg=L.display(c.name).split(' ')[0]+L.text(', добрый день! Это ')+L.text(cfg.brand)+'. '+c.car+'. '+purpose+bonus;
        c.lastMsg = msg;
        box.textContent = msg;
        toast(L.text('Сообщение возврата готово'));
      };
      card.querySelector('[data-wa]').onclick = () => {
        const digits = (c.phone || '').replace(/\D/g, '');
        const txt = c.lastMsg || L.ui`Добрый день, ${L.display(c.name).split(' ')[0]}! На связи ${L.text(cfg.brand)}.`;
        window.open(`https://wa.me/${digits}?text=${encodeURIComponent(txt)}`, '_blank', 'noopener');
      };
      grid.appendChild(card);
    });
    window.OPS_MODULE?.renderLoyaltyPanel?.();
    window.OPS_MODULE?.enhanceClientCards?.();
    WorkUI.filter('people',grid);
  }

  // ── Calculator View ──────────────────────────────────────────────────────
  const quoteCosts = {masterPct:28,consumablesCost:5000};
  function selectedQuote() {
    const cl = CALC_CLASSES.find(item=>item.id===calcClassId) || CALC_CLASSES[0];
    return Studio.quote(CALC_SERVICES.filter(s=>calcSelected.has(s.id)),cl.mult);
  }

  function suggestedRoll(meters) {
    if (!meters) return null;
    return state.rolls.find(r=>getRollUsage(r.id).left >= meters) || null;
  }

  function costLines(econ) {
    return L.ui`<div class="quote-costs">
      ${ReportUI.costBar(econ)}
      <div><span data-cost="film">Плёнка · ${metres.format(econ.totalMeters)} м × ${rub(econ.costPerM)}</span><b>${rub(econ.filmCost)}</b></div>
      <div><span data-cost="pay">Работа мастера (${econ.masterPct}%)</span><b>${rub(econ.masterPay)}</b></div>
      <div><span data-cost="supplies">Расходники</span><b>${rub(econ.cons)}</b></div>
      <div><span data-cost="tax">Налог (${econ.taxPct}%)</span><b>${rub(econ.taxAmount)}</b></div>
      <div><span>Все расходы</span><b>${rub(econ.price-econ.profit)}</b></div>
    </div>`;
  }

  function renderCalculator() {
    const clsWrap = document.getElementById('calc-class-tabs');
    clsWrap.innerHTML = '';
    CALC_CLASSES.forEach((cl) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-pressed',String(cl.id===calcClassId));
      btn.className = 'class-btn' + (cl.id === calcClassId ? ' active' : '');
      btn.innerHTML = `<div class="class-btn-title">${esc(L.display(cl.label))}</div><div class="class-btn-sub">${esc(cl.sub)}</div>`;
      btn.onclick = () => { calcClassId = cl.id; renderCalculator(); };
      clsWrap.appendChild(btn);
    });

    const cl = CALC_CLASSES.find((x) => x.id === calcClassId) || CALC_CLASSES[0];
    const svcWrap = document.getElementById('calc-svc-list');
    svcWrap.innerHTML = '';

    const {total, meters:totalMeters, days:daysLabel, picked} = selectedQuote();
    const duration = L.english ? daysLabel+' '+dayWord(daysLabel) : daysLabel+' дн.';
    CALC_SERVICES.forEach((s) => {
      const price = Studio.quote([s],cl.mult).total;
      const isSel = calcSelected.has(s.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-pressed',String(isSel));
      btn.className = 'svc-item' + (isSel ? ' selected' : '');
      btn.innerHTML = `<div><div class="svc-title">${esc(L.display(s.title))}</div><div class="svc-meta">${esc(L.text(s.meta))}</div></div><div class="svc-price">${rub(price)}</div>`;
      btn.onclick = () => { if (calcSelected.has(s.id)) calcSelected.delete(s.id); else calcSelected.add(s.id); renderCalculator(); };
      svcWrap.appendChild(btn);
    });

    const reset=document.getElementById('quote-reset');
    reset.hidden=!picked.length;
    reset.onclick=()=>{calcSelected.clear();renderCalculator();};
    const items=document.getElementById('quote-items');
    items.innerHTML=picked.map(item=>`<button type="button" data-unpick="${esc(item.id)}"
      aria-label="${L.text('Убрать')} ${esc(L.text(item.title))}"><span>${esc(L.text(item.title))}</span><b>${rub(item.price)}</b>×</button>`).join('');
    items.onclick=e=>{
      const btn=e.target.closest('[data-unpick]');
      if(btn){calcSelected.delete(btn.dataset.unpick);renderCalculator();}
    };
    document.getElementById('calc-sticky-bar').hidden=!picked.length;
    const roll = suggestedRoll(totalMeters);
    const econ = calcOrderEcon({price:total,filmMeters:totalMeters,filmCostPerM:roll?.costPerM || 4800,
      ...(picked.length ? quoteCosts : {})});
    const margin = econ.profit;
    const breakdown = document.getElementById('calc-breakdown');
    breakdown.innerHTML = isOwnerMode() && picked.length ? costLines(econ) : '';
    document.getElementById('btn-calc-to-order').disabled = !picked.length;
    document.getElementById('btn-calc-copy').disabled = !picked.length;
    document.getElementById('calc-total-price').innerHTML = StudioMotion.figure(total,'money','quote');
    const marginEl = document.getElementById('calc-total-margin');
    const marginLbl = marginEl?.previousElementSibling;
    if (!isOwnerMode()) {
      if (marginLbl) { delete marginLbl.dataset.cost; marginLbl.textContent = L.text('Срок работ'); }
      if (marginEl) { marginEl.textContent = duration; marginEl.style.color = 'var(--ink)'; }
    } else {
      if (marginLbl) {
        marginLbl.dataset.cost = total && margin>=0 ? 'margin' : '';
        marginLbl.textContent = L.english ? L.text('Чистая маржа') + (total ? ' · '+econ.marginPct+'%' : '') : L.text('Плановая маржа') + (total ? ' · '+econ.marginPct+'%' : '');
      }
      if (marginEl) { marginEl.innerHTML = StudioMotion.figure(margin,'money','quoteMargin'); marginEl.style.color = margin < 0 ? 'var(--fl-accent)' : 'var(--live)'; }
    }
    document.getElementById('calc-film-info').textContent = L.ui`Расход плёнки: ${metres.format(totalMeters)} пог. м · Срок работ: ${duration}`;
    const stP = document.getElementById('calc-sticky-price');
    const stM = document.getElementById('calc-sticky-margin');
    if (stP) stP.innerHTML = StudioMotion.figure(total,'money','stickyQuote');
    if (stM) stM.innerHTML = !isOwnerMode() ? duration : L.ui`Маржа ${StudioMotion.figure(margin,'money','stickyMargin')}`;
    StudioMotion.play(document.getElementById('view-calc'));

    const carName = document.getElementById('calc-car-name').value.trim() || L.text('вашего автомобиля');
    const clientName = document.getElementById('calc-client-name').value.trim() || L.text('Добрый день');
    const lines = picked.map((p, i) => `${i + 1}. ${L.text(p.title)}: ${rub(p.price)}`);
    document.getElementById('calc-kp-text').textContent = [
      L.ui`${clientName}, подготовили расчёт для ${carName} в ${L.text(cfg.brand)}${cfg.city ? ' (' + L.display(cfg.city) + ')' : ''}:`,
      '',
      ...(lines.length ? lines : [L.text('Выберите услуги для расчёта.')]),
      '',
      L.ui`Итого: ${rub(total)}`,
      L.ui`Ориентировочный срок: ${duration}`,
      L.text('В стоимость входит приёмка с картой осмотра ЛКП, фотоотчёт по этапам и контрольный осмотр через 14 дней.'),
      '',
      L.text('Подсказать ближайший свободный бокс?'),
    ].join('\n');
  }

  let finReportPeriod = 'month';
  const trend = {metric:'revenue', weeks:6, index:null, style:'line'};

  function selectReport(page) {
    if (!isOwnerMode()) return;
    document.querySelectorAll('[data-report]').forEach(btn=>{
      const active=btn.dataset.report===page;
      btn.setAttribute('aria-pressed',String(active));
      document.getElementById(btn.getAttribute('aria-controls')).hidden=!active;
    });
    if (page==='team') window.OPS_MODULE?.renderView?.('analytics');
    else renderAnalytics();
    const panel = document.getElementById(page==='team'?'manager-stats-panel':'finance-panel');
    StudioMotion.enter(panel,'.report-hero,.report-kpi,.team-list,#fin-charts-section');
  }

  function renderTrend(animate=true) {
    const mondayOffset=(new Date(Studio.day()).getUTCDay()+6)%7;
    const starts=Array.from({length:trend.weeks+1},(_,i)=>Studio.day(new Date(),-mondayOffset-(trend.weeks-i)*7));
    const weeks=starts.map((from,i)=>period(from,i===trend.weeks ? Studio.day() :
      Studio.day(new Date(),-mondayOffset-(trend.weeks-i)*7+6)));
    const chart = document.getElementById('fin-charts-section');
    const draw = motion => ReportUI.weekly(chart,trend,starts.slice(1),weeks,patch=>{
      Object.assign(trend,patch);
      if (patch.weeks) renderTrend();
      else draw(!('index' in patch));
    },motion);
    draw(animate);
  }

  function buildRecentActivity(from, to) {
    const events = [];
    const today = Studio.day();
    const fmtWhen = (iso) => {
      if (!iso) return L.text('Сегодня');
      const d = Studio.day(new Date(iso));
      if (d === today) return L.text('Сегодня');
      if (d === Studio.day(new Date(), -1)) return L.text('Вчера');
      return new Date(iso).toLocaleDateString(L.locale, { day: 'numeric', month: 'short' });
    };
    (state.orders || []).forEach((o) => {
      (o.payments || []).forEach((p) => {
        if (!p || !Number(p.amount)) return;
        const d = p.at ? Studio.day(new Date(p.at)) : today;
        events.push({
          ts: p.at ? Date.parse(p.at) : Date.now(),
          day: d,
          inPeriod: d >= from && d <= to,
          type: 'pay',
          orderId: o.id,
          title: o.carModel || L.text('Автомобиль'),
          sub: L.ui`${L.display(o.clientName) || L.text('Клиент')} · Оплата · ${fmtWhen(p.at)}`,
          amountText: `+${rub(p.amount)}`,
          metaText: '',
        });
      });
      const totalM = Studio.meters((Number(o.filmMeters) || 0) + (Number(o.filmWasteMeters) || 0));
      if (o.rollId && totalM > 0 && o.stage !== 'new') {
        const roll = getRoll(o.rollId);
        const at = o.completedAt || o.updatedAt || o.createdAt;
        const d = at ? Studio.day(new Date(at)) : today;
        const cost = Math.round(totalM * (Number(o.filmCostPerM) || Number(roll?.costPerM) || 4800));
        events.push({
          ts: (at ? Date.parse(at) : Date.now()) - 1000,
          day: d,
          inPeriod: d >= from && d <= to,
          type: 'film',
          orderId: o.id,
          title: o.carModel || L.text('Автомобиль'),
          sub: `${roll ? roll.brand : 'PPF'} · ${o.stage === 'inspect' ? L.text('Резерв') : L.text('Списано')} · ${fmtWhen(at)}`,
          amountText: L.ui`−${totalM} м`,
          metaText: rub(cost),
        });
      }
    });
    events.sort((a, b) => b.ts - a.ts);
    const inWin = events.filter((e) => e.inPeriod);
    return {
      items: (inWin.length ? inWin : events).slice(0, 6),
      fallbackAll: inWin.length === 0 && events.length > 0,
    };
  }

  function renderAnalytics() {
    const today = Studio.day();
    const { win, stat, prevStat, busyBays, rolls } = buildDailyReportData(finReportPeriod);
    const monthStat = finReportPeriod === 'month' ? stat : period(today.slice(0, 8) + '01', today);
    const due = state.orders.reduce((sum, o) => sum + Studio.due(o), 0);
    const marginPct = stat.sales ? Math.round((stat.profit / stat.sales) * 100) : 0;
    const taxPct = Math.max(0, Math.min(50, Number(cfg.taxPct) || 0));
    const planTarget = Number(cfg.planTarget) || 2500000;
    const planPct = Math.min(100, Math.round((monthStat.cash / Math.max(1, planTarget)) * 100));
    const deltaCash = prevStat.cash > 0 ? Math.round(((stat.cash - prevStat.cash) / prevStat.cash) * 100) : null;

    document.querySelectorAll('#fin-period-switch [data-fin-period]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.finPeriod === finReportPeriod);
      btn.setAttribute('aria-pressed',String(btn.dataset.finPeriod === finReportPeriod));
      btn.onclick = () => {
        if (finReportPeriod === btn.dataset.finPeriod) return;
        finReportPeriod = btn.dataset.finPeriod;
        renderAnalytics();
      };
    });

    const bentoTop = document.getElementById('fin-bento-top');
    if (bentoTop) {
      const freeBays = Math.max(0, BAYS.length - busyBays);
      const bayPct = Math.round((busyBays / Math.max(1, BAYS.length)) * 100);
      const bayRowsHtml = BAYS.map((b) => {
        const occ = state.orders.find((o) => +o.bayId === b.id && Studio.active(o));
        if (occ) {
          const pr = calcOrderProgress(occ);
          return `
            <button type="button" class="bento-bay-row" data-bento-order="${esc(occ.id)}">
              <span class="bento-bay-dot is-busy"></span>
              <span class="bento-bay-lbl">${esc(L.display(b.name))}</span>
              <span class="bento-bay-car">${esc(occ.carModel)}</span>
              <span class="bento-bay-step mono">${pr.done}/${pr.total}</span>
            </button>
          `;
        }
        return L.ui`
          <div class="bento-bay-row is-free">
            <span class="bento-bay-dot is-free"></span>
            <span class="bento-bay-lbl">${esc(L.display(b.name))}</span>
            <span class="bento-bay-car">Свободен</span>
            <span class="bento-bay-step">Готов</span>
          </div>
        `;
      }).join('');

      bentoTop.innerHTML=ReportUI.finance({stat,win,deltaCash,monthStat,planTarget,planPct,due,taxPct,marginPct,
        count:state.orders.length,open:bentoTop.querySelector('.report-settings')?.open});
      bentoTop.onclick=e=>{
        const detail=e.target.closest('[data-detail]')?.dataset.detail;
        if(!detail || !isOwnerMode()) return;
        if(detail==='all-due') showSummary(detail);
        else if(detail==='fin-masters') WorkUI.jump(detail);
        else {trend.metric=detail;trend.index=null;renderTrend();WorkUI.jump('fin-charts-section');}
      };
      const bayPanel=document.getElementById('fin-bays');
      bayPanel.innerHTML = L.ui`
          <div class="bento-head">
            <span class="bento-kicker">Загрузка боксов сейчас</span>
            <span class="bento-status-pill ${freeBays ? 'is-free' : 'is-full'}">${freeBays ? L.ui`Свободно: ${freeBays}` : L.text('Все боксы заняты')}</span>
          </div>
          <div class="bento-frac-row">
            <div class="bento-frac mono">${busyBays}<span class="bento-frac-dim"> / ${BAYS.length}</span></div>
            <span class="bento-frac-cap">боксов в работе · ${bayPct}%</span>
          </div>
          ${bayMeter(bayPct)}
          <div class="bento-bays-list">${bayRowsHtml}</div>
          <div class="bay-report-foot"><span>Активных машин</span>
            <strong>${state.orders.filter(o => Studio.accepted(o)&&!Studio.finished(o)).length}</strong>
            <span>Всего в базе ${state.orders.length}</span></div>`;

      bayPanel.querySelectorAll('[data-bento-order]').forEach((btn) => {
        btn.onclick = () => openOrderDrawer(btn.dataset.bentoOrder);
      });

      bentoTop.querySelector('#inp-plan-target').onchange = (e) => {
        const entered = Number(e.target.value) || 0;
        cfg.planTarget = Math.max(100000, L.base(entered) || 2500000);
        saveCfg(); saveStudioSettings();
        renderAnalytics();
      };
      bentoTop.querySelectorAll('[data-tax-preset]').forEach((btn) => {
        btn.onclick = () => {
          const prevTax = cfg.taxPct;
          cfg.taxPct = Number(btn.dataset.taxPreset) || 0;
          saveCfg(); saveStudioSettings();
          renderAll();
          toast(cfg.taxPct > 0 ? L.ui`Налог установлен: ${cfg.taxPct}%` : L.text('Учёт налога отключён (0%)'), () => {
            cfg.taxPct = prevTax;
            saveCfg(); saveStudioSettings();
            renderAll();
            toast(L.ui`Налог возвращён: ${prevTax}%`);
          });
        };
      });
      bentoTop.querySelector('#inp-tax-pct').onchange = (e) => {
        cfg.taxPct = Math.max(0, Math.min(50, Number(e.target.value) || 0));
        saveCfg(); saveStudioSettings();
        renderAll();
      };
    }

    const bentoMid = document.getElementById('fin-bento-mid');
    if (bentoMid) {
      const { items: activity, fallbackAll } = buildRecentActivity(win.from, win.to);
      const activityHtml = activity.length
        ? activity.map((ev) => `
            <button type="button" class="activity-row" data-act-order="${esc(ev.orderId)}">
              <span class="activity-ic ${ev.type === 'pay' ? 'is-pay' : 'is-film'}" aria-hidden="true">${ev.type === 'pay' ? L.sym : '−'}</span>
              <span class="activity-main">
                <strong>${esc(L.display(ev.title))}</strong>
                <span>${esc(L.display(ev.sub))}</span>
              </span>
              <span class="activity-amt mono ${ev.type === 'pay' ? 'is-pay' : 'is-film'}">
                <strong>${esc(ev.amountText)}</strong>
                ${ev.metaText ? `<em>${esc(ev.metaText)}</em>` : ''}
              </span>
            </button>
          `).join('')
        : L.ui('<div class="page-sub" style="padding:12px 0;">Пока нет операций по оплатам и расходу плёнки.</div>');

      bentoMid.innerHTML = L.ui`
        <div class="panel bento-card film-stock">${filmPanel(rolls)}</div>

        <div class="panel bento-card">
          <div class="bento-head">
            <span class="section-title" style="margin:0;">Последние операции</span>
            <span class="bento-date-pill">${fallbackAll ? L.text('Все записи') : esc(win.dateBadge)}</span>
          </div>
          <div class="activity-list">${activityHtml}</div>
        </div>
      `;

      const openRollsBtn = bentoMid.querySelector('#btn-bento-open-rolls');
      if (openRollsBtn) openRollsBtn.onclick = () => switchView('rolls');
      bentoMid.querySelectorAll('[data-film-id]').forEach(row => {
        row.onclick = () => {
          switchView('rolls');
          WorkUI.reset('stock');
          const card = Array.from(document.querySelectorAll('#rolls-grid [data-roll-id]'))
            .find(item => item.dataset.rollId === row.dataset.filmId);
          if (!card) return;
          card.focus({ preventScroll: true });
          card.scrollIntoView({ block: 'center', behavior: 'instant' });
        };
      });
      bentoMid.querySelectorAll('[data-act-order]').forEach((row) => {
        row.onclick = () => openOrderDrawer(row.dataset.actOrder);
      });
    }

    renderTrend();

    const groups = { 'Полиуретан PPF': 0, 'Полировка / Керамика': 0, 'Шумоизоляция / Тонировка': 0, 'Антихром / Прочее': 0 };
    state.orders.forEach((o) => {
      const txt = (o.services || []).join(' ').toLowerCase();
      if (txt.includes('ppf') || txt.includes('оклейк') || txt.includes('полиуретан')) groups['Полиуретан PPF'] += Number(o.price) || 0;
      else if (txt.includes('полиров') || txt.includes('керамик')) groups['Полировка / Керамика'] += Number(o.price) || 0;
      else if (txt.includes('шумоиз') || txt.includes('тониров')) groups['Шумоизоляция / Тонировка'] += Number(o.price) || 0;
      else groups['Антихром / Прочее'] += Number(o.price) || 0;
    });
    document.getElementById('fin-services-bars').innerHTML = ReportUI.services(groups);

    const {staff,unassigned} = ReportUI.detailerPay(state.orders,calcOrderEcon,esc);
    document.getElementById('fin-masters').hidden = !staff && !!unassigned;
    document.getElementById('fin-masters-bars').innerHTML = staff || L.ui('<p class="page-sub">Нет данных</p>');
    const pending = document.getElementById('fin-unassigned');
    pending.hidden = !unassigned;
    pending.innerHTML = unassigned;
    StudioMotion.play(document.getElementById('finance-panel'));
  }

  // ── Integrations View ────────────────────────────────────────────────────
  function renderIntegrations() {
    document.getElementById('ai-key').value = cfg.aiKey;
    document.getElementById('ai-model').value = cfg.aiModel;
    document.getElementById('cfg-brand').value = L.text(cfg.brand);
    document.getElementById('cfg-city').value = cfg.city;

    const aiB = document.getElementById('ai-badge');
    aiB.textContent = cfg.aiConnected ? cfg.aiModel : L.text('Не подключён');
    aiB.className = 'pill ' + (cfg.aiConnected ? 'pill-ok' : 'pill-vip');
  }

  function defaultBooking(bayId) {
    const ids = bayId ? [Number(bayId)] : BAYS.map(b=>b.id);
    const start = Math.ceil(Studio.nowMinutes()/30)*30;
    for (let offset=0;offset<=1;offset++) {
      const day = Studio.day(new Date(),offset);
      const slot = Studio.firstSlot(state.orders, ids, day, offset ? 540 : start);
      if (slot) return slot;
    }
    // With no available time the picker displays the conflict and allows a different date.
    return {day:Studio.day(new Date(),1), start:540, end:660};
  }

  function bookingFields(booking, bayId, editing=false) {
    return L.ui`<div class="booking-fields">
      ${slotFields(booking)}
      <input type="hidden" name="bayId" ${editing ? 'id="dr-bay"' : ''} value="${esc(bayId || '')}">
      <div class="bay-options" role="group" aria-label="Выберите бокс">
        ${BAYS.map(b=>`<button type="button" class="bay-choice" data-bay-choice="${b.id}">
          <strong>${esc(L.display(b.name))}</strong><small>${esc(L.display(b.spec))}</small><span></span></button>`).join('')}
      </div>
      <div class="booking-result">
        <span role="status"></span><button type="button" class="unbook">Без бокса</button>
      </div>
    </div>`;
  }

  // The same slot and conflict rules are used for intake and for changes to a booking.
  function bindBooking(root, order) {
    const box = root.querySelector('.booking-fields');
    const chosen = box.querySelector('[name=bayId]');
    const unset = box.querySelector('.unbook');
    const buttons = box.querySelectorAll('[data-bay-choice]');
    const note = box.querySelector('[role=status]');
    const submit = root.querySelector('[data-save-booking],#save-order');
    const update = () => {
      const slot = readSlot(box);
      const selection = Number(chosen.value);
      let problem = '';
      for (const button of buttons) {
        const bayId = Number(button.dataset.bayChoice);
        const error = Studio.bookingError({id:order?.id, stage:'inspect', bayId, slot, spanDays:order?.spanDays},state.orders);
        button.disabled = Boolean(error);
        const active = selection === bayId;
        if (active) problem = error;
        button.setAttribute('aria-pressed',String(active));
        button.querySelector('span').textContent = error ? (error.includes('занят') ? L.text('Занят') : L.text('Проверьте время')) : active ? L.text('✓ Выбран') : L.text('Свободен');
      }
      const invalid = buttons[0].disabled && !selection && Studio.bookingError({id:order?.id,stage:'inspect',bayId:1,slot,spanDays:order?.spanDays},state.orders);
      const allBusy = [...buttons].every(button=>button.disabled);
      note.textContent = L.error(problem) || (selection ? L.text('Бокс ') + selection + ' · ' + Studio.clock(slot.start) + '–' + Studio.clock(slot.end)
        : invalid && !invalid.includes('занят') ? L.error(invalid) : allBusy ? L.text('Все боксы заняты. Измените время.') : L.text('Бокс не выбран'));
      note.classList.toggle('booking-error', Boolean(problem || (!selection && allBusy)));
      unset.hidden = !selection;
      submit.disabled = Boolean(problem);
      if (!order) {
        submit.textContent = selection ? L.text('Создать заказ и записать') : isMasterMode() ? L.text('Принять авто') : L.text('Создать заказ');
        const bookingSummary = root.querySelector('.intake-time');
        bookingSummary.hidden = !selection || !!problem || !slot.day;
        bookingSummary.textContent = bookingSummary.hidden ? '' : fmtShortRuDay(slot.day) + ' · ' + note.textContent;
        root.querySelector('.when-label').textContent = selection ? L.text('Бокс ') + selection + ' · ' + Studio.clock(slot.start) + '–' + Studio.clock(slot.end) : L.text('Записать в бокс');
      } else {
        submit.textContent = !selection && order.bayId ? L.text('Снять запись') : !order.bayId ? L.text('Записать в бокс') : L.text('Сохранить запись');
        submit.disabled ||= !selection && !order.bayId;
      }
    };
    for (const button of buttons) button.onclick=()=>{chosen.value=button.dataset.bayChoice;update()};
    unset.onclick=()=>{chosen.value='';update()};
    box.querySelectorAll('.slot-fields input').forEach(field=>field.oninput=field.onchange=update);
    update();
  }

  function openNewOrderModal(preselectBay,booking=defaultBooking(preselectBay),estimate=null) {
    const masterMode = isMasterMode();
    newOrderPhotoData = null;
    const modal = document.querySelector('#new-order-modal .modal');
    if (!modal) return;
    const fromCalc = Boolean(estimate);
    const payout = fromCalc ? quoteCosts.masterPct : 30;
    const supplies = fromCalc ? quoteCosts.consumablesCost : 6000;
    const rollOpts = L.ui('<option value="">Без плёнки (полировка / шумка)</option>') +
      (state.rolls || []).map((r) => {
        const u = getRollUsage(r.id);
        const lbl = !isOwnerMode() ? L.ui`${L.display(r.name)} (остаток ${u.left} м)` : L.ui`${L.display(r.name)}: ${rub(r.costPerM)}/м (ост. ${u.left} м)`;
        return `<option value="${esc(r.id)}">${esc(lbl)}</option>`;
      }).join('');

    modal.innerHTML = L.ui`
      <div class="drawer-head">
        <h2 class="page-title">${masterMode ? L.text('Принять авто') : L.text('Новый заказ')}</h2>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-close-new-modal">Закрыть</button>
      </div>
      <form id="new-order-form">
        <div class="intake-time" hidden></div>
        <div class="intake-pair">
          <label class="field">Автомобиль *<input name="carModel" class="input" required pattern=".*\\S.*" placeholder="BMW X5" /></label>
          <label class="field">Госномер<input name="carPlate" class="input" placeholder="М 777 КР 123" /></label>
        </div>
        <div class="intake-pair">
          <label class="field">Клиент${masterMode?'':' *'}<input name="clientName" class="input" ${masterMode?'':'required'} pattern=".*\\S.*" placeholder="Дмитрий" /></label>
          ${masterMode ? '<input type="hidden" name="clientPhone" value="">' : L.ui('<label class="field">Телефон<input name="clientPhone" type="tel" class="input" placeholder="+7 999 000 00 00"></label>')}
        </div>
        <div class="intake-services">
          <div class="services-head">
            <label for="new-order-services">Услуги</label>
            <select class="input" name="vehicleClass" aria-label="Класс автомобиля">
              ${CALC_CLASSES.map(c=>`<option value="${c.id}">${esc(L.display(c.label))}</option>`).join('')}
            </select>
          </div>
          <div class="tag-row" id="quick-svc-chips">
            ${CALC_SERVICES.map((s,i) => `<button type="button" class="btn btn-ghost btn-sm" data-qsvc="${s.id}" aria-pressed="false">${esc(L.display(serviceChips[i]))}</button>`).join('')}
          </div>
          <input name="services" id="new-order-services" class="input" placeholder="Другие услуги через запятую" />
        </div>
        <div class="intake-pair intake-prices">
          ${masterMode ? '<input name="price" type="hidden" value="0">' :
          L.ui('<label class="field">Стоимость, ₽<input name="price" class="input" type="number" step="0.01" inputmode="decimal" min="0" placeholder="0"></label>')}
          <label class="field">Плёнка, м<input name="filmMeters" class="input" type="number" inputmode="decimal" step="0.1" value="0" min="0"></label>
        </div>
        <label class="field" id="intake-roll">Рулон плёнки<select name="rollId" class="input">${rollOpts}</select></label>
        <div id="order-margin"></div>
        <button type="button" id="auto-estimate" hidden>Вернуть расчёт по услугам</button>
        <details class="intake-more" ${preselectBay ? 'open' : ''}>
          <summary><span class="when-label">Записать в бокс</span></summary>
          ${bookingFields(booking,preselectBay)}
        </details>
        <details class="intake-more">
          <summary>${masterMode ? L.text('Фото и материалы') : L.text('Мастер, материалы и заметки')}</summary>
          ${masterMode ? L.ui`<input type="hidden" name="masterName" value="${esc(activeMasterName)}">
            <label class="field"><span id="new-photo-label">Фото до работ</span>
            <input type="file" accept="image/*" capture="environment" id="new-order-photo"></label>` :
            L.ui`<label class="field">Мастер<select name="masterName" class="input">
              <option value="Не назначен">Не назначен</option>
              ${MASTERS_LIST.map(m=>`<option value="${esc(m)}">${esc(L.staffName(m))}</option>`).join('')}
            </select></label>`}
          ${isOwnerMode() ? L.ui`<div class="intake-pair">
            <label class="field">Мастер (%)<input type="number" name="masterPct" class="input" value="${payout}" min="0" max="100" step="0.1"></label>
            <label class="field">Расходники, ₽<input type="number" name="supplies" class="input" value="${L.input(supplies)}" min="0" step="0.01"></label>
          </div>` : ''}
          <label class="field">Заметка<input name="notes" class="input" placeholder="Пожелания клиента"></label>
        </details>
        <div class="intake-submit"><button type="submit" class="btn btn-primary" id="save-order">Создать заказ</button></div>
      </form>
    `;

    modal.querySelector('#btn-close-new-modal').onclick = closeNewOrderModal;

    const form = modal.querySelector('#new-order-form');
    const fields = form.elements;
    fields.carModel.value = estimate?.car || '';
    fields.clientName.value = estimate?.client || '';
    fields.vehicleClass.value = estimate?.classId || 'sedan';
    const chips = [...form.querySelectorAll('[data-qsvc]')];
    const chosen = new Set(estimate?.picked.map(s=>s.id) || []);
    const reset = form.querySelector('#auto-estimate');
    let manualPrice = false, manualFilm = false, manualRoll = false;
    const breakdown = form.querySelector('#order-margin');
    function previewCosts() {
      const meters = Number(fields.filmMeters.value) || 0;
      const roll = getRoll(fields.rollId.value);
      form.querySelector('#intake-roll').hidden = !meters && !roll;
      reset.hidden = !(manualPrice || manualFilm || manualRoll) || !chosen.size;
      if (!isOwnerMode()) return;
      const econ = calcOrderEcon({
        price:L.base(fields.price.value), filmMeters:meters, filmCostPerM:roll?.costPerM || 4800,
        consumablesCost:L.base(fields.supplies.value), masterPct:fields.masterPct.value
      });
      const open = breakdown.querySelector('details')?.open;
      breakdown.innerHTML = econ.price ? L.ui`<details class="cost-fold" ${open?'open':''}>
        <summary><span data-cost="margin">Маржа</span><strong>${StudioMotion.figure(econ.profit,'money','intakeMargin')} · ${econ.marginPct}%</strong></summary>
        ${costLines(econ)}</details>` : '';
      StudioMotion.play(breakdown);
    }
    function chooseRoll() {
      if (!manualRoll) fields.rollId.value = suggestedRoll(Number(fields.filmMeters.value))?.id || '';
    }
    function updateQuote() {
      const cl = CALC_CLASSES.find(c=>c.id === fields.vehicleClass.value);
      const q = Studio.quote(CALC_SERVICES.filter(s=>chosen.has(s.id)),cl.mult);
      if (!manualPrice && !masterMode) fields.price.value = q.picked.length ? L.input(q.total) : '';
      if (!manualFilm) fields.filmMeters.value = q.meters;
      chips.forEach(chip=>chip.setAttribute('aria-pressed',String(chosen.has(chip.dataset.qsvc))));
      chooseRoll();
      previewCosts();
    }
    chips.forEach(chip=>chip.onclick=()=>{
      const key = chip.dataset.qsvc;
      if (chosen.has(key)) chosen.delete(key); else chosen.add(key);
      updateQuote();
    });
    fields.vehicleClass.onchange=updateQuote;
    fields.price.oninput=()=>{manualPrice=true;previewCosts()};
    fields.filmMeters.oninput=()=>{manualFilm=true;chooseRoll();previewCosts()};
    fields.rollId.onchange=()=>{manualRoll=true;previewCosts()};
    if (fields.masterPct) fields.masterPct.oninput=fields.supplies.oninput=previewCosts;
    reset.onclick=()=>{manualPrice=false;manualFilm=false;manualRoll=false;updateQuote()};
    updateQuote();

    const photoInput = modal.querySelector('#new-order-photo');
    if (photoInput) {
      photoInput.onchange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const scale = Math.min(1, 640 / img.width);
            const c = document.createElement('canvas');
            c.width = Math.round(img.width * scale);
            c.height = Math.round(img.height * scale);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            newOrderPhotoData = c.toDataURL('image/jpeg', 0.78);
            const lbl = modal.querySelector('#new-photo-label');
            if (lbl) lbl.textContent = L.text('✅ Фото прикреплено');
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      };
    }

    form.onsubmit=event=>handleNewOrderSubmit(event,chosen,fromCalc);
    bindBooking(form);
    modal.scrollTop = 0;
    document.getElementById('new-order-modal').classList.add('open');
  }

  function handleNewOrderSubmit(e,chosen,fromCalc) {
    e.preventDefault();
    const masterMode = isMasterMode();
    const fd = new FormData(e.target);
    const bayId = fd.get('bayId') ? Number(fd.get('bayId')) : null;
    const rollId = String(fd.get('rollId') || '').trim();
    const rollObj = getRoll(rollId);
    const meters = Number(fd.get('filmMeters')) || 0;
    const extra = String(fd.get('services') || '').split(',').map(s=>s.trim()).filter(Boolean);
    const svcs = [...new Set([...CALC_SERVICES.filter(s=>chosen.has(s.id)).map(s=>s.title),...extra])];
    const assignedMaster = masterMode ? activeMasterName : String(fd.get('masterName') || 'Не назначен').trim();
    const newOrder = {
      id: 'RD-'+CrmSync.uid(),
      carModel: String(fd.get('carModel') || '').trim(),
      carPlate: String(fd.get('carPlate') || '').trim(),
      carColor: 'Уточнить при приёмке',
      carImage: newOrderPhotoData || '',
      clientName: String(fd.get('clientName') || '').trim() || (masterMode ? 'Клиент (приёмка мастера)' : L.text('Клиент')),
      clientPhone: masterMode ? '' : String(fd.get('clientPhone') || '').trim(),
      services: svcs.length ? svcs : ['Приёмка / уточнить услуги'],
      stage:bayId?(readSlot(e.target).day>Studio.day()||readSlot(e.target).start>Studio.nowMinutes()?'inspect':'work'):(masterMode?'inspect':'new'),
      slot:bayId?readSlot(e.target):null,
      bayId,
      masterName: assignedMaster,
      price: masterMode ? 0 : L.base(fd.get('price')),
      prepayment: 0,
      rollId,
      filmMeters: meters,
      filmWasteMeters: 0,
      filmCostPerM: rollObj ? rollObj.costPerM : 4800,
      consumablesCost: isOwnerMode() ? L.base(fd.get('supplies')) : 0,
      masterPct: isOwnerMode() ? Number(fd.get('masterPct')) : 30,
      dueDate: 'Уточнить',
      source: masterMode ? 'Мастер (веб)' : fromCalc ? 'Калькулятор КП' : 'CRM',
      bitrixId: '',
      notes: String(fd.get('notes') || '').trim(),
      defects: {},
      checklist: DEFAULT_CHECKLIST.map((item, idx) => ({ ...item, done: idx === 0 && Boolean(bayId) })),
      photos: newOrderPhotoData ? [{ tag: 'До', src: newOrderPhotoData }] : [],
    };
    if(!rollId&&meters>0&&newOrder.stage!=='new'){toast(L.text('Выберите рулон или укажите нулевой расход'));return}
    if(!requireValid(newOrder))return;
    state.orders.unshift(newOrder);
    const accepted=saveState();
    closeNewOrderModal();
    renderAll();
    openOrderDrawer(newOrder.id);
    accepted.then(ok=>{
      if (ok && activeOrderId === newOrder.id) toast(bayId ? L.text('Заказ создан · Бокс ') + bayId : L.text('Заказ создан'));
    });
  }

  function closeNewOrderModal() {
    document.getElementById('new-order-modal').classList.remove('open');
  }

  function switchView(viewId) {
    if(viewId==='analytics' && !isOwnerMode()) return;
    if(isManagerMode()&&viewId!=='inbox')viewId='inbox';
    if(viewId==='orders')selectBoard();
    else {
      document.getElementById('top-quick-search').value = '';
      if(viewId==='pipeline') { selectBoard('home'); renderKpis(); }
    }
    if (activeView === 'schedule' && viewId !== 'schedule') stopPlannerPlayback();
    activeView = viewId;
    document.body.dataset.activeView = viewId;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const target = document.getElementById('view-' + viewId);
    if (target) target.classList.add('active');
    document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.view === viewId));
    const tabViews = new Set(['pipeline', 'inbox', 'orders', 'analytics']);
    document.querySelectorAll('.mob-tab[data-mob-view]').forEach((t) => t.classList.toggle('active', t.dataset.mobView === viewId));
    const moreTab = document.getElementById('mob-tab-more');
    if (moreTab) moreTab.classList.toggle('active', !tabViews.has(viewId));
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-scrim')?.classList.remove('open');
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (viewId === 'schedule') renderBaySchedule();
    if (viewId === 'rolls') renderRolls();
    if (viewId === 'analytics' && !document.getElementById('finance-panel').hidden) renderAnalytics();
    if (viewId === 'calc') renderCalculator();
    if (viewId === 'clients') renderClients();
    if (viewId === 'integrations') renderIntegrations();
    window.OPS_MODULE?.renderView?.(viewId);
    StudioMotion.enter(target,'.desk-kpi,.desk-panel,.job-row,.ov-plot,.loyalty-shell .kpi-card,.slot-date,.bay-day,.roll-card,.client-card,.svc-item,.report-hero,.report-kpi,#fin-charts-section,.team-list,.chat-item,.int-grid>.panel,.security-grid>.panel');
  }

  function renderAll() {
    renderBrand();
    renderRoleUi();
    renderBayStrip();
    renderKpis();
    renderMasterFilter();
    renderKanban();
    renderRolls();
    renderClients();
    renderCalculator();
    if (activeView==='analytics' && !document.getElementById('finance-panel').hidden) renderAnalytics();
    renderIntegrations();
  }

  async function loadChannels(){
    try{
      const data=await (await fetch('/api/config',{cache:'no-store'})).json();
      if(data.tgServerMode){
        cfg.tgServerMode=true;
        if(!cfg.tgChat)cfg.tgChat=data.tgChat||'';
        cfg.tgConnected=!!cfg.tgChat;
      }
    }catch{}
  }

  function init() {
    initFairleadChrome();
    initOverview();
    ensureDynamicContainers();
    WorkUI.init();
    let calendarDay=Studio.day();
    setInterval(()=>{
      const latest=Studio.day();
      if(latest!==calendarDay){calendarDay=latest;renderKpis();renderClients();renderBaySchedule()}
      if (activeView === 'schedule' && scheduleMode === '0' && !document.hidden) renderDailySlots();
      if (activeView === 'pipeline' && !document.hidden && !document.querySelector('#summary-dialog[open]')) {
        if (occupancyKey() !== lastOccupancy) { renderBayStrip(); renderKpis(); }
      }
    },60000);
    document.body.dataset.activeView = activeView;
    renderAll();
    StudioMotion.enter(document.querySelector('.view.active'),'.desk-kpi,.desk-panel,.job-row');
    loadChannels();

    const toggleMobileSidebar = (force) => {
      const sb = document.getElementById('sidebar');
      const sc = document.getElementById('sidebar-scrim');
      const willOpen = typeof force === 'boolean' ? force : !sb.classList.contains('open');
      sb.classList.toggle('open', willOpen);
      sc?.classList.toggle('open', willOpen);
    };

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.onclick = () => switchView(btn.dataset.view);
    });
    document.querySelectorAll('.mob-tab[data-mob-view]').forEach((btn) => {
      btn.onclick = () => switchView(btn.dataset.mobView);
    });
    document.querySelectorAll('[data-report]').forEach(btn=>btn.onclick=()=>{
      if (btn.getAttribute('aria-pressed')!=='true') selectReport(btn.dataset.report);
    });
    const moreBtn = document.getElementById('mob-tab-more');
    if (moreBtn) moreBtn.onclick = () => toggleMobileSidebar();
    const scrim = document.getElementById('sidebar-scrim');
    if (scrim) scrim.onclick = () => toggleMobileSidebar(false);

    document.getElementById('home-actions').onclick = event => {
      const action = event.target.closest('[data-home]')?.dataset.home;
      if (action === 'create') openNewOrderModal();
      if (action === 'schedule') { scheduleMode = StudioDesk.dayMode(); switchView('schedule'); }
      if (action === 'calc') switchView('calc');
    };
    document.getElementById('day-toggle').onclick = event => {
      const pick = event.target.closest('[data-day]');
      if (!pick) return;
      scheduleMode = pick.dataset.day;
      if (scheduleMode !== 'plan') stopPlannerPlayback();
      renderBaySchedule();
    };
    document.getElementById('schedule-bays').onclick = () => showSummary('bays');
    const layouts = document.querySelectorAll('[data-layout-pick]');
    layouts.forEach(btn => btn.onclick = () => {
      document.getElementById('view-orders').dataset.layout = btn.dataset.layoutPick;
      layouts.forEach(b => {
        b.classList.toggle('is-active', b === btn);
        b.setAttribute('aria-pressed',String(b === btn));
      });
    });
    document.getElementById('studio-home').onclick = () => {
      switchView('pipeline');
      for (const id of ['kanban-board', 'stage-pills', 'bay-strip']) {
        document.getElementById(id)?.scrollTo({ left: 0, behavior: 'instant' });
      }
    };
    document.getElementById('btn-mobile-menu').onclick = () => toggleMobileSidebar();

    const jumpKpBtn = document.getElementById('btn-calc-jump-kp');
    if (jumpKpBtn && 'IntersectionObserver' in window) {
      const shortcut = document.getElementById('calc-sticky-bar');
      new IntersectionObserver(([entry]) => {
        shortcut.classList.toggle('totals-visible', entry.isIntersecting);
      }, {rootMargin:'0px 0px -90px 0px'}).observe(document.getElementById('calc-total-price'));
    }
    if (jumpKpBtn) {
      jumpKpBtn.onclick = () => {
        document.getElementById('calc-summary-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    }

    document.getElementById('order-drawer').addEventListener('click', event => {
      const button = event.target.closest('[data-dj],[data-section-link]');
      if (button) showOrderSection(event.currentTarget, button.dataset.dj || button.dataset.sectionLink);
    });

    // motionin.design subtle cursor-reactive titanium spotlight (desktop pointer devices)
    if (window.matchMedia('(hover: hover)').matches) {
      document.addEventListener('pointermove', (e) => {
        const card = e.target.closest?.('.order-card, .bay-capsule, .panel, .kpi-card');
        if (!card) return;
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - r.left}px`);
        card.style.setProperty('--my', `${e.clientY - r.top}px`);
      }, { passive: true });
    }

    // Role switcher (Владелец / Менеджер / Мастер): strictly disabled when logged in as staff!
    document.getElementById('role-owner').onclick = () => { if (isRoleSwitchLocked()) return; currentRole = 'owner'; renderAll(); toast(L.text('Режим: Владелец студии')); };
    const roleMgrBtn = document.getElementById('role-manager');
    if (roleMgrBtn) {
      roleMgrBtn.onclick = () => {
        if (isRoleSwitchLocked()) return;
        currentRole = 'manager';
        renderAll();
        toast(L.text('Режим менеджера: без маржи, ключей API, удаления и выгрузки базы'));
      };
    }
    const mgrSelect = document.getElementById('active-manager-select');
    if (mgrSelect) {
      mgrSelect.value = activeManagerId;
      mgrSelect.onchange = (e) => {
        if (isRoleSwitchLocked()) return;
        activeManagerId = e.target.value;
        try { localStorage.setItem('rd_tuning_manager_id', activeManagerId); } catch {}
        renderAll();
      };
    }
    document.getElementById('role-master').onclick = () => { if (isRoleSwitchLocked()) return; currentRole = 'master'; renderAll(); toast(L.ui`Режим мастера (${L.staffName(activeMasterName)}): цены закупки и телефоны скрыты`); };
    document.getElementById('active-master-select').value = activeMasterName;
    document.getElementById('active-master-select').onchange = (e) => {
      if (masterNameLocked || isRoleSwitchLocked()) return;
      activeMasterName = e.target.value;
      try { localStorage.setItem('rd_tuning_master_name', activeMasterName); } catch {}
      renderAll();
    };

    const btnMasterLinks = document.getElementById('btn-master-links');
    if (btnMasterLinks) btnMasterLinks.onclick = openMasterLinksModal;
    const btnIntML = document.getElementById('btn-int-master-links');
    if (btnIntML) btnIntML.onclick = openMasterLinksModal;
    const btnExportCsv = document.getElementById('btn-export-csv');
    if (btnExportCsv) btnExportCsv.onclick = exportOrdersCsv;

    // Search & filter
    document.getElementById('order-search').oninput = () => {
      mobileStageFilter = 'all';
      renderKanban();
    };
    document.getElementById('master-filter').onchange = renderKanban;

    // New roll modal
    const btnAddRoll = document.getElementById('btn-add-roll');
    if (btnAddRoll) btnAddRoll.onclick = () => document.getElementById('new-roll-modal').classList.add('open');
    const closeRoll = () => document.getElementById('new-roll-modal').classList.remove('open');
    const c1 = document.getElementById('btn-close-roll-modal');
    const c2 = document.getElementById('btn-cancel-roll-modal');
    if (c1) c1.onclick = closeRoll;
    if (c2) c2.onclick = closeRoll;
    const rollForm = document.getElementById('new-roll-form');
    if (rollForm) {
      rollForm.onsubmit = (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const name = String(fd.get('name') || '').trim();
        state.rolls.push({
          id: 'roll-'+CrmSync.uid(),
          name,
          brand: name.split(/\s+/)[0] || 'PPF',
          costPerM: L.base(fd.get('costPerM')) || 4500,
          totalM: Number(fd.get('totalM')) || 15,
          baseUsedM: 0,
        });
        const accepted=saveState();
        closeRoll();
        rollForm.reset();
        renderAll();
        accepted.then(ok=>{if(ok)toast(L.text('Рулон добавлен на склад'))});
      };
    }

    // New order modal
    document.getElementById('btn-new-order').onclick = () => {
      if (activeView === 'calc' && calcSelected.size) document.getElementById('btn-calc-to-order').click();
      else openNewOrderModal();
    };

    // Bitrix24 buttons
    const b24SimBtn = document.getElementById('btn-sim-b24-lead');
    if (b24SimBtn) b24SimBtn.onclick = simulateBitrixPull;
    const b24ConnBtn = document.getElementById('btn-b24-connect');
    if (b24ConnBtn) b24ConnBtn.onclick = connectBitrix24;
    const b24DemoBtn = document.getElementById('btn-b24-demo-pull');
    if (b24DemoBtn) b24DemoBtn.onclick = () => { simulateBitrixPull(); switchView('orders'); };

    ['btn-daily-tg-top', 'btn-daily-tg-side', 'btn-daily-tg-fin'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.onclick = triggerDailyReport;
    });

    ['calc-car-name', 'calc-client-name'].forEach((id) => { document.getElementById(id).oninput = renderCalculator; });
    document.getElementById('btn-calc-copy').onclick = async () => { await copyToClipboard(document.getElementById('calc-kp-text').textContent); toast(L.text('КП скопировано')); };
    document.getElementById('btn-calc-to-order').onclick = () => {
      const quote = selectedQuote();
      if (!quote.picked.length) return;
      openNewOrderModal(null,defaultBooking(),{
        ...quote, classId:calcClassId, car:document.getElementById('calc-car-name').value.trim(),
        client:document.getElementById('calc-client-name').value.trim(),
      });
    };

    document.getElementById('btn-ai-test').onclick = async () => {
      cfg.aiKey = document.getElementById('ai-key').value.trim();
      cfg.aiModel = document.getElementById('ai-model').value;
      if (!cfg.aiKey) { toast(L.text('Введите Gemini API Key')); return; }
      const out = document.getElementById('ai-test-out');
      out.style.display = 'block';
      out.textContent = L.text('Проверяем подключение...');
      const txt = await callGemini(L.ui`Поздоровайся в 1 предложении как AI-ассистент студии "${L.text(cfg.brand)}".`, '');
      if (txt) { cfg.aiConnected = true; saveCfg(); out.textContent = txt; renderAll(); toast(L.text('Gemini AI подключён')); }
      else out.textContent = L.text('Не удалось получить ответ. Проверьте ключ.');
    };

    const copyBrandUrl = async () => {
      const u = new URL(window.location.href);
      u.searchParams.set('lang',L.lang);
      u.searchParams.set('cur',L.cur);
      u.searchParams.delete('track');
      u.searchParams.set('brand', cfg.brand);
      u.searchParams.set('city', cfg.city);
      await copyToClipboard(u.toString());
      toast(L.ui`Ссылка для «${L.text(cfg.brand)}» скопирована`);
    };
    document.getElementById('btn-save-brand').onclick = () => {
      const name = document.getElementById('cfg-brand').value.trim();
      if (name !== L.text(cfg.brand)) cfg.brand = studioName(name);
      cfg.city = document.getElementById('cfg-city').value.trim() || '';
      saveCfg();renderAll();
      saveStudioSettings()?.then(ok=>{if(ok)toast(L.text('Сохранено: ')+cfg.brand)});
    };
    document.getElementById('btn-copy-brand-url').onclick = copyBrandUrl;
    document.getElementById('btn-share-brand').onclick = copyBrandUrl;

    document.getElementById('order-drawer-backdrop').onclick = (e) => { if (e.target.id === 'order-drawer-backdrop') closeOrderDrawer(); };
    document.getElementById('new-order-modal').onclick = (e) => { if (e.target.id === 'new-order-modal') closeNewOrderModal(); };
    document.getElementById('tracker-modal').onclick = (e) => { if (e.target.id === 'tracker-modal') document.getElementById('tracker-modal').classList.remove('open'); };

    let trackId=new URLSearchParams(location.search).get('track');
    const isReportLink=()=>['#finances','#team-stats'].includes(location.hash);
    let reportLink=isReportLink() && !trackId;
    window.addEventListener('hashchange',()=>{
      if (!isReportLink() || !isOwnerMode()) return;
      if (activeView!=='analytics') switchView('analytics');
      selectReport(location.hash==='#team-stats'?'team':'finance');
    });

    // Bridge for ops-module.js (Avito/MAX/WABA chats, Megafon VATS, Loyalty, Security)
    window.CRM_BRIDGE = {
      getRole: () => currentRole,
      setRole: (role, opts = {}) => {
        if (!['owner', 'manager', 'master'].includes(role)) return;
        currentRole = role;
        if (opts.managerId) {
          activeManagerId = opts.managerId;
          try { localStorage.setItem('rd_tuning_manager_id', activeManagerId); } catch {}
        }
        if (opts.masterName) {
          activeMasterName = opts.masterName;
          try { localStorage.setItem('rd_tuning_master_name', activeMasterName); } catch {}
        }
        renderAll();
      },
      getActiveManagerId: () => activeManagerId,
      setActiveManagerId: (id) => {
        activeManagerId = id;
        try { localStorage.setItem('rd_tuning_manager_id', activeManagerId); } catch {}
        renderAll();
      },
      getActiveView: () => activeView,
      getBrand: () => cfg.brand,
      getOrders: () => state.orders,
      displayNumber,
      getState: () => state,
      getStages: () => STAGES,
      getBays: () => BAYS,
      getMasters: () => MASTERS_LIST,
      getCalcKpText: () => document.getElementById('calc-kp-text')?.textContent || '',
      rollForQuote: meters=>suggestedRoll(meters)?.id || '',
      getCalcCatalog: () => ({ classes: CALC_CLASSES, services: CALC_SERVICES }),
      updateOrderFromChat: (orderId, patch = {}) => {
        const target = state.orders.find((x) => x.id === orderId);
        if (!target) return null;
        if (patch.carModel != null) target.carModel = String(patch.carModel).trim() || target.carModel;
        if (patch.stage && STAGES.some((s) => s.id === patch.stage)) target.stage = patch.stage;
        if ('bayId' in patch) target.bayId = patch.bayId ? Number(patch.bayId) : null;
        if (patch.masterName != null) target.masterName = String(patch.masterName);
        if (patch.price != null) target.price = Math.max(0, Number(patch.price) || 0);
        if (Array.isArray(patch.services) && patch.services.length) target.services = patch.services;
        // A quote can estimate a new lead's film, but never replace a manual entry or actual usage.
        if (target.stage==='new' && patch.filmMeters>0 && !target.filmMeters && !target.rollId) {
          target.filmMeters=patch.filmMeters;
          target.rollId=suggestedRoll(patch.filmMeters)?.id || '';
        }
        if (patch.dueDate != null) target.dueDate = String(patch.dueDate);
        if (patch.notes != null) target.notes = String(patch.notes);
        const saved=saveState();
        renderAll();
        return saved;
      },
      setSessionLock: (locked) => {
        sessionRoleLocked = Boolean(locked);
        renderRoleUi();
      },
      getMaster:()=>activeMasterName,
      setTeam(staff,demo){
        if(demo){cfg.aiConnected=false;cfg.b24Connected=false;cfg.tgConnected=false;cfg.tgServerMode=false;cfg.tgToken='';cfg.b24Webhook='';cfg.aiKey=''}else{
          MASTERS_LIST.splice(0,MASTERS_LIST.length,...staff.filter(s=>s.role==='master'&&s.active).map(s=>s.name));
        }
      },
      editing:()=>!!activeOrderId||!!document.querySelector('.modal-backdrop.open, #new-order-modal.open, #new-roll-modal.open')||
        !!document.activeElement?.matches('input,textarea,select'),
      clearState(){
        state={orders:[],clients:[],rolls:[],settings:[]};
        if(activeOrderId)closeOrderDrawer();
        renderAll();
      },
      applyServerCrmState(srv,force){
        for(const kind of Studio.keys){
          const existing=new Map(state[kind].map(row=>[row.id,row]));
          state[kind]=(srv[kind]||[]).map(row=>{
            const target=existing.get(row.id);
            if(!target)return row;
            for(const k of Object.keys(target))if(!(k in row))delete target[k];
            return Object.assign(target,row);
          });
        }
        const options=state.settings[0];
        if(options){
          cfg.brand = studioName(initUrlParams.get('brand') || options.brand);
          cfg.city=initUrlParams.get('city')||options.city||'';
          cfg.planTarget=Number(options.planTarget)||2500000;
          cfg.taxPct=Number(options.taxPct)||0;
        }
        renderAll();
        if(reportLink){
          reportLink=false;
          if(isOwnerMode() && activeView==='pipeline'){
            switchView('analytics');
            if(location.hash==='#team-stats')selectReport('team');
          }
        }
        if(trackId){const tracked=state.orders.find(o=>o.id===trackId);if(tracked)openTrackerModal(tracked);trackId=null}
        if(activeOrderId){
          const current=state.orders.find(o=>o.id===activeOrderId);
          if(!current)closeOrderDrawer();
          else if(force||!document.activeElement?.matches('input,textarea,select'))renderOrderDrawer(current);
        }
      },
      toast,
      rub,
      esc,
      copyToClipboard,
      openOrderDrawer,
      switchView,
      renderAll,
      renderBrand,
      createOrderFromChannel: ({ id, carModel, clientName, clientPhone, services, price, source, notes }) => {
        const order = {
          id: id || ('RD-'+CrmSync.uid()),
          carModel: String(carModel || L.text('Новый автомобиль')).trim(),
          carPlate: source || L.text('Заявка'),
          carColor: 'Уточнить при приёмке',
          carImage: '',
          clientName: String(clientName || L.text('Клиент')).trim(),
          clientPhone: String(clientPhone || '').trim(),
          services: Array.isArray(services) && services.length ? services : [L.text('Уточнить услуги')],
          stage: 'new',
          bayId: null,
          masterName: 'Не назначен',
          price: Number(price) || 0,
          prepayment: 0,
          bonusRedeemed: 0,
          rollId: '',
          filmMeters: 0,
          filmWasteMeters: 0,
          filmCostPerM: 4800,
          consumablesCost: 0,
          masterPct: 28,
          dueDate: 'Согласовать дату',
          source: source || 'CRM',
          bitrixId: '',
          notes: String(notes || '').trim(),
          defects: {},
        };
        state.orders.unshift(order);
        saveState();

        renderAll();
        return order;
      },
    };
  }

  document.addEventListener('DOMContentLoaded', init);
})();
