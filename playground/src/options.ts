// What can be switched in the playground, the starting points, the link that brings a choice back, and the code for it.
import type { ChartFeatures, ChartLayoutKind, TradingChartState } from '@sspart/charts/react';

export const GROUPS = {
  Analysis: {
    indicators: ['Indicators', '359, in a list people can search'],
    drawing: ['Drawing tools', '86 tools down the left side'],
    compare: ['Compare symbols', 'The + beside the symbol'],
    scripts: ['Script editor', 'People write their own indicators'],
    ask: ['Ask AI', 'You connect your own AI'],
  },
  Trading: {
    trading: ['Orders on the chart', 'Buy and Sell, on paper here'],
    quick: ['One-click orders', 'People still have to turn it on'],
    alerts: ['Alerts', 'On a price, an indicator or a drawing'],
    executions: ['Buy and sell marks', 'Where each order filled'],
  },
  'Market data': {
    depth: ['Order book', 'Needs bids and asks from you'],
    footprint: ['Footprint', 'A chart type: volume at each price'],
    options: ['Option chain', 'Strikes, open interest, max pain'],
    events: ['Company events', 'Results, dividends and splits'],
  },
  Screen: {
    toolbar: ['Toolbar'],
    watchlist: ['Watchlist'],
    layouts: ['Up to 16 charts', 'With saved layouts'],
    replay: ['Bar replay', 'Step through the past'],
    settings: ['Chart settings'],
    templates: ['Templates', 'Save a look and use it again'],
    image: ['Save as image'],
    contextMenu: ['Right-click menus'],
    priceMenu: ['+ beside the price', 'Alert, order or line at that price'],
  },
} as const satisfies Record<string, Record<string, readonly [string, string?]>>;
type Groups = typeof GROUPS;
export type Feature = { [G in keyof Groups]: keyof Groups[G] }[keyof Groups];
export const FEATURES = Object.values(GROUPS).flatMap((g) => Object.keys(g)) as Feature[];
/** A switch that does nothing while another is off. */
export const NEEDS: Partial<Record<Feature, Feature>> = { scripts: 'indicators', quick: 'trading', executions: 'trading', templates: 'indicators' };

export const COUNTRIES = {
  us: { label: 'United States', locale: 'en-US', timeZone: 'America/New_York', zone: -18_000 },
  gb: { label: 'United Kingdom', locale: 'en-GB', timeZone: 'Europe/London', zone: 0 },
  de: { label: 'Germany', locale: 'de-DE', timeZone: 'Europe/Berlin', zone: 3_600 },
  in: { label: 'India', locale: 'en-IN', timeZone: 'Asia/Kolkata', zone: 19_800 },
  jp: { label: 'Japan', locale: 'ja-JP', timeZone: 'Asia/Tokyo', zone: 32_400 },
} as const;
export type Country = keyof typeof COUNTRIES;

export const LAYOUTS: { value: ChartLayoutKind; label: string }[] = [
  { value: '1', label: '1 chart' },
  { value: '2h', label: '2 charts' },
  { value: '4', label: '4 charts' },
  { value: '6', label: '6 charts' },
  { value: '9', label: '9 charts' },
  { value: '16', label: '16 charts' },
];
export const TYPES = [
  { value: 'candle', label: 'Candles' },
  { value: 'hollow', label: 'Hollow candles' },
  { value: 'ohlc', label: 'Bars' },
  { value: 'heikin', label: 'Heikin Ashi' },
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'baseline', label: 'Baseline' },
  { value: 'footprint', label: 'Footprint' },
  { value: 'svp', label: 'Volume profile' },
  { value: 'renko', label: 'Renko' },
] as const;
export type ChartType = (typeof TYPES)[number]['value'];

export type Start = Partial<TradingChartState>;
type Cell = NonNullable<TradingChartState['cells'][number]>;
export const cell = (symbol: string, interval: Cell['interval'], type: string, volume: boolean, ...studies: [string, Record<string, number>?][]): Cell =>
  ({ symbol, interval, chart: { type, priceMode: 'normal', volume, panes: [], plugins: { studies: studies.map(([t, params = {}], i) => ({ id: `${t}-${i + 1}`, type: t, params })) } } }) as unknown as Cell;

