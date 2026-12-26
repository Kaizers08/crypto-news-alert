"use strict";
/* The Coins page: the same checks for every coin, so a weak coin in a strong market is easy to see. tools/study_coins.py tests the same rules on past candles. */
const COIN_FRAMES = { "15m": "1h", "1h": "4h", "4h": "1d", "1d": "1w" }, COIN_WINDOW = 120;
const CHECK_KEYS = ["move", "trend", "longer", "pressure", "btc"], CHECK_NAMES = ["Moving now", "Trend", "Longer trend", "Buyers and sellers", "Compared with BTC"];
const cn = { frame: "4h", show: "all", query: "", open: "", side: 1, balance: "1000", risk: "1", data: new Map(), root: null, el: null, run: 0, key: "", painted: 0, waiting: 0, problem: "" };
try { const s = JSON.parse(localStorage.getItem("coins") || "{}"); if (COIN_FRAMES[s.frame]) cn.frame = s.frame; for (const k of ["balance", "risk"]) if (+s[k] > 0) cn[k] = String(s[k]); } catch { /* Starts with the usual choices. */ }
const keepCoins = () => { try { localStorage.setItem("coins", JSON.stringify({ frame: cn.frame, balance: cn.balance, risk: cn.risk })); } catch { /* Lasts until the app is closed. */ } };

/* Moves smaller than half of the usual size do not count. */
function wave(v) {
  const m = v.slice(LOOK).map((x, i) => x / v[i] - 1), usual = Math.sqrt(m.reduce((t, x) => t + x * x, 0) / m.length);
  return Math.sign(sizeOf(m.at(-1), usual));
}
const trendOf = (v) => { const last = v.slice(-TREND); return Math.sign(v.at(-1) - last.reduce((t, x) => t + x, 0) / last.length); };
/* The share of trades started by buyers in the last 14 candles, against what is normal for this coin. */
function pressureOf(buy, vol) {
  let b = 0, t = 0;
  for (let i = 0; i < LOOK; i++) { b += buy[i]; t += vol[i]; }
  const shares = [];
  for (let i = LOOK; i <= vol.length; i++) { shares.push(t > 0 ? b / t : 0.5); if (i < vol.length) { b += buy[i] - buy[i - LOOK]; t += vol[i] - vol[i - LOOK]; } }
  const mean = shares.reduce((x, y) => x + y, 0) / shares.length, spread = Math.sqrt(shares.reduce((x, y) => x + (y - mean) ** 2, 0) / shares.length), now = shares.at(-1);
  return { way: spread < 1e-9 || Math.abs(now - mean) < STILL * spread ? 0 : Math.sign(now - mean), now, mean };
}
/* bars: [time, high, low, close, volume, bought], oldest first. */
function coinChecks(bars, btc, longer) {
  const close = bars.map((b) => b[3]), press = pressureOf(bars.map((b) => b[5]), bars.map((b) => b[4]));
  const checks = [wave(close), trendOf(close), longer ? trendOf(longer) : 0, press.way, btc ? wave(close.map((c, i) => c / btc[i])) : 0];
  return { checks, press, ...sideOf(checks) };
}
function sideOf(checks) {
  const up = checks.filter((x) => x > 0).length, down = checks.filter((x) => x < 0).length;
  return { up, down, side: Math.max(up, down) >= 4 && Math.min(up, down) === 0 ? (up ? 2 : -2) : Math.abs(up - down) >= 2 ? Math.sign(up - down) : 0 };
}
/* Support and resistance are the lowest and highest price of the 50 candles before this one. The range is the average size of the last 14 candles. */
function levels(bars) {
  const before = bars.slice(-1 - TREND, -1), last = bars.slice(-LOOK), first = bars.length - LOOK;
  return { high: Math.max(...before.map((b) => b[1])), low: Math.min(...before.map((b) => b[2])), range: last.reduce((t, b, i) => t + Math.max(b[1], bars[first + i - 1][3]) - Math.min(b[2], bars[first + i - 1][3]), 0) / LOOK };
}

