"use strict";
/* The Tools page: setups, EMA 36, market pulse and volatility. tools/study_setups.py tests the same rules on past candles. */
const KIT_VIEWS = [["setups", "Setups"], ["ema", "EMA 36"], ["pulse", "Pulse"], ["volatility", "Volatility"]];
/* Seconds in each candle. Binance has no 45m and 3h, so those are joined from smaller ones. */
const KIT_FRAMES = { "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800, "45m": 2700, "1h": 3600, "2h": 7200, "3h": 10800, "4h": 14400, "1d": 86400, "1w": 604800, "1M": 2592000 }, KIT_FOLD = { "45m": ["15m", 3], "3h": ["1h", 3] }, EMA_FRAMES = ["1h", "4h", "1d"], KIT_BARS = 300, MA_LONG = 200;
/* id: name, and what it means for a long. A short is the same thing upside down. */
const SETUPS = {
  bounce: ["EMA 36 bounce", "In an uptrend, the price dipped below the EMA 36 and closed back above it.", "In a downtrend, the price rose above the EMA 36 and closed back below it."],
  momentum: ["Momentum", "The price is above all of its averages, with RSI at 60 or more, and it is at or near its highest price of the last 20 candles.", "The price is below all of its averages, with RSI at 40 or less, and it is at or near its lowest price of the last 20 candles."],
  pullback: ["Pullback", "In an uptrend, the price rested below its short average (EMA 13) but stayed above the EMA 36.", "In a downtrend, the price rose above its short average (EMA 13) but stayed below the EMA 36."],
  reversal: ["Reversal", "The price is still below its long average (MA 200) but has just climbed above the EMA 36.", "The price is still above its long average (MA 200) but has just dropped below the EMA 36."],
  divergence: ["RSI divergence", "The price made a lower low while the RSI made a higher low, so the selling is getting weaker.", "The price made a higher high while the RSI made a lower high, so the buying is getting weaker."],
  sweep: ["Sweep", "The price went below an earlier low and closed back above it. Stop losses below that low were probably hit.", "The price went above an earlier high and closed back below it. Stop losses above that high were probably hit."],
};
const kit = { view: "setups", frame: "4h", own: "4h", chartFrame: "4h", setup: "all", way: 0, ema: "all", vol: "wild", coin: "BTC", query: "", open: "", data: new Map(), made: new Map(), root: null, el: null, run: 0, key: "", painted: 0, waiting: 0, problem: "", detail: null, detailKey: "", chart: null, look: "candles", options: null };
try { const s = JSON.parse(localStorage.getItem("tools") || "{}"); if (KIT_FRAMES[s.frame] && s.frame !== "1M") kit.frame = s.frame; if (KIT_FRAMES[s.own]) kit.own = s.own; if (s.look === "line") kit.look = "line"; } catch { /* Starts with the usual choices. */ }
const keepKit = () => { try { localStorage.setItem("tools", JSON.stringify({ frame: kit.frame, own: kit.own, look: kit.look })); } catch { /* Lasts until the app is closed. */ } };

/* ---- The rules. The same as in the study. ---- */
function emaLine(v, n) { const k = 2 / (n + 1), out = [v[0]]; for (let i = 1; i < v.length; i++) out.push(out[i - 1] + k * (v[i] - out[i - 1])); return out; }
function averageLine(v, n) { let t = 0; return v.map((x, i) => { t += x - (i >= n ? v[i - n] : 0); return t / Math.min(i + 1, n); }); }
function rsiLine(v, n = 14) {
  let up = 0, down = 0;
  return v.map((x, i) => { if (!i) return 50; const d = x - v[i - 1], k = 1 / Math.min(i, n); up += k * (Math.max(d, 0) - up); down += k * (Math.max(-d, 0) - down); return up + down ? (100 * up) / (up + down) : 50; });
}
/* bars: [time, high, low, close, open], oldest first. The same candles upside down give the short side. */
function kitLines(bars) {
  const high = bars.map((b) => b[1]), low = bars.map((b) => b[2]), close = bars.map((b) => b[3]), minus = (v) => v.map((x) => -x);
  const range = bars.map((b, i) => (i ? Math.max(b[1], close[i - 1]) - Math.min(b[2], close[i - 1]) : b[1] - b[2]));
  const x = { high, low, close, s: emaLine(close, 13), m: emaLine(close, 36), l: averageLine(close, MA_LONG), rsi: rsiLine(close), atr: averageLine(range, 14) };
  return { "1": x, "-1": { high: minus(low), low: minus(high), close: minus(close), s: minus(x.s), m: minus(x.m), l: minus(x.l), rsi: x.rsi.map((r) => 100 - r), atr: x.atr } };
}
const swingLow = (v, i) => v[i] < v[i - 1] && v[i] < v[i - 2] && v[i] < v[i + 1] && v[i] < v[i + 2];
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
    if (low[j] < floor && j <= i - 3 && swingLow(low, j)) { if (low[i] < low[j] && low[j] < c[i]) out.push("sweep"); break; }
    floor = Math.min(floor, low[j]);
  }
  return out;
}
/* The order of the short, middle and long average. */
const TRENDS = [["up", "Uptrend", "var(--k1)"], ["rest", "Uptrend, resting", "var(--k2)"], ["side", "Sideways, weakening", "var(--k3)"], ["turn", "Sideways, turning up", "var(--k4)"], ["down", "Downtrend", "var(--k5)"]];
const trendType = (s, m, l) => (s > m ? (m > l ? 0 : 3) : l > m ? 4 : s > l ? 1 : 2);

