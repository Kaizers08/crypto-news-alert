"use strict";
/* Panic buy is the same idea, but the order waits under the lowest price of the last candles.
   Crash buy, on 1h (intraday) and on 4h (day trade): buy orders far under the price, for the most traded coins that are in an uptrend. The rules are the same as in tracker/dips.py and tools/study_crash.mjs. */
const DIP = { fee: 0.002, hold: 12, need: 206 };
const DIP_STYLES = {
  dips1: { id: "hour", frame: "1h", step: 3600, low: 0, deep: 6, gain: 1, room: 3, trend: "own", strategy: "Crash buy", name: "Intraday", hold: "12 hours", tests: [[364, 0.964, 0.0125, -0.127], [110, 0.8, 0.0049, -0.066]], note: "The newer test made money in 2024, 2025 and 2026, but it has too few trades to be sure." },
  dips: { id: "day", frame: "4h", step: 14400, low: 0, deep: 4, gain: 1, room: 3, trend: "own", strategy: "Crash buy", name: "Day trade", hold: "2 days", tests: [[497, 0.911, 0.0283, -0.233], [151, 0.801, 0.0055, -0.395]], note: "It lost money in 2025 and in 2026. The profit of the newer test comes from the end of 2024. Crash buy 1h did better." },
  panic15: { id: "panic15", frame: "15m", step: 900, low: 24, deep: 10, gain: 2, room: 6, trend: "up", strategy: "Panic buy", name: "Scalp", days: 18, tests: [[317, 0.918, 0.0113, -0.077], [118, 0.898, 0.0084, -0.186], [131, 0.969, 0.0039, -0.6]], note: "It made money in 2024, 2025 and 2026. One of the other coins lost 60% in one trade, so never use much money for one coin." },
  panic2h: { id: "panic2h", frame: "2h", step: 7200, low: 96, deep: 3, gain: 1, room: 6, trend: "down", strategy: "Panic buy", name: "Intraday", days: 55, tests: [[1027, 0.837, 0.0153, -0.208], [333, 0.901, 0.0163, -0.17], [332, 0.889, 0.0116, -0.458]], note: "It lost money in 2023, and in 2026 the other coins lost a little. The rule for a falling market was chosen after the newer trades were seen, so the last row is the fairest one." },
  panic4h: { id: "panic4h", frame: "4h", step: 14400, low: 24, deep: 3, gain: 1, room: 6, trend: "down", strategy: "Panic buy", name: "Day trade", days: 40, tests: [[695, 0.846, 0.0226, -0.37], [194, 0.912, 0.0257, -0.127], [185, 0.919, 0.0272, -0.428]], note: "It made money in 2025 and in 2026. The rule for a falling market was chosen after the newer trades were seen, so the last row is the fairest one." } };
