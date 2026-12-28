"use strict";
/* Pretend trades, drawn on the charts by the app itself: where it would buy, take profit and give up, and how its earlier trades ended. No order is ever sent.
   For Crash buy and Panic buy the rules are those of tracker/dips.py. A setup uses the distances of the market monitor: 2 ATR to the target and to the stop, 24 candles at most. */
const TRADE_FEE = 0.002, SETUP_PLAN = { reach: 2, hold: 24 }, DESK_FRAMES = ["5m", "15m", "30m", "1h", "2h", "3h", "4h", "1d"];
const share = (x) => pct(x, 2), tradeCount = (n) => `${n} pretend trade${n === 1 ? "" : "s"}`;
const sumTrades = (l) => ({ n: l.length, won: l.filter((x) => x.made > 0).length, made: l.reduce((a, x) => a + x.made, 0) });

/* ---- What chart() draws ---- */
/* plan: { way, entry, target, stop, from, live, names }. past: finished trades. extra: other lines the app looks at. */
function tradeDrawing({ plan, past = [], extra = [], now, step }) {
  const out = { levels: [...extra], zones: [], links: [], marks: [], path: null };
  for (const [i, x] of past.entries()) {
    out.links.push({ from: x.t, a: x.entry, to: x.endT, b: x.exit, good: x.made > 0 });
    out.marks.push({ t: x.t, v: x.entry, up: x.way > 0, good: null }, { t: x.endT, v: x.exit, dot: true, good: x.made > 0, text: i >= past.length - 5 ? share(x.made) : "" });
  }
  if (!plan) return out;
  const { way, entry, target, stop, from, live: open } = plan, end = now.t + step * 16;
  out.zones.push({ from: open ? from : now.t, to: end, a: entry, b: target, good: true }, { from: open ? from : now.t, to: end, a: entry, b: stop, good: false });
  out.levels.push({ v: target, text: `${open ? "Take profit" : "2. Take profit"} ${price(target)}`, kind: "good", under: way < 0 }, { v: entry, text: `${open ? (way > 0 ? "Bought" : "Sold") : way > 0 ? "1. Buy" : "1. Sell"} ${price(entry)}`, kind: "entry", under: way > 0 }, { v: stop, text: `Give up ${price(stop)}`, kind: "bad" });
  if (open) out.marks.push({ t: from, v: entry, up: way > 0, good: null });
  out.path = open ? [[now.t, now.p], [now.t + step * 9, target]] : [[now.t, now.p], [now.t + step * 5, entry], [now.t + step * 12, target]];
  return out;
}
const LEVEL_COLOR = { good: "var(--pos)", bad: "var(--neg)", entry: "var(--s1)", look: "var(--ink-2)" };
/* The shapes for chart(). g: its scale. */
function tradeShapes(d, g) {
  const { x, y, L, X1 } = g, names = [], clampX = (v) => Math.max(L, Math.min(X1, v));
  for (const l of [...d.levels].sort((a, b) => y(a.v) - y(b.v))) if (l.kind !== "look" || g.W >= 500) names.push([l, Math.max(y(l.v) + (l.under ? 15 : -5), names.length ? names.at(-1)[1] + 14 : 0)]);
  return [
    ...d.zones.map((z) => h("rect", { x: clampX(x(z.from)), y: Math.min(y(z.a), y(z.b)), width: Math.max(0, clampX(x(z.to)) - clampX(x(z.from))), height: Math.abs(y(z.a) - y(z.b)), fill: z.good ? "var(--pos)" : "var(--neg)", "fill-opacity": 0.12 })),
    ...d.levels.map((l) => h("line", { x1: L, x2: X1, y1: y(l.v), y2: y(l.v), stroke: LEVEL_COLOR[l.kind], "stroke-width": 1.5, "stroke-dasharray": l.kind === "look" ? "2 5" : "7 5" })),
    ...d.links.map((k) => h("line", { x1: x(k.from), y1: y(k.a), x2: x(k.to), y2: y(k.b), stroke: k.good ? "var(--pos)" : "var(--neg)", "stroke-width": 2, "stroke-dasharray": "3 3" })),
    d.path && h("path", { class: "trade-path", d: `M${d.path.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join("L")}` }),
    d.path && h("circle", { cx: x(d.path.at(-1)[0]), cy: y(d.path.at(-1)[1]), r: 4, fill: "var(--ink)" }),
    ...d.marks.flatMap((m) => { const X = x(m.t), Y = y(m.v), k = m.up ? 1 : -1; return [
      m.dot ? h("circle", { cx: X, cy: Y, r: 4.5, fill: m.good ? "var(--pos)" : "var(--neg)", stroke: "var(--surface)", "stroke-width": 1.5 }) : h("path", { d: `M${X},${Y + 2 * k}l6,${11 * k}h-12z`, fill: "var(--s1)", stroke: "var(--surface)", "stroke-width": 1.5 }),
      m.text && h("text", { class: "zone-name", x: X, y: m.dot ? Y - 9 : Y + (k > 0 ? 26 : -17), "text-anchor": "middle" }, m.text)]; }),
    ...names.map(([l, at]) => h("text", { class: `zone-name level ${l.kind}`, x: l.kind === "look" ? L + 6 : X1 - 6, y: at, "text-anchor": l.kind === "look" ? "start" : "end" }, l.text))].filter(Boolean);
}
const tradeValues = (d) => d.levels.map((l) => l.v);