/* ---- Candles ---- */
const kitCoins = () => (app.dominance ? [...new Set(["BTC", ...app.dominance.coins.map(([s]) => s), ...app.assets.filter((a) => a.class === "crypto").map((a) => a.symbol)])].filter((s) => /^[A-Z0-9]+$/.test(s)) : ["BTC", "ETH"]);
async function kitCandles(s, frame, n) {
  const [from, many] = KIT_FOLD[frame] || [frame, 1], rows = (await get(`${REST}/klines?symbol=${s}USDT&interval=${from}&limit=${n * many}`)).map((r) => [r[0] / 1000, +r[2], +r[3], +r[4], +r[1]]);
  if (many === 1) return rows;
  const out = [], step = KIT_FRAMES[frame];
  for (const r of rows) {
    const t = Math.floor(r[0] / step) * step, b = out.at(-1);
    if (b && b[0] === t) { b[1] = Math.max(b[1], r[1]); b[2] = Math.min(b[2], r[2]); b[3] = r[3]; } else if (b || r[0] === t) out.push([t, ...r.slice(1)]); // Starts at the first whole candle.
  }
  return out;
}
/* When the candle that opened at t closes. */
function closeOf(frame, t) { if (frame !== "1M") return t + KIT_FRAMES[frame]; const d = new Date(t * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1) / 1000; }
/* The first read takes the whole history. After that only the newest candles are read. */
async function readKit(frame, names, n, step = () => {}) {
  /* The live stream keeps the open candle current, so candles are read again only when a new one has opened, or after 10 minutes. */
  const queue = names.filter((s) => { const old = kit.data.get(`${frame}|${s}`), last = old && old.bars.at(-1); return !old || old.n < n || Date.now() - old.at > (kitPrice(s) ? 600000 : 120000) || ((old.rolled || (last && Date.now() / 1000 >= closeOf(frame, last[0]) + 2)) && Date.now() - old.at > 20000); });
  let failed = 0;
  await Promise.all(Array.from({ length: 16 }, async () => {
    for (let s; (s = queue.shift());) {
      const key = `${frame}|${s}`, old = kit.data.get(key);
      try {
        let bars = null;
        if (old && old.n >= n && old.bars.length) {
          const fresh = await kitCandles(s, frame, 3), at = old.bars.findIndex((b) => b[0] === fresh[0]?.[0]);
          if (at >= 0) bars = [...old.bars.slice(0, at), ...fresh].slice(-old.n);
        }
        kit.data.set(key, { at: Date.now(), n: Math.max(n, old ? old.n : 0), bars: bars || (await kitCandles(s, frame, Math.max(n, old ? old.n : 0))) });
      } catch { failed++; }
      step(queue.length);
    }
  }));
  return failed;
}
const kitPrice = (s) => { const c = live.coins.get(s); return c && Date.now() - c.at < 60000 ? c.p : null; };
/* The candles of a coin with the live price as its last close. */
function barsNow(s, frame) {
  const d = kit.data.get(`${frame}|${s}`), p = kitPrice(s), b = d && d.bars.at(-1);
  if (!b) return [];
  const now = Date.now() / 1000, end = closeOf(frame, b[0]);
  if (p && now >= end && now < closeOf(frame, end)) { d.bars.push([end, p, p, p, p]); d.rolled = true; } // The next candle starts here, and is read from Binance soon after.
  else if (p && now < end) d.bars[d.bars.length - 1] = [b[0], Math.max(b[1], p), Math.min(b[2], p), p, b[4]];
  return d.bars;
}
/* Everything about one coin on one timeframe. null for coins too new to have a 200 average. */
function coinKit(s, frame) {
  const bars = barsNow(s, frame), i = bars.length - 1;
  if (i <= MA_LONG) return null;
  const x = kitLines(bars), found = [];
  const open = Date.now() / 1000 < closeOf(frame, bars[i][0]), done = open ? i - 1 : i;
  for (const way of [1, -1]) {
    const closed = setupsAt(x[way], done), now = open ? setupsAt(x[way], i) : [];
    for (const id of Object.keys(SETUPS)) if (closed.includes(id) || now.includes(id)) found.push({ id, way, closed: closed.includes(id), still: !open || now.includes(id), test: testOf(frame, id, way) });
  }
  return { s, p: bars[i][3], bars, x: x[1], found, atr: x[1].atr[i], ema: x[1].m[i], rsi: x[1].rsi[i], move: bars[i][3] / bars[i - LOOK][3] - 1 };
}
const testOf = (frame, id, way) => app.setups?.frames[frame]?.[id]?.[way] || null;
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
  return `In ${t.n.toLocaleString("en-US")} past cases on ${name}, ${whole(t.won)} made money after ${app.setups.look} candles, averaging ${pct(t.avg, 2)} after fees. ${t.better ? "It did clearly better than the average coin." : "That is not clearly better than the average coin, so do not enter because of this alone."}`;
}
/* The chart of one coin, as candles or as a line. */
const KIT_SHOWN = 120;
/* The price and its averages. Averages start only where there are enough candles for them. null: too few candles. */
function kitSeries(s, frame) {
  const bars = barsNow(s, frame);
  if (bars.length < 5) return null;
  const x = kitLines(bars)[1], first = Math.max(0, bars.length - KIT_SHOWN), whole1 = (kit.data.get(`${frame}|${s}`)?.n || 0) > bars.length; // The whole history of a young coin.
  const line = (v, need) => v.map((y, i) => [bars[i][0], y]).slice(Math.max(first, whole1 || need === MA_LONG ? need - 1 : 0));
  return [line(x.close, 1), line(x.m, 36), line(x.s, 13), line(x.l, MA_LONG)].filter((v, i, all) => v.length > 1 && all.slice(0, i).every((u) => u.length > 1));
}
function kitChart(s, frame) {
  const name = frameName(frame), candle = kit.look === "candles", lists = kitSeries(s, frame);
  kit.chart = null;
  if (!lists) return h("p", { class: "empty" }, kit.data.get(`${frame}|${s}`) ? `${s} is too new for a ${name} chart.` : paused() ? whyNot("") : "Loading the chart…");
  const series = [["Price", "var(--s1)"], ["EMA 36", "var(--s2)"], ["EMA 13", "var(--s3)"], ["MA 200", "var(--ink-2)"]].slice(0, lists.length).map(([n, color], i) => ({ name: n, color, points: lists[i], dash: i === 3 }));
  const rows = () => barsNow(s, frame).slice(-KIT_SHOWN).map((b) => [b[0], b[4], b[1], b[2], b[3]]);
  const box = chart(series, { fmt: price, axis: (v) => price(v >= 1000 ? Math.round(v) : v), candles: candle ? rows : null, step: candle ? KIT_FRAMES[frame] : 0, recent: candle ? Math.min(barsNow(s, frame).length, innerWidth < 900 ? 45 : 90) : 0, label: `${s} price with its averages on ${name} candles` });
  kit.chart = { s, frame, box, lines: lists.length };
  return chartPanel(`${s}, ${name}`, candle ? "Green candles closed higher than they opened, red ones lower. The last one is still moving. Drag to see older candles." : null, legend(series.map((x, i) => [candle && !i ? "Price now" : x.name, x.color, x.dash ? "dash" : ""])), box,
    asTable(["Time", "Open", "High", "Low", "Close"], rows().slice(-30).reverse().map((c) => [when(c[0]), ...c.slice(1).map(price)])));
}
/* What opens under a coin: its chart, its setups, the EMA 36 on each timeframe and the normal swing. */
function coinDetail(s, frame) {
  const r = coinKit(s, frame), name = frameName(frame);
  const holder = kit.holder = h("div", {}, kitChart(s, kit.chartFrame)), swing = coinSwing(s), redraw = () => holder.replaceChildren(kitChart(s, kit.chartFrame));
  const frames = button(Object.keys(KIT_FRAMES).map((f) => [f, frameName(f)]), kit.chartFrame, async (f) => { kit.chartFrame = f; if (kit.view !== "setups") { kit.own = f; keepKit(); } center(); redraw(); await readKit(f, [s], KIT_BARS); if (kit.chartFrame === f && holder.isConnected) redraw(); }, "Chart timeframe");
  const ema = kit.emaRows = h("ul", { class: "lines checks" });
  ema.coin = s; paintEmaRows();
  return h("div", { class: "coin-detail" }, button([["candles", "Candles"], ["line", "Line"]], kit.look, (k) => { kit.look = k; keepKit(); redraw(); }, "Chart type"), frames, holder,
    h("div", { class: "coin-parts" }, h("section", {},
      r ? [h("h3", {}, `${s} on ${name}`), r.found.length ? h("ul", { class: "lines checks" }, r.found.map((f) => h("li", {}, h("span", {}, h("strong", {}, SETUPS[f.id][0]), h("span", { class: "small" }, SETUPS[f.id][f.way > 0 ? 1 : 2]), h("span", { class: "small muted" }, testText(f, frame))), wayWord(f.way)))) : h("p", { class: "muted" }, "No setup on this timeframe now."),
      h("p", { class: "small" }, `RSI is ${r.rsi.toFixed(0)}. ${r.rsi >= 70 ? "Above 70 means it has risen fast." : r.rsi <= 30 ? "Below 30 means it has fallen fast." : "Between 30 and 70 is normal."}`)] : h("p", { class: "muted" }, `Setups need ${MA_LONG} candles. ${s} is too new for that on ${name}, or still loading.`)),
      h("section", {}, h("h3", {}, "EMA 36 on every timeframe"), ema,
      swing && h("p", { class: "small" }, `Normal 24-hour swing: ±${plain1(swing.day)}, or ${round4(r.p * Math.exp(-swing.day))} to ${round4(r.p * Math.exp(swing.day))}. A stop loss inside this range is easy to hit.`))),
    app.assets.some((a) => a.symbol === s) && h("p", {}, h("a", { href: `#/asset/${s}` }, `Open the ${s} page`)));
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
  return h("li", { class: open ? "coin-open" : null }, h("button", { type: "button", class: "coin-row", "aria-expanded": String(open), "data-coin": s, onclick: () => openCoin(s) }, cells), open && kit.detail);
}
function openCoin(s) {
  kit.open = kit.open === s ? "" : s; kit.detail = null; kit.chartFrame = kit.view === "setups" ? kit.frame : kit.own;
  paintKit(true);
  document.querySelector(`[data-coin="${s}"]`)?.focus({ preventScroll: true });
  center();
  if (kit.open) loadOpen(s, true);
}
/* The chart, the 24-hour swing and the EMA 36 rows of the open coin need more candles than the list. */
async function loadOpen(s, fresh = false) {
  const own = kit.chartFrame, here = () => kit.open === s && kit.root?.isConnected;
  await Promise.all([readKit(own, [s], KIT_BARS), readKit("4h", [s], KIT_BARS)]);
  if (here() && (fresh || !kit.chart) && kit.chartFrame === own) { kit.detail = null; paintKit(true); center(); }
  await Promise.all(Object.keys(KIT_FRAMES).map((f) => readKit(f, [s], 120)));
  if (here()) paintEmaRows();
}
const nameCell = (s, p) => h("span", { class: "coin-name" }, h("span", { class: "sym" }, s), h("span", { class: "small num muted", "data-p": s }, price(p)));
const finder = () => h("label", { class: "search" }, h("span", { class: "sr" }, "Find a coin"), h("input", { type: "search", placeholder: "Find a coin", autocomplete: "off", value: kit.query, oninput: (e) => { kit.query = e.target.value; paintKit(true); } }));
const sought = (s) => s.includes(kit.query.trim().toUpperCase());
const loadingText = () => (kit.problem ? "" : `Loading the coins…${kit.waiting ? ` ${kit.waiting} left.` : ""}`);
/* Changes the list only when something in it changed. */
function putList(ul, rows, none) {
  const at = ul.contains(document.activeElement) && document.activeElement.dataset.coin, bars = kit.detail ? [...kit.detail.querySelectorAll(".seg")].map((b) => [b, b.scrollLeft]) : [];
  ul.replaceChildren(...(rows.length ? rows : [h("li", { class: "empty" }, none)]));
  for (const [b, x] of bars) b.scrollLeft = x; // Moving an element loses its place.
  if (at) ul.querySelector(`[data-coin="${at}"]`)?.focus({ preventScroll: true });
}

