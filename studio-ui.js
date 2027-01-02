// Small presentation helpers shared by the CRM. Keep final values in the DOM
// so copying, accessibility and calculations never depend on animation frames.
const StudioMotion = (() => {
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const previous = new Map();
  const format = (n, kind) => kind === 'money' ? L.money(n) : Math.round(n) + (kind === 'percent' ? '%' : '');

  function figure(n, kind = 'count', key = '') {
    if (n == null) return '—';
    const value = Number(n) || 0;
    return `<span class="figure" data-number="${value}" data-unit="${kind}" data-counter="${key}"><span>${format(value,kind)}</span></span>`;
  }

  function play(root) {
    if (!root || reduced() || document.hidden || !root.getClientRects().length) return;
    const items = [];
    for (const el of root.querySelectorAll('.figure:not([data-played])')) {
      if (!el.getClientRects().length) continue;
      const {number, unit, counter} = el.dataset;
      const to = Number(number), from = counter ? previous.get(counter) || 0 : 0;
      if (counter) previous.set(counter, to);
      el.dataset.played = '1';
      if (from !== to) items.push({el, from, to, unit});
    }
    if (!items.length) return;
    const start = performance.now();
    function tick(now) {
      const t = Math.min(1, Math.max(0, (now - start) / 440));
      const done = t >= 1 || document.hidden || reduced();
      let active = false;
      for (const {el,from,to,unit} of items) {
        if (!el.isConnected) continue;
        if (done) { delete el.dataset.frame; continue; }
        active = true;
        const value = from + (to - from) * (1 - (1-t)**3);
        // Keep the precision stable while counting whole dollars.
        el.dataset.frame = unit==='money' && Number.isInteger(L.input(to))
          ? L.money(Math.round(value * L.rate) / L.rate) : format(value,unit);
      }
      if (active) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function enter(root, selector) {
    if (!root || reduced() || !root.animate) return;
    const cards = [...root.querySelectorAll(selector)].filter(el => el.getClientRects().length);
    cards.slice(0, 10).forEach((el,i) => el.animate([
      {opacity:.25, transform:'translateY(9px) scale(.993)'},
      {opacity:1, transform:'none'}
    ], {duration:315,delay:Math.min(i*31,155),easing:'cubic-bezier(.16,.84,.23,1)',fill:'backwards'}));
    play(root);
  }

  function moveCard(el, before) {
    if (!el || !before || reduced() || !el.animate) return;
    const after=el.getBoundingClientRect();
    el.animate([{transform:`translate(${before.left-after.left}px,${before.top-after.top}px) scale(.96)`},
      {transform:'none'}],{duration:320,easing:'cubic-bezier(.2,.8,.25,1)'});
  }
  return {figure, play, enter, moveCard};
})();

const ReportUI = (() => {
  const text = L.text;
  const {figure} = StudioMotion;
  const icons = {
    trend:'M3 17l7-7 4 4 7-8m-7 0h7v7',
    bar:'M5 20v-7m7 7V4m7 16V9',
    wallet:'M20 6H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h15V6ZM3 8V6a2 2 0 0 1 2-2l11-2v4m5 5h-5a2 2 0 0 0 0 4h5z',
    staff:'M14 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m6-9a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm7-8a4 4 0 0 1 0 8m6 9v-2a4 4 0 0 0-3-4',
    film:'M2 12a5 8 0 1 0 10 0 5 8 0 1 0-10 0m5-3v6M7 4h10a5 8 0 0 1 0 16H7',
    phone:'M5 3h4l2 5-3 2c1 3 3 5 6 6l2-3 5 2v4a2 2 0 0 1-2 2C10 21 3 14 3 5a2 2 0 0 1 2-2Z',
    time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
    chat:'M20 14a4 4 0 0 1-4 4H9l-5 3v-4a4 4 0 0 1-2-3V8a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4zM7 9h8m-8 4h5',
    inbox:'M3 13l4-9h10l4 9v7H3zM3 13h5l2 3h4l2-3h5',
    clipboard:'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 12h6m-6 4h4',
    chevron:'M6 9l6 6 6-6',
    missed:'M5 3h4l2 5-3 2c1 3 3 5 6 6l2-3 5 2v4a2 2 0 0 1-2 2C10 21 3 14 3 5a2 2 0 0 1 2-2ZM16 3l5 5m0-5-5 5',
    sliders:'M3 7h9m4 0h5M3 17h4m4 0h10M12 7a2 2 0 1 0 4 0 2 2 0 0 0-4 0M7 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
  };
  function icon(key) {
    return `<svg class="report-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`;
  }

  function ring(percent, label) {
    const value = Math.max(0, Math.min(100, percent || 0));
    return `<div class="report-ring"><svg viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="44"/><circle class="progress-arc" cx="50" cy="50" r="44" pathLength="100"
        stroke-dasharray="100" stroke-dashoffset="${100-value}" stroke-linecap="${value?'round':'butt'}"/>
      </svg><div><b>${figure(percent,'percent')}</b><small>${label}</small></div></div>`;
  }

  function kpi(label, amount, symbol, note = '') {
    const link={wallet:'all-due',staff:'fin-masters',trend:'profit',film:'film'}[symbol];
    const tag=link?'button':'div';
    return `<${tag} ${link?`type="button" data-detail="${link}"`:''} class="report-kpi report-${symbol}"><span>${icon(symbol)}${label}</span>
      <strong>${amount}</strong>${note?`<small>${note}</small>`:''}</${tag}>`;
  }

  function finance({stat, win, deltaCash, monthStat, planTarget, planPct, due, taxPct, marginPct, count, open}) {
    const comparison = deltaCash === null ? '' :
      `<span class="report-delta">${deltaCash>0?'+':''}${deltaCash}% ${win.prevLabel}</span>`;
    const closed = stat.sales ? `${marginPct}% ${text('от выручки')}` : text('По закрытым авто');
    return `<section class="report-hero finance-hero">
      <div class="report-hero-body"><div class="report-total">
        <h2>${win.cashLabel}</h2><strong>${figure(stat.cash,'money','cash')}</strong>
        <div class="report-date">${win.dateBadge} ${comparison}</div>
      </div>${ring(planPct,text('План'))}</div>
      <details class="report-settings" ${open?'open':''}>
        <summary><span>${text('План месяца')}</span><b>${L.money(monthStat.cash)} / ${L.money(planTarget)}</b>
          ${icon('sliders')}</summary>
        <div class="report-fields">
          <label>${text('Цель (')}${L.sym})<input id="inp-plan-target" class="input" type="number" step="0.01" value="${L.input(planTarget)}"></label>
          <div class="tax-options"><span>${text('Налог с выручки (%)')} · <b>${L.money(stat.tax)}</b></span>
            <div>${[0,6,15,20].map(v=>`<button type="button" aria-pressed="${v===taxPct}" data-tax-preset="${v}">${v}%</button>`).join('')}
            <input id="inp-tax-pct" class="input" type="number" min="0" max="50" step="1" value="${taxPct}" aria-label="${text('Свой процент налога')}"></div>
          </div>
        </div>
      </details>
    </section>
    <div class="report-kpis">
      ${kpi(text('Маржа периода'),figure(stat.profit,'money','profit'),'trend',closed)}
      ${kpi(text('Остаток к оплате'),figure(due,'money','due'), 'wallet',text('Все заказы')+' · '+count)}
      ${kpi(text('Фонд мастерам'),figure(stat.masters,'money','masters'),'staff',text('Завершено')+' · '+stat.count)}
      ${kpi(text('Закупка плёнки'),figure(stat.film,'money','film'),'film',stat.meters.toLocaleString(L.locale,{maximumFractionDigits:2})+' '+text('пог. м за период'))}
    </div>`;
  }

  function duration(n) {
    if(n == null) return '—';
    const min = text('мин');
    return n<60 ? n+' '+min : Math.floor(n/60)+(L.english?' h':' ч')+(n%60?' '+n%60+' '+min:'');
  }

  function rate(r, calls) {
    const count=r.accepted+r.missed;
    return calls ? (count ? Math.round(r.accepted/count*100) : null) : r.conversion;
  }

  // These are workload totals, not people. Keep them out of both rankings.
  function unassignedCard(title, symbol, fields) {
    if (!fields.length) return '';
    return `<aside class="report-unassigned">
      <h2>${icon(symbol)}${title}</h2>
      <dl>${fields.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
    </aside>`;
  }

  function unassignedInquiries(row, channel) {
    if (!row) return '';
    const fields = [];
    if (channel !== 'calls') {
      if (row.unanswered) fields.push([text('Диалоги без ответа'),figure(row.unanswered)]);
      if (row.handled) fields.push(
        [text('Обработано'),figure(row.handled)], [text('Записались'),figure(row.booked)],
        [text('Конверсия в запись'),figure(row.conversion,'percent')], [text('Первый ответ'),duration(row.avgMinutes)]
      );
    }
    if ((channel==='all' || channel==='calls') && row.accepted+row.missed) fields.push(
      [text('Принято звонков'),figure(row.accepted)], [text('Пропущено'),figure(row.missed)],
      [text('Доля принятых'),figure(rate(row,true),'percent')]
    );
    return unassignedCard(text('Без ответственного'),'inbox',fields);
  }

  function detailerPay(orders, economics, esc) {
    const byName = new Map();
    const empty = () => ({rev:0,pay:0,cnt:0});
    const pending = empty();
    for (const order of orders) {
      const name = (order.masterName || '').trim();
      const assigned = name && !/^(?:не назначен|не определ[её]н|без мастера|unassigned)$/i.test(name);
      if (assigned && !byName.has(name)) byName.set(name,empty());
      const group = assigned ? byName.get(name) : pending;
      group.rev += Number(order.price) || 0;
      group.pay += economics(order).masterPay;
      group.cnt++;
    }
    const people = [...byName.entries()].sort((a,b)=>b[1].rev-a[1].rev);
    const max = Math.max(1,people[0]?.[1].rev || 0);
    const staff = people.map(([name,d]) => `<div class="pay-line">
      <div><b>${esc(L.staffName(name))}</b><strong>${L.money(d.rev)}</strong></div>
      <span class="report-track" aria-hidden="true"><i style="width:${Math.round(d.rev/max*100)}%"></i></span>
      <small>${d.cnt} ${L.english && d.cnt===1 ? 'car' : text('авто')} <span>${text('Выплата')} ${L.money(d.pay)}</span></small>
    </div>`).join('');
    const unassigned = pending.cnt ? unassignedCard(text('Заказы без мастера'),'clipboard',[
      [text('Заказов'),figure(pending.cnt)], [text('Сумма заказов'),figure(pending.rev,'money')],
      [text('Расчётная выплата'),figure(pending.pay,'money')]
    ]) : '';
    return {staff,unassigned};
  }

  function team(summary, rows, channel, esc, expanded, detail={}) {
    const calls = channel === 'calls', hasCalls = calls || channel === 'all';
    const metrics = r => calls
      ? [[text('Принято звонков'),r.accepted],[text('Пропущено'),r.missed]]
      : [[text('Обработано'),r.handled],[text('Записались'),r.booked],[text('Без ответа'),r.unanswered],[text('Первый ответ'),duration(r.avgMinutes)],
        ...(hasCalls?[[text('Принято звонков'),r.accepted],[text('Пропущено'),r.missed]]:[])];
    const total = calls ? summary.accepted + summary.missed : summary.handled;
    const result = calls ? summary.accepted : summary.booked;
    const label = calls ? text('Принято звонков') : text('Конверсия в запись');
    const share = rate(summary,calls);
    const {channels=[],waiting=[],missed=[],fmtTime,queue}=detail;
    const names={vk:'VK',max:'MAX',avito:text('Авито'),whatsapp:'WhatsApp'};
    const sourceName=key=>esc(Object.hasOwn(names,key)?names[key]:String(key||text('Канал')));
    const action=(id,title,amount,items,symbol)=>{
      const tag=items.length?'button':'div';
      return `<${tag} class="shift-metric ${id} ${items.length?'available':''}"
        ${items.length?`type="button" data-queue="${id}" aria-controls="queue-${id}" aria-expanded="${queue===id}"`:''}>
        ${icon(symbol)}<span>${title}<strong>${amount}</strong></span>${items.length?icon('chevron'):''}
      </${tag}>`;
    };
    const list=(id,title,items,chat)=>!items.length?'':`<section class="team-queue report-card" id="queue-${id}" ${queue===id?'':'hidden'}>
      <h2>${title} · ${items.length}</h2>
      ${items.map(c=>`<button type="button" data-stat-${chat?'chat':'call'}="${esc(c.id)}">
        <span>${esc(L.display((chat?c.name:c.clientName||c.phone)||text('Клиент')))}</span>
        <small>${chat?sourceName(c.channel)+' · ':''}${esc(fmtTime(c.at))}</small>${icon('chevron')}
      </button>`).join('')}
    </section>`;
    const top = `<div class="team-overview">
      <section class="report-hero shift-conversion">
        <div class="shift-head">
          <div><h2>${calls?text('Доля принятых'):label}</h2><strong>${figure(share,'percent')}</strong></div>
          <div class="shift-pair">
            <span>${calls?text('Входящие звонки'):text('Обработано')} <b>${figure(total)}</b></span>
            <span>${calls?text('Принято'):text('Записались')} <b>${figure(result)}</b></span>
          </div>
        </div>
        <div class="shift-track" aria-hidden="true"><i style="width:${share||0}%"></i></div>
      </section>
      <section class="shift-metrics">
        ${calls?'':action('waiting',text('Без ответа'),figure(summary.unanswered),waiting,'chat')}
        ${hasCalls?action('missed',text('Пропущено'),figure(summary.missed),missed,'missed'):''}
        ${calls?'':action('speed',text('Первый ответ'),duration(summary.avgMinutes),[],'time')}
        ${hasCalls?action('answered',text('Принято звонков'),figure(summary.accepted),[],'phone'):''}
      </section>
    </div>${list('waiting',text('Ждут ответа'),waiting,true)}${list('missed',text('Пропущенные звонки'),missed,false)}`;
    const sources=channel==='all'?`<section class="report-card source-compare">
      <header><h2>${text('Записи по каналам')}</h2><small>${text('Записи / диалоги')}</small></header>
      ${channels.length?channels.map(item=>{
        const pct=Math.round(item.booked*100/item.handled);
        const key=Object.hasOwn(names,item.channel)?item.channel:null;
        const tag=key?'button':'div';
        return `<${tag} class="source-row" ${key?`type="button" data-stat-channel="${key}"`:''}>
          <span class="source-name">${sourceName(item.channel)}</span>
          <span class="shift-track" aria-hidden="true"><i style="width:${pct}%"></i></span>
          <b>${figure(pct,'percent')}</b>
          <span class="source-count">${item.booked} / ${item.handled}</span>
          ${key?icon('chevron'):''}
        </${tag}>`;
      }).join(''):`<p>${text('Нет обработанных диалогов')}</p>`}
    </section>`:`<button type="button" data-stat-channel="all" class="restore-channels">← ${text('Вернуть все каналы')}</button>`;
    const unassigned = unassignedInquiries(rows.find(r=>r.id==='unassigned'),channel);
    const cards = rows.filter(r=>r.id!=='unassigned').map(r=>{
      const pct = rate(r,calls);
      const name = L.staffName(r.name);
      const initials = name.trim().split(/\s+/).slice(0,2).map(part=>part.charAt(0)).join('').toUpperCase();
      const quiet = calls ? !(r.accepted+r.missed) : !r.handled;
      const sub = calls ? `${text('Принято')} ${r.accepted} · ${text('Пропущено')} ${r.missed}` :
        !quiet ? `${text('Обработано')} ${r.handled} · ${text('Записались')} ${r.booked}` :
          r.unanswered ? text('Без ответа')+' · '+r.unanswered : hasCalls && (r.accepted+r.missed)
            ? text('Звонки')+' · '+(r.accepted+r.missed) : text('Нет данных за период');
      return `<details class="team-person" data-staff-id="${esc(r.id)}" ${expanded.has(r.id)?'open':''}>
        <summary><span class="report-avatar" aria-hidden="true">${esc(initials)}</span>
          <span class="team-info"><b>${esc(name)}</b><small>${sub}</small>
            ${pct==null?'':`<span class="report-track" aria-hidden="true"><i style="width:${pct}%"></i></span>`}</span>
          <strong>${figure(pct,'percent')}</strong>${icon('chevron')}
        </summary>
        <dl>${metrics(r).map(([label,v])=>`<div><dt>${label}</dt><dd>${v}</dd></div>`).join('')}</dl>
      </details>`;
    }).join('');
    const staff = cards ? `<section class="report-card team-list"><div class="people-head"><h2>${text('По сотрудникам')}</h2>
      ${rows.filter(r=>r.id!=='unassigned').length>1 ? `<button type="button" data-expand-staff>${text('Развернуть все')}</button>` : ''}</div>${cards}</section>` : '';
    return top + `<div class="team-comparison">${sources}${staff}</div>` + unassigned;
  }

  // Scale both series together, including zero and losses. Avoid false growth
  // indicators when there is no non-zero previous period.
  function scale(values) {
    const low = Math.min(0,...values), high = Math.max(0,...values);
    if (!high && !low) return {low:0,high:1,ticks:[0]};
    const rough = (high-low) / 3;
    const power = 10 ** Math.floor(Math.log10(rough));
    const step = ([1,2,2.5,5,10].find(n=>n*power>=rough) || 10) * power;
    const start=Math.floor(low/step), end=Math.ceil(high/step);
    return {low:start*step,high:end*step,ticks:Array.from({length:end-start+1},(_,i)=>(i+start)*step)};
  }

  function weekly(root, state, starts, weeks, onChange, animate=true) {
    const metrics = {
      revenue:[text('Поступления'),text('Маржа'),'cash','profit','money'],
      profit:[text('Маржа'),text('Фонд мастерам'),'profit','masters','money'],
      film:[text('Расход плёнки'),text('Обрезки'),'meters','waste','meters'],
      load:[text('Загрузка боксов'),text('Предыдущая неделя'),'load','previous','percent']
    };
    const short = {revenue:text('Оплаты'),profit:text('Маржа'),film:text('Плёнка'),load:text('Боксы')};
    const {metric, style, index} = state;
    const [label,other,key1,key2,unit] = metrics[metric];
    // The extra leading week supplies the comparison at the left edge.
    const primary = weeks.slice(1).map(w=>w[key1]);
    const secondary = weeks.slice(1).map((w,i)=>key2==='previous'?weeks[i].load:w[key2]);
    const size = primary.length;
    const selected = index ?? size-1, prev = weeks[selected][key1];
    const value = primary[selected], change = prev ? Math.round((value-prev) / Math.abs(prev)*100) : null;
    const fmt = n => unit==='money' ? L.money(n) : n.toLocaleString(L.locale,{maximumFractionDigits:2})+(unit==='percent'?'%':text(' м'));
    const compact = new Intl.NumberFormat(L.locale,{notation:'compact',maximumFractionDigits:2});
    const {low,high,ticks} = scale([...primary,...secondary]);
    const y = v => (high-v)/(high-low)*100;
    const x = i => (i+.5)*100/size;
    const path = series=>series.map((v,i)=>{
      if(!i) return `M ${x(i)} ${y(v)}`;
      const mid = (x(i)+x(i-1))/2;
      return `C ${mid} ${y(series[i-1])} ${mid} ${y(v)} ${x(i)} ${y(v)}`;
    }).join(' ');
    const date = day=>new Date(day).toLocaleDateString(L.locale,{day:'numeric', month:'short', timeZone:'UTC'});
    const labels = starts.map(date);
    const line = path(primary);
    const plot = style==='line' ?
      `<svg class="trend-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="trend-gradient" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stop-color="var(--plot-main)" stop-opacity=".24"/>
          <stop offset="100%" stop-color="var(--plot-main)" stop-opacity=".01"/>
        </linearGradient></defs>
        <path d="${line} L ${x(size-1)} ${y(0)} L ${x(0)} ${y(0)} Z" fill="url(#trend-gradient)"/>
        <path d="${path(secondary)}" fill="none" stroke="var(--plot-second)" stroke-width="2" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
        <path d="${line}" fill="none" stroke="var(--plot-main)" stroke-width="2.7" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      </svg>` : '';
    const bar = v => `<i style="top:${Math.min(y(v),y(0))}%;height:${Math.abs(y(v)-y(0))}%;transform-origin:${v<0?'top':'bottom'}"></i>`;
    const pick = (attr,id,title,active,body=title) => `<button type="button" data-fin-${attr}="${id}" aria-pressed="${active}" aria-label="${title}">${body}</button>`;
    const info = i => `${labels[i]} · ${label} ${fmt(primary[i])} · ${other} ${fmt(secondary[i])}`;
    const focus = document.activeElement;
    const activeAttribute = root.contains(focus) ? [...focus.attributes].find(a=>a.name.startsWith('data-fin-')) : null;
    root.innerHTML = `<div class="trend-head"><h2>${text('По неделям')}</h2>
      <div class="trend-switch" role="group" aria-label="${text('Период графика')}">
        ${[6,12].map(n=>pick('weeks',n,text(n+' нед'),size===n)).join('')}
      </div>
      <div class="trend-switch" role="group" aria-label="${text('Вид графика')}">
        ${pick('style','line',text('Линии'),style==='line',icon('trend'))}
        ${pick('style','bars',text('Столбцы'),style==='bars',icon('bar'))}
      </div></div>
      <div class="trend-metrics" role="group" aria-label="${text('Показатель')}">
        ${Object.entries(metrics).map(([id,[title]])=>pick('metric',id,title,id===metric,`<span>${title}</span><span>${short[id]}</span>`)).join('')}
      </div>
      <div class="trend-totals" aria-live="polite">
        <div><small>${text('Неделя с')} ${labels[selected]}</small><strong>${unit==='meters' ? fmt(value) : figure(value,unit,'week-'+metric)}</strong></div>
        <div>${change == null ? '' : `<span class="trend-change ${change<0?'negative':''}">${change>0?'+':''}${change}%</span>`}
          <small>${other} · <b>${fmt(secondary[selected])}</b></small></div>
      </div>
      <div class="trend-plot ${animate?'is-drawing':''}" data-style="${style}" data-size="${size}">
        ${ticks.map(tick=>`<div aria-hidden="true" class="trend-rule ${tick===0?'baseline':''}" style="top:${y(tick)}%"><span>${compact.format(unit==='money'?L.input(tick):tick)}${unit==='percent'?'%':''}</span></div>`).join('')}
        ${plot}
        <div class="trend-hit" role="group" aria-label="${label}">
          ${primary.map((v,i)=>pick('bar',i,info(i),i===selected,
            `${style==='line'?`<i style="top:${y(v)}%"></i>`:bar(v)+bar(secondary[i])}
            <span>${labels[i]}</span>`)).join('')}
        </div>
      </div>
      <div class="trend-key"><span>${label}</span><span>${other}</span></div>`;
    root.onclick = e=>{
      const btn=e.target.closest('button');
      if(!btn || btn.getAttribute('aria-pressed')==='true')return;
      const d=btn.dataset;
      onChange(d.finWeeks?{weeks:+d.finWeeks,index:null}:d.finMetric?{metric:d.finMetric}:
        d.finStyle?{style:d.finStyle}:{index:+d.finBar});
    };
    if(activeAttribute)root.querySelector(`[${activeAttribute.name}="${activeAttribute.value}"]`)?.focus({preventScroll:true});
    StudioMotion.play(root);
  }

  function services(groups) {
    const entries = Object.entries(groups);
    const sum = entries.reduce((acc,[,v])=>acc+v,0);
    let offset=0;
    const arcs = entries.map(([,v],i)=>{
      if(!v || !sum)return '';
      const width=v/sum*100;
      const circle=`<circle class="mix-${i}" cx="50" cy="50" r="42" pathLength="100" stroke="var(--mix)" stroke-dasharray="${width} 100" stroke-dashoffset="-${offset}"/>`;
      offset+=width;
      return circle;
    }).join('');
    return `<div class="service-mix"><div class="service-total">
      <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" stroke="var(--surface-3)"/>${arcs}</svg>
      <div><small>${text('Все заказы')}</small><strong>${figure(sum,'money')}</strong></div>
      </div><div>${entries.map(([key,v],i)=>`<div class="service-item mix-${i}"><i></i>
        <span>${text(key)}</span><b>${L.money(v)}</b></div>`).join('')}</div></div>`;
  }

  // The colored costs and retained margin add up to the order price.
  // For a loss we only show the numeric breakdown: costs exceed the available width.
  function costBar(econ, bonus=0) {
    if (!(econ.price>0) || econ.profit<0) return '';
    const parts = {film:econ.filmCost, pay:econ.masterPay, supplies:econ.cons,
      tax:econ.taxAmount, bonus, margin:econ.profit};
    return `<span class="cost-bar" aria-hidden="true">${Object.entries(parts).filter(([,n])=>n>0)
      .map(([key,n])=>`<i data-cost="${key}" style="flex:${n/econ.price}"></i>`).join('')}</span>`;
  }
  return {icon, finance, team, detailerPay, services, weekly, scale, duration, rate, costBar};
})();

// Use the same calendar and quarter-hour boundaries as the daily scheduler.
// Outside working hours show the next opening, not four apparently empty bays.
const StudioDesk = (() => {
  const dayMode = (minute=Studio.nowMinutes()) => minute>=1260 ? '1' : '0';
  function availability(orders, bays, minute=Studio.nowMinutes(), now=new Date()) {
    const tomorrow = dayMode(minute)==='1';
    const date = Studio.day(now, tomorrow ? 1 : 0);
    const at = tomorrow ? 540 : Math.max(540, minute);
    const start = Math.ceil(at / 15) * 15;
    const rows = bays.map(bay => {
      const order = orders.find(o=>+o.bayId===bay.id && Studio.active(o,date,at));
      const slot = Studio.firstSlot(orders,[bay.id],date,start);
      return {...bay, order, slot};
    });
    return {rows, tomorrow, beforeOpen:minute<540, free:rows.filter(b=>!b.order)};
  }

  function tasks(visible, contacts, master) {
    const groups = [
      ['new', 'clients', 'Новая заявка', 'Открыть', 'summary'],
      ['qc', 'clipboard', 'Контроль качества', 'Проверить', 'work'],
      ['ready', 'check', 'Готово к выдаче', 'Открыть', 'summary']
    ];
    const result = [];
    for (const [type, icon, title, action, section] of groups) {
      if (master && type==='new') continue;
      const orders = visible.filter(o=>o.stage===type);
      if (!orders.length) continue;
      const first=orders[0];
      const single=orders.length===1;
      const payment=single && !master && type==='ready' && Studio.due(first)>0;
      result.push({type,icon,title, count:orders.length, first,
        action:single ? (payment?'Оплата':action) : 'Все',
        section:payment?'payment':section});
    }
    if (!master && contacts.length) result.push({type:'contacts',icon:'phone',title:'Пора связаться',
      first:contacts[0],count:contacts.length,action:contacts.length===1?'Открыть':'Все'});
    return result;
  }
  return {availability,tasks,dayMode};
})();

// Controls shared by the studio views. Keep transient filters out of CRM records.
const WorkUI = (() => {
  const key = parts => parts.filter(Boolean).join(' ').toLowerCase().replace(/[\s()+.·-]/g,'');
  const byId = id=>document.getElementById(id);
  function filter(name,grid) {
    const input=byId(name+'-query'), scope=byId(name+'-scope'), empty=byId(name+'-empty');
    const query=key([input.value]);
    const all=scope.querySelector('[aria-pressed=true]').dataset[name]==='all';
    let count=0;
    for(const card of grid.children){
      card.hidden=(!all && card.dataset.match!=='true') || !card.dataset.query.includes(query);
      if(!card.hidden) count++;
    }
    empty.hidden=count>0;
  }
  function reset(name) {
    byId(name+'-query').value='';
    byId(name+'-scope').querySelector('button').click();
  }
  function staffPane(name) {
    byId('security-workspace').dataset.pane=name;
    byId('team-switch').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.staffPane===name)));
  }
  function jump(id){
    let target=byId(id);
    if(id==='fin-masters') target=target.parentElement;
    if(id==='fin-bento-mid') target=target.querySelector('.panel:not(.film-stock)') || target.firstElementChild;
    if(!target) return;
    target.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    target.tabIndex=-1;
    target.focus({preventScroll:true});
  }
  const expanded=new Set();
  function integrations(){
    const panels=document.querySelectorAll('#view-integrations :is(#vk-panel,.int-grid>.panel)');
    for(const panel of panels) {
      const title=panel.querySelector(':scope > .section-title');
      if(!title || title.querySelector('button'))continue;
      const id=panel.id || panel.querySelector('[id]')?.id;
      if(!id)continue;
      const trigger=document.createElement('button');
      trigger.type='button';
      trigger.className='connection-trigger';
      const symbol=panel.querySelector('#api-mf-on')?'phone':panel.querySelector('#cfg-brand')?'sliders':
        panel.id==='master-access-card'?'staff':panel.querySelector('#ai-key')?'bar':'chat';
      trigger.innerHTML=ReportUI.icon(symbol);
      trigger.append(...title.childNodes);
      trigger.insertAdjacentHTML('beforeend',ReportUI.icon('chevron'));
      title.append(trigger);
      const sync=()=>{
        const open=expanded.has(id);
        panel.classList.toggle('connection-open',open);
        trigger.setAttribute('aria-expanded',String(open));
      };
      panel.classList.add('connection');
      trigger.onclick=()=>{
        if (expanded.has(id)) expanded.delete(id); else expanded.add(id);
        sync();
      };
      sync();
    }
  }
  function init() {
    const nav=document.createElement('nav');
    nav.className='work-menu';
    const items=[...document.querySelectorAll('#sidebar > .nav-item')];
    items[0].before(nav);
    nav.append(...items);
    for(const [name,id] of [['people','vip-grid'],['stock','rolls-grid']]){
      const input=byId(name+'-query'), scope=byId(name+'-scope');
      input.oninput=()=>filter(name,byId(id));
      scope.onclick=e=>{
        const pick=e.target.closest('button');
        if(!pick)return;
        scope.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===pick)));
        filter(name,byId(id));
      };
      byId(name+'-empty').querySelector('button').onclick=()=>reset(name);
    }
    byId('team-switch').onclick=e=>{
      const pick=e.target.closest('button');
      if(pick)staffPane(pick.dataset.staffPane);
    };
    byId('money-jumps').onclick=e=>{
      const pick=e.target.closest('[data-jump]');
      if(pick)jump(pick.dataset.jump);
    };
    byId('manager-stats-panel').addEventListener('click',e=>{
      const button=e.target.closest('[data-expand-staff]');
      if(!button)return;
      const people=[...button.closest('.team-list').querySelectorAll('.team-person')];
      const expand=people.some(p=>!p.open);
      people.forEach(p=>p.open=expand);
      StudioMotion.play(button.closest('.team-list'));
    });
    byId('manager-stats-panel').addEventListener('toggle',e=>{
      const list=e.target.closest('.team-list');
      if(!list)return;
      const control=list.querySelector('[data-expand-staff]');
      if(control)control.textContent=L.text(list.querySelector('.team-person:not([open])')?'Развернуть все':'Свернуть все');
    },true);
  }
  return {key,filter,reset,init,integrations,staffPane,jump,expandVk(){expanded.add('vk-panel');}};
})();
