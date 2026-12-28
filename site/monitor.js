"use strict";
/* The market monitor. The robot (tracker/watcher.py) looks at every coin when a candle closes and saves at most one pick for each timeframe. This only shows them. */
const REASONS = {
  hue: ["The price moved above the Hue band.", "The price moved below the Hue band."], hull: ["Hull turned up.", "Hull turned down."],
  agree: ["All five indicators now point up.", "All five indicators now point down."], pulse: ["Its pulse trend turned up.", "Its pulse trend turned down."] };
const TURNS = { hue: "Hue", hull: "Hull", agree: "All 5 indicators", pulse: "Pulse" };
const pickName = (id, way) => (SETUPS[id] ? setupName(id, way) : TURNS[id]), signed = (x, d = 2) => pct(x, d);
/* Where the price is now: its result after fees if the trade closed at this moment. */
function pickNow(p) { const c = live.coins.get(p.s); return c ? { p: c.p, made: p.way * (c.p / p.entry - 1) - 0.002, hit: p.way * (c.p - p.stop) <= 0 ? "stop" : p.way * (c.p - p.target) >= 0 ? "target" : "" } : null; }
/* A pick that touched its target or stop is over, also when the price comes back. The robot confirms it at its next update. */
let pickHits = {};
try { pickHits = JSON.parse(localStorage.getItem("pickHits") || "{}"); } catch { /* They are found again. */ }
function pickHit(p) {
  const how = !pickHits[p.id] && pickNow(p)?.hit;
  if (how) {
    pickHits = Object.fromEntries([...Object.entries(pickHits).slice(-50), [p.id, { how, at: Math.floor(Date.now() / 1000), made: p.way * (p[how] / p.entry - 1) - 0.002 }]]);
    try { localStorage.setItem("pickHits", JSON.stringify(pickHits)); } catch { /* Only for this visit. */ }
  }
  return pickHits[p.id] || null;
}
function pickState(p) {
  const now = pickNow(p), over = pickHit(p);
  if (over) return [`${over.how === "stop" ? "It touched the stop" : "It took profit"} on ${when(over.at)}: ${signed(over.made)} after fees. This setup is finished.`, over.made > 0 ? "up" : "down"];
  if (Date.now() / 1000 > p.due) return ["Time is over. The result comes with the next update.", ""];
  if (!now) return ["Waiting for the live price.", ""];
  return [`${signed(now.made)} if closed now, after fees`, now.made > 0 ? "up" : "down"];
}
function pickRow(p) {
  const f = p.facts, k = p.way > 0 ? 0 : 1, [text, tone] = pickState(p), far = Math.abs(p.stop / p.entry - 1), aim = Math.abs(p.target / p.entry - 1);
  return h("li", { class: "pick-row" },
    h("div", { class: "pick-head" }, h("button", { type: "button", class: "pick-coin chart-link", onclick: () => openPick(p.id) }, p.s), h("strong", { class: k ? "down" : "up" }, k ? "▼ Short" : "▲ Long"), h("span", { class: "muted" }, frameName(p.frame)), !p.proven && h("span", { class: "small mixed" }, "Still testing"), h("button", { type: "button", class: "to-chart", onclick: () => openPick(p.id) }, "Chart")),
    h("dl", { class: "pick-plan num" }, [["Entry", price(p.entry)], ["Stop", `${price(p.stop)}`], ["Target", price(p.target)], ["Now", h("span", { "data-p": p.s }, price(live.coins.get(p.s)?.p))]].map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, b)))),
    h("p", { class: `num ${tone}`, "data-pick": p.id }, text),
    tuck(`why-${p.id}`, "Why, and when it ends", h("p", {}, p.setups.map((id) => (REASONS[id] ? REASONS[id][k] : SETUPS[id][k + 1])).slice(0, 2).join(" ")),
    h("p", { class: "small muted" }, `${p.setups.map((id) => pickName(id, p.way)).join(", ")}. ${whole(f.above)} of coins are above their EMA 36, and Bitcoin is ${f.btc > 0 ? "above" : "below"} its MA 200. ${aim > far * 1.05 ? `The stop is ${plain1(far)} away and the target ${plain1(aim)}, so it can lose more often than it wins and still make money.` : `Stop and target are both ${plain1(far)} away.`} Seen ${when(p.at)}. It ends ${when(p.due)} at the latest.`)));
}
const doneRow = (p) => h("li", { class: "event" }, h("span", {}, h("strong", {}, chartLink(p.s)), ` ${p.way > 0 ? "long" : "short"}, ${frameName(p.frame)}`), h("span", { class: `num ${p.result.made > 0 ? "up" : "down"}` }, `${{ stop: "Stop", target: "Target", time: "Time over" }[p.result.how]}, ${signed(p.result.made)}`), h("span", { class: "small muted" }, when(p.result.time)));
function monitorPanel() {
  const m = app.monitor;
  if (!m) return null;
  const frames = Object.entries(m.frames), looked = frames.filter(([, f]) => f.at).sort((a, b) => b[1].at - a[1].at), last = looked[0], proven = frames.some(([, f]) => f.proven);
  const next = frames.map(([f]) => { const s = KIT_FRAMES[f]; return (Math.floor(Date.now() / 1000 / s) + 1) * s; }).sort((a, b) => a - b)[0], sum = Object.values(m.record).reduce((a, r) => ({ n: a.n + r.n, won: a.won + r.won, made: a.made + r.made }), { n: 0, won: 0, made: 0 });
  return h("section", { class: "panel monitor", "aria-labelledby": "monitor-title" }, h("h2", { id: "monitor-title" }, "Market monitor"),
    m.open.length ? h("ul", { class: "pick-list" }, m.open.map(pickRow)) : h("p", { class: "pick-none" }, h("strong", {}, "No setup is good enough now. "), "The monitor keeps watching."),
    h("p", {}, sum.n ? `Score so far: ${sum.won} of ${sum.n} finished picks made money, ${signed(sum.made / sum.n)} each on average after fees.` : "Score so far: no finished picks yet."),
    !proven && h("p", { class: "small mixed" }, "These picks have not proven that they make money. Watch them, but do not trade them with real money yet."),
    m.done.length > 0 && h("details", {}, h("summary", {}, "Finished picks"), h("ul", { class: "lines" }, m.done.map(doneRow))),
    h("details", {}, h("summary", {}, "How it picks, and how it did in tests"),
      h("p", { class: "small muted" }, last ? `Checked ${last[1].coins} coins when the ${frameName(last[0])} candle closed at ${clock(last[1].at)}, and found ${last[1].setups} new setups. ` : "The first check comes when the next candle closes. ", `Next check after ${clock(next)}.`),
      h("p", {}, "When a candle closes, a trained model reads each new setup together with the larger trend, Bitcoin, BTC dominance, the pulse, volume, the other coins and the big news. Only the setup with the best chance is shown, and only when it is among the best the model knows. Often there is none. It cannot see funding or open interest, because Binance does not let the robot read them."),
      h("div", { class: "scroll whole" }, h("table", {}, h("thead", {}, h("tr", {}, ["Test", "Picks", "Won", "Average after fees"].map((x) => h("th", { scope: "col" }, x)))),
        h("tbody", {}, frames.flatMap(([f, r]) => ["later", "older"].filter((k) => r.test[k]).map((k) => h("tr", {}, h("td", {}, `${frameName(f)}, ${k} candles`), h("td", {}, r.test[k].n.toLocaleString("en-US")), h("td", {}, plain1(r.test[k].won)), h("td", {}, signed(r.test[k].avg)))))))),
      h("p", { class: "small muted" }, "The model never saw the candles of these tests. A timeframe loses the “Still testing” mark only if it clearly made money in both. Coins that have disappeared are not in the tests, so real results may be worse.")));
}
/* The same picks on Today, in short. */
function monitorBrief() {
  const m = app.monitor;
  if (!m) return null;
  return [h("h2", {}, "Monitor picks"), m.open.length ? h("ul", { class: "lines brief" }, m.open.map((p) => { const [text, tone] = pickState(p); return h("li", {}, h("button", { type: "button", onclick: () => openPick(p.id) }, h("span", {}, h("strong", {}, p.s), " ", wayWord(p.way), h("span", { class: "small muted" }, ` ${frameName(p.frame)}`)), h("span", { class: `num ${tone}`, "data-pick": p.id }, text))); })) : h("p", { class: "muted" }, "No setup is good enough now."),
    !Object.values(m.frames).some((f) => f.proven) && h("p", { class: "small mixed" }, "Still being tested. Do not trade these with real money yet.")];
}
/* All picks, under Strategies. */
function openPick(id) {
  kit.pick = id;
  if (kit.view !== "picks" || !kit.root?.isConnected) return void (location.hash = "#/tools/picks");
  paintPicks(true); kit.el.desk?.root.scrollIntoView({ behavior: "smooth", block: "start" });
}
const allPicks = () => [...app.monitor?.open || [], ...app.monitor?.done || []];
function picksView() {
  const e = kit.el;
  e.desk = tradeDesk(() => [dropdown(allPicks().map((p) => [p.id, `${p.s} ${p.way > 0 ? "long" : "short"}, ${frameName(p.frame)}${p.result ? ", finished" : ""}`]), kit.pick, openPick, "Pick")]);
  return [h("div", { hidden: !allPicks().length }, e.desk.root), e.picks = h("div", { class: "dips" })];
}
function paintPicks(force) {
  const e = kit.el, key = JSON.stringify(app.monitor);
  e.status.textContent = "";
  if (!force && e.picksKey === key) return;
  e.picksKey = key;
  const p = allPicks().find((x) => x.id === kit.pick) || allPicks()[0];
  e.desk.root.parentElement.hidden = !p;
  if (p) { kit.pick = p.id; e.desk.show(pickItem(p)); }
  e.picks.replaceChildren(monitorPanel() || h("p", { class: "empty" }, "The monitor has no data yet."));
}
setInterval(() => { if (document.hidden || !app?.monitor) return; for (const el of document.querySelectorAll(".monitor [data-p]")) { const p = live.coins.get(el.dataset.p)?.p; if (p) el.textContent = price(p); } for (const el of document.querySelectorAll("[data-pick]")) { const p = app.monitor.open.find((x) => x.id === el.dataset.pick), [text, tone] = p ? pickState(p) : []; if (p && el.textContent !== text) { el.textContent = text; el.className = `num ${tone}`; } } }, 2000);