/* ---- Setups ---- */
function setupsView() {
  const e = kit.el;
  e.top = h("div", {}); e.list = h("ul", { class: "list coins" });
  const picker = button([["all", "All"], ...Object.entries(SETUPS).map(([id, [n]]) => [id, n])], kit.setup, (k) => { kit.setup = k; paintKit(true); center(); }, "Setup");
  return [frameButtons(), e.top, h("div", { class: "coin-tools" }, picker, button([[0, "Both"], [1, "Long"], [-1, "Short"]], kit.way, (k) => { kit.way = k; paintKit(true); }, "Direction"), finder()), e.list, h("details", {}, h("summary", {}, "How each setup did on past candles"), e.tested = h("div", {}))];
}
function paintSetups(force) {
  const e = kit.el, frame = kit.frame, coins = kitCoins(), rows = coins.map((s) => coinKit(s, frame)).filter(Boolean);
  if (rows.length < Math.min(10, coins.length) && (kit.waiting || !rows.length)) { kit.key = ""; e.top.replaceChildren(); return e.list.replaceChildren(h("li", { class: "empty" }, loadingText())); }
  const wanted = (f) => (kit.setup === "all" || f.id === kit.setup) && (!kit.way || f.way === kit.way), good = (f) => Boolean(f.test?.better && f.closed && f.still);
  const list = rows.map((r) => ({ ...r, mine: r.found.filter(wanted) })).filter((r) => r.mine.length && sought(r.s));
  const rank = (r) => (r.mine.some(good) ? 100 : 0) + (r.mine.some((f) => f.id === "bounce") ? 20 : 0) + (r.mine.some((f) => f.closed) ? 10 : 0) + r.mine.length;
  list.sort((a, b) => rank(b) - rank(a) || Math.abs(b.move) - Math.abs(a.move));
  const key = [frame, kit.setup, kit.way, kit.query, kit.open, kit.waiting > 0, rows.length, list.map((r) => r.s + r.mine.map((f) => f.id + f.way + f.closed + f.still))].join();
  if (!force && key === kit.key) return;
  kit.key = key;
  const all = rows.flatMap((r) => r.found), count = (id, w) => all.filter((f) => f.id === id && f.way === w).length, name = frameName(frame), best = rows.filter((r) => r.found.some(good));
  const proven = Object.entries(app.setups?.frames[frame] || {}).flatMap(([id, w]) => Object.entries(w).filter(([, t]) => t.better).map(([k]) => `${SETUPS[id][0]} ${+k > 0 ? "long" : "short"}`));
  e.top.replaceChildren(h("section", { class: "panel" }, h("p", { class: "leader" }, best.length ? `${best.slice(0, 5).map((r) => r.s).join(", ")}${best.length > 5 ? ` and ${best.length - 5} more` : ""}: ${proven.join(", ")} on ${name}` : proven.length ? `No setup that passed our test on ${name} right now` : `${all.length} setup${all.length === 1 ? "" : "s"} on ${name}, ${app.setups?.frames[frame] ? "none that passed our test" : "not tested"}`),
    h("p", { class: "small muted" }, `${proven.length ? `Only ${proven.join(" and ")} did better than the average coin on ${name} in our past test${testOf(frame, "momentum", 1)?.better ? `, by ${pct(testOf(frame, "momentum", 1).gap, 2)} per ${app.setups.look} candles` : ""}.` : `${app.setups?.frames[frame] ? `None of the six setups did better than the average coin on ${name} in our past test.` : `We have not tested ${name}.`}`} Use the rest to find coins to look at, not as a reason to enter.${proven.length || !testOf("4h", "momentum", 1)?.better ? "" : " On 4h, Momentum long did."}`),
    h("div", { class: "metrics" }, Object.entries(SETUPS).map(([id, [n]]) => h("div", {}, h("span", { class: "small muted" }, n), h("span", { class: "num" }, h("span", { class: "up" }, `▲ ${count(id, 1)}`), "  ", h("span", { class: "down" }, `▼ ${count(id, -1)}`)))))));
  putList(e.list, list.map((r) => coinItem(r.s, frame, r.found.map((f) => f.id + f.way), nameCell(r.s, r.p),
    h("span", { class: "setup-tags" }, r.mine.map((f) => h("span", { class: `tag-way ${f.way > 0 ? "up" : "down"}` }, `${wayMark(f.way)} ${SETUPS[f.id][0]}`))),
    h("span", { class: "coin-side small" }, r.mine.some(good) && h("span", { class: "badge green" }, "Passed our test"), h("span", { class: "muted" }, r.mine.some((f) => f.closed) ? (r.mine.some((f) => f.closed && f.still) ? "Confirmed" : "Weakening") : "Forming")))), kit.query ? "No coin with that name has this setup now." : "No coin has this setup now.");
  if (!e.tested.firstChild) e.tested.replaceChildren(...setupTests());
}
function setupTests() {
  const t = app.setups;
  if (!t) return [h("p", { class: "muted" }, "The test results come with the next update.")];
  return [h("dl", {}, [["Confirmed", "The candle that made the setup has closed."], ["Forming", "The candle is still open, so the setup can disappear before it closes."], ["Weakening", "The last closed candle had the setup, but the price now does not."]].map(([a, b]) => [h("dt", {}, a), h("dd", {}, b)])),
    h("p", {}, `We checked ${t.coins} coins on past candles, and looked at the price ${t.look} candles after each setup. “Against the average coin” removes what the whole market did. Coins that have disappeared are not in the test, so real results may be worse.`), !t.frames[kit.frame] && h("p", {}, `${frameName(kit.frame)} is not in the test. The tested ones are ${Object.keys(t.frames).map(frameName).join(", ")}.`),
    ...Object.entries(t.frames).filter(([f]) => f === kit.frame).map(([f, r]) => [h("h3", { class: "gap" }, frameName(f)), h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Setup", "Cases", "Won", "Average after fees", "Against the average coin", "Passed"].map((x) => h("th", { scope: "col" }, x)))),
      h("tbody", {}, Object.entries(r).flatMap(([id, w]) => [1, -1].map((k) => h("tr", {}, h("td", {}, SETUPS[id][0], " ", wayWord(k)), h("td", {}, w[k].n.toLocaleString("en-US")), h("td", {}, w[k].won === null ? "–" : whole(w[k].won)), h("td", {}, pct(w[k].avg, 2)), h("td", {}, pct(w[k].gap, 2)), h("td", {}, w[k].better ? "Yes" : "No")))))))]).flat()].filter(Boolean);
}

