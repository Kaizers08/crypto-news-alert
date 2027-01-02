"use strict";
/* The Tools page: setups, indicators, EMA 36, market pulse and volatility. tools/study_setups.py tests the same rules on past candles. */
const KIT_TOOLS = [["setupbids", "Setup bids"], ["setups", "Setups"], ["watch", "Watchlist"], ["tryout", "Try-out"], ["range", "Range play"], ["rektproof", "RektProof"], ["guides", "Indicators"], ["ema", "EMA 36"], ["pulse", "Pulse"], ["total3", "TOTAL3"], ["btc", "Bitcoin (BTC)"], ["emotions", "Market emotions"], ["volatility", "Volatility"]], KIT_STRATEGIES = [["bids", "Strategy bids"], ["crash", "Crash buy"], ["panic", "Panic buy"], ["picks", "Monitor picks"]];
/* What each page is for, in one line. */
const KIT_ABOUT = { range: "A range is swept, fails to break, and comes back. For practice and learning.", rektproof: "The setups of the RektProof course, tested and drawn. For practice and learning.", tryout: "Setups with a high win rate in our training that are not proven yet.", setupbids: "Where to bid now, and the setup behind each bid.", setups: "Which coins have a setup now, long or short.", watch: "The coins you starred, with your notes. They stay here until you remove the star.", guides: "Do the indicators of a coin point up or down?", ema: "Is each coin above or below its EMA 36?", pulse: "How the whole market is doing.", total3: "All coins except Bitcoin and Ethereum in one chart, in billions of dollars. Draw on it, and see what each strategy says.", btc: "The live chart of Bitcoin. Draw on it, and see what each strategy says.", emotions: "Which coins are greedy and which are fearful now.", volatility: "How far each coin can swing in 24 hours.", coin: "The live chart, setups and indicators of this coin.",
  bids: "Every bid of the strategies, and how the finished ones ended.", crash: "Buy the bounce after a sudden crash in a strong coin.", panic: "Buy far below the price when the market panics.", picks: "The setups that the app chose by itself. They are still being tested." };
