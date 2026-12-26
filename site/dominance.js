"use strict";
/* Bitcoin dominance (BTC.D) and the six-row cheat sheet. tools/study_dominance.py tests the same rules on past candles. */
const LOOK = 14, FAST = 1.5, STILL = 0.5;
/* BTC.D, BTC, altcoins. 2 means fast. */
const SHEET = [[1, 1, -1, "Decrease", "altcoins fall while Bitcoin rises"], [1, -1, -2, "Decrease fast (dump)", "altcoins dump"], [1, 0, 0, "Stable (accumulation phase)", "altcoins stay flat, accumulation phase"],
  [-1, 1, 2, "Increase fast (alt season)", "altcoins rise fast, alt season"], [-1, -1, 0, "Stable", "altcoins hold steady while Bitcoin falls"], [-1, 0, 1, "Increase", "altcoins rise"]];
/* name: Binance candle, how many make one, seconds, candles */
const FRAMES = { "1m": ["1m", 1, 60, 120], "3m": ["3m", 1, 180, 120], "5m": ["5m", 1, 300, 120], "15m": ["15m", 1, 900, 120], "30m": ["30m", 1, 1800, 120], "45m": ["15m", 3, 2700, 120], "1h": ["1h", 1, 3600, 120], "2h": ["2h", 1, 7200, 120],
  "3h": ["1h", 3, 10800, 120], "4h": ["4h", 1, 14400, 120], "1d": ["1d", 1, 86400, 120], "1w": ["1w", 1, 604800, 120], "1M": ["1M", 1, 2592000, 60] };