/* ---- EMA 36 ---- */
function emaView() {
  const e = kit.el;
  e.top = h("div", {}); e.list = h("ul", { class: "list coins" });
  return [e.top, h("div", { class: "coin-tools" }, button([["all", "All"], ["up", "Above on all"], ["down", "Below on all"], ["near", "Touching now"]], kit.ema, (k) => { kit.ema = k; paintKit(true); }, "Which coins"), finder()), e.list,
    h("details", {}, h("summary", {}, "What is the EMA 36?"), h("p", {}, "It is the average price of about the last 36 candles, where newer candles count more. Many traders use it as a moving support in an uptrend and a moving resistance in a downtrend."), h("p", {}, "“Touching now” shows coins within half of a normal 4h candle from their 4h EMA 36. That is where a bounce or a break happens."))];
}
function paintEma(force) {
  const e = kit.el, coins = kitCoins(), rows = coins.map(emaSides).filter(Boolean);
  if (rows.length < Math.min(10, coins.length)) { kit.key = ""; if (kit.view !== "volatility") e.top.replaceChildren(); return e.list.replaceChildren(h("li", { class: "empty" }, loadingText())); }
  for (const r of rows) { const b = barsNow(r.s, "4h"); r.p = b.at(-1)[3]; r.near = Math.abs(r.sides[1]) * r.p <= averageLine(b.slice(-15).map((x, i, v) => (i ? Math.max(x[1], v[i - 1][3]) - Math.min(x[2], v[i - 1][3]) : x[1] - x[2])), 14).at(-1) / 2; }
  const up = rows.filter((r) => r.all > 0).length, down = rows.filter((r) => r.all < 0).length, btc = rows.find((r) => r.s === "BTC");
  const list = rows.filter((r) => ({ all: true, up: r.all > 0, down: r.all < 0, near: r.near })[kit.ema] && sought(r.s)).sort((a, b) => (a.s === "BTC" ? -1 : b.s === "BTC" ? 1 : 0) || (kit.ema === "near" ? Math.abs(a.sides[1]) - Math.abs(b.sides[1]) : b.up - a.up || b.sides[1] - a.sides[1]));
  if (kit.ema === "down") list.reverse();
  const key = ["ema", kit.waiting > 0, kit.ema, kit.query, kit.open, rows.length, btc?.sides.map((x) => x.toFixed(3)), rows.map((r) => r.s + r.sides.map((x) => (x > 0 ? 1 : 0)) + r.near)].join();
  if (!force && key === kit.key) return;
  kit.key = key;
  const t = app.setups?.aligned, side = btc ? btc.all : 0;
  e.top.replaceChildren(h("section", { class: "panel" }, h("p", { class: "small muted" }, "Bitcoin and the EMA 36"), h("p", { class: `answer ${side > 0 ? "up" : side < 0 ? "down" : "mixed"}` }, side > 0 ? "▲ ABOVE ON ALL" : side < 0 ? "▼ BELOW ON ALL" : "◆ MIXED"),
    btc && h("div", { class: "metrics three" }, EMA_FRAMES.map((f, i) => metric(frameName(f), `${wayMark(btc.sides[i])} ${plain1(Math.abs(btc.sides[i]))}`, btc.sides[i] > 0 ? "above" : "below", btc.sides[i] > 0 ? "up" : "down"))),
    h("p", {}, `Of ${rows.length} coins, ${up} ${up === 1 ? "is" : "are"} above the EMA 36 on 1h, 4h and 1D, and ${down} ${down === 1 ? "is" : "are"} below on all three.${kit.waiting ? " More coins are still loading." : ""}`),
    t && h("p", { class: "small muted" }, `Past test: coins above on all three averaged ${pct(t[1].avg, 2)} after fees over the next ${app.setups.look} candles of 4h, and shorts on coins below on all three averaged ${pct(t[-1].avg, 2)}. ${t[1].better || t[-1].better ? "" : "Neither is clearly better than chance, so use this to confirm a trade, not to start one."}`)));
  putList(e.list, list.map((r) => coinItem(r.s, "4h", r.all, nameCell(r.s, r.p), h("span", { class: "ema-marks" }, r.sides.map((x, i) => h("span", {}, h("span", { class: "small muted" }, frameName(EMA_FRAMES[i])), h("span", { class: `num small ${x > 0 ? "up" : "down"}` }, `${wayMark(x)} ${plain1(Math.abs(x))}`)))),
    h("span", { class: "coin-side small" }, h("strong", { class: r.all > 0 ? "up" : r.all < 0 ? "down" : "mixed" }, r.all > 0 ? "Above on all" : r.all < 0 ? "Below on all" : `${r.up} of 3 above`), r.near && h("span", { class: "badge" }, "Touching")))), "No coin fits this now.");
}