const KIT_TIMES = { crash: [["crashAll", "All"], ["dips1", "1h, intraday"], ["dips", "4h, day trade"]], panic: [["panicAll", "All"], ["panic15", "15m, scalp"], ["panic2h", "2h, intraday"], ["panic4h", "4h, day trade"]] }; // One tab, with a page for each timeframe.
const KIT_VIEWS = [...KIT_TOOLS, ...KIT_STRATEGIES].flatMap(([k]) => KIT_TIMES[k]?.map(([v]) => v) || k), tabOf = (v) => Object.keys(KIT_TIMES).find((k) => KIT_TIMES[k].some(([x]) => x === v)) || v;
const ownPrices = () => kit.view !== "coin" && !KIT_TOOLS.some(([k]) => k === kit.view); // These do not use the coins of the chosen platform.
/* Seconds in each candle. Binance has no 45m and 3h, so those are joined from smaller ones. */
const KIT_FRAMES = { "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800, "45m": 2700, "1h": 3600, "2h": 7200, "3h": 10800, "4h": 14400, "8h": 28800, "1d": 86400, "1w": 604800, "1M": 2592000 }, EMA_FRAMES = ["1h", "4h", "1d"], KIT_BARS = 300, MA_LONG = 200;
/* id: name, what it means for a long, the same for a short, category, and the name of the short when it has its own. */
const SETUP_KINDS = { indicator: "Indicators", strategy: "Strategy", price: "Price action", trend: "Trendline patterns" };
const dips = (line, more) => [`In an uptrend, the price dipped below the ${line} and closed back above it.${more}`, `In a downtrend, the price rose above the ${line} and closed back below it.${more}`];
const SETUPS = {
  bounce: ["EMA 36 bounce", ...dips("EMA 36", ""), "indicator"],
  ema13: ["EMA 13 bounce", ...dips("EMA 13", " This is a quick one, for strong trends."), "indicator"],
  ema20: ["EMA 20 bounce", ...dips("EMA 20", " This is a quick one, for strong trends."), "indicator"],
  ema50: ["EMA 50 bounce", ...dips("EMA 50", " This is a deeper pullback than the EMA 36."), "indicator"],
  ma200: ["MA 200 bounce", "The price dipped below its rising long average (MA 200) and closed back above it.", "The price rose above its falling long average (MA 200) and closed back below it.", "indicator"],
  supertrend: ["Supertrend bounce", "The Supertrend line has been under the price for at least 10 candles. The price came down close to it and closed higher.", "The Supertrend line has been above the price for at least 10 candles. The price came up close to it and closed lower.", "indicator"],
  divergence: ["Early RSI divergence", "The price made a lower low while the RSI made a higher low, so the selling is getting weaker.", "The price made a higher high while the RSI made a lower high, so the buying is getting weaker.", "indicator"],
  momentum: ["Momentum", "The price is above all of its averages, with RSI at 60 or more, and it is at or near its highest price of the last 20 candles.", "The price is below all of its averages, with RSI at 40 or less, and it is at or near its lowest price of the last 20 candles.", "strategy"],
  pullback: ["Pullback", "In an uptrend, the price rested below its short average (EMA 13) but stayed above the EMA 36.", "In a downtrend, the price rose above its short average (EMA 13) but stayed below the EMA 36.", "strategy"],
  reversal: ["Reversal", "The price is still below its long average (MA 200) but has just climbed above the EMA 36.", "The price is still above its long average (MA 200) but has just dropped below the EMA 36.", "strategy"],
  breakout: ["Breakout", "The first close above the latest swing high, with the price above its averages. It is stronger after the price has moved sideways for a while.", "The first close below the latest swing low, with the price below its averages. It is stronger after the price has moved sideways for a while.", "price", "Breakdown"],
  sweep: ["Sweep", "The price went below an earlier low and closed back above it. Stop losses below that low were probably hit.", "The price went above an earlier high and closed back below it. Stop losses above that high were probably hit.", "price"],
  fvg: ["Sweep in FVG", "A sweep of an earlier low that also dipped into a Fair Value Gap, a price jump between candles that was not filled yet.", "A sweep of an earlier high that also rose into a Fair Value Gap, a price drop between candles that was not filled yet.", "price"],
  level: ["Support bounce", "The price came down to a support, a price where the market turned at least twice before, and closed higher, above it.", "The price came up to a resistance, a price where the market turned at least twice before, and closed lower, below it.", "price", "Resistance rejection"],
  retest: ["Break and retest", "The price broke above a resistance, came back to it, and held above it.", "The price broke below a support, came back to it, and held below it.", "price"],
  tline: ["Trendline bounce", "The price touched a rising line under at least 3 lows and closed higher.", "The price touched a falling line over at least 3 highs and closed lower.", "trend"],
  tbreak: ["Trendline break", "The first close above a falling line over at least 3 highs.", "The first close below a rising line under at least 3 lows.", "trend"],
  channel: ["Channel bounce", "The price moves between two lines that run side by side. It touched the lower one and closed higher.", "The price moves between two lines that run side by side. It touched the upper one and closed lower.", "trend"],
  box: ["Range break", "The price moved sideways between two flat lines and closed above the upper one.", "The price moved sideways between two flat lines and closed below the lower one.", "trend"],
  triangle: ["Ascending triangle", "The highs stop at a flat line while the lows keep rising. The price closed above the flat line.", "The lows stop at a flat line while the highs keep falling. The price closed below the flat line.", "trend", "Descending triangle"],
  coil: ["Symmetrical triangle", "The highs fall and the lows rise, so the price is squeezed. It closed above the upper line.", "The highs fall and the lows rise, so the price is squeezed. It closed below the lower line.", "trend"],
  wedge: ["Falling wedge", "Both lines fall and come closer together. The price closed above the upper one.", "Both lines rise and come closer together. The price closed below the lower one.", "trend", "Rising wedge"],
  flag: ["Bull flag", "A strong rise, then a short rest that drifts down between two lines. The price closed above the upper one.", "A strong drop, then a short rest that drifts up between two lines. The price closed below the lower one.", "trend", "Bear flag"],
  pennant: ["Bull pennant", "A strong rise, then a short rest that gets narrower. The price closed above it.", "A strong drop, then a short rest that gets narrower. The price closed below it.", "trend", "Bear pennant"],
  double: ["Double bottom", "The price turned up twice at about the same low, then closed above the high between them (the neckline).", "The price turned down twice at about the same high, then closed below the low between them (the neckline).", "trend", "Double top"],
  shoulders: ["Inverse head and shoulders", "Three lows with the middle one the deepest. The price closed above the line over the two highs between them (the neckline).", "Three highs with the middle one the highest. The price closed below the line under the two lows between them (the neckline).", "trend", "Head and shoulders"],
};
const setupName = (id, way) => (way < 0 && SETUPS[id][4]) || SETUPS[id][0];
/* The indicators that can be added to the chart and counted together. Hue and Hull use the settings of the TradingView scripts. */
const GUIDES = {
  heuristic: ["Hue", "above the band", "below the band", "inside the band"],
  hull: ["Hull", "rising", "falling", "not enough candles"],
  ema36: ["EMA 36", "price above it", "price below it", ""],
  ema13: ["EMA 13", "price above it", "price below it", ""],
  ma200: ["MA 200", "price above it", "price below it", ""],
  divergence: ["RSI divergence", "bullish", "bearish", "none now"],
};
const kit = { off: [], kind: "all", view: "setupbids", frame: "4h", own: "4h", chartFrame: "4h", picks: [], match: "all", way: 0, state: "all", bidPicks: [], before: null, onlyFavs: false, favTab: "", playFrame: "4h", playDraw: true, bidSort: "setup", bidWay: {}, sort: "best", timing: 0, sideState: "all", ema: "all", vol: "wild", coin: "BTC", query: "", open: "", data: new Map(), made: new Map(), root: null, el: null, run: 0, key: "", painted: 0, waiting: 0, problem: "", detail: null, detailKey: "", chart: null, watched: new Map(), turned: new Map(), played: new Set(), formed: new Map(), times: null, limit: 60, look: "candles", options: null, stars: ["15m", "1h", "4h", "1d"], plots: ["setups"], liked: ["ma200", "momentum", "breakout", "sweep"], on: Object.keys(GUIDES), agree: "all", div: "", setAt: 0, pulse: "fast", lastTime: { crash: "crashAll", panic: "panicAll" }, back: 0, past: "all", proof: "all", exit: "rr", group: "", result: "all", bidFrame: "all", lookAt: 0, bidOpen: "", from: "all", placed: "all", pick: "", dip: "", deskDraw: ["steps", "trend", "levels"] };
try { const s = JSON.parse(localStorage.getItem("tools") || "{}"); if (KIT_FRAMES[s.frame] && s.frame !== "1M") kit.frame = s.frame; if (KIT_FRAMES[s.playFrame] && s.playFrame !== "1M") kit.playFrame = s.playFrame; if (s.playDraw === false) kit.playDraw = false; if (["new", "old", "list"].includes(s.bidSort)) kit.bidSort = s.bidSort; if (KIT_FRAMES[s.own]) kit.own = s.own; if (s.look === "line" || s.look === "tv") kit.look = s.look; if (typeof s.tv === "string") kit.tv = s.tv; if (Array.isArray(s.plots)) kit.plots = ["trend", "levels", "setups"].filter((k) => s.plots.includes(k) || (k === "setups" && !(s.v >= 46))); /* Setups are drawn from version 46 on. */ const chose = (list) => Array.isArray(list) && (s.v >= 45 || list.length); /* Before version 45, an empty list was only the start. */ if (chose(s.liked)) kit.liked = Object.keys(SETUPS).filter((k) => s.liked.includes(k)); if (chose(s.stars)) kit.stars = Object.keys(KIT_FRAMES).filter((f) => s.stars.includes(f)); if (Array.isArray(s.off)) kit.off = Object.keys(SETUPS).filter((k) => s.off.includes(k)); if (Array.isArray(s.picks)) kit.picks = Object.keys(SETUPS).filter((k) => s.picks.includes(k) && !kit.off.includes(k)); if (s.match === "any") kit.match = "any"; for (const k of Object.keys(KIT_TIMES)) if (s.v >= 46 && KIT_TIMES[k].some(([v]) => v === s.lastTime?.[k])) kit.lastTime[k] = s.lastTime[k]; if (Array.isArray(s.deskDraw)) kit.deskDraw = ["steps", "trend", "levels"].filter((k) => s.deskDraw.includes(k)); if (s.pulse === "slow") kit.pulse = "slow"; if (["half", "sure"].includes(s.exit) || (s.exit === "even" && s.v >= 48)) kit.exit = s.exit; /* Small stop is the usual one from version 48 on. */ if (Array.isArray(s.added)) kit.on = Object.keys(GUIDES).filter((g) => s.added.includes(g) || (g === "divergence" && s.added.length && !(s.v >= 47))); /* New in version 47. */ setTimeout(() => { for (const k of ["hue", "hull"]) takeSettings(k, s.set?.[k]); }); } catch { /* Starts with the usual choices. */ }
const keepKit = () => { try { localStorage.setItem("tools", JSON.stringify({ v: 48, tv: kit.tv, frame: (kit.before || kit).frame, playFrame: kit.playFrame, playDraw: kit.playDraw, bidSort: kit.bidSort, own: kit.own, look: kit.look, stars: kit.stars, plots: kit.plots, liked: kit.liked, added: kit.before?.on || kit.on, set: guideSet, off: (kit.before || kit).off, picks: kit.picks, match: kit.match, pulse: kit.pulse, lastTime: kit.lastTime, deskDraw: kit.deskDraw, exit: (kit.before || kit).exit })); } catch { /* Lasts until the app is closed. */ } };

/* ---- The rules. The same as in the study. ---- */
function emaLine(v, n) { const k = 2 / (n + 1), out = [v[0]]; for (let i = 1; i < v.length; i++) out.push(out[i - 1] + k * (v[i] - out[i - 1])); return out; }
function averageLine(v, n) { let t = 0; return v.map((x, i) => { t += x - (i >= n ? v[i - n] : 0); return t / Math.min(i + 1, n); }); }
function rsiLine(v, n = 14) {
  let up = 0, down = 0;
  return v.map((x, i) => { if (!i) return 50; const d = x - v[i - 1], k = 1 / Math.min(i, n); up += k * (Math.max(d, 0) - up); down += k * (Math.max(-d, 0) - down); return up + down ? (100 * up) / (up + down) : 50; });
}
/* The Supertrend line (10, 3) while it is below the price, otherwise NaN. */
function supertrendLine(high, low, close, n = 10, k = 3) {
  let atr = 0, floor = 0, roof = 0, up = true;
  return close.map((c, i) => {
    const range = i ? Math.max(high[i], close[i - 1]) - Math.min(low[i], close[i - 1]) : high[i] - low[i];
    atr += (range - atr) / Math.min(i + 1, n);
    const mid = (high[i] + low[i]) / 2, a = mid - k * atr, b = mid + k * atr;
    if (!i || a > floor || close[i - 1] < floor) floor = a;
    if (!i || b < roof || close[i - 1] > roof) roof = b;
    up = up ? c >= floor : c > roof;
    return up ? floor : NaN;
  });
}
/* bars: [time, high, low, close, open], oldest first. The same candles upside down give the short side. */
function kitLines(bars) {
  const high = bars.map((b) => b[1]), low = bars.map((b) => b[2]), close = bars.map((b) => b[3]), minus = (v) => v.map((x) => -x);
  const range = bars.map((b, i) => (i ? Math.max(b[1], close[i - 1]) - Math.min(b[2], close[i - 1]) : b[1] - b[2]));
  const x = { high, low, close, s: emaLine(close, 13), e20: emaLine(close, 20), e50: emaLine(close, 50), st: supertrendLine(high, low, close), m: emaLine(close, 36), l: averageLine(close, MA_LONG), rsi: rsiLine(close), atr: averageLine(range, 14) };
  let sides = null; // The swing points are looked for once, and only when they are needed.
  const marks = (way) => (sides ||= patternSides(high, low, close, x.atr))[way];
  Object.defineProperty(x, "marks", { get: () => marks(1) });
  return { "1": x, "-1": { get marks() { return marks(-1); }, high: minus(low), low: minus(high), close: minus(close), e20: minus(x.e20), e50: minus(x.e50), st: supertrendLine(minus(low), minus(high), minus(close)), s: minus(x.s), m: minus(x.m), l: minus(x.l), rsi: x.rsi.map((r) => 100 - r), atr: x.atr } };
}
const swingLow = (v, i) => v[i] < v[i - 1] && v[i] < v[i - 2] && v[i] < v[i + 1] && v[i] < v[i + 2];
/* The price dipped below a rising line it was above for most of the last 10 candles, and closed higher, back above it. */
function bounceAt({ close: c, low }, line, i) {
  if (!(low[i] < line[i] && line[i] < c[i] && c[i] > c[i - 1] && line[i] > line[i - 10])) return false;
  let above = 0;
  for (let j = i - 10; j < i; j++) if (c[j] > line[j]) above++;
  return above >= 8;
}
/* Candle i dipped into a Fair Value Gap that was not yet filled. */
function inGap({ high, low, close, atr }, i) {
  let floor = Infinity;
  for (let k = i - 1; k > i - 51; k--) {
    const bottom = high[k - 2], top = low[k];
    if (top - bottom >= atr[k] / 4 && floor > bottom && low[i] < top && close[i] > bottom) return true;
    floor = Math.min(floor, low[k]);
  }
  return false;
}
/* The first close above the latest swing high, at least 5 candles old, with the price above its averages. */
function breaksAt({ close: c, high, e20, e50, l, atr }, i) {
  if (!(c[i] > e20[i] && e20[i] > e50[i] && c[i] > l[i])) return false;
  let roof = Math.max(...c.slice(i - 4, i));
  for (let j = i - 5; j > i - 51; j--) {
    if (high[j] >= roof && high[j] > Math.max(high[j - 2], high[j - 1], high[j + 1], high[j + 2])) return c[i] >= high[j] + atr[i] / 10;
    roof = Math.max(roof, c[j]);
  }
  return false;
}
function setupsAt(x, i) {
  const { close: c, s, m, l, low, rsi: r } = x, out = [];
  let above = 0;
  for (let j = i - 10; j < i; j++) if (c[j] > m[j]) above++;
  if (low[i] < m[i] && m[i] < c[i] && c[i] > c[i - 1] && s[i] > m[i] && m[i] > l[i] && m[i] > m[i - 10] && above >= 8) out.push("bounce");
  if (c[i] > s[i] && s[i] > m[i] && c[i] > l[i] && r[i] >= 60 && c[i] >= Math.max(...x.high.slice(i - 20, i)) - x.atr[i] / 2) out.push("momentum");
  if (s[i] > c[i] && c[i] > m[i] && m[i] > l[i]) out.push("pullback");
  if (l[i] > c[i] && c[i] > m[i] && c[i] > s[i] && r[i] >= 50 && above <= 3) out.push("reversal");
  const p = i - 2;
  if (swingLow(low, p)) for (let j = p - 5; j > p - 41; j--) if (swingLow(low, j)) { if (low[p] < low[j] && r[p] > r[j]) out.push("divergence"); break; }
  let floor = low[i - 1];
  for (let j = i - 2; j > i - 51; j--) { // The latest swing low that no candle has gone below since.
    if (low[j] < floor && j <= i - 3 && swingLow(low, j)) { if (low[i] < low[j] && low[j] < c[i]) { out.push("sweep"); if (inGap(x, i)) out.push("fvg"); } break; }
    floor = Math.min(floor, low[j]);
  }
  const { e20, e50, st } = x;
  if (s[i] > m[i] && m[i] > l[i] && bounceAt(x, s, i)) out.push("ema13");
  if (e20[i] > e50[i] && e50[i] > l[i]) { if (bounceAt(x, e20, i)) out.push("ema20"); if (bounceAt(x, e50, i)) out.push("ema50"); }
  if (bounceAt(x, l, i)) out.push("ma200");
  if (low[i] <= st[i] + x.atr[i] / 4 && c[i] > c[i - 1] && st.slice(i - 10, i).every((v) => !Number.isNaN(v))) out.push("supertrend");
  if (breaksAt(x, i)) out.push("breakout");
  return out.concat(patternsAt(x.marks, i));
}
/* Weighted average where the newest value counts n times. NaN until there are n values. */
function weightedLine(v, n) {
  let total = 0, heavy = 0, count = 0;
  return v.map((x, i) => { if (Number.isNaN(x)) return NaN; count++; heavy += Math.min(count, n) * x - (count > n ? total : 0); total += x - (count > n ? v[i - n] : 0); return count >= n ? heavy / ((n * (n + 1)) / 2) : NaN; });
}
/* The settings of Hue and Hull. The usual ones are those of the TradingView scripts. */
const USUAL = { hue: { s1: "high", n1: 34, s2: "close", n2: 36, s3: "low", n3: 39, thick: 1, clear: 88 }, hull: { src: "close", kind: "Hma", n: 55, times: 1, big: false, bigFrame: "4h", trend: true, candles: false, band: true, thick: 1, clear: 40 } };
const SOURCES = { open: ["Open", (b) => b[4]], high: ["High", (b) => b[1]], low: ["Low", (b) => b[2]], close: ["Close", (b) => b[3]], hl2: ["HL2", (b) => (b[1] + b[2]) / 2], hlc3: ["HLC3", (b) => (b[1] + b[2] + b[3]) / 3], ohlc4: ["OHLC4", (b) => (b[1] + b[2] + b[3] + b[4]) / 4] };
const LONGEST = 400, CHART_BARS = 499;
const guideSet = { hue: { ...USUAL.hue }, hull: { ...USUAL.hull } };
/* Takes over only values that make sense, so a broken saved setting cannot break the page. */
function takeSettings(which, from) {
  const out = { ...USUAL[which] }, limits1 = { times: [0.1, 10], thick: [1, 4], clear: [0, 100] };
  for (const [k, usual] of Object.entries(out)) {
    const v = from?.[k];
    if (typeof usual === "boolean") { if (typeof v === "boolean") out[k] = v; } else if (typeof usual === "number") { const [lo, hi] = limits1[k] || [k === "n" ? 4 : 1, LONGEST]; if (Number.isFinite(v) && v >= lo && v <= hi) out[k] = k === "times" ? v : Math.round(v); }
    else if (k === "kind" ? ["Hma", "Thma", "Ehma"].includes(v) : k === "bigFrame" ? KIT_FRAMES[v] : SOURCES[v]) out[k] = v;
  }
  guideSet[which] = out;
}
const sourceLine = (bars, id) => bars.map(SOURCES[id][1]);
const hullLength = () => Math.max(4, Math.min(LONGEST, Math.floor(guideSet.hull.n * guideSet.hull.times)));
/* Hull Suite: Hma, Thma or Ehma. */
function hullLine(v, n = 55, kind = "Hma") {
  const root = Math.round(Math.sqrt(n)), part = (k) => Math.max(1, Math.floor(k));
  if (kind === "Thma") { const m = part(n / 2), a = weightedLine(v, part(m / 3)), b = weightedLine(v, part(m / 2)), c = weightedLine(v, m); return weightedLine(a.map((x, i) => 3 * x - b[i] - c[i]), m); }
  const f = kind === "Ehma" ? emaLine : weightedLine, half = f(v, part(n / 2)), all = f(v, n);
  return f(half.map((a, i) => 2 * a - all[i]), root);
}
/* The larger timeframe Hull is read from, or "" for the timeframe of the chart. */
const hullFrame = (frame) => (guideSet.hull.big && KIT_FRAMES[guideSet.hull.bigFrame] > KIT_FRAMES[frame] ? guideSet.hull.bigFrame : "");
/* Hull and the same line 2 candles earlier. On a larger timeframe, a candle only sees larger candles that had closed by then. */
function hullPair(bars, s, frame) {
  const o = guideSet.hull, make = (list) => hullLine(sourceLine(list, o.src), hullLength(), o.kind), large = frame ? hullFrame(frame) : "", enough = o.kind === "Ehma" ? hullLength() : 0;
  if (!large) { const v = make(bars).map((x, i) => (i < enough ? NaN : x)); return [v, v.map((_, i) => (i < 2 ? NaN : v[i - 2]))]; }
  const more = barsNow(s, large), v = more.length ? make(more).map((x, i) => (i < enough ? NaN : x)) : [], a = [], b = [];
  let j = -1;
  bars.forEach((x, i) => { const end = closeOf(frame, x[0]); while (j + 1 < more.length && closeOf(large, more[j + 1][0]) <= end) j++; const k = i === bars.length - 1 ? more.length - 1 : j; a.push(v[k] ?? NaN); b.push(v[k - 2] ?? NaN); });
  return [a, b];
}
/* Hue: an average of the highs and one of the lows, with one of the close between them. */
const hueBand = (bars) => { const o = guideSet.hue; return [emaLine(sourceLine(bars, o.s1), o.n1), emaLine(sourceLine(bars, o.s3), o.n3)]; };
const hueOwn = () => guideSet.hue.s2 !== "close" || guideSet.hue.n2 !== 36; // Its middle line is no longer the EMA 36.
/* What each indicator says on every candle: 1 up, -1 down, 0 neither. */
function guideSides(bars, { close, m, s, l, rsi }, coin, frame) {
  const [a, b] = hueBand(bars), [now, then] = hullPair(bars, coin, frame), side = (line) => close.map((c, i) => (c > line[i] ? 1 : -1));
  return { heuristic: close.map((c, i) => (c > Math.max(a[i], b[i]) ? 1 : c < Math.min(a[i], b[i]) ? -1 : 0)), hull: now.map((v, i) => (Number.isNaN(v) || Number.isNaN(then[i]) ? 0 : v > then[i] ? 1 : -1)), ema36: side(m), ema13: side(s), ma200: side(l), divergence: rsiSides(bars, rsi) };
}
const isUsual = (which) => { const looks = ["trend", "candles", "band", "thick", "clear", "bigFrame"]; return Object.entries(USUAL[which]).every(([k, v]) => looks.includes(k) || guideSet[which][k] === v); };
/* The name with its length, once that was changed. */
function guideName(id) {
  if (id === "heuristic") return isUsual("hue") ? "Hue" : `Hue ${guideSet.hue.n1}/${guideSet.hue.n2}/${guideSet.hue.n3}`;
  if (id !== "hull" || isUsual("hull")) return GUIDES[id][0];
  const o = guideSet.hull; return `Hull ${hullLength()}${o.kind === "Hma" ? "" : ` ${o.kind}`}${o.big ? ` from ${frameName(o.bigFrame)}` : ""}`;
}
/* Candles needed before Hue and Hull are steady, and to see when they last turned. */
const barsNeeded = () => Math.min(CHART_BARS, Math.max(KIT_BARS, ...(kit.on.includes("hull") ? [hullLength() + Math.ceil(Math.sqrt(hullLength())) + 60] : []), ...(kit.on.includes("heuristic") ? [Math.max(guideSet.hue.n1, guideSet.hue.n2, guideSet.hue.n3) + 60] : [])));
const largeJobs = (frame, names, n) => (kit.on.includes("hull") && hullFrame(frame) ? names.map((s) => [hullFrame(frame), s, n]) : []);
/* The candles of one chart, and those of the larger timeframe when Hull uses one. */
const readChart = (frame, s) => readJobs([[frame, s, CHART_BARS], ...largeJobs(frame, [s], CHART_BARS)], undefined, true);
/* The order of the short, middle and long average. */
const TRENDS = [["up", "Uptrend", "var(--k1)"], ["rest", "Uptrend, retrace", "var(--k2)"], ["side", "Sideways, consolidating", "var(--k3)"], ["turn", "Sideways, reversal", "var(--k4)"], ["down", "Downtrend", "var(--k5)"]];
const trendType = (s, m, l) => (s > m ? (m > l ? 0 : 3) : l > m ? 4 : s > l ? 1 : 2);
/* The averages behind the market pulse. KreiosLabs does not publish its own. "fast" came closest to its chart of December 26, 2026: 7% of coins in another trend, against 28% for "slow". */
const PULSE_SETS = { fast: ["Fast", 22, 25, 35], slow: ["Slow", 13, 36, 200] };
/* The trend of each candle. In the fast set, a short average above both others is an uptrend, also while the middle one is still the lowest. */
function trendsOf(close) {
  const [, a, b, c] = PULSE_SETS[kit.pulse], slow = kit.pulse === "slow", s = emaLine(close, a), m = slow ? emaLine(close, b) : averageLine(close, b), l = averageLine(close, c);
  return close.map((_, i) => (!slow && s[i] > m[i] && s[i] > l[i] ? 0 : trendType(s[i], m[i], l[i])));
}

/* ---- Candles ---- */
/* The coins with a star. They are saved in this browser and stay until the star is removed. Range play and RektProof each have their own list, so favTab is a part of the name. */
const favKey = () => `watchlist${kit.favTab}`, noteKey = () => `watchnotes${kit.favTab}`;
const readFavs = () => { try { const l = JSON.parse(localStorage.getItem(favKey()) || "[]"); return new Set(Array.isArray(l) ? l.filter((s) => typeof s === "string") : []); } catch { return new Set(); } };
let favs = readFavs();
/* The note of each coin on the watchlist. It goes away together with the star. */
const readNotes = () => { try { return new Map(Object.entries(JSON.parse(localStorage.getItem(noteKey()) || "{}")).filter(([, t]) => typeof t === "string")); } catch { return new Map(); } };
let favNotes = readNotes();
function setNote(s, text) {
  favNotes = readNotes();
  if (text.trim()) favNotes.set(s, text); else favNotes.delete(s);
  try { localStorage.setItem(noteKey(), JSON.stringify(Object.fromEntries(favNotes))); return true; } catch { return false; }
}
const writingNote = () => Boolean(document.activeElement?.classList.contains("fav-note") && kit.root?.contains(document.activeElement));
function noteRow(s) {
  if (!favs.has(s)) return null;
  const text = favNotes.get(s) || "";
  if (!kit.onlyFavs) return text ? h("p", { class: "note-line small" }, h("span", { class: "muted" }, "Note: "), text) : null;
  const said = h("span", { class: "small muted", role: "status" }), box = h("textarea", { class: "fav-note", rows: 1, maxlength: 500, placeholder: "Write a note", "aria-label": `Note for ${s}`, oninput: () => { said.textContent = setNote(s, box.value) ? "Saved" : "Could not save in this browser"; }, onblur: () => setTimeout(() => paintKit(true)) });
  box.value = text;
  return h("div", { class: "note-edit" }, box, said);
}
function toggleFav(s) {
  const on = !favs.has(s);
  favs = new Set([...favs, ...readFavs()]); favs[on ? "add" : "delete"](s);
  try { localStorage.setItem(favKey(), JSON.stringify([...favs])); } catch { /* Lasts until the app is closed. */ }
  if (!on) setNote(s, "");
  if (!on && kit.onlyFavs && kit.open === s) kit.open = plays.open = "";
  paintKit(true); loadKit();
  document.querySelector(`[data-fav="${CSS.escape(s)}"]`)?.focus({ preventScroll: true });
}
addEventListener("storage", (e) => { if (e.key === favKey() || e.key === noteKey()) { favs = readFavs(); favNotes = readNotes(); paintKit(true); } });
const favName = () => (playing() ? `${playTitle()} watchlist` : "watchlist");
const favButton = (s) => h("button", { type: "button", class: "fav", "data-fav": s, "aria-pressed": String(favs.has(s)), "aria-label": `${s} on your ${favName()}`, title: favs.has(s) ? `Remove from your ${favName()}` : `Add to your ${favName()}`, onclick: () => toggleFav(s) }, favs.has(s) ? "★" : "☆");
const kitCoins = () => { const all = [...feed.list.keys()]; if (trying() || playing()) return all.filter((s) => SETUP_COINS.has(s)); return feed.top === "100" ? all.filter((s, i) => i < 100 || favs.has(s)) : all; };
/* When the candle that opened at t closes. */
function closeOf(frame, t) { if (frame !== "1M") return t + KIT_FRAMES[frame]; const d = new Date(t * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1) / 1000; }
/* jobs: [timeframe, coin, candles]. The first read takes the whole history. After that only the newest candles are read. */
async function readJobs(jobs, step = () => {}, rush = false, go = () => true) {
  /* The live prices keep the open candle current, so candles are read again only when a new one has opened, or after 10 minutes. */
  const run = feed.run, queue = jobs.filter(([f, s, n]) => { const old = kit.data.get(`${f}|${s}`), last = old && old.bars.at(-1), age = old && Date.now() - old.at; return !old || old.n < n || age > (kitPrice(s) ? 600000 : 120000) || ((old.rolled || (last && Date.now() / 1000 >= closeOf(f, last[0]) + 2)) && age > (KIT_FRAMES[f] < 900 && jobs.length > 200 ? 240000 : 20000)); });
  let failed = 0, sent = 0; // The largest coins come first and do not wait in line, so a new timeframe shows something at once.
  await Promise.all(Array.from({ length: 32 }, async () => {
    for (let job; run === feed.run && go() && (job = queue.shift());) {
      const [f, s, n] = job, key = `${f}|${s}`, old = known(f, s), fast = rush || (kit.data.get(key)?.at && old.n >= n ? "back" : jobs.length > 150 && sent++ < 150 ? "front" : false);
      try {
        let bars = null;
        if (old && old.n >= n && old.bars.length) {
          const gap = Math.ceil((Date.now() / 1000 - old.bars.at(-1)[0]) / KIT_FRAMES[f]) + 2; // Only what is missing.
          const fresh = gap < 99 ? await feedCandles(s, f, Math.max(3, gap), 0, fast) : [], at = old.bars.findIndex((b) => b[0] === fresh[0]?.[0]);
          if (at >= 0) bars = [...old.bars.slice(0, at), ...fresh].slice(-old.n);
        }
        const all = Math.max(n, old ? old.n : 0);
        bars ||= await feedCandles(s, f, all, 0, fast);
        if (run === feed.run) kit.data.set(key, { at: Date.now(), n: all, bars });
      } catch { failed++; }
      step(queue.length);
    }
  }));
  return failed;
}
const readKit = (frame, names, n) => readJobs(names.map((s) => [frame, s, n]), undefined, true);
/* On Ourbit, the price is from the same place as the candles of the timeframe. */
const kitPrice = (s, frame = kit.frame) => (s === TOTAL ? totalPrice() : (ourbitOwn(s, frame) && ourbitPrice(s)) || Date.now() - feed.priced < 60000 && feed.prices.get(s)) || null;
/* The candles of a coin with the live price as its last close. */
function barsNow(s, frame) {
  const d = kit.data.get(`${frame}|${s}`), p = kitPrice(s, frame), b = d && d.bars.at(-1);
  if (!b) return [];
  const now = Date.now() / 1000, end = closeOf(frame, b[0]);
  if (p && now >= end && now < closeOf(frame, end)) { d.bars.push([end, p, p, p, p]); d.rolled = true; } // The next candle starts here, and is read from the exchange soon after.
  else if (p && now < end) d.bars[d.bars.length - 1] = [b[0], Math.max(b[1], p), Math.min(b[2], p), p, b[4]];
  return d.bars;
}
/* Everything about one coin on one timeframe. null for coins too new to have a 200 average. */
function coinKit(s, frame) {
  const bars = barsNow(s, frame), i = bars.length - 1;
  if (i <= MA_LONG) return null;
  const open = Date.now() / 1000 < closeOf(frame, bars[i][0]), done = open ? i - 1 : i, entry = kit.data.get(`${frame}|${s}`), sign = `${bars.length}${open}${bars[i]}`;
  if (entry.sign === sign) return entry.made; // Nothing moved since the last look.
  const x = kitLines(bars), found = [];
  for (const way of [1, -1]) {
    const closed = setupsAt(x[way], done), now = open ? setupsAt(x[way], i) : [];
    for (const id of Object.keys(SETUPS)) if (closed.includes(id) || now.includes(id)) {
      let from = done;
      while (closed.includes(id) && from > done - 60 && from > MA_LONG && setupsAt(x[way], from - 1).includes(id)) from--;
      found.push({ id, way, key: `${id}${way}`, closed: closed.includes(id), still: !open || now.includes(id), first: bars[from][0], confirmed: closeOf(frame, bars[from][0]), test: testOf(frame, id, way), tested: wasTested(s) });
    }
  }
  if (open) watch(s, frame, bars[i][0], found.filter((f) => f.still).map((f) => f.key), found);
  entry.sign = sign;
  return entry.made = { s, candle: bars[i][0], open, p: bars[i][3], bars, x: x[1], sidesX: x, found, atr: x[1].atr[i], ema: x[1].m[i], rsi: x[1].rsi[i], move: bars[i][3] / bars[i - LOOK][3] - 1 };
}
/* Changes when the settings change, or when the larger candles of Hull have moved. */
const guideKey = (s, frame) => { const large = hullFrame(frame), b = large ? barsNow(s, large) : []; return `${kit.setAt}|${b.length}|${b.at(-1)?.[3]}`; };
/* What the chosen indicators say about a coin now, and since which candle. r comes from coinKit. */
function guidesOf(r, frame) {
  const key = guideKey(r.s, frame);
  if (r.sidesKey !== key) { r.sidesKey = key; r.sides = guideSides(r.bars, r.x, r.s, frame); }
  const { sides } = r, i = r.bars.length - 1, done = r.open ? i - 1 : i;
  const since = (at) => { const now = at(i); if (!now || at(done) !== now) return { now, at: 0 }; let from = done; while (from > MA_LONG && at(from - 1) === now) from--; if (!sides.hull[from - 1] && kit.on.includes("hull") && from > MA_LONG) return { now, at: closeOf(frame, r.bars[from][0]), older: true, last: false }; return { now, at: closeOf(frame, r.bars[from][0]), older: from === MA_LONG, last: from === done }; };
  /* A divergence is rare. It counts only while there is one, so the others can still agree without it. */
  const votes = (id, k) => id !== "divergence" || kit.on.length === 1 || sides.divergence[k] !== 0;
  const each = kit.on.map((id) => [id, since((k) => sides[id][k])]), both = (k) => { const l = kit.on.filter((id) => votes(id, k)); return l.length && l.every((id) => sides[id][k] === sides[l[0]][k]) ? sides[l[0]][k] : 0; };
  return { each, n: kit.on.filter((id) => votes(id, i)).length, div: since((k) => sides.divergence[k]), all: since(both), up: each.filter(([, x]) => x.now > 0).length, down: each.filter(([, x]) => x.now < 0).length };
}
const sinceText = (x, frame, r) => (!x.now ? "" : !x.at ? `Forming, closes ${clock(closeOf(frame, r.candle))}` : `${x.older ? "Since before" : "Confirmed"} ${clock(x.at)}`);
/* When each setup appeared or went away. While the page is open we see it happen. For what happened before that, the smaller candles are played back. */
const SMALLER = { "3m": "1m", "5m": "1m", "15m": "1m", "30m": "1m", "45m": "1m", "1h": "1m", "2h": "5m", "3h": "5m", "4h": "5m", "8h": "15m", "1d": "15m", "1w": "4h" };
const turnKey = (s, frame, candle, key) => `${frame}|${s}|${candle}|${key}`;
const stateOf = (f) => (f.closed ? (f.still ? "Confirmed" : "Weakening") : "Forming");
function watch(s, frame, candle, on, found) {
  const id = `${frame}|${s}`, was = kit.watched.get(id), now = Date.now() / 1000;
  if (was && now - was.at < 30) for (const f of found) if (was.candle !== candle ? stateOf(f) !== "Confirmed" : was.on.includes(f.key) !== on.includes(f.key)) kit.turned.set(turnKey(s, frame, candle, f.key), now);
  kit.watched.set(id, { at: now, candle, on });
}
/* Plays one candle back and gives the time from which each setup stayed as it was at the end. */
async function playBack(s, frame, candle, end, keys, rush = true) {
  const small = SMALLER[frame], before = barsNow(s, frame).filter((b) => b[0] < candle).slice(-KIT_BARS), size = KIT_FRAMES[small], over = end <= Date.now() / 1000;
  const parts = (await feedCandles(s, small, Math.ceil((Math.min(end, Date.now() / 1000) - candle) / size) + 1, over ? end : 0, rush)).filter((b) => b[0] >= candle && b[0] < end), out = new Map(keys.map((k) => [k, { on: null, at: candle }]));
  let now = null;
  let step = 0;
  for (const b of parts) {
    if (!rush && ++step % 6 === 0) await new Promise((go) => setTimeout(go)); // The page stays quick while many coins are played back.
    now = now ? [candle, Math.max(now[1], b[1]), Math.min(now[2], b[2]), b[3], now[4]] : [candle, b[1], b[2], b[3], b[4]];
    const x = kitLines([...before, now]), on = [1, -1].flatMap((w) => setupsAt(x[w], before.length).map((id) => `${id}${w}`));
    for (const [k, v] of out) { const yes = on.includes(k); if (v.on !== null && yes !== v.on) v.at = Math.min(b[0] + size, Date.now() / 1000); v.on = yes; }
  }
  return parts.length ? out : new Map();
}
/* Fills in the times that are not known yet, for the coins on screen. */
async function findTimes(rows, frame) {
  if (!SMALLER[frame]) return;
  const queue = rows.filter((r) => r.open && r.found.some((f) => stateOf(f) !== "Confirmed" && !kit.turned.has(turnKey(r.s, frame, r.candle, f.key))) && !kit.played.has(turnKey(r.s, frame, r.candle, ""))), run = feed.run;
  if (!queue.length) return;
  for (const r of queue) kit.played.add(turnKey(r.s, frame, r.candle, ""));
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let r; run === feed.run && (r = queue.shift());) try {
      const keys = r.found.filter((f) => stateOf(f) !== "Confirmed").map((f) => f.key), seen = await playBack(r.s, frame, r.candle, closeOf(frame, r.candle), keys);
      for (const f of r.found) { const k = turnKey(r.s, frame, r.candle, f.key), v = seen.get(f.key); if (v && !kit.turned.has(k)) kit.turned.set(k, v.on === f.still ? v.at : Date.now() / 1000); }
    } catch { /* Shown without a time. */ }
  }));
  if (run === feed.run) { paintKit(); paintTimes(); }
}
/* To sort by time, every coin needs its times and not only those on screen. They are found in the background, and the list is sorted again on the way. */
const missingTime = (r, frame) => r.open && !kit.played.has(turnKey(r.s, frame, r.candle, "")) && r.found.some((f) => stateOf(f) !== "Confirmed" && !turnedAt(r, frame, f));
let timingRun = 0;
async function findAllTimes(rows, frame) {
  if (kit.timing || !SMALLER[frame]) return;
  const queue = rows.filter((r) => missingTime(r, frame)), run = feed.run, mine = ++timingRun, go = () => run === feed.run && mine === timingRun && kit.sort !== "best" && kit.frame === frame && PAINTERS[kit.view] === paintSetups && kit.root?.isConnected;
  if (!queue.length) return;
  kit.timing = queue.length;
  let shown = Date.now();
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let r; go() && (r = queue.shift());) {
      r = coinKit(r.s, frame) || r; // It may have changed while it waited.
      const id = turnKey(r.s, frame, r.candle, "");
      if (!kit.played.has(id)) {
        kit.played.add(id);
        try {
          const open = r.found.filter((f) => stateOf(f) !== "Confirmed"), seen = await playBack(r.s, frame, r.candle, closeOf(frame, r.candle), open.map((f) => f.key), false);
          for (const f of open) { const k = turnKey(r.s, frame, r.candle, f.key), v = seen.get(f.key); if (v && !kit.turned.has(k)) kit.turned.set(k, v.on === f.still ? v.at : Date.now() / 1000); }
          const last = seen.size && coinKit(r.s, frame);
          if (last && last.candle === r.candle) for (const f of last.found) { const k = turnKey(r.s, frame, r.candle, f.key); if (stateOf(f) !== "Confirmed" && !kit.turned.has(k)) kit.turned.set(k, Date.now() / 1000); } // It changed while the candle was played back.
        } catch { /* Shown without a time. */ }
      }
      kit.timing = Math.max(1, queue.length);
      if (go() && Date.now() - shown > 2000) { shown = Date.now(); paintKit(); }
    }
  }));
  if (mine === timingRun) { kit.timing = 0; if (PAINTERS[kit.view] === paintSetups) paintKit(true); }
}
const clock = (t) => when(t, new Date(t * 1000).toDateString() === new Date().toDateString() ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const turnedAt = (r, frame, f) => kit.turned.get(turnKey(r.s, frame, r.candle, f.key));
function stateText(r, frame, f) { const state = stateOf(f), t = state === "Confirmed" ? f.confirmed : turnedAt(r, frame, f); return `${state}${t ? ` ${clock(t)}` : ""}`; }
/* The Status dropdown. Each choice shows how many coins it has now. */
const STATES = ["Confirmed", "Forming", "Weakening"];
function statePicker(key, states, label = "Status") { const box = dropdown([["all", "All"], ...states.map((x) => [x, x])], kit[key], (k) => { kit[key] = k; paintKit(true); }, label); box.classList.add("state"); return box; }
/* The same choice as buttons that are always in sight. */
function stateButtons() { const box = button([["all", "All"], ...STATES.map((x) => [x, x])], kit.state, (k) => { kit.state = k; kit.limit = pageSize(); paintKit(true); }, "Status"); box.classList.add("fit", "states"); return box; }
function countButtons(box, names, count) { names.forEach((x, i) => { const b = box.children[i + 1], text = `${x} (${count(x)})`; if (b.textContent !== text) b.textContent = text; }); }
function countStates(box, states, count) { states.forEach((x, i) => { const o = box.querySelectorAll("option")[i + 1], text = `${x} (${count(x)})`; if (o.text !== text) o.text = text; }); }
/* The whole story of each setup of the open coin: formed, confirmed, weakening. */
function paintTimes() {
  const box = kit.times, r = box && coinKit(box.s, box.frame);
  if (!r) return;
  for (const [key, el] of box.lines) {
    const f = r.found.find((x) => x.key === key);
    if (!f) { el.textContent = "Gone now."; continue; }
    const state = stateOf(f), formed = f.closed ? kit.formed.get(turnKey(r.s, box.frame, f.first, key)) : turnedAt(r, box.frame, f), weak = state === "Weakening" && turnedAt(r, box.frame, f);
    el.textContent = [`Formed ${formed ? clock(formed) : "…"}`, f.closed ? `confirmed ${clock(f.confirmed)}` : `closes ${clock(closeOf(box.frame, r.candle))}`, state === "Weakening" && `weakening since ${weak ? clock(weak) : "…"}`].filter(Boolean).join(", ");
    const k = turnKey(r.s, box.frame, f.first, key);
    if (f.closed && !kit.formed.has(k)) { // The candle that confirmed it is played back once.
      kit.formed.set(k, 0);
      if (SMALLER[box.frame]) playBack(r.s, box.frame, f.first, f.confirmed, [key]).then((m) => { const v = m.get(key); if (v) { kit.formed.set(k, v.on ? v.at : f.confirmed); paintTimes(); } }).catch(() => { /* Shown without the time. */ });
    }
  }
}
/* The past test covers Bitcoin and the largest altcoins only. */
const wasTested = (s) => s === "BTC" || Boolean(app.dominance?.coins.some(([c]) => c === s));
const testsOf = (frame) => (app.setups?.frames[frame] ? { ...app.setups.frames[frame], ...app.setups.more?.[frame] } : null);
const testOf = (frame, id, way) => testsOf(frame)?.[id]?.[way] || null;
/* Clearly better than the average coin, and not a loss after fees. */
const passed = (t) => Boolean(t && t.better && t.avg > 0);
const added = (f) => !kit.off.includes(f.id);
/* Above or below the EMA 36 of each timeframe. */
function emaSides(s) {
  const sides = EMA_FRAMES.map((f) => { const bars = barsNow(s, f); if (bars.length < 72) return null; const c = bars.map((b) => b[3]), m = emaLine(c, 36).at(-1); return c.at(-1) / m - 1; });
  if (sides.some((x) => x === null)) return null;
  const up = sides.filter((x) => x > 0).length;
  return { s, sides, up, all: up === 3 ? 1 : up === 0 ? -1 : 0 };
}

/* ---- Shared pieces ---- */
const wayMark = (w) => (w > 0 ? "▲" : "▼");
const wayWord = (w) => h("span", { class: w > 0 ? "up" : "down" }, w > 0 ? "▲ Long" : "▼ Short");
const plain1 = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const metric = (name, value, note, tone) => h("div", {}, h("span", { class: "small muted" }, name), h("strong", { class: `num metric ${tone || ""}` }, value), h("span", { class: "small muted" }, note));
function closesIn(frame) { const left = Math.max(1, Math.ceil((closeOf(frame, barsNow("BTC", frame).at(-1)[0]) - Date.now() / 1000) / 60)); return left >= 2880 ? `${Math.floor(left / 1440)} days` : left >= 60 ? `${Math.floor(left / 60)} hr ${left % 60} min` : `${left} min`; }
function testText(f, frame) {
  const t = f.test, name = frameName(frame);
  if (!t) return `We have not tested ${name}, so there is no past result for it.`;
  if (t.avg === null) return "There are too few past cases to judge it.";
  return `In ${t.n.toLocaleString("en-US")} past cases on ${name}, ${whole(t.won)} made money after ${app.setups.look} candles, averaging ${pct(t.avg, 2)} after fees. ${f.tested ? "" : `This coin was not one of the ${app.setups.coins} we tested. `}${passed(t) ? "It did clearly better than the average coin." : t.better ? "It did better than the average coin, but still lost money after fees." : "That is not clearly better than the average coin, so do not enter because of this alone."}`;
}
/* The chart of one coin, as candles or as a line. */
const KIT_SHOWN = 120; // Candles in view at first, at most.
/* The price and its averages. Averages start only where there are enough candles for them. null: too few candles. */
function kitSeries(s, frame) {
  const bars = chartBars(s, frame);
  if (bars.length < 5) return null;
  return once("series", bars, () => {
    const close = bars.map((b) => b[3]), young = youngCoin(s, frame), on = (id) => kit.on.includes(id);
    /* An EMA needs about three times its length to be steady, unless the coin has no older candles. */
    const line = (v, need) => v.map((y, i) => [bars[i][0], y]).slice(need === 1 ? 0 : young || need === MA_LONG ? need - 1 : Math.min(3 * need, bars.length - 2));
    return [["price", () => close, 1, true], ["ema36", () => emaLine(close, 36), 36, on("ema36") || (on("heuristic") && !hueOwn())], ["hue", () => emaLine(sourceLine(bars, guideSet.hue.s2), guideSet.hue.n2), guideSet.hue.n2, on("heuristic") && hueOwn()], ["ema13", () => emaLine(close, 13), 13, on("ema13")], ["ma200", () => averageLine(close, MA_LONG), MA_LONG, on("ma200")]].filter(([, , , yes]) => yes).map(([id, v, need]) => [id, line(v(), need)]).filter(([, v]) => v.length > 1);
  });
}
/* True when even the first candle of the coin has been read. */
const youngCoin = (s, frame) => past.get(pastKey(s, frame))?.end || (kit.data.get(`${frame}|${s}`)?.n || 0) > barsNow(s, frame).length;
const hullColor = (now, then) => (!guideSet.hull.trend ? "var(--k2)" : now > then ? "var(--hull-up)" : "var(--hull-down)");
/* The shaded bands of Hue and Hull. */
function kitBands(s, frame) {
  const bars = chartBars(s, frame), young = youngCoin(s, frame), out = [];
  const points = (a, b, need) => bars.map((x, i) => [x[0], a[i], b[i]]).slice(young ? need : Math.min(3 * need, Math.max(0, bars.length - 2))).filter((p) => !Number.isNaN(p[1]) && !Number.isNaN(p[2]));
  if (kit.on.includes("heuristic")) out.push({ id: "heuristic", points: points(...hueBand(bars), Math.max(guideSet.hue.n1, guideSet.hue.n3)), color: () => "var(--hue)", fill: 1 - guideSet.hue.clear / 100, edge: 0.35, thick: guideSet.hue.thick });
  if (kit.on.includes("hull")) { const o = guideSet.hull; out.push({ id: "hull", points: points(...hullPair(bars, s, frame), 0), color: (p) => hullColor(p[1], p[2]), fill: 1 - o.clear / 100, edge: 0.8, single: !o.band, thick: o.thick + 0.5 }); }
  return out;
}
const LINE_LOOKS = { price: ["Price", "var(--s1)"], ema36: ["EMA 36", "var(--hue-mid)"], ema13: ["EMA 13", "var(--s3)"], ma200: ["MA 200", "var(--ink-2)", true], hue: ["Hue middle", "var(--hue)"] };
function kitChart(s, frame) {
  kit.stage?.classList.toggle("tv-on", tvLook());
  if (tvLook()) return tvChart(s, frame);
  const name = frameName(frame), candle = kit.look !== "line", lists = kitSeries(s, frame);
  const was = kit.chart;
  kit.chart = null;
  if (!lists) return h("p", { class: "empty" }, kit.data.get(`${frame}|${s}`) ? `${s} is too new for a ${name} chart.` : paused() ? whyNot("") : "Loading the chart…");
  const series = lists.map(([id, points]) => ({ name: LINE_LOOKS[id][0], color: LINE_LOOKS[id][1], points, dash: Boolean(LINE_LOOKS[id][2]), width: id === "price" ? 0 : id === "hue" || (id === "ema36" && kit.on.includes("heuristic")) ? guideSet.hue.thick + 0.5 : 1.5 })), bands = () => { const bars = chartBars(s, frame), large = hullFrame(frame); return once(`bands${large && barsNow(s, large).at(-1)?.[3]}`, bars, () => kitBands(s, frame)); }, hull = bands().find((b) => b.id === "hull")?.points.at(-1);
  const rows = () => {
    const bars = chartBars(s, frame);
    return once("rows", bars, () => { const tint = kit.on.includes("hull") && guideSet.hull.candles && guideSet.hull.trend ? hullPair(bars, s, frame) : null; return bars.map((b, i) => [b[0], b[4], b[1], b[2], b[3], tint && !Number.isNaN(tint[1][i]) ? hullColor(tint[0][i], tint[1][i]) : null]); });
  };
  const reads = h("div", { class: "reads", role: "status" }), ready = kit.plots.some((k) => k !== "setups"), playTrade = playing(), guided = Boolean(learned(s)), trading = guided || drawsSetups(), drawn = playTrade ? playDrawing : guided ? guideDrawing : setupDrawing, usual = innerWidth < 900 ? 45 : 90;
  const plot = () => { const p = plotOf(s, frame), said = p.words.join("|"); if (reads.dataset.said !== said) { reads.dataset.said = said; reads.replaceChildren(...p.words.map((w) => h("p", {}, w))); } return p; };
  const begin = trading ? drawn(s, frame).from : 0, setupReach = begin ? Math.min(innerWidth < 900 ? 80 : 150, barsNow(s, frame).filter((b) => b[0] >= begin).length + 4) : 0; // The whole setup is in view.
  const reach = Math.max(setupReach, ready ? Math.min(KIT_SHOWN, barsNow(s, frame).length - plot().from + 4) : 0);
  /* The setup as a pretend trade. The words and the buttons follow the price. */
  const said = h("div", { class: "reads", role: "status" }), which = h("div", { class: "picks one setup-past" });
  const away = trading && fixedBids() && frame !== kit.frame;
  const trades = () => {
    const d = drawn(s, frame), key = playTrade ? playKey : (x) => x.t, all = [kit.past, playTrade ? plays.back : kit.back, ...d.list.map(key)].join();
    if (d.tell) d.tell(said); else sayLines(said, d.words);
    if (which.dataset.all !== all) {
      which.dataset.all = all;
      which.replaceChildren(...pastPicker(d.list, key, playTrade ? plays.back : kit.back, d.first || "Now", (t) => { // An earlier bid is put in the middle of the chart.
        if (playTrade) plays.back = t; else kit.back = t;
        refreshChart();
        const x = d.list.find((y) => key(y) === t);
        if (away && x && x.t < (barsNow(s, frame)[0]?.[0] || 0)) viewFrame(kit.frame); // This chart does not go back that far.
        const c = kit.chart?.box.control, wide = usual * KIT_FRAMES[kit.chart.frame];
        if (c && x) { const mid = (x.t + x.endT) / 2; c.zoomed = [[mid - wide * 0.6, mid + wide * 0.4], null]; } else c?.reset();
      }, refreshChart, (x) => x.t, playTrade && playIds().length > 1 ? (x) => `, ${playTab().setups[x.id].name}` : undefined));
      if (playTrade && !d.list.length) which.replaceChildren(h("p", { class: "small muted" }, "This coin has no earlier finished bid here."));
    }
    return d.draw || tradeDrawing({ plan: null });
  };
  const box = chart(series, { trades: trading ? trades : null, plot: ready ? plot : null, fmt: price, axis: (v) => price(v >= 1000 ? Math.round(v) : v), candles: candle ? rows : null, bands: kit.on.some((g) => g === "heuristic" || g === "hull") ? bands : null, pane: kit.on.includes("divergence") ? () => { const bars = chartBars(s, frame); return once("rsi", bars, () => rsiPane(bars, Date.now() / 1000 < closeOf(frame, bars.at(-1)[0]))); } : null, step: KIT_FRAMES[frame], recent: Math.min(barsNow(s, frame).length, Math.max(usual, reach)), deep: { older: () => loadOlder(s, frame, () => { if (kit.chart?.box === box && box.isConnected) refreshChart(); }), nodes: (g) => (ink.box === box ? inkNodes(g) : [[], []]) }, label: `${s} price with its indicators on ${name} candles` });
  const past = playTrade && !(was && was.s === s && was.frame === frame) && playView(s, frame);
  if (past) box.control.zoomed = past;
  if (was && was.s === s && was.frame === frame && was.look === kit.look) box.control.zoomed = was.box.control.zoomed; // Adding an indicator keeps the zoom.
  kit.chart = { s, frame, box, look: kit.look, lines: lists.map(([id]) => id).join() };
  const panel = chartPanel(`${s}, ${name}`, candle ? `${kit.on.includes("hull") && guideSet.hull.candles && guideSet.hull.trend ? "Candles are light blue while Hull rises and light red while it falls." : ""} Drag right to go back in time.`.trim() : "Drag right to go back in time.", legend([...series.map((x, i) => [candle && !i ? "Price now" : x.name, x.color, x.dash ? "dash" : ""]), kit.on.includes("heuristic") && [`${guideName("heuristic")} band`, "var(--hue)", "band"], hull && [`${guideName("hull")}${guideSet.hull.trend ? ", light blue when rising and light red when falling" : ""}`, hullColor(hull[1], hull[2]), guideSet.hull.band ? "band" : ""]].filter(Boolean)), box,
    asTable(["Time", "Open", "High", "Low", "Close"], rows().slice(-30).reverse().map((c) => [when(c[0]), ...c.slice(1, 5).map(price)])), () => kit.stage, tvGo(tvName(s), s, frame));
  if (ready) panel.querySelector(".chart").before(reads);
  if (trading && fixedBids() && away) panel.querySelector(".chart").before(h("p", { class: "fixed-bid small" }, away ? [h("span", {}, `Bids stay on ${frameName(kit.frame)}. You are only viewing ${name}.`), h("button", { type: "button", onclick: () => viewFrame(kit.frame) }, `Back to ${frameName(kit.frame)}`)] : ""));
  if (trading) { panel.querySelector(".chart").before(which); panel.querySelector(".chart").after(said); }
  inkWrap(box, s, frame);
  return panel;
}
/* What the app reads in the chart for the two buttons, and what to draw for it. Worked out again only when a price has moved. */
function plotOf(s, frame) {
  const bars = barsNow(s, frame), entry = kit.data.get(`${frame}|${s}`), sign = `${kit.plots}${bars.length}${bars.at(-1)}`;
  if (entry.plotSign === sign) return entry.plot;
  entry.plotSign = sign;
  return entry.plot = readPlot(bars, frame, kit.plots, s, Date.now() / 1000 < closeOf(frame, bars.at(-1)[0]));
}
function readPlot(bars, frame, plots, s, open) {
  const out = { lines: [], zones: [], words: [], from: bars.length };
  if (bars.length < 60) out.words.push(`${s} is too new on ${frameName(frame)} for lines.`);
  else {
    const x = kitLines(bars), i = bars.length - 1, now = bars[i][3];
    if (plots.includes("trend")) {
      const p = plotLines(bars, x, open);
      if (p) for (const [a, v, b, w] of p.lines) { out.lines.push([bars[a][0], v, bars[b][0], w]); out.from = Math.min(out.from, a); }
      out.words.push(plotWords(p, i, open, frame));
    }
    if (plots.includes("levels")) {
      const levels = plotLevels(bars, x), mid = (l) => (l[0] + l[1]) / 2, short = (v) => price(+v.toPrecision(5));
      for (const l of levels) out.zones.push({ from: bars[l[3]][0], low: l[0], high: l[1], way: l[4], near: Math.abs(mid(l) - now), text: `${l[4] > 0 ? "Support" : "Resistance"} ${short(mid(l))}` });
      for (const [way, name, side] of [[1, "support", "below"], [-1, "resistance", "above"]]) {
        const l = levels.filter((v) => v[4] === way).sort((a, b) => Math.abs(mid(a) - now) - Math.abs(mid(b) - now))[0];
        out.words.push(l ? `${name === "support" ? "Support" : "Resistance"} ${short(mid(l))} (${l[2]} touches), ${plain1(Math.abs(mid(l) / now - 1), 1)} ${side} the price.` : `No clear ${name} ${side} the price.`);
      }
    }
  }
  return out;
}
function plotWords(p, i, open, frame) {
  if (!p) return "No clear trendline or pattern now.";
  if (!p.id && !(p.above && p.below)) return `No pattern now. The clearest line is ${p.above ? "above" : "below"} the price, at ${price(p.above || p.below)}.`;
  if (!p.id) return `No pattern now. These are the clearest lines${p.above ? `, the upper one at ${price(p.above)}` : ""}${p.below ? `${p.above ? " and" : ","} the lower one at ${price(p.below)}` : ""}.`;
  const name = setupName(p.id, p.way), over = p.way > 0 ? "above" : "below", bounce = p.id === "tline" || p.id === "channel", closed = open ? i - 1 : i;
  if (p.hit) return `${name}: ${p.i > closed ? `the price is ${bounce ? "turning at" : "breaking"} the line now. Wait for the ${frameName(frame)} candle to close.` : `${bounce ? "turned" : "closed"} ${bounce ? `${p.way > 0 ? "up" : "down"} at` : over} the line ${p.i === closed ? "on the last closed candle" : `${i - p.i} candle${i - p.i === 1 ? "" : "s"} ago`}.`}`;
  if (p.id === "tline" || p.id === "tbreak") { const rises = (p.id === "tline") === p.way > 0; return `${rises ? "Rising" : "Falling"} trendline with ${p.touches} touches, now at ${price(p.at)}.`; }
  if (p.id === "channel") return `Channel. The lines are now at ${p.lines.map((l) => price(l[3])).join(" and ")}.`;
  if (p.id === "box" || p.id === "coil") { const [a, b] = p.lines.map((l) => l[3]).sort((m, n) => n - m); return `${p.id === "box" ? "Range" : name} is building. A close above ${price(a)} or below ${price(b)} breaks it.`; }
  return `${name} is building. A close ${over} ${price(p.at)} breaks it.`;
}
/* Range play and RektProof remember this button by themselves, apart from the other pages. */
const drawsSetups = () => (playing() ? kit.playDraw : kit.plots.includes("setups"));
/* The buttons that let the app draw. They stay on for the next coin. */
function plotPicker(redraw) {
  const names = [["trend", "Trendlines"], ["levels", "Support and resistance"], ["setups", "Setup trades"]];
  return h("div", { class: "pick plots" }, h("span", { class: "small muted", "aria-hidden": "true" }, "Draw for me"), h("div", { class: "chips", role: "group", "aria-label": "Draw for me" }, names.map(([id, name]) => h("button", { type: "button", "data-plot": id, "aria-pressed": String(id === "setups" ? drawsSetups() : kit.plots.includes(id)), onclick: (e) => {
    const own = playing() && id === "setups", on = own ? !kit.playDraw : !kit.plots.includes(id);
    if (own) kit.playDraw = on; else kit.plots = names.map(([k]) => k).filter((k) => (k === id ? on : kit.plots.includes(k)));
    e.currentTarget.setAttribute("aria-pressed", String(on)); keepKit();
    if (on && id === "trend") kit.chart = null; // Zooms to where the pattern starts.
    redraw();
  } }, name))));
}
/* The settings window of Hue or Hull. Nothing changes until Ok. */
function guideDialog(which, opener) {
  const name = which === "hue" ? "Hue" : "Hull", now = guideSet[which], sources = Object.entries(SOURCES).map(([k, [n]]) => [k, n]), ids = {};
  const row = (label, key, el) => { ids[key] = el; el.id = `set-${key}`; return h("div", { class: el.type === "checkbox" ? "set-row check" : "set-row" }, h("label", { for: el.id }, label), el); };
  const pick = (label, key, options) => row(label, key, h("select", {}, options.map(([k, n]) => h("option", { value: k }, n))));
  const number = (label, key, min, max, step = 1) => row(label, key, h("input", { type: "number", inputmode: step < 1 ? "decimal" : "numeric", min, max, step, required: true }));
  const tick = (label, key) => row(label, key, h("input", { type: "checkbox" }));
  const fill = (o) => { for (const [k, el] of Object.entries(ids)) if (el.type === "checkbox") el.checked = o[k]; else el.value = o[k]; };
  const rows = which === "hue" ? [["High line", "1"], ["Middle line", "2"], ["Low line", "3"]].flatMap(([n, k]) => [number(`${n}, length`, `n${k}`, 1, LONGEST), pick(`${n}, source`, `s${k}`, sources)]).concat([number("Line thickness", "thick", 1, 4), number("Band transparency (%)", "clear", 0, 100)])
    : [pick("Source", "src", sources), pick("Hull variation", "kind", ["Hma", "Thma", "Ehma"].map((k) => [k, k])), number("Length (180 to 200 for support and resistance, 55 for swing entry)", "n", 4, LONGEST), number("Length multiplier", "times", 0.1, 10, 0.1), tick("Show Hull from a larger timeframe", "big"), pick("Larger timeframe", "bigFrame", Object.keys(KIT_FRAMES).slice(1).map((f) => [f, frameName(f)])),
      tick("Color Hull by its trend", "trend"), tick("Color candles by the trend of Hull", "candles"), tick("Show as a band", "band"), number("Line thickness", "thick", 1, 4), number("Band transparency (%)", "clear", 0, 100)];
  const warn = h("p", { class: "note", role: "alert", hidden: true });
  const save = (e) => {
    e.preventDefault();
    const o = Object.fromEntries(Object.entries(ids).map(([k, el]) => [k, el.type === "checkbox" ? el.checked : el.type === "number" ? +el.value : el.value]));
    if (which === "hull" && o.n * o.times > LONGEST) { warn.textContent = `Length times multiplier can be at most ${LONGEST}. It is ${Math.round(o.n * o.times)} now.`; warn.hidden = false; ids.n.focus(); return; }
    takeSettings(which, o); kit.setAt++; keepKit(); box.close();
    if (kit.open && kit.holder?.isConnected) kit.holder.replaceChildren(kitChart(kit.open, kit.chartFrame));
    paintKit(true); paintGuideRows(); loadKit(); if (kit.open) loadOpen(kit.open, true);
  };
  const box = h("dialog", { class: "settings", "aria-labelledby": "set-title", onclose: () => { box.remove(); (opener.offsetParent ? opener : opener.closest("details")?.querySelector("summary"))?.focus({ preventScroll: true }); }, onclick: (e) => { if (e.target === box) box.close(); } },
    h("form", { onsubmit: save }, h("h2", { id: "set-title" }, `${name} settings`), h("div", { class: "set-rows" }, rows), warn, h("div", { class: "set-end" }, h("button", { type: "button", onclick: () => fill(USUAL[which]) }, "Defaults"), h("span", {}, h("button", { type: "button", onclick: () => box.close() }, "Cancel"), h("button", { type: "submit", class: "main" }, "Ok")))));
  fill(now); document.body.append(box); box.showModal();
}
/* Add or remove indicators. The same choice is used by the chart, the Indicators list and the Setups list. */
/* The timeframe dropdown, with a star on each. The starred ones are also buttons beside it, as on TradingView. */
function framePicker(list, current, pick, label = "Timeframe") {
  const stars = h("div", { class: "chips seg stars", role: "group", "aria-label": "Starred timeframes" }), chosen = h("span", {});
  const go = (f) => { drop.open = false; if (f !== current()) pick(f); paintFrames(); };
  const row = (f) => h("div", { class: "drop-row" }, h("button", { type: "button", "data-frame": f, onclick: () => { go(f); drop.firstChild.focus(); } }, frameName(f)),
    KIT_FRAMES[f] && h("button", { type: "button", class: "star", "data-star": f, "aria-label": `Star ${frameName(f)}`, onclick: () => { kit.stars = Object.keys(KIT_FRAMES).filter((x) => kit.stars.includes(x) !== (x === f)); keepKit(); paintFrames(); } }));
  /* In groups, as on TradingView. */
  const parts = [["Minutes", (f) => KIT_FRAMES[f] < 3600], ["Hours", (f) => KIT_FRAMES[f] >= 3600 && KIT_FRAMES[f] < 86400], ["Days", (f) => !(KIT_FRAMES[f] < 86400)]].map(([name, fits]) => [name, list.filter(fits)]).filter(([, l]) => l.length);
  const panel = dropPanel(label, chosen, h("div", { class: "drop-list" }, parts.map(([name, l]) => h("section", { class: "frame-part", "aria-label": name }, h("p", { class: "small muted" }, name), h("div", { class: "in-two" }, l.map(row))))), h("p", { class: "drop-end small muted" }, "Star a timeframe to keep it as a button.")), drop = panel.querySelector("details");
  const box = h("div", { class: "frames" }, stars, panel);
  box.paint = () => {
    const now = current(), show = list.filter((f) => kit.stars.includes(f));
    chosen.textContent = frameName(now);
    if (stars.dataset.has !== show.join()) { stars.dataset.has = show.join(); stars.hidden = !show.length; stars.replaceChildren(...show.map((f) => h("button", { type: "button", "data-frame": f, onclick: () => go(f) }, frameName(f)))); }
    for (const b of box.querySelectorAll("[data-frame]")) b.setAttribute(stars.contains(b) ? "aria-pressed" : "aria-current", String(b.dataset.frame === now));
    for (const b of box.querySelectorAll("[data-star]")) { const on = kit.stars.includes(b.dataset.star); b.textContent = on ? "★" : "☆"; b.setAttribute("aria-pressed", String(on)); }
  };
  box.paint();
  return box;
}
const paintFrames = () => { for (const b of document.querySelectorAll(".frames")) b.paint(); };
function guidePicker() {
  const put = (on) => {
    kit.on = Object.keys(GUIDES).filter((g) => on.includes(g)); keepKit();
    for (const b of document.querySelectorAll("[data-guide]")) paintGuide(b);
    if (kit.holder?.isConnected && kit.open) kit.holder.replaceChildren(kitChart(kit.open, kit.chartFrame));
    paintKit(true); paintGuideRows(); loadKit(); if (kit.open) loadOpen(kit.open);
  };
  const toggle = (g) => h("button", { type: "button", "data-guide": g, onclick: () => put(g === "all" ? (kit.on.length === Object.keys(GUIDES).length ? [] : Object.keys(GUIDES)) : kit.on.includes(g) ? kit.on.filter((x) => x !== g) : [...kit.on, g]) });
  const setup = ([id, which]) => h("button", { type: "button", "data-guide": `set-${id}`, onclick: (e) => guideDialog(which, e.currentTarget) });
  const own = { heuristic: "hue", hull: "hull" }, count = h("span", { "data-guide": "count" });
  const drop = dropPanel("Indicators", count, h("div", { class: "drop-list" }, Object.keys(GUIDES).map((g) => h("div", { class: "drop-row" }, toggle(g), own[g] && setup([g, own[g]])))), h("div", { class: "drop-end" }, toggle("all")));
  drop.classList.add("guide-pick");
  for (const b of drop.querySelectorAll("[data-guide]")) paintGuide(b);
  return drop;
}
function paintGuide(b) {
  if (b.dataset.guide === "count") { const n = kit.on.length; b.textContent = n === Object.keys(GUIDES).length ? `All ${n}` : n === 1 ? GUIDES[kit.on[0]][0] : n ? `${n} added` : "None"; return; }
  if (b.dataset.guide.startsWith("set-")) { const id = b.dataset.guide.slice(4); b.textContent = "Settings"; b.setAttribute("aria-label", `${GUIDES[id][0]} settings`); b.hidden = !kit.on.includes(id); return; }
  const g = b.dataset.guide, full = kit.on.length === Object.keys(GUIDES).length, on = g === "all" ? false : kit.on.includes(g);
  b.textContent = g === "all" ? (full ? "Remove all" : "Add all") : GUIDES[g][0];
  if (g !== "all") { b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", GUIDES[g][0]); }
}
/* What each added indicator says about the open coin, on the timeframe of its chart. */
function paintGuideRows() {
  const box = kit.guideRows, frame = kit.chartFrame;
  if (!box || !box.isConnected) return;
  const r = coinKit(box.coin, frame), g = r && guidesOf(r, frame);
  box.replaceChildren(h("h3", {}, `Indicators on ${frameName(frame)}`), !kit.on.length ? h("p", { class: "muted" }, "None added. Add them above the chart.") : !r ? h("p", { class: "muted" }, `${box.coin} is too new for this on ${frameName(frame)}, or still loading.`) :
    h("div", {}, kit.on.length > 1 && h("p", {}, h("strong", { class: g.all.now > 0 ? "up" : g.all.now < 0 ? "down" : "mixed" }, agreeWords(g)), g.all.now ? ` ${sinceText(g.all, frame, r)}` : ""), h("ul", { class: "lines checks" }, g.each.map(([id, x]) => h("li", {}, h("span", {}, h("strong", {}, guideName(id)), h("span", { class: "small muted" }, sinceText(x, frame, r) || "No side now")), h("span", { class: x.now > 0 ? "up" : x.now < 0 ? "down" : "mixed" }, sideText(id, x.now)))))));
}
const sideText = (id, w) => { const t = GUIDES[id][w > 0 ? 1 : w < 0 ? 2 : 3]; return `${w > 0 ? "▲" : w < 0 ? "▼" : "◆"} ${t[0].toUpperCase()}${t.slice(1)}`; };
const agreeWords = (g) => { const { n } = g; return g.all.now ? `${wayMark(g.all.now)} ${n === 1 ? (g.all.now > 0 ? "Up" : "Down") : `${n === 2 ? "Both" : `All ${n}`} ${g.all.now > 0 ? "up" : "down"}`}` : `◆ ${g.up} up, ${g.down} down${n - g.up - g.down ? `, ${n - g.up - g.down} neither` : ""}`; };
/* On these pages the timeframe at the top decides the bids. The chart of a coin can show any timeframe, and the bid on it stays the same. */
const fixedBids = () => framed() || playing();
/* Shows the open chart on another timeframe. */
function viewFrame(f) { kit.chartFrame = f; kit.holder.replaceChildren(kitChart(kit.open, f)); paintGuideRows(); paintFrames(); }
/* What opens under a coin: its chart, its setups, the EMA 36 on each timeframe and the normal swing. */
function coinDetail(s, frame) {
  const r = coinKit(s, frame), name = frameName(frame);
  const holder = kit.holder = h("div", {}, kitChart(s, kit.chartFrame)), swing = coinSwing(s), redraw = () => holder.replaceChildren(kitChart(s, kit.chartFrame));
  const frames = framePicker(Object.keys(KIT_FRAMES), () => kit.chartFrame, async (f) => { kit.chartFrame = f; if (!framed() && !playing()) { kit.own = f; keepKit(); } center(); redraw(); paintGuideRows(); await readChart(f, s); if (kit.chartFrame === f && holder.isConnected) { redraw(); paintGuideRows(); } }, fixedBids() ? "View chart on" : "Timeframe");
  const times = kit.times = { s, frame, lines: [] }, timeOf = (f) => { const el = h("strong", { class: "small" }); times.lines.push([f.key, el]); return el; };
  setTimeout(paintTimes);
  const guides = kit.guideRows = h("section", { class: "guide-rows" });
  guides.coin = s; setTimeout(paintGuideRows);
  const ema = kit.emaRows = h("ul", { class: "lines checks" });
  ema.coin = s; paintEmaRows();
  return h("div", { class: "coin-detail" }, ourbitLine(s), kit.stage = h("div", { class: tvLook() ? "kit-stage tv-on" : "kit-stage" }, h("div", { class: "kit-bar picks" }, frames, dropdown([["candles", "Candles"], ["line", "Line"], ...(kit.view === "coin" ? [] : [["tv", "TradingView"]])], kit.view === "coin" && kit.look === "tv" ? "candles" : kit.look, (k) => { kit.look = k; keepKit(); redraw(); }, "Chart"), guidePicker(), plotPicker(redraw)), setupChooser(s, redraw), holder),
    sect("coin-more", "Indicators, setups and EMA 36", h("div", { class: "coin-parts" }, guides, h("section", {},
      r ? [h("h3", {}, `${s} on ${name}`), r.found.some(added) ? h("ul", { class: "lines checks" }, r.found.filter(added).map((f) => h("li", {}, h("span", {}, h("strong", {}, setupName(f.id, f.way)), h("span", { class: "small" }, SETUPS[f.id][f.way > 0 ? 1 : 2]), timeOf(f), h("span", { class: "small muted" }, testText(f, frame))), wayWord(f.way)))) : h("p", { class: "muted" }, "No setup on this timeframe now."),
      h("p", { class: "small" }, `RSI is ${r.rsi.toFixed(0)}. ${r.rsi >= 70 ? "Above 70 means it has risen fast." : r.rsi <= 30 ? "Below 30 means it has fallen fast." : "Between 30 and 70 is normal."}`)] : h("p", { class: "muted" }, `Setups need ${MA_LONG} candles. ${s} is too new for that on ${name}, or still loading.`)),
      h("section", {}, h("h3", {}, "EMA 36 on every timeframe"), ema,
      swing && h("p", { class: "small" }, `Normal 24-hour swing: ±${plain1(swing.day)}, or ${round4(r.p * Math.exp(-swing.day))} to ${round4(r.p * Math.exp(swing.day))}. A stop loss inside this range is easy to hit.`)))),
    app.assets.some((a) => a.symbol === s) && h("p", {}, h("a", { href: `#/asset/${s}` }, `News and signals of ${s}`)),
    kit.view !== "coin" && h("p", {}, h("a", { href: `#/coin/${encodeURIComponent(s)}` }, `See ${s} on TradingView: OKX, Bybit, BingX and others`)));
}
/* Above or below the EMA 36, from 1m to 1M. */
function paintEmaRows() {
  const ul = kit.emaRows, s = ul && ul.coin;
  if (!ul) return;
  ul.replaceChildren(...Object.keys(KIT_FRAMES).map((f) => {
    const bars = barsNow(s, f), c = bars.map((b) => b[3]), x = bars.length >= 72 ? c.at(-1) / emaLine(c, 36).at(-1) - 1 : null;
    return h("li", {}, h("span", {}, frameName(f)), x === null ? h("span", { class: "muted" }, kit.data.has(`${f}|${s}`) ? "Too new" : "…") : h("span", { class: x > 0 ? "up" : "down" }, `${wayMark(x)} ${plain1(Math.abs(x), Math.abs(x) < 0.001 ? 2 : 1)} ${x > 0 ? "above" : "below"}`));
  }));
}
/* A list where one coin can be open. The open part is kept, so the zoom is not lost when prices move. */
function coinItem(s, frame, stamp, ...cells) {
  const open = kit.open === s, key = `${s}|${frame}|${stamp}`;
  if (open && (kit.detailKey !== key || !kit.detail)) { kit.detail = coinDetail(s, frame); kit.detailKey = key; }
  return h("li", { class: open ? "has-fav coin-open" : "has-fav" }, h("button", { type: "button", class: "coin-row", "aria-expanded": String(open), "data-coin": s, onclick: () => openCoin(s) }, cells), favButton(s), rowGo(s, frame, cells), noteRow(s), open && kit.detail);
}
/* A row with a small chart gets the same arrow. It stands beside the row button, because a link cannot be inside a button. */
const rowGo = (s, frame, cells) => cells.some((c) => c?.classList?.contains("bid-chart")) && tvGo(tvName(s), s, frame, "in-row");
function pastItem(b, ...cells) {
  const id = `${b.s}|${b.t}`, open = kit.open === b.s && kit.bidOpen === id, key = `${id}|${b.frame}`;
  if (open && (kit.detailKey !== key || !kit.detail)) { kit.detail = coinDetail(b.s, b.frame); kit.detailKey = key; }
  const go = rowGo(b.s, b.frame, cells);
  return h("li", { class: [go && "has-fav", open && "coin-open"].filter(Boolean).join(" ") || null }, h("button", { type: "button", class: "coin-row", "aria-expanded": String(open), "data-coin": id, onclick: () => openCoin(b.s, b.t) }, cells), go, open && kit.detail);
}
const framed = () => kit.view === "setups" || kit.view === "watch" || bidDesk() || kit.view === "guides"; // The views with their own timeframe buttons.
/* back: an earlier bid to show, from the history. One coin can have many there, so bidOpen remembers which row is open. */
function openCoin(s, back = 0) {
  const row = back ? `${s}|${back}` : "", same = kit.open === s && kit.bidOpen === row;
  kit.open = same ? "" : s; kit.bidOpen = same ? "" : row; kit.back = back;
  if (bidDesk() && !kit.plots.includes("setups")) { kit.plots.push("setups"); keepKit(); }
  kit.detail = null; kit.chartFrame = framed() ? kit.frame : kit.own;
  paintKit(true);
  document.querySelector(`[data-coin="${row || s}"]`)?.focus({ preventScroll: true });
  center();
  if (!kit.open) return;
  kit.moved = false; seeChart(); setTimeout(() => { if (kit.open === s) seeChart(); }, 80); loadOpen(s, true);
}
for (const type of ["wheel", "touchmove", "keydown"]) addEventListener(type, () => { kit.moved = true; }, { passive: true, capture: true }); // From then on the page stays where the user put it.
/* The coin moves to the top of the screen. When its chart is still cut off at the bottom, as on a phone, the page goes on until the whole chart is in sight. */
function seeChart() {
  if (kit.moved || kitFull()) return;
  document.querySelector(".kit .coin-open")?.scrollIntoView({ block: "start", behavior: "instant" });
  const b = [...document.querySelectorAll(".coin-detail svg")].map((x) => x.getBoundingClientRect()).find((x) => x.width > 200 && x.height > 150); if (!b) return; // The drawing, not its small icons.
  const more = Math.min(b.bottom + 12 - innerHeight, b.top - document.querySelector("header").offsetHeight - 12);
  if (more > 0) scrollBy({ top: more, behavior: "instant" });
}
/* The chart, the 24-hour swing and the EMA 36 rows of the open coin need more candles than the list. */
async function loadOpen(s, fresh = false) {
  if (deskOn()) return loadKit();
  const own = kit.chartFrame, here = () => kit.open === s && kit.root?.isConnected;
  await Promise.all([readChart(own, s), readKit("4h", [s], KIT_BARS)]);
  if (here() && (fresh || !kit.chart) && kit.chartFrame === own && kitFull()) { kit.holder.replaceChildren(kitChart(s, own)); paintGuideRows(); }
  else if (here() && (fresh || !kit.chart) && kit.chartFrame === own) { kit.detail = null; paintKit(true); center(); if (fresh) { seeChart(); setTimeout(() => { if (here()) seeChart(); }, 80); } }
  await Promise.all(Object.keys(KIT_FRAMES).map((f) => readKit(f, [s], 99)));
  if (here()) { paintEmaRows(); paintGuideRows(); }
}
const nameCell = (s, p) => h("span", { class: "coin-name" }, h("span", { class: "sym" }, s), h("span", { class: "small num muted", "data-kp": s }, price(p)), ourbitTag(s));
const finder = () => h("label", { class: "search" }, h("span", { class: "sr" }, "Find a coin"), h("input", { type: "search", placeholder: "Find a coin", autocomplete: "off", value: kit.query, oninput: (e) => { kit.query = e.target.value; paintKit(true); } }));
const sought = (s) => s.includes(kit.query.trim().toUpperCase());
const loadingText = () => (kit.problem ? "" : !kit.waiting ? "No coin here has enough candles on this timeframe yet." : `Loading the coins…${kit.waiting > 1 ? ` ${kit.waiting} left.` : ""}`);
const kitFull = () => Boolean(bigger && kit.stage && bigger.part === kit.stage && kit.stage.isConnected);
const pageSize = () => (bidDesk() || playing() ? 20 : 60); // Those rows have a chart.
/* Changes the list only when something in it changed. */
function putList(ul, list, make, none, isOpen = (r) => r.s === kit.open) {
  if (kitFull()) { kit.key = ""; return; } // Moving the chart would close the full screen. The list catches up afterwards.
  const rows = list.filter((r, i) => i < kit.limit || isOpen(r)).map(make), left = list.length - kit.limit;
  if (left > 0) rows.push(h("li", { class: "more-row" }, h("button", { type: "button", class: "more", onclick: () => { kit.limit += pageSize(); paintKit(true); } }, `Show ${Math.min(pageSize(), left)} more of ${left}`)));
  const at = ul.contains(document.activeElement) && document.activeElement.dataset.coin, bars = kit.detail ? [...kit.detail.querySelectorAll(".seg")].map((b) => [b, b.scrollLeft]) : [];
  ul.replaceChildren(...(rows.length ? rows : [h("li", { class: "empty" }, none)]));
  for (const [b, x] of bars) b.scrollLeft = x; // Moving an element loses its place.
  if (at) ul.querySelector(`[data-coin="${at}"]`)?.focus({ preventScroll: true });
}

/* ---- Setups ---- */
/* All setups by category, to add or remove. The list behind it follows at once. */
function setupDialog(opener) {
  let kind = kit.kind, query = "";
  const list = h("ul", { class: "library" }), all = h("button", { type: "button", onclick: () => { const ids = shown(), full = ids.every((id) => !kit.off.includes(id)); put(full ? [...kit.off, ...ids] : kit.off.filter((id) => !ids.includes(id))); } });
  const shown = () => Object.keys(SETUPS).filter((id) => (kind === "all" || SETUPS[id][3] === kind) && `${SETUPS[id][0]} ${SETUPS[id][4] || ""} ${SETUPS[id][1]}`.toLowerCase().includes(query.trim().toLowerCase()));
  const put = (off) => { kit.off = Object.keys(SETUPS).filter((id) => off.includes(id)); kit.picks = kit.picks.filter((id) => !kit.off.includes(id)); keepKit(); draw(); kit.detail = null; paintKit(true); };
  const draw = () => {
    const ids = shown(), focus = list.contains(document.activeElement) && document.activeElement.dataset.setup;
    all.textContent = ids.every((id) => !kit.off.includes(id)) ? "Remove all shown" : "Add all shown"; all.hidden = !ids.length;
    list.replaceChildren(...(ids.length ? ids.map((id) => { const [n, long, short, k, other] = SETUPS[id], on = !kit.off.includes(id);
      return h("li", {}, h("div", {}, h("h3", {}, other ? `${n} and ${other}` : n), h("p", { class: "small" }, h("span", { class: "up" }, "▲ Long: "), long), h("p", { class: "small" }, h("span", { class: "down" }, "▼ Short: "), short), kind === "all" && h("span", { class: "small muted" }, SETUP_KINDS[k])),
        h("button", { type: "button", "data-setup": id, "aria-pressed": String(on), "aria-label": n, onclick: () => put(on ? [...kit.off, id] : kit.off.filter((x) => x !== id)) }, on ? "✓ Added" : "+ Add")); }) : [h("li", { class: "empty" }, "No setup with that name.")]));
    if (focus) list.querySelector(`[data-setup="${focus}"]`)?.focus({ preventScroll: true });
  };
  const box = h("dialog", { class: "settings wide", "aria-labelledby": "lib-title", onclose: () => { box.remove(); (opener.closest("details")?.querySelector("summary") || opener).focus({ preventScroll: true }); }, onclick: (e) => { if (e.target === box) box.close(); } },
    h("div", { class: "lib" }, h("div", { class: "lib-top" }, h("h2", { id: "lib-title" }, "Setups"), h("label", { class: "search" }, h("span", { class: "sr" }, "Search a setup"), h("input", { type: "search", placeholder: "Search a setup", autocomplete: "off", oninput: (e) => { query = e.target.value; draw(); } })),
      button([["all", "All setups"], ...Object.entries(SETUP_KINDS)], kind, (k) => { kind = k; draw(); list.scrollTop = 0; }, "Category")), list, h("div", { class: "set-end" }, all, h("button", { type: "button", class: "main", autofocus: true, onclick: () => box.close() }, "Done"))));
  draw(); document.body.append(box); box.showModal();
}
/* One button for the choices that are not needed every day. It says how many of them are not on their usual setting, also when they are closed. */
function moreFilters(count, ...kids) {
  const open = folds.has("filters"), row = h("div", { class: "picks more-picks", hidden: !open }, kids);
  const press = h("button", { type: "button", class: "more-button", "aria-expanded": String(open), onclick: () => { row.hidden = !row.hidden; press.setAttribute("aria-expanded", String(!row.hidden)); folds[row.hidden ? "delete" : "add"]("filters"); } }, "Filters");
  kit.el.filters = { paint() { const n = count(), text = n ? `Filters (${n} on)` : "Filters"; if (press.textContent !== text) press.textContent = text; press.classList.toggle("on", n > 0); } };
  return [press, row];
}
const wayButtons = (way, pick) => h("div", { class: "pick wide" }, h("span", { class: "small muted", "aria-hidden": "true" }, "Direction"), button([[0, "Both"], [1, "Long"], [-1, "Short"]], way, pick, "Direction"));
function setupsView() {
  const e = kit.el;
  e.top = h("div", {}); e.signals = h("div", {}); e.mix = h("div", {}); e.list = h("ul", { class: "list coins" });
  e.choose = h("button", { type: "button", onclick: (ev) => setupDialog(ev.currentTarget) }); e.liked = h("div", { class: "chips seg stars liked", role: "group", "aria-label": "Starred setups" }); e.tally = h("p", { class: "drop-top small muted" }); e.tiles = h("div", { class: "drop-list" }); e.chosen = h("span", {});
  const [more, row] = moreFilters(() => Number(kit.kind !== "all") + Number(kit.on.length < Object.keys(GUIDES).length), dropdown([["all", "All"], ...Object.entries(SETUP_KINDS)], kit.kind, (k) => { kit.kind = k; paintKit(true); }, "Category"), guidePicker()), sorter = dropdown([["best", "Best match"], ["new", "Latest first"], ["old", "Oldest first"]], kit.sort, (k) => { kit.sort = k; kit.limit = pageSize(); paintKit(true); }, "Sort by time", "wide-name"), strategy = dropPanel("Strategy", e.chosen, e.tally, e.tiles, h("div", { class: "drop-end" }, h("p", { class: "small muted" }, "Star a strategy to keep it as a button."), e.choose)); strategy.classList.add("strategy"); e.states = stateButtons();
  return [h("div", { class: "picks bid-picks" }, frameButtons(),  strategy, e.states, sorter, wayButtons(kit.way, (k) => { kit.way = k; paintKit(true); }), finder()), setupManual(), h("div", { class: "picks like-picks" }, e.liked, more), row, e.signals, e.top, e.mix, e.list, h("details", {}, h("summary", {}, "How each setup did on past candles"), e.tested = h("div", {}))];
}
const starSetup = (id) => { kit.liked = Object.keys(SETUPS).filter((x) => kit.liked.includes(x) !== (x === id)); keepKit(); paintKit(true); };
function pickSetup(id) { kit.picks = kit.picks.includes(id) ? kit.picks.filter((x) => x !== id) : Object.keys(SETUPS).filter((x) => x === id || kit.picks.includes(x)); kit.limit = pageSize(); keepKit(); paintKit(true); }
/* The filter made of the chosen setups. */
function paintMix(n, name) {
  const { picks } = kit, box = kit.el.mix, had = box.contains(document.activeElement), coins = `${n} coin${n === 1 ? "" : "s"}`;
  if (!picks.length) return box.replaceChildren();
  const names = picks.map((id) => (SETUPS[id][4] ? `${SETUPS[id][0]} or ${SETUPS[id][4].toLowerCase()}` : SETUPS[id][0])), both = kit.match === "all";
  box.replaceChildren(h("section", { class: "panel mix" }, h("p", {}, h("strong", {}, `${coins} on ${name}`), ` with ${picks.length === 1 ? names[0] : `${both ? "all" : "any"} of these:`}`),
    h("div", { class: "guides" }, picks.map((id, i) => h("button", { type: "button", "aria-pressed": "true", "aria-label": `Remove ${names[i]} from the filter`, onclick: () => pickSetup(id) }, `${names[i]} ✕`)), h("button", { type: "button", onclick: () => { kit.picks = []; keepKit(); paintKit(true); } }, "Clear")),
    picks.length > 1 && button([["all", "All of them"], ["any", "Any of them"]], kit.match, (k) => { kit.match = k; keepKit(); paintKit(true); }, "How to combine the setups"),
    picks.length > 1 && both && h("p", { class: "small muted" }, "All of them must point the same way, long or short. We have not tested combinations on past candles, so more setups does not have to mean a better trade.")));
  if (had) (box.querySelector('.seg [aria-pressed="true"]') || box.querySelector("button")).focus({ preventScroll: true });
}
function paintSetups(force) {
  const e = kit.el, frame = kit.frame, mineOnly = kit.onlyFavs, coins = kitCoins().filter((s) => !mineOnly || favs.has(s)), inState = (r, state) => ({ ...r, every: r.found, found: state === "all" ? r.found : r.found.filter((f) => stateOf(f) === state) }), whole = coins.map((s) => coinKit(s, frame)).filter(Boolean), rows = whole.map((r) => inState(r, kit.state));
  e.signals.hidden = mineOnly;
  if (!mineOnly && rows.length < Math.min(10, coins.length) && (kit.waiting || !rows.length)) { kit.key = ""; e.top.replaceChildren(); e.mix.replaceChildren(); return e.list.replaceChildren(h("li", { class: "empty" }, loadingText())); }
  const agrees = (r, f) => { if (!kit.on.length) return ""; const g = guidesOf(r, frame); return `${f.way > 0 ? g.up : g.down} of ${g.n} indicators agree`; };
  const inKind = (f) => added(f) && (kit.kind === "all" || SETUPS[f.id][3] === kit.kind), ids = Object.keys(SETUPS).filter((id) => inKind({ id }));
  e.choose.textContent = `Add or remove setups (${Object.keys(SETUPS).length - kit.off.length} of ${Object.keys(SETUPS).length})`;
  /* The chosen setups. With "all", a coin needs every one of them in the same direction. */
  const { picks } = kit; e.chosen.textContent = !picks.length ? "All strategies" : picks.length === 1 ? SETUPS[picks[0]][0] : `${picks.length} chosen`;
  const whole2 = picks.length > 1 && kit.match === "all";
  const wanted = (f, r) => (picks.length ? picks.includes(f.id) : inKind(f)) && (!kit.way || f.way === kit.way) && (!whole2 || picks.every((id) => r.found.some((x) => x.id === id && x.way === f.way))), good = (f) => Boolean(inKind(f) && passed(f.test) && f.tested && f.closed && f.still);
  const inStates = Object.fromEntries(STATES.map((x) => [x, whole.map((r) => inState(r, x)).filter((r) => sought(r.s) && r.found.some((f) => wanted(f, r))).length]));
  countButtons(e.states, STATES, (x) => inStates[x]);
  /* The open coin stays when its setup ends by itself, but not when another filter is chosen. */
  const filter = [mineOnly, kit.state, kit.kind, kit.way, kit.match, picks].join(); if (filter !== kit.filter) { if (kit.filter !== undefined && kit.open && !(mineOnly && favs.has(kit.open)) && !rows.some((r) => r.s === kit.open && r.found.some((f) => wanted(f, r)))) kit.open = ""; kit.filter = filter; }
  const list = rows.map((r) => ({ ...r, mine: r.found.filter((f) => wanted(f, r)) })).filter((r) => (mineOnly || r.mine.length || r.s === kit.open) && sought(r.s));
  /* A coin on the watchlist is always shown, also when it has no candles here. */
  if (mineOnly) for (const s of favs) if (sought(s) && !list.some((r) => r.s === s)) list.push({ s, p: feed.prices.get(s), open: false, move: 0, mine: [], found: [], every: [], note: !feed.list.has(s) ? `Not on ${feedName()}` : kit.waiting ? "Loading…" : `Too new for setups on ${frameName(frame)}` });
  /* The time of a setup as it is written in the list. A time that is not known yet lies in the running candle, so it comes after the known ones. */
  const newest = kit.sort === "new", timeOf = (r, f) => (stateOf(f) === "Confirmed" ? f.confirmed : turnedAt(r, frame, f) || (newest ? r.candle : Date.now() / 1000)), timeAt = (r) => (!r.mine.length ? (newest ? 0 : Infinity) : newest ? Math.max(...r.mine.map((f) => timeOf(r, f))) : Math.min(...r.mine.map((f) => timeOf(r, f))));
  const rank = (r) => (r.mine.some(good) ? 100 : 0) + (r.mine.some((f) => f.id === "bounce") ? 20 : 0) + (r.mine.some((f) => f.closed) ? 10 : 0) + r.mine.length;
  list.sort((a, b) => rank(b) - rank(a) || Math.abs(b.move) - Math.abs(a.move));
  if (kit.sort !== "best") { for (const r of list) r.at = timeAt(r); list.sort((a, b) => (a.at === b.at ? 0 : newest ? b.at - a.at : a.at - b.at)); }
  /* How many coins have a setup now or, once some are chosen, how many would have it together with those. */
  const coinsWith = (need) => rows.filter((r) => [1, -1].some((w) => (!kit.way || w === kit.way) && need.every((id) => r.found.some((f) => f.id === id && f.way === w)))).length;
  const joins = (id) => picks.length > 0 && kit.match === "all" && !picks.includes(id), sums = ids.map((id) => coinsWith(joins(id) ? [...picks, id] : [id]));
  const withAny = rows.filter((r) => r.found.some((f) => inKind(f) && (!kit.way || f.way === kit.way))).length, side = `${kit.state === "all" ? "" : ` ${kit.state.toLowerCase()}`}${kit.way ? (kit.way > 0 ? " long" : " short") : ""}`;
  const all = rows.flatMap((r) => r.found.filter(inKind)), key = [sums, withAny, rows.length, coins.length, frame, kit.kind, kit.state, mineOnly, [...favs], list.filter((r) => r.note).map((r) => r.note), kit.sort, kit.timing > 0 && Math.ceil(kit.timing / 25), kit.off, picks, kit.match, kit.way, kit.query, kit.open, kit.waiting > 0, rows.length, kit.limit, all.length, list.length, whole.filter((r) => openBid(r.s, frame)).length, list.slice(0, kit.limit).map((r) => r.s + r.mine.map((f) => f.key + stateText(r, frame, f) + agrees(r, f)))].join();
  if (!force && key === kit.key) return;
  kit.key = key;
  const count = (id, w) => all.filter((f) => f.id === id && f.way === w).length, name = frameName(frame), best = rows.filter((r) => r.found.some(good));
  const proven = Object.entries(testsOf(frame) || {}).filter(([id]) => ids.includes(id)).flatMap(([id, w]) => Object.entries(w).filter(([, t]) => passed(t)).map(([k]) => `${setupName(id, +k)} ${+k > 0 ? "long" : "short"}`));
  const tile = document.activeElement?.dataset?.tile;
  paintMix(list.filter((r) => r.mine.length).length, name);
  e.top.replaceChildren(h("section", { class: "panel" }, h("p", { class: "leader" }, best.length ? `${best.slice(0, 5).map((r) => r.s).join(", ")}${best.length > 5 ? ` and ${best.length - 5} more` : ""}: ${proven.join(", ")} on ${name}` : proven.length ? (signalFrames().includes(frame) && signalsNow(frame).length ? `All setups on ${name}` : `No setup that passed our test on ${name} right now`) : `${all.length}${kit.state === "all" ? "" : ` ${kit.state.toLowerCase()}`} setup${all.length === 1 ? "" : "s"} on ${name}, ${app.setups?.frames[frame] ? "none that passed our test" : "not tested"}`),
    e.sum = h("p", {}), tuck("setups-test", "Did these setups work before?", h("p", { class: "small muted" }, `${proven.length ? `Only ${proven.join(" and ")} did clearly better than the average coin on ${name} in our past test${proven.length === 1 && proven[0] === "Momentum long" ? `, by ${pct(testOf(frame, "momentum", 1).gap, 2)} per ${app.setups.look} candles` : ""}.` : `${app.setups?.frames[frame] ? `None of these setups did clearly better than the average coin on ${name} and made money after fees in our past test.` : `We have not tested ${name}.`}`} Use the rest to find coins to look at, not as a reason to enter.${proven.length || !ids.includes("momentum") || !passed(testOf("4h", "momentum", 1)) ? "" : " On 4h, Momentum long did."}`))));
  const held = whole.filter((r) => openBid(r.s, frame));
  const plural = (n) => `${n} coin${n === 1 ? "" : "s"}`, tally = `Checked ${rows.length} of ${plural(coins.length)} on ${name}. ${withAny} ${withAny === 1 ? "has" : "have"} a${side} setup now.`;
  e.sum.append(`${withAny} of ${plural(rows.length)}${rows.length < coins.length ? " checked so far" : ""} ${withAny === 1 ? "has" : "have"} a${side} setup now. `, held.length ? `The app has a bid on ${held.length}. ` : "The app has no bid now. ", held.length ? h("a", { href: "#/tools/setupbids" }, "See the bids") : "", kit.sort !== "best" ? h("span", { class: "muted" }, ` ${newest ? "Latest" : "Oldest"} time first.${kit.waiting || kit.timing ? " Still finding the exact times, so the order can change." : ""}`) : "");
  e.tally.textContent = picks.length && kit.match === "all" ? `Checked ${plural(rows.length)}. Your choice: ${plural(coinsWith(picks))}. Below is how many stay if you add another.` : tally;
  const like = kit.liked.filter((id) => !kit.off.includes(id)), at = e.liked.contains(document.activeElement) && document.activeElement.dataset.like, slid = e.liked.scrollLeft;
  e.liked.hidden = !like.length;
  e.liked.replaceChildren(...like.map((id) => h("button", { type: "button", "data-like": id, "aria-pressed": String(picks.includes(id)), onclick: () => pickSetup(id) }, SETUPS[id][0], h("span", { class: "num" }, ` ${coinsWith(joins(id) ? [...picks, id] : [id])}`))));
  e.liked.scrollLeft = slid;
  if (at) e.liked.querySelector(`[data-like="${at}"]`)?.focus({ preventScroll: true });
  const place = e.tiles.scrollTop;
  e.tiles.replaceChildren(...(ids.length ? ids.map((id, i) => h("div", { class: joins(id) && !sums[i] ? "drop-row none" : "drop-row" }, h("button", { type: "button", "data-tile": id, "aria-pressed": String(picks.includes(id)), onclick: () => pickSetup(id) }, h("span", {}, SETUPS[id][4] ? `${SETUPS[id][0]}, ${SETUPS[id][4].toLowerCase()}` : SETUPS[id][0], h("span", { class: "small muted" }, joins(id) ? (sums[i] ? `Can combine: ${plural(sums[i])}` : "No coin together now") : `${plural(sums[i])}${side} now`))), h("span", { class: "num small" }, h("span", { class: "up" }, `▲ ${count(id, 1)}`), "  ", h("span", { class: "down" }, `▼ ${count(id, -1)}`)), h("button", { type: "button", class: "star", "data-tile": `star-${id}`, "aria-label": `Star ${SETUPS[id][0]}`, "aria-pressed": String(kit.liked.includes(id)), onclick: () => starSetup(id) }, kit.liked.includes(id) ? "★" : "☆"))) : [h("p", { class: "muted" }, "No setup is added here.")]));
  e.tiles.scrollTop = place;
  if (tile) e.tiles.querySelector(`[data-tile="${tile}"]`)?.focus({ preventScroll: true });
  const worth = { Confirmed: 2, Forming: 1, Weakening: 0 }, top3 = (r) => [...r.mine].sort((a, b) => (kit.sort === "best" ? 0 : newest ? timeOf(r, b) - timeOf(r, a) : timeOf(r, a) - timeOf(r, b)) || good(b) - good(a) || worth[stateOf(b)] - worth[stateOf(a)]).slice(0, 3); // The rest is shown when the coin is opened.
  findTimes(list.slice(0, kit.limit).map((r) => ({ ...r, found: r.every })), frame);
  if (kit.sort !== "best" && !kit.waiting) setTimeout(() => findAllTimes(whole, frame));
  putList(e.list, list, (r) => coinItem(r.s, frame, r.every.filter(added).map((f) => f.id + f.way), nameCell(r.s, r.p),
    h("span", { class: "setup-tags" }, top3(r).map((f) => h("span", {}, h("span", { class: `tag-way ${f.way > 0 ? "up" : "down"}` }, `${wayMark(f.way)} ${setupName(f.id, f.way)}`), h("span", { class: "small muted" }, stateText(r, frame, f)))), !r.mine.length && h("span", { class: "small muted" }, r.note || (mineOnly ? `No setup${kit.state !== "all" || kit.kind !== "all" || kit.way || picks.length ? " like this" : ""} on ${name} now` : `No setup like this on ${name} any more`)), r.mine.length > 3 && h("span", { class: "small muted" }, `${r.mine.length - 3} more`)),
    h("span", { class: "coin-side small" }, openBid(r.s, frame) && h("span", { class: "badge" }, "Has a bid"), r.mine.some(good) && h("span", { class: "badge green" }, "Passed our test"), h("span", { class: "muted" }, r.mine.length ? agrees(r, top3(r)[0]) : ""))), mineOnly && !favs.size ? ["Your watchlist is empty. Go to ", h("a", { href: "#/tools/setups" }, "Setups"), " and press ☆ beside a coin to keep it here."] : kit.query ? "No coin with that name fits this now." : kit.state !== "all" && whole2 ? `No coin has all ${picks.length} of these ${kit.state.toLowerCase()} on ${name} now. Try Status “All”.` : whole2 ? `No coin has all ${picks.length} of these on ${name} in the same direction now. Try “Any of them”, fewer setups or another timeframe.` : kit.state !== "all" ? `No coin has a${side} setup like this on ${name} now. Try another status or timeframe.` : "No coin has this setup now.");
  if (!e.tested.firstChild) e.tested.replaceChildren(...setupTests());
  paintSetupManual();
}
function setupTests() {
  const t = app.setups;
  if (!t) return [h("p", { class: "muted" }, "The test results come with the next update.")];
  return [h("dl", {}, [["Confirmed", "The candle that made the setup has closed."], ["Forming", "The candle is still open, so the setup can disappear before it closes."], ["Weakening", "The last closed candle had the setup, but the price now does not."], ["Times", "Confirmed is the moment the candle closed. Forming and weakening times are close to the minute on small timeframes, and within 5 minutes on 2h to 4h, 15 minutes on 1D and 4 hours on 1W. They are in your own time zone."]].map(([a, b]) => [h("dt", {}, a), h("dd", {}, b)])),
    h("p", {}, `We checked ${t.coins} coins on past candles of Binance spot, and looked at the price ${t.look} candles after each setup. “Against the average coin” removes what the whole market did. Coins that have disappeared are not in the test, so real results may be worse. “Passed” means clearly better than the average coin and not a loss after fees. With this many tests, one or two can still pass by luck.`), !t.frames[kit.frame] && h("p", {}, `${frameName(kit.frame)} is not in the test. The tested ones are ${Object.keys(t.frames).map(frameName).join(", ")}.`),
    ...[[kit.frame, testsOf(kit.frame)]].filter(([, x]) => x).map(([f, r]) => [h("h3", { class: "gap" }, frameName(f)), h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Setup", "Cases", "Won", "Average after fees", "Against the average coin", "Passed"].map((x) => h("th", { scope: "col" }, x)))),
      h("tbody", {}, Object.entries(r).flatMap(([id, w]) => [1, -1].map((k) => h("tr", {}, h("td", {}, setupName(id, k), " ", wayWord(k)), h("td", {}, w[k].n.toLocaleString("en-US")), h("td", {}, w[k].won === null ? "–" : whole(w[k].won)), h("td", {}, pct(w[k].avg, 2)), h("td", {}, pct(w[k].gap, 2)), h("td", {}, passed(w[k]) ? "Yes" : "No")))))))]).flat(), ...trainedTable()].filter(Boolean);
}

