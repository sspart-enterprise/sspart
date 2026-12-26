// SSPART Charts page: the live chart at the top, the million-bar test, the copy buttons and the code tabs.
// The engine is js/vendor/sspart-charts.js (README: how to refresh it). It loads after the page has painted; until then,
// or if it can't load, the still picture stays. All prices here are made up.
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FONT = '"Overpass", system-ui, sans-serif';
const LIGHT = { bg: '#ffffff', text: '#383d5e', textMuted: '#7a819f', grid: '#edf0f7', border: '#dfe3ee', crosshair: '#7a819f', labelBg: '#021255', labelText: '#ffffff', line: '#021255', areaTop: 'rgba(2, 18, 85, 0.24)', areaBottom: 'rgba(2, 18, 85, 0.02)', brand: '#021255', focus: '#021255', font: FONT };
const DARK = { ...LIGHT, bg: '#141414', text: '#d0d0d0', textMuted: '#969696', grid: '#232323', border: '#333333', crosshair: '#969696', labelBg: '#ececec', labelText: '#141414', line: '#ececec', areaTop: 'rgba(236, 236, 236, 0.22)', areaBottom: 'rgba(236, 236, 236, 0.02)', brand: '#ececec', focus: '#ececec' };
const STEP = 300;

// The same walk on every visit: runs, pauses and pullbacks of random length, with quiet and busy spells
const randomFrom = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const round = v => Math.round(v * 100) / 100;
function makeBars(n, seed) {
  const rnd = randomFrom(seed), end = Math.floor(Date.now() / 1000 / STEP) * STEP, bars = new Array(n);
  let c = 184, drift = 0, left = 0, busy = 1;
  for (let i = 0; i < n; i++) {
    if (!left--) { left = 8 + Math.floor(rnd() * 26); drift = (rnd() - 0.5) * 0.34 + (184 - c) * 0.012; }
    busy = 0.9 * busy + 0.1 * (0.5 + rnd() * 1.6);
    const o = c, v = 0.55 * busy;
    c = Math.max(20, o + drift + (rnd() + rnd() - 1) * v * 1.7);
    bars[i] = { t: end + (i - n + 1) * STEP, o: round(o), c: round(c), h: round(Math.max(o, c) + rnd() * v * 0.8), l: round(Math.min(o, c) - rnd() * v * 0.8), v: Math.round(300 + 700 * rnd() * busy + 900 * Math.abs(c - o)) };
  }
  return bars;
}

// The engine takes the wheel and every touch. On a page people scroll past, the wheel stays with the page until the chart
// is clicked (or Ctrl or ⌘ is held), and goes back to it when the pointer leaves. A finger moving up or down scrolls the
// page; moving sideways drags the chart.
function sharePage(box, chart, inUse = false) {
  box.addEventListener('pointerdown', () => { inUse = true; }, true);
  box.addEventListener('pointerleave', () => { inUse = false; });
  box.addEventListener('wheel', e => { if (!inUse && !e.ctrlKey && !e.metaKey) e.stopPropagation(); }, { capture: true, passive: true });
  chart.el.style.touchAction = 'pan-y';
}
const options = label => ({ type: 'candle', theme: LIGHT, label, locale: 'en-US', timeZone: 'UTC', rightMargin: 6 });
let engine;
const load = () => (engine ??= import('./vendor/sspart-charts.js?v=0.22.0-npm'));