/* ---- Crash buy and Panic buy ---- */
/* Follows one order with closed 5m candles, which show what came first. */
function dipFollow(order, st, small) {
  let bought = 0;
  const end = (exit, how, t) => ({ ...order, way: 1, bought, exit, how, end: t, made: exit / order.entry - 1 - TRADE_FEE });
  for (const [t, high, low, close] of small) {
    if (t < order.at) continue;
    if (!bought) { if (t >= order.at + st.step) return null; if (low > order.entry * 0.9995) continue; bought = t; }
    else if (high >= order.target * 1.0005) return end(order.target, "target", t + 300);
    if ((t + 300 - order.at) % st.step === 0 && close < order.stop) return end(close, "stop", t + 300);
    if (t + 300 >= order.at + DIP.hold * st.step) return end(close, "time", t + 300);
  }
  return bought ? { ...order, way: 1, bought } : null;
}
/* Every trade the strategy would have made with this coin, as far back as its candles go. */
async function dipPast(s, st) {
  const now = Date.now() / 1000, own = st.trend === "own", size = own ? st.step : 14400, way = st.trend !== "down";
  const [bars, coin4, btc4] = await Promise.all([deskBars(s, st.frame), own ? null : deskBars(s, "4h"), deskBars("BTC", own ? st.frame : "4h")]);
  const shut = (l, k) => (l || []).filter((b) => b[0] + k <= now), mine = dipTrend(own ? shut(bars, size) : shut(coin4, size), size), btc = dipTrend(shut(btc4, size), size), at = (t) => Math.floor(t / size) * size;
  const orders = dipOrders(bars, (t) => btc.get(at(t)) === way && mine.get(at(t)) === way, st), known = bars.findIndex((b) => mine.has(at(b[0])) && btc.has(at(b[0]))), out = [];
  let free = 0;
  for (let i = Math.max(1, known); i < bars.length; i++) {
    const o = orders[i - 1], [t, , low] = bars[i];
    if (!o || o.at !== t || t < free || low > o.entry * 0.9995) continue;
    const small = (await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=5m&limit=1000&startTime=${t * 1000}`, true)).filter((k) => k[0] / 1000 + 300 <= now).map((k) => [k[0] / 1000, +k[2], +k[3], +k[4]]), x = dipFollow(o, st, small);
    if (!x) continue;
    out.push(x);
    if (!x.end) break;
    free = x.end;
  }
  return { since: bars[Math.max(0, known)]?.[0], trades: out };
}

/* ---- Setups ---- */
/* Each setup of this coin on this timeframe as pretend trades: in at the close of the candle that made it. */
function setupTrades(s, frame) {
  const all = barsNow(s, frame), n = all.length && Date.now() / 1000 < closeOf(frame, all.at(-1)[0]) ? all.length - 1 : all.length, entry = kit.data.get(`${frame}|${s}`);
  if (n <= MA_LONG + 1) return null;
  const sign = `${n}|${all[0][0]}|${all[n - 1][0]}`;
  if (entry.tradeSign === sign) return entry.trades;
  const bars = all.slice(0, n), x = kitLines(bars), out = {};
  for (const way of [1, -1]) {
    let before = [];
    for (let i = MA_LONG + 1; i < n; i++) {
      const ids = setupsAt(x[way], i);
      for (const id of ids) {
        if (before.includes(id)) continue;
        const list = out[`${id}${way}`] ||= [], last = list.at(-1), a = x[1].atr[i], p = bars[i][3];
        if (last && (last.endT === undefined || last.endT > bars[i][0]) || !(a > 0)) continue;
        list.push(setupEnd({ id, way, i, t: bars[i][0], at: closeOf(frame, bars[i][0]), entry: p, target: p + way * SETUP_PLAN.reach * a, stop: p - way * SETUP_PLAN.reach * a }, bars, frame));
      }
      before = ids;
    }
  }
  entry.tradeSign = sign;
  return entry.trades = { since: bars[MA_LONG + 1][0], list: out };
}
function setupEnd(x, bars, frame) { // When one candle touched both, the stop counts.
  const done = (exit, how, b) => ({ ...x, exit, how, endT: b[0], end: closeOf(frame, b[0]), made: x.way * (exit / x.entry - 1) - TRADE_FEE });
  for (let j = x.i + 1; j < bars.length; j++) {
    const b = bars[j], [bad, good] = x.way > 0 ? [b[2] <= x.stop, b[1] >= x.target] : [b[1] >= x.stop, b[2] <= x.target];
    if (bad || good) return done(bad ? x.stop : x.target, bad ? "stop" : "target", b);
    if (j - x.i >= SETUP_PLAN.hold) return done(b[3], "time", b);
  }
  return x;
}
const wayName = (w) => (w > 0 ? "long" : "short"), endName = { target: "It took profit", stop: "It hit the stop", time: "The time was over" };
/* What to draw for the open coin in Setups, and the same in words. */
function setupDrawing(s, frame) {
  const r = coinKit(s, frame), made = r && setupTrades(s, frame), found = r ? r.found.filter(added) : [];
  if (!made || !found.length) return { found, words: [r ? `No setup on ${frameName(frame)} now, so there is no trade to show.` : `${s} has too few candles on ${frameName(frame)} for setups.`], draw: null };
  const worth = (f) => (kit.picks.includes(f.id) ? 100 : 0) + (passed(f.test) && f.tested ? 50 : 0) + { Confirmed: 20, Forming: 10, Weakening: 0 }[stateOf(f)] + (kit.way === f.way ? 5 : 0);
  const f = found.find((y) => y.key === kit.shown) || [...found].sort((a, b) => worth(b) - worth(a))[0], list = made.list[f.key] || [], last = list.at(-1), running = last && last.end === undefined ? last : null, name = `${setupName(f.id, f.way)} ${wayName(f.way)}`;
  const p = r.p, a = r.atr, forming = !f.closed && !running, plan = running ? { ...running, from: running.t, live: true } : forming ? { way: f.way, entry: p, target: p + f.way * SETUP_PLAN.reach * a, stop: p - f.way * SETUP_PLAN.reach * a } : null, over = list.filter((x) => x.end !== undefined), sum = sumTrades(over);
  const words = [`${name}. ${SETUPS[f.id][f.way > 0 ? 1 : 2]}`];
  if (running) { const now = f.way * (p / running.entry - 1) - TRADE_FEE; words.push(`The pretend trade ${f.way > 0 ? "bought" : "sold"} at ${price(running.entry)} on ${clock(running.at)}. ${share(now)} if closed now, after fees. Close at ${price(running.target)}, at ${price(running.stop)}, or on ${when(running.at + SETUP_PLAN.hold * KIT_FRAMES[frame])} at the latest.`); }
  else if (forming) words.push(`Still forming. If the candle closes like this, the pretend trade starts near ${price(p)}. Wait for ${clock(closeOf(frame, r.candle))}.`);
  else if (last) words.push(`The last pretend trade is closed. ${endName[last.how]} on ${clock(last.end)}: ${share(last.made)} after fees.`);
  words.push(sum.n ? `On this chart since ${when(made.since, { month: "short", day: "numeric" })}: ${sum.n} finished, ${sum.won} made money, ${share(sum.made / sum.n)} each after fees.` : "It has no earlier finished trade on this chart.", passed(f.test) && f.tested ? "This setup passed our test on many coins." : "This setup has not passed our test on many coins, so do not enter because of this alone.");
  return { found, active: f.key, words, draw: tradeDrawing({ plan: running || forming ? plan : null, past: over, now: { t: r.candle, p }, step: KIT_FRAMES[frame] }) };
}

/* ---- The trade desk: one chart that draws the chosen signal of a strategy ---- */
const deskData = new Map(), DESK_BUILT = { "3h": ["1h", 3] };
/* 1,000 candles from Binance spot, [time, high, low, close, open], the market the robot uses. */
async function deskBars(s, frame, fresh = 60000) {
  const key = `${s}|${frame}`, old = deskData.get(key);
  if (old && Date.now() - old.at < fresh) return old.bars;
  const [from, k] = DESK_BUILT[frame] || [frame, 1], size = KIT_FRAMES[frame];
  let bars = (await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=${from}&limit=1000`, true)).map((b) => [b[0] / 1000, +b[2], +b[3], +b[4], +b[1]]);
  if (k > 1) { const out = []; for (const b of bars) { const t = Math.floor(b[0] / size) * size, last = out.at(-1); if (last?.[0] === t) { last[1] = Math.max(last[1], b[1]); last[2] = Math.min(last[2], b[2]); last[3] = b[3]; } else out.push([t, b[1], b[2], b[3], b[4]]); } bars = out.slice(1); }
  deskData.set(key, { at: Date.now(), bars });
  return bars;
}
const coinPrice = (s) => { const c = live.coins.get(s); return c && Date.now() - c.at < 60000 ? c.p : null; };
/* item: { id, s, frame, title, plan, extra(bars), words(bars), past }. plan and words are read again as the price moves. */
function tradeDesk(bar) {
  const desk = { item: null, frame: "", box: null, run: 0 }, words = h("div", { class: "reads", role: "status" }), place = h("div", {}), tools = h("div", { class: "picks one" });
  const root = desk.root = h("div", { class: "kit-stage desk" }, tools, place);
  const nowBars = () => {
    const d = deskData.get(`${desk.item.s}|${desk.frame}`), p = coinPrice(desk.item.s), b = d?.bars.at(-1), size = KIT_FRAMES[desk.frame];
    if (b && p) { const now = Date.now() / 1000; if (now < b[0] + size) d.bars[d.bars.length - 1] = [b[0], Math.max(b[1], p), Math.min(b[2], p), p, b[4]]; else if (now < b[0] + 2 * size) d.bars.push([b[0] + size, p, p, p, p]); }
    return d?.bars || [];
  };
  const lines = (bars) => { const ma = averageLine(bars.map((b) => b[3]), MA_LONG); return [bars.map((b) => [b[0], b[3]]), bars.map((b, i) => [b[0], ma[i]]).slice(MA_LONG - 1)]; };
  const say = (list) => { const key = list.join("|"); if (words.dataset.said !== key) { words.dataset.said = key; words.replaceChildren(...list.map((w) => h("p", {}, w))); } };
  const setupsHere = (bars) => {
    const n = bars.length - 1; // The last closed candle.
    if (n <= MA_LONG + 1) return "";
    const key = `${desk.item.s}|${desk.frame}|${bars[n - 1][0]}`;
    if (desk.seen !== key) { const x = kitLines(bars.slice(Math.max(0, n - 400), n)), i = x[1].close.length - 1; desk.seen = key; desk.setups = [1, -1].flatMap((w) => setupsAt(x[w], i).map((id) => `${wayMark(w)} ${setupName(id, w)}`)); }
    return desk.setups.length ? `Setups on the last closed ${frameName(desk.frame)} candle: ${desk.setups.join(", ")}.` : `No setup on the last closed ${frameName(desk.frame)} candle.`;
  };
  const drawing = () => {
    const bars = nowBars(), it = desk.item, size = KIT_FRAMES[desk.frame], b = bars.at(-1), fit = (t) => Math.floor(t / size) * size, first = bars[0][0];
    const past = (it.past?.trades || []).filter((x) => x.end && x.bought >= first).map((x) => ({ ...x, t: fit(x.bought), endT: fit(x.end - 1) })), plan = it.plan && { ...it.plan, from: it.plan.from && Math.max(first, fit(it.plan.from)) };
    return tradeDrawing({ plan, past, extra: it.extra?.() || [], now: { t: b[0], p: b[3] }, step: size });
  };
  desk.paint = () => { if (desk.item && desk.box?.isConnected) { const bars = nowBars(); desk.box.control.update(lines(bars)); say([...desk.item.words(bars.at(-1)[3]), setupsHere(bars)].filter(Boolean)); } };
  const build = () => {
    const bars = nowBars(), it = desk.item, name = frameName(desk.frame);
    if (bars.length < 5) return place.replaceChildren(h("p", { class: "empty" }, `${it.s} is too new for a ${name} chart.`));
    const [close, ma] = lines(bars), series = [{ name: "Price", color: "var(--s1)", points: close, width: 0 }, ...(ma.length > 1 ? [{ name: "MA 200", color: "var(--k2)", points: ma, width: 1.5 }] : [])], was = desk.box && desk.drawn === `${it.id}|${desk.frame}` ? desk.box.control.zoomed : null;
    const update = (box) => { const old = box.control.update; box.control.update = (l) => old(l.slice(0, series.length)); return box; };
    const box = desk.box = update(chart(series, { fmt: price, axis: (v) => price(v >= 1000 ? Math.round(v) : v), candles: () => nowBars().map((b) => [b[0], b[4], b[1], b[2], b[3]]), trades: drawing, step: KIT_FRAMES[desk.frame], recent: Math.min(bars.length, innerWidth < 900 ? 40 : 90), deep: { older() {}, nodes: () => [[], []] }, label: `${it.s} price on ${name} candles with the pretend trade` }));
    if (was) box.control.zoomed = was;
    desk.drawn = `${it.id}|${desk.frame}`;
    const rows = (it.past?.trades || []).filter((x) => x.end).reverse();
    place.replaceChildren(chartPanel(`${it.s}, ${it.title}`, "The app draws its own plan here. These are pretend trades: no order is sent.", h("div", {}, legend([["Price now", "var(--s1)"], ma.length > 1 && ["MA 200", "var(--k2)"], ["Past trade that made money", "var(--pos)", "dash"], ["Past trade that lost", "var(--neg)", "dash"]].filter(Boolean))), box,
      rows.length ? asTable(["Bought", "Price", "Closed", "Price", "Result"], rows.map((x) => [when(x.bought), price(x.entry), when(x.end), price(x.exit), share(x.made)])) : "", () => root));
    desk.box.after(words);
    desk.paint();
  };
  const load = async () => {
    const run = ++desk.run, it = desk.item, f = desk.frame, here = () => run === desk.run && root.isConnected;
    try { await deskBars(it.s, f); } catch { if (here() && !desk.box?.isConnected) { place.replaceChildren(h("p", { class: "note" }, "Could not load the chart from Binance. It will try again by itself.")); setTimeout(() => { if (here()) load(); }, 15000); } return; }
    if (!here()) return;
    build();
    if (it.loadPast && !it.past) try { it.past = await it.loadPast(); if (here()) build(); } catch { /* The plan is shown without the earlier trades. */ }
  };
  const bars = () => { const add = bar?.(desk) || []; tools.replaceChildren(...add, dropdown(DESK_FRAMES.map((f) => [f, frameName(f)]), desk.frame, (f) => { desk.frame = f; load(); }, "Chart")); };
  /* Shows another signal, or the same one with a newer plan. */
  desk.show = (item) => {
    const same = desk.item?.id === item.id;
    if (same) { item.past ||= desk.item.past; desk.item = item; return desk.paint(); }
    desk.item = item; desk.frame = DESK_FRAMES.includes(item.frame) ? item.frame : "4h"; bars(); place.replaceChildren(h("p", { class: "empty" }, "Loading the chart…")); desk.box = null;
    setTimeout(load);
  };
  desk.bars = bars;
  desk.tick = async () => { if (!desk.item || !root.isConnected) return; const d = deskData.get(`${desk.item.s}|${desk.frame}`); if (d && Date.now() - d.at > 60000) try { await deskBars(desk.item.s, desk.frame); } catch { d.at = Date.now() - 30000; } desk.paint(); };
  return desk;
}
setInterval(() => { if (!document.hidden && kit.root?.isConnected && kit.el?.desk) kit.el.desk.tick(); }, 3000);