/* The trained test (tools/train_setups.py, December 26, 2026): timeframe, cases, how often the weak and the best group won, their averages after fees, and whether the test was on older candles. Only 1m sorted well enough to pass that rule, and no timeframe made money reliably. */
const TRAINED = [["1m", 819375, 0.465, 0.5179, -0.00214, -0.00191, 1],
  ["3m", 322781, 0.4822, 0.5106, -0.00212, -0.00178, 1],
  ["5m", 1206223, 0.4794, 0.4934, -0.00219, -0.00203, 1],
  ["15m", 1222844, 0.4894, 0.5108, -0.00215, -0.00186, 1],
  ["30m", 621921, 0.4842, 0.5064, -0.00258, -0.00186, 1],
  ["45m", 417351, 0.4777, 0.5184, -0.00296, -0.00141, 1],
  ["1h", 596108, 0.4909, 0.5041, -0.00262, -0.0014, 1],
  ["2h", 297628, 0.4903, 0.5141, -0.0026, -0.00097, 1],
  ["3h", 194663, 0.4833, 0.5175, -0.00329, -0.00044, 1],
  ["4h", 128383, 0.4808, 0.5308, -0.00444, 0.00207, 0],
  ["1d", 18447, 0.4377, 0.5772, -0.01864, 0.01886, 0]];
