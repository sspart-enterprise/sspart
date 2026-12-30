// Made-up market data for the playground: no real company, index or price. Adapted from the demo feed of @sspart/charts.
// Any bar is worked out from its time alone, so every visit sees the same history, and live prices move on from it.
import { intervalSeconds, isInterval, type Bar, type ChartInterval, type Datafeed, type Footprint, type InstrumentInfo, type MarketDepth, type MarketEvent, type OptionLeg } from '@sspart/charts';

export interface MockSymbol {
  symbol: string;
  name: string;
  price: number;
  /** Daily volatility (fraction). */
  vol: number;
}

export const SYMBOLS: MockSymbol[] = [
  { symbol: 'REEF50', name: 'Reef 50 index', price: 24_350, vol: 0.009 },
  { symbol: 'TIDEBANK', name: 'Tide Bank index', price: 52_100, vol: 0.011 },
  { symbol: 'CORAL30', name: 'Coral 30 index', price: 80_200, vol: 0.009 },
  { symbol: 'MARLIN', name: 'Marlin Energy', price: 2_950, vol: 0.014 },
  { symbol: 'KELP', name: 'Kelp Software', price: 4_120, vol: 0.013 },
  { symbol: 'HARBOUR', name: 'Harbour Finance', price: 1_720, vol: 0.012 },
  { symbol: 'PEARL', name: 'Pearl Systems', price: 1_890, vol: 0.015 },
  { symbol: 'ANCHOR', name: 'Anchor Motors', price: 980, vol: 0.02 },
  { symbol: 'LAGOON', name: 'Lagoon Foods', price: 820, vol: 0.016 },
  { symbol: 'REEF50 FUT', name: 'Reef 50 future', price: 24_410, vol: 0.009 },
];

/**
 * Derivatives priced off their underlying's bars, so they move with it: price = at + k × (underlying −
 * its level today). ponytail: a fixed delta, not an options model; enough for spot-based stops to behave.
 */
const DERIVED: Record<string, { of: string; k: number; at: number }> = {
  'REEF50 FUT': { of: 'REEF50', k: 1, at: 24_410 },
};
const derive = (symbol: string, b: Bar): Bar => {
  const d = DERIVED[symbol]!;
  const base = SYMBOLS.find((x) => x.symbol === d.of)!.price;
  const f = (v: number) => Number(Math.max(0.05, d.at + d.k * (v - base)).toFixed(2));
  // A falling map swaps high and low.
  const [h, l] = d.k < 0 ? [f(b.l), f(b.h)] : [f(b.h), f(b.l)];
  return { ...b, o: f(b.o), h, l, c: f(b.c) };
};

export type Interval = ChartInterval;
const MONTH = 2_592_000;

/**
 * Seconds the picked country is ahead of UTC in winter, so a day's bar starts on its own date there. A summer hour later, it
 * still does.
 */
let ZONE = 0;
// This market never closes, so live prices are there whenever someone looks.
const OPEN = 0;
const CLOSE = 86_400;
const WEEKENDS = true;

/** Hash → [0, 1): stateless, so any bar index can be generated on its own. */
function rand(seed: number, i: number) {
  let h = Math.imul(seed ^ i, 0x9e3779b1) ^ Math.imul(i, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4_294_967_296;
}
const seedOf = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16_777_619), 2_166_136_261);
const gauss = (seed: number, i: number) => Math.sqrt(-2 * Math.log(rand(seed, i) || 1e-9)) * Math.cos(2 * Math.PI * rand(seed + 1, i));

/** Whether a bar opening at `t` is inside a trading session. */
function trading(t: number, step: number) {
  const local = t + ZONE;
  const day = new Date(local * 1000).getUTCDay();
  if (step >= 604_800) return true;
  if (!WEEKENDS && (day === 0 || day === 6)) return false;
  if (step >= 86_400) return true;
  const sec = local % 86_400;
  return sec >= OPEN && sec + step <= CLOSE;
}

