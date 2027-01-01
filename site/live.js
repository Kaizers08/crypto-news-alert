"use strict";
/* Live prices straight from Binance's public market data, and the Spaghetti Chart. Loaded before app.js. */
const REST = "https://data-api.binance.vision/api/v3", STREAM = "wss://data-stream.binance.vision/stream?streams=";
const live = { coins: new Map(), full: false, socket: null, want: "", at: 0, tries: 0, timer: 0 };

/* Requests to an exchange go through a guard. Binance allows a network 6000 units a minute, and blocks it for longer each time it is asked while refusing.
   So we stay well under the limit of each exchange, and after a refusal we stop and then try with one request. */
function newGate(key, budget, span, ping, name = "Binance") {
  const g = { key, budget, span, ping, name, ok: false, probe: null, check: null, lost: false, losses: 0, until: 0, wait: 30, calm: 0, spent: [], fresh: 0, shared: 0 };
  addEventListener("pagehide", () => countSent(g));
  try { g.until = Math.min(+localStorage.getItem(key) || 0, Date.now() + 300000); } catch { /* Starts without a pause. */ }
  if (g.until > Date.now()) setTimeout(resume, g.until - Date.now() + 300);
  return g;
}
const gate = newGate("binancePause", 3000, 60000, `${REST}/ping`);
const unitsOf = (url) => (url.includes("windowSize=") ? 200 : url.includes("/ticker/24hr") ? 80 : url.includes("/ticker/price") ? 4 : 2);
const paused = (g = gate) => Date.now() < g.until;
const whyNot = (text, g = gate) => (paused(g) && g.lost ? `The connection to ${g.name} was cut. The app is trying again every few seconds.` : paused(g) ? `${g.name} is busy: your network sent too many requests, which can happen when the app is open on more than one tab or phone.${tapeLive() ? " The prices stay live." : ""} The candles go on by themselves at ${new Date(g.until).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}.` : text);
/* A cut connection is tried again after a few seconds. Only a real refusal needs a long pause. */
function pause(g, lost = false) {
  g.ok = false;
  if (paused(g)) return;
  g.lost = lost; g.losses = lost ? g.losses + 1 : 0;
  /* The count of Binance starts again with every minute on the clock, so the first two refusals only need a wait until then. After one, this page asks for half as much for 15 minutes: another tab or phone on this network is using the limit too. */
  g.until = Date.now() + (lost ? Math.min(15, 3 * g.losses) * 1000 : g.wait > 60 ? g.wait * 1000 : 63000 - (Date.now() % 60000));
  if (!lost) g.calm = Date.now() + 900000;
  if (!lost) { g.wait = Math.min(300, g.wait * 2); try { localStorage.setItem(g.key, g.until); } catch { /* Only this page waits. */ } }
  setTimeout(resume, g.until - Date.now() + 300);
}
/* The open page loads again as soon as the pause is over. */
function resume() {
  if (paused() || document.hidden || !app) return;
  if (kit.root?.isConnected) loadKit();
  if (dom.root?.isConnected) paintDominance();
  if (sp.root?.isConnected) start();
}
/* What this browser sent lately, counted together over all open tabs and also after a refresh. The exchange counts them together too. */
function countSent(g) {
  const now = Date.now(), key = `${g.key}Spent`;
  let list = g.spent;
  try { list = JSON.parse(localStorage.getItem(key) || "[]"); } catch { /* Only this page is counted. */ }
  list = list.filter(([at]) => now - at < g.span && at <= now);
  if (g.fresh) { list.push([now, g.fresh]); g.fresh = 0; try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* Only this page is counted. */ } }
  g.spent = list; g.shared = now;
}
/* rush "front": the coins that make the chart appear. They may use half as much again as the usual share, which is still under the limit of Binance.
   "back": work behind the page. It leaves more than half of the usual share free for what you press. */
async function room(g, units, rush) {
  for (;;) {
    if (Date.now() - g.shared > 300) countSent(g);
    if (rush === true || g.spent.reduce((t, [, u]) => t + u, g.fresh) + units <= g.budget * (g.calm > Date.now() ? 0.5 : 1) * (rush === "back" ? 0.4 : rush ? g.front || 1.5 : 1)) { g.fresh += units; return; }
    await new Promise((done) => setTimeout(done, Math.min(1000, g.span / 4)));
  }
}
/* A page cannot read a refusal from Binance: it looks the same as a cut connection. So one small request finds out which it is.
   "fine": it was one lost request. "refused": the exchange answers, but turns us away. "lost": nothing gets through. */
async function whatHappened(g) {
  const small = (more) => fetch(g.ping, { cache: "no-store", signal: AbortSignal.timeout?.(4000), ...more });
  let turned = 0;
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise((done) => setTimeout(done, 400 * i));
    try { const r = await small(); if (r.ok) return "fine"; if (r.status < 500) return "refused"; } catch { /* Next: does anything answer at all? */ }
    try { await small({ mode: "no-cors" }); if (++turned === 2) return "refused"; } catch { turned = 0; }
  }
  return "lost";
}
/* rush: does not wait in line, for prices and for the coin that is open. */
async function ask(g, url, units, rush = false) {
  while (!g.ok && g.probe) await g.probe;
  if (paused(g)) throw new Error("Waiting for the exchange");
  let done = null;
  if (!g.ok) g.probe = new Promise((r) => { done = r; });
  try {
    for (let tries = 0; ; tries++) {
      await room(g, units, rush);
      if (paused(g)) throw new Error("Waiting for the exchange");
      let r = null, why = "offline";
      try { r = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout?.(15000) }); } catch { /* Looked into below. */ }
      if (r && r.status < 500 && ![403, 418, 429].includes(r.status)) {
        if (!paused(g)) { g.ok = true; g.losses = 0; g.wait = 30; }
        return r;
      }
      if (r) why = r.status < 500 ? "refused" : tries < 2 ? "fine" : "lost";
      else if (navigator.onLine) why = await (g.check ||= whatHappened(g).finally(() => { g.check = null; }));
      if (why === "fine" && tries < 2) { await new Promise((next) => setTimeout(next, 300)); continue; }
      if (why === "refused" || why === "lost") pause(g, why === "lost");
      throw new Error("The exchange did not answer");
    }
  } finally { if (done) { g.probe = null; done(); } }
}