function trainedTable() {
  const cases = TRAINED.reduce((a, r) => a + r[1], 0);
  return [h("h3", { class: "gap" }, "Can a trained model pick the winners?"),
    h("p", {}, `Not well enough. We trained a separate model on each timeframe with all ${Object.keys(SETUPS).length} setups, then tested it on ${(cases / 1e6).toFixed(1)} million cases it had not seen. It sorted them into a weak and a best group. The best group won more often on every timeframe, but it did not reliably make money on any of them after 0.2% fees. That is why the app does not grade setups.`),
    h("p", {}, "Here a setup wins when the price moves 2 ATR in its favor before 2 ATR against it, within 24 candles. ATR is the usual size of a candle."),
    h("div", { class: "scroll whole" }, h("table", {}, h("thead", {}, h("tr", {}, ["Timeframe", "Weak group won", "Best group won", "Best group, after fees"].map((x) => h("th", { scope: "col" }, x)))),
      h("tbody", {}, TRAINED.map(([f, , weak, best, , avg]) => h("tr", {}, h("td", {}, frameName(f)), h("td", {}, plain1(weak)), h("td", {}, plain1(best)), h("td", {}, pct(avg, 2))))))),
    h("p", { class: "small muted" }, "1m to 3h were tested on candles older than the training. 4h and 1D were tested on later candles, because there are no older ones left. Their best groups show a gain, but it is too uneven to tell from luck. 1m was the only one where the sorting itself was clearly better than luck, and its best group still lost after fees. 1W and 1M have too few candles to train on.")];
}

