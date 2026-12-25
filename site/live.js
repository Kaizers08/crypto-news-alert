"use strict";
/* Live prices straight from Binance's public market data, and the Spaghetti Chart. Loaded before app.js. */
const REST = "https://data-api.binance.vision/api/v3", STREAM = "wss://data-stream.binance.vision/stream?streams=";
const live = { coins: new Map(), full: false, socket: null, want: "", at: 0, tries: 0, timer: 0 };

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
  const s = x.s.slice(0, -4), c = live.coins.get(s), now = { p: +x.c, o: +x.o, q: +x.q };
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
  for (const el of document.querySelectorAll("[data-status]")) el.textContent = isLive() ? "● Live prices" : "Connecting to live prices…";
  if (sp.root && sp.root.isConnected) paint();
}
/* The whole market is about 45 MB an hour, so other pages only follow the coins they show. */
function follow(page) {
  const shown = [...new Set([...document.querySelectorAll("#view [data-p]")].map((el) => el.dataset.p))].filter((s) => /^[A-Z0-9]+$/.test(s)).sort();
  connect(page === "spaghetti" ? "!miniTicker@arr" : shown.map((s) => `${s.toLowerCase()}usdt@miniTicker`).join("/"));
  tick();
}
setInterval(() => { // A silent connection is a dead one.
  if (live.socket && live.at && !isLive()) live.socket.close();
}, 5000);
document.addEventListener("visibilitychange", () => {
  const want = live.want;
  if (document.hidden) { connect(""); live.want = want; } else if (want) { live.want = ""; connect(want); if (sp.root && sp.root.isConnected) start(); }
});

/* name: candle size, number of candles, seconds per candle, period covered. "days" starts again at 0% every day (UTC). */
const SPANS = { "1m": ["1 min", "1m", 90, 60, "90 minutes"], "5m": ["5 min", "5m", 96, 300, "8 hours"], "15m": ["15 min", "15m", 96, 900, "24 hours"], "30m": ["30 min", "30m", 96, 1800, "2 days"], "1h": ["1 hour", "1h", 96, 3600, "4 days"],
  "4h": ["4 hours", "4h", 90, 14400, "15 days"], "1d": ["1 day", "1d", 90, 86400, "90 days"], "1w": ["1 week", "1w", 52, 604800, "1 year"], days: ["Day by day", "15m", 288, 900, "today"] };
const ORDERS = [["strong", "Strongest"], ["weak", "Weakest"], ["volume", "Most traded"], ["new", "New coins"]], SIZES = [["40", "Top 40"], ["100", "Top 100"], ["all", "All coins"]], LOOKS = [["color", "All colors"], ["ends", "Strongest and weakest"]];
const MIN_VOLUME = 1e6;
const sp = { root: null, span: "15m", size: "40", look: "color", sort: ["v", -1], order: "strong", query: "", limit: 30, picked: null, hover: null, data: new Map(), saved: new Map(), sorted: 0, drawn: 0, run: 0, loaded: 0, waiting: 0, problem: "" };
const money = (x) => `$${x >= 1e9 ? `${(x / 1e9).toFixed(1)}B` : x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : `${Math.round(x / 1e3)}K`}`;
const nameOf = (s) => (app.live.names[s] && app.live.names[s] !== s ? app.live.names[s] : "");
const tradable = () => [...live.coins].filter(([s, c]) => c.p && c.o && c.q > 0 && !app.live.exclude.includes(s));
/* A coin keeps its color in every timeframe. */
const hue = (s) => { let n = 7; for (const c of s) n = (n * 31 + c.codePointAt(0)) % 9973; return Math.round((n * 137.5) % 360); };
const lineColor = (s) => `oklch(var(--line-l) 0.12 ${hue(s)})`, tagColor = (s) => `oklch(0.82 0.1 ${hue(s)})`;