/* ---- A pick of the market monitor as a pretend trade ---- */
function pickItem(p) {
  const k = p.way > 0 ? 0 : 1, over = p.result;
  return { id: p.id, s: p.s, frame: p.frame, title: `${p.way > 0 ? "long" : "short"} on ${frameName(p.frame)}`, plan: over ? null : { way: p.way, entry: p.entry, target: p.target, stop: p.stop, from: p.at, live: true },
    past: { trades: over ? [{ way: p.way, entry: p.entry, exit: over.exit, bought: p.at, end: over.time, how: over.how, made: over.made }] : [] },
    words: () => [p.setups.map((id) => (REASONS[id] ? REASONS[id][k] : SETUPS[id][k + 1])).join(" "),
      over ? `${endName[over.how]} on ${when(over.time)}: ${share(over.made)} after fees.` : `The monitor ${k ? "sold" : "bought"} at ${price(p.entry)} on ${when(p.at)}. ${pickState(p)[0].replace(/\.$/, "")}. Close at ${price(p.target)}, at ${price(p.stop)}, or on ${when(p.due)} at the latest.`,
      `${whole(p.facts.above)} of coins were above their EMA 36, and Bitcoin was ${p.facts.btc > 0 ? "above" : "below"} its MA 200.${p.proven ? "" : " Monitor picks are still being tested."}`] };
}