/** Aligns `t` down to a bar open: sessions start at OPEN, days at ZONE midnight, weeks on Monday. */
function align(t: number, step: number) {
  const local = t + ZONE;
  if (step >= MONTH) return monthStart(local, Math.round(step / MONTH), 0);
  if (step >= 604_800) {
    const day = Math.floor(local / 86_400);
    return (day - ((day + 3) % 7)) * 86_400 - ZONE; // 1970-01-01 was a Thursday
  }
  if (step >= 86_400) return Math.floor(local / 86_400) * 86_400 - ZONE;
  const midnight = Math.floor(local / 86_400) * 86_400;
  return midnight + OPEN + Math.floor((local - midnight - OPEN) / step) * step - ZONE;
}

/** Bars before this are not served (paging back stops here). */
const HISTORY_START = Date.UTC(2005, 0, 1) / 1000;
const SESSION = CLOSE - OPEN;
/** Seconds of trading since 1970: the clock prices move on. */
function tradingTime(t: number) {
  const local = t + ZONE;
  const day = Math.floor(local / 86_400);
  const sec = Math.min(Math.max((local % 86_400) - OPEN, 0), SESSION);
  if (WEEKENDS) return day * SESSION + sec;
  // 1970-01-01 was a Thursday: shift so weeks start on Monday.
  const weekdays = 5 * Math.floor((day + 3) / 7) + Math.min((day + 3) % 7, 5);
  return (day + 3) % 7 >= 5 ? weekdays * SESSION : weekdays * SESSION + sec;
}
/** Price-path components: periods (trading days) from an hour to ten years, like a random walk's scales. */
const PERIODS = [0.16, 0.6, 1, 4, 15, 60, 180, 500, 2500];

/**
 * One deterministic series per symbol + interval. Any bar is computed on its own from its time (a
 * sum of waves plus hashed noise, no walking from today), so a window in 2016 costs the same as
 * today's: the way a real feed serves `from`/`to` windows.
 */
class Series {
  /** Bars the live ticker has changed or added, by time. */
  live = new Map<number, Bar>();
  private seed: number;
  private waves: { k: number; a: number; ph: number }[];
  private noise: number;
  private base: number;
  constructor(
    private sym: MockSymbol,
    readonly step: number,
  ) {
    this.seed = seedOf(`${sym.symbol}:${step}`);
    const s = seedOf(sym.symbol);
    this.waves = PERIODS.map((d, i) => ({ k: (2 * Math.PI) / (d * SESSION), a: sym.vol * Math.sqrt(d) * 0.35, ph: rand(s, i) * 2 * Math.PI }));
    this.noise = sym.vol * Math.sqrt(Math.min(step, 86_400) / 86_400) * 0.35;
    // One price level for every interval: scaled on the smooth path (no per-interval noise) at today's start.
    const today = Math.floor(Date.now() / 86_400_000) * 86_400;
    this.base = sym.price / Math.exp(this.wave(today));
  }

  /** The smooth price path, shared by every interval. Prices move in trading time, so nights and weekends don't gap. */
  private wave(t: number) {
    const tt = tradingTime(t);
    let v = 0;
    for (const w of this.waves) v += w.a * Math.sin(tt * w.k + w.ph);
    return v;
  }

  private x(t: number) {
    return this.wave(t) + this.noise * gauss(this.seed, Math.floor(t / 60));
  }

  /** Close of the bar opening at `t`; the open is the close just before it. */
  private price(t: number) {
    return this.base * Math.exp(this.x(t + this.step));
  }

  bar(t: number): Bar {
    const hit = this.live.get(t);
    if (hit) return hit;
    const k = Math.floor(t / 60);
    const close = this.price(t);
    const open = this.price(t - this.step);
    const wick = this.noise * 0.8;
    const dec = this.sym.price < 200 ? 4 : 2;
    const r = (v: number) => Number(v.toFixed(dec));
    const h = Math.max(open, close) * (1 + wick * rand(this.seed + 3, k));
    const l = Math.min(open, close) * (1 - wick * rand(this.seed + 5, k));
    // Volume scales with the bar's trading time: a day holds 75 five-minute bars, a week five days.
    const span = this.step >= 86_400 ? (this.step / 86_400) * (WEEKENDS ? 1 : 5 / 7) * SESSION : Math.min(this.step, SESSION);
    return { t, o: r(open), h: r(h), l: r(l), c: r(close), v: Math.round(1e5 * (span / 300) * (0.5 + rand(this.seed + 9, k)) * (1 + (Math.abs(close - open) / open) * 40)) };
  }