const coinNames = () => (app.dominance ? [...new Set(["BTC", ...app.dominance.coins.map(([s]) => s), ...app.assets.filter((a) => a.class === "crypto").map((a) => a.symbol)])] : ["BTC"]);
const candlesOf = async (s, frame, n) => (await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=${frame}&limit=${n}`)).map((r) => [r[0], +r[2], +r[3], +r[4], +r[7], +r[10]]);
/* Reads the candles of these coins on this timeframe and the longer one. Kept for a minute, the longer one for ten. */
async function readCoins(frame, names, step = () => {}) {
  const far = COIN_FRAMES[frame], queue = names.flatMap((s) => [[s, frame, COIN_WINDOW, 55000], [s, far, TREND, 600000]]).filter(([s, f, , age]) => { const old = cn.data.get(`${f}|${s}`); return !old || Date.now() - old.at > age || (f === far && old.bars.length < TREND && old.n < TREND); });
  let failed = 0;
  await Promise.all(Array.from({ length: 16 }, async () => {
    for (let job; (job = queue.shift());) {
      const [s, f, n] = job, old = cn.data.get(`${f}|${s}`);
      try { cn.data.set(`${f}|${s}`, { at: Date.now(), n: Math.max(n, old && COIN_FRAMES[f] ? COIN_WINDOW : n), bars: await candlesOf(s, f, COIN_FRAMES[f] ? COIN_WINDOW : n) }); } catch { failed++; }
      step(queue.length);
    }
  }));
  return failed;
}
/* The newest live price closes the last candle. */
function withPrice(entry, p) {
  if (!entry) return null;
  const bars = entry.bars, b = bars.at(-1);
  return b && p ? [...bars.slice(0, -1), [b[0], Math.max(b[1], p), Math.min(b[2], p), p, b[4], b[5]]] : bars;
}
function coinNow(s, frame) {
  const own = cn.data.get(`${frame}|${s}`), base = cn.data.get(`${frame}|BTC`), far = cn.data.get(`${COIN_FRAMES[frame]}|${s}`), lately = (x) => { const c = live.coins.get(x); return c && Date.now() - c.at < 60000 ? c.p : null; };
  if (!own || !base || own.bars.length < COIN_WINDOW || base.bars.length < COIN_WINDOW || own.bars[0][0] !== base.bars[0][0] || own.bars.at(-1)[0] !== base.bars.at(-1)[0]) return null; // New coins, or a candle that opened between two requests.
  const bars = withPrice(own, lately(s)), p = bars.at(-1)[3], longer = far && far.bars.length >= TREND ? [...far.bars.slice(-TREND, -1).map((b) => b[3]), p] : null;
  return { s, p, ...coinChecks(bars, s === "BTC" ? null : withPrice(base, lately("BTC")).map((b) => b[3]), longer), ...levels(bars), longer: Boolean(longer), move: p / bars.at(-1 - LOOK)[3] - 1 };
}
/* Most coins on one side make the side of the market. */
function marketSide(rows) {
  const up = rows.filter((r) => r.side > 0).length, down = rows.filter((r) => r.side < 0).length;
  return { up, down, mixed: rows.length - up - down, side: rows.length && up >= 0.6 * rows.length ? 1 : rows.length && down >= 0.6 * rows.length ? -1 : 0 };
}

const COIN_SIDES = { "2": ["up", "▲ Strong"], "1": ["up", "▲ Leans strong"], "0": ["mixed", "◆ Mixed"], "-1": ["down", "▼ Leans weak"], "-2": ["down", "▼ Weak"] };
const markOf = (x) => h("span", { class: x > 0 ? "up" : x < 0 ? "down" : "muted" }, x > 0 ? "▲" : x < 0 ? "▼" : "–");
const isAgainst = (r, m) => m.side !== 0 && Math.sign(r.side) === -m.side;
const dollars = (x) => `$${x.toLocaleString("en-US", { maximumFractionDigits: x < 100 ? 2 : 0 })}`;
const names6 = (rows) => `${rows.slice(0, 6).map((r) => r.s).join(", ")}${rows.length > 6 ? ` and ${rows.length - 6} more` : ""}`;

function marketPanel(rows, m) {
  const name = frameName(cn.frame), all = rows.length, odd = rows.filter((r) => isAgainst(r, m)), part = (n, c) => n > 0 && h("span", { style: `flex:${n};background:${c}` });
  const order = [...rows].sort((a, b) => b.up - b.down - (a.up - a.down)), top = order.filter((r) => r.side > 0).slice(0, 4), low = order.filter((r) => r.side < 0).slice(-4).reverse();
  return [h("p", { class: "small muted" }, `The whole market on ${name}`), h("p", { class: `answer ${m.side > 0 ? "up" : m.side < 0 ? "down" : "mixed"}` }, m.side > 0 ? "▲ MOST COINS ARE STRONG" : m.side < 0 ? "▼ MOST COINS ARE WEAK" : "◆ NO CLEAR SIDE"),
    h("div", { class: "split-bar", "aria-hidden": "true" }, part(m.up, "var(--pos)"), part(m.mixed, "var(--axis)"), part(m.down, "var(--neg)")),
    h("p", {}, `${m.up} strong, ${m.mixed} mixed and ${m.down} weak, out of ${all} coins.`),
    m.side === 0 && (top.length > 0 || low.length > 0) && h("p", {}, top.length > 0 && [h("strong", {}, "Strongest: "), `${names6(top)}. `], low.length > 0 && [h("strong", {}, "Weakest: "), `${names6(low)}.`]),
    m.side !== 0 && h("p", {}, h("strong", {}, odd.length ? (m.side > 0 ? "Weak while the market is strong: " : "Strong while the market is weak: ") : ""), odd.length ? `${names6(odd)}. ${m.side > 0 ? "Be careful with longs on these." : "Be careful with shorts on these."}` : "No coin is going against the market right now."),
    h("p", { class: "small muted" }, testLine())];
}
function coinLine(r, m) {
  const [tone, word] = COIN_SIDES[r.side], open = cn.open === r.s;
  return h("li", { class: open ? "coin-open" : null }, h("button", { type: "button", class: "coin-row", "aria-expanded": String(open), "data-coin": r.s, onclick: () => { cn.open = open ? "" : r.s; cn.side = r.side < 0 ? -1 : 1; paintCoins(true); document.querySelector(`[data-coin="${CSS.escape(r.s)}"]`)?.focus({ preventScroll: true }); } },
    h("span", { class: "coin-name" }, h("span", { class: "sym" }, r.s), h("span", { class: "small num muted", "data-p": r.s }, price(r.p))),
    h("span", { class: "coin-marks", role: "img", "aria-label": r.checks.map((x, i) => `${CHECK_NAMES[i]}: ${x > 0 ? "up" : x < 0 ? "down" : "none"}`).join(", ") }, r.checks.map(markOf)),
    h("span", { class: "coin-side" }, h("strong", { class: tone }, word), isAgainst(r, m) && h("span", { class: "badge amber" }, "Against the market"))), open && coinDetail(r, m));
}
function coinDetail(r, m) {
  const name = frameName(cn.frame), far = frameName(COIN_FRAMES[cn.frame]), away = (x) => pct(x / r.p - 1);
  const text = [`${pct(r.move)} over the last ${LOOK} candles${r.checks[0] ? "" : ", a small move for this coin"}`, `${r.checks[1] > 0 ? "Above" : "Below"} its average price of the last ${TREND} candles`, r.longer ? `${r.checks[2] > 0 ? "Above" : "Below"} its average price on ${far}` : `Too new for ${far}`,
    `Buyers started ${(r.press.now * 100).toFixed(1)}% of trades by value. Normal for this coin is ${(r.press.mean * 100).toFixed(1)}%`, r.s === "BTC" ? "This is BTC" : r.checks[4] > 0 ? "Doing better than BTC" : r.checks[4] < 0 ? "Doing worse than BTC" : "About the same as BTC"];
  const tops = r.p > r.high ? `Above the highest price of the last ${TREND} candles (${price(r.high)}).` : `Resistance ${price(r.high)} (${away(r.high)}).`, lows = r.p < r.low ? `Below the lowest price of the last ${TREND} candles (${price(r.low)}).` : `Support ${price(r.low)} (${away(r.low)}).`;
  const soon = app.calendar.find((e) => e.impact === "High" && e.time > Date.now() / 1000 && e.time < Date.now() / 1000 + 86400), warn = h("p", { class: "small mixed", hidden: true }), out = h("div", { class: "size-out", role: "status" });
  funding().then(async (rows) => { const f = futureOf(rows, r.s, r.p); if (f && crowdSide(f.rate)) { warn.textContent = `⚠ ${crowdText(f.rate, await growth(f.symbol))}`; warn.hidden = false; } }).catch(() => {});
  const field = (label, k) => h("label", {}, h("span", { class: "small muted" }, label), h("input", { type: "number", inputmode: "decimal", min: 0, step: "any", value: cn[k], "data-size": k, oninput: (ev) => { cn[k] = ev.target.value; keepCoins(); sizeText(out, r); } }));
  sizeText(out, r);
  return h("div", { class: "coin-detail" }, m.side !== 0 && isAgainst(r, m) && h("p", { class: "note" }, m.side > 0 ? `Most coins are strong on ${name}, but ${r.s} is weak. A long here goes against this coin's own direction.` : `Most coins are weak on ${name}, but ${r.s} is strong. A short here goes against this coin's own direction.`),
    h("div", { class: "coin-parts" }, h("section", {}, h("h3", {}, `${r.s} on ${name}: ${r.up} of 5 up, ${r.down} down`), h("ul", { class: "lines checks" }, CHECK_NAMES.map((t, i) => h("li", {}, h("span", {}, h("strong", {}, t), h("span", { class: "small muted" }, text[i])), h("span", { class: r.checks[i] > 0 ? "up" : r.checks[i] < 0 ? "down" : "muted" }, r.checks[i] > 0 ? "▲ Up" : r.checks[i] < 0 ? "▼ Down" : "– None"))))),
      h("section", {}, h("h3", {}, "Support and resistance"), h("p", {}, tops), h("p", {}, lows), warn, soon && h("p", { class: "small mixed" }, `⚠ ${soon.country} ${soon.title}, ${when(soon.time)}. The price may swing either way.`),
        h("h3", { class: "size-head" }, "Stop loss and position size"), button([[1, "Long"], [-1, "Short"]], cn.side, (k) => { cn.side = k; sizeText(out, r); }, "Direction"),
        h("div", { class: "size-in" }, field("Your balance, $", "balance"), field("Risk per trade, %", "risk")), out)),
    app.assets.some((a) => a.symbol === r.s) && h("p", {}, h("a", { href: `#/asset/${r.s}` }, `Open the ${r.s} charts`)));
}
/* The stop is two normal candles away, so ordinary noise does not reach it. The size follows from the loss you accept. */
function sizeOfTrade(p, range, way, balance, risk) {
  const gap = 2 * range, stop = p - way * gap;
  if (!(balance > 0) || !(risk > 0) || risk > 100 || !(gap > 0) || stop <= 0) return null;
  const loss = (balance * risk) / 100, coins = loss / gap;
  return { stop, far: gap / p, loss, coins, value: coins * p, lever: (coins * p) / balance, target: p + way * 2 * gap };
}
function sizeText(out, r) {
  const live1 = coinNow(r.s, cn.frame) || r, t = sizeOfTrade(live1.p, live1.range, cn.side, +cn.balance, +cn.risk), long = cn.side > 0;
  if (!t) return out.replaceChildren(h("p", { class: "muted" }, "Enter a balance and a percentage between 0 and 100."));
  const wall = long ? live1.high : live1.low, blocked = long ? wall > live1.p && wall < t.target : wall < live1.p && wall > t.target, line = (a, b, c) => h("div", {}, h("span", { class: "small muted" }, a), h("strong", { class: "num" }, b), h("span", { class: "small muted" }, c));
  const wrong = Math.sign(live1.side) === -cn.side;
  out.replaceChildren(wrong ? h("p", { class: "note" }, `${r.s} is ${live1.side > 0 ? "strong" : "weak"} on ${frameName(cn.frame)}. A ${long ? "long" : "short"} goes against it.`) : "", h("div", { class: "trio" }, line("Stop loss", price(t.stop), `${whole(t.far) === "0%" ? pct(t.far, 2).slice(1) : `${(t.far * 100).toFixed(1)}%`} away`), line("Position size", dollars(t.value), `${t.coins.toLocaleString("en-US", { maximumSignificantDigits: 4 })} ${r.s}`), line("If the stop is hit", `−${dollars(t.loss)}`, "plus fees")),
    h("p", { class: "small" }, `${t.lever > 1 ? `This needs at least ${Math.ceil(t.lever * 10) / 10}x leverage. ` : "No leverage needed. "}To earn twice what you risk, the price has to reach ${t.target > 0 ? price(t.target) : "below zero, which is impossible"}.${blocked ? ` ${long ? "Resistance" : "Support"} at ${price(wall)} is in the way.` : ""}`),
    h("p", { class: "small muted" }, "In a fast market you can lose more than this, because the stop can fill at a worse price."));
}