const only = (...on: Feature[]) => FEATURES.filter((f) => !on.includes(f));
export const PRESETS = {
  all: { label: 'Everything', off: [] as Feature[], state: { layout: '1', panel: 'watchlist', cells: [cell('MARLIN', '5m', 'candle', true, ['bb'], ['rsi'], ['macd'])] } as Start },
  simple: { label: 'Simple price chart', off: only(), state: { layout: '1', panel: null, cells: [cell('MARLIN', '1D', 'area', false)] } as Start },
  investor: { label: 'Investor', off: only('toolbar', 'indicators', 'compare', 'watchlist', 'events', 'alerts', 'image', 'settings'), state: { layout: '1', panel: 'watchlist', cells: [cell('KELP', '1D', 'candle', true, ['sma', { length: 50 }], ['ema', { length: 200 }])] } as Start },
  trader: { label: 'Active trader', off: ['ask', 'scripts', 'options', 'events'] as Feature[], state: { layout: '2h', panel: 'depth', cells: [cell('MARLIN', '5m', 'candle', true, ['vwap'], ['rsi']), cell('MARLIN', '1h', 'candle', true, ['ema', { length: 21 }])] } as Start },
  options: { label: 'Options', off: ['ask', 'scripts', 'footprint', 'depth', 'events'] as Feature[], state: { layout: '1', panel: 'options', cells: [cell('REEF50', '15m', 'candle', false, ['ema', { length: 21 }])] } as Start },
};
export type Preset = keyof typeof PRESETS;

export interface Choice {
  start: Preset;
  off: Feature[];
  country: Country;
  dark: boolean;
}
const FIRST: Choice = { start: 'all', off: [], country: 'us', dark: false };

const has = <T extends object>(o: T, k: string | null): k is Extract<keyof T, string> => k !== null && Object.hasOwn(o, k);
/** A link from someone else can hold anything: only what is known here is used. */
export function readLink(hash: string): Choice & { layout?: ChartLayoutKind; type?: ChartType } {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const start = has(PRESETS, q.get('start')) ? (q.get('start') as Preset) : FIRST.start;
  const off = q.get('off');
  return {
    start,
    off: off === null ? PRESETS[start].off : FEATURES.filter((f) => off.split(',').includes(f)),
    country: has(COUNTRIES, q.get('country')) ? (q.get('country') as Country) : FIRST.country,
    dark: q.get('theme') === 'dark',
    layout: LAYOUTS.find((l) => l.value === q.get('charts'))?.value,
    type: TYPES.find((t) => t.value === q.get('type'))?.value,
  };
}
export const sameOff = (a: readonly Feature[], b: readonly Feature[]) => a.length === b.length && a.every((f) => b.includes(f));
export function writeLink(c: Choice, now: { layout?: string; type?: string }) {
  const p = PRESETS[c.start];
  const q: string[] = [];
  const add = (k: string, v: string | undefined, usual: string | undefined) => v !== undefined && v !== usual && q.push(`${k}=${v}`);
  add('start', c.start, FIRST.start);
  if (!sameOff(c.off, p.off)) q.push(`off=${c.off.join(',')}`);
  add('country', c.country, FIRST.country);
  add('theme', c.dark ? 'dark' : 'light', 'light');
  add('charts', LAYOUTS.find((l) => l.value === now.layout)?.value, p.state.layout);
  add('type', TYPES.find((t) => t.value === now.type)?.value, p.state.cells![0]!.chart!.type);
  return q.length ? `#${q.join('&')}` : '';
}

/** The parts of the terminal with a switch in `features`; the rest are there when their prop is. */
const FLAGS = ['contextMenu', 'priceMenu', 'indicators', 'compare', 'replay', 'settings', 'templates', 'image', 'executions'] as const satisfies readonly (keyof ChartFeatures & Feature)[];
export const featuresFrom = (on: (f: Feature) => boolean): ChartFeatures => Object.fromEntries(FLAGS.map((f) => [f, on(f)]));

