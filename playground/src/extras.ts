// Example scripts, and a stand-in for an app's own AI. Everything is kept until the page is reloaded and nothing is sent anywhere.
import { storageScriptStore, type ChartAssistant, type SavedScript } from '@sspart/charts/react';

const TREND = `indicator("My trend", overlay=true)

length = input.int(20, "Length", minval=2)
source = input.source(close, "Source")

average = ta.ema(source, length)
rising = average > average[1]

plot(average, "Average", color=color.blue)
plotshape(ta.crossover(close, average) and rising, "Buy", location=location.belowbar, color=color.green)
plotshape(ta.crossunder(close, average), "Sell", location=location.abovebar, color=color.red)
`;
const STOP = `indicator("My trailing stop", overlay=true)

atr = ta.atr(input.int(10, "Length"))
up = hl2 + 3 * atr
dn = hl2 - 3 * atr
upper = up
lower = dn
upper := up < nz(upper[1], up) or close[1] > nz(upper[1], up) ? up : nz(upper[1], up)
lower := dn > nz(lower[1], dn) or close[1] < nz(lower[1], dn) ? dn : nz(lower[1], dn)
var dir = 1
if close > nz(upper[1], upper)
    dir := 1
else if close < nz(lower[1], lower)
    dir := -1
plot(dir == 1 ? lower : upper, "Stop", color=color.orange)
`;
const STRENGTH = `indicator("My strength", overlay=false)

length = input.int(14, "Length", minval=2)
strength = ta.rsi(close, length)

plot(strength, "Strength", color=color.purple)
plot(ta.sma(strength, 9), "Average", color=color.orange)
hline(70)
hline(30)
`;

const SCRIPTS: SavedScript[] = [
  { id: 'trend', name: 'My trend', code: TREND },
  { id: 'stop', name: 'My trailing stop', code: STOP },
  { id: 'strength', name: 'My strength', code: STRENGTH },
];
const kept = new Map([['scripts', JSON.stringify(SCRIPTS)]]);
/** Storage that forgets on a reload: the site promises to keep nothing on a visitor's device. */
export const memory = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
export const scripts = storageScriptStore(memory, 'scripts');

export const assistant: ChartAssistant = async function* ({ bars, indicators, drawings, symbol, range }) {
  const say = [`This is a stand-in, not a real AI: your own goes here. It was given ${bars.length} bars of ${symbol}${range.selected ? ' from the part you marked' : ''}, ${indicators.length} indicators and ${drawings.length} drawings. `];
  if (bars.length) {
    const [a, b] = [bars[0]!.o, bars.at(-1)!.c];
    say.push(`The price went from ${a.toFixed(2)} to ${b.toFixed(2)} (${(((b - a) / a) * 100).toFixed(2)}%), `, `between ${Math.min(...bars.map((x) => x.l)).toFixed(2)} and ${Math.max(...bars.map((x) => x.h)).toFixed(2)}.`);
  }
  for (const s of say) {
    await new Promise((r) => setTimeout(r, 250));
    yield s;
  }
};