  newest() {
    let t = align(Date.now() / 1000, this.step);
    while (!trading(t, this.step)) t = prev(t, this.step);
    return Math.max(t, ...this.live.keys());
  }
}

/** Calendar months: the start of the n-month block holding `local`, moved `by` blocks (n = 3: Jan, Apr, Jul, Oct). */
function monthStart(local: number, n: number, by: number) {
  const d = new Date(local * 1000);
  const m = d.getUTCFullYear() * 12 + d.getUTCMonth();
  const k = (Math.floor(m / n) + by) * n;
  return Date.UTC(Math.floor(k / 12), k % 12, 1) / 1000 - ZONE;
}

/** The bar open before `t`, skipping nights and weekends. */
function prev(t: number, step: number) {
  if (step >= MONTH) return monthStart(t + ZONE, Math.round(step / MONTH), -1);
  let p = step >= 86_400 ? t - Math.min(step, 86_400) : t - step;
  while (!trading(p, step)) p = step >= 86_400 ? p - 86_400 : lastSlotBefore(p, step);
  return step >= 604_800 ? align(p, step) : p;
}
function next(t: number, step: number) {
  if (step >= MONTH) return monthStart(t + ZONE, Math.round(step / MONTH), 1);
  let n = t + (step >= 604_800 ? step : Math.min(step, 86_400));
  while (!trading(n, step)) n = step >= 86_400 ? n + 86_400 : firstSlotAfter(n);
  return n;
}
/** Intraday: jump straight to a day's last (or first) bar instead of stepping through the night. */
function lastSlotBefore(t: number, step: number) {
  const day = Math.floor((t + ZONE) / 86_400);
  const at = (d: number) => d * 86_400 + OPEN + (Math.floor((CLOSE - OPEN) / step) - 1) * step - ZONE;
  return at(day) < t ? at(day) : at(day - 1);
}
function firstSlotAfter(t: number) {
  const day = Math.floor((t + ZONE) / 86_400);
  const at = (d: number) => d * 86_400 + OPEN - ZONE;
  return at(day) > t ? at(day) : at(day + 1);
}

const cache = new Map<string, Series>();
function series(symbol: string, interval: Interval) {
  const key = `${symbol}:${interval}`;
  let s = cache.get(key);
  if (!s) {
    const sym = SYMBOLS.find((x) => x.symbol === symbol) ?? SYMBOLS[0]!;
    cache.set(key, (s = new Series(sym, intervalSeconds(interval))));
  }
  return s;
}

/**
 * A window of bars, oldest first: the latest `count`, the `count` before `to` (exclusive), or the
 * `count` from `from` (inclusive). Only the window is computed, wherever it is in time.
 */
export function getBars(symbol: string, interval: Interval, count = 500, to?: number, from?: number): Bar[] {
  const d = DERIVED[symbol];
  if (d) return getBars(d.of, interval, count, to, from).map((b) => derive(symbol, b));
  const s = series(symbol, interval);
  touch(s, priceNow(symbol));
  const newest = s.newest();
  const out: Bar[] = [];
  if (from !== undefined) {
    let t = align(Math.max(from, HISTORY_START), s.step);
    if (t < from || !trading(t, s.step)) t = next(t, s.step);
    for (; t <= newest && out.length < count; t = next(t, s.step)) out.push(s.bar(t));
    return out;
  }
  let t = to === undefined ? newest : Math.min(newest, align(to - 1, s.step));
  if (!trading(t, s.step) || t >= (to ?? Infinity)) t = prev(t, s.step);
  for (; t >= HISTORY_START && out.length < count; t = prev(t, s.step)) out.push(s.bar(t));
  return out.reverse();
}

/** One price per symbol now, whatever the interval, as on a real market. */
const prices = new Map<string, number>();
function priceNow(symbol: string) {
  let p = prices.get(symbol);
  if (p === undefined) {
    const s = series(symbol, '5m');
    prices.set(symbol, (p = s.bar(s.newest()).c));
  }
  return p;
}

/** Brings a series' last bar to the price now, opening a new bar once its interval ended (inside a session only). */
function touch(s: Series, c: number, v = 0): Bar {
  const last = s.bar(s.newest());
  const now = Date.now() / 1000;
  const open = align(now, s.step);
  const fresh = now >= last.t + s.step && open > last.t && trading(open, s.step);
  const bar = fresh ? { t: open, o: last.c, h: Math.max(last.c, c), l: Math.min(last.c, c), c, v } : { ...last, h: Math.max(last.h, c), l: Math.min(last.l, c), c, v: (last.v ?? 0) + v };
  s.live.set(bar.t, bar);
  return bar;
}

