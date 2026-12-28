"use strict";
/* Crash buy, on 1h (intraday) and on 4h (day trade): buy orders far under the price, for the most traded coins that are in an uptrend. The rules are the same as in tracker/dips.py and tools/study_crash.mjs. */
const DIP = { fee: 0.002, gain: 1, room: 3, hold: 12, need: 206 };
const DIP_STYLES = {
  dips1: { id: "hour", frame: "1h", step: 3600, deep: 6, name: "Intraday", hold: "12 hours", tests: [[351, 0.954, 0.0125, -0.118], [99, 0.798, 0.0061, -0.042]], note: "The newer test made money in 2024, 2025 and 2026, but it has too few trades to be sure." },
  dips: { id: "day", frame: "4h", step: 14400, deep: 4, name: "Day trade", hold: "2 days", tests: [[463, 0.931, 0.0286, -0.179], [142, 0.768, 0.0039, -0.395]], note: "It lost money in 2025 and in 2026. The profit of the newer test comes from the end of 2024. Crash buy 1h did better." } };
const dipStyle = () => DIP_STYLES[kit.view];
const dipData = { bars: {}, at: {}, busy: false, failed: false };
/* Walks through closed [time, high, low, close] candles: the trade that is still open, the one that the last candle ended without reaching its target, and the order for the next candle. */
function dipWalk(bars, btcUp, { deep, step }, done = new Set()) {
  let sum = 0, a = 0, order = null, trade = null, ended = null;
  const make = (i) => { const c = bars[i][3], entry = c - deep * a; return entry > 0 && DIP.gain * a > DIP.fee * entry && c > sum / 200 && btcUp(bars[i][0]) ? { at: bars[i][0] + step, entry, target: entry + DIP.gain * a, stop: entry - DIP.room * a } : null; };
  for (let i = 0; i < bars.length; i++) {
    const [t, high, low, close] = bars[i], before = i && bars[i - 1][3];
    ended = null;
    if (i) a += (Math.max(high, before) - Math.min(low, before) - a) / Math.min(i, 14);
    sum += close - (i >= 200 ? bars[i - 200][3] : 0);
    if (order && order.at === t && low <= order.entry) trade = close >= order.target || done.has(order.at) ? null : order; // Often it bounces in the same candle. The robot saw that in smaller candles.
    else if (trade && high >= trade.target) trade = null;
    if (trade && (close < trade.stop || t >= trade.at + (DIP.hold - 1) * step)) { ended = { ...trade, state: close < trade.stop ? "stop" : "time" }; trade = null; }
    order = !trade && i >= DIP.need - 1 ? make(i) : null;
  }
  return { order, trade, ended };
}
async function loadDips() {
  const names = app.dips?.coins, view = kit.view, st = dipStyle();
  if (!st || dipData.busy || !names?.length || Date.now() - (dipData.at[view] || 0) < 55000) return;
  dipData.busy = true;
  try {
    await Promise.all([...new Set(["BTC", ...names])].map(async (s) => (dipData.bars[view] ||= new Map()).set(s, (await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=${st.frame}&limit=300`, true)).map((k) => [k[0] / 1000, +k[2], +k[3], +k[4]]))));
    dipData.at[view] = Date.now(); dipData.failed = false;
  } catch { dipData.failed = true; }
  dipData.busy = false;
  if (dipStyle() && kit.root?.isConnected) paintDips(true);
}
function dipsView() {
  const e = kit.el;
  e.top = h("div", { class: "dips" }); e.list = h("ul", { class: "pick-list" }); e.dipKey = ""; e.score = h("div", {});
  return [h("h2", {}, `${dipStyle().name}: Crash buy ${dipStyle().frame}`), howTo(kit.view), h("p", {}, h("a", { href: "crash-buy-guide.pdf", target: "_blank", rel: "noopener" }, "Open the guide with pictures (PDF)")), e.top, e.list, e.score];
}
/* Every coin with an order or an open trade now. */
function dipRows() {
  const st = dipStyle(), all = dipData.bars[kit.view], now = Math.floor(Date.now() / 1000 / st.step) * st.step, closed = (s) => all.get(s).filter((b) => b[0] < now), btc = closed("BTC"), up = new Set();
  let sum = 0;
  btc.forEach((b, i) => { sum += b[3] - (i >= 200 ? btc[i - 200][3] : 0); if (i >= 199 && b[3] > sum / 200) up.add(b[0]); });
  const rows = app.dips.coins.filter((s) => all.has(s)).flatMap((s) => {
    const { order, trade, ended } = dipWalk(closed(s), (t) => up.has(t), st, new Set((app.dips[st.id]?.done || []).filter((x) => x.s === s).map((x) => x.at))), last = all.get(s).at(-1), p = live.coins.get(s)?.p || last[3], low = last[0] === now ? Math.min(last[2], p) : p, high = last[0] === now ? Math.max(last[1], p) : p;
    if (trade) return { s, p, ...trade, state: high >= trade.target ? "target" : "open" };
    const close = ended && last[0] >= now - st.step ? [{ s, p, ...ended }] : [];
    return order && order.at === now ? [...close, { s, p, ...order, state: low <= order.entry ? "filled" : "waiting" }] : close;
  });
  return { rows: rows.sort((a, b) => (a.state === "waiting") - (b.state === "waiting") || b.entry / b.p - a.entry / a.p), up: up.has(now - st.step), next: now + st.step };
}
const dipSay = (r) => ({ waiting: [`Waiting. The price must fall ${plain1(1 - r.entry / r.p)} to buy.`, "muted"], filled: ["Bought in this candle. Put the sell order at the target.", "up"], open: [`Bought ${when(r.at)}. ${pct(r.p / r.entry - 1.002, 2)} if closed now, after fees`, r.p / r.entry > 1.002 ? "up" : "down"], target: ["Close: the target was reached. This trade is finished.", "up"], stop: ["Close now: the candle closed under the stop.", "down"], time: ["Close now: the time is over.", "mixed"] })[r.state];
function paintDips() {
  const e = kit.el, st = dipStyle(), d = app.dips && { coins: app.dips.coins, ...app.dips[st.id] };
  kit.el.status.textContent = "";
  if (!d?.coins?.length || !d.score) return e.top.replaceChildren(h("p", { class: "empty" }, "The first prices come after the next update."));
  if (Date.now() - (dipData.at[kit.view] || 0) > 60000) loadDips();
  if (!dipData.at[kit.view]) return e.top.replaceChildren(h("p", { class: dipData.failed ? "note" : "empty" }, dipData.failed ? "Could not load the candles from Binance. It will try again by itself." : "Loading the candles…"));
  const { rows, up, next } = dipRows(), key = JSON.stringify([rows.map((r) => [r.s, r.state, r.p]), up, next, d.score]);
  if (key === e.dipKey) return;
  e.dipKey = key;
  e.top.replaceChildren(h("section", { class: "panel monitor" }, h("p", { class: `answer ${up ? "up" : "mixed"}` }, up ? "▲ ORDERS ARE ON" : "◆ NO ORDERS NOW"),
    h("p", {}, up ? `Bitcoin is above its MA 200 on ${st.frame}. ${rows.length} of the ${d.coins.length} most traded coins have a price here. The prices change at ${clock(next)}, when the ${st.frame} candle closes.` : `Bitcoin is below its MA 200 on ${st.frame}, so a crash is more likely to continue. Cancel open buy orders. Next check at ${clock(next)}.`),
    h("p", { class: "small mixed" }, "Still testing. It won often in tests, but it is not proven. This page only gives signals: where to buy and when to close. It never places orders.")));
  e.list.replaceChildren(...rows.map((r) => h("li", { class: "pick-row" }, h("div", { class: "pick-head" }, h("strong", { class: "pick-coin" }, r.s), ["stop", "time", "target"].includes(r.state) ? h("strong", { class: "down" }, "■ Close") : ["open", "filled"].includes(r.state) ? h("strong", { class: "up" }, "● Bought") : h("strong", { class: "up" }, "▲ Buy limit"), h("span", { class: "muted" }, st.frame)),
    h("dl", { class: "pick-plan num" }, [["Buy at", r.entry], ["Target", r.target], ["Stop, at close", r.stop], ["Now", r.p]].map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, price(b))))), h("p", { class: `num ${dipSay(r)[1]}` }, dipSay(r)[0]))));
  const s = d.score;
  e.score.replaceChildren(...[h("h2", {}, "Score"), h("p", {}, s.n ? `Since ${when(d.start, { month: "short", day: "numeric" })}: ${s.won} of ${s.n} finished trades made money, ${pct(s.made / s.n, 2)} each on average after fees.` : `Counting since ${when(d.start, { month: "short", day: "numeric" })}. No finished trades yet. Crashes are rare. In the newer test there was about one such day a month or less.`),
    d.done.length > 0 && h("details", {}, h("summary", {}, "Finished trades"), h("ul", { class: "lines" }, d.done.map((p) => h("li", { class: "event" }, h("strong", {}, p.s), h("span", { class: `num ${p.result.made > 0 ? "up" : "down"}` }, `${{ stop: "Stop", target: "Target", time: "Time over" }[p.result.how]}, ${pct(p.result.made, 2)}`), h("span", { class: "small muted" }, when(p.result.time)))))),
    h("h2", {}, "How it did in tests"), h("div", { class: "scroll whole" }, h("table", {}, h("thead", {}, h("tr", {}, ["Test", "Trades", "Won", "Average after fees", "Worst"].map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, st.tests.map(([n, won, avg, worst], i) => h("tr", {}, h("td", {}, i ? "September 2024 to November 2026, newer trades" : "2021 to August 2024, used to choose the rules"), h("td", {}, String(n)), h("td", {}, plain1(won)), h("td", {}, pct(avg, 2)), h("td", {}, pct(worst, 1))))))),
    h("p", {}, st.note), h("p", { class: "small muted" }, "Tested on the 20 most traded coins of each month, also those that Binance removed later, with 5-minute candles inside each trade. Candles were tried with three different start times, so one crash can count up to three times.")].filter(Boolean));
}
setInterval(() => { if (!document.hidden && dipStyle() && kit.root?.isConnected) paintDips(); }, 3000);
