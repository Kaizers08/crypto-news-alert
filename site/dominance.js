"use strict";
/* Bitcoin dominance (BTC.D) and the six-row cheat sheet. tools/study_dominance.py tests the same rules on past candles. */
const LOOK = 14, FAST = 1.5, STILL = 0.5;
/* BTC.D, BTC, altcoins. 2 means fast. */
const SHEET = [[1, 1, -1, "Decrease", "altcoins fall while Bitcoin rises"], [1, -1, -2, "Decrease fast (dump)", "altcoins dump"], [1, 0, 0, "Stable (accumulation phase)", "altcoins stay flat, accumulation phase"],
  [-1, 1, 2, "Increase fast (alt season)", "altcoins rise fast, alt season"], [-1, -1, 0, "Stable", "altcoins hold steady while Bitcoin falls"], [-1, 0, 1, "Increase", "altcoins rise"]];
/* name: Binance candle, how many make one, seconds, candles */
const FRAMES = { "1m": ["1m", 1, 60, 120], "3m": ["3m", 1, 180, 120], "5m": ["5m", 1, 300, 120], "15m": ["15m", 1, 900, 120], "30m": ["30m", 1, 1800, 120], "45m": ["15m", 3, 2700, 120], "1h": ["1h", 1, 3600, 120], "2h": ["2h", 1, 7200, 120],
  "3h": ["1h", 3, 10800, 120], "4h": ["4h", 1, 14400, 120], "1d": ["1d", 1, 86400, 120], "1w": ["1w", 1, 604800, 120], "1M": ["1M", 1, 2592000, 60], day: ["1h", 1, 3600, 240] }; // "day" is for the daily winner and has no button.
