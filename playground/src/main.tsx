// The playground: SspartTradingChart with everything on, beside a panel that switches its parts off and on.
import { GRIDS, SspartTradingChart, SspartWatchlist, storageDrawingStore, storageTemplateStore, type LayoutStore, type SavedLayoutInfo, type TradingChartState, type WatchQuote } from '@sspart/charts/react';
import { chart } from '@sspart/core/tokens';
import { SspartButton } from '@sspart/ui/button';
import { SspartSwitch } from '@sspart/ui/checks';
import { SspartToaster, toast } from '@sspart/ui/feedback';
import { SspartSelect } from '@sspart/ui/inputs';
import { SspartDialog, SspartDrawer } from '@sspart/ui/overlays';
import { SspartThemeProvider, useSspartMode } from '@sspart/ui/theme';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';

import { ALL_ALERTS, useDemoAlerts } from './alerts';
import { makeFeed, quote, SYMBOLS, type FeedExtra } from './data';
import { assistant, memory, scripts } from './extras';
import { cell, codeFor, COUNTRIES, featuresFrom, GROUPS, LAYOUTS, NEEDS, PRESETS, readLink, sameOff, TYPES, writeLink, type ChartType, type Choice, type Country, type Feature, type Preset, type Start } from './options';

const COLORS = { brand: '#021255', dark: { brand: '#9db2ff' }, chart: [...chart.light] };
const EXTRAS: FeedExtra[] = ['depth', 'footprint', 'options', 'events'];
const TRADES = { reverse: true, partialClose: true, trailingStop: true, partExits: true };

const saved = new Map<string, SavedLayoutInfo & { state: TradingChartState }>();
const layoutStore: LayoutStore = {
  list: async () => [...saved.values()].sort((a, b) => b.updated - a.updated),
  load: async (id) => saved.get(id)?.state ?? null,
  async save({ id = `l${Date.now()}`, name, state }) {
    saved.set(id, { id, name, updated: Date.now(), state });
    return { id };
  },
  remove: async (id) => void saved.delete(id),
};
const drawingStore = storageDrawingStore(memory);
const templateStore = storageTemplateStore(memory);

const STOCKS = SYMBOLS.map((s) => s.symbol);
const LISTS = [
  { id: 'all', name: 'My list', symbols: STOCKS },
  { id: 'indices', name: 'Indices', symbols: STOCKS.slice(0, 3) },
];
const quoteOf = (symbol: string): WatchQuote => {
  const { prev, change: _change, pct: _pct, avgVolume, ...q } = quote(symbol);
  return { ...q, prevClose: prev, avgVolume, name: SYMBOLS.find((s) => s.symbol === symbol)?.name };
};
const allQuotes = () => Object.fromEntries(STOCKS.map((s) => [s, quoteOf(s)]));

function Watchlist({ zone, selected, onSelect, search }: { zone: number; selected: string; onSelect: (s: string) => void; search: Parameters<typeof SspartWatchlist>[0]['search'] }) {
  const [lists, setLists] = useState<Parameters<typeof SspartWatchlist>[0]['lists']>(LISTS);
  const [quotes, setQuotes] = useState(allQuotes);
  useEffect(() => {
    setQuotes(allQuotes());
    const id = setInterval(() => !document.hidden && setQuotes(allQuotes()), 2000);
    return () => clearInterval(id);
  }, [zone]);
  return <SspartWatchlist variant="panel" lists={lists} onListsChange={setLists} quotes={quotes} selected={selected} onSelect={onSelect} search={search} />;
}

const copy = async (text: string, done: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error('This browser did not allow copying. Select the text and copy it by hand.');
  }
};

const phone = matchMedia('(max-width: 900px)');
const usePhone = () => useSyncExternalStore((f) => (phone.addEventListener('change', f), () => phone.removeEventListener('change', f)), () => phone.matches);

