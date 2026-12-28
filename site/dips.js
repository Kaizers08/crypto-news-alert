"use strict";
/* Crash buy: buy orders far under the price, for the most traded coins that are in an uptrend. The rules are the same as in tracker/dips.py and tools/study_dips.mjs. */
const DIP = { step: 14400, deep: 4, gain: 1, room: 3, hold: 12, need: 206 };
const DIP_TESTS = [["2020 to 2024, used to choose the rules", 139, 0.892, 0.0277], ["2024 to 2026, newer trades", 39, 0.872, 0.0209], ["2024 to 2026, candles starting at other hours", 102, 0.676, 0.0014]];
const dipData = { bars: new Map(), at: 0, busy: false, failed: false };
/* Walks through closed [time, high, low, close] candles: the trade that is still open, or the order for the next candle. */
function dipWalk(bars, btcUp) {
  let sum = 0, a = 0, order = null, trade = null;
  const make = (i) => { const c = bars[i][3], entry = c - DIP.deep * a; return entry > 0 && c > sum / 200 && btcUp(bars[i][0]) ? { at: bars[i][0] + DIP.step, entry, target: entry + DIP.gain * a, stop: entry - DIP.room * a } : null; };
  for (let i = 0; i < bars.length; i++) {
    const [t, high, low, close] = bars[i], before = i && bars[i - 1][3];
    if (i) a += (Math.max(high, before) - Math.min(low, before) - a) / Math.min(i, 14);
    sum += close - (i >= 200 ? bars[i - 200][3] : 0);
    if (order && order.at === t && low <= order.entry) trade = order;
    else if (trade && high >= trade.target) trade = null;
    if (trade && (close < trade.stop || t >= trade.at + (DIP.hold - 1) * DIP.step)) trade = null;
    order = !trade && i >= DIP.need - 1 ? make(i) : null;
  }
  return { order, trade };
}
async function loadDips() {
  const names = app.dips?.coins;
  if (dipData.busy || !names?.length || Date.now() - dipData.at < 55000) return;
  dipData.busy = true;
  try {
    await Promise.all([...new Set(["BTC", ...names])].map(async (s) => dipData.bars.set(s, (await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=4h&limit=300`, true)).map((k) => [k[0] / 1000, +k[2], +k[3], +k[4]]))));
    dipData.at = Date.now(); dipData.failed = false;
  } catch { dipData.failed = true; }
  dipData.busy = false;
  if (kit.view === "dips" && kit.root?.isConnected) paintDips(true);
}
function dipsView() {
  const e = kit.el;
  e.top = h("div", { class: "dips" }); e.list = h("ul", { class: "pick-list" }); e.dipKey = ""; e.score = h("div", {});
  return [howTo("dips"), h("p", {}, h("a", { href: "crash-buy-guide.pdf", target: "_blank", rel: "noopener" }, "Open the guide with pictures (PDF)")), e.top, e.list, e.score];
}
/* Every coin with an order or an open trade now. */
function dipRows() {
  const now = Math.floor(Date.now() / 1000 / DIP.step) * DIP.step, closed = (s) => dipData.bars.get(s).filter((b) => b[0] < now), btc = closed("BTC"), up = new Set();
  let sum = 0;
  btc.forEach((b, i) => { sum += b[3] - (i >= 200 ? btc[i - 200][3] : 0); if (i >= 199 && b[3] > sum / 200) up.add(b[0]); });
  const rows = app.dips.coins.filter((s) => dipData.bars.has(s)).map((s) => {
    const { order, trade } = dipWalk(closed(s), (t) => up.has(t)), last = dipData.bars.get(s).at(-1), p = live.coins.get(s)?.p || last[3], low = last[0] === now ? Math.min(last[2], p) : p, high = last[0] === now ? Math.max(last[1], p) : p;
    if (trade) return { s, p, ...trade, state: high >= trade.target ? "target" : "open" };
    return order && order.at === now ? { s, p, ...order, state: low <= order.entry ? "filled" : "waiting" } : null;
  }).filter(Boolean);
  return { rows: rows.sort((a, b) => (a.state === "waiting") - (b.state === "waiting") || b.entry / b.p - a.entry / a.p), up: up.has(now - DIP.step), next: now + DIP.step };
}
const dipSay = (r) => ({ waiting: [`Waiting. The price must fall ${plain1(1 - r.entry / r.p)} to buy.`, "muted"], filled: ["Bought in this candle. Put the sell order at the target.", "up"], open: [`Bought ${when(r.at)}. ${pct(r.p / r.entry - 1.002, 2)} if closed now, after fees`, r.p / r.entry > 1.002 ? "up" : "down"], target: ["At the target. This trade is finished.", "up"] })[r.state];
function paintDips() {
  const e = kit.el, d = app.dips;
  kit.el.status.textContent = "";
  if (!d?.coins?.length) return e.top.replaceChildren(h("p", { class: "empty" }, "The first prices come after the next 4h candle closes."));
  if (Date.now() - dipData.at > 60000) loadDips();
  if (!dipData.at) return e.top.replaceChildren(h("p", { class: dipData.failed ? "note" : "empty" }, dipData.failed ? "Could not load the candles from Binance. It will try again by itself." : "Loading the candles…"));
  const { rows, up, next } = dipRows(), key = JSON.stringify([rows.map((r) => [r.s, r.state, r.p]), up, next, d.score]);
  if (key === e.dipKey) return;
  e.dipKey = key;
  e.top.replaceChildren(h("section", { class: "panel monitor" }, h("p", { class: `answer ${up ? "up" : "mixed"}` }, up ? "▲ ORDERS ARE ON" : "◆ NO ORDERS NOW"),
    h("p", {}, up ? `Bitcoin is above its MA 200 on 4h. ${rows.length} of the ${d.coins.length} most traded coins have a price here. The prices change at ${clock(next)}, when the 4h candle closes.` : `Bitcoin is below its MA 200 on 4h, so a crash is more likely to continue. Cancel open buy orders. Next check at ${clock(next)}.`),
    h("p", { class: "small mixed" }, "Still testing. It won often in tests, but the newer results are not strong enough to call it proven. Try it without real money first.")));
  e.list.replaceChildren(...rows.map((r) => h("li", { class: "pick-row" }, h("div", { class: "pick-head" }, h("strong", { class: "pick-coin" }, r.s), h("strong", { class: "up" }, "▲ Buy limit"), h("span", { class: "muted" }, "4h")),
    h("dl", { class: "pick-plan num" }, [["Buy at", r.entry], ["Target", r.target], ["Stop, at close", r.stop], ["Now", r.p]].map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, price(b))))), h("p", { class: `num ${dipSay(r)[1]}` }, dipSay(r)[0]))));
  const s = d.score;
  e.score.replaceChildren(...[h("h2", {}, "Score"), h("p", {}, s.n ? `Since ${when(d.start, { month: "short", day: "numeric" })}: ${s.won} of ${s.n} finished trades made money, ${pct(s.made / s.n, 2)} each on average after fees.` : `Counting since ${when(d.start, { month: "short", day: "numeric" })}. No finished trades yet. Crashes are rare: in the tests there was less than one crash day a month.`),
    d.done.length > 0 && h("details", {}, h("summary", {}, "Finished trades"), h("ul", { class: "lines" }, d.done.map((p) => h("li", { class: "event" }, h("strong", {}, p.s), h("span", { class: `num ${p.result.made > 0 ? "up" : "down"}` }, `${{ stop: "Stop", target: "Target", time: "Time over" }[p.result.how]}, ${pct(p.result.made, 2)}`), h("span", { class: "small muted" }, when(p.result.time)))))),
    h("h2", {}, "How it did in tests"), h("div", { class: "scroll whole" }, h("table", {}, h("thead", {}, h("tr", {}, ["Test", "Trades", "Won", "Average after fees"].map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, DIP_TESTS.map(([a, n, won, avg]) => h("tr", {}, h("td", {}, a), h("td", {}, String(n)), h("td", {}, plain1(won)), h("td", {}, pct(avg, 2))))))),
    h("p", { class: "small muted" }, "The first two tests used all 682 USDT coins with enough history on Binance, also the 190 that were removed later, and took the 20 most traded at that time. The third used 61 of today’s coins. The worst trade lost 16.6%. Many trades happen on the same crash day, so they can win or lose together.")].filter(Boolean));
}
setInterval(() => { if (!document.hidden && kit.view === "dips" && kit.root?.isConnected) paintDips(); }, 3000);