/* ---- Indicators ---- */
function guidesView() {
  const e = kit.el;
  e.top = h("div", {}); e.list = h("ul", { class: "list coins" });
  const [more, row] = moreFilters(() => Number(kit.on.length < Object.keys(GUIDES).length) + Number(kit.div !== "") + Number(kit.sideState !== "all"), guidePicker(), dropdown([["", "Any"], ["1", "Bullish"], ["-1", "Bearish"]], kit.div, (k) => { kit.div = k; kit.limit = pageSize(); paintKit(true); }, "RSI divergence", "wide-name"), e.states = statePicker("sideState", STATES.slice(0, 2)));
  return [h("div", { class: "picks" }, frameButtons(), dropdown([["all", "All"], ["up", "All up"], ["down", "All down"], ["new", "New"]], kit.agree, (k) => { kit.agree = k; paintKit(true); }, "Show coins"), more, finder()), row, e.top, e.list,
    h("details", {}, h("summary", {}, "What each indicator means"), h("dl", {}, [["Hue", "A band from an average of the highs to an average of the lows, with an average of the close in the middle. The usual lengths are 34, 39 and 36. Up means the price is above the band, down means below it. Inside the band there is no side."],
      ["Hull", "A fast average that follows the price closely. The usual length is 55. Up means it is higher than 2 candles ago, down means lower."], ["EMA 13, EMA 36 and MA 200", "Up means the price is above the average. EMA 13 is short, MA 200 is long."],
      ["RSI divergence", "Bullish: the price made a lower low, but the RSI made a higher low, so the selling is getting weaker. Bearish: the price made a higher high, but the RSI made a lower high, so the buying is getting weaker. It is confirmed 5 candles after the turn, as a turn cannot be known earlier. It ends after 14 more candles, or when the price goes past the turn. Most coins have none, so it counts in the agreement only while there is one."],
      ["How to use RSI divergence", "Use it as a warning that a move is getting tired. It says nothing about when the price turns. Wait for the price to turn too, for example a close back over the EMA 13 for a bullish one, and look for it at a support or resistance. In a strong trend it often fails."],
      ["Confirmed", "The time the candle closed when this side began."], ["Forming", "The candle is still open, so the side can still change."], ["New", "The chosen indicators started to agree on the last closed candle, or are doing so now."]].map(([a, b]) => [h("dt", {}, a), h("dd", {}, b)])))];
}
/* The past test of exactly this choice, if it was tested. */
function guideTest(frame) {
  const on = kit.on.filter((id) => id !== "divergence"), key = on.length === 1 ? { heuristic: "heuristic", hull: "hull" }[on[0]] : on.length === 5 ? "all" : on.join() === "heuristic,hull" ? "both" : "", hull = kit.on.includes("hull"), long = hull && hullLength() === 200 && !guideSet.hull.big && guideSet.hull.kind === "Hma" && guideSet.hull.src === "close", fits = (!kit.on.includes("heuristic") || isUsual("hue")) && (!hull || long || isUsual("hull")), t = key && fits && app.setups?.indicators?.[frame]?.[key + (long ? "200" : "")], name = frameName(frame);
  if (!t) return `We have not tested ${on.length < kit.on.length ? "the other indicators in " : ""}this choice${fits ? "" : " with your settings"} on ${name}, so there is no past result for it.`;
  const say = (w, k) => (w.avg === null ? `${k} had too few cases` : `${k} ${w.avg > 0 ? "made" : "lost"} ${pct(Math.abs(w.avg), 2).replace("+", "")} on average (${whole(w.won)} won)`), good = [t[1].proven && "long", t[-1].proven && "short"].filter(Boolean);
  return `Past test${on.length < kit.on.length ? " of the other indicators" : ""} on ${name}, ${app.setups.look} candles after a new side, after fees: ${say(t[1], "longs")} and ${say(t[-1], "shorts")}. ${good.length ? `Only ${good.join(" and ")} clearly made money.` : "Neither clearly made money, so use this to confirm a trade, not to start one."}`;
}
function paintGuides(force) {
  const e = kit.el, frame = kit.frame, coins = kitCoins(), rows = coins.map((s) => coinKit(s, frame)).filter(Boolean), name = frameName(frame);
  if (rows.length < Math.min(10, coins.length) && (kit.waiting || !rows.length)) { kit.key = ""; e.top.replaceChildren(); return e.list.replaceChildren(h("li", { class: "empty" }, loadingText())); }
  if (!kit.on.length) { kit.key = ""; e.top.replaceChildren(); return e.list.replaceChildren(h("li", { class: "empty" }, "Add at least one indicator above.")); }
  const all = rows.map((r) => ({ s: r.s, r, g: guidesOf(r, frame) })), fresh = ({ g }) => Boolean(g.all.now && (!g.all.at || g.all.last)), up = all.filter((x) => x.g.all.now > 0).length, down = all.filter((x) => x.g.all.now < 0).length;
  const shown = all.filter((x) => ({ all: true, up: x.g.all.now > 0, down: x.g.all.now < 0, new: fresh(x) })[kit.agree] && (!kit.div || x.g.div.now === +kit.div) && sought(x.s)), sideState = ({ g }) => (g.all.now ? (g.all.at ? "Confirmed" : "Forming") : ""); // The side that all chosen indicators agree on.
  countStates(e.states, STATES.slice(0, 2), (x) => shown.filter((y) => sideState(y) === x).length);
  const list = shown.filter((x) => kit.sideState === "all" || sideState(x) === kit.sideState), rank = (x) => (x.g.all.now ? (x.g.all.at || Date.now() / 1000) : 0);
  const newest = (x) => (x.g.div.at || Date.now() / 1000);
  list.sort((a, b) => (kit.div ? newest(b) - newest(a) : 0) || rank(b) - rank(a) || Math.abs(b.g.up - b.g.down) - Math.abs(a.g.up - a.g.down) || Math.abs(b.r.move) - Math.abs(a.r.move));
  const bull = all.filter((x) => x.g.div.now > 0).length, bear = all.filter((x) => x.g.div.now < 0).length;
  const text = (x) => (kit.div ? `Divergence ${sinceText(x.g.div, frame, x.r).replace(/^[A-Z]/, (c) => c.toLowerCase())}` : x.g.all.now ? sinceText(x.g.all, frame, x.r) : ""), key = ["guides", frame, kit.on, kit.agree, kit.div, bull, bear, kit.sideState, kit.setAt, kit.query, kit.open, kit.limit, kit.waiting > 0, rows.length, up, down, list.length, list.slice(0, kit.limit).map((x) => x.s + x.g.each.map(([, y]) => y.now) + text(x))].join();
  if (!force && key === kit.key) return;
  kit.key = key;
  const names = kit.on.map(guideName), said = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  e.top.replaceChildren(h("section", { class: "panel" }, h("p", { class: "leader" }, `${names.length > 2 ? `${names.length} indicators` : said} on ${name}`), h("p", {}, h("strong", { class: "up" }, `▲ ${up} up`), "  ", h("strong", { class: "down" }, `▼ ${down} down`), `  ${rows.length - up - down} ${names.length > 1 ? "do not agree" : "no side"}`), (kit.div || kit.on.includes("divergence")) && kit.on.join() !== "divergence" && h("p", {}, "RSI divergence: ", h("strong", { class: "up" }, `▲ ${bull} bullish`), "  ", h("strong", { class: "down" }, `▼ ${bear} bearish`)), tuck("guide-tests", "Did these work before?", h("p", { class: "small muted" }, `Used here: ${said}.`), kit.on.join() !== "divergence" && h("p", { class: "small muted" }, guideTest(frame)), (kit.div || kit.on.includes("divergence")) && h("p", { class: "small muted" }, rsiTest(frame)))));
  putList(e.list, list, (x) => coinItem(x.s, frame, "guides", nameCell(x.s, x.r.p),
    h("span", { class: "guide-marks" }, [...x.g.each, ...(kit.div && !kit.on.includes("divergence") ? [["divergence", x.g.div]] : [])].filter(([id, y]) => id !== "divergence" || y.now || kit.on.length === 1).map(([id, y]) => h("span", { class: "small" }, h("span", { class: y.now > 0 ? "up" : y.now < 0 ? "down" : "mixed" }, y.now > 0 ? "▲" : y.now < 0 ? "▼" : "◆"), ` ${id === "divergence" ? (y.now > 0 ? "Bullish divergence" : y.now < 0 ? "Bearish divergence" : "No divergence") : GUIDES[id][0]}`))),
    h("span", { class: "coin-side small" }, h("strong", { class: x.g.all.now > 0 ? "up" : x.g.all.now < 0 ? "down" : "mixed" }, agreeWords(x.g)), h("span", { class: "muted" }, text(x)))), kit.query ? "No coin with that name fits this now." : "No coin fits this now.");
}