/** What a visitor pastes into their own app for these choices. */
export function codeFor(c: Choice, symbol: string, interval: string) {
  const on = (f: Feature) => !c.off.includes(f) && !(NEEDS[f] && c.off.includes(NEEDS[f]));
  const { locale, timeZone } = COUNTRIES[c.country];
  const parts = ['SspartTradingChart', on('watchlist') && 'SspartWatchlist', on('alerts') && 'applyAlert', on('layouts') && 'localLayoutStore', on('templates') && 'localTemplateStore', on('scripts') && 'localScriptStore'].filter(Boolean);
  const types = on('alerts') ? ['type PriceAlert'] : [];
  const names = [...parts, ...types];
  const off = FLAGS.filter((f) => !on(f) && !(NEEDS[f] && c.off.includes(NEEDS[f]))).map((f) => `${f}: false`);
  const data = [on('depth') && 'subscribeDepth', on('footprint') && 'getFootprint', on('options') && 'getOptionChain', on('events') && 'getEvents'].filter(Boolean);
  const stores = [on('layouts') && 'const layouts = localLayoutStore();', on('templates') && 'const templates = localTemplateStore();', on('scripts') && 'const scripts = localScriptStore();'].filter(Boolean);
  const lines = (...l: (string | false)[]) => l.filter((x) => x !== false).join('\n');
  return `${lines(
    names.length > 3 ? `import {\n${names.map((n) => `  ${n},`).join('\n')}\n} from '@sspart/charts/react';` : `import { ${names.join(', ')} } from '@sspart/charts/react';`,
    `import { SspartThemeProvider } from '@sspart/ui/theme';`,
    (on('alerts') || on('watchlist')) && `import { useState } from 'react';`,
    '',
    `import { feed } from './feed'; // your market data${data.length ? `, with ${data.join(', ')}` : ''}`,
    on('ask') && `import { assistant } from './assistant'; // your AI: gets the question and the bars, returns text`,
    on('trading') && `import { placeOrder } from './broker'; // your broker; without onOrder, trading is on paper`,
    on('watchlist') && `import { quotes } from './quotes'; // { ${symbol.includes(' ') ? `'${symbol}'` : symbol}: { price, prevClose, name } }`,
    '',
    ...(stores.length ? [`// Kept in the browser. Pass your own { list, load, save, remove } to keep them on your server.`, ...(stores as string[]), ''] : []),
    `export function Chart() {`,
    on('alerts') && `  const [alerts, setAlerts] = useState<PriceAlert[]>([]);`,
    on('watchlist') && `  const [lists, setLists] = useState([{ id: 'mine', name: 'My list', symbols: ['${symbol}'] }]);`,
    on('watchlist') && `  const [symbol, setSymbol] = useState('${symbol}');`,
    on('watchlist') && `  const watchlist = <SspartWatchlist variant="panel" lists={lists} onListsChange={setLists} quotes={quotes} selected={symbol} onSelect={setSymbol} search={feed.search} />;`,
    `  return (`,
    `    <SspartThemeProvider mode="${c.dark ? 'dark' : 'light'}">`,
    `      <SspartTradingChart`,
    `        datafeed={feed}`,
    on('watchlist') ? `        symbol={symbol}` : `        symbol="${symbol}"`,
    on('watchlist') && `        onSymbolChange={setSymbol}`,
    `        interval="${interval}"`,
    `        height="100vh"`,
    `        locale="${locale}"`,
    `        timeZone="${timeZone}"`,
    !on('toolbar') && `        toolbar={false}`,
    !on('drawing') && `        drawingTools={false}`,
    on('layouts') ? `        layoutStore={layouts}` : `        layouts={false}`,
    on('templates') && `        templateStore={templates}`,
    on('scripts') && `        scriptStore={scripts}`,
    on('ask') && `        assistant={assistant}`,
    on('trading') ? `        onOrder={placeOrder}` : `        trading={false}`,
    on('trading') && `        tradeFeatures={{ reverse: true, partialClose: true, trailingStop: true, partExits: true${on('quick') ? ', quickTrade: true' : ''} }}`,
    on('alerts') && `        alerts={alerts}`,
    on('alerts') && `        onAlert={(e) => setAlerts((list) => applyAlert(list, e))}`,
    on('alerts') && `        alertFeatures={{ conditions: true, indicators: true, drawings: true }}`,
    on('watchlist') && `        panels={[{ id: 'watchlist', label: 'Watchlist', icon: 'list', content: watchlist }]}`,
    off.length > 0 && `        features={{ ${off.join(', ')} }}`,
    `      />`,
    `    </SspartThemeProvider>`,
    `  );`,
    `}`,
  )}\n`;
}