async function liveChart() {
  const box = $('.cx-chart'), code = $('#cx-code'), { createChart, studies, drawings } = await load();
  const chart = createChart(box.querySelector('.cx-host'), { ...options('Sample share, 5 minute candles'), timeZone: 'America/New_York', countdown: false });
  chart.use(studies()); chart.use(drawings());
  const ind = chart.plugin('studies'), draw = chart.plugin('drawings');
  const bars = makeBars(600, 101);
  chart.setData(bars);
  sharePage(box, chart);
  box.dataset.state = 'live';

  const press = (b, on) => b.setAttribute('aria-pressed', on);
  const say = text => { code.textContent = text; };
  const types = $$('[data-type]'), tools = $$('[data-draw]');
  types.forEach(b => b.onclick = () => {
    types.forEach(x => press(x, x === b));
    chart.setOptions({ type: b.dataset.type });
    say(`chart.setOptions({ type: '${b.dataset.type}' })`);
  });
  const places = $$('[data-locale]');
  places.forEach(b => b.onclick = () => {
    const { locale, zone } = b.dataset;
    places.forEach(x => press(x, x === b));
    chart.setOptions({ locale, timeZone: zone });
    say(`chart.setOptions({ locale: '${locale}', timeZone: '${zone}' })`);
  });
  const PARAMS = { bb: { length: 20, mult: 2 }, rsi: { length: 14 }, macd: { fast: 12, slow: 26, signal: 9 } };
  const show = p => JSON.stringify(p).replace(/"/g, '').replace(/:/g, ': ').replace(/,/g, ', ').replace('{', '{ ').replace('}', ' }');
  const added = { bb: ind.add('bb', PARAMS.bb), rsi: ind.add('rsi', PARAMS.rsi) }; // on from the start, as their buttons say
  $$('[data-study]').forEach(b => b.onclick = () => {
    const k = b.dataset.study;
    if (added[k]) { ind.remove(added[k]); delete added[k]; say(`chart.plugin('studies').remove(id)`); }
    else { added[k] = ind.add(k, PARAMS[k]); say(`chart.plugin('studies').add('${k}', ${show(PARAMS[k])})`); }
    press(b, !!added[k]);
  });
  tools.forEach(b => b.onclick = () => {
    const tool = draw.tool() === b.dataset.draw ? null : b.dataset.draw;
    draw.setTool(tool);
    say(`chart.plugin('drawings').setTool(${tool ? `'${tool}'` : 'null'})`);
  });
  // The tool puts itself away once the line is drawn; while one is out, a finger draws in any direction
  draw.onChange(() => {
    const tool = draw.tool();
    tools.forEach(b => press(b, b.dataset.draw === tool));
    chart.el.style.touchAction = tool ? 'none' : 'pan-y';
  });
  const dark = $('[data-dark]');
  dark.onclick = () => {
    const on = dark.getAttribute('aria-pressed') !== 'true';
    press(dark, on);
    chart.setTheme(on ? DARK : LIGHT);
    box.closest('.cx-demo').classList.toggle('is-dark', on);
    say(`chart.setTheme(${on ? 'dark' : 'light'})`);
  };

  if (still) return;
  // Live prices, only while the chart is on screen
  const rnd = randomFrom(97);
  let last = { ...bars[bars.length - 1] }, timer;
  const tick = () => {
    const t = Math.floor(Date.now() / 1000 / STEP) * STEP, c = round(last.c + (rnd() - 0.5) * 0.3);
    last = t > last.t ? { t, o: last.c, h: Math.max(last.c, c), l: Math.min(last.c, c), c, v: 20 } : { ...last, c, h: Math.max(last.h, c), l: Math.min(last.l, c), v: last.v + Math.round(rnd() * 12) };
    chart.update(last);
  };
  new IntersectionObserver(([e]) => { clearInterval(timer); if (e.isIntersecting) timer = setInterval(tick, 900); }).observe(box);
}

// After first paint, so the chart never holds up the page
(window.requestIdleCallback || (f => setTimeout(f, 200)))(() => liveChart().catch(() => { $('.cx-demo').classList.add('no-chart'); }), { timeout: 1500 });

// A million bars, made and loaded on the visitor's own device
$('#cx-load').onclick = async e => {
  const button = e.currentTarget, box = $('.cx-million'), result = $('#cx-result');
  button.disabled = true; button.textContent = 'Loading';
  try {
    const { createChart } = await load();
    await new Promise(r => setTimeout(r, 50)); // let the button repaint first
    const bars = makeBars(1_000_000, 53);
    const chart = createChart(box.querySelector('.cx-host'), options('One million sample bars'));
    const t0 = performance.now();
    chart.setData(bars);
    await new Promise(r => requestAnimationFrame(() => setTimeout(r))); // the time includes the first drawing
    const ms = Math.max(1, Math.round(performance.now() - t0));
    sharePage(box, chart, true); // they pressed the button inside it
    box.dataset.state = 'live'; button.hidden = true;
    result.textContent = `This device loaded and drew 1,000,000 bars in ${ms.toLocaleString('en-US')} ms. Drag to move, ${matchMedia('(hover: none)').matches ? 'pinch' : 'scroll'} to zoom.`;
  } catch {
    button.disabled = false; button.textContent = 'Try again';
    result.textContent = "The chart couldn't load. Check your connection and try again.";
  }
};

$$('.cx-copy').forEach(b => {
  const word = b.querySelector('span');
  b.onclick = async () => {
    let done = true;
    try { await navigator.clipboard.writeText(b.dataset.copy); }
    catch { done = false; getSelection().selectAllChildren(b.querySelector('code')); } // no clipboard: leave it selected to copy by hand
    word.textContent = done ? 'Copied' : 'Selected';
    clearTimeout(b.timer); b.timer = setTimeout(() => { word.textContent = 'Copy'; }, 2000);
  };
});

const tabs = $$('.cx-tabs [role=tab]');
const openTab = (tab, focus) => tabs.forEach(t => {
  const on = t === tab;
  t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1;
  document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  if (on && focus) t.focus();
});
tabs.forEach((t, i) => {
  t.onclick = () => openTab(t);
  t.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); openTab(tabs[(i + d + tabs.length) % tabs.length], true); } };
});