const frameName = (f) => ({ "1d": "1D", "1w": "1W" })[f] || f;
const dom = { frame: "4h", root: null, saved: new Map(), share: null, shareAt: 0, asked: 0, prices: new Map(), polled: 0, scale: null, moved: 0, box: null, run: 0, drawn: "" };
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
  const [interval, times, step, n] = FRAMES[frame], old = dom.saved.get(frame), size = app.dominance, names = ["BTC", ...size.coins.map(([s]) => s)];
  if (old && old.series && Date.now() - old.full < Math.max(600000, Math.min(step, 3600) * 1000)) { // One small request instead of sixty.
    if (Date.now() - dom.polled > 50000) {
      dom.polled = Date.now();
      try { for (const r of await get(`${REST}/ticker/price?symbols=${encodeURIComponent(JSON.stringify([...old.series.keys()].map((s) => `${s}USDT`)))}`)) dom.prices.set(r.symbol.slice(0, -4), +r.price); } catch { old.full = 0; /* A coin was removed: read everything again next time. */ }
    }
    if (freshen(old, frame)) return old;
  }
  if (old && old.asking) return old.asking;
  const entry = {}, queue = [...names], found = new Map(), start = Math.floor(Date.now() / 1000 / step) * step - (n - 1) * step;
  entry.asking = (async () => {
    await Promise.all(Array.from({ length: 16 }, async () => { for (let s; (s = queue.shift());) try { found.set(s, fold(await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=${interval}&limit=${n * times}${times > 1 ? `&startTime=${start * 1000}` : ""}`), times, step)); } catch { /* Left out below. */ } }));
    if (!found.has("BTC")) throw new Error("no BTC candles");
    const ts = [...found.get("BTC").keys()].slice(-n), series = new Map();
    for (const [s, by] of found) {
      const v = ts.map((t) => by.get(t));
      if (v.at(-1) === undefined) v[v.length - 1] = v.at(-2); // The newest candle can open a moment later.
      if (v.every((x) => x > 0)) { series.set(s, v); dom.prices.set(s, v.at(-1)); }
    }
    if (ts.length < 3 * LOOK || series.size < 4) throw new Error("too few candles");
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
  const size = app.dominance, { v: share, at } = latestShare(), sum = size.coins.reduce((t, [s, u]) => t + u * (priceNow(s) || 0), 0), btc = size.btc * priceNow("BTC");
  if (!dom.scale || dom.scale.at !== at) dom.scale = { at, k: (btc / share - btc - size.stable) / sum };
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
/* The largest coins are followed live. They hold nearly all of the altcoin value; the small ones are read once a minute. */
const dominanceCoins = () => (app.dominance ? ["BTC", ...app.dominance.coins.slice(0, 20).map(([s]) => s)] : []);

/* A small note beside each crypto LONG or SHORT. It never changes the decision. */
const helper = (a, d) => (d.direction && a.class === "crypto" && a.price ? h("span", { class: "sig-why wide small helper", "data-helper": a.symbol, "data-way": d.direction, "data-at": a.price, hidden: true }) : null);
function agreeText(row, way) {
  const want = row === null ? 0 : Math.sign(SHEET[row][2]);
  return !want ? "BTC dominance is neutral (4h)." : want === way ? "✓ BTC dominance agrees (4h)." : "✕ BTC dominance disagrees (4h).";
}
async function fillHelpers() {
  const list = [...document.querySelectorAll("#view [data-helper]")];
  if (!list.length) return;
  const put = (el, k, text) => { if (!text) return; let line = el.querySelector(`[data-k=${k}]`); if (!line) el.append(line = h("span", { "data-k": k })); line.textContent = text; el.hidden = false; };
  await Promise.all([
    (async () => { const alts = list.filter((el) => el.dataset.helper !== "BTC"); if (!alts.length || !app.dominance) return; const { row } = await dominanceNow("4h"); for (const el of alts) put(el, "btcd", agreeText(row, +el.dataset.way)); })().catch(() => {}),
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
function sheet(r, d) {
  const t = d && d.today, win = t ? t.best : null, off = t && win === null ? t.active : null;
  return h("table", { class: "sheet" }, h("thead", {}, h("tr", {}, ["If BTC.D", "and BTC", "then altcoins"].map((t) => h("th", { scope: "col" }, t)))), h("tbody", {}, SHEET.map(([x, b, a, text], i) =>
    h("tr", { class: i === win ? "win" : i === off ? "off" : null }, h("td", {}, wayText(x)), h("td", {}, wayText(b)), h("td", {}, h("strong", { class: a > 0 ? "up" : a < 0 ? "down" : "muted" }, `${arrow(a)} ${text}`),
      i === win && h("span", { class: "tags" }, h("span", { class: "badge green" }, "✓ WORKING TODAY"), h("span", { class: "small" }, hoursText(t.most, t.hours))),
      i === off && h("span", { class: "tags" }, h("span", { class: "badge" }, "✕ NOT WORKING TODAY")))))));
}
/* One clear answer. WAIT unless a row worked for enough of today and is still right now. */
function answer(d) {
  const t = d && d.today;
  return t && t.best !== null && t.now === t.best ? ["ALTCOINS FLAT", "ALTCOINS UP", "ALTCOINS DOWN"][Math.sign(SHEET[t.best][2]) + (SHEET[t.best][2] < 0 ? 3 : 0)] : "WAIT";
}
function todayText(d) {
  const t = d && d.today, word = answer(d), so = t && `Today so far: BTC ${pct(t.btc)}, altcoins ${pct(t.alts)}.`;
  const why = !d ? "We could not check today. It will try again by itself." : !t ? "The day has just started." : t.best === null ? "No clear signal. The altcoins are not following the cheat sheet today." : word === "WAIT" ? `The green row was right for ${hoursText(t.most, t.hours)} today, but not at this moment.` : `The green row is right now, and was right for ${hoursText(t.most, t.hours)} today.`;
  return [h("p", { class: "small muted" }, "Cheat sheet signal today"), h("p", { class: `answer ${word === "ALTCOINS UP" ? "up" : word === "ALTCOINS DOWN" ? "down" : ""}` }, `${{ "ALTCOINS UP": "▲ ", "ALTCOINS DOWN": "▼ ", "ALTCOINS FLAT": "■ " }[word] || ""}${word}`), h("p", {}, why), so && h("p", {}, so)].filter(Boolean);
}
const eachDay = (d) => (d && d.past.length ? [h("h2", {}, "Strongest row each day"), h("ul", { class: "lines days" }, d.past.map((x) => h("li", {}, h("span", { class: "muted" }, when(x.t, { weekday: "short", month: "short", day: "numeric" })), x.best === null ? h("span", { class: "muted" }, "No clear signal") : rowName(x.best), h("span", { class: "num small muted" }, x.best === null ? "" : hoursText(x.most, x.hours)))))] : []);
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
/* One sentence about the chosen timeframe. */
function frameText(r) {
  const name = frameName(r.frame), row = r.row === null ? null : SHEET[r.row], alts = r.a.way > 0 ? "rising" : r.a.way < 0 ? "falling" : "stable";
  return row ? `On ${name}, the cheat sheet expects altcoins to ${["decrease fast", "decrease", "stay stable", "increase", "increase fast"][row[2] + 2]}. They are ${alts}${Math.abs(r.a.way) === 2 ? " fast" : ""}, so it is ${fits(row[2], r.a.way) ? "working" : "not working"}.` : `On ${name}, BTC.D is stable, so the cheat sheet gives no signal.`;
}
const share2 = (v) => `${(v * 100).toFixed(2)}%`;
const LINES = [["BTC.D", "var(--s1)"], ["BTC", "var(--s2)"], ["Altcoins", "var(--s3)"]];
/* Everything that follows the price: the number, the three moves and the lines. */
function paintLive(r) {
  const e = dom.el, name = frameName(r.frame), last = r.ts.length - 1, at = r.ts.map((_, i) => (i === last ? Date.now() / 1000 : r.ts[i + 1])), lines = [r.share, r.btc, r.alts].map((v) => v.map((x, i) => [at[i], x / v[0] - 1]));
  const points = (r.share[last] - r.share[last - LOOK]) * 100;
  e.big.textContent = share2(r.share[last]);
  e.stats.replaceChildren(...[["BTC.D", r.d, `${points < 0 ? "−" : "+"}${Math.abs(points).toFixed(2)} points`], ["BTC", r.b, pct(r.b.move, 2)], ["Altcoins", r.a, pct(r.a.move, 2)]].map(([t, x, v]) => h("div", {}, h("span", { class: "small muted" }, t), wayText(x.way, true), h("span", { class: "num" }, v))));
  e.leader.textContent = leader(r);
  e.over.textContent = `Change over the last ${LOOK} candles of ${name}. Stable means less than half of the usual move. ${frameText(r)}`;
  if (dom.drawn === r.frame && dom.box) return dom.box.control.update(lines);
  dom.drawn = r.frame;
  const digits = r.frame.endsWith("m") ? 2 : 1;
  dom.box = chart(LINES.map(([n, color], i) => ({ name: n, color, points: lines[i] })), { fmt: (v) => pct(v, digits), zero: true, label: `BTC.D, BTC and altcoins, change on ${name} candles` });
  e.charts.replaceChildren(chartPanel(`BTC.D, BTC and altcoins, ${name}`, "All lines start at 0%. When BTC.D rises, Bitcoin is doing better than the altcoins.", legend(LINES), dom.box, e.table = h("div", {})));
}
function paintTable(r) {
  if (dom.el.table.querySelector("details[open]")) return;
  const last = r.ts.length - 1, long = FRAMES[r.frame][2] >= 86400, day = (i) => when(i === last ? Date.now() / 1000 : r.ts[i + 1], long ? { year: "numeric", month: "short", day: "numeric" } : undefined);
  dom.el.table.replaceChildren(asTable(["Time", "BTC.D", "BTC", "Altcoins"], r.ts.map((_, i) => i).filter((i) => (last - i) % 6 === 0).map((i) => [day(i), share2(r.share[i]), pct(r.btc[i] / r.btc[0] - 1), pct(r.alts[i] / r.alts[0] - 1)])));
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
  if (!dom.scale) e.big.textContent = share2(latestShare().v);
  let r, d = null;
  try { await shareNow(); r = await dominanceNow(frame); } catch {
    if (run === dom.run && dom.root.isConnected) { e.problem.replaceChildren(h("p", { class: "note" }, "Could not load the candles. Some networks block Binance. It will try again by itself.")); if (dom.drawn !== frame) { dom.drawn = ""; for (const k of ["stats", "charts"]) e[k].replaceChildren(); e.leader.textContent = e.over.textContent = ""; } }
    return;
  }
  if (run !== dom.run || !dom.root.isConnected) return;
  e.problem.replaceChildren();
  e.age.textContent = `Moves with live prices. Matched to CoinGecko ${ago(latestShare().at)}.`;
  paintLive(r); paintTable(r);
  e.tested.replaceChildren(...tested(frame));
  d = await dominanceNow("day").then((x) => daily(x)).catch(() => null);
  if (run !== dom.run || !dom.root.isConnected) return;
  e.verdict.replaceChildren(...todayText(d));
  e.verdict.classList.toggle("good", answer(d) !== "WAIT");
  e.sheet.replaceChildren(sheet(r, d));
  e.days.replaceChildren(...eachDay(d));
}
async function paintCrowd() { const kids = await crowdPanel(); if (dom.root.isConnected) dom.el.crowd.replaceChildren(...kids); }
function dominance() {
  const e = dom.el = { big: h("div", { class: "big" }, "–"), age: h("p", { class: "small muted" }), problem: h("div", { role: "status" }), stats: h("div", { class: "trio" }), over: h("p", { class: "small muted" }), verdict: h("section", { class: "panel" }, h("p", { class: "muted" }, "Loading…")), sheet: h("div", {}), days: h("div", {}), tested: h("div", {}), charts: h("div", {}), leader: h("p", { class: "leader" }), status: h("p", { class: "small muted", "data-status": true }, "Connecting to live prices…"), crowd: h("section", {}, h("h2", {}, "Crowded coins"), h("p", { class: "muted" }, "Loading…")) };
  dom.drawn = ""; dom.box = null;
  const pickers = button(Object.keys(FRAMES).filter((f) => f !== "day").map((f) => [f, frameName(f)]), dom.frame, (f) => { dom.frame = f; try { localStorage.setItem("dominance", f); } catch { /* Lasts until the app is closed. */ } paintDominance(); }, "Timeframe");
  pickers.classList.add("frames");
  dom.root = h("div", { class: "dominance" }, h("h1", {}, "Bitcoin dominance (BTC.D)"), e.big, e.status, e.age, e.problem, e.verdict, pickers, e.leader, e.charts, e.stats, e.over, h("h2", {}, "Cheat sheet"), e.sheet,
    h("p", { class: "small muted" }, "The blinking green row was right for the most hours today, and at least a quarter of them. It shows what is happening, not what comes next."), e.days,
    h("details", {}, h("summary", {}, "Past test results"), e.tested),
    h("p", { class: "small muted" }, "BTC.D is Bitcoin's share of the value of all crypto. We take the number from CoinGecko, then move it with live Binance prices. The past of the line uses today's coin supply, so it can differ a little from TradingView, most of all on 1W and 1M. Use this page to support a decision, not as a long or short signal."), e.crowd);
  setTimeout(() => { paintDominance(); paintCrowd(); });
  return dom.root;
}
setInterval(() => { if (!document.hidden && dom.root && dom.root.isConnected && app) { paintDominance(); if (Date.now() - crowd.at > 300000) paintCrowd(); } }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && dom.root && dom.root.isConnected && app) paintDominance(); });