/* ---- EMA 36 ---- */
function emaView() {
  const e = kit.el;
  e.top = h("div", {}); e.list = h("ul", { class: "list coins" });
  return [e.top, h("div", { class: "picks" }, dropdown([["all", "All"], ["up", "Above on all"], ["down", "Below on all"], ["near", "Touching now"]], kit.ema, (k) => { kit.ema = k; paintKit(true); }, "Show coins"), finder()), e.list,
    h("details", {}, h("summary", {}, "What is the EMA 36?"), h("p", {}, "It is the average price of about the last 36 candles, where newer candles count more. Many traders use it as a moving support in an uptrend and a moving resistance in a downtrend."), h("p", {}, "“Touching now” shows coins within half of a normal 4h candle from their 4h EMA 36. That is where a bounce or a break happens."))];
}
function paintEma(force) {
  const e = kit.el, coins = kitCoins(), rows = coins.map(emaSides).filter(Boolean);
  if (rows.length < Math.min(10, coins.length) && (kit.waiting || !rows.length)) { kit.key = ""; e.top.replaceChildren(); return e.list.replaceChildren(h("li", { class: "empty" }, loadingText())); }
  for (const r of rows) { const b = barsNow(r.s, "4h"); r.p = b.at(-1)[3]; r.near = Math.abs(r.sides[1]) * r.p <= averageLine(b.slice(-15).map((x, i, v) => (i ? Math.max(x[1], v[i - 1][3]) - Math.min(x[2], v[i - 1][3]) : x[1] - x[2])), 14).at(-1) / 2; }
  const up = rows.filter((r) => r.all > 0).length, down = rows.filter((r) => r.all < 0).length, btc = rows.find((r) => r.s === "BTC");
  const list = rows.filter((r) => ({ all: true, up: r.all > 0, down: r.all < 0, near: r.near })[kit.ema] && sought(r.s)).sort((a, b) => (a.s === "BTC" ? -1 : b.s === "BTC" ? 1 : 0) || (kit.ema === "near" ? Math.abs(a.sides[1]) - Math.abs(b.sides[1]) : b.up - a.up || b.sides[1] - a.sides[1]));
  if (kit.ema === "down") list.reverse();
  const key = ["ema", kit.waiting > 0, kit.ema, kit.query, kit.open, kit.limit, rows.length, up, down, btc?.sides.map((x) => x.toFixed(3)), list.slice(0, kit.limit).map((r) => r.s + r.sides.map((x) => (x > 0 ? 1 : 0)) + r.near)].join();
  if (!force && key === kit.key) return;
  kit.key = key;
  const t = app.setups?.aligned, side = btc ? btc.all : 0;
  e.top.replaceChildren(h("section", { class: "panel" }, h("p", { class: "small muted" }, "Bitcoin and the EMA 36"), h("p", { class: `answer ${side > 0 ? "up" : side < 0 ? "down" : "mixed"}` }, side > 0 ? "▲ ABOVE ON ALL" : side < 0 ? "▼ BELOW ON ALL" : "◆ MIXED"),
    btc && h("div", { class: "metrics three" }, EMA_FRAMES.map((f, i) => metric(frameName(f), `${wayMark(btc.sides[i])} ${plain1(Math.abs(btc.sides[i]))}`, btc.sides[i] > 0 ? "above" : "below", btc.sides[i] > 0 ? "up" : "down"))),
    h("p", {}, `Of ${rows.length} coins, ${up} ${up === 1 ? "is" : "are"} above the EMA 36 on 1h, 4h and 1D, and ${down} ${down === 1 ? "is" : "are"} below on all three.${kit.waiting ? " More coins are still loading." : ""}`),
    t && tuck("ema-test", "Did this work before?", h("p", { class: "small muted" }, `Past test: coins above on all three averaged ${pct(t[1].avg, 2)} after fees over the next ${app.setups.look} candles of 4h, and shorts on coins below on all three averaged ${pct(t[-1].avg, 2)}. ${t[1].better || t[-1].better ? "" : "Neither is clearly better than chance, so use this to confirm a trade, not to start one."}`))));
  putList(e.list, list, (r) => coinItem(r.s, "4h", r.all, nameCell(r.s, r.p), h("span", { class: "ema-marks" }, r.sides.map((x, i) => h("span", {}, h("span", { class: "small muted" }, frameName(EMA_FRAMES[i])), h("span", { class: `num small ${x > 0 ? "up" : "down"}` }, `${wayMark(x)} ${plain1(Math.abs(x))}`)))),
    h("span", { class: "coin-side small" }, h("strong", { class: r.all > 0 ? "up" : r.all < 0 ? "down" : "mixed" }, r.all > 0 ? "Above on all" : r.all < 0 ? "Below on all" : `${r.up} of 3 above`), r.near && h("span", { class: "badge" }, "Touching"))), "No coin fits this now.");
}

/* ---- How to use a page ---- */
const HOW_TO = {
  dips1: ["How to use Crash buy 1h", [["Place the buy order early", "Use a limit order on spot at the “Buy at” price. It waits far below the price, so only a sudden crash can fill it. Most orders are never filled."],
    ["Let the sell order place itself", "The bounce often comes within minutes. Use an order that sells at the target by itself after it has bought, such as limit with take profit (TP) or OTO. If your exchange does not have it, this strategy is hard to do by hand."],
    ["Check it every hour", "A bid keeps its price while the market stays near. After each 1h candle the app checks it. Move your order only when the price here has changed, and cancel it when the coin is no longer listed."],
    ["Know when to give up", "Sell when a 1h candle closes under the stop, or after 12 hours. Do not use a normal stop order: in a crash it often sells at the lowest price."],
    ["Keep each trade small", "Use at most one fifth of your money for one coin, and no leverage. In a crash many orders fill at once."]],
    "Losses are rare but large. One loss can cancel several wins."],
  dips: ["How to use Crash buy 4h", [["Place the buy order early", "Use a limit order on spot at the “Buy at” price. It waits far below the price, so only a sudden crash can fill it. Most orders are never filled."],
    ["Let the sell order place itself", "The bounce often comes within minutes. Use an order that sells at the target by itself after it has bought, such as limit with take profit (TP) or OTO. If your exchange does not have it, this strategy is hard to do by hand."],
    ["Check it every 4 hours", "A bid keeps its price while the market stays near. After each 4h candle the app checks it. Move your order only when the price here has changed, and cancel it when the coin is no longer listed."],
    ["Know when to give up", "Sell when a 4h candle closes under the stop, or after 2 days. Do not use a normal stop order: in a crash it often sells at the lowest price."],
    ["Keep each trade small", "Use at most one fifth of your money for one coin, and no leverage. In a crash many orders fill at once."]],
    "Losses are rare but large. One loss can cancel several wins."],
  panic15: ["How to use Panic buy 15m", [["Place the buy order early", "Use a limit order on spot at the “Buy at” price. It waits far under the lowest price of the last 6 hours, so only a panic can fill it. Most orders are never filled."],
    ["Let the sell order place itself", "Use an order that sells at the target by itself after it has bought, such as limit with take profit (TP) or OTO. Half of the trades in the test ended within 20 minutes, so closing by hand is often too late."],
    ["Check it every 15 minutes", "A bid keeps its price while the market stays near. After each 15m candle the app checks it. Move your order only when the price here has changed, and cancel it when the coin is no longer listed."],
    ["Know when to close", "Close when the page says so: a 15m candle closed under the stop, or 3 hours passed. Do not use a normal stop order: in a panic it often sells at the lowest price."]],
    "Losses are rare but large. One loss can cancel many wins."],
  panic2h: ["How to use Panic buy 2h", [["Place the buy order early", "Use a limit order on spot at the “Buy at” price. It waits far under the lowest price of the last 8 days, so only a panic can fill it. Most orders are never filled."],
    ["Let the sell order place itself", "Use an order that sells at the target by itself after it has bought, such as limit with take profit (TP) or OTO. The bounce often comes within a few hours."],
    ["Check it every 2 hours", "A bid keeps its price while the market stays near. After each 2h candle the app checks it. Move your order only when the price here has changed, and cancel it when the coin is no longer listed."],
    ["Know when to close", "Close when the page says so: a 2h candle closed under the stop, or 1 day passed. Do not use a normal stop order: in a panic it often sells at the lowest price."]],
    "Losses are rare but large. One loss can cancel many wins."],
  panic4h: ["How to use Panic buy 4h", [["Place the buy order early", "Use a limit order on spot at the “Buy at” price. It waits far under the lowest price of the last 4 days, so only a panic can fill it. Most orders are never filled."],
    ["Let the sell order place itself", "Use an order that sells at the target by itself after it has bought, such as limit with take profit (TP) or OTO. The bounce often comes within a few hours."],
    ["Check it every 4 hours", "A bid keeps its price while the market stays near. After each 4h candle the app checks it. Move your order only when the price here has changed, and cancel it when the coin is no longer listed."],
    ["Know when to close", "Close when the page says so: a 4h candle closed under the stop, or 2 days passed. Do not use a normal stop order: in a panic it often sells at the lowest price."]],
    "Losses are rare but large. One loss can cancel many wins."],
  pulse: ["How to use Pulse", [["Choose your timeframe", "Pick the one you trade on. The market pulse, sectors, gainers, losers and sentiment all follow it. Bitcoin trend always shows five timeframes."],
    ["Check Bitcoin first", "Many coins move with it. When 1h, 4h and 1D show the same trend, the direction is clearer. When they differ, be more careful."],
    ["Read the market pulse", "▲ Most coins in an uptrend fits longs better. ▼ Most coins in a downtrend fits shorts better. With ◆ No clear side, you can also wait."],
    ["See what is changing", "The small number under each trend is how many coins it gained or lost in 14 candles. Uptrend growing while Downtrend shrinks means the market is getting stronger. Reversal growing first can be an early sign of that."],
    ["Choose the averages", "Fast shows a turn early but changes its mind more often. Slow shows the big trend but turns late."],
    ["Look for a coin", "Start with the top sectors and gainers for longs, or the losers for shorts. Then find an entry in Setups. A coin that already moved a lot can turn fast."]],
    "Pulse shows how the whole market is doing. We have not tested it as a reason to enter a trade."],
  emotions: ["How to use Market emotions", [["Choose your timeframe", "Pick the one you trade on. The scores follow it."],
    ["Look at the market", "Zero is full fear and 100 is full greed. Then see if the number is rising or falling."],
    ["See who is greedy and who is fearful", "Press a coin to open its chart. Many coins on one side means that the whole market feels the same."],
    ["Find the stage of the cycle", "The curve shows where Bitcoin and every coin are, from Hope to Depression. Press a stage to see its coins. The 1D and 1W of Bitcoin show the big cycle."],
    ["Be careful at the ends", "In extreme greed many have already bought, so a late long can turn fast. In extreme fear many have already sold, so a late short can turn fast. A strong trend can still stay there for a long time."],
    ["Use it with a setup", "Find the entry in Setup bids. This page shows the mood only."]],
    "Greed is not a signal to sell, and fear is not a signal to buy. Our test is at the bottom of this page."],
  volatility: ["How to use Volatility", [["Start with BTC and ETH", "The two prices at the top are where each will probably stay for the next 24 hours. This is a range. It does not say up or down."],
    ["Compare with the past year", "High means traders expect harder swings than usual, so a smaller position is safer. Low means they expect a quieter time."],
    ["Find your coin", "Type its name in Find a coin, in the list below. The ± number is its normal swing in 24 hours, and the two prices are the ends of that swing."],
    ["Check your stop loss and target", "A coin at 100 with ±5% usually stays between about 95 and 105. A stop loss at 98 can be hit by normal movement alone, and a target at 120 is unlikely within 24 hours."],
    ["Set your position size", "Wild coins need a wider stop loss and a smaller position. If your stop loss is twice as far, use half the position, so you risk the same amount."]],
    "Volatility helps with the size of a trade, not its direction. The price can still leave its range."],
};
/* Open at first. Once closed, it stays closed on this device. */
function howTo(id) {
  const [title, steps, note] = HOW_TO[id], key = `guide-${id}`;
  let closed = true;
  try { closed = localStorage.getItem(key) !== "open"; } catch { /* It stays closed. */ }
  return h("details", { class: "howto", open: !closed, ontoggle: (e) => { try { localStorage.setItem(key, e.currentTarget.open ? "open" : "closed"); } catch { /* Lasts until the page is left. */ } } }, h("summary", {}, title),
    h("ol", {}, steps.map(([a, b]) => h("li", {}, h("strong", {}, a), h("p", {}, b)))), h("p", { class: "small muted" }, note));
}