function paintCoins(force = false) {
  const e = cn.el;
  if (!e || !cn.root.isConnected || !app.dominance) return;
  cn.painted = Date.now();
  const rows = coinNames().map((s) => coinNow(s, cn.frame)).filter(Boolean), m = marketSide(rows);
  e.problem.hidden = !cn.problem; e.problem.textContent = cn.problem;
  if (rows.length < 10) { e.list.replaceChildren(h("li", { class: "empty" }, cn.problem ? "" : `Loading the coins…${cn.waiting ? ` ${cn.waiting} left.` : ""}`)); if (!cn.key) e.market.replaceChildren(h("p", { class: "muted" }, "Loading…")); return; }
  const query = cn.query.trim().toUpperCase(), fits1 = { all: () => true, against: (r) => isAgainst(r, m), strong: (r) => r.side > 0, weak: (r) => r.side < 0 }[cn.show];
  const list = rows.filter((r) => fits1(r) && (!query || r.s.includes(query))).sort((a, b) => isAgainst(b, m) - isAgainst(a, m) || (b.up - b.down) * (m.side || 1) - (a.up - a.down) * (m.side || 1));
  const open = rows.find((r) => r.s === cn.open), key = [cn.frame, cn.show, query, cn.open, m.side, list.map((r) => r.s + r.checks), open ? open.p > open.high : ""].join();
  if (!force && key === cn.key) return;
  if (!force && e.list.contains(document.activeElement) && document.activeElement.matches("input")) return; // Someone is typing a number.
  cn.key = key;
  const at = e.list.contains(document.activeElement) && document.activeElement.dataset.coin;
  e.market.replaceChildren(...marketPanel(rows, m).filter(Boolean));
  e.list.replaceChildren(...(list.length ? list.map((r) => coinLine(r, m)) : [h("li", { class: "empty" }, query ? "No coin with that name here." : cn.show === "against" ? "No coin is going against the market right now." : "None right now.")]));
  if (!force && at) document.querySelector(`[data-coin="${CSS.escape(at)}"]`)?.focus({ preventScroll: true });
  e.tested.replaceChildren(...coinTest());
}
/* Called for every message of the live stream. */
function moveCoins() { if (cn.root && cn.root.isConnected && Date.now() - cn.painted > 2000) paintCoins(); }
async function loadCoins() {
  if (!app.dominance) { cn.problem = "The coin list is not ready yet. It comes with the next update, in about 15 minutes."; return paintCoins(); }
  const run = ++cn.run, frame = cn.frame;
  const failed = await readCoins(frame, coinNames(), (n) => { if (run === cn.run) { cn.waiting = n; if (Date.now() - cn.painted > 700) paintCoins(); } });
  if (run !== cn.run) return;
  cn.waiting = 0; cn.problem = failed > 5 ? `Could not load ${failed} requests from Binance. Some networks block it. It will try again by itself.` : "";
  paintCoins();
}
function coins() {
  const e = cn.el = { status: h("p", { class: "small muted", "data-status": true }, "Connecting to live prices…"), problem: h("p", { class: "note", hidden: true }), market: h("section", { class: "panel" }, h("p", { class: "muted" }, "Loading…")), list: h("ul", { class: "list coins" }), tested: h("div", {}) };
  cn.key = "";
  const frames = button(Object.keys(COIN_FRAMES).map((f) => [f, frameName(f)]), cn.frame, (f) => { cn.frame = f; cn.key = ""; keepCoins(); paintCoins(true); loadCoins(); }, "Timeframe");
  frames.classList.add("frames");
  cn.root = h("div", { class: "dominance" }, h("h1", {}, "Coins"), h("p", { class: "muted" }, "Is the coin you want to trade as strong as the market? Tap a coin for the reasons, a stop loss and a position size."), frames, e.status, e.problem, e.market,
    h("div", { class: "coin-tools" }, button([["all", "All"], ["against", "Against the market"], ["strong", "Strong"], ["weak", "Weak"]], cn.show, (k) => { cn.show = k; paintCoins(true); }, "Which coins"),
      h("label", { class: "search" }, h("span", { class: "sr" }, "Find a coin"), h("input", { type: "search", placeholder: "Find a coin", autocomplete: "off", value: cn.query, oninput: (ev) => { cn.query = ev.target.value; paintCoins(true); } }))),
    h("p", { class: "small muted" }, `The five marks, left to right: ${CHECK_NAMES.join(", ").replace(/, ([A-Z])(?=[a-z])/g, (_, c) => `, ${c.toLowerCase()}`)}.`), e.list,
    h("details", {}, h("summary", {}, "How does this work, and does it predict?"), e.tested));
  setTimeout(loadCoins);
  return cn.root;
}
setInterval(() => { if (!document.hidden && app && cn.root && cn.root.isConnected) loadCoins(); }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && app && cn.root && cn.root.isConnected) loadCoins(); });
/* One line beside an altcoin LONG or SHORT: is the coin itself on that side? */
async function coinNote(s, way) {
  await readCoins("4h", ["BTC", s]);
  const r = coinNow(s, "4h");
  if (!r) return "";
  const same = Math.sign(r.side) === way;
  return !r.side ? `${s} itself is mixed: ${r.up} of 5 checks up, ${r.down} down (4h).` : `${same ? "✓" : "✕"} ${s} itself is ${r.side > 0 ? "strong" : "weak"}: ${r.side > 0 ? r.up : r.down} of 5 checks ${r.side > 0 ? "up" : "down"} (4h).`;
}
/* What the past test found on this timeframe, in one line. */
function testLine() {
  const t = app.coinTest, x = t && t.frames[cn.frame] && t.frames[cn.frame].all, name = frameName(cn.frame);
  if (!x || x.gap === null) return "Not tested yet on this timeframe.";
  if (x.gap <= 0) return `Past test on ${name}: no use. Strong coins did not stay stronger afterwards. Use 4h to choose a coin.`;
  const size = `${(x.gap * 100).toFixed(2)}%`;
  return x.t >= t.pass && x.steady ? `Past test on ${name}: strong coins stayed stronger and weak coins stayed weaker, but only by ${size} on average over the next ${t.look} candles. Fees can cost more than that, so use this to choose a coin, not as a reason to enter.`
    : `Past test on ${name}: a lead of ${size} on average, which is too uncertain to trust. 4h did better.`;
}
function coinTest() {
  const t = app.coinTest;
  return [h("dl", {}, [["Moving now", `The change over the last ${LOOK} candles. It counts only if it is at least half of the usual size for that coin.`], ["Trend", `The price is above or below its average of the last ${TREND} candles.`], ["Longer trend", "The same on a longer timeframe: 1h for 15m, 4h for 1h, 1D for 4h and 1W for 1D."],
    ["Buyers and sellers", "Whether buyers or sellers started more of the trades than is normal for that coin. Binance spot only."], ["Compared with BTC", "Whether the coin did better or worse than Bitcoin."],
    ["Strong and weak", "Strong needs four checks up and none down. Leans strong needs two more up than down. Weak works the same way."], ["Against the market", "At least 60% of the coins are on one side and this coin is on the other."],
    ["Support and resistance", `The lowest and highest price of the ${TREND} candles before this one. Breaking them did not pass our test, so they do not count in the score.`], ["Stop loss", "Twice the average size of a candle, measured from the price now."]].map(([a, b]) => [h("dt", {}, a), h("dd", {}, b)])),
  t && h("p", {}, `We tested ${t.coins} coins on past candles. The table shows how much better the strong coins did than the average coin over the next ${t.look} candles, and the weak ones worse. Coins that have disappeared are not in the test, and fees are not taken off.`),
  t && h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Timeframe", "Average lead", "Beat the average coin", "Proven"].map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, Object.entries(t.frames).map(([f, { all: x }]) => h("tr", {}, h("td", {}, frameName(f)), h("td", {}, pct(x.gap, 2)), h("td", {}, whole(x.beat)), h("td", {}, x.t >= t.pass && x.steady ? "Yes, but small" : "No"))))))].filter(Boolean);
}