/* The timeframes on this page: one, or all of them. */
const dipKeys = (view = kit.view) => (view === "bids" ? Object.keys(DIP_STYLES) : view.endsWith("All") ? KIT_TIMES[tabOf(view)].slice(1).map(([k]) => k) : DIP_STYLES[view] ? [view] : []);
const dipData = { bars: {}, big: {}, at: {}, busy: false, failed: false };
/* The order that the rule gives after each closed [time, high, low, close] candle, for the next one. null while the trend is wrong. pays: the target is worth the fees. */
function dipOrders(bars, fits, { low: n, deep, gain, room, step }) {
  let sum = 0, a = 0;
  return bars.map(([t, high, low, close], i) => {
    const before = i && bars[i - 1][3];
    if (i) a += (Math.max(high, before) - Math.min(low, before) - a) / Math.min(i, 14);
    sum += close - (i >= 200 ? bars[i - 200][3] : 0);
    if (i < DIP.need - 1 || !fits(t + step, close > sum / 200)) return null;
    const base = n ? Math.min(...bars.slice(i + 1 - n, i + 1).map((b) => b[2])) : close, entry = base - deep * a;
    return { at: t + step, base, atr: a, entry, target: entry + gain * a, stop: entry - room * a, pays: entry > 0 && gain * a > DIP.fee * entry };
  });
}
/* A bid keeps its price until the trend ends or the market has moved more than 1 ATR away from it. */
const dipStays = (bid, order) => Boolean(order) && Math.abs(order.entry - bid.entry) <= bid.atr;
/* The trade that is still open, the one that the last candle ended without reaching its target, and the order for the next candle. */
function dipWalk(bars, fits, st, done = new Set(), robot = null) { // robot: { looked, bid }, the bid it held after that candle.
  const orders = dipOrders(bars, fits, st);
  let bid = null, trade = null, ended = null;
  bars.forEach(([t, high, low, close], i) => {
    ended = null;
    if (bid && low <= bid.entry * 0.9995) { trade = close >= bid.target || done.has(t) ? null : { ...bid, at: t }; bid = null; } // Often it bounces in the same candle. The robot saw that in smaller candles.
    else if (trade && high >= trade.target) trade = null;
    if (trade && (close < trade.stop || t >= trade.at + (DIP.hold - 1) * st.step)) { ended = { ...trade, exit: close, state: close < trade.stop ? "stop" : "time" }; trade = null; }
    const o = orders[i];
    if (robot?.looked === t) bid = robot.bid && !trade ? { ...robot.bid, placed: robot.bid.at } : null;
    if (trade || (bid && !dipStays(bid, o))) bid = null;
    if (!trade && !bid && o?.pays) bid = { ...o, placed: o.at };
  });
  return { order: bid && { ...bid, at: bars.at(-1)[0] + st.step }, trade, ended };
}
/* For the moment each candle closed: was it above its MA 200? */
function dipTrend(bars, step) {
  const m = new Map();
  let sum = 0;
  bars.forEach((b, i) => { sum += b[3] - (i >= 200 ? bars[i - 200][3] : 0); if (i >= 199) m.set(b[0] + step, b[3] > sum / 200); });
  return m;
}
async function loadDips() {
  const names = app.dips?.coins, keys = dipKeys().filter((k) => Date.now() - (dipData.at[k] || 0) >= 55000);
  if (!keys.length || dipData.busy || !names?.length) return;
  dipData.busy = true;
  try {
    const load = async (map, frame, limit) => { await Promise.all([...new Set(["BTC", ...names])].map(async (s) => map.set(s, (await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=${frame}&limit=${limit}`, true)).map((k) => [k[0] / 1000, +k[2], +k[3], +k[4]])))); return map; };
    const big = Math.floor(Date.now() / 14400000), needs = dipData.big.at !== big && keys.some((k) => DIP_STYLES[k].trend !== "own");
    const [four, ...all] = await Promise.all([needs && load(new Map(), "4h", 500), ...keys.map((k) => load(new Map(), DIP_STYLES[k].frame, 300))]);
    if (four) dipData.big = { at: big, bars: four };
    keys.forEach((k, i) => { dipData.bars[k] = all[i]; dipData.at[k] = Date.now(); });
    dipData.failed = false;
  } catch { dipData.failed = true; }
  dipData.busy = false;
  if (dipKeys().length && kit.root?.isConnected) paintKit(true);
}
function dipsView() {
  const e = kit.el, tab = tabOf(kit.view), one = DIP_STYLES[kit.view];
  e.top = h("div", { class: "dips" }); e.list = h("ul", { class: "pick-list" }); e.dipKey = ""; e.score = h("div", {});
  e.desk = tradeDesk(() => [dropdown(app.dips?.coins?.flatMap((s) => dipKeys().map((k) => [`${k}|${s}`, one ? s : `${s}, ${DIP_STYLES[k].frame}`])) || [], kit.dip, (id) => openDip(id, false), "Coin")]);
  return [h("div", { class: "picks one" }, dropdown(KIT_TIMES[tab], kit.view, (v) => { showView(v); kit.el.body.querySelector("select")?.focus(); }, "Timeframe")), one && howTo(kit.view), (!one || tab === "crash") && h("p", { class: "small muted" }, !one && "Choose one timeframe to read how to use it. ", tab === "crash" && h("a", { href: "crash-buy-guide.pdf", target: "_blank", rel: "noopener" }, "Open the guide with pictures (PDF)")), e.top, e.desk.root, e.list, e.score].filter(Boolean);
}
function openDip(id, go = true) { kit.dip = id; kit.dipChosen = true; paintDips(true); kit.el.desk.bars(); if (go) kit.el.desk.root.scrollIntoView({ behavior: "smooth", block: "start" }); }
/* Every coin with an order or an open trade now, for one timeframe. */
function dipRows(k = dipKeys()[0]) {
  const st = DIP_STYLES[k], all = dipData.bars[k], now = Math.floor(Date.now() / 1000 / st.step) * st.step, closed = (s) => all.get(s).filter((b) => b[0] < now), own = st.trend === "own", way = st.trend !== "down", size = own ? st.step : 14400;
  const trend = (s) => dipTrend(own ? closed(s) : dipData.big.bars.get(s) || [], size), btc = trend("BTC"), at = (t) => Math.floor(t / size) * size, sides = {};
  const rows = app.dips.coins.filter((s) => all.has(s)).flatMap((s) => {
    const mine = trend(s), last = all.get(s).at(-1), p = live.coins.get(s)?.p || last[3], low = last[0] === now ? Math.min(last[2], p) : p, high = last[0] === now ? Math.max(last[1], p) : p;
    sides[s] = mine.get(at(now));
    const { order, trade, ended } = dipWalk(closed(s), (t) => btc.get(at(t)) === way && mine.get(at(t)) === way, st, new Set((app.dips[st.id]?.done || []).filter((x) => x.s === s).map((x) => x.at)), app.dips[st.id]?.bids ? { looked: app.dips[st.id].looked, bid: app.dips[st.id].bids[s] } : null);
    if (trade) return { k, s, p, ...trade, state: high >= trade.target ? "target" : "open" };
    const close = ended && last[0] >= now - st.step ? [{ k, s, p, ...ended }] : [];
    return order && order.at === now ? [...close, { k, s, p, ...order, state: low <= order.entry ? "filled" : "waiting" }] : close;
  });
  return { k, st, rows, sides, up: btc.get(at(now)) === way, next: now + st.step };
}
const dipSay = (r) => ({ waiting: [`Waiting. The price must fall ${plain1(1 - r.entry / r.p)} to buy.`, "muted"], filled: ["Bought in this candle. Put the sell order at the target.", "up"], open: [`Bought ${when(r.at)}. ${pct(r.p / r.entry - 1.002, 2)} if closed now, after fees`, r.p / r.entry > 1.002 ? "up" : "down"], target: ["Close: the target was reached. This trade is finished.", "up"], stop: ["Close now: the candle closed under the stop.", "down"], time: ["Close now: the time is over.", "mixed"] })[r.state];
const dipPastOf = new Map(); // The earlier pretend trades of a coin, kept for half an hour.
function dipHistory(id, s, st) { const old = dipPastOf.get(id); if (old && Date.now() - old.at < 1800000) return old.v; const v = dipPast(s, st); dipPastOf.set(id, { at: Date.now(), v }); v.catch(() => dipPastOf.delete(id)); return v; }
/* What the chart draws and says for one coin on one timeframe. */
function dipItem(id, parts) {
  const [k, s] = id.split("|"), st = DIP_STYLES[k], part = parts.find((x) => x.k === k), r = part?.rows.find((x) => x.s === s), side = st.trend === "down" ? "below" : "above", big = st.trend === "own" ? st.frame : "4h", open = r && r.state !== "waiting", over = r && ["stop", "time", "target"].includes(r.state);
  const item = { id, s, frame: st.frame, title: `${st.strategy} ${st.frame}`, plan: r && !over ? { way: 1, at: r.at, entry: r.entry, target: r.target, stop: r.stop, from: open ? r.at : r.placed, live: open } : null, loadPast: () => dipHistory(id, s, st),
    trend: big, extra: () => (r && st.low && !open ? [baseLine(r)] : []) };
  const baseLine = (o) => ({ v: o.base, text: `Lowest price of ${st.low} candles ${price(o.base)}`, kind: "look" }), plural = (n) => `${n} normal candle${n === 1 ? "" : "s"} (ATR)`;
  const until = (o) => o.at + DIP.hold * st.step;
  /* What the chart shows for this order or for an earlier trade: the trend, the candles that were measured, and the distances. */
  item.study = (t) => { const o = t || (over ? null : r); return { trend: true, n: 2, first: 3, ...(o ? { many: st.low > 0, base: o.base, from: (o.placed || o.at) - (st.low || 1) * st.step, to: o.placed || o.at, until: t || open ? until(o) : 0, far: [`−${st.deep} ATR`, `+${st.gain} ATR`, `−${st.room} ATR`], extra: st.low ? [baseLine(o)] : [] } : {}) }; };
  const steps = (o, was) => [[2, st.low ? `When the bid was placed, the lowest price of the last ${st.low} candles was ${price(o.base)}.` : `When the bid was placed, the last ${st.frame} candle closed at ${price(o.base)}.`]];
  const after = (o, t) => planSteps(4, { way: 1, entry: o.entry, target: o.target, stop: o.stop, frame: st.frame, until: t ? until(o) : 0, hold: `${st.step * DIP.hold / 3600} hours`, atr: st.gain, closes: true });
  item.story = (t) => [[1, `${s === "BTC" ? "Bitcoin was" : `${s} and Bitcoin were`} ${side} the MA 200 on ${big}, so orders were on.`], ...steps(t, true), [3, `The bid was placed ${plural(st.deep)} lower, at ${price(t.entry)}, on ${when(t.placed)}. ${t.miss ? "The price never fell that far." : `The price fell to it on ${when(t.bought)}.`}`], ...(t.miss ? [`Not bought. The bid ended on ${when(t.end)}, because ${t.why === "off" ? "the trend was over" : "the market had moved more than one normal candle away, so the app placed a new one"}.`] : [...after(t, true), `${t.made > 0 ? "It worked" : "It did not work"}. ${endName[t.how]} on ${when(t.end)}: ${share(t.made)} after fees.`])];
  item.words = (p) => {
    const t = item.past?.trades.filter((x) => x.end), sum = t && sumTrades(t), out = [];
    if (!r) out.push(part?.up ? (part.sides[s] === (side === "above") ? `No order for ${s} now: the bounce would be too small to pay the fees, or the coin is too new.` : `No order for ${s} now: Bitcoin is ${side} its MA 200 on ${big}, but ${s} is not.`) : `No order now. The strategy waits until Bitcoin is ${side} its MA 200 on ${big}.`);
    else {
      out.push([1, `${s === "BTC" ? "Bitcoin is" : `${s} and Bitcoin are`} ${side} the MA 200 on ${big}, so orders are on.`]);
      if (!over) out.push(...steps(r), [3, r.state === "waiting" ? `The bid is ${plural(st.deep)} lower, at ${price(r.entry)}, since ${when(r.placed)}. The price must fall ${plain1(1 - r.entry / p)} to buy. The bid stays there until it is bought, the trend ends, or the market moves more than one normal candle away. Then the app thinks of a new one.` : dipSay({ ...r, p })[0]], ...after(r, open)); else out.push(dipSay({ ...r, p })[0]);
    }
    out.push(!sum ? "Looking for its earlier bids…" : item.past.bids ? `Since ${when(item.past.since, { month: "short", day: "numeric" })} the app would have placed ${item.past.bids.length} bids for ${s}. ${sum.n ? `${sum.n} ${sum.n === 1 ? "was" : "were"} bought and finished: ${sum.won} worked, ${sum.n - sum.won} did not, ${share(sum.made / sum.n)} each after fees.` : "None was bought, because the price never fell that far."}` : "");
    return out;
  };
  return item;
}
const dipTest = (t) => [String(t[0]), plain1(t[1]), pct(t[2], 2), pct(t[3], 1)];
function paintDips() {
  const e = kit.el, keys = dipKeys(), d = app.dips, ready = keys.filter((k) => dipData.at[k]);
  e.status.textContent = "";
  e.desk.root.hidden = !d?.coins?.length || !ready.length;
  if (!d?.coins?.length || keys.some((k) => !d[DIP_STYLES[k].id]?.score)) return e.top.replaceChildren(h("p", { class: "empty" }, "The first prices come after the next update."));
  if (keys.some((k) => Date.now() - (dipData.at[k] || 0) > 60000)) loadDips();
  if (!ready.length) return e.top.replaceChildren(h("p", { class: dipData.failed ? "note" : "empty" }, dipData.failed ? "Could not load the candles from Binance. It will try again by itself." : "Loading the candles…"));
  const parts = ready.map((k) => dipRows(k)), rows = parts.flatMap((x) => x.rows).sort((a, b) => (a.state === "waiting") - (b.state === "waiting") || b.entry / b.p - a.entry / a.p), idOf = (r) => `${r.k}|${r.s}`, only = keys.length === 1;
  /* The chart shows the coin you chose, or else the one that is bought or closest to its price. */
  const chosen = kit.dipChosen && keys.includes(kit.dip.split("|")[0]) && d.coins.includes(kit.dip.split("|")[1]), still = rows.some((r) => idOf(r) === kit.dip), first = rows.find((r) => r.state !== "waiting");
  const was = kit.dip;
  if (!chosen && (!still || (first && idOf(first) !== kit.dip))) kit.dip = rows.length ? idOf(first || rows[0]) : `${ready[0]}|BTC`;
  e.desk.show(dipItem(kit.dip, parts));
  if (was !== kit.dip) e.desk.bars();
  const key = JSON.stringify([kit.dip, rows.map((r) => [r.k, r.s, r.state, r.p]), parts.map((x) => [x.k, x.up, x.next]), keys.map((k) => d[DIP_STYLES[k].id].score)]);
  if (key === e.dipKey) return;
  e.dipKey = key;
  const on = parts.some((x) => x.up), why = ({ st, up, rows: l, next }) => { const big = st.trend === "own" ? st.frame : "4h", low = st.trend === "down"; return up ? `Bitcoin is ${low ? "below" : "above"} its MA 200 on ${big}. ${l.length} of the ${d.coins.length} most traded coins have a price here. The app checks each bid again at ${clock(next)}, when the ${st.frame} candle closes.` : `${low ? "Bitcoin is above its MA 200 on 4h. This strategy only works in a falling market." : `Bitcoin is below its MA 200 on ${big}, so a crash is more likely to continue.`} Cancel open buy orders. Next check at ${clock(next)}.`; };
  e.top.replaceChildren(h("section", { class: "panel monitor" }, h("p", { class: `answer ${on ? "up" : "mixed"}` }, on ? "▲ ORDERS ARE ON" : "◆ NO ORDERS NOW"),
    only ? h("p", {}, why(parts[0])) : h("ul", { class: "lines" }, parts.map((x) => h("li", { class: "time-line" }, h("strong", { class: x.up ? "up" : "mixed" }, `${x.up ? "▲" : "◆"} ${x.st.frame}, ${x.st.name.toLowerCase()}`), h("span", {}, x.up ? `On, ${x.rows.length} coins. Next check at ${clock(x.next)}.` : `Waiting. Bitcoin is not ${x.st.trend === "down" ? "below" : "above"} its MA 200 on ${x.st.trend === "own" ? x.st.frame : "4h"}.`)))),
    h("p", { class: "small mixed" }, "Still testing. It won often in tests, but it is not proven. This page only gives signals: where to buy and when to close. It never places orders.")));
  const held = e.list.contains(document.activeElement) && document.activeElement.dataset.dip;
  e.list.replaceChildren(...rows.map((r) => h("li", { class: "pick-row" }, h("div", { class: "pick-head" }, h("button", { type: "button", class: "pick-coin chart-link", onclick: () => openDip(idOf(r)) }, r.s), ["stop", "time", "target"].includes(r.state) ? h("strong", { class: "down" }, "■ Close") : ["open", "filled"].includes(r.state) ? h("strong", { class: "up" }, "● Bought") : h("strong", { class: "up" }, "▲ Buy limit"), h("span", { class: "muted" }, DIP_STYLES[r.k].frame), h("button", { type: "button", class: "to-chart", "data-dip": idOf(r), "aria-label": `Chart of ${r.s} on ${DIP_STYLES[r.k].frame}`, "aria-pressed": String(idOf(r) === kit.dip), onclick: () => openDip(idOf(r)) }, idOf(r) === kit.dip ? "On the chart" : "Chart")),
    h("dl", { class: "pick-plan num" }, [["Buy at", r.entry], ["Target", r.target], ["Stop, at close", r.stop], ["Now", r.p]].map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, price(b))))), h("p", { class: `num ${dipSay(r)[1]}` }, dipSay(r)[0]))));
  if (held) e.list.querySelector(`[data-dip="${held}"]`)?.focus({ preventScroll: true });
  const st = DIP_STYLES[keys[0]], s = d[st.id].score, day = (x) => when(x, { month: "short", day: "numeric" }), done = keys.flatMap((k) => d[DIP_STYLES[k].id].done.map((p) => ({ ...p, frame: DIP_STYLES[k].frame }))).sort((a, b) => b.result.time - a.result.time), table = (head, body) => h("div", { class: "scroll whole" }, h("table", {}, h("thead", {}, h("tr", {}, head.map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, body.map((l) => h("tr", {}, l.map((x) => h("td", {}, x)))))));
  e.score.replaceChildren(...[h("h2", {}, "Score"),
    only ? h("p", {}, s.n ? `Since ${day(d[st.id].start)}: ${s.won} of ${s.n} finished trades made money, ${pct(s.made / s.n, 2)} each on average after fees.` : `Counting since ${day(d[st.id].start)}. No finished trades yet. ${st.days ? `Trades are rare: the newer test had them on ${st.days} days in 27 months.` : "Crashes are rare. In the newer test there was about one such day a month or less."}`)
      : table(["Timeframe", "Finished", "Won", "Average after fees"], keys.map((k) => { const { score: x } = d[DIP_STYLES[k].id]; return [DIP_STYLES[k].frame, String(x.n), x.n ? plain1(x.won / x.n) : "–", x.n ? pct(x.made / x.n, 2) : "–"]; })),
    !only && h("p", { class: "small muted" }, `Real time, since ${day(Math.min(...keys.map((k) => d[DIP_STYLES[k].id].start)))}. Trades are rare, so this grows slowly.`),
    done.length > 0 && h("details", {}, h("summary", {}, "Finished trades"), h("ul", { class: "lines" }, done.map((p) => h("li", { class: "event" }, h("strong", {}, chartLink(p.s), only ? "" : `, ${p.frame}`), h("span", { class: `num ${p.result.made > 0 ? "up" : "down"}` }, `${{ stop: "Stop", target: "Target", time: "Time over" }[p.result.how]}, ${pct(p.result.made, 2)}`), h("span", { class: "small muted" }, when(p.result.time)))))),
    h("h2", {}, "How it did in tests"),
    only ? table(["Test", "Trades", "Won", "Average after fees", "Worst"], st.tests.map((t, i) => [["2021 to August 2024, used to choose the rules", "September 2024 to November 2026, newer trades", "The same newer months, 20 other coins"][i], ...dipTest(t)]))
      : table(["September 2024 to November 2026", "Trades", "Won", "Average after fees", "Worst"], keys.map((k) => [`${DIP_STYLES[k].frame}, ${DIP_STYLES[k].name.toLowerCase()}`, ...dipTest(DIP_STYLES[k].tests[1])])),
    only && h("p", {}, st.note), h("p", { class: "small muted" }, "Tested on the 20 most traded coins of each month, also those that Binance removed later, with 5-minute candles inside each trade. Candles were tried with three different start times, so one crash can count up to three times.")].filter(Boolean));
}
setInterval(() => { if (!document.hidden && kit.root?.isConnected && dipKeys().length && !press.on) PAINTERS[kit.view](); }, 3000);