/* ---- Market pulse ---- */
const BTC_FRAMES = ["5m", "15m", "1h", "4h", "1d"], SHORT_TRENDS = ["Uptrend", "Retrace", "Consolidating", "Reversal", "Downtrend"];
function pulseView() {
  const e = kit.el;
  Object.assign(e, { btc: h("div", { class: "cards five" }), sectors: h("div", { class: "cards three" }), sectorNote: h("p", { class: "small muted" }), top: h("div", {}, h("p", { class: "empty" }, "Loading…")), lines: h("div", {}), feel: h("div", {}), movers: h("div", {}), box: null, boxFrame: "" });
  return [howTo("pulse"), h("div", { class: "picks" }, frameButtons(), dropdown(Object.entries(PULSE_SETS).map(([k, [n, a, b, c]]) => [k, `${n}: ${a}, ${b}, ${c}`]), kit.pulse, (k) => { kit.pulse = k; e.box = null; keepKit(); paintKit(true); }, "Averages")), h("div", { class: "dash-top" }, h("section", { class: "panel" }, h("h2", {}, "Bitcoin trend"), e.btc, h("p", { class: "small muted" }, "The change is that of the candle that is open now.")), h("section", { class: "panel" }, h("h2", {}, "Top sectors"), e.sectors, e.sectorNote)), e.top, e.lines, h("div", { class: "dash-low" }, e.movers, e.feel),
    h("details", {}, h("summary", {}, "What the words in Pulse mean"), h("dl", {}, [["Uptrend", "The short average is above the middle one, and the middle one is above the long one."], ["Uptrend, retrace", "The short average dipped below the middle one, but both are still above the long one."], ["Sideways, consolidating", "The short average fell below the long one while the middle one is still above it."], ["Sideways, reversal", "The short average rose above the middle one, but the long one is still above both. The price may be starting to turn up."], ["Downtrend", "The short average is the lowest and the long one is the highest."],
      ["Fast averages", "EMA 22, MA 25 and MA 35. They show a turn within days on 1D. Here, a short average above both others also counts as an uptrend. This is our closest match to the Market Pulse of KreiosLabs, which does not publish its averages. The counts will not be the same, because it also counts other coins."], ["Slow averages", "EMA 13, EMA 36 and MA 200. They show the big trend, so they turn weeks later. Coins with fewer than 230 candles are left out."],
      ["Top sectors", `The change of the middle coin of each group over the last ${LOOK} candles, so one wild coin cannot carry its whole group.`], ["Sentiment", "How many coins are up in the candle that is open now. It changes until the candle closes."]].map(([a, b]) => [h("dt", {}, a), h("dd", {}, b)])))];
}
/* Bitcoin on five timeframes, whatever timeframe is chosen for the rest. */
function paintBtc() {
  kit.el.btc.replaceChildren(...BTC_FRAMES.map((f) => {
    const bars = barsNow("BTC", f), last = bars.at(-1), r = bars.length > MA_LONG, t = r && trendsOf(bars.map((b) => b[3])).at(-1), move = r && last[3] / last[4] - 1;
    return h("div", { class: "card" }, h("span", { class: "small muted" }, frameName(f)), h("strong", {}, r ? SHORT_TRENDS[t] : "…"), r ? h("span", { class: `small num ${move > 0 ? "up" : move < 0 ? "down" : "muted"}` }, `${move > 0 ? "▲" : move < 0 ? "▼" : ""} ${pct(move, 2)}`) : h("span", { class: "small muted" }, "Loading"));
  }));
}
/* The middle coin of each category, so one coin cannot carry its whole group. */
function paintSectors(rows) {
  const by = new Map(rows.map((x) => [bare(x.s)[0], x.move])), list = cats().map((c) => { const v = c.coins.filter((s) => by.has(s)).map((s) => by.get(s)).sort((a, b) => a - b); return { name: c.name, n: v.length, v: v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2 }; }).filter((c) => c.n >= 4).sort((a, b) => b.v - a.v);
  kit.el.sectors.replaceChildren(...(list.length ? list.slice(0, 3).map((c, i) => h("div", { class: "card" }, h("span", { class: "small muted" }, `${i + 1}`), h("strong", {}, c.name), h("span", { class: "small num" }, change(c.v)))) : [h("p", { class: "muted" }, "Too few coins here to compare sectors.")]));
  kit.el.sectorNote.textContent = list.length ? `The middle coin of each sector, last ${LOOK} candles. Weakest: ${list.at(-1).name} ${pct(list.at(-1).v)}.` : "";
}
function pulseNow(frame) {
  const span = 30, need = PULSE_SETS[kit.pulse][3] + span, all = kitCoins().map((s) => ({ s, bars: barsNow(s, frame) })).filter((r) => r.bars.length >= need), btc = all.find((r) => r.s === "BTC");
  if (!btc || all.length < 10) return null;
  const ts = btc.bars.slice(-span).map((b) => b[0]), rows = all.filter((r) => r.bars.at(-1)[0] === ts[span - 1]);
  const counts = TRENDS.map(() => Array(span).fill(0)), rise = Array(span).fill(0);
  for (const r of rows) { const close = r.close = r.bars.map((b) => b[3]), trend = trendsOf(close); for (let k = 0; k < span; k++) { const i = close.length - span + k; counts[trend[i]][k]++; if (close[i] > close[i - 1]) rise[k]++; } }
  return { n: rows.length, ts, counts, rise: rise.map((v) => v / rows.length), rows: rows.map(({ s, close }) => ({ s, p: close.at(-1), move: close.at(-1) / close.at(-1 - LOOK) - 1 })) };
}
function paintPulse(force) {
  const e = kit.el, frame = kit.frame, r = pulseNow(frame), name = frameName(frame);
  paintBtc();
  if (!r) { kit.key = ""; e.box = null; e.sectorNote.textContent = ""; for (const k of ["lines", "feel", "movers", "sectors"]) e[k].replaceChildren(); return e.top.replaceChildren(h("p", { class: "empty" }, kit.waiting || !kit.data.get(`${frame}|BTC`) ? loadingText() : `Too few coins are old enough for this on ${name}.`)); }
  const now = r.counts.map((c) => c.at(-1)), then = r.counts.map((c) => c.at(-1 - LOOK)), up = now[0] + now[1], down = now[4], side = up >= 0.6 * r.n ? 1 : down >= 0.5 * r.n ? -1 : 0;
  const crossed = r.counts[3].findIndex((v, k) => k >= 25 && v > r.counts[4][k] && r.counts[3][k - 1] <= r.counts[4][k - 1]);
  const key = ["pulse", kit.pulse, frame, now, r.n, r.ts.at(-1), Math.round(r.rise.at(-1) * 50)].join();
  const at = r.ts.map((t, i) => (i === r.ts.length - 1 ? Date.now() / 1000 : r.ts[i + 1])), points = r.counts.map((c) => c.map((v, i) => [at[i], v]));
  if (!e.box || e.boxFrame !== frame) {
    e.boxFrame = frame;
    e.counts = r.counts;
    e.box = chart(TRENDS.map(([, n, color], i) => ({ name: n, color, points: points[i], dots: true })), { fmt: (v) => `${Math.round(v)}`, range: () => [0, Math.max(...e.counts.flat()) * 1.08 || 1], label: `Number of coins in each trend on ${name} candles` });
    e.say = h("p", {}); e.side = h("div", { class: "pulse-side" });
    const panel = chartPanel(`Market pulse, ${name}`, null, e.say, e.box, asTable(["Time", ...TRENDS.map(([, n]) => n)], r.ts.map((t, i) => [when(t), ...r.counts.map((c) => c[i])]).filter((_, i) => i % 3 === 2))), main = h("div", { class: "pulse-main" });
    e.box.replaceWith(main); main.append(e.box, e.side); panel.classList.add("pulse");
    e.lines.replaceChildren(panel); e.top.replaceChildren();
  } else { e.counts = r.counts; e.box.control.update(points); }
  if (!force && key === kit.key) return;
  kit.key = key;
  e.say.replaceChildren(h("strong", { class: side > 0 ? "up" : side < 0 ? "down" : "mixed" }, side > 0 ? "▲ Most coins are in an uptrend." : side < 0 ? "▼ Most coins are in a downtrend." : "◆ No clear side."), ` ${up} of ${r.n} are in an uptrend and ${down} in a downtrend.${crossed >= 0 && now[3] > now[4] ? " “Sideways, reversal” has just risen above “Downtrend”. Some traders see the start of a new uptrend in that. We have not tested it." : ""}`);
  e.side.replaceChildren(...TRENDS.map(([, n, c], i) => { const d = now[i] - then[i]; return h("div", { style: `--c:${c}` }, h("span", { class: "small muted" }, n), h("strong", { class: "num metric" }, now[i]), h("span", { class: "small muted" }, d ? `${d > 0 ? "+" : "−"}${Math.abs(d)} in ${LOOK} candles` : "No change")); }));
  paintSectors(r.rows);
  const good = r.rise.at(-1), last = r.rise.at(-2), alerts = app.alerts.slice(0, 2);
  e.feel.replaceChildren(h("section", { class: "panel" }, h("h2", {}, "Sentiment"), h("p", {}, h("strong", {}, `${whole(good)} of coins are up`), ` in the current ${name} candle. In the candle before it, ${whole(last)} rose.`), h("div", { class: "split-bar", "aria-hidden": "true" }, h("span", { style: `flex:${good};background:var(--pos)` }), h("span", { style: `flex:${1 - good};background:var(--neg)` })),
    h("p", { class: "small muted" }, `This candle closes in ${closesIn(frame)}.`), bigNews().length > 0 && [h("h2", { class: "gap" }, "Next big news"), h("ul", { class: "lines" }, bigNews().slice(0, 1).map(newsRow))], h("h2", { class: "gap" }, "Latest alerts"), alerts.length ? h("ul", { class: "lines" }, alerts.map((a) => h("li", {}, h("strong", {}, chartLink(a.symbol)), " ", a.action ? action(a) : dir(a.direction), " ", h("span", { class: "small muted" }, when(a.time))))) : h("p", { class: "muted" }, "No alerts yet.")));
  const order = [...r.rows].sort((a, b) => b.move - a.move), scrolls = [...e.movers.querySelectorAll("ul")].map((u) => u.scrollTop);
  const move = (title, list) => h("section", { class: "panel" }, h("h2", {}, title), h("p", { class: "small muted" }, `Last ${LOOK} candles of ${name}`), h("ul", { class: "movers", tabindex: 0, "aria-label": title }, list.map((x) => h("li", {}, h("a", { href: chartHref(x.s) }, h("span", {}, h("span", { class: "sym" }, x.s), " ", h("span", { class: "small num muted", "data-kp": x.s }, price(x.p))), h("span", { class: "num" }, change(x.move)))))));
  e.movers.replaceChildren(move("Top gainers", order.filter((x) => x.move > 0).slice(0, 15)), move("Top losers", order.filter((x) => x.move < 0).slice(-15).reverse()));
  e.movers.querySelectorAll("ul").forEach((u, i) => { u.scrollTop = scrolls[i] || 0; });
}