/** One ticker per symbol, fanned out to every interval listened to, so all charts agree. */
const tickers = new Map<string, { listeners: Map<Interval, Set<(b: Bar) => void>>; stop: () => void }>();

function startTicker(symbol: string, listeners: Map<Interval, Set<(b: Bar) => void>>) {
  const ms = 900 + ((seedOf(symbol) >>> 0) % 400);
  // Near the history's own pace (a day's volatility over a day of ticks), a little livelier.
  const sigma = (SYMBOLS.find((x) => x.symbol === symbol)?.vol ?? 0.01) * 0.006;
  let k = 1;
  const id = setInterval(() => {
    const p = priceNow(symbol);
    const c = Number((p * Math.exp(sigma * gauss(seedOf(symbol) + 99, k++ + Math.floor(Date.now() / ms)))).toFixed(p < 200 ? 4 : 2));
    prices.set(symbol, c);
    for (const [interval, fns] of listeners) {
      const bar = touch(series(symbol, interval), c, Math.round(500 * Math.random()));
      fns.forEach((f) => f(bar));
    }
  }, ms);
  return () => clearInterval(id);
}

/** Live ticks (~1/s): updates the last bar and rolls a new one when its interval ends. */
export function subscribe(symbol: string, interval: Interval, onBar: (b: Bar) => void): () => void {
  if (DERIVED[symbol]) return subscribe(DERIVED[symbol].of, interval, (b) => onBar(derive(symbol, b)));
  let t = tickers.get(symbol);
  if (!t) {
    const listeners = new Map<Interval, Set<(b: Bar) => void>>();
    tickers.set(symbol, (t = { listeners, stop: startTicker(symbol, listeners) }));
  }
  const { listeners, stop } = t;
  const fns = listeners.get(interval) ?? new Set();
  listeners.set(interval, fns.add(onBar));
  return () => {
    fns.delete(onBar);
    if (!fns.size) listeners.delete(interval);
    if (listeners.size || tickers.get(symbol)?.listeners !== listeners) return;
    stop();
    tickers.delete(symbol);
  };
}

const INDICES = new Set(['REEF50', 'TIDEBANK', 'CORAL30']);
const DAY_OFFSETS = { '1W': 5, '1M': 21, '3M': 63, '6M': 126, '1Y': 252 } as const;

/** Today's session from 5-minute bars, against the daily history: what a watchlist and its instrument card show. */
export function quote(symbol: string) {
  const daily = getBars(symbol, '1D', 260);
  const intraday = getBars(symbol, '5m', 75);
  const lastBar = intraday[intraday.length - 1]!;
  const day = intraday.filter((b) => Math.floor((b.t + ZONE) / 86_400) === Math.floor((lastBar.t + ZONE) / 86_400));
  const price = lastBar.c;
  const prev = daily[daily.length - 2]?.c ?? price;
  const at = (back: number) => daily[Math.max(0, daily.length - 1 - back)]!.c;
  const year = new Date((lastBar.t + ZONE) * 1000).getUTCFullYear();
  const ytd = daily.find((b) => new Date((b.t + ZONE) * 1000).getUTCFullYear() === year)?.o ?? daily[0]!.o;
  const performance: Record<string, number> = { YTD: price / ytd - 1 };
  for (const [k, n] of Object.entries(DAY_OFFSETS)) performance[k] = price / at(n) - 1;
  const year1 = daily.slice(-250);
  const index = INDICES.has(symbol);
  return {
    price,
    prev,
    change: price - prev,
    pct: (price - prev) / prev,
    open: day[0]?.o,
    high: Math.max(...day.map((b) => b.h)),
    low: Math.min(...day.map((b) => b.l)),
    volume: day.reduce((a, b) => a + (b.v ?? 0), 0),
    avgVolume: daily.slice(-31, -1).reduce((a, b) => a + (b.v ?? 0), 0) / 30,
    high52: Math.max(...year1.map((b) => b.h)),
    low52: Math.min(...year1.map((b) => b.l)),
    performance,
    exchange: 'Demo',
    type: index ? 'Index' : DERIVED[symbol] ? 'Index future' : 'Stock',
    unit: index ? 'POINT' : undefined,
    status: trading(align(Date.now() / 1000, 300), 300) ? 'Market open' : 'Market closed',
    updated: lastBar.t,
  };
}