/** Indicators put away while many charts are on screen, by symbol. */
const tucked = new Map<string, unknown[]>();
/** The chart state with another layout or chart type, everything else as it was. */
const withLayout = (s: Start, layout: TradingChartState['layout']): Start => {
  const n = GRIDS[layout].cells.length;
  const crowd = n >= 6;
  const mine = s.cells!.slice(0, n);
  const taken = mine.map((c) => c.symbol);
  // The added charts each show another symbol. Many together have room for the price alone, so the side panel shuts too.
  const more = Array.from({ length: Math.max(0, n - mine.length) }, (_, i) => {
    const free = STOCKS.filter((x) => !taken.includes(x));
    return cell(free[i % free.length]!, i < free.length ? mine[0]!.interval : '1D', 'candle', false);
  });
  const cells = [...mine, ...more].map((c) => {
    const plugins = c.chart!.plugins as { studies?: unknown[] };
    if (crowd) {
      if (plugins.studies?.length) tucked.set(c.symbol, plugins.studies);
      return { ...c, chart: { ...c.chart!, volume: false, plugins: { ...plugins, studies: [] } } };
    }
    const back = !plugins.studies?.length && tucked.get(c.symbol);
    return back ? { ...c, chart: { ...c.chart!, plugins: { ...plugins, studies: back } } } : c;
  });
  tucked.forEach((_, k) => !crowd && tucked.delete(k));
  // '' and not null: 0.32.0 reads a saved null as "the app's first panel".
  return { ...s, layout, active: 0, sizes: undefined, cells, ...(crowd && { panel: '' }) };
};
const withType = (s: Start, type: ChartType): Start => ({ ...s, cells: s.cells!.map((c, i) => (i === (s.active ?? 0) ? { ...c, chart: { ...c.chart!, type, ...(type === 'footprint' && { volume: false }) } } : c)) });
const begin = (start: Preset, layout?: TradingChartState['layout'], type?: ChartType): Start => {
  let s: Start = phone.matches ? { ...PRESETS[start].state, panel: null } : PRESETS[start].state;
  if (layout) s = withLayout(s, layout);
  return type ? withType(s, type) : s;
};

