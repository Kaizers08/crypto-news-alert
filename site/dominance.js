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
const dom = { frame: "4h", root: null, saved: new Map(), share: null, shareAt: 0, asked: 0, run: 0, drawn: "" };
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
async function closes(frame) {
  const [interval, times, step, n] = FRAMES[frame], old = dom.saved.get(frame), size = app.dominance, names = ["BTC", ...size.coins.map(([s]) => s)];
  if (old && Date.now() - old.at < 50000) return old;
  if (old && old.series && Date.now() / 1000 < old.ts.at(-1) + step) { // Same candle: one small request instead of sixty.
    try {
      const now = new Map((await get(`${REST}/ticker/price?symbols=${encodeURIComponent(JSON.stringify([...old.series.keys()].map((s) => `${s}USDT`)))}`)).map((r) => [r.symbol.slice(0, -4), +r.price]));
      for (const [s, v] of old.series) if (now.get(s) > 0) v[v.length - 1] = now.get(s);
      old.at = Date.now();
      return old;
    } catch { /* A coin was removed: read everything again. */ }
  }
  if (old && old.asking) return old.asking;
  const entry = { at: 0 }, queue = [...names], found = new Map(), start = Math.floor(Date.now() / 1000 / step) * step - (n - 1) * step;
  entry.asking = (async () => {
    await Promise.all(Array.from({ length: 16 }, async () => { for (let s; (s = queue.shift());) try { found.set(s, fold(await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=${interval}&limit=${n * times}${times > 1 ? `&startTime=${start * 1000}` : ""}`), times, step)); } catch { /* Left out below. */ } }));
    if (!found.has("BTC")) throw new Error("no BTC candles");
    const ts = [...found.get("BTC").keys()].slice(-n), series = new Map();
    for (const [s, by] of found) {
      const v = ts.map((t) => by.get(t));
      if (v.at(-1) === undefined) v[v.length - 1] = v.at(-2); // The newest candle can open a moment later.
      if (v.every((x) => x > 0)) series.set(s, v);
    }
    if (ts.length < 3 * LOOK || series.size < 4) throw new Error("too few candles");
    return Object.assign(entry, { ts, series, at: Date.now() });
  })().finally(() => { entry.asking = null; if (!entry.series) old ? dom.saved.set(frame, old) : dom.saved.delete(frame); });
  dom.saved.set(frame, { ...old, asking: entry.asking });
  const done = await entry.asking;
  dom.saved.set(frame, done);
  return done;
}
/* The altcoins are scaled so the last BTC.D is the published one. Coins without candles are taken to move like the rest. */
async function dominanceNow(frame) {
  const size = app.dominance;
  if (!size) throw new Error("no sizes yet");
  const c = await closes(frame), { v: share } = latestShare(), btc = c.series.get("BTC").map((p) => p * size.btc), units = size.coins.filter(([s]) => c.series.has(s)), sum = c.ts.map((_, i) => units.reduce((t, [s, u]) => t + u * c.series.get(s)[i], 0));
  const now = btc.at(-1) / share - btc.at(-1) - size.stable, alts = sum.map((x) => (now * x) / sum.at(-1));
  if (!(now > 0)) throw new Error("sizes do not add up");
  return { ...reading(btc, alts, size.stable), btc, alts, ts: c.ts, frame };
}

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
/* One sentence about the chosen timeframe. */
function frameText(r) {
  const name = frameName(r.frame), row = r.row === null ? null : SHEET[r.row], alts = r.a.way > 0 ? "rising" : r.a.way < 0 ? "falling" : "stable";
  return row ? `On ${name}, the cheat sheet expects altcoins to ${["decrease fast", "decrease", "stay stable", "increase", "increase fast"][row[2] + 2]}. They are ${alts}${Math.abs(r.a.way) === 2 ? " fast" : ""}, so it is ${fits(row[2], r.a.way) ? "working" : "not working"}.` : `On ${name}, BTC.D is stable, so the cheat sheet gives no signal.`;
}
const share2 = (v) => `${(v * 100).toFixed(2)}%`;
const busy = (box) => Boolean(box.querySelector(".filled, details[open], .live-chart:hover, .live-chart:focus") || [...box.querySelectorAll(".live-chart")].some((c) => !c.control.idle()));
async function paintDominance() {
  const e = dom.el, frame = dom.frame, run = ++dom.run;
  if (!app.dominance) return e.problem.replaceChildren(h("p", { class: "note" }, "The BTC.D data is not ready yet. It comes with the next update, in about 15 minutes."));
  const head = () => { const s = latestShare(); e.big.textContent = share2(s.v); e.age.textContent = `BTC.D from CoinGecko, ${ago(s.at)}`; };
  head();
  let r, d = null;
  try { await shareNow(); head(); r = await dominanceNow(frame); d = await dominanceNow("day").then((x) => daily(x)).catch(() => null); } catch {
    if (run === dom.run && dom.root.isConnected) { e.problem.replaceChildren(h("p", { class: "note" }, "Could not load the candles. Some networks block Binance. It will try again by itself.")); if (dom.drawn !== frame) for (const k of ["stats", "verdict", "sheet", "days", "charts"]) e[k].replaceChildren(); }
    return;
  }
  if (run !== dom.run || !dom.root.isConnected) return;
  const name = frameName(frame), [, , step] = FRAMES[frame], at = r.ts.map((t, i) => (i === r.ts.length - 1 ? Date.now() / 1000 : r.ts[i + 1])), line = (v) => v.map((x, i) => [at[i], x]), from = (v) => line(v.map((x) => x / v[0] - 1));
  e.problem.replaceChildren();
  e.stats.replaceChildren(...[["BTC.D", r.d, `${r.share.at(-1) - r.share.at(-1 - LOOK) < 0 ? "−" : "+"}${Math.abs((r.share.at(-1) - r.share.at(-1 - LOOK)) * 100).toFixed(2)} points`], ["BTC", r.b, pct(r.b.move, 2)], ["Altcoins", r.a, pct(r.a.move, 2)]].map(([t, x, v]) => h("div", {}, h("span", { class: "small muted" }, t), wayText(x.way, true), h("span", { class: "num" }, v))));
  e.over.textContent = `Change over the last ${LOOK} candles of ${name}. Stable means less than half of the usual move. ${frameText(r)}`;
  e.verdict.replaceChildren(...todayText(d));
  e.verdict.classList.toggle("good", answer(d) !== "WAIT");
  e.sheet.replaceChildren(sheet(r, d));
  e.days.replaceChildren(...eachDay(d));
  e.tested.replaceChildren(...tested(frame));
  if (dom.drawn === frame && busy(e.charts)) return; // Someone is reading the chart.
  dom.drawn = frame;
  const pick = r.ts.map((_, i) => i).filter((i) => (r.ts.length - 1 - i) % 6 === 0), day = (i) => when(at[i], step >= 86400 ? { year: "numeric", month: "short", day: "numeric" } : undefined), b = from(r.btc), a = from(r.alts);
  e.charts.replaceChildren(
    chartPanel(`BTC.D, ${name}`, null, null, chart([{ name: "BTC.D", color: "var(--s1)", points: line(r.share) }], { fmt: share2, label: `Bitcoin dominance, ${name} candles` }), asTable(["Time", "BTC.D"], pick.map((i) => [day(i), share2(r.share[i])]))),
    chartPanel(`BTC and altcoins, ${name}`, "Both lines start at 0%.", legend([["BTC", "var(--s1)"], ["Altcoins", "var(--s2)"]]), chart([{ name: "BTC", color: "var(--s1)", points: b }, { name: "Altcoins", color: "var(--s2)", points: a }], { fmt: (v) => pct(v), zero: true, label: `BTC and altcoins, change on ${name} candles` }), asTable(["Time", "BTC", "Altcoins"], pick.map((i) => [day(i), pct(b[i][1]), pct(a[i][1])]))));
}
async function paintCrowd() { const kids = await crowdPanel(); if (dom.root.isConnected) dom.el.crowd.replaceChildren(...kids); }
function dominance() {
  const e = dom.el = { big: h("div", { class: "big" }, "–"), age: h("p", { class: "small muted" }), problem: h("div", { role: "status" }), stats: h("div", { class: "trio" }), over: h("p", { class: "small muted" }), verdict: h("section", { class: "panel" }, h("p", { class: "muted" }, "Loading…")), sheet: h("div", {}), days: h("div", {}), tested: h("div", {}), charts: h("div", { class: "pair" }), crowd: h("section", {}, h("h2", {}, "Crowded coins"), h("p", { class: "muted" }, "Loading…")) };
  dom.drawn = "";
  const pickers = button(Object.keys(FRAMES).filter((f) => f !== "day").map((f) => [f, frameName(f)]), dom.frame, (f) => { dom.frame = f; try { localStorage.setItem("dominance", f); } catch { /* Lasts until the app is closed. */ } paintDominance(); }, "Timeframe");
  pickers.classList.add("frames");
  dom.root = h("div", { class: "dominance" }, h("h1", {}, "Bitcoin dominance (BTC.D)"), e.big, e.age, e.problem, e.verdict, h("h2", {}, "Cheat sheet"), e.sheet,
    h("p", { class: "small muted" }, "The blinking green row was right for the most hours today, and at least a quarter of them. It shows what is happening, not what comes next."), e.days,
    h("details", {}, h("summary", {}, "Past test results"), e.tested), h("h2", {}, "Charts"), pickers, e.stats, e.over, e.charts,
    h("p", { class: "small muted" }, "BTC.D is Bitcoin's share of the value of all crypto. The number at the top is CoinGecko's. We build the past of the line from Binance prices and today's coin supply, so it can differ a little from TradingView, most of all on 1W and 1M. Use this page to support a decision, not as a long or short signal."), e.crowd);
  setTimeout(() => { paintDominance(); paintCrowd(); });
  return dom.root;
}
setInterval(() => { if (!document.hidden && dom.root && dom.root.isConnected && app) { paintDominance(); if (Date.now() - crowd.at > 300000) paintCrowd(); } }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && dom.root && dom.root.isConnected && app) paintDominance(); });