/* ---- Market pulse ---- */
function pulseView() {
  const e = kit.el;
  Object.assign(e, { top: h("div", {}, h("p", { class: "empty" }, "Loading…")), lines: h("div", {}), feel: h("div", {}), movers: h("div", {}), box: null, boxFrame: "" });
  return [frameButtons(), e.top, e.lines, e.feel, e.movers];
}
function pulseNow(frame) {
  const span = 30, all = kitCoins().map((s) => { const bars = barsNow(s, frame); return bars.length >= MA_LONG + span ? { s, bars, x: kitLines(bars)[1] } : null; }).filter(Boolean), btc = all.find((r) => r.s === "BTC");
  if (!btc || all.length < 10) return null;
  const ts = btc.bars.slice(-span).map((b) => b[0]), rows = all.filter((r) => r.bars.at(-1)[0] === ts[span - 1]);
  const counts = TRENDS.map(() => Array(span).fill(0)), rise = Array(span).fill(0);
  for (const { bars, x } of rows) for (let k = 0; k < span; k++) { const i = bars.length - span + k; counts[trendType(x.s[i], x.m[i], x.l[i])][k]++; if (x.close[i] > x.close[i - 1]) rise[k]++; }
  return { n: rows.length, ts, counts, rise: rise.map((v) => v / rows.length), rows: rows.map((r) => ({ s: r.s, p: r.x.close.at(-1), move: r.x.close.at(-1) / r.x.close.at(-1 - LOOK) - 1 })) };
}
function paintPulse(force) {
  const e = kit.el, frame = kit.frame, r = pulseNow(frame), name = frameName(frame);
  if (!r) { kit.key = ""; e.box = null; for (const k of ["lines", "feel", "movers"]) e[k].replaceChildren(); return e.top.replaceChildren(h("p", { class: "empty" }, kit.waiting || !kit.data.get(`${frame}|BTC`) ? loadingText() : `Too few coins are old enough for this on ${name}.`)); }
  const now = r.counts.map((c) => c.at(-1)), then = r.counts.map((c) => c.at(-1 - LOOK)), up = now[0] + now[1], down = now[4], side = up >= 0.6 * r.n ? 1 : down >= 0.5 * r.n ? -1 : 0;
  const crossed = r.counts[3].findIndex((v, k) => k >= 25 && v > r.counts[4][k] && r.counts[3][k - 1] <= r.counts[4][k - 1]);
  const key = ["pulse", frame, now, r.n, r.ts.at(-1), Math.round(r.rise.at(-1) * 50)].join();
  const at = r.ts.map((t, i) => (i === r.ts.length - 1 ? Date.now() / 1000 : r.ts[i + 1])), points = r.counts.map((c) => c.map((v, i) => [at[i], v]));
  if (!e.box || e.boxFrame !== frame) {
    e.boxFrame = frame;
    e.box = chart(TRENDS.map(([, n, color], i) => ({ name: n, color, points: points[i] })), { fmt: (v) => `${Math.round(v)}`, label: `Number of coins in each trend on ${name} candles` });
    e.lines.replaceChildren(chartPanel(`Coins in each trend, ${name}`, "The last 30 candles. When “Sideways, turning up” rises above “Downtrend”, some traders see the start of a new uptrend. We have not tested that.", legend(TRENDS.map(([, n, c]) => [n, c])), e.box, asTable(["Time", ...TRENDS.map(([, n]) => n)], r.ts.map((t, i) => [when(t), ...r.counts.map((c) => c[i])]).filter((_, i) => i % 3 === 2))));
  } else e.box.control.update(points);
  if (!force && key === kit.key) return;
  kit.key = key;
  e.top.replaceChildren(h("section", { class: "panel" }, h("p", { class: "small muted" }, `The whole market on ${name}`), h("p", { class: `answer ${side > 0 ? "up" : side < 0 ? "down" : "mixed"}` }, side > 0 ? "▲ MOST COINS IN AN UPTREND" : side < 0 ? "▼ MOST COINS IN A DOWNTREND" : "◆ NO CLEAR SIDE"),
    h("p", {}, `${up} of ${r.n} coins are in an uptrend and ${down} are in a downtrend.${crossed >= 0 && now[3] > now[4] ? " “Sideways, turning up” has just risen above “Downtrend”." : ""}`),
    h("div", { class: "metrics" }, TRENDS.map(([, n, c], i) => { const d = now[i] - then[i]; return h("div", { class: "keyed", style: `--c:${c}` }, h("span", { class: "small muted" }, n), h("strong", { class: "num metric" }, now[i]), h("span", { class: "small muted" }, d ? `${d > 0 ? "+" : "−"}${Math.abs(d)} in ${LOOK} candles` : "No change")); }))));
  const good = r.rise.at(-1), last = r.rise.at(-2);
  e.feel.replaceChildren(h("section", { class: "panel" }, h("h2", {}, "Sentiment"), h("p", {}, h("strong", {}, `${whole(good)} of coins are up`), ` in the current ${name} candle. In the candle before it, ${whole(last)} rose.`), h("div", { class: "split-bar", "aria-hidden": "true" }, h("span", { style: `flex:${good};background:var(--pos)` }), h("span", { style: `flex:${1 - good};background:var(--neg)` })),
    h("p", { class: "small muted" }, `This candle closes in ${closesIn(frame)}. Above 50% means longs have the market behind them right now.`)));
  const order = [...r.rows].sort((a, b) => b.move - a.move), move = (title, list) => h("section", { class: "panel" }, h("h2", {}, title), h("ul", { class: "lines pairs" }, list.map((x) => h("li", {}, h("span", {}, h("span", { class: "sym" }, x.s), " ", h("span", { class: "small num muted", "data-p": x.s }, price(x.p))), h("span", { class: "num" }, change(x.move))))));
  e.movers.replaceChildren(h("div", { class: "two" }, move(`Strongest, last ${LOOK} candles`, order.slice(0, 6)), move(`Weakest, last ${LOOK} candles`, order.slice(-6).reverse())), h("p", { class: "small muted" }, "For coin groups such as AI, Meme and DeFi, open Category rotation in the ", h("a", { href: "#/spaghetti" }, "Spaghetti Chart"), "."));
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
  return [e.top, e.terms, h("h2", {}, "Which coins are calm or wild now"), e.swings, h("div", { class: "coin-tools" }, button([["wild", "Wildest"], ["calm", "Calmest"], ["big", "Biggest swing"]], kit.vol, (k) => { kit.vol = k; paintKit(true); }, "Order"), finder()), e.list,
    h("details", {}, h("summary", {}, "How to use volatility"), h("dl", {}, [["What it is", "How hard a price swings. It does not say up or down."], ["Expected volatility", "What option traders on Deribit are paying for, so it looks ahead. 60% a year is about 3% a day."], ["Normal swing", "From a coin's own last 7 days. The price usually stays inside it for the next 24 hours, but not always."],
      ["Wild", "Swings are at least 1.3 times this coin's usual size. Use a wider stop loss and a smaller position."], ["Calm", "Swings are at most 0.7 times the usual size. A calm coin usually stays calm the next day."], ["Fear of a drop", "How much more expected volatility is priced into bets on a fall than bets on a rise. Above zero means traders pay more to protect against a fall."]].map(([a, b]) => [h("dt", {}, a), h("dd", {}, b)])))];
}
function paintVolatility(force) {
  const e = kit.el, o = kit.options, coins = kitCoins();
  if (o && (e.drawn !== o.at || force)) { e.drawn = o.at; paintOptions(o); }
  const rows = coins.map(coinSwing).filter(Boolean);
  if (rows.length < Math.min(10, coins.length)) { kit.key = ""; if (kit.view !== "volatility") e.top.replaceChildren(); return e.list.replaceChildren(h("li", { class: "empty" }, loadingText())); }
  rows.sort((a, b) => (kit.vol === "big" ? b.day - a.day : kit.vol === "calm" ? a.ratio - b.ratio : b.ratio - a.ratio));
  const list = rows.filter((r) => sought(r.s)), key = ["vol", kit.vol, kit.query, kit.open, list.map((r) => r.s + r.state + (r.day * 100).toFixed(1))].join();
  if (!force && key === kit.key) return;
  kit.key = key;
  const t = app.setups?.range, n = (k) => rows.filter((r) => r.state === k).length;
  e.swings.textContent = `${n(1)} wild, ${n(0)} normal and ${n(-1)} calm, compared with each coin's own last 50 days.${t ? ` In ${t.n.toLocaleString("en-US")} past cases, the price stayed inside the normal swing for 24 hours ${whole(t.inside)} of the time.` : ""}`;
  putList(e.list, list.map((r) => coinItem(r.s, "4h", r.state, nameCell(r.s, r.p), h("span", { class: "swing" }, h("strong", { class: "num" }, `±${plain1(r.day)}`), h("span", { class: "small muted num" }, `${round4(r.p * Math.exp(-r.day))} to ${round4(r.p * Math.exp(r.day))}`)),
    h("span", { class: "coin-side small" }, h("strong", { class: r.state > 0 ? "mixed" : "" }, r.state > 0 ? "Wild" : r.state < 0 ? "Calm" : "Normal"), h("span", { class: "muted" }, `${r.ratio.toFixed(1)}x usual`)))), "No coin with that name here.");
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
  const table = h("section", { class: "panel" }, h("h2", {}, "Expected volatility by coin"), h("p", { class: "small muted" }, "A yearly figure from Deribit option prices. Coins without options there are in the list below."), h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Coin", "1 week", "1 month", "3 months", "Fear of drop"].map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, list.map(([s, t]) => { const m = nearest(t, 30); return h("tr", {}, h("td", { class: "sym" }, s), cell(nearest(t, 7)), cell(m), cell(nearest(t, 90)), h("td", {}, m && m.skew !== null ? `${m.skew >= 0 ? "+" : "−"}${Math.abs(m.skew * 100).toFixed(1)}` : "–")); })))));
  const line = terms.map((t) => [t.end, t.iv * 100]), draw = line.length > 2 && chart([{ name: kit.coin, color: "var(--s1)", points: line }], { fmt: (v) => `${v.toFixed(1)}%`, label: `Expected volatility of ${kit.coin} until each date` });
  const first = nearest(terms, 7), last = nearest(terms, 90);
  const shape = first && last ? (first.iv > last.iv * 1.03 ? "The near dates are higher, so traders expect the bigger swings soon." : first.iv < last.iv * 0.97 ? "The near dates are lower, so traders expect a calmer time first." : "Near and far dates are about the same.") : "";
  const year = chart(["BTC", "ETH"].map((s, i) => ({ name: s, color: i ? "var(--s2)" : "var(--s1)", points: o.index[s].year.map((x) => [...x]) })), { fmt: (v) => `${v.toFixed(0)}%`, label: "Volatility index of BTC and ETH over the past year" });
  e.terms.replaceChildren(table, h("div", { class: "two" }, h("section", {}, draw && chartPanel(`${kit.coin} until each date`, shape, button(list.map(([s]) => [s, s]), kit.coin, (s) => { kit.coin = s; paintOptions(o); }, "Coin"), draw, asTable(["Until", "Expected volatility"], terms.map((t) => [when(t.end, { month: "short", day: "numeric", year: "numeric" }), `${(t.iv * 100).toFixed(1)}%`])))),
    h("section", {}, chartPanel("The past year", "Deribit's volatility index. High means traders expect hard swings, up or down.", legend([["BTC", "var(--s1)"], ["ETH", "var(--s2)"]]), year, asTable(["Date", "BTC", "ETH"], o.index.BTC.year.map((x, i) => [when(x[0], { month: "short", day: "numeric" }), `${x[1].toFixed(0)}%`, o.index.ETH.year[i] ? `${o.index.ETH.year[i][1].toFixed(0)}%` : "–"]).filter((_, i) => i % 14 === 0))))));
}

/* ---- The page ---- */
const PAINTERS = { setups: paintSetups, ema: paintEma, pulse: paintPulse, volatility: paintVolatility };
function frameButtons() {
  const b = button(Object.keys(KIT_FRAMES).filter((f) => f !== "1M").map((f) => [f, frameName(f)]), kit.frame, (f) => { kit.frame = kit.chartFrame = f; kit.waiting = 1; kit.detail = null; center(); if (kit.el.tested) kit.el.tested.replaceChildren(); keepKit(); paintKit(true); loadKit(); if (kit.open) loadOpen(kit.open, true); }, "Timeframe");
  b.classList.add("frames");
  return b;
}
function paintKit(force = false) {
  if (!kit.root || !kit.root.isConnected) return;
  kit.painted = Date.now();
  kit.el.problem.hidden = !kit.problem; kit.el.problem.textContent = kit.problem;
  PAINTERS[kit.view](force);
}
/* Called for every message of the live stream. */
function moveKit() {
  if (!kit.root || !kit.root.isConnected || Date.now() - kit.painted < 2000) return;
  paintKit();
  if (kit.open && kit.emaRows?.isConnected) paintEmaRows();
  const c = kit.chart, p = c && c.box.isConnected && kitSeries(c.s, c.frame);
  if (p && p.length === c.lines) c.box.control.update(p);
}
async function loadKit() {
  const run = ++kit.run, view = kit.view, names = kitCoins(), jobs = view === "ema" ? EMA_FRAMES.map((f) => [f, 120]) : [[view === "volatility" ? "4h" : kit.frame, KIT_BARS]];
  let failed = 0, optionsDown = false;
  const options = view === "volatility" && readOptions().then(() => { if (run === kit.run) paintKit(); }).catch(() => { optionsDown = true; if (run === kit.run && !kit.options && kit.root?.isConnected) kit.el.top.replaceChildren(h("p", { class: "note" }, "Could not load the option prices from Deribit. Some networks block it. It will try again by itself.")); });
  for (const [f, n] of jobs) {
    failed += await readKit(f, names, n, (left) => { if (run === kit.run) { kit.waiting = left; if (Date.now() - kit.painted > 700) paintKit(); } });
    if (run !== kit.run) return;
  }
  if (kit.open) loadOpen(kit.open);
  kit.waiting = 0; kit.problem = failed > 5 ? whyNot(`Could not load ${failed} coins from Binance. Some networks block it. It will try again by itself.`) : "";
  paintKit();
  await options;
  return !optionsDown;
}
function openView(v) {
  kit.view = v; kit.waiting = 1; kit.key = ""; kit.open = ""; kit.detail = kit.chart = null; kit.problem = "";
  const { problem, status, body } = kit.el;
  kit.el = { problem, status, body };
  body.replaceChildren(...{ setups: setupsView, ema: emaView, pulse: pulseView, volatility: volatilityView }[v]());
}
function tools(want) {
  const v = KIT_VIEWS.some(([k]) => k === want) ? want : kit.view, e = kit.el = { status: h("p", { class: "small muted", "data-status": true }, "Connecting to live prices…"), problem: h("p", { class: "note", hidden: true }), body: h("div", {}) };
  setTimeout(center);
  kit.root = h("div", { class: "dominance kit" }, h("h1", {}, "Trading tools"), button(KIT_VIEWS, v, (k) => { history.replaceState(null, "", `#/tools/${k}`); openView(k); paintKit(true); loadKit(); }, "Tool"), e.status, e.problem, e.body);
  kit.root.children[1].classList.add("views");
  openView(v);
  setTimeout(() => { paintKit(true); loadKit(); });
  return kit.root;
}
setInterval(() => { if (!document.hidden && app && kit.root && kit.root.isConnected) loadKit(); }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && app && kit.root && kit.root.isConnected) loadKit(); });