const isIndex = (symbol: string) => INDICES.has(symbol);
const noon = (y: number, m: number, d: number) => Date.UTC(y, m, d) / 1000 - ZONE;

/** Options on anything but a future: 21 strikes around its price, each with a chart priced off its underlying's own bars. */
const OPTION = /^(.+) ([\d.]+) ([CP])$/;
const option = (symbol: string) => {
  const m = OPTION.exec(symbol);
  return m && { of: m[1]!, strike: Number(m[2]), call: m[3] === 'C' };
};
const optionBar = (b: Bar, strike: number, call: boolean): Bar => {
  const f = (v: number) => {
    const d = call ? v - strike : strike - v;
    return Number((d / 2 + Math.sqrt((d / 2) ** 2 + (strike * 0.006) ** 2)).toFixed(2));
  };
  const [h, l] = call ? [f(b.h), f(b.l)] : [f(b.l), f(b.h)];
  return { ...b, o: f(b.o), h, l, c: f(b.c) };
};

/** The same noise for the same bar and row, 0 to 1. */
const noise = (a: number, b: number) => {
  const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
/** A bar's volume spread over its prices, more one way or the other as it closed. */
function footprintOf(b: Bar, seconds: number): Footprint {
  const step = Math.max(0.05, Number((b.c * 0.00012 * Math.sqrt(seconds / 300)).toPrecision(1)));
  const [lo, hi] = [Math.floor(b.l / step), Math.floor(b.h / step)];
  const lean = b.c >= b.o ? 0.56 : 0.44;
  const rows = Array.from({ length: hi - lo + 1 }, (_, k) => {
    const qty = ((b.v ?? 0) / (hi - lo + 1)) * (0.4 + noise(b.t % 99_991, k) * 1.2);
    const buys = Math.min(0.95, Math.max(0.05, lean + (noise(b.t % 99_991, k + 500) - 0.5) * 0.7));
    return { p: Number(((lo + k) * step).toFixed(2)), bid: Math.round(qty * (1 - buys)), ask: Math.round(qty * buys) };
  });
  return { t: b.t, rows };
}

const base: Datafeed = {
  // Any well-formed interval is served as itself; anything else gets no bars.
  async getBars(symbol, interval, { count, to, from }) {
    if (!isInterval(interval)) return [];
    const o = option(symbol);
    return o ? getBars(o.of, interval, count, to, from).map((b) => optionBar(b, o.strike, o.call)) : getBars(symbol, interval, count, to, from);
  },
  subscribe(symbol, interval, onBar) {
    if (!isInterval(interval)) return () => {};
    const o = option(symbol);
    return o ? subscribe(o.of, interval, (b) => onBar(optionBar(b, o.strike, o.call))) : subscribe(symbol, interval, onBar);
  },
  instrument(symbol): InstrumentInfo | undefined {
    if (isIndex(symbol)) return { tradable: false, untradableReason: 'An index can’t be traded: trade its future or options' };
    if (symbol === 'REEF50 FUT') return { underlying: 'REEF50' };
    const o = option(symbol);
    return o ? { underlying: o.of, futures: o.of === 'REEF50' ? ['REEF50 FUT'] : [], optionType: o.call ? 'call' : 'put' } : undefined;
  },
  search: async (q) => {
    const k = q.trim().toLowerCase();
    return SYMBOLS.filter((s) => !k || s.symbol.toLowerCase().includes(k) || s.name.toLowerCase().includes(k)).map(({ symbol, name }) => ({ symbol, name }));
  },
};

/** Each needs data of its own: a feed without the method has no such feature. */
const EXTRAS = {
  /** Results every quarter, a dividend twice a year, a split now and then. */
  events: {
    async getEvents(symbol, { from, to }) {
      if (isIndex(symbol) || OPTION.test(symbol)) return [];
      const out: MarketEvent[] = [];
      for (let y = new Date(from * 1000).getUTCFullYear(); y <= new Date(to * 1000).getUTCFullYear(); y++) {
        for (const m of [0, 3, 6, 9]) out.push({ t: noon(y, m, 18), kind: 'earnings', text: [`Q${((m / 3 + 3) % 4) + 1} results (made up)`, `EPS ${(18 + (y % 7) + m / 3).toFixed(2)}, expected ${(18.4 + (y % 5) + m / 3).toFixed(2)}`] });
        for (const m of [5, 11]) out.push({ t: noon(y, m, 5), kind: 'dividend', text: [`Dividend ${(4 + (y % 4) * 1.5).toFixed(2)} (made up)`, 'Ex-dividend date'] });
        if (y % 3 === 0) out.push({ t: noon(y, 8, 9), kind: 'split', text: ['Split 1 : 2 (made up)'] });
      }
      return out.filter((e) => e.t >= from && e.t <= to);
    },
  },
  footprint: {
    async getFootprint(symbol, interval, { from, to }) {
      const bars = await base.getBars(symbol, interval, { from, count: 500 });
      return bars.filter((b) => b.t <= to).map((b) => footprintOf(b, intervalSeconds(interval)));
    },
    subscribeFootprint: (symbol, interval, onBar) => base.subscribe!(symbol, interval, (b) => onBar(footprintOf(b, intervalSeconds(interval)))),
  },
  depth: {
    subscribeDepth(symbol, onDepth) {
      let price = 0;
      void base.getBars(symbol, '5m', { count: 1 }).then(([b]) => (price ||= b?.c ?? 0));
      const off = base.subscribe!(symbol, '5m', (b) => (price = b.c));
      const side = (sign: number): MarketDepth['bids'] => Array.from({ length: 20 }, (_, k) => ({ price: Number((Math.round(price / 0.05) * 0.05 + sign * 0.05 * (k + 1)).toFixed(2)), qty: Math.round(50 + Math.random() * 400 * (1 + k / 4)) }));
      const id = setInterval(() => price && onDepth({ bids: side(-1), asks: side(1) }), 700);
      return () => {
        off();
        clearInterval(id);
      };
    },
  },
  options: {
    async getOptionChain(symbol, expiry) {
      if (OPTION.test(symbol) || DERIVED[symbol]) return undefined;
      const last = getBars(symbol, '5m', 1)[0]!;
      // About 250 strikes to the price, in round numbers: 100 apart at 24,000, 10 at 2,900.
      const rough = last.c / 250;
      const ten = 10 ** Math.floor(Math.log10(rough));
      const step = ten * (rough / ten < 1.5 ? 1 : rough / ten < 3.5 ? 2 : rough / ten < 7.5 ? 5 : 10);
      const thursday = ((4 - new Date().getUTCDay() + 7) % 7 || 7) * 86_400_000;
      const expiries = [0, 1, 2, 3].map((k) => new Date(Date.now() + thursday + k * 604_800_000).toISOString().slice(0, 10));
      const pick = expiry && expiries.includes(expiry) ? expiry : expiries[0]!;
      const mid = Math.round(last.c / step) * step;
      const leg = (strike: number, call: boolean): OptionLeg => {
        const away = (call ? strike - mid : mid - strike) / step;
        const oi = Math.round(4_000_000 * Math.exp(-((away - 3) ** 2) / 12) * (0.6 + 0.8 * noise(strike + expiries.indexOf(pick), call ? 1 : 2)));
        return { symbol: `${symbol} ${strike} ${call ? 'C' : 'P'}`, price: optionBar(last, strike, call).c, oi, oiChange: Math.round(oi * (noise(strike, call ? 3 : 4) - 0.4) * 0.5) };
      };
      return { expiry: pick, expiries, spot: last.c, strikes: Array.from({ length: 21 }, (_, i) => mid + (i - 10) * step).map((strike) => ({ strike, call: leg(strike, true), put: leg(strike, false) })) };
    },
  },
} satisfies Record<string, Partial<Datafeed>>;
export type FeedExtra = keyof typeof EXTRAS;

/** The market as seen from a country `zone` seconds ahead of UTC, with only the kinds of data asked for. */
export function makeFeed(zone: number, extras: readonly FeedExtra[]): Datafeed {
  if (zone !== ZONE) {
    ZONE = zone;
    cache.clear();
  }
  return Object.assign({ ...base }, ...extras.map((k) => EXTRAS[k]));
}
