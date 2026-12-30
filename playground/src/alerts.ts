// What an app does with chart alerts: keep them, watch prices and notify. Here it all runs in the page;
// a real app's server watches, so an alert goes off with the chart closed.
import type { ChartInterval } from '@sspart/charts';
import { applyAlert, checkAlert, loadIndicators, type AlertEvent, type AlertLogEntry, type PriceAlert } from '@sspart/charts/alerts';
import { useEffect, useRef, useState } from 'react';

import { getBars, subscribe } from './data';

/** Everything `checkAlert` can watch, which is what this demo runs. */
export const ALL_ALERTS = { conditions: true, indicators: true, drawings: true, several: true, pause: true, reminders: true, plans: true, lists: true, about: 'Here, alerts stop when you close the page.' };

const last = (symbol: string) => getBars(symbol, '5m', 1)[0]!.c;

const seed = (): PriceAlert[] => {
  const p = last('MARLIN');
  return [
    { id: 'one', symbol: 'MARLIN', price: Math.round(p * 1.004), when: 'above', note: 'Breakout' },
    { id: 'two', symbol: 'MARLIN', price: Math.round(p * 0.996), when: 'below' },
  ];
};

export function useDemoAlerts(notify: (message: string) => void) {
  const [alerts, setAlerts] = useState(seed);
  const [alertLog, setLog] = useState<AlertLogEntry[]>([]);
  const now = useRef({ alerts, notify });
  now.current = { alerts, notify };
  // Each alert's own bars: an alert on an indicator reads the interval it was set on.
  const feeds = [...new Set(alerts.flatMap((a) => (a.symbols ?? [a.symbol]).map((s) => `${s}|${a.interval ?? '5m'}`)))].sort().join(',');
  useEffect(() => {
    let on = true;
    const offs: (() => void)[] = [];
    void loadIndicators().then(() => {
      if (!on) return;
      for (const [symbol, interval] of feeds.split(',').filter(Boolean).map((f) => f.split('|') as [string, ChartInterval])) {
        const bars = getBars(symbol, interval, 400);
        offs.push(
          subscribe(symbol, interval, (bar) => {
            if (bars[bars.length - 1]?.t === bar.t) bars[bars.length - 1] = bar;
            else bars.push(bar);
            for (const a of now.current.alerts) {
              if (!(a.symbols ?? [a.symbol]).includes(symbol) || (a.interval ?? '5m') !== interval || a.triggered) continue;
              const r = checkAlert(a, bars, { symbol });
              if (r.fired) {
                now.current.notify(r.message);
                setLog((l) => [...l, { id: `${a.id}-${l.length}`, alert: a.id, symbol, message: r.message, t: Date.now() / 1000 }]);
              }
              if (r.fired || a.symbols || r.alert.side !== a.side) setAlerts((l) => l.map((x) => (x === a ? r.alert : x)));
            }
          }),
        );
      }
    });
    return () => {
      on = false;
      offs.forEach((f) => f());
    };
  }, [feeds]);
  const onAlert = (e: AlertEvent) => setAlerts((l) => applyAlert(l, e));
  return { alerts, onAlert, alertLog };
}
