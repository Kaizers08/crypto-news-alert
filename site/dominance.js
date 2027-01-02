"use strict";
/* Bitcoin dominance (BTC.D) and the six-row cheat sheet. tools/study_dominance.py tests the same rules on past candles. */
const COINS = 30, FIRST = 10; // The same 30 altcoins as the study. The first 10 are loaded first, so the page shows quickly.
const LOOK = 14, FAST = 1.5, STILL = 0.5;
/* BTC.D, BTC, altcoins. 2 means fast. */
const SHEET = [[1, 1, -1, "Decrease", "altcoins fall while Bitcoin rises"], [1, -1, -2, "Decrease fast (dump)", "altcoins dump"], [1, 0, 0, "Stable (accumulation phase)", "altcoins stay flat, accumulation phase"],
  [-1, 1, 2, "Increase fast (alt season)", "altcoins rise fast, alt season"], [-1, -1, 0, "Stable", "altcoins hold steady while Bitcoin falls"], [-1, 0, 1, "Increase", "altcoins rise"]];
/* name: Binance candle, how many make one, seconds, candles */
const FRAMES = { "1m": ["1m", 1, 60, 120], "3m": ["3m", 1, 180, 120], "5m": ["5m", 1, 300, 120], "15m": ["15m", 1, 900, 120], "30m": ["30m", 1, 1800, 120], "45m": ["15m", 3, 2700, 120], "1h": ["1h", 1, 3600, 120], "2h": ["2h", 1, 7200, 120],
  "3h": ["1h", 3, 10800, 120], "4h": ["4h", 1, 14400, 120], "1d": ["1d", 1, 86400, 120], "1w": ["1w", 1, 604800, 120], "1M": ["1M", 1, 2592000, 60], day: ["1h", 1, 3600, 240] }; // "day" is for the daily winner and has no button.
const frameName = (f) => ({ "1d": "1D", "1w": "1W", days: "Day by day" })[f] || f;
const dom = { frame: "4h", root: null, saved: new Map(), share: null, shareAt: 0, asked: 0, prices: new Map(), polled: 0, scale: null, moved: 0, box: null, shown: "", works: new Map(), calls: new Map(), strip: [], scanned: 0, tv: "", run: 0, drawn: "" };
try { const f = localStorage.getItem("dominance"); if (FRAMES[f] && f !== "day") dom.frame = f; } catch { /* Starts on 4h. */ }

const sizeOf = (move, usual) => (!usual || Math.abs(move) < STILL * usual ? 0 : (move > 0 ? 1 : -1) * (Math.abs(move) > FAST * usual ? 2 : 1));
function wayOf(v) {
  const m = v.slice(LOOK).map((x, i) => x / v[i] - 1), usual = Math.sqrt(m.reduce((t, x) => t + x * x, 0) / m.length);
  return { move: m.at(-1), way: sizeOf(m.at(-1), usual) };
}
/* btc and alts are market values, oldest first. */
function reading(btc, alts, stable) {
  const share = btc.map((b, i) => b / (b + alts[i] + stable)), d = wayOf(share), b = wayOf(btc), a = wayOf(alts);
  const row = SHEET.findIndex((r) => r[0] === Math.sign(d.way) && r[1] === Math.sign(b.way));
  return { share, d, b, a, row: row < 0 ? null : row };
}
/* Fast rows need a fast move. The other rows need the direction only. */
const fits = (want, got) => (Math.abs(want) === 1 ? Math.sign(got) === want : got === want);

/* The confluence indicator: five checks for the altcoins, 1 is up and -1 is down. The same rules as votes() and verdict() in the study. */
const ABOVE = { "1m": "5m", "3m": "15m", "5m": "15m", "15m": "1h", "30m": "2h", "45m": "3h", "1h": "4h", "2h": "1d", "3h": "1d", "4h": "1d", "1d": "1w", "1w": "1M" }, TREND = 50;
const callOf = (row) => (row === null ? 0 : Math.sign(SHEET[row][2]));
function confluence(r, above) {
  const trend = (v) => { const last = v.slice(-TREND); return Math.sign(v.at(-1) - last.reduce((t, x) => t + x, 0) / last.length); };
  const checks = [callOf(r.row), Math.sign(r.a.way), above ? callOf(above.row) : 0, trend(r.alts), trend(r.btc)], up = checks.filter((x) => x > 0).length, down = checks.filter((x) => x < 0).length;
  const side = Math.max(up, down) >= 4 && Math.min(up, down) === 0 ? (up ? 2 : -2) : Math.abs(up - down) >= 2 ? Math.sign(up - down) : 0;
  return { checks, up, down, side, above: above || null };
}
/* What the cheat sheet said at each candle, from the candles up to that one only. */
function callsOver(r) {
  const at = (v, i) => { const m = []; for (let k = LOOK; k <= i; k++) m.push(v[k] / v[k - LOOK] - 1); return Math.sign(sizeOf(m.at(-1), Math.sqrt(m.reduce((t, x) => t + x * x, 0) / m.length))); };
  return r.ts.map((_, i) => { if (i < LOOK + 20) return null; const d = at(r.share, i), b = at(r.btc, i), row = SHEET.findIndex((x) => x[0] === d && x[1] === b); return callOf(row < 0 ? null : row); });
}