/* One line beside a crypto LONG or SHORT. */
async function emaNote(s, way) {
  if (!/^[A-Z0-9]+$/.test(s)) return "";
  await Promise.all(EMA_FRAMES.map((f) => readKit(f, [s], 120)));
  const r = emaSides(s);
  if (!r) return "";
  const n = way > 0 ? r.up : 3 - r.up;
  return `${n === 3 ? "✓ EMA 36 agrees" : n === 0 ? "✕ EMA 36 disagrees" : "EMA 36 is mixed"}: the price is ${way > 0 ? "above" : "below"} it on ${n} of 3 timeframes (1h, 4h, 1D).`;
}
/* The row of numbers at the top of Today. */
function marketStrip() {
  const row = (s) => { const a = app.assets.find((x) => x.symbol === s); return a && a.price !== undefined && h("a", { href: `#/asset/${s}` }, h("span", { class: "small muted" }, a.name), h("strong", { class: "num metric" }, livePrice(a)), h("span", { class: "small" }, liveChange(a, a.change24), h("span", { class: "muted" }, " 24 hr"))); };
  const vol = h("strong", { class: "num metric" }, "–"), note = h("span", { class: "small muted" }, "expected swing, 24 hr");
  get(`${DERIBIT}/get_volatility_index_data?currency=BTC&start_timestamp=${Date.now() - 7200000}&end_timestamp=${Date.now()}&resolution=60`).then((r) => { const v = r.result.data.at(-1)[4]; vol.textContent = `±${plain1(v / 100 / Math.sqrt(YEAR))}`; }).catch(() => { note.textContent = "Not available now"; });
  return h("div", { class: "metrics strip" }, row("BTC"), row("ETH"), app.dominance && h("a", { href: "#/dominance" }, h("span", { class: "small muted" }, "BTC.D"), h("strong", { class: "num metric" }, `${(latestShare().v * 100).toFixed(1)}%`), h("span", { class: "small muted" }, "of the crypto market")), h("a", { href: "#/tools/volatility" }, h("span", { class: "small muted" }, "BTC volatility"), vol, note));
}
