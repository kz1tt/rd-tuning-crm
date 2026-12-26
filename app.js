(() => {
  'use strict';

  const STORAGE_KEY = 'rd_tuning_crm_state_v2';
  const CFG_KEY = 'rd_tuning_crm_cfg_v2';
  const CURRENCIES = {
    RUB: { sym: '₽', rate: 1 },
    BYN: { sym: 'BYN', rate: 0.035 },
    USD: { sym: '$', rate: 0.011 },
    KZT: { sym: '₸', rate: 5.2 },
  };
  const sessionDeletedIds = new Set();

  const BAYS = [
    { id: 1, name: 'Бокс 1', spec: 'Полиуретан PPF' },
    { id: 2, name: 'Бокс 2', spec: 'Полировка / Керамика' },
    { id: 3, name: 'Бокс 3', spec: 'Шумоизоляция / Тонировка' },
    { id: 4, name: 'Бокс 4', spec: 'Контроль / Выдача' },
  ];

  const STAGES = [
    { id: 'new', label: 'Новые заявки', color: '#60a5fa', pct: 15 },
    { id: 'inspect', label: 'Приёмка и осмотр', color: '#f59e0b', pct: 35 },
    { id: 'work', label: 'В боксе (работа)', color: '#34d399', pct: 68 },
    { id: 'qc', label: 'Контроль качества', color: '#d4a15e', pct: 88 },
    { id: 'ready', label: 'Готово к выдаче', color: '#a7f3d0', pct: 100 },
  ];

  const BODY_ZONES = [
    { id: 'front_bumper', label: 'Передний бампер' },
    { id: 'hood', label: 'Капот' },
    { id: 'windshield', label: 'Лобовое стекло' },
    { id: 'left_fender', label: 'Левое крыло' },
    { id: 'right_fender', label: 'Правое крыло' },
    { id: 'left_doors', label: 'Левые двери' },
    { id: 'right_doors', label: 'Правые двери' },
    { id: 'roof', label: 'Крыша' },
    { id: 'trunk', label: 'Багажник / зад. дверь' },
    { id: 'rear_bumper', label: 'Задний бампер' },
  ];

  const MARK_CYCLE = ['', 'ppf', 'chip', 'scratch', 'polish'];
  const MARK_LABELS = {
    '': 'Без замечаний',
    ppf: 'Оклейка PPF',
    chip: 'Скол ЛКП',
    scratch: 'Царапина',
    polish: 'Полировка',
  };

  const DEFAULT_ROLLS = [
    { id: 'roll-suntek', name: 'SunTek PPF Gloss (1.52м)', brand: 'SunTek', costPerM: 4800, totalM: 45, baseUsedM: 4.5 },
    { id: 'roll-llumar', name: 'LLumar Valor Matte (1.52м)', brand: 'LLumar', costPerM: 5400, totalM: 35, baseUsedM: 2.0 },
    { id: 'roll-quantum', name: 'Quantum Pro Gloss (1.52м)', brand: 'Quantum', costPerM: 3900, totalM: 30, baseUsedM: 5.0 },
    { id: 'roll-clearplex', name: 'ClearPlex Лобовое (1.22м)', brand: 'ClearPlex', costPerM: 3200, totalM: 15, baseUsedM: 1.5 },
  ];

  const DEFAULT_CHECKLIST = [
    { text: 'Двухфазная мойка и очистка от битума/металлических вкраплений', done: true },
    { text: 'Осмотр ЛКП под толщиномером и заполнение карты кузова', done: true },
    { text: 'Внести фактический расход плёнки и обрезков по рулону', done: false },
    { text: 'Контроль кромок, подворотов и глянца под лампой Scangrip', done: false },
    { text: 'Фото «после» и отправка отчёта клиенту', done: false },
  ];

  const UPSELL_CATALOG = [
    { key: 'лобов', title: 'Бронирование лобового стекла', price: 24000, desc: 'Защита от сколов на трассе в 1 визит — пока авто уже в боксе' },
    { key: 'антидожд', title: 'Антидождь на все стёкла', price: 9500, desc: 'Наносится за 40 минут, маржа студии выше 80%' },
    { key: 'шумоиз', title: 'Шумоизоляция колёсных арок', price: 28000, desc: 'Популярная допуслуга RD Tuning — комфортная тишина на трассе' },
    { key: 'кож', title: 'Керамическая защита кожи и экранов', price: 18000, desc: 'Защита салона от окрашивания и царапин глянца' },
  ];

  const SQL_SCHEMA = `-- Безопасная SQL-схема RD Tuning CRM (Supabase -> SQL Editor -> Run)
create table if not exists public.detailing_orders (
  id text primary key,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  studio_brand text default 'RD Tuning',
  car_model text not null,
  car_plate text default '',
  car_vin text default '',
  car_color text default '',
  car_image text default '',
  client_name text not null,
  client_phone text default '',
  services jsonb default '[]'::jsonb,
  stage text not null default 'new',
  bay_id integer,
  master_name text default '',
  price numeric default 0,
  roll_id text default '',
  film_meters numeric default 0,
  film_waste_meters numeric default 0,
  film_cost_per_m numeric default 4800,
  consumables_cost numeric default 0,
  master_pct numeric default 30,
  due_date text default '',
  source text default 'CRM',
  bitrix_id text default '',
  notes text default '',
  defects jsonb default '{}'::jsonb,
  checklist jsonb default '[]'::jsonb,
  photos jsonb default '[]'::jsonb
);

create table if not exists public.film_rolls (
  id text primary key,
  updated_at timestamptz default now(),
  name text not null,
  brand text default '',
  cost_per_m numeric default 4500,
  total_m numeric default 30,
  base_used_m numeric default 0
);

grant usage on schema public to anon, authenticated;
grant all on table public.detailing_orders to anon, authenticated;
grant all on table public.film_rolls to anon, authenticated;

alter table public.detailing_orders enable row level security;
alter table public.film_rolls enable row level security;

do $$ begin
  create policy "allow_all_orders" on public.detailing_orders for all using (true) with check (true);
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "allow_all_rolls" on public.film_rolls for all using (true) with check (true);
exception when duplicate_object then null; end $$;`;

  const DEFAULT_ORDERS = [
    {
      id: 'RD-2418',
      carModel: 'BMW M4 Competition',
      carPlate: 'М 004 КР 777',
      carVin: 'WBS43AZ090CK84122',
      carColor: 'Isle of Man Green',
      carImage: 'assets/bmw-m4.jpg',
      clientName: 'Михаил Орлов',
      clientPhone: '+7 988 418-22-10',
      services: ['Полировка кузова', 'Керамика 2 слоя', 'Тонировка полусферы'],
      stage: 'work',
      bayId: 2,
      masterName: 'Артём Громов',
      price: 96000,
      rollId: '',
      filmMeters: 0,
      filmWasteMeters: 0,
      filmCostPerM: 4800,
      consumablesCost: 11500,
      masterPct: 30,
      dueDate: 'Завтра, 18:00',
      source: 'Bitrix24',
      bitrixId: '4798',
      notes: 'Убрать зимнюю паутинку на капоте и стойках, усилить глубину глянца.',
      defects: { hood: 'polish', left_doors: 'scratch', front_bumper: 'chip' },
    },
    {
      id: 'RD-2419',
      carModel: 'Porsche Cayenne Coupe',
      carPlate: 'О 711 ХК 777',
      carVin: 'WP1ZZZ9YZPDA40219',
      carColor: 'Chalk Grey',
      carImage: 'assets/porsche-cayenne.jpg',
      clientName: 'Елена Волкова',
      clientPhone: '+7 918 771-40-90',
      services: ['Полная оклейка PPF (SunTek)', 'Бронирование лобового'],
      stage: 'work',
      bayId: 1,
      masterName: 'Денис Кравцов',
      price: 295000,
      rollId: 'roll-suntek',
      filmMeters: 18.0,
      filmWasteMeters: 0.8,
      filmCostPerM: 4800,
      consumablesCost: 8400,
      masterPct: 28,
      dueDate: 'Через 2 дня, 19:00',
      source: 'Bitrix24',
      bitrixId: '4804',
      notes: 'Подвороты по всем элементам, без стыков на переднем бампере.',
      defects: { front_bumper: 'ppf', hood: 'ppf', left_fender: 'ppf', right_fender: 'ppf', windshield: 'ppf' },
    },
    {
      id: 'RD-2420',
      carModel: 'Mercedes-AMG G63',
      carPlate: 'А 063 АА 977',
      carVin: 'W1N4632761X421908',
      carColor: 'Obsidian Matte Black',
      carImage: 'assets/merc-g63.jpg',
      clientName: 'Игорь Савельев',
      clientPhone: '+7 918 512-09-63',
      services: ['Матовый полиуретан LLumar', 'Антихром', 'Шумоизоляция дверей'],
      stage: 'qc',
      bayId: 3,
      masterName: 'Денис Кравцов',
      price: 360000,
      rollId: 'roll-llumar',
      filmMeters: 21.0,
      filmWasteMeters: 1.0,
      filmCostPerM: 5400,
      consumablesCost: 12000,
      masterPct: 28,
      dueDate: 'Сегодня, 20:00',
      source: 'Повторный VIP',
      bitrixId: '',
      notes: 'Финальный контроль под лампой Scangrip после просушки краёв.',
      defects: { hood: 'ppf', roof: 'ppf', left_doors: 'ppf', right_doors: 'ppf' },
    },
    {
      id: 'RD-2421',
      carModel: 'Audi RS6 Avant',
      carPlate: 'К 888 РС 799',
      carVin: 'WAUZZZF28PN019844',
      carColor: 'Nardo Grey',
      carImage: 'assets/audi-rs6.jpg',
      clientName: 'Сергей Тихонов',
      clientPhone: '+7 928 309-88-11',
      services: ['Зоны риска PPF (Quantum)', 'Керамика 9H', 'Тонировка'],
      stage: 'ready',
      bayId: null,
      masterName: 'Максим Лебедев',
      price: 148000,
      rollId: 'roll-quantum',
      filmMeters: 7.0,
      filmWasteMeters: 0.4,
      filmCostPerM: 3900,
      consumablesCost: 9200,
      masterPct: 30,
      dueDate: 'Готово к выдаче',
      source: 'CRM',
      bitrixId: '',
      notes: 'Клиент забирает в 19:30. Положить в багажник памятку по первой мойке.',
      defects: { front_bumper: 'ppf', hood: 'ppf', left_fender: 'ppf', right_fender: 'ppf' },
    },
    {
      id: 'RD-2422',
      carModel: 'Li Auto L9 Max',
      carPlate: 'Т 490 ВН 777',
      carVin: 'HLX33B12XPA712041',
      carColor: 'Серебристый металлик',
      carImage: 'assets/merc-g63.jpg',
      clientName: 'Антон Белов',
      clientPhone: '+7 989 450-17-20',
      services: ['Зоны риска PPF (Quantum)', 'Шумоизоляция арок', 'Антихром'],
      stage: 'inspect',
      bayId: null,
      masterName: 'Артём Громов',
      price: 128000,
      rollId: 'roll-quantum',
      filmMeters: 6.5,
      filmWasteMeters: 0.3,
      filmCostPerM: 3900,
      consumablesCost: 6500,
      masterPct: 30,
      dueDate: 'Через 1 день',
      source: 'Telegram Bot',
      bitrixId: '',
      notes: 'Новая машина из салона, осмотр ЛКП под толщиномером перед боксом.',
      defects: { front_bumper: 'ppf', hood: 'ppf' },
    },
    {
      id: 'RD-2426',
      carModel: 'Zeekr 001 FR',
      carPlate: 'Заявка MAX',
      carVin: 'L6T79T2E0PZ004198',
      carColor: 'Графит',
      carImage: 'assets/audi-rs6.jpg',
      clientName: 'Артём Волков',
      clientPhone: '+7 925 804-55-19',
      services: ['Полировка кузова', 'Керамика 2 слоя'],
      stage: 'new',
      bayId: null,
      masterName: 'Не назначен',
      price: 48000,
      rollId: '',
      filmMeters: 0,
      filmWasteMeters: 0,
      filmCostPerM: 4800,
      consumablesCost: 5500,
      masterPct: 28,
      dueDate: 'Суббота, 10:00',
      source: 'MAX',
      bitrixId: '',
      notes: 'Автозаявка из MAX: хочет полировку и 2 слоя керамики на субботу в 10:00.',
      defects: {},
    },
    {
      id: 'RD-2424',
      carModel: 'BMW X5 G05 2023',
      carPlate: 'Заявка Авито',
      carVin: '',
      carColor: 'Уточнить при приёмке',
      carImage: 'assets/bmw-m4.jpg',
      clientName: 'Дмитрий К.',
      clientPhone: '+7 916 322-18-40',
      services: ['Полная оклейка PPF (SunTek)', 'Броня лобового'],
      stage: 'new',
      bayId: null,
      masterName: 'Не назначен',
      price: 265000,
      rollId: 'roll-suntek',
      filmMeters: 17.5,
      filmWasteMeters: 0.5,
      filmCostPerM: 4800,
      consumablesCost: 6500,
      masterPct: 28,
      dueDate: 'Послезавтра',
      source: 'Авито',
      bitrixId: '',
      notes: 'Автозаявка из чата Авито: спрашивал полную оклейку и зоны риска + лобовое.',
      defects: {},
    },
    {
      id: 'RD-2425',
      carModel: 'Входящий звонок · Уточнить авто',
      carPlate: 'МегаФон ВАТС',
      carVin: '',
      carColor: 'Уточнить',
      carImage: 'assets/porsche-cayenne.jpg',
      clientName: 'Новый контакт',
      clientPhone: '+7 909 774-12-88',
      services: ['Перезвонить клиенту'],
      stage: 'new',
      bayId: null,
      masterName: 'Не назначен',
      price: 0,
      rollId: '',
      filmMeters: 0,
      filmWasteMeters: 0,
      filmCostPerM: 4800,
      consumablesCost: 0,
      masterPct: 28,
      dueDate: 'Перезвонить сегодня',
      source: 'Звонок МегаФон',
      bitrixId: '',
      notes: 'Автозаявка со звонка: пропущен на менеджере (101) → переадресация на управляющего (102).',
      defects: {},
    },
  ];

  const DEFAULT_CLIENTS = [
    {
      id: 'CL-1',
      name: 'Елена Волкова',
      phone: '+7 926 771-40-90',
      car: 'Porsche Cayenne Coupe',
      plate: 'О 711 ХК 777',
      ltv: 415000,
      visits: 3,
      lastService: 'Полная оклейка PPF',
      lastVisitDate: '195 дней назад',
      nextTouchDays: -15,
      touchReason: 'Прошло 6+ мес — пора на обслуживание гидрофоба и коррекцию швов PPF',
      vip: true,
    },
    {
      id: 'CL-2',
      name: 'Игорь Савельев',
      phone: '+7 903 512-09-63',
      car: 'Mercedes-AMG G63',
      plate: 'А 063 АА 977',
      ltv: 680000,
      visits: 4,
      lastService: 'Матовый PPF + керамика',
      lastVisitDate: '210 дней назад',
      nextTouchDays: -30,
      touchReason: 'Спящий VIP (7 мес) — пригласить на сезонную химчистку кожи и обновление топа',
      vip: true,
    },
    {
      id: 'CL-3',
      name: 'Михаил Орлов',
      phone: '+7 916 418-22-10',
      car: 'BMW M4 Competition',
      plate: 'М 004 КР 777',
      ltv: 184000,
      visits: 2,
      lastService: 'Полировка + Керамика 2 слоя',
      lastVisitDate: '12 дней назад',
      nextTouchDays: 2,
      touchReason: 'Через 2 дня — контрольная мойка через 14 дней после керамики',
      vip: true,
    },
    {
      id: 'CL-4',
      name: 'Дмитрий Соколов',
      phone: '+7 925 802-11-45',
      car: 'Range Rover Autobiography',
      plate: 'Е 500 КХ 799',
      ltv: 520000,
      visits: 3,
      lastService: 'Полный PPF + шумоизоляция',
      lastVisitDate: '188 дней назад',
      nextTouchDays: -8,
      touchReason: 'Прошло 6 мес — сезонное обновление керамики и антидождя перед трассой',
      vip: true,
    },
  ];

  const CALC_CLASSES = [
    { id: 'sedan', label: 'Седан / Купе', sub: 'BMW 3/4, C-Class', mult: 1.0 },
    { id: 'suv', label: 'Кроссовер', sub: 'X5, Cayenne, Q7', mult: 1.18 },
    { id: 'big', label: 'Внедорожник', sub: 'G63, Li L9, RR', mult: 1.32 },
    { id: 'sport', label: 'Премиум / Спорт', sub: '911, AMG GT, M4', mult: 1.25 },
  ];

  const CALC_SERVICES = [
    { id: 'ppf_risk', title: 'Зоны риска (PPF)', meta: 'Бампер, капот, крылья, фары, стойки', base: 85000, meters: 6.5, days: 1 },
    { id: 'ppf_full', title: 'Полная оклейка PPF', meta: 'Весь кузов в полиуретан с подворотами', base: 235000, meters: 17.5, days: 4 },
    { id: 'polish', title: 'Восстановительная полировка', meta: 'Устранение паутинки и глубокого глянца', base: 34000, meters: 0, days: 1 },
    { id: 'ceramic', title: 'Керамика 9H (2 слоя)', meta: 'Гидрофоб + защита от реагентов и УФ', base: 38000, meters: 0, days: 1 },
    { id: 'windshield', title: 'Броня лобового стекла', meta: 'Прозрачная защитная плёнка от сколов', base: 22000, meters: 1.8, days: 0.5 },
    { id: 'shumka', title: 'Шумоизоляция салона', meta: 'Премиум-материалы: двери, арки, пол, багажник', base: 54000, meters: 0, days: 2 },
    { id: 'antichrome', title: 'Антихром молдингов', meta: 'Оклейка в чёрный глянец / покраска', base: 26000, meters: 1.2, days: 1 },
    { id: 'tint', title: 'Атермальная тонировка', meta: 'Защита салона от солнца и жары', base: 16000, meters: 2.0, days: 0.5 },
  ];

  const MASTERS_LIST = ['Артём Громов', 'Денис Кравцов', 'Максим Лебедев'];
  const MASTER_SLUGS = {
    artem: 'Артём Громов',
    denis: 'Денис Кравцов',
    maksim: 'Максим Лебедев',
    maxim: 'Максим Лебедев',
  };
  const MASTER_QUICK_SERVICES = [
    'Полная оклейка PPF',
    'Зоны риска PPF',
    'Полировка кузова',
    'Керамика 9H',
    'Броня лобового',
    'Шумоизоляция',
    'Тонировка',
    'Антихром',
  ];

  let cfg = loadCfg();
  let state = loadState();
  let activeView = 'pipeline';
  let activeOrderId = null;
  let calcClassId = 'suv';
  let calcSelected = new Set(['ppf_risk', 'ceramic']);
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
  let bitrixLogs = [
    '11:12  Bitrix24 #4811 -> Создана карточка «Zeekr 001 FR» (Полная оклейка PPF)',
    '10:40  Bitrix24 #4804 -> Стадия обновлена: «В боксе 1 (работа)»',
    '09:18  Bitrix24 #4798 -> Синхронизирована сумма: 96 000 ₽',
  ];

  function pickCarImage(carModel) {
    const m = String(carModel || '').toLowerCase();
    if (/bmw|бмв|m3|m4|m5|x5|x6|x7/.test(m)) return 'assets/bmw-m4.jpg';
    if (/merc|мерс|g63|гелик|gle|gls|li\s*auto|lixiang|l9|l7|range|land|tank/.test(m)) return 'assets/merc-g63.jpg';
    if (/audi|ауди|rs6|rs7|q8|zeekr|taycan|911|panamera/.test(m)) return 'assets/audi-rs6.jpg';
    if (/cayenne|macan|porsche|порш/.test(m)) return 'assets/porsche-cayenne.jpg';
    const list = ['assets/bmw-m4.jpg', 'assets/merc-g63.jpg', 'assets/audi-rs6.jpg', 'assets/porsche-cayenne.jpg'];
    let h = 0;
    for (let i = 0; i < m.length; i++) h = (h * 31 + m.charCodeAt(i)) >>> 0;
    return list[h % list.length];
  }

  function resolveCarImage(carModel, rawImg) {
    if (rawImg && rawImg.startsWith('data:')) return rawImg;
    if (!rawImg) return pickCarImage(carModel);
    if (rawImg === 'assets/porsche-cayenne.jpg' && !/cayenne|macan/i.test(carModel || '')) {
      return pickCarImage(carModel);
    }
    return rawImg;
  }

  function loadCfg() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch {}
    const params = new URLSearchParams(window.location.search);
    const urlBrand = (params.get('brand') || '').trim();
    const urlCity = (params.get('city') || '').trim();
    const urlCur = (params.get('cur') || '').trim().toUpperCase();
    const urlTaxRaw = params.get('tax');
    const urlTax = urlTaxRaw !== null && urlTaxRaw !== '' ? Math.max(0, Math.min(50, Number(urlTaxRaw) || 0)) : null;
    const savedCity = (saved.city || '').trim();
    const cleanSavedCity = savedCity === 'Краснодар' ? '' : savedCity;
    const cur = CURRENCIES[urlCur] ? urlCur : (CURRENCIES[saved.cur] ? saved.cur : 'RUB');
    return {
      brand: urlBrand || saved.brand || 'Detailing Studio',
      city: urlCity || (urlBrand ? '' : cleanSavedCity),
      cur,
      taxPct: urlTax !== null ? urlTax : Math.max(0, Math.min(50, Number(saved.taxPct) || 0)),
      planTarget: Number(saved.planTarget) || 2500000,
      sbUrl: saved.sbUrl || '',
      sbKey: saved.sbKey || '',
      sbConnected: Boolean(saved.sbConnected && saved.sbUrl && saved.sbKey),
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

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (raw && Array.isArray(raw.orders) && Array.isArray(raw.clients)) {
        if (!Array.isArray(raw.rolls) || !raw.rolls.length) raw.rolls = structuredClone(DEFAULT_ROLLS);
        return raw;
      }
    } catch {}
    return {
      orders: structuredClone(DEFAULT_ORDERS),
      clients: structuredClone(DEFAULT_CLIENTS),
      rolls: structuredClone(DEFAULT_ROLLS),
    };
  }

  let suppressServerPush = false;

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
    if (!suppressServerPush) {
      window.OPS_MODULE?.scheduleServerStatePush?.(state);
    }
  }

  function getCurObj() {
    return CURRENCIES[(cfg && cfg.cur) || 'RUB'] || CURRENCIES.RUB;
  }

  function rub(n) {
    const c = getCurObj();
    const val = Math.round((Number(n) || 0) * c.rate);
    return val.toLocaleString('ru-RU') + ' ' + c.sym;
  }

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function getRoll(rollId) {
    return (state.rolls || []).find((r) => r.id === rollId) || null;
  }

  function getRollUsage(rollId) {
    const roll = getRoll(rollId);
    if (!roll) return { used: 0, left: 0, pct: 0 };
    const ordersUsed = state.orders
      .filter((o) => o.rollId === rollId)
      .reduce((sum, o) => sum + (Number(o.filmMeters) || 0) + (Number(o.filmWasteMeters) || 0), 0);
    const used = Number(((Number(roll.baseUsedM) || 0) + ordersUsed).toFixed(1));
    const total = Number(roll.totalM) || 30;
    const left = Number(Math.max(0, total - used).toFixed(1));
    const pct = Math.min(100, Math.round((left / total) * 100));
    return { used, left, total, pct };
  }

  function calcOrderEcon(o) {
    const price = Number(o.price) || 0;
    const roll = getRoll(o.rollId);
    const costPerM = roll ? Number(roll.costPerM) || 0 : (Number(o.filmCostPerM) || 4800);
    const totalMeters = Number(((Number(o.filmMeters) || 0) + (Number(o.filmWasteMeters) || 0)).toFixed(1));
    const filmCost = Math.round(totalMeters * costPerM);
    const cons = Number(o.consumablesCost) || 0;
    const masterPay = Math.round(price * ((Number(o.masterPct) || 0) / 100));
    const taxPct = Math.max(0, Math.min(50, Number(cfg && cfg.taxPct) || 0));
    const taxAmount = Math.round(price * (taxPct / 100));
    const profit = price - filmCost - cons - masterPay - taxAmount;
    const marginPct = price > 0 ? Math.round((profit / price) * 100) : 0;
    return { price, costPerM, totalMeters, filmCost, cons, masterPay, taxPct, taxAmount, profit, marginPct, rollName: roll ? roll.name : 'Без плёнки' };
  }

  function toast(msg, undoFn) {
    const el = document.getElementById('toast');
    if (!el) return;
    clearTimeout(window.__t);
    if (typeof undoFn === 'function') {
      el.classList.add('toast-undo');
      el.innerHTML = `<span class="toast-check" aria-hidden="true">✓</span><span class="toast-msg">${esc(msg)}</span><button type="button" class="toast-undo-btn" id="btn-toast-undo">Отменить</button>`;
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
      o.checklist = DEFAULT_CHECKLIST.map((item) => ({ ...item }));
    }
    return o.checklist;
  }

  // ── Dynamic Injection of RD Tuning Extra Panels (Zero conflicts with ChatGPT HTML/CSS!) ──
  function ensureDynamicContainers() {
    // 1. Add "Склад плёнки" nav tab + view if not already in HTML
    if (!document.querySelector('[data-view="rolls"]')) {
      const pipelineNav = document.querySelector('[data-view="pipeline"]');
      if (pipelineNav) {
        const rollsBtn = document.createElement('button');
        rollsBtn.type = 'button';
        rollsBtn.className = 'nav-item';
        rollsBtn.dataset.view = 'rolls';
        rollsBtn.dataset.ownerOnly = '1';
        rollsBtn.innerHTML = '<span>Склад плёнки</span><span class="nav-badge" id="nav-count-rolls">4</span>';
        pipelineNav.insertAdjacentElement('afterend', rollsBtn);
      }
    }

    if (!document.getElementById('view-rolls')) {
      const main = document.querySelector('main.main');
      if (main) {
        const sec = document.createElement('section');
        sec.className = 'view';
        sec.id = 'view-rolls';
        sec.innerHTML = `
          <div class="page-head">
            <div>
              <h1 class="page-title">Склад рулонов плёнки и закупочные цены</h1>
              <p class="page-sub">Вы один раз задаёте закупочную цену рулона за метр. Мастер в своей панели указывает, сколько метров ушло на авто — остаток списывается сам, а у вас сразу считается чистая маржа.</p>
            </div>
            <button type="button" class="btn btn-primary" id="btn-add-roll">+ Добавить рулон</button>
          </div>
          <div class="kpi-grid" id="rolls-kpi-grid"></div>
          <div class="vip-grid" id="rolls-grid"></div>
        `;
        main.appendChild(sec);
      }
    }

    // 2. Add "+ Сделка из Битрикс24" button on Kanban header
    const simTgBtn = document.getElementById('btn-sim-tg-lead');
    if (simTgBtn && !document.getElementById('btn-sim-b24-lead')) {
      const b24Btn = document.createElement('button');
      b24Btn.type = 'button';
      b24Btn.className = 'btn btn-ghost';
      b24Btn.id = 'btn-sim-b24-lead';
      b24Btn.textContent = 'Подтянуть из Битрикс24';
      simTgBtn.insertAdjacentElement('beforebegin', b24Btn);
    }

    // 3. Add Bitrix24 integration card inside #view-integrations .int-grid
    const intGrid = document.querySelector('#view-integrations .int-grid');
    if (intGrid && !document.getElementById('b24-int-card')) {
      const card = document.createElement('div');
      card.className = 'panel';
      card.id = 'b24-int-card';
      card.innerHTML = `
        <div class="section-title">
          <span>Битрикс24 (Двусторонняя синхронизация)</span>
          <span class="pill pill-vip" id="b24-badge">Готово к связке</span>
        </div>
        <p class="page-sub" style="margin-bottom:10px;">Вставьте входящий вебхук из Битрикс24 (Разработчикам → Другое → Входящий вебхук с правами <code>crm</code>) — сделки будут сами падать в воронку боксов, а статусы улетать обратно.</p>
        <div class="field">
          <label for="b24-url">Входящий вебхук Битрикс24</label>
          <input id="b24-url" class="input mono" type="text" placeholder="https://your-studio.bitrix24.ru/rest/1/xxxx/" />
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <button type="button" class="btn btn-primary" id="btn-b24-connect">Проверить и подтянуть сделки</button>
          <button type="button" class="btn btn-ghost" id="btn-b24-demo-pull">Тест-сделка из Битрикс24</button>
        </div>
        <div class="code-box" id="b24-log" style="max-height:130px;white-space:pre-wrap;word-break:break-word;"></div>
      `;
      intGrid.insertAdjacentElement('afterbegin', card);
    }

    // 4. Add Telegram Live Preview modal if not present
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
      rm.innerHTML = `
        <div class="modal">
          <div class="drawer-head" style="margin-bottom:12px;">
            <div>
              <h2 class="page-title" style="font-size:18px;">Добавить рулон плёнки на склад</h2>
              <p class="page-sub">Задайте закупочную цену за пог. метр — мастер будет видеть только название и вносить метраж.</p>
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
                <input name="costPerM" class="input mono" type="number" required value="4600" />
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
      mBtn.textContent = 'Ссылки для мастеров';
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

    // 7. Add Master Quick-Intake Banner at top of pipeline (shown only in Master mode)
    const pipeView = document.getElementById('view-pipeline');
    if (pipeView && !document.getElementById('master-quick-banner')) {
      const mb = document.createElement('div');
      mb.id = 'master-quick-banner';
      mb.className = 'panel hidden-role';
      mb.style.marginBottom = '14px';
      pipeView.insertAdjacentElement('afterbegin', mb);
    }

    // 8. Add Master Access card inside Integrations view
    if (intGrid && !document.getElementById('master-access-card')) {
      const mc = document.createElement('div');
      mc.className = 'panel';
      mc.id = 'master-access-card';
      mc.innerHTML = `
        <div class="section-title">
          <span>Доступ для мастеров (Веб + Telegram)</span>
          <span class="pill pill-ok">Без цен и телефонов</span>
        </div>
        <p class="page-sub" style="margin-bottom:10px;">Отправьте мастеру личную ссылку — откроется удобная мобильная панель приёмки авто, боксов и списания плёнки. Переключатель владельца, закупочные цены, маржа и телефоны клиентов полностью скрыты.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="btn-int-master-links">Открыть ссылки для мастеров</button>
          <button type="button" class="btn btn-live" id="btn-int-master-tg">Скопировать ссылку TG-бота для мастеров</button>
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
      csvBtn.textContent = 'Выгрузить базу в Excel (CSV)';
      finTgBtn.parentNode.insertBefore(wrap, finTgBtn);
      wrap.appendChild(csvBtn);
      wrap.appendChild(finTgBtn);
    }
  }

  function exportOrdersCsv() {
    const header = [
      'ID', 'Автомобиль', 'Госномер', 'Клиент', 'Телефон', 'Услуги',
      'Этап', 'Бокс', 'Мастер', 'Сумма (₽)', 'Предоплата (₽)', 'Остаток с клиента (₽)',
      'Рулон плёнки', 'Расход плёнки (м)', 'Закупка плёнки (₽)', 'Выплата мастеру (₽)', 'Чистая маржа (₽)',
      'Срок', 'Источник', 'Заметки',
    ];
    const csvCell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = state.orders.map((o) => {
      const econ = calcOrderEcon(o);
      const stObj = STAGES.find((s) => s.id === o.stage);
      const bayObj = BAYS.find((b) => b.id === Number(o.bayId));
      const prepay = Number(o.prepayment) || 0;
      const balance = Math.max(0, (Number(o.price) || 0) - prepay);
      return [
        o.id, o.carModel, o.carPlate, o.clientName, o.clientPhone, (o.services || []).join(', '),
        stObj ? stObj.label : o.stage, bayObj ? bayObj.name : '', o.masterName,
        Number(o.price) || 0, prepay, balance,
        econ.rollName, econ.totalMeters, econ.filmCost, econ.masterPay, econ.profit,
        o.dueDate, o.source, o.notes,
      ].map(csvCell).join(';');
    });
    const content = '\uFEFF' + [header.map(csvCell).join(';'), ...rows].join('\r\n');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dt = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `${cfg.brand.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}-crm-${dt}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast(`Выгружено ${state.orders.length} заказов в Excel (CSV)`);
  }

  // ── Supabase REST Helpers ────────────────────────────────────────────────
  function orderToRow(o) {
    return {
      id: o.id,
      studio_brand: cfg.brand,
      car_model: o.carModel,
      car_plate: o.carPlate || '',
      car_vin: o.carVin || '',
      car_color: o.carColor || '',
      car_image: o.carImage || '',
      client_name: o.clientName,
      client_phone: o.clientPhone || '',
      services: o.services || [],
      stage: o.stage,
      bay_id: o.bayId || null,
      master_name: o.masterName || '',
      price: Number(o.price) || 0,
      roll_id: o.rollId || '',
      film_meters: Number(o.filmMeters) || 0,
      film_waste_meters: Number(o.filmWasteMeters) || 0,
      film_cost_per_m: Number(o.filmCostPerM) || 4800,
      consumables_cost: Number(o.consumablesCost) || 0,
      master_pct: Number(o.masterPct) || 30,
      due_date: o.dueDate || '',
      source: o.source || 'CRM',
      bitrix_id: o.bitrixId || '',
      notes: o.notes || '',
      defects: {
        ...(o.defects || {}),
        ...(Number(o.prepayment) > 0 ? { _prepayment: Number(o.prepayment) } : {}),
        ...(Number(o.bonusRedeemed) > 0 ? { _bonusRedeemed: Number(o.bonusRedeemed) } : {}),
        ...(o.clientSignature ? { _signature: o.clientSignature } : {}),
      },
      checklist: o.checklist || [],
      photos: o.photos || [],
      updated_at: new Date().toISOString(),
    };
  }

  function rowToOrder(r) {
    const rawDef = (r.defects && typeof r.defects === 'object') ? { ...r.defects } : {};
    const prepayment = Number(rawDef._prepayment) || 0;
    const bonusRedeemed = Number(rawDef._bonusRedeemed) || 0;
    const clientSignature = typeof rawDef._signature === 'string' ? rawDef._signature : '';
    delete rawDef._prepayment;
    delete rawDef._bonusRedeemed;
    delete rawDef._signature;
    return {
      id: r.id,
      carModel: r.car_model,
      carPlate: r.car_plate || '',
      carVin: r.car_vin || '',
      carColor: r.car_color || '',
      carImage: resolveCarImage(r.car_model, r.car_image),
      clientName: r.client_name,
      clientPhone: r.client_phone || '',
      services: Array.isArray(r.services) ? r.services : [],
      stage: r.stage || 'new',
      bayId: r.bay_id || null,
      masterName: r.master_name || 'Не назначен',
      price: Number(r.price) || 0,
      prepayment,
      bonusRedeemed,
      clientSignature,
      rollId: r.roll_id || '',
      filmMeters: Number(r.film_meters) || 0,
      filmWasteMeters: Number(r.film_waste_meters) || 0,
      filmCostPerM: Number(r.film_cost_per_m) || 4800,
      consumablesCost: Number(r.consumables_cost) || 0,
      masterPct: Number(r.master_pct) || 30,
      dueDate: r.due_date || '',
      source: r.source || 'CRM',
      bitrixId: r.bitrix_id || '',
      notes: r.notes || '',
      defects: rawDef,
      checklist: Array.isArray(r.checklist) ? r.checklist : [],
      photos: Array.isArray(r.photos) ? r.photos : [],
    };
  }

  async function sbUpsertOrder(order) {
    if (!cfg.sbConnected) return;
    try {
      if (cfg.cloudProxy) {
        await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(orderToRow(order)),
        });
        return;
      }
      if (!cfg.sbUrl || !cfg.sbKey) return;
      await fetch(`${cfg.sbUrl.replace(/\/$/, '')}/rest/v1/detailing_orders`, {
        method: 'POST',
        headers: {
          apikey: cfg.sbKey,
          Authorization: `Bearer ${cfg.sbKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify(orderToRow(order)),
      });
    } catch {}
  }

  function cleanEnvPaste(val) {
    return String(val || '')
      .trim()
      .replace(/^VITE_SUPABASE_(URL|ANON_KEY)\s*=\s*/i, '')
      .replace(/^["']|["']$/g, '')
      .trim();
  }

  async function sbConnectAndSync() {
    const url = cleanEnvPaste(document.getElementById('sb-url').value).replace(/\/$/, '');
    const key = cleanEnvPaste(document.getElementById('sb-key').value);
    document.getElementById('sb-url').value = url;
    document.getElementById('sb-key').value = key;
    if (!url || !key) {
      toast('Укажите Supabase URL и Anon Key');
      return;
    }
    try {
      const resp = await fetch(`${url}/rest/v1/detailing_orders?select=*&order=updated_at.desc`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      });
      if (!resp.ok) {
        toast('Ошибка Supabase (' + resp.status + '): проверьте SQL-схему и ключи');
        return;
      }
      const rows = await resp.json();
      cfg.sbUrl = url;
      cfg.sbKey = key;
      cfg.sbConnected = true;
      saveCfg();
      if (rows.length > 0) {
        state.orders = rows.map(rowToOrder);
        saveState();
      } else if (state.orders.length > 0) {
        await fetch(`${url}/rest/v1/detailing_orders`, {
          method: 'POST',
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates',
          },
          body: JSON.stringify(state.orders.map(orderToRow)),
        });
      }
      renderAll();
      toast('Supabase подключён — Cloud Live активен');
    } catch (e) {
      toast('Не удалось подключиться к Supabase: ' + e.message);
    }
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
    logBitrix(`Bitrix24 #${order.bitrixId} <- Статус «${stageLabel}» (${order.carModel})`);
    if (cfg.b24Webhook) {
      try {
        await fetch(`${cfg.b24Webhook.replace(/\/$/, '')}/crm.timeline.comment.add.json`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fields: {
              ENTITY_ID: order.bitrixId,
              ENTITY_TYPE: 'deal',
              COMMENT: `[${cfg.brand} CRM] Авто ${order.carModel} переведено на этап: ${stageLabel}. Расход плёнки: ${calcOrderEcon(order).totalMeters} м.`,
            },
          }),
        });
      } catch {}
    }
  }

  function simulateBitrixPull() {
    const samples = [
      { car: 'Porsche Macan GTS', client: 'Вячеслав К.', phone: '+7 918 334-12-09', svc: 'Зоны риска PPF (SunTek)', price: 115000, roll: 'roll-suntek', m: 6.8 },
      { car: 'BMW X7 M60i', client: 'Артём Н.', phone: '+7 988 901-44-22', svc: 'Полная оклейка PPF + Антихром', price: 320000, roll: 'roll-suntek', m: 19.5 },
      { car: 'Range Rover Sport', client: 'Ольга Д.', phone: '+7 928 770-55-18', svc: 'Матовый полиуретан LLumar', price: 310000, roll: 'roll-llumar', m: 18.0 },
    ];
    const pick = samples[Math.floor(Math.random() * samples.length)];
    const b24Id = String(4812 + Math.floor(Math.random() * 80));
    const order = {
      id: 'RD-' + String(Math.floor(2500 + Math.random() * 7000)),
      carModel: pick.car,
      carPlate: 'Из Битрикс24',
      carColor: 'Уточнить при приёмке',
      carImage: pickCarImage(pick.car),
      clientName: pick.client,
      clientPhone: pick.phone,
      services: [pick.svc],
      stage: 'new',
      bayId: null,
      masterName: 'Не назначен',
      price: pick.price,
      rollId: pick.roll,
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
    sbUpsertOrder(order);
    logBitrix(`Bitrix24 #${b24Id} -> Импортирована сделка: ${pick.car} (${rub(pick.price)})`);
    renderAll();
    toast(`Сделка #${b24Id} из Битрикс24 добавлена в воронку`);
  }

  async function connectBitrix24() {
    const url = (document.getElementById('b24-url').value || '').trim().replace(/\/$/, '');
    if (!url) {
      simulateBitrixPull();
      return;
    }
    try {
      const resp = await fetch(`${url}/crm.deal.list.json?ORDER[ID]=DESC&FILTER[CLOSED]=N&SELECT[]=ID&SELECT[]=TITLE&SELECT[]=OPPORTUNITY`);
      const data = await resp.json();
      if (!resp.ok || !data.result) {
        toast('Битрикс24 не ответил — проверьте права вебхука (crm)');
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
          carModel: d.TITLE || 'Сделка #' + d.ID,
          carPlate: 'Bitrix24 #' + d.ID,
          carColor: 'Из Битрикс24',
          carImage: pickCarImage(d.TITLE || ''),
          clientName: 'Клиент Битрикс24',
          clientPhone: '',
          services: ['Из Битрикс24'],
          stage: 'new',
          bayId: null,
          masterName: 'Не назначен',
          price: Number(d.OPPORTUNITY) || 0,
          rollId: 'roll-suntek',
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
      logBitrix(`Подключён реальный Битрикс24 · Импортировано сделок: ${imported}`);
      renderAll();
      toast(`Битрикс24 подключён! Подтянуто сделок: ${imported}`);
    } catch (e) {
      toast('Не удалось обратиться к Битрикс24 (CORS/сеть): ' + e.message);
    }
  }

  // ── Telegram Bot Helpers (Real API + Netlify Proxy + Live Preview Modal) ─
  async function sendTelegram(text) {
    // 1. Direct Bot API if user provided token + chatId
    if (cfg.tgToken && cfg.tgChat) {
      try {
        const resp = await fetch(`https://api.telegram.org/bot${cfg.tgToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: cfg.tgChat, text }),
        });
        const data = await resp.json();
        return { ok: Boolean(data.ok), desc: data.description || '' };
      } catch (e) {
        return { ok: false, desc: e.message };
      }
    }
    // 2. Server-side /api/tg-notify on Render / Netlify
    if ((cfg.tgChat || cfg.tgServerMode) && window.location.protocol.startsWith('http')) {
      try {
        const resp = await fetch('/api/tg-notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatId: cfg.tgChat || '', text }),
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data.ok) return { ok: true, server: true };
        }
      } catch {}
    }
    return { ok: false, demo: true };
  }

  function buildDailyReportText() {
    const totalRev = state.orders.reduce((s, o) => s + (Number(o.price) || 0), 0);
    const totalProfit = state.orders.reduce((s, o) => s + calcOrderEcon(o).profit, 0);
    const totalFilmRub = state.orders.reduce((s, o) => s + calcOrderEcon(o).filmCost, 0);
    const totalTax = state.orders.reduce((s, o) => s + calcOrderEcon(o).taxAmount, 0);
    const busyBays = BAYS.filter((b) => state.orders.some((o) => Number(o.bayId) === b.id && o.stage !== 'ready')).length;
    const rollsSummary = (state.rolls || [])
      .map((r) => `• ${r.brand}: осталось ${getRollUsage(r.id).left} м`)
      .join('\n');
    return [
      `📊 Отчёт дня — ${cfg.brand}${cfg.city ? ' (' + cfg.city + ')' : ''}`,
      `Машин в работе: ${state.orders.length} (занято боксов: ${busyBays}/${BAYS.length})`,
      `Касса по активным: ${rub(totalRev)}`,
      `Расход плёнки (закупка): ${rub(totalFilmRub)}`,
      ...(Number(cfg.taxPct) > 0 ? [`Налог (${cfg.taxPct}%): ${rub(totalTax)}`] : []),
      `Чистая маржа студии: ${rub(totalProfit)}`,
      '',
      'Остатки плёнки на складе:',
      rollsSummary,
    ].join('\n');
  }

  function showTelegramPreviewModal(title, text) {
    const body = document.getElementById('tg-preview-body');
    if (!body) return;
    body.innerHTML = `
      <div class="drawer-head" style="margin-bottom:10px;">
        <div>
          <div class="page-sub" style="margin:0;">Так сообщение приходит владельцу в Telegram</div>
          <h2 class="page-title" style="font-size:18px;margin-top:3px;">${esc(title)}</h2>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-close-tg-prev">Закрыть</button>
      </div>
      <div style="background:#17212b;border:1px solid rgba(96,165,250,0.35);border-radius:12px;padding:14px;font-size:13px;line-height:1.55;white-space:pre-wrap;color:#e6eef8;margin:10px 0;">${esc(text)}</div>
      <p class="page-sub" style="margin-bottom:12px;">Чтобы это сообщение реально прилетало вам в Telegram — введите Bot Token и Chat ID во вкладке «Интеграции» (занимает 2 минуты).</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
        <button type="button" class="btn btn-ghost btn-sm" id="btn-copy-tg-prev">Скопировать текст</button>
        <button type="button" class="btn btn-primary btn-sm" id="btn-goto-tg-int">Подключить мой Telegram</button>
      </div>
    `;
    body.querySelector('#btn-close-tg-prev').onclick = () => document.getElementById('tg-preview-modal').classList.remove('open');
    body.querySelector('#btn-copy-tg-prev').onclick = async () => {
      await copyToClipboard(text);
      toast('Текст отчёта скопирован');
    };
    body.querySelector('#btn-goto-tg-int').onclick = () => {
      document.getElementById('tg-preview-modal').classList.remove('open');
      switchView('integrations');
    };
    document.getElementById('tg-preview-modal').classList.add('open');
  }

  async function triggerDailyReport() {
    const report = buildDailyReportText();
    const r = await sendTelegram(report);
    if (r.ok) {
      toast('Отчёт дня отправлен в ваш Telegram');
      return;
    }
    if (!r.demo && r.desc) {
      toast('Ошибка Telegram: ' + r.desc);
      return;
    }
    showTelegramPreviewModal(`${cfg.brand} Bot · Ежедневная сводка`, report);
  }

  // ── Gemini AI Helpers ────────────────────────────────────────────────────
  async function callGemini(prompt, fallbackText) {
    if (!cfg.aiKey) return fallbackText;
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
    document.getElementById('brand-name').textContent = cfg.brand;
    document.getElementById('brand-city').textContent = cfg.city ? `${cfg.city} · Операционная CRM` : 'Операционная CRM студии';
    const initials = cfg.brand.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
    document.getElementById('brand-initials').textContent = initials || 'DS';
    document.title = `${cfg.brand} — Операционная CRM детейлинг-студии`;
    const metaTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (metaTitle) metaTitle.setAttribute('content', cfg.brand);

    const pill = document.getElementById('cloud-pill');
    const txt = document.getElementById('cloud-status-text');
    if (cfg.sbConnected) {
      pill.classList.add('is-live');
      txt.textContent = 'Cloud Live';
    } else {
      pill.classList.remove('is-live');
      txt.textContent = 'Демо-режим';
    }
    const activeInts = [cfg.sbConnected, cfg.tgConnected, cfg.aiConnected, cfg.b24Connected].filter(Boolean).length;
    const opsIntCount = window.OPS_MODULE?.getConnectedApiCount?.() || 0;
    document.getElementById('nav-int-badge').textContent = `${activeInts + opsIntCount}/8`;
    const rc = document.getElementById('nav-count-rolls');
    if (rc) rc.textContent = (state.rolls || []).length;
  }

  function buildMasterWebUrl(masterName) {
    const u = new URL(window.location.href);
    u.searchParams.delete('track');
    u.searchParams.set('role', 'master');
    if (masterName) u.searchParams.set('master', masterName);
    else u.searchParams.delete('master');
    return u.toString();
  }

  function buildMasterTgUrl(masterName) {
    const slugEntry = Object.entries(MASTER_SLUGS).find(([, name]) => name === masterName);
    const param = slugEntry ? `master_${slugEntry[0]}` : 'master';
    return `https://t.me/rd_tuningbot?start=${param}`;
  }

  function openMasterLinksModal() {
    const body = document.getElementById('master-links-body');
    if (!body) return;
    const generalUrl = buildMasterWebUrl('');
    const generalTg = buildMasterTgUrl('');
    const rowsHtml = MASTERS_LIST.map((m) => {
      const mUrl = buildMasterWebUrl(m);
      const tgUrl = buildMasterTgUrl(m);
      return `
        <div style="padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-2);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div>
            <div style="font-weight:700;font-size:13.5px;">${esc(m)}</div>
            <div class="page-sub" style="margin:2px 0 0;">Сразу открывается под него · чужие боксы, цены и телефоны заблокированы</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" data-copy-url="${esc(mUrl)}">Ссылка сайта</button>
            <button type="button" class="btn btn-live btn-sm" data-copy-url="${esc(tgUrl)}">TG-бот</button>
            <a class="btn btn-ghost btn-sm" href="${esc(mUrl)}" target="_blank" rel="noopener">Открыть ↗</a>
          </div>
        </div>
      `;
    }).join('');

    body.innerHTML = `
      <div class="drawer-head" style="margin-bottom:12px;">
        <div>
          <h2 class="page-title" style="font-size:18px;">Удобные ссылки для мастеров</h2>
          <p class="page-sub">Мастер добавляет авто за 15 секунд с телефона — по ссылке на сайте или прямо в Telegram-боте @rd_tuningbot.</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-close-mlm">Закрыть</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <div style="padding:10px 12px;border:1px solid rgba(52,211,153,0.35);border-radius:10px;background:rgba(52,211,153,0.06);">
          <div style="font-weight:700;font-size:13.5px;margin-bottom:4px;">Общая ссылка для мастеров (сайт + выбор имени)</div>
          <div class="mono" style="font-size:11.5px;color:var(--ink-2);word-break:break-all;margin-bottom:8px;">${esc(generalUrl)}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" data-copy-url="${esc(generalUrl)}">Скопировать ссылку сайта</button>
            <button type="button" class="btn btn-live btn-sm" data-copy-url="${esc(generalTg)}">Скопировать TG-ссылку для мастеров</button>
            <a class="btn btn-ghost btn-sm" href="${esc(generalUrl)}" target="_blank" rel="noopener">Посмотреть как мастер ↗</a>
          </div>
        </div>
        <div style="font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.06em;margin-top:4px;">Персональные ссылки (режим владельца заблокирован)</div>
        ${rowsHtml}
      </div>
    `;
    body.querySelector('#btn-close-mlm').onclick = () => document.getElementById('master-links-modal').classList.remove('open');
    body.querySelectorAll('[data-copy-url]').forEach((btn) => {
      btn.onclick = async () => {
        await copyToClipboard(btn.dataset.copyUrl);
        toast('Ссылка для мастера скопирована — можно переслать в WhatsApp/TG');
      };
    });
    document.getElementById('master-links-modal').classList.add('open');
  }

  function renderRoleUi() {
    const ownerMode = isOwnerMode();
    const managerMode = isManagerMode();
    const masterMode = isMasterMode();
    const locked = isRoleSwitchLocked();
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
        opt.textContent = 'Мастер: ' + activeMasterName;
        masterSel.appendChild(opt);
      }
      masterSel.value = activeMasterName;
      masterSel.disabled = masterNameLocked;
    }
    const newBtn = document.getElementById('btn-new-order');
    if (newBtn) newBtn.textContent = masterMode ? '+ Принять авто' : '+ Новая машина';

    const banner = document.getElementById('master-quick-banner');
    if (banner) {
      banner.classList.toggle('hidden-role', !masterMode);
      if (masterMode) {
        const tgUrl = buildMasterTgUrl(activeMasterName);
        banner.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="pill pill-ok">Панель мастера</span>
                <strong style="font-size:15px;">${esc(activeMasterName)}</strong>
                ${roleLocked ? '<span class="pill pill-vip">Личная ссылка</span>' : ''}
              </div>
              <div class="page-sub" style="margin:4px 0 0;">Принять машину в бокс, списать плёнку и загрузить фото «До/После» — всё сразу видно владельцу.</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-primary" id="btn-master-quick-add">+ Принять авто в бокс</button>
              <a class="btn btn-live" href="${esc(tgUrl)}" target="_blank" rel="noopener">Принять через Telegram</a>
            </div>
          </div>
        `;
        const qAdd = banner.querySelector('#btn-master-quick-add');
        if (qAdd) qAdd.onclick = () => openNewOrderModal();
      }
    }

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
    if (masterMode && ['inbox', 'rolls', 'clients', 'analytics', 'security', 'integrations'].includes(activeView)) {
      switchView('pipeline');
    } else if (managerMode && ['rolls', 'analytics', 'security', 'integrations'].includes(activeView)) {
      switchView('pipeline');
    }
    window.OPS_MODULE?.onRoleChanged?.(currentRole, activeManagerId);
  }

  function calcOrderProgress(o) {
    if (o.stage === 'ready') return { done: 5, total: 5, pct: 100 };
    const list = ensureChecklist(o);
    const done = list.filter((x) => x.done).length;
    const total = Math.max(1, list.length);
    return { done, total, pct: Math.round((done / total) * 100) };
  }

  function renderBayStrip() {
    const strip = document.getElementById('bay-strip');
    strip.innerHTML = '';
    const masterMode = isMasterMode();
    BAYS.forEach((bay) => {
      const order = state.orders.find((o) => Number(o.bayId) === bay.id && o.stage !== 'ready');
      const isForeign = Boolean(masterMode && order && order.masterName !== activeMasterName);
      const prog = order ? calcOrderProgress(order) : null;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bay-capsule' + (order ? ' is-busy' : '');
      if (isForeign) btn.style.opacity = '0.58';
      btn.innerHTML = `
        <div class="bay-info">
          <div class="bay-top">
            <span>${esc(bay.name)} · ${esc(bay.spec)}</span>
          </div>
          <div class="bay-car">${order ? (isForeign ? `Занят (${esc(order.masterName.split(' ')[0])})` : esc(order.carModel)) : 'Готов принять авто'}</div>
          <div class="bay-foot-row">
            ${order
              ? `<span class="bay-prog-track"><span class="bay-prog-fill" style="width:${isForeign ? 0 : prog.pct}%"></span></span><span class="bay-prog-lbl mono">${isForeign ? 'Чужой' : prog.done + ' из ' + prog.total}</span>`
              : `<span class="bay-free-dot"></span><span class="bay-free-lbl">Свободен</span>`}
          </div>
        </div>
      `;
      btn.onclick = () => {
        if (order) {
          if (isForeign) {
            toast(`В ${bay.name} машина другого мастера (${order.masterName}) — доступ ограничен`);
            return;
          }
          openOrderDrawer(order.id);
        } else {
          openNewOrderModal(bay.id);
        }
      };
      strip.appendChild(btn);
    });
  }

  function renderKpis() {
    const visible = getVisibleOrders();
    const totalRev = visible.reduce((s, o) => s + (Number(o.price) || 0), 0);
    const totalProfit = visible.reduce((s, o) => s + calcOrderEcon(o).profit, 0);
    const totalFilmM = visible.reduce((s, o) => s + calcOrderEcon(o).totalMeters, 0);
    const totalMasterPay = visible.reduce((s, o) => s + calcOrderEcon(o).masterPay, 0);
    const avgMargin = totalRev > 0 ? Math.round((totalProfit / totalRev) * 100) : 0;
    const busyBays = BAYS.filter((b) => state.orders.some((o) => Number(o.bayId) === b.id && o.stage !== 'ready')).length;
    const vipDue = state.clients.filter((c) => c.nextTouchDays <= 0).length;

    document.getElementById('nav-count-orders').textContent = visible.length;
    document.getElementById('nav-count-vip').textContent = vipDue;
    const mobOrd = document.getElementById('mob-count-orders');
    const mobVip = document.getElementById('mob-count-vip');
    if (mobOrd) mobOrd.textContent = visible.length;
    if (mobVip) { mobVip.textContent = vipDue; mobVip.style.display = vipDue > 0 ? '' : 'none'; }
    document.getElementById('side-kpi-label').textContent = isMasterMode() ? `Начислено (${activeMasterName.split(' ')[0]})` : 'Чистая маржа по активным';
    document.getElementById('side-margin').textContent = isMasterMode() ? rub(totalMasterPay) : rub(totalProfit);

    const bayPct = Math.round((busyBays / Math.max(1, BAYS.length)) * 100);
    const bayCirc = 100.53;
    const bayOffset = (bayCirc * (1 - bayPct / 100)).toFixed(2);

    if (isMasterMode()) {
      const doneSteps = visible.reduce((sum, o) => sum + ensureChecklist(o).filter((x) => x.done).length, 0);
      const totalSteps = visible.reduce((sum, o) => sum + ensureChecklist(o).length, 0);
      document.getElementById('kpi-grid').innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Мои машины в работе</div>
          <div class="kpi-value">${visible.length} авто</div>
          <div class="kpi-foot">Режим мастера: ${esc(activeMasterName)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Моё начисление по активным</div>
          <div class="kpi-value" style="color:var(--live)">${rub(totalMasterPay)}</div>
          <div class="kpi-foot good">Цены закупки и маржа скрыты</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Внесено расхода плёнки</div>
          <div class="kpi-value">${totalFilmM.toFixed(1)} пог. м</div>
          <div class="kpi-foot warn">Вносится в карточке каждого авто</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Чек-лист по моим авто</div>
          <div class="kpi-value">${doneSteps} / ${totalSteps}</div>
          <div class="kpi-foot">Телефоны клиентов скрыты</div>
        </div>
      `;
      return;
    }

    if (isManagerMode()) {
      const readyCnt = visible.filter((o) => o.stage === 'ready').length;
      document.getElementById('kpi-grid').innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Заказы в работе</div>
          <div class="kpi-value">${visible.length} авто</div>
          <div class="kpi-foot">Сумма заказов: ${rub(totalRev)}</div>
        </div>
        <div class="kpi-card kpi-card-ring">
          <div>
            <div class="kpi-label">Загрузка боксов сейчас</div>
            <div class="kpi-value">${busyBays} / ${BAYS.length}</div>
            <div class="kpi-foot warn">${BAYS.length - busyBays > 0 ? 'Есть свободное окно под запись' : 'Все боксы загружены'}</div>
          </div>
          <div class="mini-ring" aria-hidden="true">
            <svg viewBox="0 0 40 40"><circle class="mr-bg" cx="20" cy="20" r="16"/><circle class="mr-fg" cx="20" cy="20" r="16" stroke-dasharray="100.53" stroke-dashoffset="${bayOffset}"/></svg>
            <span>${bayPct}%</span>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Готово к выдаче</div>
          <div class="kpi-value" style="color:var(--live)">${readyCnt} авто</div>
          <div class="kpi-foot good">Автоначисление бонусов клиенту</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Права менеджера</div>
          <div class="kpi-value" style="font-size:16px;">Защищённый режим</div>
          <div class="kpi-foot">Маржа, ключи API и удаление скрыты</div>
        </div>
      `;
      return;
    }

    document.getElementById('kpi-grid').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Касса по активным заказам</div>
        <div class="kpi-value">${rub(totalRev)}</div>
        <div class="kpi-foot">${state.orders.length} авто · расход плёнки ${totalFilmM.toFixed(1)} м</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Чистая маржа студии</div>
        <div class="kpi-value" style="color:var(--live)">${rub(totalProfit)}</div>
        <div class="kpi-foot good">После плёнки и % мастерам (${avgMargin}%)</div>
      </div>
      <div class="kpi-card kpi-card-ring">
        <div>
          <div class="kpi-label">Загрузка боксов сейчас</div>
          <div class="kpi-value">${busyBays} / ${BAYS.length}</div>
          <div class="kpi-foot warn">${BAYS.length - busyBays > 0 ? 'Есть свободное окно под запись' : 'Все боксы загружены'}</div>
        </div>
        <div class="mini-ring" aria-hidden="true">
          <svg viewBox="0 0 40 40"><circle class="mr-bg" cx="20" cy="20" r="16"/><circle class="mr-fg" cx="20" cy="20" r="16" stroke-dasharray="100.53" stroke-dashoffset="${bayOffset}"/></svg>
          <span>${bayPct}%</span>
        </div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Спящие VIP на возврат</div>
        <div class="kpi-value">${vipDue} авто</div>
        <div class="kpi-foot alert">Пора звать на обновление керамики/PPF</div>
      </div>
    `;
  }

  function renderMasterFilter() {
    const sel = document.getElementById('master-filter');
    const cur = sel.value || 'all';
    const masters = [...new Set(state.orders.map((o) => o.masterName).filter(Boolean))];
    sel.innerHTML = '<option value="all">Все мастера</option>' + masters.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('');
    if (masters.includes(cur)) sel.value = cur;
  }

  let mobileStageFilter = 'all';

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

    const stageCounts = [];
    let totalShown = 0;

    STAGES.forEach((st) => {
      const colOrders = state.orders.filter((o) => {
        if (o.stage !== st.id) return false;
        if (master !== 'all' && o.masterName !== master) return false;
        if (q) {
          const hay = [o.id, o.carModel, o.carPlate, o.clientName, o.masterName, o.source, ...(o.services || [])].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      totalShown += colOrders.length;
      stageCounts.push({ id: st.id, label: st.label, color: st.color, count: colOrders.length });
      const colSum = colOrders.reduce((s, o) => s + (isMasterMode() ? calcOrderEcon(o).masterPay : (Number(o.price) || 0)), 0);

      const col = document.createElement('div');
      col.className = 'col' + (mobileStageFilter !== 'all' && mobileStageFilter !== st.id ? ' mob-col-hidden' : '');
      col.dataset.stage = st.id;
      col.innerHTML = `
        <div class="col-head">
          <div class="col-title">
            <span class="st-badge ${STAGE_TONE[st.id] || 'st-tone-muted'}">${stagePieIcon(st.id, 13)}<span>${esc(st.label)}</span></span>
          </div>
          <div class="col-meta">${colOrders.length} · ${Math.round(colSum / 1000)}к</div>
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
        const prevStage = target.stage;
        target.stage = st.id;
        saveState();
        sbUpsertOrder(target);
        syncStageToBitrix(target, st.label);
        if (st.id === 'ready' && prevStage !== 'ready') {
          window.OPS_MODULE?.onOrderCompleted?.(target);
        }
        renderAll();
        toast(`${target.carModel} → ${st.label}`, () => {
          target.stage = prevStage;
          saveState();
          sbUpsertOrder(target);
          renderAll();
          toast(`Возвращено: ${target.carModel}`);
        });
        if (cfg.tgToken && cfg.tgChat) {
          sendTelegram(`Статус обновлён: ${target.carModel} (#${target.id}) -> ${st.label}`);
        }
      };

      colOrders.forEach((o) => {
        const econ = calcOrderEcon(o);
        const prog = calcOrderProgress(o);
        const prepay = Number(o.prepayment) || 0;
        const bayObj = BAYS.find((b) => b.id === Number(o.bayId));
        const srcLow = String(o.source || '').toLowerCase();
        const srcClass = srcLow.includes('авито') || srcLow.includes('avito')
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
        card.draggable = true;
        card.ondragstart = (e) => {
          draggedOrderId = o.id;
          card.classList.add('dragging');
          e.dataTransfer.setData('text/plain', o.id);
        };
        card.ondragend = () => { draggedOrderId = null; card.classList.remove('dragging'); };
        card.innerHTML = `
          <div class="order-thumb">
            <img src="${esc(resolveCarImage(o.carModel, o.carImage))}" alt="${esc(o.carModel)}" loading="lazy" />
            <div class="order-thumb-grad"></div>
            <span class="order-plate">${esc(o.carPlate || o.id)}</span>
            <span class="order-source ${srcClass}">${esc(o.bitrixId ? 'Bitrix24 #' + o.bitrixId : (o.source || 'CRM'))}</span>
          </div>
          <div class="order-body">
            <div class="order-car">${esc(o.carModel)}</div>
            <div class="order-client">${esc(isMasterMode() ? o.clientName.split(' ')[0] : o.clientName)} · ${esc(o.masterName || 'Без мастера')}</div>
            <div class="tag-row">
              ${bayObj ? `<span class="tag bay">${esc(bayObj.name)}</span>` : ''}
              <span class="tag" title="Прогресс чек-листа">✓ ${prog.done}/${prog.total}</span>
              ${econ.totalMeters > 0 ? `<span class="tag">${econ.totalMeters} м</span>` : ''}
              ${!isMasterMode() && prepay > 0 ? `<span class="tag">Аванс ${Math.round(prepay / 1000)}к</span>` : ''}
              ${(o.services || []).slice(0, 1).map((s) => `<span class="tag">${esc(s)}</span>`).join('')}
            </div>
            <div class="bar-track" style="height:4px;margin:2px 0 0;"><div class="bar-fill" style="width:${prog.pct}%;background:var(--live);"></div></div>
            <div class="order-foot">
              ${isMasterMode()
                ? (Number(o.price) > 0
                    ? `<span class="order-price" style="font-size:12px;color:var(--muted);">Выплата</span><span class="order-margin">+${rub(econ.masterPay)}</span>`
                    : `<span class="order-price" style="font-size:12px;color:var(--muted);">Принято мастером</span><span class="order-margin" style="color:var(--accent);">Цена у владельца</span>`)
                : isManagerMode()
                  ? (Number(o.price) > 0
                      ? `<span class="order-price">${rub(o.price)}</span><span class="order-margin" style="color:var(--muted);">${Number(o.bonusRedeemed) > 0 ? 'Бонусы −' + rub(o.bonusRedeemed) : (prepay > 0 ? 'Аванс ' + rub(prepay) : esc(o.dueDate || 'В работе'))}</span>`
                      : `<span class="order-price" style="color:var(--accent);">Указать цену</span><span class="order-margin" style="color:var(--muted);">${esc(o.source || 'Новая заявка')}</span>`)
                  : (Number(o.price) > 0
                      ? `<span class="order-price">${rub(o.price)}</span><span class="order-margin">+${rub(econ.profit)} (${econ.marginPct}%)</span>`
                      : `<span class="order-price" style="color:var(--accent);">Указать цену</span><span class="order-margin" style="color:var(--muted);">${esc(o.source || 'Новая заявка')}</span>`)}
            </div>
          </div>
        `;
        card.onclick = () => openOrderDrawer(o.id);
        col.appendChild(card);
      });

      board.appendChild(col);
    });

    board.dataset.mobileStage = mobileStageFilter;
    if (pillsWrap) {
      const shortLabels = {
        new: 'Новые',
        inspect: 'Приёмка',
        work: 'В боксе',
        qc: 'Контроль',
        ready: 'Готово'
      };
      pillsWrap.innerHTML = [
        `<button type="button" class="stage-pill tactile-chip ${mobileStageFilter === 'all' ? 'active' : ''}" data-stage-pick="all">Все <span class="sp-cnt">${totalShown}</span></button>`,
        ...stageCounts.map((s) => `<button type="button" class="stage-pill tactile-chip ${mobileStageFilter === s.id ? 'active' : ''}" data-stage-pick="${esc(s.id)}"><span class="sp-pie-wrap ${STAGE_TONE[s.id] || ''}">${stagePieIcon(s.id, 14)}</span>${esc(shortLabels[s.id] || s.label)} <span class="sp-cnt">${s.count}</span></button>`)
      ].join('');
      pillsWrap.querySelectorAll('[data-stage-pick]').forEach((btn) => {
        btn.onclick = () => {
          mobileStageFilter = btn.dataset.stagePick || 'all';
          renderKanban();
        };
      });
    }

    renderBaySchedule();
  }

  let plannerMode = 'timeline'; // 'timeline' | 'week'
  let plannerDayIdx = 0; // 0 = Сегодня, 1 = Завтра, 2 = Послезавтра
  let plannerSpecFilter = 'all'; // 'all' | 'ppf' | 'polish' | 'noise'

  function renderBaySchedule() {
    const view = document.getElementById('view-pipeline');
    if (!view) return;
    let wrap = document.getElementById('bay-schedule-panel');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'bay-schedule-panel';
      wrap.className = 'panel planner-panel';
      wrap.style.marginTop = '16px';
      view.appendChild(wrap);
    }

    const dayLabels = ['Сегодня', 'Завтра', 'Послезавтра'];
    const filterMap = [
      { id: 'all', label: 'Все боксы' },
      { id: 'ppf', label: 'PPF' },
      { id: 'polish', label: 'Полировка' },
      { id: 'noise', label: 'Шумка' }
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
    const activeOrders = state.orders.filter((o) => o.stage !== 'ready');
    const busyBayIds = new Set(activeOrders.filter((o) => o.bayId).map((o) => Number(o.bayId)));
    const freeBays = BAYS.filter((b) => !busyBayIds.has(b.id));

    // Real current time position on 09:00 - 21:00 axis (12 hours)
    const now = new Date();
    const realH = now.getHours() + now.getMinutes() / 60;
    const clampedH = Math.max(9.2, Math.min(20.6, realH < 9 || realH > 21 ? 13.5 : realH));
    const nowPct = ((clampedH - 9) / 12) * 100;
    const nowStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const hours = [9, 11, 13, 15, 17, 19, 21];
    const hoursHeadHtml = hours.map((h) => `<span>${String(h).padStart(2, '0')}:00</span>`).join('');

    // Build deterministic realistic work blocks for each bay based on actual state.orders
    let totalBookedHours = 0;
    const baySlots = filteredBays.map((bay, bIdx) => {
      const bayOrders = activeOrders.filter((o) => Number(o.bayId) === bay.id);
      const curOrder = bayOrders[0] || null;
      const isForeign = Boolean(isMasterMode() && curOrder && curOrder.masterName !== activeMasterName);
      const spanDays = curOrder ? ((curOrder.filmMeters || 0) >= 15 ? 3 : (curOrder.filmMeters || 0) > 0 ? 2 : 1) : 0;

      // Determine blocks for selected day
      const blocks = [];
      if (curOrder && plannerDayIdx < spanDays) {
        const startH = plannerDayIdx === 0 ? (9.5 + (bIdx % 2) * 0.5) : 9.5;
        const durH = (curOrder.filmMeters || 0) >= 15 ? 8.5 : (curOrder.filmMeters || 0) > 0 ? 6.5 : 4.5;
        const endH = Math.min(20.5, startH + durH);
        totalBookedHours += Math.round(endH - startH);
        blocks.push({
          order: curOrder,
          startH,
          endH,
          isForeign,
          prog: calcOrderProgress(curOrder)
        });
      }
      return { bay, curOrder, isForeign, spanDays, blocks };
    });

    const mastersBusy = new Map();
    activeOrders.forEach((o) => {
      if (o.masterName && o.masterName !== 'Не назначен') {
        mastersBusy.set(o.masterName, (mastersBusy.get(o.masterName) || 0) + 1);
      }
    });
    const freeRoomItems = [
      ...freeBays.map((b) => ({
        title: b.name,
        sub: `${b.spec} · свободен весь день`,
        bayId: b.id,
        freeLabel: '12 ч'
      })),
      ...baySlots
        .filter((s) => s.blocks.length && s.blocks[0].endH <= 18)
        .map((s) => {
          const fromH = Math.ceil(s.blocks[0].endH);
          return {
            title: s.bay.name,
            sub: `Окно после ${String(fromH).padStart(2, '0')}:00`,
            bayId: s.bay.id,
            freeLabel: `${21 - fromH} ч`
          };
        })
    ].slice(0, 4);

    let bodyHtml = '';
    if (plannerMode === 'timeline') {
      const rowsHtml = baySlots.map(({ bay, blocks }) => {
        const isFree = blocks.length === 0;
        const blocksHtml = blocks.map((blk) => {
          const leftPct = ((blk.startH - 9) / 12) * 100;
          const widthPct = ((blk.endH - blk.startH) / 12) * 100;
          const tone = blk.order.stage === 'qc' ? 'is-qc' : blk.order.stage === 'work' ? 'is-work' : 'is-in';
          const timeLbl = `${String(Math.floor(blk.startH)).padStart(2, '0')}:${blk.startH % 1 ? '30' : '00'}–${String(Math.floor(blk.endH)).padStart(2, '0')}:${blk.endH % 1 ? '30' : '00'}`;
          const title = blk.isForeign ? `Занят (${blk.order.masterName.split(' ')[0]})` : blk.order.carModel;
          return `
            <button type="button" class="tl-block ${tone}" data-tl-order="${esc(blk.order.id)}" style="left:${leftPct.toFixed(2)}%;width:${widthPct.toFixed(2)}%;" title="${esc(title)} · ${timeLbl}">
              <div class="tl-block-top">
                <span class="tl-block-car">${esc(title)}</span>
                <span class="tl-block-time mono">${timeLbl}</span>
              </div>
              <div class="tl-block-sub">
                <span>${esc(blk.order.masterName || 'Без мастера')}</span>
                <span class="mono">${blk.prog.done}/${blk.prog.total}</span>
              </div>
              <span class="tl-block-bar"><i style="width:${blk.prog.pct}%"></i></span>
            </button>
          `;
        }).join('');

        const emptyBtn = isFree
          ? `<button type="button" class="tl-free-slot" data-tl-book-bay="${bay.id}">+ Записать авто в ${esc(bay.name)}</button>`
          : '';

        return `
          <div class="tl-row">
            <div class="tl-bay-cell">
              <div class="tl-bay-title">
                <span class="tl-dot ${isFree ? 'is-free' : 'is-busy'}"></span>
                <span>${esc(bay.name)}</span>
              </div>
              <div class="tl-bay-spec">${esc(bay.spec)}</div>
            </div>
            <div class="tl-lane">
              <div class="tl-gridlines" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span></div>
              ${blocksHtml}
              ${emptyBtn}
            </div>
          </div>
        `;
      }).join('');

      bodyHtml = `
        <div class="planner-grid">
          <div class="tl-scroll">
            <div class="tl-board">
              <div class="tl-axis-row">
                <div class="tl-bay-head">Бокс / зона</div>
                <div class="tl-hours-head">
                  ${hoursHeadHtml}
                  ${plannerDayIdx === 0 ? `<span class="tl-now-pill mono" style="left:${nowPct.toFixed(2)}%;">${nowStr}</span>` : ''}
                </div>
              </div>
              <div class="tl-rows-wrap">
                ${plannerDayIdx === 0 ? `<div class="tl-now-line" style="--now-pct:${(nowPct / 100).toFixed(4)};" aria-hidden="true"></div>` : ''}
                ${rowsHtml}
              </div>
            </div>
          </div>

          <aside class="planner-side">
            <div class="ps-card">
              <div class="ps-title">Загрузка · ${dayLabels[plannerDayIdx]}</div>
              <div class="ps-kpis">
                <div class="ps-kpi"><strong class="mono">${busyBayIds.size}/${BAYS.length}</strong><span>Боксов занято</span></div>
                <div class="ps-kpi"><strong class="mono">${totalBookedHours} ч</strong><span>В работе</span></div>
                <div class="ps-kpi"><strong class="mono" style="color:var(--live);">${freeBays.length}</strong><span>Свободно боксов</span></div>
                <div class="ps-kpi"><strong class="mono">${state.orders.filter((o) => o.stage === 'ready').length}</strong><span>К выдаче</span></div>
              </div>
            </div>
            <div class="ps-card">
              <div class="ps-title">Свободные окна</div>
              <div class="ps-free-list">
                ${freeRoomItems.length ? freeRoomItems.map((it) => `
                  <div class="ps-free-row">
                    <div>
                      <div class="ps-free-name">${esc(it.title)}</div>
                      <div class="ps-free-sub">${esc(it.sub)}</div>
                    </div>
                    <button type="button" class="btn btn-ghost btn-xs" data-tl-book-bay="${it.bayId}">+ ${it.freeLabel}</button>
                  </div>
                `).join('') : '<div class="ps-free-sub">Все боксы плотно расписаны до вечера</div>'}
              </div>
            </div>
          </aside>
        </div>
      `;
    } else {
      const days = ['Сегодня', 'Завтра', '+2 дня', '+3 дня', '+4 дня'];
      const rowsHtml = filteredBays.map((bay) => {
        const bayOrders = activeOrders.filter((o) => Number(o.bayId) === bay.id);
        const curOrder = bayOrders[0] || null;
        const isForeign = Boolean(isMasterMode() && curOrder && curOrder.masterName !== activeMasterName);
        const spanDays = curOrder ? ((curOrder.filmMeters || 0) >= 15 ? 3 : (curOrder.filmMeters || 0) > 0 ? 2 : 1) : 0;
        const cells = days.map((d, i) => {
          if (curOrder && i < spanDays) {
            return `<td class="wk-busy" data-tl-order="${esc(curOrder.id)}"><strong>${esc(isForeign ? 'Занят (' + curOrder.masterName.split(' ')[0] + ')' : curOrder.carModel)}</strong><div>${esc(curOrder.masterName)}</div></td>`;
          }
          return `<td class="wk-free" data-tl-book-bay="${bay.id}">+ Свободно</td>`;
        }).join('');
        return `<tr><td class="sched-bay-col">${esc(bay.name)}<div class="tl-bay-spec">${esc(bay.spec)}</div></td>${cells}</tr>`;
      }).join('');

      bodyHtml = `
        <div class="sched-scroll" style="overflow-x:auto;-webkit-overflow-scrolling:touch;border-radius:10px;">
          <table class="sched-table wk-table">
            <thead>
              <tr>
                <th class="sched-bay-col">Бокс</th>
                ${days.map((d) => `<th>${d}</th>`).join('')}
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      `;
    }

    wrap.innerHTML = `
      <div class="planner-head">
        <div>
          <div class="section-title" style="margin:0;">Планировщик боксов и мастеров</div>
          <div class="page-sub" style="margin:2px 0 0;">Живая шкала 09:00–21:00 · кликните по машине или свободному окну для записи</div>
        </div>
        <div class="planner-controls">
          <div class="seg-pills">
            <button type="button" class="seg-btn ${plannerMode === 'timeline' ? 'is-active' : ''}" data-pl-mode="timeline">По часам</button>
            <button type="button" class="seg-btn ${plannerMode === 'week' ? 'is-active' : ''}" data-pl-mode="week">На 5 дней</button>
          </div>
          ${plannerMode === 'timeline' ? `
            <div class="seg-pills">
              ${dayLabels.map((lbl, idx) => `<button type="button" class="seg-btn ${plannerDayIdx === idx ? 'is-active' : ''}" data-pl-day="${idx}">${lbl}</button>`).join('')}
            </div>
          ` : ''}
        </div>
      </div>

      <div class="planner-filters">
        ${filterMap.map((f) => `<button type="button" class="pf-chip ${plannerSpecFilter === f.id ? 'is-active' : ''}" data-pl-spec="${f.id}">${f.label}</button>`).join('')}
      </div>

      ${bodyHtml}
    `;

    wrap.querySelectorAll('[data-pl-mode]').forEach((b) => {
      b.onclick = () => { plannerMode = b.dataset.plMode; renderBaySchedule(); };
    });
    wrap.querySelectorAll('[data-pl-day]').forEach((b) => {
      b.onclick = () => { plannerDayIdx = Number(b.dataset.plDay) || 0; renderBaySchedule(); };
    });
    wrap.querySelectorAll('[data-pl-spec]').forEach((b) => {
      b.onclick = () => { plannerSpecFilter = b.dataset.plSpec; renderBaySchedule(); };
    });
    wrap.querySelectorAll('[data-tl-order]').forEach((el) => {
      el.onclick = () => {
        if (el.dataset.tlOrder) openOrderDrawer(el.dataset.tlOrder);
      };
    });
    wrap.querySelectorAll('[data-tl-book-bay]').forEach((el) => {
      el.onclick = () => {
        const bayId = Number(el.dataset.tlBookBay);
        if (typeof openNewOrderModal === 'function') openNewOrderModal(bayId);
      };
    });
  }

  // ── Film Rolls Warehouse View (Склад плёнки) ─────────────────────────────
  function renderRolls() {
    const kpi = document.getElementById('rolls-kpi-grid');
    const grid = document.getElementById('rolls-grid');
    if (!kpi || !grid) return;

    let totalLeftM = 0;
    let totalLeftRub = 0;
    let totalUsedM = 0;
    let lowCount = 0;

    (state.rolls || []).forEach((r) => {
      const u = getRollUsage(r.id);
      totalLeftM += u.left;
      totalUsedM += u.used;
      totalLeftRub += u.left * (Number(r.costPerM) || 0);
      if (u.left <= 6) lowCount++;
    });

    kpi.innerHTML = `
      <div class="kpi-card"><div class="kpi-label">Остаток плёнки на складе</div><div class="kpi-value">${totalLeftM.toFixed(1)} пог. м</div><div class="kpi-foot">${(state.rolls || []).length} активных рулонов</div></div>
      <div class="kpi-card"><div class="kpi-label">Денег в остатках плёнки</div><div class="kpi-value">${rub(totalLeftRub)}</div><div class="kpi-foot">По вашим закупочным ценам</div></div>
      <div class="kpi-card"><div class="kpi-label">Списано мастерами</div><div class="kpi-value" style="color:var(--accent);">${totalUsedM.toFixed(1)} пог. м</div><div class="kpi-foot">Автоматически из карточек машин</div></div>
      <div class="kpi-card"><div class="kpi-label">Заканчиваются (&lt; 6 м)</div><div class="kpi-value" style="color:${lowCount ? 'var(--danger)' : 'var(--live)'};">${lowCount} рул.</div><div class="kpi-foot">${lowCount ? 'Пора докупить рулон' : 'Запаса достаточно'}</div></div>
    `;

    grid.innerHTML = '';
    (state.rolls || []).forEach((r) => {
      const u = getRollUsage(r.id);
      const isLow = u.left <= 6;
      const card = document.createElement('article');
      card.className = 'panel client-card';
      card.innerHTML = `
        <div class="client-top">
          <div>
            <div class="client-name">${esc(r.name)}</div>
            <div class="client-car">Остаток: <strong class="mono" style="color:${isLow ? 'var(--danger)' : 'var(--live)'};">${u.left} м</strong> из ${u.total} м (списано ${u.used} м)</div>
          </div>
          <span class="pill ${isLow ? 'pill-due' : 'pill-ok'}">${u.pct}%</span>
        </div>
        <div class="bar-track" style="height:10px;">
          <div class="bar-fill" style="width:${u.pct}%;background:${isLow ? 'var(--danger)' : 'var(--live)'};"></div>
        </div>
        <div class="field-row" style="margin-top:4px;">
          <div class="field" style="margin:0;">
            <label>Закупка за 1 пог. м (₽)</label>
            <input type="number" class="input mono" data-roll-cost="${esc(r.id)}" value="${r.costPerM}" />
          </div>
          <div class="field" style="margin:0;">
            <label>Длина рулона (м)</label>
            <input type="number" step="0.5" class="input mono" data-roll-total="${esc(r.id)}" value="${r.totalM}" />
          </div>
        </div>
        <div style="font-size:12px;color:var(--muted);">В деньгах на полке: <strong class="mono" style="color:var(--ink);">${rub(u.left * (Number(r.costPerM) || 0))}</strong></div>
      `;
      card.querySelector('[data-roll-cost]').onchange = (e) => {
        r.costPerM = Number(e.target.value) || 0;
        saveState();
        renderAll();
        toast(`Закупочная цена «${r.brand}» обновлена: ${rub(r.costPerM)}/м`);
      };
      card.querySelector('[data-roll-total]').onchange = (e) => {
        r.totalM = Number(e.target.value) || 15;
        saveState();
        renderAll();
      };
      grid.appendChild(card);
    });
  }

  // ── Vehicle Order Drawer ─────────────────────────────────────────────────
  function openOrderDrawer(orderId) {
    const o = state.orders.find((x) => x.id === orderId);
    if (!o) return;
    if (isMasterMode() && o.masterName !== activeMasterName) {
      toast(`Доступ ограничен: наряд закреплён за мастером ${o.masterName || 'не назначен'}`);
      return;
    }
    activeOrderId = orderId;
    renderOrderDrawer(o);
    document.getElementById('order-drawer-backdrop').classList.add('open');
  }

  function closeOrderDrawer() {
    activeOrderId = null;
    document.getElementById('order-drawer-backdrop').classList.remove('open');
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

    const rollOptions = '<option value="">Без плёнки (полировка / шумка)</option>' +
      (state.rolls || []).map((r) => {
        const u = getRollUsage(r.id);
        const label = !ownerMode
          ? `${r.name} (остаток ${u.left} м)`
          : `${r.name} — ${rub(r.costPerM)}/м (ост. ${u.left} м)`;
        return `<option value="${esc(r.id)}" ${o.rollId === r.id ? 'selected' : ''}>${esc(label)}</option>`;
      }).join('');

    drawer.innerHTML = `
      <div class="drawer-head">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="mono" style="color:var(--accent);font-weight:700;">#${esc(o.id)}</span>
            <span class="pill pill-ok">${esc(o.dueDate || 'В работе')}</span>
            ${o.bitrixId ? `<span class="pill pill-vip">Bitrix24 #${esc(o.bitrixId)}</span>` : ''}
            ${masterMode ? '<span class="pill pill-vip">Режим мастера</span>' : ''}
            ${managerMode ? '<span class="pill pill-vip">Режим менеджера</span>' : ''}
          </div>
          <h2 class="page-title" style="font-size:20px;margin-top:4px;">${esc(o.carModel)}</h2>
          <p class="page-sub">${esc(o.carColor || 'Цвет не указан')} · <span class="mono">${esc(o.carPlate || 'Без госномера')}</span>${o.carVin ? ` · VIN <span class="mono">${esc(o.carVin)}</span>` : ''}</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-close-drawer">Закрыть</button>
      </div>

      <div class="drawer-hero">
        <div class="sheet-grab" aria-hidden="true"></div>
        <img src="${esc(resolveCarImage(o.carModel, o.carImage))}" alt="${esc(o.carModel)}" />
      </div>

      <div class="drawer-jumps" aria-label="Разделы карточки">
        <button type="button" class="dj-pill active" data-dj="status">Статус</button>
        <button type="button" class="dj-pill" data-dj="map">Карта кузова</button>
        <button type="button" class="dj-pill" data-dj="econ">${masterMode ? 'Плёнка' : managerMode ? 'Оплата и бонусы' : 'Экономика'}</button>
        <button type="button" class="dj-pill" data-dj="photos">Фото</button>
      </div>

      <div class="drawer-section" data-dr-sec="status">
        <div class="section-title">Статус, бокс и клиент</div>
        <div class="field-row">
          <div class="field">
            <label>Этап воронки</label>
            <select id="dr-stage" class="input">
              ${STAGES.map((s) => `<option value="${s.id}" ${s.id === o.stage ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Рабочий бокс</label>
            <select id="dr-bay" class="input">
              <option value="">Без бокса</option>
              ${BAYS.map((b) => `<option value="${b.id}" ${Number(o.bayId) === b.id ? 'selected' : ''}>${esc(b.name)} · ${esc(b.spec)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label>Ответственный мастер</label>
            <select id="dr-master" class="input" ${masterMode ? 'disabled' : ''}>
              <option value="Не назначен" ${(!o.masterName || o.masterName === 'Не назначен') ? 'selected' : ''}>Не назначен</option>
              ${[...new Set([...MASTERS_LIST, o.masterName].filter((m) => m && m !== 'Не назначен'))]
                .map((m) => `<option value="${esc(m)}" ${o.masterName === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Срок выдачи</label>
            <input id="dr-due" class="input" value="${esc(o.dueDate || '')}" placeholder="Например: Завтра, 18:00" />
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label>Клиент</label>
            <input id="dr-client" class="input" value="${esc(masterMode ? o.clientName.split(' ')[0] : o.clientName)}" ${masterMode ? 'disabled' : ''} />
          </div>
          <div class="field">
            <label>Телефон</label>
            <input id="dr-phone" class="input mono" value="${esc(masterMode ? 'Скрыто (режим мастера)' : o.clientPhone)}" ${masterMode ? 'disabled' : ''} />
          </div>
        </div>
        ${masterMode ? '' : '<div id="dr-ops-actions" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;"></div>'}
        <div class="field">
          <label>Услуги в заказе</label>
          <div class="tag-row" style="margin-bottom:6px;">
            ${(o.services || []).map((s, i) => `
              <span class="tag" style="display:inline-flex;align-items:center;gap:5px;">
                ${esc(s)}
                ${masterMode ? '' : `<button type="button" data-del-svc="${i}" style="border:none;background:none;color:var(--danger);padding:0;font-weight:700;line-height:1;" title="Убрать услугу">×</button>`}
              </span>
            `).join('') || '<span class="page-sub">Услуги не выбраны</span>'}
          </div>
          ${masterMode ? '' : `
            <div style="display:flex;gap:6px;">
              <select id="dr-add-svc" class="input" style="flex:1;">
                <option value="">+ Добавить услугу из прайса...</option>
                ${CALC_SERVICES.map((s) => `<option value="${esc(s.title)}|${s.base}">${esc(s.title)} (+${rub(s.base)})</option>`).join('')}
              </select>
            </div>
          `}
        </div>
        <div class="field">
          <label>Заметка по машине (пожелания клиента, нюансы оклейки)</label>
          <textarea id="dr-notes" class="input" rows="2" placeholder="Например: аккуратно с кромками капота, клиент забирает после 19:00" style="resize:vertical;">${esc(o.notes || '')}</textarea>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;align-items:center;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-open-tracker">Трекер статуса для клиента</button>
            ${masterMode ? '' : '<button type="button" class="btn btn-ghost btn-sm" id="btn-print-act">Печать / PDF Акт приёмки</button>'}
            ${masterMode ? '' : '<button type="button" class="btn btn-live btn-sm" id="btn-ask-review">Запросить отзыв (2ГИС / Яндекс)</button>'}
          </div>
          ${ownerMode ? '<button type="button" class="btn btn-danger btn-sm" id="btn-delete-order">Удалить заказ</button>' : ''}
        </div>
      </div>

      ${masterMode ? '' : '<div id="dr-ops-comms"></div>'}

      ${masterMode ? `
        <div class="drawer-section">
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
              <div style="font-size:12.5px;color:var(--ink-2);">Итого списано: <strong class="mono">${econ.totalMeters} пог. м</strong></div>
              <div style="font-size:12px;color:var(--muted);">Закупочная цена и прибыль студии видны только владельцу</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:11.5px;color:var(--live);">Ваша выплата</div>
              <div class="mono" style="font-size:18px;font-weight:800;color:var(--live);">${Number(o.price) > 0 ? rub(econ.masterPay) : 'Укажет владелец'}</div>
            </div>
          </div>
        </div>
      ` : managerMode ? `
        <div class="drawer-section">
          <div class="section-title">
            <span>Оплата клиента и бонусы</span>
            <span class="pill pill-vip">Закупка и маржа скрыты</span>
          </div>
          <div class="field-row" style="margin-bottom:10px;">
            <div class="field" style="margin:0;">
              <label>Сумма клиенту (₽)</label>
              <input id="ec-price" class="input mono" type="number" value="${o.price}" />
            </div>
            <div class="field" style="margin:0;">
              <label>Предоплата внесена (₽)</label>
              <input id="ec-prepay" class="input mono" type="number" value="${o.prepayment || 0}" />
            </div>
          </div>
          <div class="econ-summary">
            <div>
              <div style="font-size:12px;color:var(--ink-2);">Предоплата: <strong class="mono">${rub(o.prepayment || 0)}</strong>${Number(o.bonusRedeemed) > 0 ? ` · Бонусы: <strong class="mono" style="color:var(--live);">−${rub(o.bonusRedeemed)}</strong>` : ''}</div>
              <div style="font-size:12px;color:var(--muted);">Себестоимость плёнки и чистая прибыль доступны только владельцу</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:11.5px;color:var(--ink-2);">Остаток с клиента</div>
              <div class="mono" style="font-size:18px;font-weight:800;color:var(--ink);">${rub(Math.max(0, (Number(o.price) || 0) - (Number(o.prepayment) || 0) - (Number(o.bonusRedeemed) || 0)))}</div>
            </div>
          </div>
          <div id="dr-ops-loyalty"></div>
        </div>
      ` : `
        <div class="drawer-section">
          <div class="section-title">
            <span>Плёнка, расход и чистая маржа</span>
            <span class="page-sub" style="margin:0;">${esc(econ.rollName)}</span>
          </div>
          <div class="field">
            <label>Рулон со склада (подтягивает закупочную цену за метр)</label>
            <select id="ec-roll" class="input">${rollOptions}</select>
          </div>
          <div class="econ-grid">
            <div class="field" style="margin:0;">
              <label>Сумма (₽)</label>
              <input id="ec-price" class="input mono" type="number" value="${o.price}" />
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
              <input id="ec-cons" class="input mono" type="number" value="${o.consumablesCost || 0}" />
            </div>
            <div class="field" style="margin:0;">
              <label>Предоплата внесена (₽)</label>
              <input id="ec-prepay" class="input mono" type="number" value="${o.prepayment || 0}" />
            </div>
          </div>
          <div class="econ-summary">
            <div>
              <div style="font-size:12px;color:var(--ink-2);">Плёнка: <strong class="mono">${econ.totalMeters} м × ${rub(econ.costPerM)} = ${rub(econ.filmCost)}</strong></div>
              <div style="font-size:12px;color:var(--muted);">Мастеру (${o.masterPct}%): <strong class="mono">${rub(econ.masterPay)}</strong>${Number(o.bonusRedeemed) > 0 ? ` · Бонусы: <strong class="mono" style="color:var(--live);">−${rub(o.bonusRedeemed)}</strong>` : ''} · Остаток с клиента: <strong class="mono" style="color:var(--ink);">${rub(Math.max(0, (Number(o.price) || 0) - (Number(o.prepayment) || 0) - (Number(o.bonusRedeemed) || 0)))}</strong></div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:11.5px;color:var(--live);">Чистый плюс (${econ.marginPct}%)</div>
              <div class="mono" style="font-size:18px;font-weight:800;color:var(--live);">${rub(econ.profit)}</div>
            </div>
          </div>
          <div id="dr-ops-loyalty"></div>
        </div>
      `}

      ${masterMode ? '' : `
        <div class="drawer-section" id="dr-ai-section">
          <div class="section-title">
            <span>ИИ-ассистент: отчёт или допродажа клиенту</span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-ghost btn-sm" id="btn-ai-upsell">Текст допродажи</button>
              <button type="button" class="btn btn-primary btn-sm" id="btn-ai-order-report">Отчёт «до / после»</button>
            </div>
          </div>
          <div class="ai-box" id="dr-ai-output">${esc(o.lastAiReport || 'Нажмите «Отчёт «до / после»» или «Текст допродажи», чтобы за 2 секунды подготовить готовое сообщение клиенту.')}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-copy-ai-report">Скопировать текст</button>
            <button type="button" class="btn btn-live btn-sm" id="btn-tg-ai-report">Отправить черновик в TG</button>
          </div>
        </div>
      `}

      <div class="drawer-section">
        <div class="section-title">
          <span>Чек-лист работ мастера</span>
          <span class="page-sub" style="margin:0;">${checklist.filter((x) => x.done).length} / ${checklist.length}</span>
        </div>
        <div class="checklist-list">
          ${checklist.map((item, idx) => `
            <label class="check-row ${item.done ? 'done' : ''}">
              <input type="checkbox" data-check-idx="${idx}" ${item.done ? 'checked' : ''} />
              <span>${esc(item.text)}</span>
            </label>
          `).join('')}
        </div>
      </div>

      <div class="drawer-section">
        <div class="section-title">
          <span>Фото «до / после» (${photos.length})</span>
          <div style="display:flex;gap:6px;">
            <label class="btn btn-ghost btn-sm" style="cursor:pointer;">+ Фото «До»<input type="file" accept="image/*" id="inp-photo-before" style="display:none;" /></label>
            <label class="btn btn-live btn-sm" style="cursor:pointer;">+ Фото «После»<input type="file" accept="image/*" id="inp-photo-after" style="display:none;" /></label>
          </div>
        </div>
        ${photos.length
          ? `<div class="photo-grid">${photos.map((p, i) => `
              <div class="photo-tile">
                <img src="${esc(p.src)}" alt="${esc(p.tag)}" />
                <span class="photo-tag">${esc(p.tag)}</span>
                <button type="button" class="photo-del" data-del-photo="${i}" title="Удалить">×</button>
              </div>
            `).join('')}</div>`
          : '<div class="page-sub">Загрузите фото до/после прямо с телефона мастера — они привяжутся к карточке автомобиля.</div>'}
      </div>

      <div class="drawer-section">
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
                <span>${esc(z.label)}</span>
                <strong class="zone-badge">${esc(mark ? MARK_LABELS[mark] : '+ Отметить')}</strong>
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
          <div class="page-sub" style="margin:6px 0 0;">Клиент расписывается пальцем на экране — подпись сразу встанет в PDF Акт приёмки.</div>
        </div>
      </div>

      ${masterMode ? '' : `
        ${upsells.length ? `
          <div class="drawer-section">
            <div class="section-title">
              <span>Умная допродажа к этому авто</span>
              <span class="pill pill-vip">Нет в текущем заказе</span>
            </div>
            ${upsells.map((u, idx) => `
              <div class="upsell-card">
                <div>
                  <div style="font-weight:700;font-size:13px;">${esc(u.title)} · <span class="mono" style="color:var(--accent);">+${rub(u.price)}</span></div>
                  <div class="page-sub" style="margin:2px 0 0;">${esc(u.desc)}</div>
                </div>
                <button type="button" class="btn btn-primary btn-sm" data-add-upsell="${idx}">+ Добавить</button>
              </div>
            `).join('')}
          </div>
        ` : ''}
      `}
    `;

    drawer.querySelector('#btn-close-drawer').onclick = closeOrderDrawer;

    const persistChange = () => {
      const snap = {
        stage: o.stage,
        bayId: o.bayId,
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
      const prevBay = o.bayId;
      o.stage = drawer.querySelector('#dr-stage').value;
      const bayVal = drawer.querySelector('#dr-bay').value;
      o.bayId = bayVal ? Number(bayVal) : null;
      const rollSel = drawer.querySelector('#ec-roll');
      if (rollSel) {
        o.rollId = rollSel.value;
        const rObj = getRoll(o.rollId);
        if (rObj) o.filmCostPerM = rObj.costPerM;
      }
      const notesEl = drawer.querySelector('#dr-notes');
      if (notesEl) o.notes = notesEl.value;
      const dueEl = drawer.querySelector('#dr-due');
      if (dueEl) o.dueDate = dueEl.value.trim();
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
        if (clEl) o.clientName = clEl.value.trim() || o.clientName;
        if (phEl) o.clientPhone = phEl.value.trim();
        if (prEl) o.price = Number(prEl.value) || 0;
        if (consEl) o.consumablesCost = Number(consEl.value) || 0;
        if (prepayEl) o.prepayment = Number(prepayEl.value) || 0;
        if (pctEl) o.masterPct = Number(pctEl.value) || 0;
      }
      saveState();
      sbUpsertOrder(o);
      if (prevStage !== o.stage) {
        const stObj = STAGES.find((s) => s.id === o.stage);
        if (stObj) syncStageToBitrix(o, stObj.label);
        if (o.stage === 'ready') {
          window.OPS_MODULE?.onOrderCompleted?.(o);
        }
      }
      renderAll();
      renderOrderDrawer(o);

      const undoEdit = () => {
        Object.assign(o, snap);
        saveState();
        sbUpsertOrder(o);
        renderAll();
        if (activeOrderId === o.id) renderOrderDrawer(o);
        toast(`Откатили правку по ${o.carModel}`);
      };
      if (prevStage !== o.stage) {
        const stObj = STAGES.find((s) => s.id === o.stage);
        toast(`${o.carModel} → ${stObj ? stObj.label : o.stage}`, undoEdit);
      } else if (prevBay !== o.bayId) {
        const bObj = BAYS.find((b) => b.id === Number(o.bayId));
        toast(`${o.carModel} → ${bObj ? bObj.name : 'Без бокса'}`, undoEdit);
      } else if (masterMode && (mEl || wEl)) {
        toast(`Списано ${calcOrderEcon(o).totalMeters} м плёнки`, undoEdit);
      } else if (snap.filmMeters !== o.filmMeters || snap.price !== o.price || snap.masterName !== o.masterName) {
        toast(`Сохранено: ${o.carModel}`, undoEdit);
      }
    };

    ['#dr-stage', '#dr-bay', '#dr-master', '#dr-due', '#dr-notes', '#ec-roll', '#ec-price', '#ec-meters', '#ec-waste', '#ec-cons', '#ec-prepay', '#ec-pct', '#dr-client', '#dr-phone'].forEach((sel) => {
      const el = drawer.querySelector(sel);
      if (el) el.onchange = persistChange;
    });

    drawer.querySelectorAll('[data-del-svc]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.delSvc);
        const removed = o.services[idx];
        o.services.splice(idx, 1);
        saveState();
        sbUpsertOrder(o);
        renderAll();
        renderOrderDrawer(o);
        toast(`Убрана услуга: ${removed}`, () => {
          o.services.splice(idx, 0, removed);
          saveState();
          sbUpsertOrder(o);
          renderAll();
          if (activeOrderId === o.id) renderOrderDrawer(o);
          toast(`Вернули услугу: ${removed}`);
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
        sbUpsertOrder(o);
        renderAll();
        renderOrderDrawer(o);
        toast(`+ ${title} (+${rub(addPrice)})`, () => {
          o.services = prevServices;
          o.price = prevPrice;
          saveState();
          sbUpsertOrder(o);
          renderAll();
          if (activeOrderId === o.id) renderOrderDrawer(o);
          toast('Услуга отменена');
        });
      };
    }

    const delOrderBtn = drawer.querySelector('#btn-delete-order');
    if (delOrderBtn) {
      delOrderBtn.onclick = async () => {
        if (!confirm(`Удалить заказ ${o.carModel} (#${o.id})?`)) return;
        const backupOrder = JSON.parse(JSON.stringify(o));
        const backupIdx = state.orders.findIndex((x) => x.id === o.id);
        sessionDeletedIds.add(o.id);
        state.orders = state.orders.filter((x) => x.id !== o.id);
        saveState();
        if (cfg.sbConnected) {
          try {
            if (cfg.cloudProxy) {
              await fetch(`/api/orders?id=${encodeURIComponent(o.id)}`, { method: 'DELETE' });
            } else if (cfg.sbUrl && cfg.sbKey) {
              await fetch(`${cfg.sbUrl.replace(/\/$/, '')}/rest/v1/detailing_orders?id=eq.${encodeURIComponent(o.id)}`, {
                method: 'DELETE',
                headers: { apikey: cfg.sbKey, Authorization: `Bearer ${cfg.sbKey}` },
              });
            }
          } catch {}
        }
        closeOrderDrawer();
        renderAll();
        toast(`Удалён заказ ${backupOrder.carModel}`, () => {
          sessionDeletedIds.delete(backupOrder.id);
          state.orders.splice(Math.max(0, backupIdx), 0, backupOrder);
          saveState();
          sbUpsertOrder(backupOrder);
          renderAll();
          toast(`Восстановлен: ${backupOrder.carModel}`);
        });
      };
    }

    drawer.querySelectorAll('[data-check-idx]').forEach((cb) => {
      cb.onchange = () => {
        checklist[Number(cb.dataset.checkIdx)].done = cb.checked;
        o.checklist = checklist;
        saveState();
        sbUpsertOrder(o);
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
          sbUpsertOrder(o);
          renderOrderDrawer(o);
          toast(`Фото «${tag}» добавлено`);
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
        o.photos.splice(Number(btn.dataset.delPhoto), 1);
        saveState();
        sbUpsertOrder(o);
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
        sbUpsertOrder(o);
        renderAll();
        renderOrderDrawer(o);
        toast(`Добавлено в заказ: ${u.title} (+${rub(u.price)})`);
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
      sbUpsertOrder(o);
      renderOrderDrawer(o);
    };

    drawer.querySelectorAll('.car-zone, .zone-btn').forEach((zoneEl) => {
      zoneEl.onclick = () => toggleBodyZone(zoneEl.dataset.zone);
    });

    const aiBtn = drawer.querySelector('#btn-ai-order-report');
    if (aiBtn) {
      aiBtn.onclick = async () => {
        const box = drawer.querySelector('#dr-ai-output');
        box.textContent = 'Генерируем живой отчёт по автомобилю...';
        const fallback = `${o.clientName.split(' ')[0]}, добрый день! На связи ${cfg.brand}.\n\nПо вашему ${o.carModel} (${o.carColor || 'кузов'}) работы идут по графику: сейчас этап «${(STAGES.find((s) => s.id === o.stage) || STAGES[0]).label}» (${(o.services || []).join(', ')}). Сделали фото под студийным светом — кромки и глянец выглядят идеально.\n\nОриентир по выдаче: ${o.dueDate || 'завтра вечером'}. Как закончим финальный контроль, сразу напишем!`;
        const prompt = `Напиши короткое, вежливое, живое сообщение от управляющего студии "${cfg.brand}"${cfg.city ? ' (' + cfg.city + ')' : ''} клиенту ${o.clientName} о ходе работ с ${o.carModel}. Услуги: ${(o.services || []).join(', ')}. Этап: ${(STAGES.find((s) => s.id === o.stage) || STAGES[0]).label}. Срок: ${o.dueDate}. 3 предложения.`;
        const text = await callGemini(prompt, fallback);
        o.lastAiReport = text;
        saveState();
        box.textContent = text;
        toast(cfg.aiKey ? 'Отчёт сгенерирован через Gemini' : 'Отчёт готов');
      };
    }

    const aiUpBtn = drawer.querySelector('#btn-ai-upsell');
    if (aiUpBtn) {
      aiUpBtn.onclick = async () => {
        const box = drawer.querySelector('#dr-ai-output');
        const targetUp = upsells[0] || UPSELL_CATALOG[0];
        box.textContent = 'Подбираем деликатную допродажу...';
        const fallback = `${o.clientName.split(' ')[0]}, добрый день! Пока ваш ${o.carModel} стоит у нас в боксе ${cfg.brand}, можем заодно сделать «${targetUp.title}» (${rub(targetUp.price)}). ${targetUp.desc}, и вам не придётся отдельно загонять машину второй раз. Добавить к текущему наряду?`;
        const text = await callGemini(`Напиши короткое предложение допродажи "${targetUp.title}" (${rub(targetUp.price)}) для ${o.carModel} в студии "${cfg.brand}". 2-3 предложения.`, fallback);
        o.lastAiReport = text;
        saveState();
        box.textContent = text;
        toast('Текст допродажи готов');
      };
    }

    const cpAi = drawer.querySelector('#btn-copy-ai-report');
    if (cpAi) cpAi.onclick = async () => { await copyToClipboard(drawer.querySelector('#dr-ai-output').textContent); toast('Текст скопирован'); };

    const tgAi = drawer.querySelector('#btn-tg-ai-report');
    if (tgAi) {
      tgAi.onclick = async () => {
        const txt = `Черновик для ${o.clientName} (${o.carModel}):\n\n` + drawer.querySelector('#dr-ai-output').textContent;
        const r = await sendTelegram(txt);
        if (r.ok) toast('Черновик отправлен в Telegram');
        else showTelegramPreviewModal('Черновик сообщения клиенту', txt);
      };
    }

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
        sbUpsertOrder(o);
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
          sbUpsertOrder(o);
          toast('Подпись очищена');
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
    const firstName = (o.clientName || 'Добрый день').split(' ')[0];
    const msg = `${firstName}, добрый день! На связи ${cfg.brand}.\n\nКак вам результат по вашему ${o.carModel}? Если всё на 5 из 5 — будем очень благодарны за пару слов на Яндекс.Картах или в 2ГИС, это сильно помогает нашей студии!\n\nА если вдруг заметили хоть малейшее замечание — напишите сразу сюда, всё оперативно проверим и поправим без вопросов.`;
    const digits = String(o.clientPhone || '').replace(/\D/g, '');
    const waUrl = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    const body = document.getElementById('tg-preview-body');
    if (!body) return;
    body.innerHTML = `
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
    body.querySelector('#btn-copy-rev').onclick = async () => { await copyToClipboard(msg); toast('Текст запроса отзыва скопирован'); };
    document.getElementById('tg-preview-modal').classList.add('open');
  }

  function openTrackerModal(o) {
    const idx = STAGES.findIndex((s) => s.id === o.stage);
    const body = document.getElementById('tracker-modal-body');
    const url = new URL(window.location.href);
    url.searchParams.set('brand', cfg.brand);
    if (cfg.city) url.searchParams.set('city', cfg.city);
    else url.searchParams.delete('city');
    url.searchParams.set('track', o.id);

    body.innerHTML = `
      <div class="drawer-head" style="margin-bottom:12px;">
        <div>
          <div class="page-sub" style="margin:0;">Так клиент видит статус своей машины с телефона</div>
          <h2 class="page-title" style="font-size:18px;margin-top:3px;">${esc(cfg.brand)} · Трекер #${esc(o.id)}</h2>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-close-tracker">Закрыть</button>
      </div>
      <div class="tracker-card">
        <img src="${esc(resolveCarImage(o.carModel, o.carImage))}" alt="${esc(o.carModel)}" style="width:100%;height:170px;object-fit:cover;" />
        <div style="padding:14px;">
          <div style="font-size:16px;font-weight:700;">${esc(o.carModel)}</div>
          <div class="page-sub">${esc(o.carPlate || '')} · ${(o.services || []).map(esc).join(', ')}</div>
          <div class="tracker-steps">
            ${STAGES.map((s, i) => `
              <div class="tracker-step ${i < idx ? 'done' : i === idx ? 'current' : ''}">
                <span class="mono">${i < idx ? '✓' : i === idx ? '●' : '○'}</span>
                <span>${esc(s.label)}</span>
              </div>
            `).join('')}
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:8px;border-top:1px solid var(--border);">
            <span class="page-sub" style="margin:0;">Ориентир выдачи: <strong style="color:var(--ink);">${esc(o.dueDate || 'Уточняется')}</strong></span>
            <button type="button" class="btn btn-primary btn-sm" id="btn-copy-tracker-link">Скопировать ссылку клиенту</button>
          </div>
        </div>
      </div>
    `;
    body.querySelector('#btn-close-tracker').onclick = () => document.getElementById('tracker-modal').classList.remove('open');
    body.querySelector('#btn-copy-tracker-link').onclick = async () => { await copyToClipboard(url.toString()); toast('Ссылка трекера скопирована'); };
    document.getElementById('tracker-modal').classList.add('open');
  }

  function printAcceptanceAct(o) {
    const defects = o.defects || {};
    const rows = BODY_ZONES.filter((z) => defects[z.id])
      .map((z) => `<tr><td style="border:1px solid #bbb;padding:6px;">${esc(z.label)}</td><td style="border:1px solid #bbb;padding:6px;">${esc(MARK_LABELS[defects[z.id]])}</td></tr>`)
      .join('');
    document.getElementById('print-act').innerHTML = `
      <h2 style="margin:0 0 6px;">АКТ ПРИЁМКИ-ПЕРЕДАЧИ АВТОМОБИЛЯ #${esc(o.id)}</h2>
      <p style="margin:0 0 14px;color:#444;">Студия: <strong>${esc(cfg.brand)}</strong>${cfg.city ? ' (' + esc(cfg.city) + ')' : ''} · Дата: ${new Date().toLocaleDateString('ru-RU')}</p>
      <table style="width:100%;border-collapse:collapse;margin-bottom:14px;">
        <tr><td style="border:1px solid #bbb;padding:6px;"><strong>Автомобиль</strong></td><td style="border:1px solid #bbb;padding:6px;">${esc(o.carModel)} (${esc(o.carColor)})</td></tr>
        <tr><td style="border:1px solid #bbb;padding:6px;"><strong>Госномер / VIN</strong></td><td style="border:1px solid #bbb;padding:6px;">${esc(o.carPlate)} / ${esc(o.carVin || '—')}</td></tr>
        <tr><td style="border:1px solid #bbb;padding:6px;"><strong>Клиент</strong></td><td style="border:1px solid #bbb;padding:6px;">${esc(o.clientName)}, ${esc(o.clientPhone)}</td></tr>
        <tr><td style="border:1px solid #bbb;padding:6px;"><strong>Согласованные работы</strong></td><td style="border:1px solid #bbb;padding:6px;">${esc((o.services || []).join(', '))}</td></tr>
        <tr><td style="border:1px solid #bbb;padding:6px;"><strong>Стоимость</strong></td><td style="border:1px solid #bbb;padding:6px;"><strong>${rub(o.price)}</strong></td></tr>
      </table>
      <h3 style="margin:12px 0 6px;">Осмотр кузова при приёмке</h3>
      <table style="width:100%;border-collapse:collapse;margin-bottom:24px;">
        <tr><th style="border:1px solid #bbb;padding:6px;text-align:left;">Элемент</th><th style="border:1px solid #bbb;padding:6px;text-align:left;">Отметка</th></tr>
        ${rows || '<tr><td colspan="2" style="border:1px solid #bbb;padding:6px;">Видимых повреждений ЛКП при приёмке не зафиксировано</td></tr>'}
      </table>
      <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:36px;gap:20px;">
        <div>
          ${o.clientSignature ? `<div style="margin-bottom:4px;"><img src="${esc(o.clientSignature)}" alt="Подпись клиента" style="height:56px;filter:invert(1);" /></div>` : ''}
          <div>Сдал (Клиент): _______________________</div>
        </div>
        <div>Принял (Мастер ${esc(o.masterName)}): _______________________</div>
      </div>
    `;
    window.print();
  }

  // ── Clients & VIP View ───────────────────────────────────────────────────
  function renderClients() {
    const grid = document.getElementById('vip-grid');
    grid.innerHTML = '';

    // Merge static VIP clients + live cars from state.orders (supports multiple cars per client!)
    const byKey = new Map();
    state.clients.forEach((c) => {
      const key = (c.phone || c.name).replace(/\D/g, '') || c.name.toLowerCase();
      byKey.set(key, { ...c, cars: [c.car + (c.plate ? ' · ' + c.plate : '')] });
    });
    state.orders.forEach((o) => {
      if (!o.clientName || o.clientName.startsWith('Заявка')) return;
      const key = (o.clientPhone || o.clientName).replace(/\D/g, '') || o.clientName.toLowerCase();
      const carLabel = o.carModel + (o.carPlate ? ' · ' + o.carPlate : '');
      if (byKey.has(key)) {
        const entry = byKey.get(key);
        if (!entry.cars.some((x) => x.startsWith(o.carModel))) {
          entry.cars.push(carLabel);
          entry.visits = Math.max(entry.visits, entry.cars.length);
        }
      } else {
        byKey.set(key, {
          id: 'CL-' + o.id,
          name: o.clientName,
          phone: o.clientPhone || '',
          car: o.carModel,
          plate: o.carPlate || '',
          cars: [carLabel],
          ltv: Number(o.price) || 0,
          visits: 1,
          lastService: (o.services || [])[0] || 'Детейлинг',
          lastVisitDate: 'Активный заказ',
          nextTouchDays: 14,
          touchReason: 'Контрольный осмотр через 14 дней после выдачи авто',
          vip: (Number(o.price) || 0) >= 150000,
        });
      }
    });

    [...byKey.values()].forEach((c) => {
      const isDue = c.nextTouchDays <= 0;
      const multiCars = c.cars && c.cars.length > 1;
      const card = document.createElement('article');
      card.className = 'panel client-card';
      card.dataset.clientPhone = c.phone || '';
      card.dataset.clientName = c.name || '';
      card.innerHTML = `
        <div class="client-top">
          <div>
            <div class="client-name">${esc(c.name)} ${multiCars ? `<span class="pill pill-vip" style="margin-left:4px;">${c.cars.length} авто</span>` : ''}</div>
            <div class="client-car">${multiCars ? c.cars.map((x) => esc(x)).join(' / ') : `${esc(c.car)} · <span class="mono">${esc(c.plate)}</span>`}</div>
          </div>
          <span class="pill ${isDue ? 'pill-due' : 'pill-ok'}">${isDue ? 'Пора вернуть' : 'Через ' + c.nextTouchDays + ' дн.'}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--ink-2);">
          <span>LTV: <strong class="mono" style="color:var(--ink);">${rub(c.ltv)}</strong> (${c.visits} виз.)</span>
          <span class="mono">${esc(c.lastVisitDate)}</span>
        </div>
        <div style="font-size:12.5px;color:var(--muted);background:var(--surface-2);padding:8px 10px;border-radius:8px;border:1px solid var(--border);">
          ${esc(c.touchReason)}
        </div>
        <div class="ai-box" id="vip-msg-${esc(c.id)}" style="${c.lastMsg ? '' : 'display:none;'}">${esc(c.lastMsg || '')}</div>
        <div class="client-actions" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:auto;">
          <button type="button" class="btn btn-primary btn-sm" data-gen="${esc(c.id)}">Сообщение возврата (AI)</button>
          <button type="button" class="btn btn-live btn-sm" data-tg="${esc(c.id)}">Черновик в TG</button>
          <button type="button" class="btn btn-ghost btn-sm" data-wa="${esc(c.id)}">WhatsApp</button>
        </div>
      `;
      card.querySelector('[data-gen]').onclick = async () => {
        const box = card.querySelector(`#vip-msg-${c.id}`);
        box.style.display = 'block';
        box.textContent = 'Подбираем деликатное сообщение для VIP-клиента...';
        const fallback = `${c.name.split(' ')[0]}, добрый день! С вами управляющий ${cfg.brand}.\n\nПосмотрели по истории обслуживания: на вашем ${c.car} делали «${c.lastService}» уже ${c.lastVisitDate}. Чтобы покрытие дальше держало сильный гидрофоб, рекомендуем заехать на плановую профилактику — для постоянных клиентов делаем комплексную мойку и обновление топа за 3 часа.\n\nПодсказать свободное окно на этой неделе?`;
        const msg = await callGemini(`Напиши деликатное сообщение возврата от "${cfg.brand}" клиенту ${c.name} (${c.car}, ${c.lastService} ${c.lastVisitDate}). 3 предложения.`, fallback);
        c.lastMsg = msg;
        saveState();
        box.textContent = msg;
        toast('Сообщение возврата готово');
      };
      card.querySelector('[data-tg]').onclick = async () => {
        const txt = c.lastMsg || `Напоминание по VIP: ${c.name} (${c.car}) — ${c.touchReason}`;
        const r = await sendTelegram(`Возврат VIP (${c.name}, ${c.phone}):\n\n${txt}`);
        if (r.ok) toast('Отправлено в Telegram');
        else showTelegramPreviewModal(`Возврат VIP · ${c.name}`, txt);
      };
      card.querySelector('[data-wa]').onclick = () => {
        const digits = (c.phone || '').replace(/\D/g, '');
        const txt = c.lastMsg || `Добрый день, ${c.name.split(' ')[0]}! На связи ${cfg.brand}.`;
        window.open(`https://wa.me/${digits}?text=${encodeURIComponent(txt)}`, '_blank', 'noopener');
      };
      grid.appendChild(card);
    });
    window.OPS_MODULE?.renderLoyaltyPanel?.();
    window.OPS_MODULE?.enhanceClientCards?.();
  }

  // ── Calculator View ──────────────────────────────────────────────────────
  function renderCalculator() {
    const clsWrap = document.getElementById('calc-class-tabs');
    clsWrap.innerHTML = '';
    CALC_CLASSES.forEach((cl) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'class-btn' + (cl.id === calcClassId ? ' active' : '');
      btn.innerHTML = `<div class="class-btn-title">${esc(cl.label)}</div><div class="class-btn-sub">${esc(cl.sub)}</div>`;
      btn.onclick = () => { calcClassId = cl.id; renderCalculator(); };
      clsWrap.appendChild(btn);
    });

    const cl = CALC_CLASSES.find((x) => x.id === calcClassId) || CALC_CLASSES[0];
    const svcWrap = document.getElementById('calc-svc-list');
    svcWrap.innerHTML = '';

    let total = 0, totalMeters = 0, totalDays = 0;
    const picked = [];
    CALC_SERVICES.forEach((s) => {
      const price = Math.round((s.base * cl.mult) / 1000) * 1000;
      const isSel = calcSelected.has(s.id);
      if (isSel) {
        total += price;
        totalMeters += s.meters * (cl.mult > 1.15 ? 1.1 : 1);
        totalDays += s.days;
        picked.push({ ...s, price });
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'svc-item' + (isSel ? ' selected' : '');
      btn.innerHTML = `<div><div class="svc-title">${esc(s.title)}</div><div class="svc-meta">${esc(s.meta)}</div></div><div class="svc-price">${rub(price)}</div>`;
      btn.onclick = () => { if (calcSelected.has(s.id)) calcSelected.delete(s.id); else calcSelected.add(s.id); renderCalculator(); };
      svcWrap.appendChild(btn);
    });

    const filmCost = Math.round(totalMeters * 4800);
    const masterPay = Math.round(total * 0.28);
    const margin = Math.max(0, total - filmCost - masterPay - 5000);
    const daysLabel = Math.max(1, Math.ceil(totalDays));

    document.getElementById('calc-total-price').textContent = rub(total);
    document.getElementById('calc-total-margin').textContent = !isOwnerMode() ? 'Скрыто' : rub(margin);
    document.getElementById('calc-film-info').textContent = `Расход плёнки: ${totalMeters.toFixed(1)} пог. м · Срок работ: ${daysLabel} дн.`;
    const stP = document.getElementById('calc-sticky-price');
    const stM = document.getElementById('calc-sticky-margin');
    if (stP) stP.textContent = rub(total);
    if (stM) stM.textContent = !isOwnerMode() ? `${daysLabel} дн.` : `маржа +${rub(margin)}`;

    const carName = document.getElementById('calc-car-name').value.trim() || 'ваш автомобиль';
    const clientName = document.getElementById('calc-client-name').value.trim() || 'Добрый день';
    const lines = picked.map((p, i) => `${i + 1}. ${p.title} — ${rub(p.price)}`);
    document.getElementById('calc-kp-text').textContent = [
      `${clientName}, подготовили расчёт для ${carName} в ${cfg.brand}${cfg.city ? ' (' + cfg.city + ')' : ''}:`,
      '',
      ...(lines.length ? lines : ['Выберите услуги слева, чтобы сформировать смету.']),
      '',
      `Итого: ${rub(total)}`,
      `Ориентировочный срок: ${daysLabel} дн.`,
      'В стоимость входит приёмка с картой осмотра ЛКП, фотоотчёт по этапам и контрольный осмотр через 14 дней.',
      '',
      'Подсказать ближайший свободный бокс?',
    ].join('\n');
  }

  // ── Analytics View (Talmo-style interactive charts + period switcher) ────
  let finChartMetric = 'revenue'; // 'revenue' | 'profit' | 'film' | 'load'
  let finChartWeeks = 6; // 6 | 12
  let finSelectedBar = null;

  function renderAnalytics() {
    const totalRev = state.orders.reduce((s, o) => s + (Number(o.price) || 0), 0);
    const totalFilm = state.orders.reduce((s, o) => s + calcOrderEcon(o).filmCost, 0);
    const totalFilmMeters = state.orders.reduce((s, o) => s + calcOrderEcon(o).totalMeters, 0);
    const totalMasters = state.orders.reduce((s, o) => s + calcOrderEcon(o).masterPay, 0);
    const totalTax = state.orders.reduce((s, o) => s + calcOrderEcon(o).taxAmount, 0);
    const totalProfit = state.orders.reduce((s, o) => s + calcOrderEcon(o).profit, 0);
    const marginPctAll = totalRev > 0 ? Math.round((totalProfit / totalRev) * 100) : 0;
    const busyBaysCnt = new Set(state.orders.filter((o) => o.bayId && o.stage !== 'ready').map((o) => Number(o.bayId))).size;
    const bayLoadPct = Math.round((busyBaysCnt / BAYS.length) * 100);
    const taxPct = Math.max(0, Math.min(50, Number(cfg.taxPct) || 0));
    const curSym = getCurObj().sym;
    const planTarget = Number(cfg.planTarget) || 2500000;
    const planPct = Math.min(100, Math.round((totalRev / Math.max(1, planTarget)) * 100));

    let planBox = document.getElementById('fin-plan-box');
    const finGrid = document.getElementById('fin-kpi-grid');
    if (!planBox && finGrid) {
      planBox = document.createElement('div');
      planBox.id = 'fin-plan-box';
      planBox.className = 'panel';
      planBox.style.marginBottom = '16px';
      finGrid.insertAdjacentElement('beforebegin', planBox);
    }
    if (planBox) {
      const pCirc = 175.93;
      const pOffset = (pCirc * (1 - planPct / 100)).toFixed(2);
      planBox.innerHTML = `
        <div class="fin-plan-top">
          <div class="fin-plan-ring-wrap">
            <div class="fin-ring" aria-hidden="true">
              <svg viewBox="0 0 64 64"><circle class="fr-bg" cx="32" cy="32" r="28"/><circle class="fr-fg" cx="32" cy="32" r="28" stroke-dasharray="175.93" stroke-dashoffset="${pOffset}"/></svg>
              <span>${planPct}%</span>
            </div>
            <div>
              <div class="section-title" style="margin-bottom:4px;">Финансовый план месяца</div>
              <div class="fin-plan-sub">
                <span>Выполнено: <strong class="mono">${rub(totalRev)}</strong></span>
                <span class="fin-sep">·</span>
                <span>Осталось: <strong class="mono">${rub(Math.max(0, planTarget - totalRev))}</strong></span>
              </div>
            </div>
          </div>
          <div class="fin-plan-goal">
            <label for="inp-plan-target">Цель (${esc(curSym)})</label>
            <input id="inp-plan-target" class="input mono" type="number" step="100000" value="${Math.round(planTarget * getCurObj().rate)}" />
          </div>
        </div>
        <div class="bar-track" style="height:6px;margin:14px 0;"><div class="bar-fill" style="width:${planPct}%;background:var(--live);"></div></div>
        <div class="fin-tax-row">
          <div class="fin-tax-lbl">Налог с выручки (%)</div>
          <div class="fin-tax-controls">
            ${[0, 6, 15, 20].map((v) => `<button type="button" class="btn btn-sm ${taxPct === v ? 'btn-primary' : 'btn-ghost'}" data-tax-preset="${v}">${v}%</button>`).join('')}
            <input id="inp-tax-pct" class="input mono" type="number" min="0" max="50" step="1" value="${taxPct}" aria-label="Свой процент налога" />
          </div>
        </div>
      `;
      planBox.querySelector('#inp-plan-target').onchange = (e) => {
        const entered = Number(e.target.value) || 0;
        cfg.planTarget = Math.max(100000, Math.round(entered / getCurObj().rate) || 2500000);
        saveCfg();
        renderAnalytics();
      };
      planBox.querySelectorAll('[data-tax-preset]').forEach((btn) => {
        btn.onclick = () => {
          const prevTax = cfg.taxPct;
          cfg.taxPct = Number(btn.dataset.taxPreset) || 0;
          saveCfg();
          renderAll();
          toast(cfg.taxPct > 0 ? `Налог установлен: ${cfg.taxPct}%` : 'Учёт налога отключён (0%)', () => {
            cfg.taxPct = prevTax;
            saveCfg();
            renderAll();
            toast(`Налог возвращён: ${prevTax}%`);
          });
        };
      });
      planBox.querySelector('#inp-tax-pct').onchange = (e) => {
        cfg.taxPct = Math.max(0, Math.min(50, Number(e.target.value) || 0));
        saveCfg();
        renderAll();
      };
    }

    document.getElementById('fin-kpi-grid').innerHTML = `
      <div class="kpi-card kpi-hero-accent">
        <div class="kpi-label">Чистая прибыль студии</div>
        <div class="kpi-value" style="color:var(--live);">${rub(totalProfit)}</div>
        <div class="kpi-foot"><span class="kpi-delta-pill">${marginPctAll}% маржа</span> · чистыми на руки</div>
      </div>
      <div class="kpi-card"><div class="kpi-label">Общая выручка</div><div class="kpi-value">${rub(totalRev)}</div><div class="kpi-foot">${state.orders.length} активных авто</div></div>
      <div class="kpi-card"><div class="kpi-label">Закупка плёнки</div><div class="kpi-value" style="color:var(--accent);">${rub(totalFilm)}</div><div class="kpi-foot">Расход ${totalFilmMeters.toFixed(1)} пог. м</div></div>
      <div class="kpi-card"><div class="kpi-label">Фонд оплаты мастерам</div><div class="kpi-value">${rub(totalMasters)}</div><div class="kpi-foot">${taxPct > 0 ? 'Налог ' + taxPct + '%: ' + rub(totalTax) : 'Без учёта налога'}</div></div>
    `;

    // Interactive Talmo-style Charts Panel (Area/Line + Weekly Bars)
    let chartsSec = document.getElementById('fin-charts-section');
    if (!chartsSec && finGrid) {
      chartsSec = document.createElement('div');
      chartsSec.id = 'fin-charts-section';
      chartsSec.className = 'fin-charts-section';
      finGrid.insertAdjacentElement('afterend', chartsSec);
    }
    if (chartsSec) {
      const nW = finChartWeeks;
      const weekMults12 = [0.68, 0.74, 0.71, 0.82, 0.79, 0.88, 0.84, 0.91, 0.86, 0.95, 0.92, 1.0];
      const mults = weekMults12.slice(12 - nW);
      const today = new Date();
      const weekLabels = mults.map((_, i) => {
        if (i === nW - 1) return 'Тек.';
        const d = new Date(today.getTime() - (nW - 1 - i) * 7 * 86400000);
        return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' }).replace('.', '');
      });

      const metricsMeta = {
        revenue: {
          label: 'Выручка',
          sub: 'Динамика кассы (сплошная) vs чистая прибыль (пунктир)',
          color: '#f3f4f6',
          secColor: '#3dd68c',
          fmt: (v) => rub(v),
          shortFmt: (v) => `${Math.round((v * getCurObj().rate) / 1000)}к`,
          primary: mults.map((m) => Math.round(totalRev * m)),
          secondary: mults.map((m, idx) => Math.round(totalProfit * (m * (0.94 + (idx % 3) * 0.03))))
        },
        profit: {
          label: 'Чистая прибыль',
          sub: 'Чистая маржа студии по неделям после плёнки и % мастерам',
          color: '#3dd68c',
          secColor: '#9da4b2',
          fmt: (v) => rub(v),
          shortFmt: (v) => `${Math.round((v * getCurObj().rate) / 1000)}к`,
          primary: mults.map((m, idx) => Math.round(totalProfit * (idx === nW - 1 ? 1 : m * 0.97))),
          secondary: mults.map((m) => Math.round(totalMasters * m))
        },
        film: {
          label: 'Расход плёнки',
          sub: 'Списание полиуретана (пог. м) vs себестоимость закупки',
          color: '#e63946',
          secColor: '#f0b45a',
          fmt: (v) => `${Number(v).toFixed(1)} м`,
          shortFmt: (v) => `${Math.round(v)}м`,
          primary: mults.map((m, idx) => Number((Math.max(12, totalFilmMeters) * (idx === nW - 1 ? 1 : m)).toFixed(1))),
          secondary: mults.map((m) => Number((Math.max(10, totalFilmMeters) * m * 0.78).toFixed(1)))
        },
        load: {
          label: 'Загрузка боксов',
          sub: 'Средний % занятости 4 рабочих постов за неделю',
          color: '#6cb4ff',
          secColor: '#3dd68c',
          fmt: (v) => `${Math.round(v)}%`,
          shortFmt: (v) => `${Math.round(v)}%`,
          primary: mults.map((m, idx) => idx === nW - 1 ? bayLoadPct : Math.min(98, Math.max(42, Math.round(bayLoadPct * m + 8)))),
          secondary: mults.map(() => 75)
        }
      };

      const curM = metricsMeta[finChartMetric] || metricsMeta.revenue;
      const selIdx = (finSelectedBar !== null && finSelectedBar < nW) ? finSelectedBar : (nW - 1);
      const selVal = curM.primary[selIdx];
      const prevVal = curM.primary[Math.max(0, selIdx - 1)] || selVal || 1;
      const deltaPct = selIdx > 0 ? Math.round(((selVal - prevVal) / Math.max(1, prevVal)) * 100) : 0;

      // Build responsive SVG Area/Line chart (viewBox 440 x 172)
      const W = 440, H = 172, padL = 44, padR = 14, padT = 16, padB = 28;
      const innerW = W - padL - padR;
      const innerH = H - padT - padB;
      const maxY = Math.max(1, ...curM.primary, ...curM.secondary) * 1.12;
      const xAt = (i) => padL + (nW === 1 ? innerW / 2 : (i / (nW - 1)) * innerW);
      const yAt = (v) => padT + innerH - (v / maxY) * innerH;

      const buildSmoothPath = (arr) => arr.map((v, i) => {
        const x = xAt(i), y = yAt(v);
        if (i === 0) return `M ${x.toFixed(1)} ${y.toFixed(1)}`;
        const px = xAt(i - 1), py = yAt(arr[i - 1]);
        const cx = ((px + x) / 2).toFixed(1);
        return `C ${cx} ${py.toFixed(1)}, ${cx} ${y.toFixed(1)}, ${x.toFixed(1)} ${y.toFixed(1)}`;
      }).join(' ');

      const linePath = buildSmoothPath(curM.primary);
      const secPath = buildSmoothPath(curM.secondary);
      const areaPath = `${linePath} L ${xAt(nW - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;

      const yTicks = [0, 0.5, 1].map((t) => {
        const val = maxY * t;
        const y = yAt(val);
        return `
          <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,0.06)" stroke-dasharray="3 4"/>
          <text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="#6c7382" font-size="10" font-family="var(--font-mono)">${esc(curM.shortFmt(val))}</text>
        `;
      }).join('');

      const xLabelsSvg = weekLabels.map((lbl, i) => {
        if (nW === 12 && i % 2 === 1 && i !== nW - 1) return '';
        return `<text x="${xAt(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" fill="${i === selIdx ? '#f3f4f6' : '#6c7382'}" font-size="10" font-weight="${i === selIdx ? '700' : '500'}">${esc(lbl)}</text>`;
      }).join('');

      const dotsSvg = curM.primary.map((v, i) => {
        const active = i === selIdx;
        return `<circle class="fc-dot ${active ? 'is-active' : ''}" data-fin-bar="${i}" cx="${xAt(i).toFixed(1)}" cy="${yAt(v).toFixed(1)}" r="${active ? 5 : 3.2}" fill="${active ? curM.color : '#12141a'}" stroke="${curM.color}" stroke-width="${active ? 2.5 : 1.8}"/>`;
      }).join('');

      const maxBar = Math.max(1, ...curM.primary);
      const barsHtml = curM.primary.map((v, i) => {
        const hPct = Math.max(10, Math.round((v / maxBar) * 100));
        const active = i === selIdx;
        return `
          <button type="button" class="fb-col ${active ? 'is-active' : ''}" data-fin-bar="${i}" title="${esc(weekLabels[i])}: ${esc(curM.fmt(v))}">
            <span class="fb-val mono">${active ? esc(curM.shortFmt(v)) : ''}</span>
            <span class="fb-bar-track">
              <span class="fb-bar" style="height:${hPct}%;${active ? `background:${curM.color};` : ''}"></span>
            </span>
            <span class="fb-lbl">${esc(nW === 12 && i % 2 === 1 && !active ? '' : weekLabels[i])}</span>
          </button>
        `;
      }).join('');

      chartsSec.innerHTML = `
        <div class="fin-charts-toolbar">
          <div class="seg-pills fin-metric-tabs">
            ${Object.entries(metricsMeta).map(([k, m]) => `<button type="button" class="seg-btn ${finChartMetric === k ? 'is-active' : ''}" data-fin-metric="${k}">${m.label}</button>`).join('')}
          </div>
          <div class="seg-pills">
            <button type="button" class="seg-btn ${finChartWeeks === 6 ? 'is-active' : ''}" data-fin-weeks="6">6 нед</button>
            <button type="button" class="seg-btn ${finChartWeeks === 12 ? 'is-active' : ''}" data-fin-weeks="12">12 нед</button>
          </div>
        </div>

        <div class="fin-charts-grid">
          <div class="panel fin-chart-card">
            <div class="fc-head">
              <div>
                <div class="section-title" style="margin:0;">${esc(curM.label)}</div>
                <div class="page-sub" style="margin:2px 0 0;">${esc(curM.sub)}</div>
              </div>
              <div class="fc-readout">
                <strong class="mono">${esc(curM.fmt(selVal))}</strong>
                <span class="${deltaPct >= 0 ? 'is-up' : 'is-down'}">${esc(weekLabels[selIdx])} · ${deltaPct >= 0 ? '+' : ''}${deltaPct}%</span>
              </div>
            </div>
            <svg class="fc-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(curM.label)}">
              <defs>
                <linearGradient id="fcAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="${curM.color}" stop-opacity="0.22"/>
                  <stop offset="100%" stop-color="${curM.color}" stop-opacity="0.01"/>
                </linearGradient>
              </defs>
              ${yTicks}
              <path d="${areaPath}" fill="url(#fcAreaGrad)"/>
              <path d="${secPath}" fill="none" stroke="${curM.secColor}" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.65"/>
              <path d="${linePath}" fill="none" stroke="${curM.color}" stroke-width="2.2" stroke-linecap="round"/>
              ${dotsSvg}
              ${xLabelsSvg}
            </svg>
          </div>

          <div class="panel fin-chart-card">
            <div class="fc-head">
              <div>
                <div class="section-title" style="margin:0;">По неделям</div>
                <div class="page-sub" style="margin:2px 0 0;">Нажмите на столбец для детализации</div>
              </div>
              <div class="fc-readout">
                <strong class="mono">${esc(curM.fmt(selVal))}</strong>
                <span>${esc(weekLabels[selIdx])}</span>
              </div>
            </div>
            <div class="fb-bars">${barsHtml}</div>
          </div>
        </div>
      `;

      chartsSec.querySelectorAll('[data-fin-metric]').forEach((b) => {
        b.onclick = () => { finChartMetric = b.dataset.finMetric; renderAnalytics(); };
      });
      chartsSec.querySelectorAll('[data-fin-weeks]').forEach((b) => {
        b.onclick = () => { finChartWeeks = Number(b.dataset.finWeeks) || 6; finSelectedBar = null; renderAnalytics(); };
      });
      chartsSec.querySelectorAll('[data-fin-bar]').forEach((el) => {
        el.onclick = () => { finSelectedBar = Number(el.dataset.finBar); renderAnalytics(); };
      });
    }

    const groups = { 'Полиуретан PPF': 0, 'Полировка / Керамика': 0, 'Шумоизоляция / Тонировка': 0, 'Антихром / Прочее': 0 };
    state.orders.forEach((o) => {
      const txt = (o.services || []).join(' ').toLowerCase();
      if (txt.includes('ppf') || txt.includes('оклейк') || txt.includes('полиуретан')) groups['Полиуретан PPF'] += Number(o.price) || 0;
      else if (txt.includes('полиров') || txt.includes('керамик')) groups['Полировка / Керамика'] += Number(o.price) || 0;
      else if (txt.includes('шумоиз') || txt.includes('тониров')) groups['Шумоизоляция / Тонировка'] += Number(o.price) || 0;
      else groups['Антихром / Прочее'] += Number(o.price) || 0;
    });
    const maxG = Math.max(1, ...Object.values(groups));
    document.getElementById('fin-services-bars').innerHTML = Object.entries(groups)
      .map(([k, v]) => `<div class="bar-row"><div class="bar-row-top"><span>${esc(k)}</span><strong class="mono">${rub(v)}</strong></div><div class="bar-track"><div class="bar-fill" style="width:${Math.round((v / maxG) * 100)}%"></div></div></div>`)
      .join('');

    const byMaster = {};
    state.orders.forEach((o) => {
      const m = o.masterName || 'Не назначен';
      if (!byMaster[m]) byMaster[m] = { rev: 0, pay: 0, cnt: 0 };
      byMaster[m].rev += Number(o.price) || 0;
      byMaster[m].pay += calcOrderEcon(o).masterPay;
      byMaster[m].cnt += 1;
    });
    const maxM = Math.max(1, ...Object.values(byMaster).map((x) => x.rev));
    document.getElementById('fin-masters-bars').innerHTML = Object.entries(byMaster)
      .sort((a, b) => b[1].rev - a[1].rev)
      .map(([m, d]) => `<div class="bar-row"><div class="bar-row-top"><span>${esc(m)} (${d.cnt} авто)</span><span class="mono"><strong>${rub(d.rev)}</strong> · выплата ${rub(d.pay)}</span></div><div class="bar-track"><div class="bar-fill" style="width:${Math.round((d.rev / maxM) * 100)}%;background:var(--live);"></div></div></div>`)
      .join('');
  }

  // ── Integrations View ────────────────────────────────────────────────────
  function renderIntegrations() {
    document.getElementById('sql-preview').textContent = SQL_SCHEMA;
    document.getElementById('sb-url').value = cfg.sbUrl;
    document.getElementById('sb-key').value = cfg.sbKey;
    document.getElementById('tg-token').value = cfg.tgToken;
    document.getElementById('tg-chat').value = cfg.tgChat;
    document.getElementById('ai-key').value = cfg.aiKey;
    document.getElementById('ai-model').value = cfg.aiModel;
    document.getElementById('cfg-brand').value = cfg.brand;
    document.getElementById('cfg-city').value = cfg.city;

    const b24Url = document.getElementById('b24-url');
    if (b24Url) b24Url.value = cfg.b24Webhook;
    const b24Badge = document.getElementById('b24-badge');
    if (b24Badge) {
      b24Badge.textContent = cfg.b24Connected ? 'Подключён' : 'Готово к связке';
      b24Badge.className = 'pill ' + (cfg.b24Connected ? 'pill-ok' : 'pill-vip');
    }
    const b24Log = document.getElementById('b24-log');
    if (b24Log) b24Log.textContent = bitrixLogs.join('\n');

    const sbB = document.getElementById('sb-badge');
    sbB.textContent = cfg.sbConnected ? 'Cloud Live' : 'Локально';
    sbB.className = 'pill ' + (cfg.sbConnected ? 'pill-ok' : 'pill-vip');

    const tgB = document.getElementById('tg-badge');
    tgB.textContent = cfg.tgConnected ? 'Подключён' : 'Не подключён';
    tgB.className = 'pill ' + (cfg.tgConnected ? 'pill-ok' : 'pill-vip');

    const aiB = document.getElementById('ai-badge');
    aiB.textContent = cfg.aiConnected ? cfg.aiModel : 'Демо-генератор';
    aiB.className = 'pill ' + (cfg.aiConnected ? 'pill-ok' : 'pill-vip');
  }

  function openNewOrderModal(preselectBay) {
    const masterMode = isMasterMode();
    newOrderPhotoData = null;
    const modal = document.querySelector('#new-order-modal .modal');
    if (!modal) return;
    const rollOpts = '<option value="">Без плёнки (полировка / шумка)</option>' +
      (state.rolls || []).map((r) => {
        const u = getRollUsage(r.id);
        const lbl = masterMode ? `${r.name} (остаток ${u.left} м)` : `${r.name} — ${rub(r.costPerM)}/м (ост. ${u.left} м)`;
        return `<option value="${esc(r.id)}">${esc(lbl)}</option>`;
      }).join('');
    const bayOpts = '<option value="">Без бокса (в очередь / приёмка)</option>' +
      BAYS.map((b) => {
        const busy = state.orders.find((o) => Number(o.bayId) === b.id && o.stage !== 'ready');
        const statusTxt = busy ? ` — занят (${busy.carModel})` : ' — СВОБОДЕН';
        return `<option value="${b.id}" ${Number(preselectBay) === b.id ? 'selected' : ''}>${esc(b.name)} · ${esc(b.spec)}${esc(statusTxt)}</option>`;
      }).join('');

    modal.innerHTML = `
      <div class="drawer-head" style="margin-bottom:12px;">
        <div>
          <h2 class="page-title" style="font-size:18px;">${masterMode ? `Принять авто в работу (${esc(activeMasterName)})` : 'Принять автомобиль в работу'}</h2>
          <p class="page-sub">${masterMode ? 'Быстрая приёмка с телефона: авто сразу закрепится за вами и появится у владельца в CRM и Telegram.' : 'Машина сразу попадёт в воронку и при необходимости займёт выбранный бокс.'}</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-close-new-modal">Закрыть</button>
      </div>
      <form id="new-order-form">
        <div class="field-row">
          <div class="field">
            <label>Марка и модель *</label>
            <input name="carModel" class="input" required placeholder="Например: BMW X5 G05" />
          </div>
          <div class="field">
            <label>Госномер</label>
            <input name="carPlate" class="input mono" placeholder="М 777 КР 123" />
          </div>
        </div>
        ${masterMode ? `
          <div class="field-row">
            <div class="field">
              <label>Рабочий бокс</label>
              <select name="bayId" class="input">${bayOpts}</select>
            </div>
            <div class="field">
              <label>Имя клиента (необязательно)</label>
              <input name="clientName" class="input" placeholder="Например: Алексей" />
            </div>
          </div>
        ` : `
          <div class="field-row">
            <div class="field">
              <label>Клиент *</label>
              <input name="clientName" class="input" required placeholder="Дмитрий" />
            </div>
            <div class="field">
              <label>Телефон</label>
              <input name="clientPhone" class="input mono" placeholder="+7 988 000-00-00" />
            </div>
          </div>
        `}
        <div class="field">
          <label>Услуги (нажмите быстрые кнопки или напишите свои)</label>
          <div class="tag-row" id="quick-svc-chips" style="margin-bottom:8px;">
            ${MASTER_QUICK_SERVICES.map((s) => `<button type="button" class="btn btn-ghost btn-sm" data-qsvc="${esc(s)}" style="padding:4px 9px;font-size:11.5px;">+ ${esc(s)}</button>`).join('')}
          </div>
          <input name="services" id="new-order-services" class="input" value="${masterMode ? '' : 'Полная оклейка PPF, Керамика'}" placeholder="Выберите кнопками выше или введите через запятую" />
        </div>
        <div class="field-row">
          <div class="field">
            <label>Рулон плёнки со склада</label>
            <select name="rollId" class="input">${rollOpts}</select>
          </div>
          <div class="field">
            <label>Расход плёнки (пог. м)</label>
            <input name="filmMeters" class="input mono" type="number" step="0.5" value="${masterMode ? '0' : '16'}" />
          </div>
        </div>
        ${masterMode ? `
          <div class="field-row">
            <div class="field">
              <label>Заметка при приёмке (сколы, нюансы)</label>
              <input name="notes" class="input" placeholder="Например: скол на переднем бампере" />
            </div>
            <div class="field">
              <label>Фото «До» с телефона</label>
              <label class="btn btn-ghost btn-sm" style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;width:100%;justify-content:center;padding:8px 10px;">
                <span id="new-photo-label">📷 Сделать / выбрать фото</span>
                <input type="file" accept="image/*" capture="environment" id="new-order-photo" style="display:none;" />
              </label>
            </div>
          </div>
          <input type="hidden" name="masterName" value="${esc(activeMasterName)}" />
          <input type="hidden" name="price" value="0" />
          <input type="hidden" name="clientPhone" value="" />
        ` : `
          <div class="field-row">
            <div class="field">
              <label>Сумма клиенту (₽)</label>
              <input name="price" class="input mono" type="number" value="240000" />
            </div>
            <div class="field">
              <label>Рабочий бокс</label>
              <select name="bayId" class="input">${bayOpts}</select>
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label>Ответственный мастер</label>
              <select name="masterName" class="input">
                <option value="Не назначен">Не назначен</option>
                ${MASTERS_LIST.map((m) => `<option value="${esc(m)}" ${m === 'Денис Кравцов' ? 'selected' : ''}>${esc(m)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Заметка по заказу</label>
              <input name="notes" class="input" placeholder="Пожелания клиента, срок" />
            </div>
          </div>
        `}
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
          <button type="button" class="btn btn-ghost" id="btn-cancel-new-modal">Отмена</button>
          <button type="submit" class="btn btn-primary">${masterMode ? 'Принять в работу' : 'Добавить в воронку'}</button>
        </div>
      </form>
    `;

    modal.querySelector('#btn-close-new-modal').onclick = closeNewOrderModal;
    modal.querySelector('#btn-cancel-new-modal').onclick = closeNewOrderModal;

    const svcInput = modal.querySelector('#new-order-services');
    modal.querySelectorAll('[data-qsvc]').forEach((chip) => {
      chip.onclick = () => {
        const sName = chip.dataset.qsvc;
        const list = svcInput.value.split(',').map((x) => x.trim()).filter(Boolean);
        const idx = list.indexOf(sName);
        if (idx >= 0) {
          list.splice(idx, 1);
          chip.classList.remove('btn-primary');
          chip.classList.add('btn-ghost');
        } else {
          list.push(sName);
          chip.classList.remove('btn-ghost');
          chip.classList.add('btn-primary');
        }
        svcInput.value = list.join(', ');
      };
    });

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
            if (lbl) lbl.textContent = '✅ Фото прикреплено';
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      };
    }

    modal.querySelector('#new-order-form').onsubmit = handleNewOrderSubmit;
    document.getElementById('new-order-modal').classList.add('open');
  }

  function handleNewOrderSubmit(e) {
    e.preventDefault();
    const masterMode = isMasterMode();
    const fd = new FormData(e.target);
    const bayId = fd.get('bayId') ? Number(fd.get('bayId')) : null;
    const imgs = ['assets/bmw-m4.jpg', 'assets/porsche-cayenne.jpg', 'assets/merc-g63.jpg', 'assets/audi-rs6.jpg'];
    const rollId = String(fd.get('rollId') || '').trim();
    const rollObj = getRoll(rollId);
    const meters = Number(fd.get('filmMeters')) || 0;
    const svcs = String(fd.get('services') || '').split(',').map((s) => s.trim()).filter(Boolean);
    const assignedMaster = masterMode ? activeMasterName : String(fd.get('masterName') || 'Не назначен').trim();
    const newOrder = {
      id: 'RD-' + String(Math.floor(2500 + Math.random() * 7000)),
      carModel: String(fd.get('carModel') || '').trim(),
      carPlate: String(fd.get('carPlate') || '').trim(),
      carColor: 'Уточнить при приёмке',
      carImage: newOrderPhotoData || pickCarImage(String(fd.get('carModel') || '').trim()),
      clientName: String(fd.get('clientName') || '').trim() || (masterMode ? 'Клиент (приёмка мастера)' : 'Клиент'),
      clientPhone: masterMode ? '' : String(fd.get('clientPhone') || '').trim(),
      services: svcs.length ? svcs : ['Приёмка / уточнить услуги'],
      stage: bayId ? 'work' : (masterMode ? 'inspect' : 'new'),
      bayId,
      masterName: assignedMaster,
      price: masterMode ? 0 : (Number(fd.get('price')) || 0),
      prepayment: 0,
      rollId: rollId || (meters > 0 ? 'roll-suntek' : ''),
      filmMeters: meters,
      filmWasteMeters: 0,
      filmCostPerM: rollObj ? rollObj.costPerM : 4800,
      consumablesCost: masterMode ? 0 : 6000,
      masterPct: 30,
      dueDate: 'Уточнить',
      source: masterMode ? 'Мастер (веб)' : 'CRM',
      bitrixId: '',
      notes: String(fd.get('notes') || '').trim(),
      defects: {},
      checklist: DEFAULT_CHECKLIST.map((item, idx) => ({ ...item, done: idx === 0 && Boolean(bayId) })),
      photos: newOrderPhotoData ? [{ tag: 'До', src: newOrderPhotoData }] : [],
    };
    state.orders.unshift(newOrder);
    saveState();
    sbUpsertOrder(newOrder);
    closeNewOrderModal();
    renderAll();
    toast(`Авто ${newOrder.carModel} добавлено в работу`);

    if (masterMode && (cfg.tgConnected || cfg.tgServerMode)) {
      const bayObj = BAYS.find((b) => b.id === bayId);
      sendTelegram([
        `🛠 Мастер ${assignedMaster} принял авто в работу (#${newOrder.id})`,
        `🚗 ${newOrder.carModel}${newOrder.carPlate ? ' · ' + newOrder.carPlate : ''}`,
        `📦 ${bayObj ? bayObj.name + ' (' + bayObj.spec + ')' : 'Приёмка и осмотр'}`,
        `🔧 ${newOrder.services.join(', ')}`,
        meters > 0 ? `🎞 Плёнка: ${rollObj ? rollObj.name : 'PPF'} — ${meters} м` : null,
        newOrder.notes ? `📝 ${newOrder.notes}` : null,
        '💰 Укажите сумму клиенту в карточке CRM.',
      ].filter(Boolean).join('\n'));
    }
  }

  function closeNewOrderModal() {
    document.getElementById('new-order-modal').classList.remove('open');
  }

  function switchView(viewId) {
    activeView = viewId;
    document.body.dataset.activeView = viewId;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const target = document.getElementById('view-' + viewId);
    if (target) target.classList.add('active');
    document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.view === viewId));
    const tabViews = new Set(['pipeline', 'inbox', 'calc', 'analytics']);
    document.querySelectorAll('.mob-tab[data-mob-view]').forEach((t) => t.classList.toggle('active', t.dataset.mobView === viewId));
    const moreTab = document.getElementById('mob-tab-more');
    if (moreTab) moreTab.classList.toggle('active', !tabViews.has(viewId));
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-scrim')?.classList.remove('open');
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (viewId === 'rolls') renderRolls();
    if (viewId === 'analytics') renderAnalytics();
    if (viewId === 'calc') renderCalculator();
    if (viewId === 'clients') renderClients();
    if (viewId === 'integrations') renderIntegrations();
    window.OPS_MODULE?.renderView?.(viewId);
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
    renderAnalytics();
    renderIntegrations();
  }

  async function pollCloudOrders() {
    if (!cfg.sbConnected || document.hidden) return;
    if (activeOrderId) return; // don't clobber open drawer while user is editing
    try {
      const r = cfg.cloudProxy
        ? await fetch('/api/orders', { cache: 'no-store' })
        : await fetch(`${cfg.sbUrl}/rest/v1/detailing_orders?select=*&order=updated_at.desc`, {
            headers: { apikey: cfg.sbKey, Authorization: `Bearer ${cfg.sbKey}` },
          });
      if (!r.ok) return;
      const rows = await r.json();
      if (!Array.isArray(rows) || !rows.length) return;
      const prevIds = state.orders.map((o) => [o.id, o.stage, o.price, o.filmMeters, o.masterName, o.bayId, o.prepayment || 0, (o.checklist || []).filter((c) => c.done).length].join(':')).join('|');
      const nextOrders = rows.map(rowToOrder).filter((o) => !sessionDeletedIds.has(o.id));
      const nextIds = nextOrders.map((o) => [o.id, o.stage, o.price, o.filmMeters, o.masterName, o.bayId, o.prepayment || 0, (o.checklist || []).filter((c) => c.done).length].join(':')).join('|');
      if (prevIds !== nextIds) {
        const added = nextOrders.find((n) => !state.orders.some((o) => o.id === n.id));
        state.orders = nextOrders;
        saveState();
        renderAll();
        if (added) {
          toast(`Прилетела новая заявка: ${added.carModel} (${added.source || 'Cloud'})`);
        }
      }
    } catch {}
  }

  async function hydrateFromCloudConfig() {
    if (!window.location.protocol.startsWith('http') || window.location.hostname.endsWith('github.io')) return;
    try {
      const resp = await fetch('/api/config', { cache: 'no-store' });
      if (!resp.ok) return;
      const data = await resp.json();
      let changed = false;
      if (data.sbUrl && data.sbKey) {
        cfg.sbUrl = data.sbUrl;
        cfg.sbKey = data.sbKey;
        cfg.sbConnected = true;
        cfg.cloudProxy = true;
        changed = true;
      }
      if (data.tgServerMode) {
        cfg.tgServerMode = true;
        if (data.tgChat && !cfg.tgChat) cfg.tgChat = data.tgChat;
        if (cfg.tgChat) cfg.tgConnected = true;
        changed = true;
        const hintEl = document.getElementById('tg-webhook-hint');
        if (hintEl) {
          hintEl.innerHTML = 'Бот <strong>@rd_tuningbot</strong> уже подключён на сервере! Откройте <a href="https://t.me/rd_tuningbot" target="_blank" rel="noopener" style="color:var(--accent);">t.me/rd_tuningbot</a>, нажмите /start, вставьте ваш Chat ID выше и нажмите «Проверить связь» — сообщение сразу прилетит (Bot Token вводить не нужно).';
        }
      }
      if (changed) saveCfg();
      if (cfg.sbConnected) {
        const r = cfg.cloudProxy
          ? await fetch('/api/orders', { cache: 'no-store' })
          : await fetch(`${cfg.sbUrl}/rest/v1/detailing_orders?select=*&order=updated_at.desc`, {
              headers: { apikey: cfg.sbKey, Authorization: `Bearer ${cfg.sbKey}` },
            });
        if (r.ok) {
          const rows = await r.json();
          if (rows.length > 0) {
            state.orders = rows.map(rowToOrder);
            saveState();
            window.OPS_MODULE?.reapplyAutoLeads?.();
          } else if (state.orders.length > 0) {
            if (cfg.cloudProxy) {
              await fetch('/api/orders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(state.orders.map(orderToRow)),
              });
            } else {
              await fetch(`${cfg.sbUrl}/rest/v1/detailing_orders`, {
                method: 'POST',
                headers: {
                  apikey: cfg.sbKey,
                  Authorization: `Bearer ${cfg.sbKey}`,
                  'Content-Type': 'application/json',
                  Prefer: 'resolution=merge-duplicates',
                },
                body: JSON.stringify(state.orders.map(orderToRow)),
              });
            }
          }
        }
      }
      renderAll();
      if (!window.__cloudPollTimer) {
        window.__cloudPollTimer = setInterval(pollCloudOrders, 5000);
      }
    } catch {}
  }

  function init() {
    ensureDynamicContainers();
    document.body.dataset.activeView = activeView;
    renderAll();
    hydrateFromCloudConfig();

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
    const moreBtn = document.getElementById('mob-tab-more');
    if (moreBtn) moreBtn.onclick = () => toggleMobileSidebar();
    const scrim = document.getElementById('sidebar-scrim');
    if (scrim) scrim.onclick = () => toggleMobileSidebar(false);

    document.getElementById('cloud-pill').onclick = () => { if (isOwnerMode()) switchView('integrations'); };
    document.getElementById('btn-mobile-menu').onclick = () => toggleMobileSidebar();

    const jumpKpBtn = document.getElementById('btn-calc-jump-kp');
    if (jumpKpBtn) {
      jumpKpBtn.onclick = () => {
        document.getElementById('calc-summary-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    }

    // Drawer quick section jump pills (smooth scroll inside mobile/desktop drawer)
    document.getElementById('order-drawer')?.addEventListener('click', (e) => {
      const pill = e.target.closest('.dj-pill');
      if (!pill) return;
      const drawer = document.getElementById('order-drawer');
      drawer.querySelectorAll('.dj-pill').forEach((p) => p.classList.toggle('active', p === pill));
      const key = pill.dataset.dj;
      let target = null;
      if (key === 'status') target = drawer.querySelector('[data-dr-sec="status"]');
      else if (key === 'map') target = drawer.querySelector('.drawer-section:has(.car-svg)');
      else if (key === 'econ') target = drawer.querySelector('.drawer-section:has(#ec-price), .drawer-section:has(#ec-meters)');
      else if (key === 'photos') target = drawer.querySelector('.drawer-section:has(.photo-grid), .drawer-section:has(#photo-upload)');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

    // Role switcher (Владелец / Менеджер / Мастер) — strictly disabled when logged in as staff!
    document.getElementById('role-owner').onclick = () => { if (isRoleSwitchLocked()) return; currentRole = 'owner'; renderAll(); toast('Режим: Владелец студии'); };
    const roleMgrBtn = document.getElementById('role-manager');
    if (roleMgrBtn) {
      roleMgrBtn.onclick = () => {
        if (isRoleSwitchLocked()) return;
        currentRole = 'manager';
        renderAll();
        toast('Режим менеджера — без маржи, ключей API, удаления и выгрузки базы');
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
    document.getElementById('role-master').onclick = () => { if (isRoleSwitchLocked()) return; currentRole = 'master'; renderAll(); toast(`Режим мастера (${activeMasterName}) — цены закупки и телефоны скрыты`); };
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
    const btnIntMTg = document.getElementById('btn-int-master-tg');
    if (btnIntMTg) btnIntMTg.onclick = async () => { await copyToClipboard(buildMasterTgUrl('')); toast('Ссылка на Telegram-бота для мастеров скопирована'); };
    const btnExportCsv = document.getElementById('btn-export-csv');
    if (btnExportCsv) btnExportCsv.onclick = exportOrdersCsv;

    // Search & filter
    document.getElementById('order-search').oninput = renderKanban;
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
          id: 'roll-' + Date.now(),
          name,
          brand: name.split(/\s+/)[0] || 'PPF',
          costPerM: Number(fd.get('costPerM')) || 4500,
          totalM: Number(fd.get('totalM')) || 15,
          baseUsedM: 0,
        });
        saveState();
        closeRoll();
        rollForm.reset();
        renderAll();
        toast(`Рулон «${name}» добавлен на склад`);
      };
    }

    // New order modal
    document.getElementById('btn-new-order').onclick = () => openNewOrderModal();
    document.getElementById('btn-close-new-modal').onclick = closeNewOrderModal;
    document.getElementById('btn-cancel-new-modal').onclick = closeNewOrderModal;
    document.getElementById('new-order-form').onsubmit = handleNewOrderSubmit;

    // Bitrix24 buttons
    const b24SimBtn = document.getElementById('btn-sim-b24-lead');
    if (b24SimBtn) b24SimBtn.onclick = simulateBitrixPull;
    const b24ConnBtn = document.getElementById('btn-b24-connect');
    if (b24ConnBtn) b24ConnBtn.onclick = connectBitrix24;
    const b24DemoBtn = document.getElementById('btn-b24-demo-pull');
    if (b24DemoBtn) b24DemoBtn.onclick = () => { simulateBitrixPull(); switchView('pipeline'); };

    // Simulate TG lead
    document.getElementById('btn-sim-tg-lead').onclick = () => {
      const sample = {
        id: 'RD-' + String(Math.floor(2500 + Math.random() * 7000)),
        carModel: 'Audi RS6 Performance',
        carPlate: 'Новая заявка',
        carColor: 'Nardo Grey',
        carImage: 'assets/audi-rs6.jpg',
        clientName: 'Заявка из TG-бота',
        clientPhone: '+7 918 555-91-10',
        services: ['Полная оклейка PPF (SunTek)', 'Керамика'],
        stage: 'new',
        bayId: null,
        masterName: 'Не назначен',
        price: 280000,
        rollId: 'roll-suntek',
        filmMeters: 16.5,
        filmWasteMeters: 0,
        filmCostPerM: 4800,
        consumablesCost: 8000,
        masterPct: 28,
        dueDate: 'Согласовать',
        source: 'Telegram Bot',
        bitrixId: '',
        notes: 'Пришло из Telegram: «Porsche 911, полная оклейка PPF + керамика, +79185559110»',
        defects: {},
      };
      state.orders.unshift(sample);
      saveState();
      sbUpsertOrder(sample);
      renderAll();
      toast('Прилетела новая заявка из Telegram-бота: Audi RS6 Performance');
    };

    ['btn-daily-tg-top', 'btn-daily-tg-side', 'btn-daily-tg-fin', 'btn-tg-report'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.onclick = triggerDailyReport;
    });

    ['calc-car-name', 'calc-client-name'].forEach((id) => { document.getElementById(id).oninput = renderCalculator; });
    document.getElementById('btn-calc-copy').onclick = async () => { await copyToClipboard(document.getElementById('calc-kp-text').textContent); toast('КП скопировано'); };
    document.getElementById('btn-calc-to-order').onclick = () => {
      const cl = CALC_CLASSES.find((x) => x.id === calcClassId) || CALC_CLASSES[0];
      const picked = CALC_SERVICES.filter((s) => calcSelected.has(s.id));
      const total = picked.reduce((sum, s) => sum + Math.round((s.base * cl.mult) / 1000) * 1000, 0);
      const meters = picked.reduce((sum, s) => sum + s.meters * (cl.mult > 1.15 ? 1.1 : 1), 0);
      const order = {
        id: 'RD-' + String(Math.floor(2500 + Math.random() * 7000)),
        carModel: document.getElementById('calc-car-name').value.trim() || 'Авто из калькулятора',
        carPlate: 'Расчёт КП',
        carColor: cl.label,
        carImage: 'assets/bmw-m4.jpg',
        clientName: document.getElementById('calc-client-name').value.trim() || 'Клиент',
        clientPhone: '',
        services: picked.map((p) => p.title),
        stage: 'new',
        bayId: null,
        masterName: 'Не назначен',
        price: total,
        rollId: meters > 0 ? 'roll-suntek' : '',
        filmMeters: Number(meters.toFixed(1)),
        filmWasteMeters: 0,
        filmCostPerM: 4800,
        consumablesCost: 5000,
        masterPct: 28,
        dueDate: 'Ждёт подтверждения',
        source: 'Калькулятор КП',
        bitrixId: '',
        notes: 'Создано из быстрого калькулятора КП',
        defects: {},
      };
      state.orders.unshift(order);
      saveState();
      sbUpsertOrder(order);
      renderAll();
      switchView('pipeline');
      toast('Заявка из калькулятора добавлена в воронку');
    };

    document.getElementById('btn-copy-sql').onclick = async () => { await copyToClipboard(SQL_SCHEMA); toast('SQL-схема скопирована'); };
    document.getElementById('btn-sb-connect').onclick = sbConnectAndSync;
    document.getElementById('btn-sb-disconnect').onclick = () => { cfg.sbConnected = false; saveCfg(); renderAll(); toast('Локальный режим'); };

    document.getElementById('btn-tg-test').onclick = async () => {
      cfg.tgToken = document.getElementById('tg-token').value.trim();
      cfg.tgChat = document.getElementById('tg-chat').value.trim();
      const testMsg = `${cfg.brand} CRM: проверка связи прошла успешно! Вы будете получать сюда сводку кассы, остатки плёнки и новые заявки.`;
      if (!cfg.tgChat) {
        showTelegramPreviewModal(`${cfg.brand} Bot · Проверка связи`, testMsg);
        return;
      }
      const r = await sendTelegram(testMsg);
      if (r.ok) {
        cfg.tgConnected = true;
        cfg.tgServerMode = Boolean(r.server);
        saveCfg();
        renderAll();
        toast('Telegram-бот подключён — сообщение пришло вам в чат!');
      } else {
        toast('Ошибка Telegram: ' + (r.desc || 'проверьте Bot Token и нажмите /start в боте'));
      }
    };

    document.getElementById('btn-tg-webhook').onclick = async () => {
      const token = document.getElementById('tg-token').value.trim() || '<BOT_TOKEN>';
      const origin = window.location.origin.startsWith('http') ? window.location.origin : 'https://ВАШ-САЙТ.netlify.app';
      const setUrl = `https://api.telegram.org/bot${token}/setWebhook?url=${encodeURIComponent(origin + '/api/tg-webhook')}`;
      await copyToClipboard(setUrl);
      toast('Ссылка setWebhook скопирована');
    };

    document.getElementById('btn-ai-test').onclick = async () => {
      cfg.aiKey = document.getElementById('ai-key').value.trim();
      cfg.aiModel = document.getElementById('ai-model').value;
      if (!cfg.aiKey) { toast('Введите Gemini API Key'); return; }
      const out = document.getElementById('ai-test-out');
      out.style.display = 'block';
      out.textContent = 'Проверяем подключение...';
      const txt = await callGemini(`Поздоровайся в 1 предложении как AI-ассистент студии "${cfg.brand}".`, '');
      if (txt) { cfg.aiConnected = true; saveCfg(); out.textContent = txt; renderAll(); toast('Gemini AI подключён'); }
      else out.textContent = 'Не удалось получить ответ. Проверьте ключ.';
    };

    const copyBrandUrl = async () => {
      const u = new URL(window.location.href);
      u.searchParams.delete('track');
      u.searchParams.set('brand', cfg.brand);
      u.searchParams.set('city', cfg.city);
      await copyToClipboard(u.toString());
      toast(`Ссылка для «${cfg.brand}» скопирована`);
    };
    document.getElementById('btn-save-brand').onclick = () => {
      cfg.brand = document.getElementById('cfg-brand').value.trim() || 'RD Tuning';
      cfg.city = document.getElementById('cfg-city').value.trim() || 'Краснодар';
      saveCfg();
      renderAll();
      toast(`Бренд обновлён: ${cfg.brand}`);
    };
    document.getElementById('btn-copy-brand-url').onclick = copyBrandUrl;
    document.getElementById('btn-share-brand').onclick = copyBrandUrl;

    document.getElementById('btn-clear-demo').onclick = () => {
      state.orders = [];
      state.clients = [];
      saveState();
      renderAll();
      toast('Демо-данные очищены — можно начинать с нуля');
    };
    document.getElementById('btn-restore-demo').onclick = () => {
      state = {
        orders: structuredClone(DEFAULT_ORDERS),
        clients: structuredClone(DEFAULT_CLIENTS),
        rolls: structuredClone(DEFAULT_ROLLS),
      };
      saveState();
      renderAll();
      toast('Демо-данные RD Tuning восстановлены');
    };

    document.getElementById('order-drawer-backdrop').onclick = (e) => { if (e.target.id === 'order-drawer-backdrop') closeOrderDrawer(); };
    document.getElementById('new-order-modal').onclick = (e) => { if (e.target.id === 'new-order-modal') closeNewOrderModal(); };
    document.getElementById('tracker-modal').onclick = (e) => { if (e.target.id === 'tracker-modal') document.getElementById('tracker-modal').classList.remove('open'); };

    const trackId = new URLSearchParams(window.location.search).get('track');
    if (trackId) {
      const target = state.orders.find((o) => o.id === trackId);
      if (target) openTrackerModal(target);
    }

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
      getState: () => state,
      getCalcKpText: () => document.getElementById('calc-kp-text')?.textContent || '',
      getCalcCatalog: () => ({ classes: CALC_CLASSES, services: CALC_SERVICES }),
      setSessionLock: (locked) => {
        sessionRoleLocked = Boolean(locked);
        renderRoleUi();
      },
      applyServerCrmState: (srv) => {
        if (!srv || !Array.isArray(srv.orders)) return;
        suppressServerPush = true;
        state.orders = srv.orders;
        if (Array.isArray(srv.clients) && srv.clients.length) state.clients = srv.clients;
        if (Array.isArray(srv.rolls) && srv.rolls.length) state.rolls = srv.rolls;
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
        suppressServerPush = false;
        renderAll();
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
          id: id || ('RD-' + String(Math.floor(2500 + Math.random() * 7000))),
          carModel: String(carModel || 'Новый автомобиль').trim(),
          carPlate: source || 'Заявка',
          carColor: 'Уточнить при приёмке',
          carImage: pickCarImage(carModel || ''),
          clientName: String(clientName || 'Клиент').trim(),
          clientPhone: String(clientPhone || '').trim(),
          services: Array.isArray(services) && services.length ? services : ['Уточнить услуги'],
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
        sbUpsertOrder(order);
        renderAll();
        return order;
      },
      ingestAutoLeads: (leads) => {
        if (!Array.isArray(leads) || !leads.length) return 0;
        const addedOrders = [];
        leads.forEach((ld) => {
          if (!ld || !ld.id || sessionDeletedIds.has(ld.id)) return;
          if (state.orders.some((o) => o.id === ld.id)) return;
          const newOrd = {
            id: ld.id,
            carModel: String(ld.carModel || 'Новая заявка').trim(),
            carPlate: ld.source || 'Автозаявка',
            carColor: 'Уточнить при приёмке',
            carImage: pickCarImage(ld.carModel || ''),
            clientName: String(ld.clientName || 'Клиент').trim(),
            clientPhone: String(ld.clientPhone || '').trim(),
            services: Array.isArray(ld.services) && ld.services.length ? ld.services : ['Заявка из ' + (ld.source || 'чата')],
            stage: 'new',
            bayId: null,
            masterName: 'Не назначен',
            price: Number(ld.price) || 0,
            prepayment: 0,
            bonusRedeemed: 0,
            rollId: '',
            filmMeters: 0,
            filmWasteMeters: 0,
            filmCostPerM: 4800,
            consumablesCost: 0,
            masterPct: 28,
            dueDate: 'Обработать заявку',
            source: ld.source || 'Чат',
            bitrixId: '',
            notes: String(ld.notes || '').trim(),
            defects: {},
          };
          state.orders.unshift(newOrd);
          addedOrders.push(newOrd);
        });
        if (addedOrders.length > 0) {
          saveState();
          addedOrders.forEach((ord) => sbUpsertOrder(ord));
          renderAll();
        }
        return addedOrders.length;
      },
      applyOrderBonus: (orderId, redeemedDelta) => {
        const target = state.orders.find((x) => x.id === orderId);
        if (!target) return null;
        target.bonusRedeemed = (Number(target.bonusRedeemed) || 0) + Math.abs(Number(redeemedDelta) || 0);
        saveState();
        sbUpsertOrder(target);
        renderAll();
        if (activeOrderId === target.id) renderOrderDrawer(target);
        return target;
      },
    };
  }

  document.addEventListener('DOMContentLoaded', init);
})();