function connect(streams) {
  if (streams === live.want && live.socket) return;
  live.want = streams;
  clearTimeout(live.timer);
  const old = live.socket;
  live.socket = null;
  if (old) old.close();
  if (!streams || document.hidden) return;
  const ws = live.socket = new WebSocket(STREAM + streams);
  live.at = 0;
  ws.onmessage = (e) => {
    if (ws !== live.socket) return;
    let data;
    try { data = JSON.parse(e.data).data; } catch { return; }
    live.at = Date.now(); live.tries = 0;
    for (const x of Array.isArray(data) ? data : [data]) if (x && typeof x.s === "string" && x.s.endsWith("USDT")) take(x);
    tick();
  };
  ws.onclose = () => {
    if (ws !== live.socket) return;
    live.socket = null; live.at = 0; tick();
    live.timer = setTimeout(() => connect(live.want), Math.min(30, 2 ** live.tries++) * 1000);
  };
}
function take(x) {
  const s = x.s.slice(0, -4), c = live.coins.get(s), now = { p: +x.c, o: +x.o, q: +x.q, at: Date.now() };
  if (c) return Object.assign(c, now);
  live.coins.set(s, { ...now, fresh: false });
  if (live.full) newcomer(s);
}
/* A pair we have not seen trading: new if it has no earlier day of history. */
async function newcomer(s) {
  try { if ((await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=1d&limit=2`)).length < 2) live.coins.get(s).fresh = true; } catch { /* Shown without the New label. */ }
  if (sp.root && sp.root.isConnected) await series();
}
const change24 = (c) => c.p / c.o - 1;
const isLive = () => Date.now() - live.at < 15000;

function tick() {
  for (const el of document.querySelectorAll("[data-p]")) { const c = live.coins.get(el.dataset.p); if (c) el.textContent = price(c.p); }
  for (const el of document.querySelectorAll("[data-c]")) { const c = live.coins.get(el.dataset.c); if (c && c.o) el.replaceChildren(change(change24(c))); }
  if (isLive()) for (const el of document.querySelectorAll("[data-line]")) { const c = live.coins.get(el.dataset.line); if (c) el.control.live(c.p); }
  for (const el of document.querySelectorAll("[data-status]")) el.textContent = isLive() ? "● Live prices" : "Connecting to live prices…";
  if (sp.root && sp.root.isConnected) paint();
  moveDominance();
}
/* The whole market is about 45 MB an hour, so other pages only follow the coins they show. */
function follow(page) {
  const shown = [...new Set([...document.querySelectorAll("#view [data-p]")].map((el) => el.dataset.p))].filter((s) => /^[A-Z0-9]+$/.test(s)).sort();
  connect(page === "spaghetti" ? "!miniTicker@arr" : (page === "dominance" ? dominanceCoins().filter((s) => /^[A-Z0-9]+$/.test(s)) : shown).map((s) => `${s.toLowerCase()}usdt@miniTicker`).join("/"));
  tick();
}
setInterval(() => { if (!document.hidden && sp.root && sp.root.isConnected) relist(); }, 5000);
setInterval(() => { // A silent connection is a dead one.
  if (live.socket && live.at && !isLive()) live.socket.close();
}, 5000);
document.addEventListener("visibilitychange", () => {
  const want = live.want;
  if (document.hidden) { connect(""); live.want = want; } else if (want) { live.want = ""; connect(want); if (sp.root && sp.root.isConnected) start(); }
});

/* id: name, candle size, number of candles, seconds per candle, period covered. "days" starts again at 0% every day (UTC). */
const SPANS = { "1m": ["1 min", "1m", 90, 60, "90 minutes"], "3m": ["3 min", "3m", 100, 180, "5 hours"], "5m": ["5 min", "5m", 96, 300, "8 hours"], "15m": ["15 min", "15m", 96, 900, "24 hours"], "30m": ["30 min", "30m", 96, 1800, "2 days"], "1h": ["1 hour", "1h", 96, 3600, "4 days"],
  "2h": ["2 hours", "2h", 84, 7200, "7 days"], "4h": ["4 hours", "4h", 90, 14400, "15 days"], "8h": ["8 hours", "8h", 90, 28800, "30 days"], "1d": ["1 day", "1d", 90, 86400, "90 days"], "1w": ["1 week", "1w", 52, 604800, "1 year"], days: ["Day by day", "15m", 288, 900, "today"] };
const ORDERS = [["strong", "Strongest"], ["weak", "Weakest"], ["volume", "Most traded"], ["new", "New coins"]], SIZES = [["40", "Top 40"], ["100", "Top 100"], ["all", "Show all"]], LOOKS = [["color", "All colors"], ["ends", "Strongest and weakest"]];
const MIN_VOLUME = 1e6;
const sp = { mode: "coins", set: "all", tag: "", root: null, span: "15m", size: "40", cat: "all", look: "color", sort: ["v", -1], order: "strong", query: "", limit: 30, picked: null, hover: null, view: null, range: null, big: false, table: true, data: new Map(), saved: new Map(), sorted: 0, drawn: 0, run: 0, loaded: 0, waiting: 0, problem: "" };
const money = (x) => `$${x >= 1e9 ? `${(x / 1e9).toFixed(1)}B` : x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : `${Math.round(x / 1e3)}K`}`;
const nameOf = (s) => (app.live.names[s] && app.live.names[s] !== s ? app.live.names[s] : "");
/* Where the user trades. Prices always come from Binance spot; the other lists say which of those coins the exchange also has. */
const KINDS = { perp: "perpetual", spot: "spot" }, market = { ex: "binance", kind: "perp" };
try { const [ex, kind] = (localStorage.getItem("market") || "").split("|"); if (ex && KINDS[kind]) Object.assign(market, { ex, kind }); } catch { /* Starts on Binance perpetual. */ }
const markets = () => app.live.markets || [{ id: "binance", name: "Binance" }];
const home = () => market.ex === "binance" && market.kind === "spot";
const exchange = () => markets().find((m) => m.id === market.ex) || { name: "Binance" };
const marketName = () => `${exchange().name} ${KINDS[market.kind]}`;
/* "Binance (spot, perpetual), OKX (spot)" */
const venues = (s) => markets().map((m) => [m.name, Object.keys(KINDS).filter((k) => (m.id === "binance" && k === "spot") || onKind(m, k).includes(s)).map((k) => KINDS[k])]).filter(([, k]) => k.length).map(([n, k]) => `${n} (${k.join(", ")})`).join(", ");
/* While the page is open the app reads the exchange's perpetual list itself, so a new coin is added without waiting for the next news update.
   Spot lists take too many requests for the free limit, so those come with the news update. Binance spot is always live. */
const GECKO = { binance: "binance_futures", okx: "okex_swap", bybit: "bybit", bingx: "bingx_futures", bitget: "bitget_futures", ourbit: "ourbit-futures" };
const RELIST = 600000, NEW_FOR = 3 * 86400000, listed = new Map();
const PACK = /^(1000000|100000|10000|1000|100|1M)(?=[A-Z])|(?<=[A-Z])(10000|1000)$/;
function bare(s) { const m = PACK.exec(s); return m ? [s.slice(0, m.index) + s.slice(m.index + m[0].length), m[0] === "1M" ? 1e6 : +m[0]] : [s, 1]; }
/* Tickers repeat, so a coin is the same only if the price agrees too. The tracker uses the same rule. */
function onBinance(found) {
  const by = new Map(), put = (k, v) => by.set(k, [...(by.get(k) || []), v]), out = new Map();
  for (const [s, c] of live.coins) { const [coin, size] = bare(s); put(coin, [s, c.p / size]); if (size > 1) put(s, [s, c.p]); }
  for (const [s, x] of found) {
    const [coin, size] = bare(s), same = [[coin, x.p / size], [s, x.p]].flatMap(([k, p]) => (by.get(k) || []).filter(([, q]) => p / q > 0.9 && p / q < 1.1).map(([b]) => b));
    if (same.length) out.set(s, [...new Set(same)]);
  }
  return out;
}
async function relist() {
  const ex = market.ex, old = listed.get(ex);
  if (market.kind !== "perp" || !live.full || !GECKO[ex] || (old && Date.now() - old.tried < (old.found ? RELIST : 60000))) return;
  const entry = { found: null, ...old, tried: Date.now() };
  listed.set(ex, entry);
  try {
    const rows = (await get(`https://api.coingecko.com/api/v3/derivatives/exchanges/${GECKO[ex]}?include_tickers=unexpired`)).tickers, found = new Map();
    for (const r of rows) { const p = +(r.converted_last?.usd || 0); if (r.contract_type === "perpetual" && r.target === "USDT" && p) found.set(r.base.toUpperCase(), { p, move: r.h24_percentage_change / 100 }); }
    if (found.size < 50) return; // A broken answer.
    const same = onBinance(found), m = markets().find((x) => x.id === ex), known = new Set([...(m.perp || []), ...(m.perpRest || [])]), key = `perp ${ex}`;
    let seen = null;
    try { seen = JSON.parse(localStorage.getItem(key)); } catch { /* No memory: only the tracker's own list of new coins is shown. */ }
    const news = Object.fromEntries(Object.entries(seen?.news || {}).filter(([s, t]) => Date.now() - t < NEW_FOR && found.has(s)));
    if (seen) {
      const before = new Set(seen.all), added = [...found.keys()].filter((s) => !before.has(s) && !known.has(s) && !(same.get(s) || []).some((b) => known.has(b)));
      if (added.length <= 30) for (const s of added) news[s] = Date.now(); // Dozens at once is a repaired list, not news.
    }
    try { localStorage.setItem(key, JSON.stringify({ all: [...new Set([...(seen?.all || []), ...found.keys()])], news })); } catch { /* Same as above. */ }
    const before = new Set(perps(m));
    Object.assign(entry, { found, same, news, coins: [...new Set([...same.values()].flat())], at: Date.now() });
    if (perps(m).some((s) => !before.has(s)) && sp.root && sp.root.isConnected && market.ex === ex && !sp.waiting) await series();
  } catch { /* Busy or offline: tried again in a minute. */ }
}
const perps = (m) => [...new Set([...(m.perp || []), ...(listed.get(m.id)?.coins || [])])];
const onKind = (m, k) => (k === "perp" ? perps(m) : m[k] || []);
/* Newly listed on the chosen exchange, as the exchange calls them. */
const newHere = () => { const m = exchange(), k = market.kind; return [...new Set([...(k === "perp" ? Object.keys(listed.get(m.id)?.news || {}) : []), ...(m[`${k}New`] || [])])]; };
const pairOf = (s) => (market.kind === "perp" && listed.get(market.ex)?.same?.get(s)) || [s];
function tradable() {
  const list = home() ? null : new Set(onKind(exchange(), market.kind));
  return [...live.coins].filter(([s, c]) => c.p && c.o && c.q > 0 && !app.live.exclude.includes(s) && (!list || list.has(s)));
}
/* Categories come from CoinGecko lists. A coin can be in several. Coins on no list, such as very new ones, are under Other. */
const cats = () => app.live.cats || [];
const catsOf = (s) => cats().filter((c) => c.coins.includes(s)).map((c) => c.name);
/* The general choices, before the ones from CoinGecko. */
const GENERAL = [["all", "All coins"], ["nostock", "All except tokenized stocks"], ["nobtc", "All except BTC"], ["nobig", "All except BTC and ETH"], ["other", "Other"]];
const catName = (id) => (GENERAL.find(([k]) => k === id) || [0, (cats().find((c) => c.id === id) || {}).name])[1];
function inCat(id) {
  if (id === "all") return () => true;
  if (id === "nobtc") return (s) => s !== "BTC";
  if (id === "nobig") return (s) => s !== "BTC" && s !== "ETH";
  if (id === "nostock") { const stock = inCat("stock"); return (s) => !stock(s); }
  if (id === "other") { const known = new Set(cats().flatMap((c) => c.coins)); return (s) => !known.has(s); }
  const own = new Set((cats().find((c) => c.id === id) || { coins: [] }).coins);
  return (s) => own.has(s);
}
/* Category rotation: one line per category, made from all of its coins together. BTC, ETH and the altcoins are always there to compare with. */
const MAIN = ["defi", "rwa", "depin", "exchange"];
const LINE_SETS = () => [["all", "All"], ["main", "Main"], ...[...new Set(cats().map((c) => c.group))].filter((g) => g !== "Popular").map((g) => [g, g])];
const inSet = (c) => sp.set === "all" || (sp.set === "main" ? c.group === "Popular" || MAIN.includes(c.id) : c.group === sp.set);
const rotating = () => sp.mode === "cats";
try { if (localStorage.getItem("chart") === "cats") sp.mode = "cats"; } catch { /* Starts with the coins. */ }
function groups() {
  const by = tradable().sort((a, b) => b[1].q - a[1].q).map(([s]) => s), stock = inCat("stock"), have = new Set(by);
  const list = cats().filter(inSet).map((c) => { const own = new Set(c.coins); return { name: c.name, id: c.id, coins: by.filter((s) => own.has(s)) }; });
  return [...["BTC", "ETH"].filter((s) => have.has(s)).map((s) => ({ name: s, coins: [s] })), { name: "Altcoins", coins: by.filter((s) => s !== "BTC" && s !== "ETH" && !stock(s)) }, ...list].filter((g) => g.coins.length);
}
/* The average of all coins without the top and bottom tenth (at least one coin on each side, from 4 coins up), so one wild coin does not speak for its whole category. The heatmap uses the same number. */
const typical = (v) => { v.sort((a, b) => a - b); const k = v.length < 4 ? 0 : Math.max(1, Math.floor(v.length / 10)), m = v.slice(k, v.length - k); return m.reduce((a, b) => a + b, 0) / m.length; };
function lines(coins) {
  const by = new Map(coins.map((r) => [r.s, r])), sizes = new Map();
  for (const r of coins) if (r.whole) sizes.set(r.points.length, (sizes.get(r.points.length) || 0) + 1);
  const size = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0], ok = (r) => r && r.whole && r.points.length === size, sum = (list, a, b, k) => list.reduce((t, r) => t + r.flow.slice(a, b).reduce((x, f) => x + f[k], 0), 0);
  const all = coins.filter(ok), n = Math.min(...all.map((r) => r.flow.length)), cut = n - Math.floor(n / 4), whole = sum(all, 0, cut, 0), late = sum(all, cut, n, 0);
  return (sp.groups || []).map((g) => {
    const m = g.coins.map((s) => by.get(s)).filter(ok);
    if (!m.length) return null;
    const points = m[0].points.map((p, i) => [p[0], typical(m.map((r) => r.points[i][1])), p[2]]), traded = sum(m, 0, n, 0);
    return { s: g.name, id: g.id, members: m, whole: true, points, v: points.at(-1)[1], n: m.length, net: traded ? (2 * sum(m, 0, n, 1)) / traded - 1 : null, share: n >= 8 && whole && late ? sum(m, cut, n, 0) / late / (sum(m, 0, cut, 0) / whole) - 1 : null };
  }).filter(Boolean);
}
/* Into: rising more than the average line, more buying than selling, and a growing share of all trading. Out of: the average line is ahead and sellers lead. */
function rotation(rows) {
  const into = rows.filter((r) => r.v > sp.mean && r.net > 0 && r.share > 0), out = rows.filter((r) => r.v < sp.mean && r.net < 0).reverse(), names = (l) => l.slice(0, 4).map((r) => r.s).join(", ");
  return into.length || out.length ? `Money looks to be moving into: ${names(into) || "nothing clear"}. Out of: ${names(out) || "nothing clear"}.` : "No clear rotation between categories right now.";
}
/* The middle coin's 24-hour change, so one wild coin cannot make a whole category look strong. */
function middle(coins) {
  const v = coins.map(([, c]) => change24(c)).sort((a, b) => a - b), n = v.length;
  return n ? (v[(n - 1) >> 1] + v[n >> 1]) / 2 : null;
}
/* A coin keeps its color in every timeframe. */
const hue = (s) => { if (rotating()) { const i = ["BTC", "ETH", "Altcoins", ...cats().map((c) => c.name)].indexOf(s); if (i >= 0) return Math.round((i * 137.5 + 60) % 360); } let n = 7; for (const c of s) n = (n * 31 + c.codePointAt(0)) % 9973; return Math.round((n * 137.5) % 360); };
const lineColor = (s) => `oklch(var(--line-l) 0.12 ${hue(s)})`, tagColor = (s) => `oklch(0.82 0.1 ${hue(s)})`;

let starts = 0;
async function start() {
  const mine = ++starts;
  try {
    const rows = await get(`${REST}/ticker/24hr?type=MINI`, "front");
    for (const r of rows) {
      if (!r.symbol.endsWith("USDT")) continue;
      const s = r.symbol.slice(0, -4);
      if (!r.count || Date.now() - r.closeTime > 86400000) { live.coins.delete(s); continue; } // Not trading, or removed from Binance.
      live.coins.set(s, { p: +r.lastPrice, o: +r.openPrice, q: +r.quoteVolume, fresh: r.firstId === 0 || Boolean(live.coins.get(s)?.fresh) }); // Trade number 0 within the last 24 hours.
    }
    live.full = true; sp.problem = "";
  } catch { sp.problem = whyNot("Could not reach Binance. Some networks block it. Try another connection."); }
  if (mine === starts) await series(); // Also when a button was pressed while the coins were still loading.
}
/* Candles for the charted coins, as change since the start of the period. */
async function series() {
  if (rotating() && !live.full) return paint(); // Categories need the whole coin list. start() comes back here once it has it.
  const span = sp.span, [, interval, n, step] = SPANS[span], run = ++sp.run, own = inCat(sp.cat), coins = tradable().filter(([s]) => own(s)).sort((a, b) => b[1].q - a[1].q), now = Date.now() / 1000;
  const from = span === "days" ? (Math.floor(now / 86400) - 2) * 86400 : Math.floor(now / step) * step - (n - 1) * step;
  const turn = rotating(), tick0 = Math.floor(now / step), tag = `${sp.mode}|${span}|${sp.set}|${market.ex}|${market.kind}`;
  if (turn) sp.groups = groups();
  const want = new Set(turn ? sp.groups.flatMap((g) => g.coins) : coins.slice(0, sp.size === "all" ? 1000 : +sp.size).map(([s]) => s));
  if (!turn) { for (const [s, c] of coins) if (c.fresh && c.q >= MIN_VOLUME) want.add(s); const here = new Set(coins.map(([s]) => s)); if (!home()) for (const s of newHere().flatMap(pairOf)) if (here.has(s)) want.add(s); if (sp.picked) want.add(sp.picked); }
  // Saved candles are used for one candle or 5 minutes, whichever is longer, so changing the view is quick.
  // Category lines need every coin at the same candle.
  const good = (d) => d && (!turn || d.tick === tick0) && Date.now() - d.at < Math.max(step, 300) * 1000, key = (s) => `${span}|${s}`;
  const show = () => { if (run !== sp.run || !sp.root || !sp.root.isConnected) return; sp.data = new Map([...want].filter((s) => (turn ? sp.saved.get(key(s))?.tick === tick0 : sp.saved.has(key(s)))).map((s) => [s, sp.saved.get(key(s))])); sp.sorted = sp.drawn = 0; paint(); };
  const queue = [...want].filter((s) => !good(sp.saved.get(key(s))));
  /* The coins with the most trading come first. The lines appear with those, and the rest join while you look. */
  const total = queue.length, enough = turn ? 100 : 10, begun = () => total - queue.length >= enough;
  let failed = 0, last = 0;
  sp.waiting = queue.length;
  if (!turn || !queue.length) show();
  else if (sp.tag !== tag) { sp.data = new Map(); sp.rows = []; sp.drawn = sp.sorted = 0; paint(); }
  sp.tag = tag;
  await Promise.all(Array.from({ length: 16 }, async () => {
    for (let s; run === sp.run && (s = queue.shift());) {
      const first = total - queue.length <= 100;
      try {
        const rows = await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=${interval}&limit=${n}&startTime=${from * 1000}`, first ? "front" : false), points = [];
        let base = +rows[0][1];
        for (const r of rows) {
          const open = r[0] / 1000;
          if (span === "days" ? open % 86400 === 0 : !points.length) { base = +r[1]; points.push([open, 0, true]); }
          if (r !== rows.at(-1)) points.push([(r[6] + 1) / 1000, r[4] / base - 1]);
        }
        const today = span === "days" ? Math.floor(now / 86400) * 86400 : 0;
        sp.saved.set(key(s), { at: Date.now(), tick: tick0, flow: rows.filter((r) => r[0] / 1000 >= today).map((r) => [+r[7], +r[10]]), base, points, closes: [+rows[0][1], ...rows.slice(0, -1).map((r) => +r[4])], whole: rows[0][0] / 1000 < from + step });
      } catch { failed++; }
      sp.waiting = queue.length;
      if (queue.length && begun() && Date.now() - last > (total > 60 ? 2000 : 400)) { last = Date.now(); show(); }
    }
  }));
  if (run !== sp.run) return;
  sp.loaded = Date.now(); sp.waiting = 0;
  sp.problem = failed ? whyNot(`Could not load ${failed} coin${failed > 1 ? "s" : ""}. It will try again by itself.`) : /^(Could not load|Binance is not|The connection)/.test(sp.problem) ? "" : sp.problem;
  show();
}

const button = (options, current, pick, label) => h("div", { class: "chips seg", role: "group", "aria-label": label }, options.map(([id, text]) => h("button", { type: "button", "aria-pressed": String(id === current), onclick: (e) => {
  for (const b of e.currentTarget.parentNode.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
  pick(id);
} }, text)));

function showTable(on) {
  sp.table = on;
  sp.el.tableButton.setAttribute("aria-pressed", String(on));
  sp.el.stage.classList.toggle("wide-only", !on);
  redraw();
}
const tool = (text, onclick, label) => h("button", { type: "button", onclick, "aria-label": label }, text);
const COLUMNS = { coins: [["s", "Coin"], ["v", "Δ"], ["r", "r"], ["rsi", "RSI"], ["b", "β"]], cats: [["s", "Category"], ["v", "Δ"], ["net", "Buyers"], ["share", "Volume"], ["n", "Coins"]] }, SPOKEN = { v: "Change", r: "Correlation with the average", rsi: "RSI", b: "Beta", net: "lead over sellers", share: "share, recent change" };
function spaghetti() {
  const e = sp.el = { status: h("p", { class: "small muted", "data-status": true }, "Connecting to live prices…"), problem: h("p", { class: "note", hidden: true }), svg: h("svg", { role: "img", "aria-label": "Price change of every charted coin. The table has the same numbers." }), tip: h("div", { class: "tip", hidden: true }), back: h("g", {}), front: h("g", {}),
    summary: h("p", { class: "summary" }), catLine: h("p", { class: "summary" }), note: h("p", { class: "small muted" }), market: h("div", {}), detail: h("div", { class: "panel", hidden: true }), body: h("tbody", {}), fresh: h("p", {}), all: h("ul", { class: "lines" }), count: h("p", { class: "small muted" }),
    more: h("button", { type: "button", class: "more", onclick: () => { sp.limit += 50; sp.sorted = 0; paint(); } }, "Show 50 more") };
  e.svg.append(e.back, e.front);
  const box = h("div", { class: "chart live-chart", tabindex: 0, role: "group", "aria-label": "Chart. Use plus and minus to zoom, arrow keys to move, 0 to reset." }, e.svg, e.tip);
  gestures(box, e.svg, { get scale() { return sp.scale; }, hover(p) { sp.hover = p; paintFront(); }, zoom, zoomY, reset, idle: () => !sp.view, tap() { if (sp.near) pick(sp.near, true); },
    drag(seconds, pixels) {
      const s = sp.scale;
      if (sp.range) { const up = (pixels / s.plot) * (s.hi - s.lo); sp.range = [s.lo + up, s.hi + up]; }
      if (sp.view) setWindow(s.t0 - seconds, s.t1 - seconds); else redraw();
    } });
  let heads;
  const mark = () => heads.forEach((th) => (th.dataset.k === sp.sort[0] ? th.setAttribute("aria-sort", sp.sort[1] > 0 ? "ascending" : "descending") : th.removeAttribute("aria-sort")));
  const head = h("tr", {}), columns = () => { heads = COLUMNS[sp.mode].map(([k, t]) => h("th", { scope: "col", "data-k": k }, h("button", { type: "button", onclick: () => { sp.sort = [k, sp.sort[0] === k ? -sp.sort[1] : k === "s" ? 1 : -1]; mark(); sp.sorted = 0; paint(); } }, t, SPOKEN[k] && h("span", { class: "sr" }, ` ${SPOKEN[k]}`)))); head.replaceChildren(...heads); mark(); };
  columns();
  e.chips = new Map();
  const choose = (k) => {
    if (k !== sp.cat) { sp.cat = k; sp.picked = null; sp.view = sp.range = null; sp.limit = 30; }
    for (const [id, b] of e.chips) b.setAttribute("aria-pressed", String(id === k));
    e.catButton.replaceChildren(h("span", { class: "long" }, "Category: "), catName(k));
  };
  e.choose = choose;
  const open = (on) => { e.cats.hidden = !on; e.catButton.setAttribute("aria-expanded", String(on));
    if (!on) return;
    /* It floats under its button, so nothing on the page moves. */
    const b = e.catButton.getBoundingClientRect(), s = e.stage.getBoundingClientRect(), below = innerHeight - b.bottom - 20;
    e.cats.style.setProperty("--top", `${b.bottom - s.top + e.stage.scrollTop + 6}px`);
    e.cats.style.setProperty("--room", `${Math.max(280, below)}px`);
    (e.chips.get(sp.cat) || e.catButton).focus({ preventScroll: true });
  };
  sp.outside = (target) => { if (!e.cats.hidden && !e.cats.contains(target) && !e.catButton.contains(target)) open(false); };
  e.catButton = h("button", { type: "button", class: "cat-button", "aria-expanded": "false", "aria-controls": "cats", onclick: () => open(e.cats.hidden) });
  const chip = ([id, text]) => { const b = h("button", { type: "button", onclick: () => { choose(id); open(false); e.catButton.focus(); series(); } }, text, h("span", { class: "num" })); e.chips.set(id, b); return b; };
  const ready = cats().length > 40, stocks = cats().some((c) => c.id === "stock"); // Lists still being collected would make these two wrong.
  const groups = [["General", GENERAL.filter(([k]) => (k !== "other" || ready) && (k !== "nostock" || stocks))], ...[...new Set(cats().map((c) => c.group))].map((g) => [g, cats().filter((c) => c.group === g).map((c) => [c.id, c.name])])];
  e.cats = h("div", { class: "cats panel", id: "cats", hidden: true, role: "dialog", "aria-label": "Choose a category" }, h("div", { class: "cats-head" }, h("h2", {}, "Choose a category"), tool("Close", () => { open(false); e.catButton.focus(); })), groups.map(([g, list]) => h("section", {}, h("h3", {}, g), h("div", { class: "chips", role: "group", "aria-label": g }, list.map(chip)))));
  sp.closeCats = (ev) => { if (ev.key === "Escape" && !e.cats.hidden) { ev.stopPropagation(); open(false); e.catButton.focus(); } };
  if (!e.chips.has(sp.cat)) sp.cat = "all";
  choose(sp.cat);
  if (!markets().some((m) => m.id === market.ex)) Object.assign(market, { ex: "binance", kind: "perp" });
  const trade = (change) => {
    Object.assign(market, change);
    try { localStorage.setItem("market", `${market.ex}|${market.kind}`); } catch { /* Lasts until the app is closed. */ }
    for (const [k, b] of kinds) b.setAttribute("aria-pressed", String(k === market.kind));
    sp.picked = null; sp.view = sp.range = null; sp.limit = 30;
    series();
  };
  const kinds = Object.keys(KINDS).map((k) => [k, h("button", { type: "button", "aria-pressed": String(k === market.kind), onclick: () => trade({ kind: k }) }, k === "spot" ? "Spot" : "Perpetual")]);
  const where = h("select", { "aria-label": "Exchange", onchange: (ev) => trade({ ex: ev.target.value }) }, markets().map((m) => h("option", { value: m.id }, m.name)));
  where.value = market.ex;
  /* Coins, or one line per category. Each has its own buttons. */
  const show = (mode) => {
    if (mode !== sp.mode) { sp.mode = mode; sp.picked = sp.hover = null; sp.view = sp.range = null; sp.sort = ["v", -1]; sp.rows = []; sp.data = new Map(); try { localStorage.setItem("chart", mode); } catch { /* Lasts until the app is closed. */ } }
    for (const [k, b] of modes) b.setAttribute("aria-pressed", String(k === mode));
    open(false);
    e.stage.classList.toggle("by-category", mode === "cats");
    e.catButton.hidden = e.sizes.hidden = e.lower.hidden = mode === "cats";
    e.sets.hidden = e.proof.hidden = e.heat.hidden = mode !== "cats"; e.strong.hidden = mode === "cats";
    const t = app.rotation;
    e.proof.textContent = `${t ? `We tested this on ${t.tested_days} past days${t.per_line ? `, with the ${t.per_line} most traded coins of each category` : ""}. After money seemed to move into a category, it beat the average category the next day ${whole(t.into.ahead)} of the time, about the same as a coin flip. ` : ""}Use this to see what is strong now, not to decide long or short. Check LONG, SHORT or WAIT first.`;
    e.body.replaceChildren(); columns();
    sp.sorted = sp.drawn = 0;
  };
  const modes = [["coins", "Coins"], ["cats", [h("span", { class: "long" }, "Category rotation"), h("span", { class: "short" }, "Categories")]]].map(([k, t]) => [k, h("button", { type: "button", onclick: () => { show(k); series(); } }, t)]);
  /* A phone keeps the less used buttons behind Options, so the chart starts higher. */
  const options = h("button", { type: "button", class: "options", "aria-expanded": "false", onclick: () => { const on = e.stage.classList.toggle("options-open"); options.setAttribute("aria-expanded", String(on)); center(); redraw(); } }, "Options");
  e.show = show;
  e.sizes = dropdown(SIZES, sp.size, (k) => { sp.size = k; series(); }, "Lines");
  if (!LINE_SETS().some(([k]) => k === sp.set)) sp.set = "all";
  e.sets = dropdown(LINE_SETS(), sp.set, (k) => { sp.set = k; sp.picked = null; sp.view = sp.range = null; heat.drawn = 0; series(); }, "Lines");
  const r = app.radar.rising;
  sp.root = h("div", {}, h("h1", {}, "Spaghetti Chart"), h("p", { class: "about muted" }, "Which coins are stronger or weaker than the rest."), e.status, e.problem, e.summary,
    e.stage = h("div", { class: "stage" }, h("div", { class: "toolbar" }, h("div", { class: "pair" }, h("div", { class: "chips seg", role: "group", "aria-label": "What the lines are" }, modes.map(([, b]) => b)), e.catButton),
      h("div", { class: "pair" }, where, h("div", { class: "chips seg", role: "group", "aria-label": "Type of market" }, kinds.map(([, b]) => b)), options),
      h("div", { class: "chips tools", role: "group", "aria-label": "View" }, tool("+", () => zoom(0.7), "Zoom in"), tool("−", () => zoom(1.4), "Zoom out"), tool("Reset", reset),
        e.tableButton = h("button", { type: "button", onclick: () => showTable(!sp.table) }, "Table"), e.full = tool("Full screen", () => fullScreen(e.stage, e.full, (on) => {
          /* Full screen starts with the chart alone. The table comes back afterwards. */
          if (on && !sp.big) { sp.tableBefore = sp.table; showTable(false); } else if (!on) showTable(sp.tableBefore);
          sp.big = on; redraw();
        }))),
      h("div", { class: "picks line-picks" }, framePicker(Object.keys(SPANS), () => sp.span, (k) => { sp.span = k; sp.view = sp.range = null; try { localStorage.setItem("chartSpan", k); } catch { /* Lasts until the app is closed. */ } series(); }), e.find = lineSearch()),
      h("div", { class: "extra" }, e.sizes, e.sets, dropdown(LOOKS, sp.look, (k) => { sp.look = k; sp.drawn = 0; paint(); }, "Colors"))),
      e.cats, h("div", { class: "spag" }, h("div", { class: "panel" }, box, e.wait = h("p", { class: "wait", role: "status" }, "Loading the chart…")), h("div", { class: "screener", tabindex: 0, role: "region", "aria-label": "Coins from the chart" }, h("table", {}, h("thead", {}, head), e.body)))), e.catLine, e.note, e.detail, e.heat = heatmap(), e.market,
    h("details", {}, h("summary", {}, "What do the words and numbers mean?"), h("dl", {}, [["Spot and perpetual", "Spot means you buy the coin itself, so you gain only when it rises. A perpetual, also called futures, lets you go long or short, often with borrowed money, so you can lose your whole deposit quickly."], ["Categories", "Groups of similar coins, from CoinGecko. The number is the 24-hour change of the middle coin: half of the group did better and half did worse. A coin can be in several groups."], ["Category rotation", `Each line is one category: the average of all its coins together, without the most extreme tenth on each side, so one wild coin does not bend it. When one line climbs while others fall, traders may be moving between them.`], ["Buyers", "How far buying is ahead of selling on Binance spot in this view, counting trades that took the offered price. Above 0% means more buying."], ["Volume", "How much the category's share of all trading changed in the last quarter of this view, compared with the rest of it."], ["Heatmap", "One box is one category. Green rose and red fell since the start of the chosen time, and stronger color means a bigger move. A category's number is the average of all its coins, without the top and bottom tenth. Tap a box for its coins. The volume number compares trading with the usual pace of the last 7 days. In the coin list, a bold outline means at least 3 times the usual volume: somebody is trading much more than normal, but nobody can see who."], ["Moving into, out of", "Into: the line is above the average, buyers lead and its share of trading is growing. Out of: the line is below the average and sellers lead. It describes what already happened and is not a forecast."], ["Δ", "Price change in this view. The top coins are the strongest and the bottom coins are the weakest."], ["r", "Correlation. Near 1 means the coin moves together with the average of the charted coins. Near 0 means it goes its own way."],
      ["RSI", "Speed of recent moves, from 0 to 100, over 14 candles. Above 70 is often called overbought, below 30 oversold. Neither one means the price must turn."], ["β", "Beta. 1.5 means it usually moves 1.5 times as much as the average, in both directions."], ["Bars beside the chart", "How many coins are at each level."]].map(([a, b]) => [h("dt", {}, a), h("dd", {}, b)]))),
    e.proof = h("p", {}), e.strong = h("p", { class: "small muted" }, `Strong means it rose more than the other coins so far. It is not a reason to buy.${r ? ` In our past study, coins already rising more than usual rose again the next day only ${whole(r.up)} of the time.` : ""} Check LONG, SHORT or WAIT first.`),
    e.lower = h("details", { class: "sect", open: folds.has("all-coins"), ontoggle: (ev) => { folds[ev.currentTarget.open ? "add" : "delete"]("all-coins"); } }, h("summary", {}, e.title = h("span", {}, "All coins, last 24 hours")), e.fresh,
    h("label", { class: "search" }, h("span", { class: "sr" }, "Find a coin"), h("input", { type: "search", placeholder: "Find a coin", autocomplete: "off", value: sp.query, oninput: (ev) => { sp.query = ev.target.value; sp.limit = 30; sp.sorted = 0; paint(); } })),
    button(ORDERS, sp.order, (k) => { sp.order = k; sp.limit = 30; sp.sorted = 0; paint(); }, "Order"), e.count, e.all, e.more));
  e.stage.addEventListener("keydown", sp.closeCats);
  sp.big = false;
  show(sp.mode);
  showTable(sp.table);
  if (live.full) setTimeout(() => { if (sp.root?.isConnected) series(); }); // What is already here shows at once. New prices follow.
  start();
  return sp.root;
}
/* Finds one coin and makes its line stand out. A coin that is not in the chart yet is loaded for it. */
function lineSearch() {
  let found = [], at = 0;
  const list = h("ul", { class: "found", id: "found", role: "listbox", "aria-label": "Coins", hidden: true }), box = h("input", { type: "search", role: "combobox", placeholder: "Find a coin in the chart", autocomplete: "off", spellcheck: "false", "aria-expanded": "false", "aria-controls": "found", "aria-autocomplete": "list" });
  const close = () => { list.hidden = true; box.setAttribute("aria-expanded", "false"); box.removeAttribute("aria-activedescendant"); };
  const mark = () => { [...list.children].forEach((li, i) => li.setAttribute("aria-selected", String(i === at))); if (found.length) { box.setAttribute("aria-activedescendant", `found-${at}`); list.children[at].scrollIntoView({ block: "nearest" }); } };
  const take1 = (s) => { close(); box.value = s; if (rotating()) { sp.el.show("coins"); sp.picked = null; } if (sp.picked !== s) pick(s, true); };
  const look = () => {
    const q = box.value.trim().toUpperCase();
    if (!q) { close(); if (sp.picked && !rotating()) pick(sp.picked, true); return; }
    const rank = (s) => (s === q ? 0 : s.startsWith(q) ? 1 : s.includes(q) ? 2 : nameOf(s).toUpperCase().includes(q) ? 3 : 9);
    found = tradable().map(([s, c]) => [s, c, rank(s)]).filter((x) => x[2] < 9).sort((a, b) => a[2] - b[2] || b[1].q - a[1].q).slice(0, 8); at = 0;
    list.replaceChildren(...(found.length ? found.map(([s, c], i) => h("li", { id: `found-${i}`, role: "option", onpointerdown: (e) => e.preventDefault(), onclick: () => take1(s) }, h("span", {}, h("strong", {}, s), h("span", { class: "small muted" }, nameOf(s))), h("span", { class: "small num" }, change(change24(c)), h("span", { class: "muted" }, " 24 hr"))))
      : [h("li", { class: "empty", role: "presentation" }, live.full ? `No coin with that name on ${marketName()} here.` : "The coins are still loading.")]));
    list.hidden = false; box.setAttribute("aria-expanded", "true"); mark();
  };
  box.addEventListener("input", look);
  box.addEventListener("focus", () => box.select());
  box.addEventListener("blur", close);
  box.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !list.hidden) { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Enter" && !list.hidden && found[at]) { e.preventDefault(); take1(found[at][0]); }
    else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !list.hidden && found.length) { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : -1) + found.length) % found.length; mark(); }
  });
  const wrap = h("div", { class: "search line-search" }, h("label", {}, h("span", { class: "sr" }, "Find a coin in the chart"), box), list);
  wrap.sync = () => { const s = rotating() ? "" : sp.picked || ""; if (document.activeElement !== box && box.value !== s) box.value = s; }; // It also follows a press on a line.
  return wrap;
}
try { const k = localStorage.getItem("chartSpan"); if (SPANS[k]) sp.span = k; } catch { /* Starts on 15m. */ }
/* Reads the coins of the chart ahead, once another page has settled, so the chart is ready when it is opened. */
function readAhead() {
  if (live.full || document.hidden || paused() || navigator.connection?.saveData || sp.root?.isConnected || rotating()) return;
  start();
}
setTimeout(readAhead, 3500);
setInterval(() => { if (!document.hidden && sp.root && sp.root.isConnected && Date.now() - sp.loaded > 300000 && !sp.waiting) start(); }, 30000);

async function pick(s, stay) {
  sp.picked = sp.picked === s ? null : s;
  sp.drawn = 0;
  if (sp.picked && !rotating() && !sp.data.has(s)) await series(); else paint();
  if (sp.picked && !stay) sp.el.svg.closest(".panel").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function rsi(closes, n = 14) {
  if (closes.length <= n) return null;
  let up = 0, down = 0;
  closes.slice(1).forEach((c, i) => { const d = c - closes[i], u = Math.max(d, 0), l = Math.max(-d, 0); if (i < n) { up += u / n; down += l / n; } else { up = (up * (n - 1) + u) / n; down = (down * (n - 1) + l) / n; } });
  return up + down ? (100 * up) / (up + down) : 50;
}
/* Every charted coin with the live price as its last candle, strongest first. r and β compare candle returns with the average coin. */
function standing() {
  const now = Date.now() / 1000;
  let rows = [...sp.data].filter(([s]) => live.coins.has(s)).map(([s, d]) => { const p = live.coins.get(s).p, closes = [...d.closes, p]; return { s, whole: d.whole, flow: d.flow, points: [...d.points, [now, p / d.base - 1]], v: p / d.base - 1, rsi: rsi(closes), ret: closes.slice(1).map((c, i) => c / closes[i] - 1), r: null, b: null }; });
  if (rotating()) {
    rows = lines(rows);
    sp.average = rows.length ? rows[0].points.map((p, i) => [p[0], rows.reduce((a, r) => a + r.points[i][1], 0) / rows.length, p[2]]) : [];
    sp.mean = sp.average.length ? sp.average.at(-1)[1] : 0;
    return rows.sort((a, b) => b.v - a.v);
  }
  const length = Math.max(0, ...rows.map((r) => r.ret.length)), full = rows.filter((r) => r.whole && r.ret.length === length), size = full.length || 1, avg = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const market = Array.from({ length }, (_, i) => full.reduce((a, r) => a + r.ret[i], 0) / size), mm = avg(market), vm = avg(market.map((x) => (x - mm) ** 2));
  for (const r of full) { const m = avg(r.ret), cov = avg(r.ret.map((x, i) => (x - m) * (market[i] - mm))), vr = avg(r.ret.map((x) => (x - m) ** 2)); if (vm && vr) { r.b = cov / vm; r.r = cov / Math.sqrt(vm * vr); } }
  sp.average = full.length ? full[0].points.map((p, i) => [p[0], full.reduce((a, r) => a + (r.points[i] || r.points.at(-1))[1], 0) / size, p[2]]) : [];
  sp.mean = sp.average.length ? sp.average.at(-1)[1] : 0;
  return rows.sort((a, b) => b.v - a.v);
}
function paint() {
  const e = sp.el, period = SPANS[sp.span][4], size = sp.data.size, resort = Date.now() - sp.sorted > 5000; // Rows change place every 5 seconds, not every second, so they can be tapped.
  e.problem.hidden = !sp.problem; e.problem.textContent = sp.problem; e.find.sync();
  if (Date.now() - sp.drawn >= (rotating() ? 2000 : size > 150 ? 5000 : size > 60 ? 3000 : 900)) { sp.drawn = Date.now(); sp.rows = standing(); paintBack(); paintFront(); }
  const rows = sp.rows || [], names = (list) => list.map((r) => `${r.s} ${pct(r.v)}`).join(", ");
  e.summary.textContent = rows.length > 5 ? `Strongest: ${names(rows.slice(0, 3))}. Weakest: ${names(rows.slice(-3).reverse())}.` : "";
  screener(rows, resort);
  if (resort) {
    const every = tradable(), own = inCat(sp.cat), name = catName(sp.cat);
    const scores = new Map([...e.chips].map(([id, b]) => { const mine = inCat(id), list = every.filter(([s]) => mine(s)), v = middle(list); b.disabled = !list.length; b.lastChild.replaceChildren(v === null ? "" : change(v)); return [id, list.length > 4 ? v : null]; }));
    const ranked = cats().map((c) => [c.name, scores.get(c.id)]).filter((x) => x[1] !== null).sort((a, b) => b[1] - a[1]);
    e.catLine.textContent = rotating() ? (sp.waiting ? "The lines still move a little while the rest of the coins load." : rows.length ? rotation(rows) : "") : ranked.length > 1 ? `Strongest category: ${ranked[0][0]} ${pct(ranked[0][1])}. Weakest: ${ranked.at(-1)[0]} ${pct(ranked.at(-1)[1])}. Last 24 hours.` : "";
    e.title.textContent = `${name}${home() ? "" : ` on ${marketName()}`}, last 24 hours`;
    marketNote();
    const q = sp.query.trim().toUpperCase(), all = every.filter(([s]) => own(s)), fresh = [...live.coins].filter(([s, c]) => c.fresh && c.q > 0 && !app.live.exclude.includes(s));
    let list = all.filter(([s]) => !q || s.toUpperCase().includes(q) || nameOf(s).toUpperCase().includes(q) || (q.length > 1 && catsOf(s).some((c) => c.toUpperCase().includes(q))));
    if (sp.order === "new") list = list.filter(([, c]) => c.fresh);
    list.sort((a, b) => (sp.order === "volume" ? b[1].q - a[1].q : (change24(b[1]) - change24(a[1])) * (sp.order === "weak" ? -1 : 1)));
    e.fresh.textContent = !live.full ? "" : fresh.length ? `New on Binance in the last 24 hours: ${fresh.map(([s]) => s).join(", ")}.` : "No new coins on Binance in the last 24 hours. A new one appears here as soon as it starts trading.";
    e.count.textContent = live.full ? `${list.length} coin${list.length === 1 ? "" : "s"}${list.length > sp.limit ? `, showing ${sp.limit}` : ""}.` : "Loading coins…";
    e.more.hidden = list.length <= sp.limit;
    fill(e.all, list.slice(0, sp.limit).map(([s]) => s));
    if (rows.length) sp.sorted = Date.now();
  } else fill(e.all, false);
  const r = rows.find((x) => x.s === sp.picked);
  if (rotating()) return groupDetail(r, period);
  e.detail.hidden = !r;
  if (r) {
    const d = plan(r.s), gap = r.v - sp.mean, own = app.assets.some((a) => a.symbol === r.s && a.class === "crypto") || app.radar.rows.some((x) => x.symbol === r.s && x.class === "crypto");
    const key = `${r.s}${own}`;
    if (e.detail.dataset.key !== key) {
      e.detail.dataset.key = key;
      e.detail.replaceChildren(h("div", { class: "tv-head" }, h("h2", {}, r.s, nameOf(r.s) && h("span", { class: "muted" }, ` ${nameOf(r.s)}`)), tvGo(tvName(r.s, "binance", true), r.s, "4h")), h("p", {}), h("p", { class: "small muted" }, `Category: ${catsOf(r.s).join(", ") || "Other"}.`), h("p", { class: "small muted" }, `Available on: ${venues(r.s)}.`), h("p", {}, "Long or short? ", h("strong", {}, action(own ? d : { direction: 0 })), own ? `. ${d.why}` : ". Nothing unusual was found, or it trades too little for us to study."),
        own ? h("p", {}, h("a", { href: `#/asset/${encodeURIComponent(r.s)}` }, `Open ${r.s}`)) : h("p", {}, chartLink(r.s, `Open the ${r.s} chart`)), h("button", { type: "button", class: "more", onclick: () => pick(r.s, true) }, "Clear selection"));
    }
    e.detail.children[1].textContent = `${pct(r.v)} in ${period}${r.whole ? "" : ", counted from its first trade"}. That is ${Math.abs(gap * 100).toFixed(1)} points ${gap >= 0 ? "stronger" : "weaker"} than the average of the charted coins.`;
  } else e.detail.dataset.key = "";
}
/* The chosen category: its numbers and the coins behind its line. */
function groupDetail(r, period) {
  const box = sp.el.detail;
  box.hidden = !r;
  box.dataset.key = r ? `group ${r.s}` : "";
  if (!r || (Date.now() - (sp.told || 0) < 5000 && sp.toldOf === r.s) || box.contains(document.activeElement)) return;
  sp.told = Date.now(); sp.toldOf = r.s;
  const gap = (r.v - sp.mean) * 100;
  box.replaceChildren(h("h2", {}, r.s), h("p", {}, `${pct(r.v)} in ${period}. That is ${Math.abs(gap).toFixed(1)} points ${gap >= 0 ? "stronger" : "weaker"} than the average line.`),
    h("p", {}, r.net === null ? "" : `${r.net >= 0 ? "Buyers" : "Sellers"} lead by ${Math.abs(r.net * 100).toFixed(1)}%.${r.share === null ? "" : ` Its share of trading ${r.share >= 0 ? "grew" : "shrank"} by ${Math.abs(r.share * 100).toFixed(0)}% lately.`}`),
    r.n > 1 ? h("p", {}, `Coins in this line: ${[...r.members].sort((a, b) => b.v - a.v).map((m) => `${m.s} ${pct(m.v)}`).join(", ")}.`) : "",
    r.id ? h("button", { type: "button", class: "more", onclick: () => { sp.el.choose(r.id); sp.el.show("coins"); series(); sp.el.stage.scrollIntoView({ block: "start" }); } }, `Show all ${r.s} coins in the chart`) : "", h("button", { type: "button", class: "more", onclick: () => pick(r.s, true) }, "Clear selection"));
}
/* Heatmap under Category rotation: every coin of every category, colored by its live change since the start of the chosen time.
   Start prices and volume come from Binance once a minute, and the price itself is live. */
const WINDOWS = [["5m", "5 min", 300], ["15m", "15 min", 900], ["30m", "30 min", 1800], ["1h", "1 hour", 3600], ["4h", "4 hours", 14400], ["12h", "12 hours", 43200], ["1d", "24 hours", 86400], ["3d", "3 days", 259200], ["7d", "7 days", 604800]];
const heat = { win: "1h", from: new Map(), busy: "", problem: "", open: null, order: "", sorted: 0, drawn: 0, UNUSUAL: 3 };
try { const w = localStorage.getItem("heat"); if (WINDOWS.some(([k]) => k === w)) heat.win = w; } catch { /* Starts at 1 hour. */ }
const plain = (s) => /^[A-Z0-9]+$/.test(s); // Binance refuses other letters in this request.
async function opens(win) {
  const out = new Map(), coins = tradable().map(([s]) => s), latin = coins.filter(plain), sec = WINDOWS.find(([k]) => k === win)[2], parts = [];
  for (let i = 0; i < latin.length; i += 100) parts.push(latin.slice(i, i + 100));
  await Promise.all([...parts.map(async (part) => {
    for (const r of await get(`${REST}/ticker?windowSize=${win}&type=MINI&symbols=${encodeURIComponent(JSON.stringify(part.map((s) => `${s}USDT`)))}`)) out.set(r.symbol.slice(0, -4), { o: +r.openPrice, q: +r.quoteVolume, young: r.firstId === 0 });
  }), ...coins.filter((s) => !plain(s)).map(async (s) => {
    try { const [k] = await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=1m&startTime=${Date.now() - sec * 1000}&limit=1`); if (k) out.set(s, { o: +k[1], q: null }); } catch { /* Shown without a number. */ }
  })]);
  return out;
}
async function warm() {
  const place = `${market.ex}|${market.kind}`, win = heat.win, key = `${place}|${win}`, week = `${place}|7d`, old = (k, ms) => !heat.from.has(k) || Date.now() - heat.from.get(k).at > ms;
  if (heat.busy === key || !live.full || sp.waiting /* The chart goes first. */ || !(old(key, 180000) || old(week, 3600000)) || Date.now() < (heat.again || 0)) return;
  heat.busy = key;
  try {
    const [now, usual] = await Promise.all([old(key, 180000) ? opens(win) : null, win !== "7d" && old(week, 3600000) ? opens("7d") : null]);
    if (now) heat.from.set(key, { at: Date.now(), m: now });
    if (usual) heat.from.set(week, { at: Date.now(), m: usual });
    heat.problem = "";
  } catch { heat.problem = whyNot("Could not load the start prices. Trying again in 20 seconds."); heat.again = Math.max(Date.now() + 20000, gate.until); }
  if (heat.busy === key) heat.busy = "";
  heat.drawn = 0;
}
/* Change since the start, and volume against the coin's own average pace over the last 7 days. */
function heatOf(s) {
  const place = `${market.ex}|${market.kind}`, a = heat.from.get(`${place}|${heat.win}`)?.m.get(s), w = heat.from.get(`${place}|7d`)?.m.get(s), c = live.coins.get(s), sec = WINDOWS.find(([k]) => k === heat.win)[2];
  if (!a || !a.o || !c) return null;
  return { v: c.p / a.o - 1, q: a.q, x: heat.win !== "7d" && w && w.q && a.q !== null && !w.young ? a.q / ((w.q * sec) / 604800) : null };
}
const many = (x) => (x === null ? "" : `${x >= 10 ? Math.round(x) : x.toFixed(1)}× vol`);
function heatmap() {
  const e = heat.el = { status: h("p", { class: "small muted" }), hot: h("p", {}), cold: h("p", {}), top: h("div", { class: "tiles groups" }), list: h("div", {}) };
  heat.order = ""; heat.open = null;
  return h("section", { class: "heatmap" }, h("h2", {}, "Category heatmap"), h("div", { class: "heat-bar" },
    button(WINDOWS.map(([k, t]) => [k, t]), heat.win, (k) => { heat.win = k; heat.order = ""; heat.drawn = heat.again = 0; try { localStorage.setItem("heat", k); } catch { /* Lasts until the app is closed. */ } warm(); paintHeat(); }, "Heatmap time")),
    e.status, e.top, e.list, e.hot, e.cold);
}
const tile = (key, name, onclick, label) => h("button", { type: "button", class: "tile", "data-k": key, "aria-label": label, onclick }, h("span", { class: "tile-name" }, name), h("span", { class: "tile-v" }, "–"), h("span", { class: "tile-x" }));
/* One tile is one category. Its coins show only after a tap. */
function openGroup(id) {
  heat.open = heat.open === id ? null : id;
  heat.order = ""; heat.drawn = 0;
  paintHeat();
  if (heat.open) heat.el.list.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
function paintHeat() {
  const e = heat.el;
  if (!e || !rotating() || !e.top.isConnected || Date.now() - heat.drawn < 2000) return;
  if (e.top.getBoundingClientRect().top > innerHeight * 2.5) return; // Far below the screen: no work yet.
  warm();
  heat.drawn = Date.now();
  const at = heat.from.get(`${market.ex}|${market.kind}|${heat.win}`), period = WINDOWS.find(([k]) => k === heat.win)[1];
  e.status.textContent = heat.problem || (at ? `Change in the last ${period}. Each box is one category with all its coins together. Tap a box to see its coins. Prices are live, and volume is updated every minute. "2× vol" means twice the usual trading for that long.` : "Loading the heatmap…");
  if (!at) return;
  const now = new Map(tradable().map(([s, c]) => [s, { ...heatOf(s), day: c.q }]).filter(([, x]) => x.v !== undefined));
  const sizes = [...now.values()].map((x) => Math.abs(x.v)).sort((a, b) => a - b), full = Math.max(0.004, sizes[Math.floor(sizes.length * 0.93)] || 0);
  const key = [market.ex, market.kind, heat.win, sp.set, heat.open, now.size].join("|"), busy = e.list.contains(document.activeElement) || e.top.contains(document.activeElement) || e.list.matches(":hover") || e.top.matches(":hover");
  /* Tiles change place every 30 seconds, and never under a finger. */
  if (heat.order !== key || (!busy && Date.now() - heat.sorted > 30000)) {
    heat.order = key; heat.sorted = Date.now();
    heat.groups = groups().map((g) => ({ ...g, id: g.id || g.name, coins: g.coins.filter((s) => now.has(s)).sort((a, b) => now.get(b).v - now.get(a).v) })).filter((g) => g.coins.length);
    for (const g of heat.groups) g.v = typical(g.coins.map((s) => now.get(s).v));
    heat.groups.sort((a, b) => b.v - a.v);
    const focus = document.activeElement?.closest?.(".heatmap .tile")?.dataset.k, scroll = scrollY;
    e.top.replaceChildren(...heat.groups.map((g) => { const b = tile(`g ${g.id}`, g.name, () => openGroup(g.id), null); b.setAttribute("aria-expanded", String(heat.open === g.id)); return b; }));
    const g = heat.groups.find((x) => x.id === heat.open);
    e.list.replaceChildren(...(g ? [h("section", { class: "heat-group panel" }, h("h3", {}, g.name, h("span", { class: "num", "data-g": g.id }), h("span", { class: "small muted" }, `${g.coins.length} coin${g.coins.length === 1 ? "" : "s"}`), h("button", { type: "button", class: "heat-close", onclick: () => openGroup(g.id) }, "Close")),
      h("div", { class: "tiles" }, g.coins.map((s) => tile(`${g.id} ${s}`, s, () => showCoin(s, g.id), null))))] : []));
    if (focus) document.querySelector(`.heatmap .tile[data-k="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
    if (scrollY !== scroll) scrollTo(0, scroll);
  }
  const show = (v) => pct(Math.abs(v) < 0.5 / 10 ** (digits + 2) ? 0 : v, digits);
  const color = (b, v, top = full) => { b.style.setProperty("--heat", `${Math.round(Math.min(1, Math.abs(v) / top) * 100)}%`); b.dataset.way = v > 0 ? "up" : v < 0 ? "down" : ""; }, digits = full < 0.02 ? 2 : 1;
  const set = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const byId = new Map(heat.groups.map((g) => { const l = g.coins.filter((s) => now.has(s)).map((s) => now.get(s)), q = l.filter((x) => x.x); return [g.id, { v: l.length ? typical(l.map((x) => x.v)) : 0, x: q.length ? typical(q.map((x) => x.x)) : null }]; }));
  const most = Math.max(0.001, ...[...byId.values()].map((x) => Math.abs(x.v)).sort((a, b) => a - b).slice(0, Math.ceil(byId.size * 0.93))); // Categories move less than single coins, so they get their own color scale.
  for (const b of e.top.children) { const x = byId.get(b.dataset.k.slice(2)); color(b, x.v, most); set(b.children[1], show(x.v)); set(b.children[2], many(x.x)); }
  for (const el of e.list.querySelectorAll("[data-g]")) el.replaceChildren(change(byId.get(el.dataset.g).v));
  for (const b of e.list.querySelectorAll(".tile")) { const x = now.get(b.dataset.k.slice(b.dataset.k.indexOf(" ") + 1)); if (!x) continue; color(b, x.v); set(b.children[1], show(x.v)); set(b.children[2], many(x.x)); b.classList.toggle("unusual", x.x >= heat.UNUSUAL); }
  /* Unusual: at least 3 times its usual trading, a clear move, and enough money to matter. */
  const odd = [...now].filter(([, x]) => x.x >= heat.UNUSUAL && x.q >= 50000 && Math.abs(x.v) >= Math.max(0.005, full / 2)), say = (l) => l.sort((a, b) => Math.abs(b[1].v) - Math.abs(a[1].v)).slice(0, 8).map(([s, x]) => `${s} ${pct(x.v)} (${many(x.x)})`).join(", ");
  const up = odd.filter(([, x]) => x.v > 0), down = odd.filter(([, x]) => x.v < 0), none = heat.win === "7d" ? "not measured for 7 days, because that is the average itself" : "none right now";
  e.hot.replaceChildren(h("strong", {}, "Pumping with unusual volume: "), `${say(up) || none}.`);
  e.cold.replaceChildren(h("strong", {}, "Falling with unusual volume: "), `${say(down) || none}.`);
}
setInterval(() => { if (!document.hidden && sp.root && sp.root.isConnected) paintHeat(); }, 1000);
/* From a tile to that coin in the Coins chart. */
function showCoin(s, id) {
  sp.el.choose(sp.el.chips.has(id) ? id : "all");
  sp.el.show("coins");
  sp.picked = s;
  series();
  sp.el.stage.scrollIntoView({ block: "start" });
}
/* What the chosen exchange has, what is new there, and what cannot be charted. */
function marketNote() {
  const box = sp.el.market, m = exchange(), k = market.kind, rest = m[`${k}Rest`] || [], others = m[`${k}Others`] || rest.length, fresh = newHere(), own = listed.get(market.ex), all = onKind(m, k), key = home() ? "" : `${market.ex}${k}${k === "perp" ? own?.at : ""}${all.length}|${others}|${fresh.join()}`;
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  if (!key) return box.replaceChildren();
  if (!all.length) return box.replaceChildren(h("p", {}, `The list of ${marketName()} coins is still being collected.`));
  box.replaceChildren(h("p", {}, fresh.length ? `New on ${marketName()}, found in the last 3 days: ${fresh.map((s) => { const x = k === "perp" && own?.found?.get(s); return x ? `${s} at ${price(x.p)} (${pct(x.move)} in 24 hours)` : s; }).join(", ")}.` : `No new coins found on ${marketName()} in the last 3 days.`), tuck("market", `About the coins on ${marketName()}`, h("p", {}, `${all.length} coins on ${marketName()} are also on Binance spot, so they have live prices here. The price on ${marketName()} can differ a little.`),
    k === "perp" ? h("p", { class: "small muted" }, own?.at ? `Coin list checked at ${when(own.at / 1000, { hour: "numeric", minute: "2-digit" })}. It is checked every 10 minutes while this page is open, and new coins are added by themselves.` : "Checking for new coins…") : "",
    rest.length ? h("details", {}, h("summary", {}, `${others} more on ${marketName()} without a live price here`), h("p", { class: "small muted" }, `Binance spot does not sell these, so they are not in the chart: ${rest.join(", ")}${others > rest.length ? ` and ${others - rest.length} more` : ""}.`)) : ""));
}
function screener(rows, resort) {
  const body = sp.el.body, by = new Map(rows.map((r) => [r.s, r])), [k, way] = sp.sort, have = new Map([...body.children].map((tr) => [tr.dataset.s, tr]));
  if (resort) {
    const list = [...rows].sort((a, b) => (k === "s" ? a.s.localeCompare(b.s) * way : a[k] === null ? 1 : b[k] === null ? -1 : (a[k] - b[k]) * way)).map((r) => r.s);
    if (list.length !== body.children.length || list.some((s, i) => body.children[i].dataset.s !== s)) {
      const focused = body.contains(document.activeElement) ? document.activeElement.closest("tr").dataset.s : null;
      body.replaceChildren(...list.map((s) => have.get(s) || h("tr", { "data-s": s, style: `--c:${tagColor(s)}`, onclick: () => pick(s, true) }, h("th", { scope: "row" }, h("button", { type: "button" }, s)), h("td"), h("td"), h("td"), h("td"))));
      if (focused && by.has(focused)) body.children[list.indexOf(focused)].querySelector("button").focus({ preventScroll: true });
    }
  }
  const two = (x) => (x === null ? "–" : x.toFixed(2).replace("-", "−"));
  for (const tr of body.children) {
    const r = by.get(tr.dataset.s);
    if (!r) continue;
    (rotating() ? [pct(r.v, 2), r.net === null ? "–" : pct(r.net), r.share === null ? "–" : pct(r.share, 0), String(r.n)] : [pct(r.v, 2), two(r.r), r.rsi === null ? "–" : r.rsi.toFixed(0), two(r.b)]).forEach((t, i) => { if (tr.children[i + 1].textContent !== t) tr.children[i + 1].textContent = t; });
    tr.firstChild.firstChild.setAttribute("aria-pressed", String(sp.picked === r.s));
  }
}
/* Reuses each row, so live updates never steal the focus or a tap. order=false only updates numbers. */
function fill(ul, order, value) {
  const have = new Map([...ul.children].map((li) => [li.dataset.s, li]));
  if (order && !(ul.contains(document.activeElement) && order.length === have.size && order.every((s) => have.has(s)))) {
    const same = order.length === have.size && order.every((s, i) => ul.children[i].dataset.s === s);
    if (!same) {
      const focused = ul.contains(document.activeElement) ? document.activeElement.closest("li").dataset.s : null;
      ul.replaceChildren(...order.map((s) => have.get(s) || coinRow(s)));
      if (focused && order.includes(focused)) ul.children[order.indexOf(focused)].firstChild.focus({ preventScroll: true });
    }
  }
  for (const li of ul.children) {
    const c = live.coins.get(li.dataset.s), v = value ? value(li.dataset.s) : c && change24(c);
    if (!c || v === undefined) continue;
    const [, vol, now, move] = li.parts;
    vol.textContent = `${money(c.q)} traded in 24 hr${c.q < MIN_VOLUME ? ". Low volume" : ""}${li.cats ? `. ${li.cats}` : ""}`; now.textContent = price(c.p); move.replaceChildren(change(v));
    li.firstChild.setAttribute("aria-pressed", String(sp.picked === li.dataset.s));
  }
}
function coinRow(s) {
  const parts = [h("span", {}, h("span", { class: "sym" }, s), " ", live.coins.get(s)?.fresh ? h("span", { class: "mixed small" }, "New") : h("span", { class: "muted small" }, nameOf(s))), h("span", { class: "muted small" }), h("span", { class: "num" }), h("span", { class: "num" })];
  const li = h("li", { "data-s": s }, h("button", { type: "button", class: "coin", onclick: () => pick(s) }, parts[0], parts[2], parts[1], parts[3]));
  li.parts = parts; li.cats = catsOf(s).slice(0, 3).join(", ");
  return li;
}

/* Time window. No view means the whole period; end null means it follows the live price. */
function windowNow() {
  const now = Date.now() / 1000, first = Math.min(...sp.rows.map((r) => r.points[0][0])), v = sp.view;
  return v ? { first, now, t1: v.end ?? now, t0: (v.end ?? now) - v.width } : { first, now, t0: first, t1: now };
}
function setWindow(t0, t1) {
  const { first, now } = windowNow(), width = Math.max(SPANS[sp.span][3] * 5, t1 - t0);
  const end = Math.max(first + width, Math.min(now, t1));
  sp.view = width >= (now - first) * 0.995 ? null : { width, end: end >= now - 1 ? null : end };
  redraw();
}
function zoom(f, at) {
  if (!sp.scale) return;
  const { t0, t1 } = windowNow(), c = at ?? t1;
  setWindow(c - (c - t0) * f, c + (t1 - c) * f);
}
function zoomY(f, at) {
  if (!sp.scale) return;
  const { lo, hi } = sp.scale, c = at ?? (lo + hi) / 2;
  sp.range = [c - (c - lo) * f, c + (hi - c) * f];
  redraw();
}
let frame = 0;
function redraw() {
  if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (sp.root && sp.root.isConnected && sp.rows) { paintBack(); paintFront(); } });
}
addEventListener("resize", redraw);

/* Shared by every chart. Drag moves, wheel or pinch zooms, a double tap resets. The scale on the right zooms up and down.
   c: { scale, hover(point), zoom(f, time), zoomY(f, level), drag(seconds, pixels), tap(), reset(), idle() } */
function gestures(box, svg, c) {
  const down = new Map();
  let moved = 0, pinch = 0;
  const at = (e) => { const b = svg.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const time = (x) => { const s = c.scale; return s.t0 + ((x - s.L) / (s.X1 - s.L)) * (s.t1 - s.t0); }, level = (y) => { const s = c.scale; return s.hi - ((y - s.T) / s.plot) * (s.hi - s.lo); };
  box.addEventListener("pointerdown", (e) => { if (e.button) return; if (!down.size) moved = 0; down.set(e.pointerId, at(e)); pinch = 0; c.hover(at(e)); });
  box.addEventListener("pointermove", (e) => {
    const p = at(e), old = down.get(e.pointerId), s = c.scale;
    c.hover(p);
    if (!old || !s) return;
    const dx = p[0] - old[0], dy = p[1] - old[1];
    moved += Math.abs(dx) + Math.abs(dy);
    down.set(e.pointerId, p);
    if (moved < 6) return;
    if (!box.hasPointerCapture(e.pointerId)) box.setPointerCapture(e.pointerId);
    if (down.size === 2) {
      const [a, b] = [...down.values()], gap = Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1]));
      if (pinch) c.zoom(pinch / gap, time(Math.min(s.X1, (a[0] + b[0]) / 2)));
      pinch = gap;
    } else if (old[0] > s.X1) c.zoomY(Math.exp(dy / 200));
    else c.drag((dx / (s.X1 - s.L)) * (s.t1 - s.t0), dy);
  });
  const up = (e) => { down.delete(e.pointerId); pinch = 0; };
  box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
  box.addEventListener("pointerleave", () => { if (!down.size) c.hover(null); });
  svg.addEventListener("click", () => { if (moved < 6 && c.tap) c.tap(); });
  svg.addEventListener("dblclick", c.reset);
  box.addEventListener("wheel", (e) => {
    const s = c.scale, p = at(e);
    if (!s) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { if (c.idle()) return; e.preventDefault(); return c.drag((-e.deltaX / (s.X1 - s.L)) * (s.t1 - s.t0), 0); }
    if (p[0] > s.X1) { e.preventDefault(); return c.zoomY(Math.exp(e.deltaY / 600), level(p[1])); }
    if (e.deltaY > 0 && c.idle() && !box.closest(".filled")) return; // Fully zoomed out: let the page scroll.
    e.preventDefault();
    c.zoom(Math.exp(e.deltaY / 500), time(p[0]));
  }, { passive: false });
  box.addEventListener("keydown", (e) => {
    const s = c.scale, d = s && (s.t1 - s.t0) / 10, act = { ArrowLeft: () => c.drag(d, 0), ArrowRight: () => c.drag(-d, 0), "+": () => c.zoom(0.7), "=": () => c.zoom(0.7), "-": () => c.zoom(1.4), 0: c.reset }[e.key];
    if (s && act) { e.preventDefault(); act(); }
  });
}
/* A curve through every point that never swings past them, so it shows no price that did not happen. */
function curve(pts) {
  const n = pts.length;
  if (n < 3) return pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0] || 1e-6));
  for (let i = 0; i < n; i++) m.push(!i ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  let out = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) { const w = (pts[i + 1][0] - pts[i][0]) / 3; out += `C${(pts[i][0] + w).toFixed(1)},${(pts[i][1] + m[i] * w).toFixed(1)} ${(pts[i + 1][0] - w).toFixed(1)},${(pts[i + 1][1] - m[i + 1] * w).toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`; }
  return out;
}
document.addEventListener("pointerdown", (e) => { if (sp.outside && sp.root && sp.root.isConnected) sp.outside(e.target); });
/* Fills the screen. iPhones cannot do that for a page part, so there it covers the app instead. */
let bigger = null;
function fullScreen(part, button, after = () => {}) {
  if (bigger) return leaveFull();
  bigger = { part, button, after };
  part.classList.add("filled");
  document.documentElement.classList.add("locked");
  button.textContent = "Exit full screen";
  if (part.requestFullscreen) part.requestFullscreen().then(() => after(true), () => {});
  after(true);
}
function leaveFull() {
  if (!bigger) return;
  const { part, button, after } = bigger;
  bigger = null;
  part.classList.remove("filled");
  document.documentElement.classList.remove("locked");
  button.textContent = "Full screen";
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  after(false);
}
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) leaveFull(); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) leaveFull(); });
addEventListener("hashchange", leaveFull);
function reset() { sp.view = sp.range = null; redraw(); }