/* Today's BTC.D straight from CoinGecko. The tracker's last number is the reserve. */
async function shareNow() {
  if (Date.now() - dom.asked < 300000) return; // Also after a refusal, so a busy CoinGecko is not asked again and again.
  dom.asked = Date.now();
  try { const v = (await get("https://api.coingecko.com/api/v3/global")).data.market_cap_percentage.btc / 100; if (v > 0.1 && v < 0.95) { dom.share = v; dom.shareAt = Date.now(); } } catch { /* Shown with its age. */ }
}
const latestShare = () => (dom.shareAt / 1000 > app.dominance.at ? { v: dom.share, at: dom.shareAt / 1000 } : { v: app.dominance.share, at: app.dominance.at });

/* Closes of one coin, one per candle. */
function fold(rows, times, step) {
  const by = new Map();
  for (const r of rows) by.set(times > 1 ? Math.floor(r[0] / 1000 / step) * step : r[0] / 1000, +r[4]);
  return by;
}
/* The newest price we know: from the live stream if it is fresh, else from the last request. */
function priceNow(s) { const c = live.coins.get(s); return c && Date.now() - c.at < 60000 ? c.p : dom.prices.get(s); }
/* Candles that started since the last one we have. */
function newer(frame, t) {
  const now = Date.now() / 1000;
  if (frame !== "1M") return Math.floor((now - t) / FRAMES[frame][2]);
  const a = new Date(t * 1000), b = new Date();
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
}
/* Move the last candle to the newest price, or start the next candle. False: too much was missed, so read the candles again. */
function freshen(c, frame) {
  const n = newer(frame, c.ts.at(-1));
  if (n > 1 || (n === 1 && (frame === "1M" || Date.now() - c.seen > 150000))) return false;
  if (n === 1) c.ts.push(c.ts.at(-1) + FRAMES[frame][2]), c.ts.shift();
  for (const [s, v] of c.series) { const p = priceNow(s) || v.at(-1); if (n === 1) { v.push(p); v.shift(); } else v[v.length - 1] = p; }
  c.seen = Date.now();
  return true;
}
async function closes(frame) {
  const [interval, times, step, n] = FRAMES[frame], old = dom.saved.get(frame), size = app.dominance, names = ["BTC", ...size.coins.slice(0, COINS).map(([s]) => s)];
  if (old && old.series && Date.now() - old.full < Math.max(600000, Math.min(step, 3600) * 1000)) { // One small request instead of sixty.
    if (Date.now() - dom.polled > 50000) {
      dom.polled = Date.now();
      try { for (const r of await get(`${REST}/ticker/price?symbols=${encodeURIComponent(JSON.stringify([...old.series.keys()].map((s) => `${s}USDT`)))}`)) dom.prices.set(r.symbol.slice(0, -4), +r.price); } catch { old.full = 0; /* A coin was removed: read everything again next time. */ }
    }
    if (freshen(old, frame)) return old;
  }
  if (old && old.asking) return old.asking;
  const entry = {}, start = Math.floor(Date.now() / 1000 / step) * step - (n - 1) * step;
  entry.asking = (async () => {
    const read = async (list) => { const found = new Map(), queue = [...list]; await Promise.all(Array.from({ length: 12 }, async () => { for (let s; (s = queue.shift());) try { found.set(s, fold(await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=${interval}&limit=${n * times}${times > 1 ? `&startTime=${start * 1000}` : ""}`), times, step)); } catch { /* Left out below. */ } })); return found; };
    const add = (found, ts, series) => { for (const [s, by] of found) {
      const v = ts.map((t) => by.get(t));
      if (v.at(-1) === undefined) v[v.length - 1] = priceNow(s) || v.at(-2); // The newest candle can open a moment later.
      if (v.every((x) => x > 0)) { series.set(s, v); dom.prices.set(s, v.at(-1)); }
    } };
    const found = await read(names.slice(0, FIRST + 1));
    if (!found.has("BTC")) throw new Error("no BTC candles");
    const ts = [...found.get("BTC").keys()].slice(-n), series = new Map();
    add(found, ts, series);
    if (ts.length < 3 * LOOK || series.size < 4) throw new Error("too few candles");
    entry.rest = read(names.slice(FIRST + 1)).then((more) => add(more, entry.ts, entry.series));
    return Object.assign(entry, { ts, series, full: Date.now(), seen: Date.now() });
  })().finally(() => { entry.asking = null; if (!entry.series) old ? dom.saved.set(frame, old) : dom.saved.delete(frame); });
  dom.saved.set(frame, { ...old, asking: entry.asking });
  const done = await entry.asking;
  dom.saved.set(frame, done);
  return done;
}
/* The altcoins are scaled so that BTC.D was the published number when it was published. After that it moves with the prices.
   Coins without candles are taken to move like the rest. */
function altsNow() {
  const size = app.dominance, { v: share, at } = latestShare(), coins = size.coins.slice(0, COINS).filter(([s]) => priceNow(s)), sum = coins.reduce((t, [s, u]) => t + u * priceNow(s), 0), btc = size.btc * priceNow("BTC");
  if (!dom.scale || dom.scale.at !== at || dom.scale.n !== coins.length) dom.scale = { at, n: coins.length, k: (btc / share - btc - size.stable) / sum };
  return dom.scale.k * sum;
}
function work(c, frame) {
  const size = app.dominance, btc = c.series.get("BTC").map((p) => p * size.btc), units = size.coins.filter(([s]) => c.series.has(s)).map(([s, u]) => [u, c.series.get(s)]), sum = c.ts.map((_, i) => units.reduce((t, [u, v]) => t + u * v[i], 0));
  const now = altsNow(), alts = sum.map((x) => (now * x) / sum.at(-1));
  if (!(now > 0)) throw new Error("sizes do not add up");
  return { ...reading(btc, alts, size.stable), btc, alts, ts: c.ts, frame };
}
async function dominanceNow(frame) {
  if (!app.dominance) throw new Error("no sizes yet");
  return work(await closes(frame), frame);
}
/* The reading of the longer timeframe, from candles that are already loaded. */
function aboveNow(frame) {
  const f = ABOVE[frame], c = f && dom.saved.get(f);
  if (!c || !c.series) return null;
  freshen(c, f);
  return work(c, f);
}
/* The largest coins are followed live. They hold nearly all of the altcoin value; the small ones are read once a minute. */
const dominanceCoins = () => (app.dominance ? ["BTC", ...app.dominance.coins.slice(0, 20).map(([s]) => s)] : []);

/* A small note beside each crypto LONG or SHORT. It never changes the decision. */
const helper = (a, d) => (d.direction && a.class === "crypto" && a.price ? h("span", { class: "sig-why wide small helper", "data-helper": a.symbol, "data-way": d.direction, "data-at": a.price, hidden: true }) : null);
function agreeText(c, way) {
  const n = way > 0 ? c.up : c.down, want = Math.sign(c.side);
  return !want ? "BTC.D confluence is mixed (4h)." : `${want === way ? "✓ BTC.D confluence agrees" : "✕ BTC.D confluence disagrees"}: ${n} of 5 checks (4h).`;
}
async function fillHelpers() {
  const list = [...document.querySelectorAll("#view [data-helper]")];
  if (!list.length) return;
  const put = (el, k, text) => { if (!text) return; let line = el.querySelector(`[data-k=${k}]`); if (!line) el.append(line = h("span", { "data-k": k })); line.textContent = text; el.hidden = false; };
  await Promise.all([
    (async () => { const alts = list.filter((el) => el.dataset.helper !== "BTC"); if (!alts.length || !app.dominance) return; const [r, above] = await Promise.all([dominanceNow("4h"), dominanceNow(ABOVE["4h"])]), c = confluence(r, above); for (const el of alts) put(el, "btcd", agreeText(c, +el.dataset.way)); })().catch(() => {}),
    ...list.map(async (el) => { try { put(el, "ema", await emaNote(el.dataset.helper, +el.dataset.way)); } catch { /* No line. */ } }),
    (async () => { const rows = await funding(); await Promise.all(list.map(async (el) => { const r = futureOf(rows, el.dataset.helper, +el.dataset.at); if (r && crowdSide(r.rate)) put(el, "crowd", `⚠ ${crowdText(r.rate, await growth(r.symbol))}`); })); })().catch(() => {}),
  ]);
}

const wayText = (w, fast) => h("span", { class: w > 0 ? "up" : w < 0 ? "down" : "muted" }, `${w > 0 ? "▲ Increases" : w < 0 ? "▼ Decreases" : "■ Stable"}${fast && Math.abs(w) === 2 ? " fast" : ""}`);
const studyOf = (frame) => (app.dominance.study && app.dominance.study.frames[frame]) || null;
/* For each day, the row that was right for the most hours: BTC.D, BTC and the altcoins all did what it says. Less than a quarter of the day is not a signal. */
const ENOUGH = 0.25;
function daily(r, today = new Date()) {
  const ways = (v) => { const m = v.slice(LOOK).map((x, i) => x / v[i] - 1), usual = Math.sqrt(m.reduce((t, x) => t + x * x, 0) / m.length); return m.map((x) => sizeOf(x, usual)); };
  const d = ways(r.share), b = ways(r.btc), a = ways(r.alts), days = new Map();
  d.forEach((w, i) => {
    const key = new Date(r.ts[i + LOOK] * 1000).toDateString(), day = days.get(key) || { t: r.ts[i + LOOK], hours: 0, wins: SHEET.map(() => 0), seen: SHEET.map(() => 0), now: null, from: i + LOOK };
    const row = SHEET.findIndex((x) => x[0] === Math.sign(w) && x[1] === Math.sign(b[i])), ok = row >= 0 && fits(SHEET[row][2], a[i]);
    day.hours++; day.to = i + LOOK; if (row >= 0) day.seen[row]++; if (ok) day.wins[row]++;
    day.now = ok ? row : null;
    days.set(key, day);
  });
  const list = [...days].map(([key, x]) => { const most = Math.max(...x.wins); return { ...x, today: key === today.toDateString(), best: most && most >= x.hours * ENOUGH ? (x.now !== null && x.wins[x.now] === most ? x.now : x.wins.indexOf(most)) : null, most, active: Math.max(...x.seen) ? x.seen.indexOf(Math.max(...x.seen)) : null, btc: r.btc[x.to] / r.btc[Math.max(0, x.from - 1)] - 1, alts: r.alts[x.to] / r.alts[Math.max(0, x.from - 1)] - 1 }; });
  return { today: list.find((x) => x.today) || null, past: list.filter((x) => !x.today && x.hours >= 20).slice(-7).reverse() };
}
const hoursText = (n, all) => `${n} of ${all} hour${all === 1 ? "" : "s"}`;
const rowName = (i) => h("span", { class: "row-name" }, `BTC.D ${arrow(SHEET[i][0])}  BTC ${arrow(SHEET[i][1])}  `, h("strong", {}, `Altcoins ${SHEET[i][3].toLowerCase()}`));
const arrow = (w) => (w > 0 ? "▲" : w < 0 ? "▼" : "■");
/* The row for this moment. When BTC.D barely moves, its small move decides, and the page says so. */
function rowNow(r) {
  const d = Math.sign(r.d.way) || Math.sign(r.d.move) || 1, i = SHEET.findIndex((x) => x[0] === d && x[1] === Math.sign(r.b.way));
  return { i, works: r.d.way !== 0 && fits(SHEET[i][2], r.a.way), weak: r.d.way === 0 };
}
const doing = (a) => (a === 0 ? "flat" : `${a > 0 ? "rising" : "falling"}${Math.abs(a) === 2 ? " fast" : ""}`);
function sheet(r) {
  const now = rowNow(r), name = frameName(r.frame);
  const also = (i) => [...dom.works].filter(([f, x]) => x.i === i && x.works && f !== r.frame).map(([f]) => frameName(f));
  return h("table", { class: "sheet" }, h("thead", {}, h("tr", {}, ["If BTC.D", "and BTC", "then altcoins"].map((t) => h("th", { scope: "col" }, t)))), h("tbody", {}, SHEET.map(([x, b, a, text], i) =>
    h("tr", { class: i !== now.i ? null : now.works ? "win" : "miss" }, h("td", {}, wayText(x)), h("td", {}, wayText(b)), h("td", {}, h("strong", { class: a > 0 ? "up" : a < 0 ? "down" : "muted" }, `${arrow(a)} ${text}`),
      i === now.i && h("span", { class: "tags" }, h("span", { class: `badge ${now.works ? "green" : "amber"}` }, now.works ? `✓ WORKING NOW, ${name}` : now.weak ? `CLOSEST NOW, ${name}` : `✕ NOT WORKING NOW, ${name}`), h("span", { class: "small" }, `Altcoins are ${doing(r.a.way)}.${now.weak ? " BTC.D is barely moving." : ""}`)),
      also(i).length > 0 && h("span", { class: "tags" }, h("span", { class: "badge green" }, `✓ WORKING ON ${also(i).join(", ")}`)))))));
}
const eachDay = (d) => { const all = d ? [d.today, ...d.past].filter(Boolean) : []; return all.length ? [h("h2", {}, "Which row worked each day"), h("ul", { class: "lines days" }, all.map((x) => h("li", {}, h("span", { class: "muted" }, x.today ? "Today" : when(x.t, { weekday: "short", month: "short", day: "numeric" })), x.best === null ? h("span", { class: "muted" }, x.today ? "None so far" : "None") : rowName(x.best), h("span", { class: "num small muted" }, x.best === null ? "" : hoursText(x.most, x.hours))))), h("p", { class: "small muted" }, "The row that was right for the most hours, if that was at least a quarter of the day.")] : []; };
/* What the prices are doing now, in words a trader uses. It describes; it does not predict. */
function ahead(r) {
  const a = Math.sign(r.a.way), b = Math.sign(r.b.way), d = Math.sign(r.d.way), way = a || b;
  if (!way) return `Small moves on ${frameName(r.frame)}. Fees can eat most of a trade here.`;
  if (a && b && a !== b) return a > 0 ? "Altcoin longs and BTC shorts are ahead." : "BTC longs and altcoin shorts are ahead.";
  const side = way > 0 ? "longs" : "shorts", better = d * way > 0 ? ["BTC", "altcoin"] : ["altcoin", "BTC"];
  return d ? `${side[0].toUpperCase()}${side.slice(1)} are ahead. ${better[0] === "BTC" ? "BTC" : "Altcoin"} ${side} are doing better than ${better[1]} ${side}.` : `${side[0].toUpperCase()}${side.slice(1)} are ahead, with BTC and altcoins about equal.`;
}
const SIDES = { "2": ["up", "▲ BULLISH"], "1": ["up", "▲ LEANS BULLISH"], "0": ["mixed", "◆ MIXED"], "-1": ["down", "▼ LEANS BEARISH"], "-2": ["down", "▼ BEARISH"] };
const saysRow = (row) => (row === null ? "BTC.D is barely moving, so no row fits" : `BTC.D ${arrow(SHEET[row][0])} and BTC ${arrow(SHEET[row][1])}: altcoins ${SHEET[row][3].toLowerCase()}`);
/* How often this result came true before. The test decides the words, also when the answer is "no better than chance". */
function testedText(c, frame) {
  const s = studyOf(frame), key = { "2": "up", "1": "lean_up", "-1": "lean_down", "-2": "down" }[c.side], x = key && s && s.confluence && s.confluence[key], name = frameName(frame);
  if (!c.side) return "The checks do not agree, so there is no side to follow right now.";
  if (!x || x.n < 30) return `Not proven: there are too few past cases like this on ${name}.`;
  const gap = (x.rate - x.usual) / Math.sqrt((x.usual * (1 - x.usual)) / x.n);
  return `Past test on ${name}: after this result, altcoins ${c.side > 0 ? "rose" : "fell"} over the next ${LOOK} candles in ${whole(x.rate)} of ${x.n} cases. At any time it is ${whole(x.usual)}. ${gap >= 2 ? "That is better than usual, but it can still lose." : gap > 0 ? "The difference is small enough to be luck." : "That is no better than usual."}`;
}
function nowText(r, c) {
  const name = frameName(r.frame), up = ABOVE[r.frame], [tone, title] = SIDES[c.side];
  const rows = [["Cheat sheet", saysRow(r.row)], ["Altcoins now", `They are ${doing(r.a.way)}`], up ? [`Cheat sheet on ${frameName(up)}`, c.above ? saysRow(c.above.row) : "Loading…"] : ["Longer timeframe", "There is none above 1M"],
    ["Altcoin trend", `${c.checks[3] > 0 ? "Above" : "Below"} the average of the last ${TREND} candles`], ["BTC trend", `${c.checks[4] > 0 ? "Above" : "Below"} the average of the last ${TREND} candles`]];
  return [h("div", {}, h("p", { class: "small muted" }, `Altcoin confluence on ${name}`), h("p", { class: `answer ${tone}` }, title), h("p", { class: "leader" }, `${c.up} of 5 checks point up, ${c.down} point down.`), h("p", {}, `${leader(r)} ${ahead(r)}`),
    h("p", { class: "small muted" }, `${testedText(c, r.frame)} Check the coin's own LONG or SHORT, and set your stop loss before you enter.`)),
    h("ul", { class: "lines checks" }, rows.map(([t, text], i) => h("li", {}, h("span", {}, h("strong", {}, t), h("span", { class: "small muted" }, text)), h("span", { class: c.checks[i] > 0 ? "up" : c.checks[i] < 0 ? "down" : "muted" }, c.checks[i] > 0 ? "▲ Up" : c.checks[i] < 0 ? "▼ Down" : "– None"))))];
}
/* The same indicator on the main timeframes, side by side. */
const scanText = () => SCAN.map((f) => { const c = dom.calls.get(f), way = c ? Math.sign(c.side) : 0; return h("div", {}, h("span", { class: "small muted" }, frameName(f)), h("strong", { class: !c ? "muted" : way > 0 ? "up" : way < 0 ? "down" : "mixed" }, !c ? "…" : way > 0 ? "▲ Bullish" : way < 0 ? "▼ Bearish" : "◆ Mixed"), h("span", { class: "small num" }, c ? `${c.up} up, ${c.down} down` : "")); });
/* TradingView's own chart. The app can show it but is not allowed to read its numbers. */
const TV = { "1m": "1", "3m": "3", "5m": "5", "15m": "15", "30m": "30", "45m": "45", "1h": "60", "2h": "120", "3h": "180", "4h": "240", "8h": "480", "1d": "D", "1w": "W", "1M": "M" };
function tradingView() {
  if (dom.el.tv.hidden) return; // Loaded only when it is opened.
  const dark = document.documentElement.dataset.theme === "dark", set = { symbol: "CRYPTOCAP:BTC.D", interval: TV[dom.frame], theme: dark ? "dark" : "light", style: "1", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, locale: "en", width: "100%", height: "100%", hide_top_toolbar: true, hide_side_toolbar: true, allow_symbol_change: false, save_image: false };
  dom.el.tv.replaceChildren(h("iframe", { title: `BTC.D on TradingView, ${frameName(dom.frame)}`, src: `https://www.tradingview-widget.com/embed-widget/advanced-chart/?locale=en#${encodeURIComponent(JSON.stringify(set))}`, referrerpolicy: "origin", loading: "lazy", sandbox: "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" }));
}
new MutationObserver(() => { if (dom.root && dom.root.isConnected) tradingView(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
/* The long test, for those who want the numbers. */
function tested(frame) {
  const s = studyOf(frame), min = app.dominance.study ? app.dominance.study.min : 30, name = frameName(frame);
  return s ? [h("p", { class: "small" }, `How often each row came true in the next 14 candles of ${name}, and how often that happens at any time. ${s.strongest === null ? `No row has proven strong on ${name}.` : s.rows[s.strongest].z < 2 ? "Even the best lead here is small enough to be luck." : ""}`),
    h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Row", "Came true", "Usual", "Cases"].map((t) => h("th", { scope: "col" }, t)))), h("tbody", {}, s.rows.map((p, i) => h("tr", {}, h("td", {}, rowName(i), s.strongest === i && " ★"), h("td", {}, p.n < min ? "Too few" : whole(p.rate)), h("td", {}, p.n < min ? "–" : whole(p.usual)), h("td", {}, p.n))))))] : [h("p", { class: "small muted" }, "Not tested yet.")];
}
/* The chart in one line: BTC.D rises when Bitcoin does better than the altcoins. */
function leader(r) {
  const name = frameName(r.frame), s = Math.sign(r.d.way);
  return s > 0 ? `Bitcoin is stronger than altcoins on ${name}.` : s < 0 ? `Altcoins are stronger than Bitcoin on ${name}.` : `Bitcoin and altcoins are about equal on ${name}.`;
}
const SCAN = ["15m", "1h", "4h", "1d"];
const LINES = [["BTC.D", "var(--s1)"], ["BTC", "var(--s2)"], ["Altcoins", "var(--s3)"]];
/* Works out the main timeframes again from the live prices. */
function scanNow() {
  dom.scanned = Date.now();
  for (const f of SCAN) { const c = dom.saved.get(f), above = aboveNow(f); if (c && c.series && above) { freshen(c, f); const x = work(c, f); dom.calls.set(f, confluence(x, above)); if (dom.works.has(f)) dom.works.set(f, rowNow(x)); } }
}
/* Everything that follows the price: the number, the three moves and the lines. */
function paintLive(r) {
  const e = dom.el, name = frameName(r.frame), last = r.ts.length - 1, at = r.ts.map((_, i) => (i === last ? Date.now() / 1000 : r.ts[i + 1])), lines = [r.share, r.btc, r.alts].map((v) => v.map((x, i) => [at[i], x / v[0] - 1]));
  const points = (r.share[last] - r.share[last - LOOK]) * 100;
  e.stats.replaceChildren(...[["BTC.D", r.d, `${points < 0 ? "−" : "+"}${Math.abs(points).toFixed(2)} points`], ["BTC", r.b, pct(r.b.move, 2)], ["Altcoins", r.a, pct(r.a.move, 2)]].map(([t, x, v]) => h("div", {}, h("span", { class: "small muted" }, t), wayText(x.way, true), h("span", { class: "num" }, v))));
  e.over.textContent = `Change over the last ${LOOK} candles of ${name}. Stable means less than half of the usual move.`;
  if (Date.now() - dom.scanned > 3000) scanNow();
  const now = rowNow(r), c = confluence(r, aboveNow(r.frame));
  if (SCAN.includes(r.frame) && c.above) dom.calls.set(r.frame, c);
  const key = [r.frame, now.i, now.works, now.weak, r.row, r.a.way, r.b.way, r.d.way, c.checks, c.above ? c.above.row : "", Boolean(c.above), [...dom.works].map(([f, x]) => `${f}${x.i}${x.works}`), [...dom.calls].map(([f, x]) => `${f}${x.up}${x.down}`)].join();
  dom.over = callsOver(r);
  dom.strip = dom.over.map((v, i) => ({ v, from: at[i - 1], to: at[i] })).filter((x) => x.v !== null);
  if (key !== dom.shown) { dom.shown = key; e.verdict.replaceChildren(...nowText(r, c)); e.scan.replaceChildren(...scanText()); e.sheet.replaceChildren(sheet(r)); } // Only on a change, so the blinking stays smooth.
  if (dom.drawn === r.frame && dom.box) return dom.box.control.update(lines);
  dom.drawn = r.frame;
  const digits = r.frame.endsWith("m") ? 2 : 1;
  dom.box = chart(LINES.map(([n, color], i) => ({ name: n, color, points: lines[i] })), { fmt: (v) => pct(v, digits), zero: true, strip: () => dom.strip, label: `BTC.D, BTC and altcoins, change on ${name} candles` });
  e.charts.replaceChildren(chartPanel(`Compare BTC.D, BTC and altcoins, ${name}`, "All lines start at 0%. When BTC.D rises, Bitcoin is doing better than the altcoins. The bar at the bottom is the cheat sheet at that time: green for altcoins up, red for down, gray for neither.", legend(LINES), dom.box, e.table = h("div", {}), null, tvGo("CRYPTOCAP:BTC.D", "BTC.D", r.frame)));
}
function paintTable(r) {
  if (dom.el.table.querySelector("details[open]")) return;
  const last = r.ts.length - 1, long = FRAMES[r.frame][2] >= 86400, day = (i) => when(i === last ? Date.now() / 1000 : r.ts[i + 1], long ? { year: "numeric", month: "short", day: "numeric" } : undefined);
  dom.el.table.replaceChildren(asTable(["Time", "BTC.D", "BTC", "Altcoins", "Cheat sheet"], r.ts.map((_, i) => i).filter((i) => (last - i) % 6 === 0).map((i) => [day(i), pct(r.share[i] / r.share[0] - 1), pct(r.btc[i] / r.btc[0] - 1), pct(r.alts[i] / r.alts[0] - 1), dom.over[i] > 0 ? "▲ Up" : dom.over[i] < 0 ? "▼ Down" : "–"])));
}
/* Called for every message of the live stream. */
function moveDominance() {
  const c = dom.saved.get(dom.frame);
  if (!dom.root || !dom.root.isConnected || !c || !c.series || dom.drawn !== dom.frame || Date.now() - dom.moved < 450) return;
  dom.moved = Date.now();
  if (freshen(c, dom.frame)) paintLive(work(c, dom.frame)); else paintDominance();
}
async function paintDominance() {
  const e = dom.el, frame = dom.frame, run = ++dom.run;
  if (!app.dominance) return e.problem.replaceChildren(h("p", { class: "note" }, "The BTC.D data is not ready yet. It comes with the next update, in about 15 minutes."));
  let r, d = null;
  shareNow(); // Not waited for: the tracker's number is good enough to start with.
  try { r = await dominanceNow(frame); } catch {
    if (run === dom.run && dom.root.isConnected) { e.problem.replaceChildren(h("p", { class: "note" }, whyNot("Could not load the candles. Some networks block Binance. It will try again by itself."))); if (dom.drawn !== frame) { dom.drawn = ""; dom.shown = ""; for (const k of ["stats", "charts", "sheet", "verdict", "scan"]) e[k].replaceChildren(); e.over.textContent = ""; } }
    return;
  }
  if (run !== dom.run || !dom.root.isConnected) return;
  e.problem.replaceChildren();
  paintLive(r); paintTable(r);
  if (!e.tv.hidden && (dom.tv !== frame || !e.tv.firstChild)) { dom.tv = frame; tradingView(); } // After our own chart, because it is heavy.
  e.tested.replaceChildren(...tested(frame));
  /* The other main timeframes come after the chart is on screen. This also makes switching quick. */
  for (const f of new Set([frame, ABOVE[frame], ...SCAN, ...SCAN.map((x) => ABOVE[x])].filter(Boolean))) {
    try { const c = await closes(f); await c.rest; if (SCAN.includes(f)) dom.works.set(f, rowNow(work(c, f))); } catch { dom.works.delete(f); dom.calls.delete(f); }
    scanNow();
    if (run !== dom.run || !dom.root.isConnected) return;
    if (dom.saved.get(frame)?.series) paintLive(work(dom.saved.get(frame), frame));
  }
  d = await closes("day").then(async (c) => { await c.rest; return daily(work(c, "day")); }).catch(() => null);
  if (run !== dom.run || !dom.root.isConnected) return;
  e.days.replaceChildren(...eachDay(d));
}
async function paintCrowd() { const kids = await crowdPanel(); if (dom.root.isConnected) dom.el.crowd.replaceChildren(...kids); }
/* The tab can show Bitcoin itself instead of BTC.D: a page like TOTAL3, with its chart, your drawings and a choice of strategies (total3.js). The choice is kept in this browser, and the timeframe stays the same. */
try { dom.show = localStorage.getItem("dominanceShow") === "btc" ? "btc" : "btcd"; } catch { dom.show = "btcd"; }
const dominancePick = () => dropdown([["btcd", "BTC.D"], ["btc", "BTC"]], dom.show, async (k) => {
  if (k === "btc") { if (PLAY_FRAMES.includes(dom.frame)) { kit.playFrame = dom.frame; keepKit(); } } else if (FRAMES[kit.frame]) { dom.frame = kit.frame; try { localStorage.setItem("dominance", dom.frame); } catch { /* Lasts until the app is closed. */ } }
  dom.show = k;
  try { localStorage.setItem("dominanceShow", k); } catch { /* Lasts until the app is closed. */ }
  await render();
  document.querySelector('#view select[aria-label="Show"]')?.focus({ preventScroll: true });
}, "Show", "dominance-show");
function dominance() {
  if (dom.show === "btc") return tools("btc");
  const e = dom.el = { tv: h("div", { class: "tv", id: "tv", hidden: true }), tvButton: h("button", { type: "button", class: "more", "aria-expanded": "false", "aria-controls": "tv", onclick: () => {
    const open = e.tv.hidden;
    e.tv.hidden = !open;
    e.tvButton.setAttribute("aria-expanded", String(open));
    e.tvButton.textContent = open ? "Hide TradingView chart" : "Show BTC.D chart from TradingView";
    if (open) tradingView(); else e.tv.replaceChildren();
  } }, "Show BTC.D chart from TradingView"), problem: h("div", { role: "status" }), stats: h("div", { class: "trio" }), over: h("p", { class: "small muted" }), scan: h("div", { class: "trio scan" }), verdict: h("section", { class: "panel confluence" }, h("p", { class: "muted" }, "Loading…")), sheet: h("div", {}), days: h("div", {}), tested: h("div", {}), charts: h("div", {}), status: h("p", { class: "small muted", "data-status": true }, "Connecting to live prices…"), crowd: h("section", {}, h("h2", {}, "Crowded coins"), h("p", { class: "muted" }, "Loading…")) };
  dom.drawn = dom.shown = ""; dom.box = null;
  const pickers = h("div", { class: "picks frame-bar" }, dominancePick(), framePicker(Object.keys(FRAMES).filter((f) => f !== "day"), () => dom.frame, (f) => { dom.frame = f; try { localStorage.setItem("dominance", f); } catch { /* Lasts until the app is closed. */ } paintDominance(); }));
  dom.root = h("div", { class: "dominance" }, h("h1", {}, "Bitcoin dominance (BTC.D)"), h("p", { class: "about muted" }, "Is money moving to Bitcoin or to the altcoins?"), pickers, e.status, e.problem, e.verdict, h("div", { class: "pair-grid" }, h("section", {}, h("h2", {}, "Confluence on the main timeframes"), e.scan), h("section", {}, h("h2", {}, "What is moving"), e.stats, e.over)), h("h2", {}, "Cheat sheet"), e.sheet,
    e.charts, e.tvButton, e.tv, sect("btcd-crowd", "Crowded coins", e.crowd), sect("btcd-days", "Which row worked each day", e.days),
    sect("btcd-tests", "Past test results", e.tested),
    sect("btcd-source", "Where the numbers come from", h("p", { class: "small muted" }, "The BTC.D chart comes straight from TradingView. TradingView does not let apps read its numbers, so the words, the cheat sheet and the comparison chart use live Binance prices with coin sizes from CoinGecko. The direction is nearly always the same, but the BTC.D percentage differs because each site counts different coins.")));
  setTimeout(() => paintDominance().finally(paintCrowd));
  return dom.root;
}
setInterval(() => { if (!document.hidden && dom.root && dom.root.isConnected && app) { paintDominance(); if (Date.now() - crowd.at > 300000) paintCrowd(); } }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && dom.root && dom.root.isConnected && app) paintDominance(); });