async function start() {
  const run = ++sp.run;
  try {
    const rows = await get(`${REST}/ticker/24hr?type=MINI`);
    for (const r of rows) {
      if (!r.symbol.endsWith("USDT")) continue;
      const s = r.symbol.slice(0, -4);
      if (!r.count || Date.now() - r.closeTime > 86400000) { live.coins.delete(s); continue; } // Not trading, or removed from Binance.
      live.coins.set(s, { p: +r.lastPrice, o: +r.openPrice, q: +r.quoteVolume, fresh: r.firstId === 0 || Boolean(live.coins.get(s)?.fresh) }); // Trade number 0 within the last 24 hours.
    }
    live.full = true; sp.problem = "";
  } catch { sp.problem = "Could not reach Binance. Some networks block it. Try another connection."; }
  if (run === sp.run) await series();
}
/* Candles for the charted coins, as change since the start of the period. */
async function series() {
  const span = sp.span, [, interval, n, step] = SPANS[span], run = ++sp.run, coins = tradable().sort((a, b) => b[1].q - a[1].q), now = Date.now() / 1000;
  const from = span === "days" ? (Math.floor(now / 86400) - 2) * 86400 : Math.floor(now / step) * step - (n - 1) * step;
  const want = new Set(coins.slice(0, sp.size === "all" ? 1000 : +sp.size).map(([s]) => s));
  for (const [s, c] of coins) if (c.fresh && c.q >= MIN_VOLUME) want.add(s);
  if (sp.picked) want.add(sp.picked);
  // Saved candles are used for one candle or 5 minutes, whichever is longer, so changing the view is quick.
  const good = (d) => d && Date.now() - d.at < Math.max(step, 300) * 1000, key = (s) => `${span}|${s}`;
  const show = () => { if (run !== sp.run || !sp.root || !sp.root.isConnected) return; sp.data = new Map([...want].filter((s) => sp.saved.has(key(s))).map((s) => [s, sp.saved.get(key(s))])); sp.sorted = sp.drawn = 0; paint(); };
  const queue = [...want].filter((s) => !good(sp.saved.get(key(s))));
  let failed = 0, last = Date.now();
  sp.waiting = queue.length;
  show();
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let s; run === sp.run && (s = queue.shift());) {
      try {
        const rows = await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=${interval}&limit=${n}&startTime=${from * 1000}`), points = [];
        let base = +rows[0][1];
        for (const r of rows) {
          const open = r[0] / 1000;
          if (span === "days" ? open % 86400 === 0 : !points.length) { base = +r[1]; points.push([open, 0, true]); }
          if (r !== rows.at(-1)) points.push([(r[6] + 1) / 1000, r[4] / base - 1]);
        }
        sp.saved.set(key(s), { at: Date.now(), base, points, closes: [+rows[0][1], ...rows.slice(0, -1).map((r) => +r[4])], whole: rows[0][0] / 1000 < from + step });
      } catch { failed++; }
      sp.waiting = queue.length;
      if (Date.now() - last > 1500) { last = Date.now(); show(); }
    }
  }));
  if (run !== sp.run) return;
  sp.loaded = Date.now(); sp.waiting = 0;
  sp.problem = failed ? `Could not load ${failed} coin${failed > 1 ? "s" : ""}. It will try again by itself.` : sp.problem.startsWith("Could not load") ? "" : sp.problem;
  show();
}

const button = (options, current, pick, label) => h("div", { class: "chips", role: "group", "aria-label": label }, options.map(([id, text]) => h("button", { type: "button", "aria-pressed": String(id === current), onclick: (e) => {
  for (const b of e.currentTarget.parentNode.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
  pick(id);
} }, text)));

const COLUMNS = [["s", "Coin"], ["v", "Δ"], ["r", "r"], ["rsi", "RSI"], ["b", "β"]], SPOKEN = { v: "Change", r: "Correlation with the average", rsi: "RSI", b: "Beta" };
function spaghetti() {
  const e = sp.el = { status: h("p", { class: "small muted", "data-status": true }, "Connecting to live prices…"), problem: h("p", { class: "note", hidden: true }), svg: h("svg", { role: "img", "aria-label": "Price change of every charted coin. The table has the same numbers." }), tip: h("div", { class: "tip", hidden: true }), back: h("g", {}), front: h("g", {}),
    summary: h("p", {}), note: h("p", { class: "small muted" }), detail: h("div", { class: "panel", hidden: true }), body: h("tbody", {}), fresh: h("p", {}), all: h("ul", { class: "lines" }), count: h("p", { class: "small muted" }),
    more: h("button", { type: "button", class: "more", onclick: () => { sp.limit += 50; sp.sorted = 0; paint(); } }, "Show 50 more") };
  e.svg.append(e.back, e.front);
  const box = h("div", { class: "chart" }, e.svg, e.tip);
  const move = (ev) => { const b = e.svg.getBoundingClientRect(); sp.hover = [ev.clientX - b.left, ev.clientY - b.top]; paintFront(); };
  box.addEventListener("pointermove", move); box.addEventListener("pointerdown", move);
  box.addEventListener("pointerleave", () => { sp.hover = null; paintFront(); });
  e.svg.addEventListener("click", () => { if (sp.near) pick(sp.near, true); });
  const heads = COLUMNS.map(([k, t]) => h("th", { scope: "col", "data-k": k }, h("button", { type: "button", onclick: () => { sp.sort = [k, sp.sort[0] === k ? -sp.sort[1] : k === "s" ? 1 : -1]; mark(); sp.sorted = 0; paint(); } }, t, SPOKEN[k] && h("span", { class: "sr" }, ` ${SPOKEN[k]}`))));
  const mark = () => heads.forEach((th) => (th.dataset.k === sp.sort[0] ? th.setAttribute("aria-sort", sp.sort[1] > 0 ? "ascending" : "descending") : th.removeAttribute("aria-sort")));
  mark();
  const r = app.radar.rising;
  sp.root = h("div", {}, h("h1", {}, "Spaghetti Chart"), e.status, e.problem, e.summary,
    button(Object.entries(SPANS).map(([k, v]) => [k, v[0]]), sp.span, (k) => { sp.span = k; series(); }, "Timeframe"),
    h("div", { class: "options" }, button(SIZES, sp.size, (k) => { sp.size = k; series(); }, "Coins in the chart"), button(LOOKS, sp.look, (k) => { sp.look = k; sp.drawn = 0; paint(); }, "Line colors")),
    h("div", { class: "spag" }, h("div", { class: "panel" }, box, e.note), h("div", { class: "screener", tabindex: 0, role: "region", "aria-label": "Coins from the chart" }, h("table", {}, h("thead", {}, h("tr", {}, heads)), e.body))), e.detail,
    h("details", {}, h("summary", {}, "What do Δ, r, RSI and β mean?"), h("dl", {}, [["Δ", "Price change in this view. The top coins are the strongest and the bottom coins are the weakest."], ["r", "Correlation. Near 1 means the coin moves together with the average of the charted coins. Near 0 means it goes its own way."],
      ["RSI", "Speed of recent moves, from 0 to 100, over 14 candles. Above 70 is often called overbought, below 30 oversold. Neither one means the price must turn."], ["β", "Beta. 1.5 means it usually moves 1.5 times as much as the average, in both directions."], ["Bars beside the chart", "How many coins are at each level."]].map(([a, b]) => [h("dt", {}, a), h("dd", {}, b)]))),
    h("p", { class: "small muted" }, `Strong means it rose more than the other coins so far. It is not a reason to buy.${r ? ` In our past study, coins already rising more than usual rose again the next day only ${whole(r.up)} of the time.` : ""} Check LONG, SHORT or WAIT first.`),
    h("h2", {}, "All coins, last 24 hours"), e.fresh,
    h("label", { class: "search" }, h("span", { class: "sr" }, "Find a coin"), h("input", { type: "search", placeholder: "Find a coin", autocomplete: "off", value: sp.query, oninput: (ev) => { sp.query = ev.target.value; sp.limit = 30; sp.sorted = 0; paint(); } })),
    button(ORDERS, sp.order, (k) => { sp.order = k; sp.limit = 30; sp.sorted = 0; paint(); }, "Order"), e.count, e.all, e.more);
  start();
  return sp.root;
}
setInterval(() => { if (!document.hidden && sp.root && sp.root.isConnected && Date.now() - sp.loaded > 300000 && !sp.waiting) start(); }, 30000);

async function pick(s, stay) {
  sp.picked = sp.picked === s ? null : s;
  sp.drawn = 0;
  if (sp.picked && !sp.data.has(s)) await series(); else paint();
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
  const rows = [...sp.data].filter(([s]) => live.coins.has(s)).map(([s, d]) => { const p = live.coins.get(s).p, closes = [...d.closes, p]; return { s, whole: d.whole, points: [...d.points, [now, p / d.base - 1]], v: p / d.base - 1, rsi: rsi(closes), ret: closes.slice(1).map((c, i) => c / closes[i] - 1), r: null, b: null }; });
  const length = Math.max(0, ...rows.map((r) => r.ret.length)), full = rows.filter((r) => r.whole && r.ret.length === length), size = full.length || 1, avg = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const market = Array.from({ length }, (_, i) => full.reduce((a, r) => a + r.ret[i], 0) / size), mm = avg(market), vm = avg(market.map((x) => (x - mm) ** 2));
  for (const r of full) { const m = avg(r.ret), cov = avg(r.ret.map((x, i) => (x - m) * (market[i] - mm))), vr = avg(r.ret.map((x) => (x - m) ** 2)); if (vm && vr) { r.b = cov / vm; r.r = cov / Math.sqrt(vm * vr); } }
  sp.average = full.length ? full[0].points.map((p, i) => [p[0], full.reduce((a, r) => a + (r.points[i] || r.points.at(-1))[1], 0) / size, p[2]]) : [];
  sp.mean = sp.average.length ? sp.average.at(-1)[1] : 0;
  return rows.sort((a, b) => b.v - a.v);
}
function paint() {
  const e = sp.el, period = SPANS[sp.span][4], size = sp.data.size, resort = Date.now() - sp.sorted > 5000; // Rows change place every 5 seconds, not every second, so they can be tapped.
  e.problem.hidden = !sp.problem; e.problem.textContent = sp.problem;
  if (Date.now() - sp.drawn >= (size > 150 ? 5000 : size > 60 ? 3000 : 900)) { sp.drawn = Date.now(); sp.rows = standing(); paintBack(); paintFront(); }
  const rows = sp.rows || [], names = (list) => list.map((r) => `${r.s} ${pct(r.v)}`).join(", ");
  e.summary.textContent = rows.length > 5 ? `Strongest: ${names(rows.slice(0, 3))}. Weakest: ${names(rows.slice(-3).reverse())}.` : "";
  screener(rows, resort);
  if (resort) {
    const q = sp.query.trim().toUpperCase(), all = tradable(), fresh = all.filter(([, c]) => c.fresh);
    let list = all.filter(([s]) => !q || s.toUpperCase().includes(q) || nameOf(s).toUpperCase().includes(q));
    if (sp.order === "new") list = list.filter(([, c]) => c.fresh);
    list.sort((a, b) => (sp.order === "volume" ? b[1].q - a[1].q : (change24(b[1]) - change24(a[1])) * (sp.order === "weak" ? -1 : 1)));
    e.fresh.textContent = !live.full ? "" : fresh.length ? `New on Binance in the last 24 hours: ${fresh.map(([s]) => s).join(", ")}.` : "No new coins on Binance in the last 24 hours. A new one appears here as soon as it starts trading.";
    e.count.textContent = live.full ? `${list.length} coin${list.length === 1 ? "" : "s"}${list.length > sp.limit ? `, showing ${sp.limit}` : ""}.` : "Loading coins…";
    e.more.hidden = list.length <= sp.limit;
    fill(e.all, list.slice(0, sp.limit).map(([s]) => s));
    if (rows.length) sp.sorted = Date.now();
  } else fill(e.all, false);
  const r = rows.find((x) => x.s === sp.picked);
  e.detail.hidden = !r;
  if (r) {
    const d = plan(r.s), gap = r.v - sp.mean, own = app.assets.some((a) => a.symbol === r.s && a.class === "crypto") || app.radar.rows.some((x) => x.symbol === r.s && x.class === "crypto");
    const key = `${r.s}${own}`;
    if (e.detail.dataset.key !== key) {
      e.detail.dataset.key = key;
      e.detail.replaceChildren(h("h2", {}, r.s, nameOf(r.s) && h("span", { class: "muted" }, ` ${nameOf(r.s)}`)), h("p", {}), h("p", {}, "Long or short? ", h("strong", {}, action(own ? d : { direction: 0 })), own ? `. ${d.why}` : ". Nothing unusual was found, or it trades too little for us to study."),
        own ? h("p", {}, h("a", { href: `#/asset/${encodeURIComponent(r.s)}` }, `Open ${r.s}`)) : "", h("button", { type: "button", class: "more", onclick: () => pick(r.s, true) }, "Clear selection"));
    }
    e.detail.children[1].textContent = `${pct(r.v)} in ${period}${r.whole ? "" : ", counted from its first trade"}. That is ${Math.abs(gap * 100).toFixed(1)} points ${gap >= 0 ? "stronger" : "weaker"} than the average of the charted coins.`;
  } else e.detail.dataset.key = "";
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
    [pct(r.v, 2), two(r.r), r.rsi === null ? "–" : r.rsi.toFixed(0), two(r.b)].forEach((t, i) => { if (tr.children[i + 1].textContent !== t) tr.children[i + 1].textContent = t; });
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
    vol.textContent = `${money(c.q)} traded in 24 hr${c.q < MIN_VOLUME ? ". Low volume" : ""}`; now.textContent = price(c.p); move.replaceChildren(change(v));
    li.firstChild.setAttribute("aria-pressed", String(sp.picked === li.dataset.s));
  }
}
function coinRow(s) {
  const parts = [h("span", {}, h("span", { class: "sym" }, s), " ", live.coins.get(s)?.fresh ? h("span", { class: "mixed small" }, "New") : h("span", { class: "muted small" }, nameOf(s))), h("span", { class: "muted small" }), h("span", { class: "num" }), h("span", { class: "num" })];
  const li = h("li", { "data-s": s }, h("button", { type: "button", class: "coin", onclick: () => pick(s) }, parts[0], parts[2], parts[1], parts[3]));
  li.parts = parts;
  return li;
}