/* ---- Volatility ---- */
const round4 = (x) => x.toLocaleString("en-US", { maximumSignificantDigits: x >= 10000 ? 5 : 4 });
const DERIBIT = "https://www.deribit.com/api/v2/public", YEAR = 365, OPTION_COINS = ["BTC", "ETH", "SOL", "XRP", "HYPE", "AVAX", "TRX"];
/* The usual size of a coin's day, from its last 7 days of 4h candles, and from about 50 days. */
function coinSwing(s) {
  const c = barsNow(s, "4h").map((b) => b[3]);
  if (c.length < 299) return null;
  const r = c.slice(1).map((x, i) => Math.log(x / c[i])), size = (n) => Math.sqrt((r.slice(-n).reduce((t, x) => t + x * x, 0) / n) * 6), day = size(42), usual = size(298);
  return { s, p: c.at(-1), day, usual, ratio: day / usual, state: day < 0.7 * usual ? -1 : day > 1.3 * usual ? 1 : 0 };
}
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
function optionOf(r) {
  const m = /^([A-Z]+)(?:_USDC)?-(\d{1,2})([A-Z]{3})(\d{2})-([\dd]+)-([CP])$/.exec(r.instrument_name);
  return m && r.mark_iv > 0 && r.underlying_price > 0 ? { coin: m[1], end: Date.UTC(2000 + +m[4], MONTHS.indexOf(m[3]), +m[2], 8) / 1000, strike: +m[5].replace("d", "."), call: m[6] === "C", iv: r.mark_iv / 100, f: r.underlying_price } : null;
}
/* The share of cases below x in a normal distribution. */
function normalBelow(x) { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989422804 * Math.exp((-x * x) / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x > 0 ? 1 - d : d; }
/* points: [x, y] sorted by x. */
function between(points, x) { for (let i = 1; i < points.length; i++) { const [a, b] = [points[i - 1], points[i]]; if (a[0] <= x && x <= b[0]) return b[0] === a[0] ? a[1] : a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]); } return null; }
/* For each end date: the volatility at the price now, and how much more a put costs than a call at the same distance (25 delta). */
function termsOf(options) {
  const out = [], now = Date.now() / 1000;
  for (const end of [...new Set(options.map((o) => o.end))].sort((a, b) => a - b)) {
    const list = options.filter((o) => o.end === end), f = list[0].f, years = (end - now) / 86400 / YEAR;
    if (years <= 0) continue;
    const curve1 = list.filter((o) => o.call === (o.strike >= f)).sort((a, b) => a.strike - b.strike).map((o) => [Math.log(o.strike / f), o.iv]), atm = between(curve1, 0);
    if (atm === null) continue;
    const far = (call) => between(list.filter((o) => o.call === call).map((o) => [normalBelow((Math.log(o.f / o.strike) + (o.iv * o.iv * years) / 2) / (o.iv * Math.sqrt(years))) - (call ? 0 : 1), o.iv]).sort((a, b) => a[0] - b[0]), call ? 0.25 : -0.25), put = far(false), call = far(true);
    out.push({ end, days: years * YEAR, iv: atm, skew: put !== null && call !== null ? put - call : null });
  }
  return out;
}
const nearest = (terms, days) => { const ok = terms.filter((t) => t.days >= 2); return ok.length ? ok.reduce((a, b) => (Math.abs(b.days - days) < Math.abs(a.days - days) ? b : a)) : null; };
async function readOptions() {
  if (kit.options && Date.now() - kit.options.at < 240000) return;
  const now = Date.now(), ask = async (path) => (await get(`${DERIBIT}/${path}`)).result, index = (c, days, size) => ask(`get_volatility_index_data?currency=${c}&start_timestamp=${now - days * 86400000}&end_timestamp=${now}&resolution=${size}`).then((r) => r.data.map((x) => [x[0] / 1000, x[4]]));
  const book = (c) => ask(`get_book_summary_by_currency?currency=${c}&kind=option`).then((r) => r.map(optionOf).filter(Boolean));
  const [by, eh, bd, ed, b, e, u] = await Promise.all([index("BTC", 365, "1D"), index("ETH", 365, "1D"), index("BTC", 1.1, 3600), index("ETH", 1.1, 3600), book("BTC"), book("ETH"), book("USDC").catch(() => [])]);
  const coins = new Map([["BTC", b], ["ETH", e], ...OPTION_COINS.slice(2).map((c) => [c, u.filter((o) => o.coin === c)])].map(([c, list]) => [c, termsOf(list)]).filter(([, t]) => t.length > 1));
  const level = (year, day) => { const v = day.at(-1)[1], ago1 = day.reduce((a, x) => (Math.abs(x[0] - (now / 1000 - 86400)) < Math.abs(a[0] - (now / 1000 - 86400)) ? x : a)); return { v, change: v - ago1[1], year, below: year.filter((x) => x[1] < v).length / year.length }; };
  kit.options = { at: now, index: { BTC: level(by, bd), ETH: level(eh, ed) }, coins };
}
function volatilityView() {
  const e = kit.el;
  Object.assign(e, { top: h("div", {}, h("p", { class: "empty" }, "Loading what option traders expect…")), terms: h("div", {}), swings: h("p", { class: "muted" }), list: h("ul", { class: "list coins" }), drawn: 0 });
  return [howTo("volatility"), e.top, e.terms, h("h2", {}, "Which coins are calm or wild now"), e.swings, h("div", { class: "picks" }, dropdown([["wild", "Wildest"], ["calm", "Calmest"], ["big", "Biggest swing"]], kit.vol, (k) => { kit.vol = k; paintKit(true); }, "Order"), finder()), e.list,
    h("details", {}, h("summary", {}, "What the words in Volatility mean"), h("dl", {}, [["What it is", "How hard a price swings. It does not say up or down."], ["Expected volatility", "What option traders on Deribit are paying for, so it looks ahead. 60% a year is about 3% a day."], ["Normal swing", "From a coin's own last 7 days. The price usually stays inside it for the next 24 hours, but not always."],
      ["Wild", "Swings are at least 1.3 times this coin's usual size. Use a wider stop loss and a smaller position."], ["Calm", "Swings are at most 0.7 times the usual size. A calm coin usually stays calm the next day."], ["Fear of a drop", "How much more expected volatility is priced into bets on a fall than bets on a rise. Above zero means traders pay more to protect against a fall."]].map(([a, b]) => [h("dt", {}, a), h("dd", {}, b)])))];
}
function paintVolatility(force) {
  const e = kit.el, o = kit.options, coins = kitCoins();
  if (o && (e.drawn !== o.at || force)) { e.drawn = o.at; paintOptions(o); }
  const rows = coins.map(coinSwing).filter(Boolean);
  if (rows.length < Math.min(10, coins.length) && (kit.waiting || !rows.length)) { kit.key = ""; return e.list.replaceChildren(h("li", { class: "empty" }, loadingText())); }
  rows.sort((a, b) => (kit.vol === "big" ? b.day - a.day : kit.vol === "calm" ? a.ratio - b.ratio : b.ratio - a.ratio));
  const list = rows.filter((r) => sought(r.s)), key = ["vol", kit.vol, kit.query, kit.open, kit.limit, rows.length, list.slice(0, kit.limit).map((r) => r.s + r.state + (r.day * 100).toFixed(1))].join();
  if (!force && key === kit.key) return;
  kit.key = key;
  const t = app.setups?.range, n = (k) => rows.filter((r) => r.state === k).length;
  e.swings.textContent = `${n(1)} wild, ${n(0)} normal and ${n(-1)} calm, compared with each coin's own last 50 days.${t ? ` In ${t.n.toLocaleString("en-US")} past cases, the price stayed inside the normal swing for 24 hours ${whole(t.inside)} of the time.` : ""}`;
  putList(e.list, list, (r) => coinItem(r.s, "4h", r.state, nameCell(r.s, r.p), h("span", { class: "swing" }, h("strong", { class: "num" }, `±${plain1(r.day)}`), h("span", { class: "small muted num" }, `${round4(r.p * Math.exp(-r.day))} to ${round4(r.p * Math.exp(r.day))}`)),
    h("span", { class: "coin-side small" }, h("strong", { class: r.state > 0 ? "mixed" : "" }, r.state > 0 ? "Wild" : r.state < 0 ? "Calm" : "Normal"), h("span", { class: "muted" }, `${r.ratio.toFixed(1)}x usual`))), "No coin with that name here.");
}
function paintOptions(o) {
  const e = kit.el, test = app.setups?.index, asset1 = (s) => kitPrice(s) || barsNow(s, "4h").at(-1)?.[3] || app.assets.find((a) => a.symbol === s)?.price;
  e.top.replaceChildren(h("div", { class: "two" }, ["BTC", "ETH"].map((s) => {
    const x = o.index[s], p = asset1(s), day = x.v / 100 / Math.sqrt(YEAR), week = day * Math.sqrt(7), range = (m) => (p ? `${round4(p * Math.exp(-m))} to ${round4(p * Math.exp(m))}` : "");
    return h("section", { class: "panel" }, h("p", { class: "small muted" }, `${s}, expected by option traders`), h("p", { class: "answer mixed-off" }, `±${plain1(day)}`, h("span", { class: "answer-note" }, " in 24 hours")), h("p", {}, `${s} will probably stay between ${range(day).replace(" to ", " and ")}.`),
      h("div", { class: "metrics three wide-notes" }, metric("Next 7 days", `±${plain1(week)}`, range(week)), metric("Volatility index", `${x.v.toFixed(1)}%`, `${x.change >= 0 ? "+" : "−"}${Math.abs(x.change).toFixed(1)} points in 24 hr`), metric("Against the past year", x.below > 0.75 ? "High" : x.below < 0.25 ? "Low" : "Normal", `higher than ${whole(x.below)} of days`)),
      test && h("p", { class: "small muted" }, `On ${whole(test[s].inside)} of the last ${test[s].n} days, ${s} stayed inside its 24-hour range.`));
  })));
  const list = [...o.coins], cell = (t) => (t ? h("td", {}, `${(t.iv * 100).toFixed(1)}%`) : h("td", {}, "–"));
  if (!o.coins.has(kit.coin)) kit.coin = "BTC";
  const terms = (o.coins.get(kit.coin) || []).filter((t) => t.days >= 1), old = e.box;
  const table = h("section", { class: "panel" }, h("h2", {}, "Expected volatility by coin"), h("p", { class: "small muted" }, "A yearly figure from Deribit option prices. Coins without options there are in the list below."), h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Coin", "1 week", "1 month", "3 months", "Fear of drop"].map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, list.map(([s, t]) => { const m = nearest(t, 30); return h("tr", {}, h("td", { class: "sym" }, chartLink(s)), cell(nearest(t, 7)), cell(m), cell(nearest(t, 90)), h("td", {}, m && m.skew !== null ? `${m.skew >= 0 ? "+" : "−"}${Math.abs(m.skew * 100).toFixed(1)}` : "–")); })))));
  const line = terms.map((t) => [t.end, t.iv * 100]), draw = line.length > 2 && chart([{ name: kit.coin, color: "var(--s1)", points: line }], { fmt: (v) => `${v.toFixed(1)}%`, label: `Expected volatility of ${kit.coin} until each date` });
  const first = nearest(terms, 7), last = nearest(terms, 90);
  const shape = first && last ? (first.iv > last.iv * 1.03 ? "The near dates are higher, so traders expect the bigger swings soon." : first.iv < last.iv * 0.97 ? "The near dates are lower, so traders expect a calmer time first." : "Near and far dates are about the same.") : "";
  const year = chart(["BTC", "ETH"].map((s, i) => ({ name: s, color: i ? "var(--s2)" : "var(--s1)", points: o.index[s].year.map((x) => [...x]) })), { fmt: (v) => `${v.toFixed(0)}%`, label: "Volatility index of BTC and ETH over the past year" });
  e.terms.replaceChildren(table, h("div", { class: "two" }, h("section", {}, draw && chartPanel(`${kit.coin} until each date`, shape, dropdown(list.map(([s]) => [s, s]), kit.coin, (s) => { kit.coin = s; paintOptions(o); }, "Coin"), draw, asTable(["Until", "Expected volatility"], terms.map((t) => [when(t.end, { month: "short", day: "numeric", year: "numeric" }), `${(t.iv * 100).toFixed(1)}%`])))),
    h("section", {}, chartPanel("The past year", "Deribit's volatility index. High means traders expect hard swings, up or down.", legend([["BTC", "var(--s1)"], ["ETH", "var(--s2)"]]), year, asTable(["Date", "BTC", "ETH"], o.index.BTC.year.map((x, i) => [when(x[0], { month: "short", day: "numeric" }), `${x[1].toFixed(0)}%`, o.index.ETH.year[i] ? `${o.index.ETH.year[i][1].toFixed(0)}%` : "–"]).filter((_, i) => i % 14 === 0))))));
}

/* ---- The page ---- */
const PAINTERS = { coin: (force) => paintCoin(force), setups: paintSetups, watch: paintSetups, crashAll: paintDips, panicAll: paintDips, dips1: paintDips, dips: paintDips, panic15: paintDips, panic2h: paintDips, panic4h: paintDips, picks: (force) => paintPicks(force), bids: (force) => paintBids(force), setupbids: (force) => paintBids(force), tryout: (force) => paintBids(force), range: (force) => paintPlays(force), rektproof: (force) => paintPlays(force), total3: (force) => paintTotal(force), btc: (force) => paintTotal(force), guides: paintGuides, ema: paintEma, pulse: paintPulse, emotions: (force) => paintEmotions(force), volatility: paintVolatility };
function frameButtons() {
  return framePicker(playing() ? PLAY_FRAMES : Object.keys(KIT_FRAMES).filter((f) => f !== "1M" && f !== TRY_FRAME), () => kit.frame, pickFrame, deskOn() ? "Timeframe" : playing() || bidDesk() ? "Bids on" : kit.view === "setups" || kit.view === "watch" ? "Setups on" : "Timeframe");
}
function pickFrame(f) {
  if (playing()) { kit.playFrame = f; kit.open = plays.open = ""; }
  kit.frame = kit.chartFrame = f; kit.waiting = 1; kit.limit = pageSize(); kit.detail = null; center(); if (kit.el.tested) kit.el.tested.replaceChildren(); keepKit(); paintKit(true); loadKit(); if (kit.open) loadOpen(kit.open, true);
}
/* The list grows above an open chart while coins load. The chart stays where it is on the screen, and nothing moves while a finger or the mouse holds it. */
const press = { on: false, late: false, timer: 0 };
function letGo() { press.on = false; if (press.late) { press.late = false; paintKit(true); } }
/* A list that is drawn again between pressing and letting go would lose the click. So it waits until the button is released. */
document.addEventListener("pointerdown", (e) => { if (kit.root?.contains(e.target) && e.target.closest("button, a, summary")) { clearTimeout(press.timer); press.on = true; } }, true);
document.addEventListener("click", () => { press.on = false; }, true);
for (const type of ["pointerup", "pointercancel", "blur"]) window.addEventListener(type, (e) => { if (type === "blur" && e.target !== window) return; clearTimeout(press.timer); press.timer = setTimeout(letGo, 120); }, true);
function paintKit(force = false) {
  if (!kit.root || !kit.root.isConnected) return;
  if (press.on) { press.late = true; return; }
  if (!force && tvHeld()) { kit.key = ""; return; }
  if (writingNote()) return; // The list waits until the note is written.
  if (ink.held) { ink.late = true; return; }
  const open = kit.open, spot = () => { const b = !kitFull() && kit.open === open && kit.chart?.s === open && kit.chart.box.isConnected && kit.chart.box.getBoundingClientRect(); return b && b.height ? b : null; }, was = spot();
  fillKit(force);
  const now = was && was.bottom > 0 && was.top < innerHeight ? spot() : null;
  if (now && Math.abs(now.top - was.top) > 0.5) scrollBy({ top: now.top - was.top, behavior: "instant" });
}
function fillKit(force) {
  kit.painted = Date.now();
  if (kit.view === "total3") { kit.el.problem.hidden = !kit.problem; kit.el.problem.textContent = kit.problem; paintTotal(force); return; } // It always uses Binance, not the chosen platform.
  kit.el.problem.hidden = !kit.problem || ownPrices(); kit.el.problem.textContent = kit.problem;
  const n = kitCoins().length, every = EVERY[feed.src] || 3;
  kit.el.status.textContent = !n ? "Loading the coins…" : `${Date.now() - feed.priced < 20000 + every * 1000 ? "● Live" : "Prices are late"} from ${feed.src === feed.ex && feed.srcKind === feed.kind ? feedName() : `${ourbitOn() && obit.full ? "Ourbit and " : ""}${sourceOf(feed.src, feed.srcKind)}`}${kit.view === "btc" ? "" : `, ${n.toLocaleString("en-US")} coin${n === 1 ? "" : "s"}`}${kit.waiting > 1 ? `. Loading ${kit.waiting.toLocaleString("en-US")} more…` : ""}`;
  if (kit.noted !== feed.at) { kit.noted = feed.at; kit.el.feedNote.replaceChildren(...feedNotes()); }
  if (!n && kit.view !== "volatility" && kit.view !== "btc" && !ownPrices()) { kit.key = ""; for (const k of ["top", "lines", "feel", "movers", "btc", "sectors"]) if (kit.el[k]) kit.el[k].replaceChildren(); kit.el.box = null; (kit.el.list || kit.el.top).replaceChildren(h(kit.el.list ? "li" : "p", { class: "empty" }, kit.problem ? "" : feed.at ? `${PLATFORMS[feed.ex].name} has no ${FEED_KINDS[feed.kind].toLowerCase()} that can be shown here.` : `Loading the coins of ${feedName()}…`)); return; }
  PAINTERS[kit.view](force);
  kit.el.filters?.paint();
  paintSignals();
}
/* What the chosen platform could not give. */
function feedNotes() {
  const m = feed.missing;
  return [feed.note && h("p", { class: "note" }, feed.note), m.length > 0 && h("details", {}, h("summary", {}, `${m.length.toLocaleString("en-US")} coins on ${feedName()} have no candles here`), h("p", { class: "small muted" }, m.join(", ")))].filter(Boolean);
}
/* Called after every price update. */
function moveKit() {
  if (!kit.root || !kit.root.isConnected) return;
  paintKit();
  for (const el of kit.root.querySelectorAll("[data-kp]")) { const p = kitPrice(el.dataset.kp); if (p) el.textContent = price(p); }
  paintOurbit();
  if (kit.open) { paintTimes(); paintGuideRows(); }
  if (kit.open && kit.emaRows?.isConnected) paintEmaRows();
  if (kit.chart?.box.isConnected) refreshChart();
}
function refreshChart() {
  const c = kit.chart, p = kitSeries(c.s, c.frame);
  if (p && p.map(([id]) => id).join() === c.lines) c.box.control.update(p.map(([, v]) => v)); else if (p) c.box.control.draw();
}
async function loadKit() {
  if (kit.view === "total3") return loadTotal();
  if (ownPrices()) return dipKeys().length ? loadDips() : undefined;
  const view = kit.view, desk = view === "btc", need = desk ? TOTAL_BARS : playing() ? CHART_BARS : framed() || view === "coin" ? barsNeeded() : KIT_BARS, sign = [view, kit.coinAt, kit.frame, feed.run, feed.top, need, (framed() || desk) && kit.on.includes("hull") && hullFrame(kit.frame), bidDesk() && kit.placed === "Ended"].join();
  if (kit.busy === sign) return; // Already on its way. A long list takes more than a minute.
  kit.busy = sign;
  const run = ++kit.run, here = () => run === kit.run && kit.root?.isConnected;
  if (view === "volatility") readOptions().then(() => { if (here()) paintKit(); }).catch(() => { if (here() && !kit.options) kit.el.top.replaceChildren(h("p", { class: "note" }, "Could not load the option prices from Deribit. Some networks block it. It will try again by itself.")); });
  try {
    try { await openFeed(); } catch { if (here()) { kit.problem = whyNot(`Could not load the coins of ${feedName()}. It will try again by itself.`, gateOf()); paintKit(true); setTimeout(() => { if (here() && !document.hidden) loadKit(); }, 10000); } return; }
    if (!here()) return;
    if (view === "coin") kit.open = coinHere(kit.coinAt);
    const names = desk ? [coinHere("BTC")].filter(Boolean) : view === "coin" ? [kit.open].filter(Boolean) : kitCoins().sort((a, b) => favs.has(b) - favs.has(a) || SETUP_COINS.has(b) - SETUP_COINS.has(a)), // The coins that can have a signal come first.
       jobs = view === "ema" ? names.flatMap((s) => EMA_FRAMES.map((f) => [f, s, 99])) : [...names.map((s) => [view === "volatility" ? "4h" : kit.frame, s, bidDesk() && kit.placed === "Ended" && SETUP_COINS.has(s) ? CHART_BARS : need]), ...(framed() || desk ? largeJobs(kit.frame, names, need) : []), ...(desk ? names.flatMap((s) => ["1h", "1d"].filter((f) => f !== kit.frame && !(kit.on.includes("hull") && f === hullFrame(kit.frame))).map((f) => [f, s, 99])) : [])], slow = names.length > 200 ? 2500 : 700;
    paintKit();
    if (view === "pulse" && feed.list.has("BTC")) readJobs(BTC_FRAMES.map((f) => [f, "BTC", KIT_BARS]), undefined, true).then(() => { if (here()) paintKit(true); });
    if (view === "emotions" && feed.list.has("BTC")) readJobs(["4h", "1d", "1w"].map((f) => [f, "BTC", KIT_BARS]), undefined, true).then(() => { if (here()) paintKit(true); });
    await useSaved(jobs.length > 60 ? jobs.map(([f]) => f) : []);
    if (!here()) return;
    paintKit();
    for (const ms of [700, 1500, 3000]) setTimeout(() => { if (here() && kit.waiting) paintKit(); }, ms); // The first coins show while the rest wait in line.
    const failed = await readJobs(jobs, (left) => { if (here()) { kit.waiting = left; if (Date.now() - kit.painted > slow) paintKit(); } }, view === "coin" || desk, here);
    if (desk && here() && names.length) await moreBars(names[0], kit.frame);
    if (!here()) return;
    if (jobs.length > 60 && failed < 5) for (const f of new Set(jobs.map(([f]) => f))) saveCandles(f);
    kit.waiting = 0; kit.problem = failed > 5 && feed.at !== 1 ? whyNot(`Could not load ${failed} coins from ${PLATFORMS[feed.src].name}. It will try again by itself.`, gateOf()) : "";
    paintKit();
    if (kit.open && !desk) loadOpen(kit.open);
    if (playing() && !desk) scanPlays();
    if (failed && feed.at === 1) setTimeout(() => { if (here()) loadKit(); }, 50); // Refused halfway, so another platform takes over now.
  } finally { if (kit.busy === sign) kit.busy = ""; }
}
/* Prices for the whole list in one request, every few seconds. */
setInterval(async () => {
  runTape();
  if (tapeLive() && tape.synced) { if (Date.now() - tape.painted > 1900) { tape.painted = Date.now(); moveKit(); } return; }
  if (tapeLive() && !kit.polling) { tape.synced = true; feed.priced = 0; } // One full read first, for the coins that did not trade yet.
  if (document.hidden || !app || !kit.root?.isConnected || kit.polling || Date.now() - feed.priced < (EVERY[feed.src] || 3) * 1000 - 300) return;
  kit.polling = true;
  try { if (await pollPrices()) moveKit(); } catch { /* Tried again in a moment. */ } finally { kit.polling = false; }
}, 1000);
function showView(v) { history.replaceState(null, "", `#/tools/${v}`); openView(v); paintKit(true); loadKit(); }
function openView(v) {
  if (KIT_TIMES[tabOf(v)] && kit.lastTime[tabOf(v)] !== v) { kit.lastTime[tabOf(v)] = v; keepKit(); }
  tryChoices(v);
  if (mixPicks[v]) mixPick = mixPicks[v];
  kit.view = v; kit.el.status.closest("details").hidden = v === "total3"; kit.el.feedNote.hidden = v === "total3"; kit.favTab = playing() ? `-${v}` : ""; favs = readFavs(); favNotes = readNotes(); kit.onlyFavs = v === "watch" || (playing() && plays.mine[v]); kit.waiting = 1; kit.key = ""; kit.open = ""; kit.detail = kit.chart = null; kit.problem = "";
  const { problem, status, body, feedNote, title, about, find } = kit.el, tab = tabOf(v);
  title.textContent = v === "coin" ? kit.coinAt : [...KIT_TOOLS, ...KIT_STRATEGIES].find(([k]) => k === tab)[1]; about.textContent = KIT_ABOUT[tab];
  kit.el = { problem, status, body, feedNote, title, about, find }; kit.limit = pageSize();
  body.replaceChildren(...{ coin: coinView, setups: setupsView, watch: setupsView, crashAll: dipsView, panicAll: dipsView, dips1: dipsView, dips: dipsView, panic15: dipsView, panic2h: dipsView, panic4h: dipsView, picks: picksView, bids: bidsView, setupbids: bidsView, tryout: bidsView, range: playsView, rektproof: playsView, total3: totalView, btc: totalView, guides: guidesView, ema: emaView, pulse: pulseView, emotions: emotionsView, volatility: volatilityView }[v]());
  const search = !["volatility", "emotions"].includes(v) && body.querySelector(".picks > .search"); // Those two have it beside their own list.
  find.replaceChildren(...(search ? [search] : []));
}
function tools(want, coin = "") {
  if (coin) kit.coinAt = coin;
  const v = coin ? "coin" : KIT_VIEWS.includes(want) ? want : kit.lastTime[want] || (["coin", "btc"].includes(kit.view) ? "setupbids" : kit.view), e = kit.el = { title: h("h1", {}), about: h("p", { class: "about muted" }), status: h("span", {}), find: h("div", { class: "kit-find" }), problem: h("p", { class: "note", hidden: true }), body: h("div", {}), feedNote: h("div", {}) };
  setTimeout(center);
  kit.root = h("div", { class: "dominance kit" }, h("div", { class: "kit-head" }, h("div", {}, e.title, e.about), e.find), h("details", { class: "source" }, h("summary", { class: "small muted" }, e.status, h("span", { class: "change" }, "Change")), feedPicker((list) => { if (list) { kit.data = new Map(); for (const k of ["watched", "turned", "played", "formed"]) kit[k].clear(); kit.noted = -1; openView(kit.view); } else kit.waiting = 1; paintKit(true); loadKit(); })), e.feedNote, e.problem, e.body);
  kit.noted = -1;
  openView(v);
  setTimeout(() => { paintKit(true); loadKit(); });
  return kit.root;
}
setInterval(() => { if (!document.hidden && app && kit.root && kit.root.isConnected) loadKit(); }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && app && kit.root && kit.root.isConnected) loadKit(); });

/* One line beside a crypto LONG or SHORT. Always from Binance spot, like the rest of the signal pages. */
const emaSeen = new Map();
async function emaNote(s, way) {
  if (!emaSeen.has(s) || Date.now() - emaSeen.get(s).at > 300000) emaSeen.set(s, { at: Date.now(), up: (await Promise.all(EMA_FRAMES.map(async (f) => { const c = (await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=${f}&limit=120`)).map((r) => +r[4]); return c.length < 72 ? null : c.at(-1) > emaLine(c, 36).at(-1); }))) });
  const { up } = emaSeen.get(s);
  if (up.includes(null)) return "";
  const n = up.filter((x) => x === way > 0).length;
  return `${n === 3 ? "✓ EMA 36 agrees" : n === 0 ? "✕ EMA 36 disagrees" : "EMA 36 is mixed"}: the price is ${way > 0 ? "above" : "below"} it on ${n} of 3 timeframes (1h, 4h, 1D).`;
}
/* The row of numbers at the top of Today. */
function marketStrip() {
  const row = (s) => { const a = app.assets.find((x) => x.symbol === s); return a && a.price !== undefined && h("a", { href: `#/asset/${s}` }, h("span", { class: "small muted" }, a.name), h("strong", { class: "num metric" }, livePrice(a)), h("span", { class: "small" }, liveChange(a, a.change24), h("span", { class: "muted" }, " 24 hr"))); };
  const vol = h("strong", { class: "num metric" }, "–"), note = h("span", { class: "small muted" }, "expected swing, 24 hr");
  get(`${DERIBIT}/get_volatility_index_data?currency=BTC&start_timestamp=${Date.now() - 7200000}&end_timestamp=${Date.now()}&resolution=60`).then((r) => { const v = r.result.data.at(-1)[4]; vol.textContent = `±${plain1(v / 100 / Math.sqrt(YEAR))}`; }).catch(() => { note.textContent = "Not available now"; });
  return h("div", { class: "metrics strip" }, row("BTC"), row("ETH"), app.dominance && h("a", { href: "#/dominance" }, h("span", { class: "small muted" }, "BTC.D"), h("strong", { class: "num metric" }, `${(latestShare().v * 100).toFixed(1)}%`), h("span", { class: "small muted" }, "of the crypto market")), h("a", { href: "#/tools/volatility" }, h("span", { class: "small muted" }, "BTC volatility"), vol, note));
}