const frameName = (f) => ({ "1d": "1D", "1w": "1W" })[f] || f;
const dom = { frame: "4h", root: null, saved: new Map(), share: null, shareAt: 0, asked: 0, run: 0, drawn: "" };
try { const f = localStorage.getItem("dominance"); if (FRAMES[f]) dom.frame = f; } catch { /* Starts on 4h. */ }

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
function sheet(r) {
  const s = studyOf(r.frame), min = app.dominance.study ? app.dominance.study.min : 30;
  return h("table", { class: "sheet" }, h("thead", {}, h("tr", {}, ["If BTC.D", "and BTC", "then altcoins"].map((t) => h("th", { scope: "col" }, t)))), h("tbody", {}, SHEET.map(([d, b, a, text], i) => {
    const now = i === r.row, p = s && s.rows[i], ok = now && fits(a, r.a.way);
    return h("tr", { class: now ? "now" : null, "aria-current": now ? "true" : null }, h("td", {}, wayText(d)), h("td", {}, wayText(b)), h("td", {}, h("strong", { class: a > 0 ? "up" : a < 0 ? "down" : "muted" }, `${a > 0 ? "▲" : a < 0 ? "▼" : "■"} ${text}`),
      (now || (s && s.strongest === i)) && h("span", { class: "tags" }, now && h("span", { class: "badge solid" }, "NOW"), now && h("span", { class: "badge" }, ok ? "✓ WORKING" : "✕ NOT WORKING"), s && s.strongest === i && h("span", { class: "badge" }, "★ STRONGEST")),
      h("span", { class: "small muted past" }, !p ? "Not tested yet" : p.n < min ? `Too few cases (${p.n})` : `Came true ${whole(p.rate)} of ${p.n} times. Usual: ${whole(p.usual)}`)));
  })));
}
function verdictOf(r) {
  const s = studyOf(r.frame), name = frameName(r.frame), row = r.row === null ? null : SHEET[r.row], best = s && s.strongest !== null ? s.rows[s.strongest] : null;
  const strong = !s ? "" : best ? `Strongest row on ${name}: BTC.D ${SHEET[s.strongest][0] > 0 ? "increases" : "decreases"}, BTC ${["decreases", "is stable", "increases"][SHEET[s.strongest][1] + 1]}. It came true ${whole(best.rate)} of the time, against ${whole(best.usual)} usually.${best.z < 2 ? " That lead is small enough to be luck." : ""}` : `No row has proven strong on ${name}.`;
  return [h("h2", { class: "sig-dir" }, row ? `Cheat sheet: ${row[4]}` : "No clear signal"),
    h("p", {}, row ? (fits(row[2], r.a.way) ? `The cheat sheet is working on ${name}: altcoins are doing this now.` : `The cheat sheet is not working on ${name}: altcoins ${r.a.way > 0 ? "are rising" : r.a.way < 0 ? "are falling" : "are stable"}${Math.abs(r.a.way) === 2 ? " fast" : Math.abs(row[2]) === 2 && Math.sign(row[2]) === r.a.way ? ", but not fast" : ""}.`) : `BTC.D is stable on ${name}, and the cheat sheet has no row for that.`),
    s && s.strongest !== null && s.strongest === r.row && h("p", {}, h("strong", {}, "★ The strongest row is active now.")), strong && h("p", { class: "small muted" }, strong)];
}
const share2 = (v) => `${(v * 100).toFixed(2)}%`;
const busy = (box) => Boolean(box.querySelector(".filled, details[open], .live-chart:hover, .live-chart:focus") || [...box.querySelectorAll(".live-chart")].some((c) => !c.control.idle()));
async function paintDominance() {
  const e = dom.el, frame = dom.frame, run = ++dom.run;
  if (!app.dominance) return e.problem.replaceChildren(h("p", { class: "note" }, "The BTC.D data is not ready yet. It comes with the next update, in about 15 minutes."));
  const head = () => { const s = latestShare(); e.big.textContent = share2(s.v); e.age.textContent = `BTC.D from CoinGecko, ${ago(s.at)}`; };
  head();
  let r;
  try { await shareNow(); head(); r = await dominanceNow(frame); } catch {
    if (run === dom.run && dom.root.isConnected) { e.problem.replaceChildren(h("p", { class: "note" }, "Could not load the candles. Some networks block Binance. It will try again by itself.")); if (dom.drawn !== frame) for (const k of ["stats", "verdict", "sheet", "charts"]) e[k].replaceChildren(); }
    return;
  }
  if (run !== dom.run || !dom.root.isConnected) return;
  const name = frameName(frame), [, , step] = FRAMES[frame], at = r.ts.map((t, i) => (i === r.ts.length - 1 ? Date.now() / 1000 : r.ts[i + 1])), line = (v) => v.map((x, i) => [at[i], x]), from = (v) => line(v.map((x) => x / v[0] - 1));
  e.problem.replaceChildren();
  e.stats.replaceChildren(...[["BTC.D", r.d, `${r.share.at(-1) - r.share.at(-1 - LOOK) < 0 ? "−" : "+"}${Math.abs((r.share.at(-1) - r.share.at(-1 - LOOK)) * 100).toFixed(2)} points`], ["BTC", r.b, pct(r.b.move, 2)], ["Altcoins", r.a, pct(r.a.move, 2)]].map(([t, x, v]) => h("div", {}, h("span", { class: "small muted" }, t), wayText(x.way, true), h("span", { class: "num" }, v))));
  e.over.textContent = `Change over the last ${LOOK} candles of ${name}. Stable means less than half of the usual move.`;
  e.verdict.replaceChildren(...verdictOf(r).flat().filter(Boolean));
  e.sheet.replaceChildren(sheet(r));
  if (dom.drawn === frame && busy(e.charts)) return; // Someone is reading the chart.
  dom.drawn = frame;
  const pick = r.ts.map((_, i) => i).filter((i) => (r.ts.length - 1 - i) % 6 === 0), day = (i) => when(at[i], step >= 86400 ? { year: "numeric", month: "short", day: "numeric" } : undefined), b = from(r.btc), a = from(r.alts);
  e.charts.replaceChildren(
    chartPanel(`BTC.D, ${name}`, null, null, chart([{ name: "BTC.D", color: "var(--s1)", points: line(r.share) }], { fmt: share2, label: `Bitcoin dominance, ${name} candles` }), asTable(["Time", "BTC.D"], pick.map((i) => [day(i), share2(r.share[i])]))),
    chartPanel(`BTC and altcoins, ${name}`, "Both lines start at 0%.", legend([["BTC", "var(--s1)"], ["Altcoins", "var(--s2)"]]), chart([{ name: "BTC", color: "var(--s1)", points: b }, { name: "Altcoins", color: "var(--s2)", points: a }], { fmt: (v) => pct(v), zero: true, label: `BTC and altcoins, change on ${name} candles` }), asTable(["Time", "BTC", "Altcoins"], pick.map((i) => [day(i), pct(b[i][1]), pct(a[i][1])]))));
}
async function paintCrowd() { const kids = await crowdPanel(); if (dom.root.isConnected) dom.el.crowd.replaceChildren(...kids); }
function dominance() {
  const e = dom.el = { big: h("div", { class: "big" }, "–"), age: h("p", { class: "small muted" }), problem: h("div", { role: "status" }), stats: h("div", { class: "trio" }), over: h("p", { class: "small muted" }), verdict: h("section", { class: "panel" }, h("p", { class: "muted" }, "Loading…")), sheet: h("div", {}), charts: h("div", { class: "pair" }), crowd: h("section", {}, h("h2", {}, "Crowded coins"), h("p", { class: "muted" }, "Loading…")) };
  dom.drawn = "";
  const pickers = button(Object.keys(FRAMES).map((f) => [f, frameName(f)]), dom.frame, (f) => { dom.frame = f; try { localStorage.setItem("dominance", f); } catch { /* Lasts until the app is closed. */ } paintDominance(); }, "Timeframe");
  pickers.classList.add("frames");
  dom.root = h("div", { class: "dominance" }, h("h1", {}, "Bitcoin dominance (BTC.D)"), e.big, e.age, pickers, e.problem, e.stats, e.over, e.verdict, h("h2", {}, "Cheat sheet"), e.sheet,
    h("p", { class: "small muted" }, "Working means the altcoins are doing it now. Came true means they did it in the next 14 candles. Usual is how often that happens at any time."), e.charts,
    h("p", { class: "small muted" }, "BTC.D is Bitcoin's share of the value of all crypto. The number at the top is CoinGecko's. We build the past of the line from Binance prices and today's coin supply, so it can differ a little from TradingView, most of all on 1W and 1M. Use this page to support a decision, not as a long or short signal."), e.crowd);
  setTimeout(() => { paintDominance(); paintCrowd(); });
  return dom.root;
}
setInterval(() => { if (!document.hidden && dom.root && dom.root.isConnected && app) { paintDominance(); if (Date.now() - crowd.at > 300000) paintCrowd(); } }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && dom.root && dom.root.isConnected && app) paintDominance(); });