/* Moves name tags apart as little as possible, so each stays close to the end of its line. */
function spread(tags, gap, top, bottom) {
  const groups = [];
  for (const t of tags) {
    groups.push({ tags: [t], at: t.y });
    for (;;) {
      const b = groups.at(-1), a = groups.at(-2);
      b.at = Math.max(top, Math.min(bottom - (b.tags.length - 1) * gap, b.tags.reduce((sum, x, i) => sum + x.y - i * gap, 0) / b.tags.length));
      if (!a || a.at + a.tags.length * gap <= b.at) break;
      a.tags.push(...b.tags); groups.pop();
    }
  }
  for (const g of groups) g.tags.forEach((t, i) => { t.at = g.at + i * gap; });
}
const TIMES = [60, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800, 1209600, 2592000, 5184000];
function paintBack() {
  const e = sp.el, rows = sp.rows, W = Math.max(270, e.svg.parentNode.clientWidth || 300), small = W < 640;
  const names = rotating() && sp.look !== "ends" ? rows.length * 17 + 52 : 0;
  const H = Math.round(sp.big ? Math.max(200, innerHeight - e.svg.parentNode.getBoundingClientRect().top - 10) : small ? Math.max(names, 420, Math.min(560, innerHeight * 0.62)) : Math.max(names, 460, Math.min(1100, innerHeight - e.svg.parentNode.getBoundingClientRect().top - scrollY - 22)));
  const L = 2, T = 10, B = 26, wideTag = rotating(), TAG = wideTag ? (small ? 92 : 128) : small ? 62 : 92, BARS = small ? 0 : Math.min(150, W * 0.09), AXIS = small ? 0 : 58, LEAD = small ? 14 : 26, X1 = W - TAG - LEAD - 5 - (BARS && BARS + 12) - AXIS, plot = H - T - B;
  e.svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  e.stage.style.setProperty("--h", `${H}px`);
  sp.scale = null;
  e.wait.hidden = rows.length > 1;
  if (rows.length < 2) { e.note.textContent = ""; e.wait.textContent = sp.problem ? "The chart could not be loaded." : sp.waiting || !live.full ? `Loading the chart…${sp.waiting ? ` ${sp.waiting} coin${sp.waiting > 1 ? "s" : ""} left.` : ""}` : "Too few coins trade in this category for a chart."; return e.back.replaceChildren(); }
  const { t0, t1, now } = windowNow(), live1 = t1 >= now - 1;
  /* Only the part in view sets the scale. */
  const shown = rows.map((r, i) => {
    let a = r.points.findIndex((p) => p[0] >= t0), b = live1 ? r.points.length - 1 : r.points.findLastIndex((p) => p[0] <= t1);
    if (a < 0 || b < 0) return null;
    const inside = r.points.slice(a, b + 1), values = inside.map((p) => p[1]);
    return { r, i, v: r.points[b][1], points: r.points.slice(Math.max(0, a - 1), b + 2), max: Math.max(...values), min: Math.min(...values) };
  }).filter((x) => x && Number.isFinite(x.max)).sort((a, b) => b.v - a.v);
  if (shown.length < 2) return e.back.replaceChildren();
  /* One coin that doubled would flatten all the others, so far outliers run off the chart and are named below it. */
  const tops = shown.map((r) => r.max).sort((a, b) => b - a), lows = shown.map((r) => r.min).sort((a, b) => a - b), k = Math.min(Math.max(3, Math.floor(shown.length * 0.04)), shown.length - 1);
  let hi = Math.min(tops[0], Math.max(tops[k] * 1.6, 0.002)), lo = Math.max(lows[0], Math.min(lows[k] * 1.6, -0.002));
  if (hi <= lo) { hi = tops[0]; lo = lows.at(-1); }
  const pad = (hi - lo) * 0.04 || 0.001; hi += pad; lo -= pad;
  if (sp.range) [lo, hi] = sp.range;
  const x = (t) => L + ((t - t0) / (t1 - t0)) * (X1 - L), y = (v) => T + (1 - (v - lo) / (hi - lo)) * plot, edge = (v) => Math.min(H - B, Math.max(T, y(v)));
  const path = (pts) => {
    if (pts.length < 3 || rows.length > 150) return pts.map((p, i) => `${!i || p[2] ? "M" : "L"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
    const parts = [];
    for (const p of pts) { if (!parts.length || p[2]) parts.push([]); parts.at(-1).push([x(p[0]), y(p[1])]); }
    return parts.map(curve).join("");
  };
  sp.scale = { W, H, L, T, B, X1, AXIS, plot, t0, t1, lo, hi, x, y, path };
  const n = Math.min(5, Math.floor(shown.length / 2)), ends = sp.look === "ends", isEnd = (i) => i < n || i >= shown.length - n, crowd = shown.length > 150;
  const step = [0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10].find((s) => (hi - lo) / s <= plot / 55) || 50, digits = step < 0.001 ? 2 : step < 0.01 ? 1 : 0, ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(Math.abs(v) < step / 2 ? 0 : v);
  const every = TIMES.find((s) => (t1 - t0) / s <= (X1 - L) / (small ? 85 : 110)) || 7776000, zone = new Date(t1 * 1000).getTimezoneOffset() * 60, times = [];
  for (let t = Math.ceil((t0 - zone) / every) * every + zone; t < t1; t += every) if (x(t) > 24 && x(t) < X1 - 45) times.push(t);
  const clock = (t) => ((t - zone) % 86400 ? when(t, { hour: "numeric", minute: "2-digit" }) : when(t, { month: "short", day: "numeric" }));
  /* As many name tags as fit: all of them when possible, otherwise the strongest, the weakest and the big two. */
  const gap = wideTag ? 17 : 19, room = wideTag ? Math.floor(plot / gap) : Math.min(24, Math.floor((plot * 0.8) / gap)), must = shown.filter((l) => ["BTC", "ETH", sp.picked].includes(l.r.s)), half = Math.max(1, Math.floor((room - must.length) / 2));
  const tags = (ends ? shown.filter((l, i) => isEnd(i) || l.r.s === sp.picked) : shown.length <= room ? shown : shown.filter((l, i) => i < half || i >= shown.length - half || must.includes(l))).map((l) => ({ s: l.r.s, y: edge(l.v), at: 0 }));
  spread(tags, gap, T + 8, H - B - 8);
  const bins = Math.max(8, Math.round(plot / 38)), counts = Array(bins).fill(0), high = plot / bins, XT = X1 + LEAD, X2 = XT + TAG + 7, XA = W - AXIS + 6, cut = wideTag ? (small ? 11 : 16) : small ? 7 : 11;
  for (const l of shown) counts[Math.min(bins - 1, Math.floor((edge(l.v) - T) / high))]++;
  const most = Math.max(...counts);
  e.back.replaceChildren(
    h("clipPath", { id: "plot" }, h("rect", { x: L, y: T, width: X1 - L, height: plot })),
    ...times.flatMap((t) => [h("line", { x1: x(t), x2: x(t), y1: T, y2: H - B, stroke: "var(--grid)" }), h("text", { x: x(t), y: H - 7, "text-anchor": "middle" }, clock(t))]),
    h("text", { x: X1, y: H - 7, "text-anchor": "end" }, live1 ? "Now" : ""),
    ...ticks.flatMap((v) => [h("line", { x1: L, x2: small ? X1 : W - AXIS, y1: y(v), y2: y(v), stroke: v ? "var(--grid)" : "var(--ink-2)", "stroke-dasharray": v ? null : "3 4" }), !small && h("text", { x: XA, y: y(v) + 4 }, pct(v, digits))].filter(Boolean)),
    h("g", { "clip-path": "url(#plot)" },
      h("g", { class: "noodles" }, shown.map((l, i) => [l, i]).sort((a, b) => (ends ? isEnd(a[1]) - isEnd(b[1]) : 0)).map(([l, i]) => h("path", { d: path(l.points), fill: "none", stroke: ends && !isEnd(i) ? "var(--axis)" : lineColor(l.r.s), "stroke-width": ends && isEnd(i) ? 2.75 : ends || crowd ? 1 : small ? 1.5 : 2, "stroke-linejoin": "round", opacity: crowd && !(ends && isEnd(i)) ? 0.65 : 1 }))),
      h("path", { d: path(sp.average), fill: "none", stroke: "var(--ink)", "stroke-width": 2, "stroke-dasharray": "7 5" })),
    ...(small ? ticks.filter((v) => y(v) > T + 12).map((v) => h("text", { class: "on-plot", x: L + 2, y: y(v) - 3 }, pct(v, digits))) : []),
    ...tags.flatMap((l) => [h("path", { d: `M${X1 + 3},${l.y.toFixed(1)}C${X1 + LEAD * 0.6},${l.y.toFixed(1)} ${X1 + LEAD * 0.4},${l.at.toFixed(1)} ${XT},${l.at.toFixed(1)}`, stroke: lineColor(l.s), fill: "none" }), h("circle", { cx: X1, cy: l.y, r: 3, fill: lineColor(l.s) }),
      h("path", { d: `M${XT},${l.at.toFixed(1)}l6,-8h${TAG - 8}v16h${8 - TAG}z`, "stroke-linejoin": "round", fill: tagColor(l.s), stroke: l.s === sp.picked ? "var(--ink)" : null, "stroke-width": 2 }), h("text", { class: "tag", x: XT + 9, y: l.at + 4 }, l.s.length > cut ? `${l.s.slice(0, cut - 1)}…` : l.s)]),
    ...(BARS ? counts.flatMap((c, i) => (c ? [h("rect", { x: X2, y: T + i * high + 1, width: Math.max(26, (c / most) * BARS), height: high - 2, rx: 2, fill: "var(--s1)", opacity: 0.35 + (0.65 * c) / most }), h("text", { class: "count-in", x: X2 + 5, y: T + (i + 0.5) * high + 4 }, c)] : [])) : []));
  const off = shown.filter((l) => l.v > hi || l.v < lo);
  e.note.textContent = `${sp.waiting ? `Loading ${sp.waiting} more coins. ` : ""}${rotating() ? `This cannot show who is trading, so it does not prove that institutions are buying. ${rows.length} lines, one per category` : `${rows.length} coins together${sp.cat === "all" ? "" : ` (${catName(sp.cat)})`}`}, ${sp.span === "days" ? "starting again at 0% every day (UTC)" : `over ${SPANS[sp.span][4]}, all starting at 0%`}. The dashed line is their average.${tags.length < shown.length ? " Only some names fit beside the chart; the table has them all." : ""} ${matchMedia("(pointer: coarse)").matches ? "Pinch to zoom, drag to move, double tap to reset." : "Scroll to zoom, drag to move, double click to reset. Scroll on the % scale to stretch it."}${off.length ? ` Off the chart: ${off.slice(0, 8).map((l) => `${l.r.s} ${pct(l.v)}`).join(", ")}${off.length > 8 ? ` and ${off.length - 8} more` : ""}.` : ""}`;
}
/* The followed line, crosshair and tooltip sit on top, so moving a finger never redraws hundreds of lines. */
function paintFront() {
  const e = sp.el, g = sp.scale, rows = sp.rows || [];
  if (!g) { e.tip.hidden = true; return e.front.replaceChildren(); }
  let near = null;
  const [hx, hy] = sp.hover || [-1, -1], over = hx >= g.L && hx <= g.X1 && hy >= g.T && hy <= g.H - g.B, t = g.t0 + ((hx - g.L) / (g.X1 - g.L)) * (g.t1 - g.t0);
  if (over) {
    for (const r of rows) { const p = r.points.reduce((a, b) => (Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a)), gap = Math.abs(g.y(p[1]) - hy); if (!near || gap < near.gap) near = { r, p, gap }; }
    if (near && near.gap > 40) near = null;
  }
  sp.near = near && near.r.s;
  const on = rows.filter((r) => r.s === sp.picked || r.s === sp.near), v = g.hi - ((hy - g.T) / g.plot) * (g.hi - g.lo), stamp = when(t), sw = stamp.length * 6.6 + 12, sx = Math.max(g.L, Math.min(g.X1 - sw, hx - sw / 2));
  e.back.classList.toggle("dim", on.length > 0);
  e.front.replaceChildren(h("g", { "clip-path": "url(#plot)" }, on.map((r) => [h("path", { d: g.path(r.points), fill: "none", stroke: "var(--surface)", "stroke-width": 7, "stroke-linejoin": "round" }), h("path", { d: g.path(r.points), fill: "none", stroke: lineColor(r.s), "stroke-width": 3.5, "stroke-linejoin": "round" })]),
    near && h("circle", { cx: g.x(near.p[0]), cy: g.y(near.p[1]), r: 5, fill: "var(--surface)", stroke: "var(--ink)", "stroke-width": 2 })),
    ...(over ? [h("path", { d: `M${hx},${g.T}V${g.H - g.B}M${g.L},${hy}H${g.AXIS ? g.W - g.AXIS : g.X1}`, stroke: "var(--ink-2)", "stroke-dasharray": "4 4", fill: "none" }),
      h("rect", { x: sx, y: g.H - g.B + 3, width: sw, height: 20, rx: 3, fill: "var(--raise)", stroke: "var(--axis)" }), h("text", { class: "mark", x: sx + 6, y: g.H - g.B + 17 }, stamp),
      ...(g.AXIS ? [h("rect", { x: g.W - g.AXIS, y: hy - 10, width: g.AXIS, height: 20, rx: 3, fill: "var(--raise)", stroke: "var(--axis)" }), h("text", { class: "mark", x: g.W - g.AXIS + 6, y: hy + 4 }, pct(v, g.hi - g.lo < 0.02 ? 2 : 1))] : [])] : []));
  e.tip.hidden = !near;
  if (near) {
    e.tip.replaceChildren(h("strong", {}, near.r.s), h("div", {}, `${pct(near.p[1], 2)} at ${when(near.p[0])}`));
    const px = g.x(near.p[0]), left = px > g.X1 / 2; e.tip.style.top = `${Math.min(g.H - 90, Math.max(0, g.y(near.p[1]) - 64))}px`; e.tip.style.left = left ? "auto" : `${px + 14}px`; e.tip.style.right = left ? `${g.W - px + 14}px` : "auto";
  }
}