function Playground({ choice, setChoice, first }: { choice: Choice; setChoice: (c: Choice) => void; first: Start }) {
  const { start, off, country } = choice;
  const on = (f: Feature) => !off.includes(f) && !(NEEDS[f] && off.includes(NEEDS[f]));
  const c = COUNTRIES[country];
  // A new `run` starts the chart again from `state`; switches change it in place.
  const [run, setRun] = useState({ n: 0, state: first });
  const [now, setNow] = useState<Start>(first);
  const active = now.cells![now.active ?? 0] ?? now.cells![0]!;
  const type = active.chart?.type;
  const [symbol, setSymbol] = useState(active.symbol);
  const begun = (state: Start) => {
    setRun((r) => ({ n: r.n + 1, state }));
    setNow(state);
    setSymbol((state.cells![state.active ?? 0] ?? state.cells![0]!).symbol);
  };

  const extras = EXTRAS.filter(on).join();
  const feed = useMemo(() => makeFeed(c.zone, extras.split(',').filter(Boolean) as FeedExtra[]), [c.zone, extras]);
  const alerts = useDemoAlerts(toast);
  const narrow = usePhone();
  const [open, setOpen] = useState(!narrow);
  const [code, setCode] = useState(false);

  // The Features button is in the page's own header, there before this loads.
  const button = useRef(document.getElementById('features'));
  useEffect(() => {
    const b = button.current!;
    b.hidden = false;
    const flip = () => setOpen((o) => !o);
    b.addEventListener('click', flip);
    return () => b.removeEventListener('click', flip);
  }, []);
  useEffect(() => button.current!.setAttribute('aria-expanded', String(open)), [open]);

  const link = writeLink(choice, { layout: now.layout, type });
  useEffect(() => history.replaceState(null, '', link || location.pathname), [link]);

  const turn = (f: Feature, v: boolean) => setChoice({ ...choice, off: v ? off.filter((x) => x !== f) : [...off, f] });
  const own = !sameOff(off, PRESETS[start].off);
  const panel = (
    <div className="pg-options">
      <SspartSelect
        size="small"
        label="Start from"
        value={own ? 'own' : start}
        onChange={(v) => {
          if (v === 'own') return;
          setChoice({ ...choice, start: v as Preset, off: PRESETS[v as Preset].off });
          begun(begin(v as Preset));
        }}
        options={[...Object.entries(PRESETS).map(([value, p]) => ({ value, label: p.label })), ...(own ? [{ value: 'own', label: 'Your own mix' }] : [])]}
      />
      <SspartSelect size="small" label="Country" hint="For numbers, dates and times" value={country} onChange={(v) => setChoice({ ...choice, country: v })} options={(Object.keys(COUNTRIES) as Country[]).map((k) => ({ value: k, label: COUNTRIES[k].label }))} />
      <div className="pg-two">
        <SspartSelect size="small" label="Charts" value={LAYOUTS.some((l) => l.value === now.layout) ? now.layout! : ''} onChange={(v) => begun(withLayout(now, v as TradingChartState['layout']))} options={LAYOUTS} />
        <SspartSelect size="small" label="Chart type" value={TYPES.some((t) => t.value === type) ? (type as ChartType) : ''} onChange={(v) => begun(withType(now, v as ChartType))} options={TYPES.filter((t) => t.value !== 'footprint' || on('footprint'))} />
      </div>
      <SspartSwitch size="small" label="Dark" checked={choice.dark} onChange={(dark) => setChoice({ ...choice, dark })} />
      {Object.entries(GROUPS).map(([name, features]) => (
        <fieldset key={name}>
          <legend>{name}</legend>
          {(Object.entries(features) as [Feature, readonly [string, string?]][]).map(([f, [label, hint]]) => (
            <SspartSwitch key={f} size="small" label={label} hint={hint} checked={on(f)} disabled={!!NEEDS[f] && off.includes(NEEDS[f])} onChange={(v) => turn(f, v)} />
          ))}
        </fieldset>
      ))}
    </div>
  );
  const foot = (
    <div className="pg-foot">
      <SspartButton size="small" onClick={() => setCode(true)}>Get the code</SspartButton>
      <SspartButton size="small" variant="outline" onClick={() => copy(location.origin + location.pathname + link, 'Link copied. It opens the playground with these choices.')}>Copy link</SspartButton>
      <SspartButton
        size="small"
        variant="ghost"
        tone="neutral"
        onClick={() => {
          setChoice({ start: 'all', off: [], country: 'us', dark: false });
          begun(begin('all'));
        }}
      >
        Start over
      </SspartButton>
    </div>
  );
  const text = codeFor(choice, active.symbol, active.interval);

  return (
    <>
      {!narrow && open && (
        <aside className="pg-side" aria-label="Features">
          {panel}
          {foot}
        </aside>
      )}
      <div className="pg-chart">
        <SspartTradingChart
          key={run.n}
          datafeed={feed}
          symbol={symbol}
          onSymbolChange={setSymbol}
          onActiveChange={(_, s) => setSymbol(s)}
          initialState={run.state}
          onStateChange={setNow}
          height="100%"
          locale={c.locale}
          timeZone={c.timeZone}
          productLabels={country === 'in' ? undefined : { intraday: 'Day trade', delivery: 'Overnight' }}
          prevClose={(s) => (STOCKS.includes(s) ? quote(s).prev : undefined)}
          toolbar={on('toolbar')}
          drawingTools={on('drawing')}
          layouts={on('layouts')}
          layoutStore={on('layouts') ? layoutStore : undefined}
          drawingStore={drawingStore}
          templateStore={on('templates') ? templateStore : undefined}
          scriptStore={on('scripts') ? scripts : undefined}
          assistant={on('ask') ? assistant : undefined}
          trading={on('trading')}
          tradeFeatures={on('quick') ? { ...TRADES, quickTrade: true } : TRADES}
          {...(on('alerts') && { ...alerts, alertFeatures: ALL_ALERTS, alertLists: LISTS })}
          panels={on('watchlist') ? [{ id: 'watchlist', label: 'Watchlist', icon: 'list', content: <Watchlist zone={c.zone} selected={symbol} onSelect={setSymbol} search={feed.search} /> }] : []}
          features={{ ...featuresFrom(on), depth: on('depth'), footprint: on('footprint'), events: on('events') }}
        />
      </div>
      {narrow && (
        <SspartDrawer side="bottom" open={open} onClose={() => setOpen(false)} title="Features" footer={foot}>
          {panel}
        </SspartDrawer>
      )}
      <SspartDialog open={code} onClose={() => setCode(false)} size="lg" title="The code for your chart" description="React. Paste it into your app and connect your own data." actions={<SspartButton onClick={() => copy(text, 'Code copied')}>Copy code</SspartButton>}>
        <pre className="pg-code" tabIndex={0}>{text}</pre>
      </SspartDialog>
    </>
  );
}

/** The theme provider takes its mode once; later changes go through its own setter. */
function Mode({ dark }: { dark: boolean }) {
  const { setPreference } = useSspartMode();
  useEffect(() => setPreference(dark ? 'dark' : 'light'), [dark, setPreference]);
  return null;
}

function App() {
  const [{ layout, type, ...link }] = useState(() => readLink(location.hash));
  const [choice, setChoice] = useState<Choice>(link);
  const [first] = useState(() => begin(link.start, layout, type));
  return (
    <SspartThemeProvider mode={choice.dark ? 'dark' : 'light'} persist={false} colors={COLORS}>
      <Mode dark={choice.dark} />
      <Playground choice={choice} setChoice={setChoice} first={first} />
      <SspartToaster position="top-center" />
    </SspartThemeProvider>
  );
}

// A link pasted over this page changes only its end, which loads nothing by itself.
addEventListener('hashchange', () => location.reload());
createRoot(document.getElementById('playground')!).render(<App />);