function paintBack() {
  const e = sp.el, rows = sp.rows, W = Math.max(270, e.svg.parentNode.clientWidth || 300), small = W < 560, H = small ? 420 : 560, L = 2, T = 10, B = 24, TAG = small ? 62 : 82, BARS = small ? 34 : 110, R = TAG + BARS + 12;
  e.svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  sp.scale = null;
  if (rows.length < 2) { e.note.textContent = sp.problem ? "" : "Loading the chart…"; return e.back.replaceChildren(); }
  const t1 = Date.now() / 1000, t0 = Math.min(...rows.map((r) => r.points[0][0]));
  /* One coin that doubled would flatten all the others, so far outliers run off the chart and are named below it. */
  const tops = rows.map((r) => Math.max(...r.points.map((p) => p[1]))).sort((a, b) => b - a), lows = rows.map((r) => Math.min(...r.points.map((p) => p[1]))).sort((a, b) => a - b), k = Math.min(Math.max(3, Math.floor(rows.length * 0.04)), rows.length - 1);
  let hi = Math.min(tops[0], Math.max(tops[k] * 1.6, 0.002)), lo = Math.max(lows[0], Math.min(lows[k] * 1.6, -0.002));
  const off = rows.filter((r) => r.v > hi * 1.001 || r.v < lo * 1.001), pad = (hi - lo) * 0.04; hi += pad; lo -= pad;
  const X1 = W - R, x = (t) => L + ((t - t0) / (t1 - t0)) * (X1 - L), y = (v) => T + (1 - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (H - T - B);
  const path = (pts) => pts.map((p, i) => `${!i || p[2] ? "M" : "L"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
  sp.scale = { W, H, L, X1, t0, t1, x, y, path };
  const n = Math.min(5, Math.floor(rows.length / 2)), ends = sp.look === "ends", isEnd = (i) => i < n || i >= rows.length - n, crowd = rows.length > 150;
  const step = [0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10].find((s) => (hi - lo) / s <= 7) || 50, ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(Math.abs(v) < step / 2 ? 0 : v);
  const format = { hour: "numeric", minute: "2-digit" }, date = { month: "short", day: "numeric" }, long = t1 - t0 > 100000;
  /* As many name tags as fit: all of them when possible, otherwise the strongest, the weakest and the big two. */
  const gap = 15, room = Math.floor((H - T - B) / gap), must = rows.filter((r) => ["BTC", "ETH", sp.picked].includes(r.s)), half = Math.max(1, Math.floor((room - must.length) / 2));
  const tagged = ends ? rows.filter((r, i) => isEnd(i) || r.s === sp.picked) : rows.length <= room ? rows : rows.filter((r, i) => i < half || i >= rows.length - half || must.includes(r));
  const tags = tagged.map((r) => ({ r, y: y(r.v), at: 0 }));
  tags.forEach((l, i) => { l.at = Math.max(T + 7, l.y, i ? tags[i - 1].at + gap : 0); });
  for (let i = tags.length - 1, floor = H - B; i >= 0; i--) { tags[i].at = Math.min(tags[i].at, floor); floor = tags[i].at - gap; }
  const bins = small ? 10 : 12, counts = Array(bins).fill(0);
  for (const r of rows) counts[Math.min(bins - 1, Math.floor(((hi - Math.min(hi, Math.max(lo, r.v))) / (hi - lo)) * bins))]++;
  const most = Math.max(...counts), high = (H - T - B) / bins, X2 = X1 + TAG + 12;
  e.back.replaceChildren(
    ...ticks.flatMap((v) => [h("line", { x1: L, x2: X1, y1: y(v), y2: y(v), stroke: v ? "var(--grid)" : "var(--ink-2)", "stroke-dasharray": v ? null : "3 4" }), h("text", { x: L + 2, y: y(v) - 3 }, pct(v, step < 0.001 ? 2 : step < 0.01 ? 1 : 0))]),
    ...[0, 0.5, 1].map((f) => h("text", { x: x(t0 + f * (t1 - t0)), y: H - 5, "text-anchor": f === 0 ? "start" : f === 1 ? "end" : "middle" }, f === 1 ? "Now" : when(t0 + f * (t1 - t0), long ? date : format))),
    h("g", { class: "noodles" }, ...rows.map((r, i) => [r, i]).sort((a, b) => (ends ? isEnd(a[1]) - isEnd(b[1]) : 0)).map(([r, i]) => h("path", { d: path(r.points), fill: "none", stroke: ends && !isEnd(i) ? "var(--axis)" : lineColor(r.s), "stroke-width": ends && isEnd(i) ? 2.5 : ends || crowd ? 1 : 1.6, "stroke-linejoin": "round", opacity: crowd && !(ends && isEnd(i)) ? 0.65 : 1 }))),
    h("path", { d: path(sp.average), fill: "none", stroke: "var(--ink)", "stroke-width": 2, "stroke-dasharray": "7 5" }),
    ...tags.flatMap((l) => { const a = l.at; return [h("path", { d: `M${X1 + 1},${l.y.toFixed(1)}L${X1 + 6},${a.toFixed(1)}`, stroke: lineColor(l.r.s), fill: "none" }),
      h("path", { d: `M${X1 + 5},${a}l5,-6.5h${TAG - 8}v13h${8 - TAG}z`, fill: tagColor(l.r.s), stroke: l.r.s === sp.picked ? "var(--ink)" : null, "stroke-width": 2 }), h("text", { class: "tag", x: X1 + 13, y: a + 3.8 }, l.r.s.length > (small ? 7 : 10) ? `${l.r.s.slice(0, small ? 6 : 9)}…` : l.r.s)]; }),
    ...counts.flatMap((c, i) => (c ? [h("rect", { x: X2, y: T + i * high + 1, width: Math.max(small ? 14 : 18, (c / most) * BARS), height: high - 2, rx: 2, fill: "var(--s1)", opacity: 0.35 + (0.65 * c) / most }), h("text", { class: "count-in", x: X2 + 4, y: T + (i + 0.5) * high + 4 }, c)] : [])));
  e.note.textContent = `${sp.waiting ? `Loading ${sp.waiting} more coins. ` : ""}${rows.length} coins together, ${sp.span === "days" ? "starting again at 0% every day (UTC)" : `over ${SPANS[sp.span][4]}, all starting at 0%`}. The dashed line is their average. Tap a line or a coin to follow it.${off.length ? ` Off the chart: ${off.slice(0, 8).map((r) => `${r.s} ${pct(r.v)}`).join(", ")}${off.length > 8 ? ` and ${off.length - 8} more` : ""}.` : ""}`;
}
/* The followed line and the tooltip sit on top, so moving a finger never redraws hundreds of lines. */
function paintFront() {
  const e = sp.el, g = sp.scale, rows = sp.rows || [];
  if (!g) { e.tip.hidden = true; return e.front.replaceChildren(); }
  let near = null;
  if (sp.hover) {
    const [hx, hy] = sp.hover, t = g.t0 + ((Math.min(hx, g.X1) - g.L) / (g.X1 - g.L)) * (g.t1 - g.t0);
    for (const r of rows) { const p = r.points.reduce((a, b) => (Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a)), gap = Math.abs(g.y(p[1]) - hy); if (!near || gap < near.gap) near = { r, p, gap }; }
    if (near.gap > 40) near = null;
  }
  sp.near = near && near.r.s;
  const on = rows.filter((r) => r.s === sp.picked || r.s === sp.near);
  e.back.classList.toggle("dim", on.length > 0);
  e.front.replaceChildren(...on.flatMap((r) => [h("path", { d: g.path(r.points), fill: "none", stroke: "var(--surface)", "stroke-width": 7, "stroke-linejoin": "round" }), h("path", { d: g.path(r.points), fill: "none", stroke: lineColor(r.s), "stroke-width": 3.5, "stroke-linejoin": "round" })]),
    ...(near ? [h("circle", { cx: g.x(near.p[0]), cy: g.y(near.p[1]), r: 5, fill: "var(--surface)", stroke: "var(--ink)", "stroke-width": 2 })] : []));
  e.tip.hidden = !near;
  if (near) {
    e.tip.replaceChildren(h("strong", {}, near.r.s), h("div", {}, `${pct(near.p[1], 2)} at ${when(near.p[0])}`));
    const px = g.x(near.p[0]); e.tip.style.top = `${Math.max(0, g.y(near.p[1]) - 64)}px`; e.tip.style.left = px > g.W / 2 ? "auto" : `${px + 10}px`; e.tip.style.right = px > g.W / 2 ? `${g.W - px + 10}px` : "auto";
  }
}
