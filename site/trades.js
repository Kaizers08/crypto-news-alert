"use strict";
/* Pretend trades, drawn on the charts by the app itself: where it would buy, take profit and give up, and how its earlier trades ended. No order is ever sent.
   For Crash buy and Panic buy the rules are those of tracker/dips.py. A setup uses the distances of the market monitor: 2 ATR to the target and to the stop, 24 candles at most. */
const TRADE_FEE = 0.002, SETUP_PLAN = { reach: 2, hold: 24 }, DESK_DRAW = [["steps", "Strategy steps"], ["trend", "Trendlines"], ["levels", "Support and resistance"]], DESK_FRAMES = ["5m", "15m", "30m", "1h", "2h", "3h", "4h", "1d"];
const share = (x) => pct(x, 2), tradeCount = (n) => `${n} pretend trade${n === 1 ? "" : "s"}`;
const sumTrades = (l) => ({ n: l.length, won: l.filter((x) => x.made > 0).length, made: l.reduce((a, x) => a + x.made, 0) });

/* ---- What chart() draws ---- */
/* plan: { way, entry, target, stop, from, live, until, over, far, first }. past: finished trades. extra: other lines the app looks at. notes: numbered steps, { n, t, v }. span: the candles that were measured. */
function tradeDrawing({ plan, past = [], extra = [], notes = [], span = null, now, step }) {
  const out = { levels: [...extra], zones: [], links: [], marks: [], notes: [...notes], span, rulers: [], limit: null, path: null };
  for (const [i, x] of past.entries()) {
    out.links.push({ from: x.t, a: x.entry, to: x.endT, b: x.exit, good: x.made > 0 });
    out.marks.push({ t: x.t, v: x.entry, up: x.way > 0, good: null }, { t: x.endT, v: x.exit, dot: true, good: x.made > 0, text: i >= past.length - 5 ? share(x.made) : "" });
  }
  if (!plan) return out;
  const { way, entry, target, stop, from, live: open, far = [], first = 0 } = plan, begin = open ? from : now.t, end = plan.until > begin + step * 3 && plan.until < now.t + step * 40 ? plan.until : now.t + step * 16, tail = (i) => (far[i] ? `, ${far[i]}` : "");
  out.zones.push({ from: begin, to: end, a: entry, b: target, good: true }, { from: begin, to: end, a: entry, b: stop, good: false });
  out.levels.push({ v: target, text: `Take profit ${price(target)}${tail(1)}`, kind: "good", under: way < 0 }, { v: entry, text: `${open ? (way > 0 ? "Bought" : "Sold") : way > 0 ? "Buy" : "Sell"} ${price(entry)}${tail(0)}`, kind: "entry", under: way > 0 }, { v: stop, text: `Give up ${price(stop)}${tail(2)}`, kind: "bad" });
  if (open) out.marks.push({ t: from, v: entry, up: way > 0, good: null });
  if (first) { // The steps of the plan itself.
    const side = begin + step * 1.6;
    if (plan.base) { out.rulers.push({ t: side, a: plan.base, b: entry }); out.notes.push({ n: first, t: side, v: (plan.base + entry) / 2 }); } 
    out.notes.push({ n: first + 1, t: side + step * 2.6, v: target }, { n: first + 2, t: side + step * 2.6, v: stop });
    if (end === plan.until) { out.limit = end; out.notes.push({ n: first + 3, t: end, top: true }); }
  }
  if (!plan.over) out.path = open ? [[now.t, now.p], [now.t + step * 9, target]] : [[now.t, now.p], [now.t + step * 5, entry], [now.t + step * 12, target]];
  return out;
}
const LEVEL_COLOR = { good: "var(--pos)", bad: "var(--neg)", entry: "var(--s1)", look: "var(--ink-2)" };
/* The shapes for chart(). g: its scale. */
function tradeShapes(d, g) {
  const { x, y, L, X1 } = g, names = [], clampX = (v) => Math.max(L, Math.min(X1, v));
  for (const l of [...d.levels].sort((a, b) => y(a.v) - y(b.v))) if (l.text && (l.kind !== "look" || g.W >= 500)) names.push([l, Math.max(y(l.v) + (l.under ? 15 : -5), names.length ? names.at(-1)[1] + 14 : 0)]);
  const put = [];
  const badge = (n) => { let X = x(n.t), Y = n.top ? g.T + 12 : y(n.v); if (X < L - 10 || X > X1 + 10) return null; X = Math.max(L + 10, Math.min(X1 - 10, X)); for (let i = 0; i < 8 && put.some(([a, b]) => Math.hypot(a - X, b - Y) < 21); i++) X += X > X1 - 40 ? -22 : 22; put.push([X, Y]); return h("g", { class: "step-dot" }, h("circle", { cx: X, cy: Y, r: 9.5 }), h("text", { x: X, y: Y + 4, "text-anchor": "middle" }, n.n)); };
  return [
    d.span && h("rect", { class: "span-box", x: clampX(x(d.span.from)), y: y(d.span.high) - 4, width: Math.max(0, clampX(x(d.span.to)) - clampX(x(d.span.from))), height: y(d.span.low) - y(d.span.high) + 8, rx: 4 }),
    d.limit && h("line", { class: "time-end", x1: x(d.limit), x2: x(d.limit), y1: g.T, y2: g.H - g.B }),
    ...d.zones.map((z) => h("rect", { x: clampX(x(z.from)), y: Math.min(y(z.a), y(z.b)), width: Math.max(0, clampX(x(z.to)) - clampX(x(z.from))), height: Math.abs(y(z.a) - y(z.b)), fill: z.good ? "var(--pos)" : "var(--neg)", "fill-opacity": 0.12 })),
    ...d.levels.map((l) => h("line", { x1: L, x2: X1, y1: y(l.v), y2: y(l.v), stroke: LEVEL_COLOR[l.kind], "stroke-width": 1.5, "stroke-dasharray": l.kind === "look" ? "2 5" : "7 5" })),
    ...d.links.map((k) => h("line", { x1: x(k.from), y1: y(k.a), x2: x(k.to), y2: y(k.b), stroke: k.good ? "var(--pos)" : "var(--neg)", "stroke-width": 2, "stroke-dasharray": "3 3" })),
    d.path && h("path", { class: "trade-path", d: `M${d.path.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join("L")}` }),
    d.path && h("circle", { cx: x(d.path.at(-1)[0]), cy: y(d.path.at(-1)[1]), r: 4, fill: "var(--ink)" }),
    ...d.marks.flatMap((m) => { const X = x(m.t), Y = y(m.v), k = m.up ? 1 : -1; return [
      m.dot ? h("circle", { cx: X, cy: Y, r: 4.5, fill: m.good ? "var(--pos)" : "var(--neg)", stroke: "var(--surface)", "stroke-width": 1.5 }) : h("path", { d: `M${X},${Y + 2 * k}l6,${11 * k}h-12z`, fill: "var(--s1)", stroke: "var(--surface)", "stroke-width": 1.5 }),
      m.text && h("text", { class: "zone-name", x: X, y: m.dot ? Y - 9 : Y + (k > 0 ? 26 : -17), "text-anchor": "middle" }, m.text)]; }),
    ...names.map(([l, at]) => h("text", { class: `zone-name level ${l.kind}`, x: l.kind === "look" ? L + 6 : X1 - (g.W < 500 && d.notes.length ? 72 : 6), y: at, "text-anchor": l.kind === "look" ? "start" : "end" }, g.W < 500 ? l.text.split(", ")[0] : l.text)),
    ...d.rulers.map((r) => { const X = x(r.t), a = y(r.a), b = y(r.b), k = Math.sign(b - a) * Math.min(6, Math.abs(b - a) / 2); return h("path", { class: "ruler", d: `M${X - 5},${a}h10M${X},${a}V${b}M${X - 4},${b - k}L${X},${b}L${X + 4},${b - k}` }); }),
    ...d.notes.map(badge)].filter(Boolean);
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
/* Each line is a sentence, or [number, sentence] for a step that has the same number on the chart. */
function sayLines(el, list) {
  const key = JSON.stringify(list);
  if (el.dataset.said === key) return;
  el.dataset.said = key;
  el.replaceChildren(...list.map((w) => (Array.isArray(w) ? h("p", { class: "step" }, h("b", { class: "step-n" }, String(w[0])), h("span", {}, w[1])) : h("p", {}, w))));
}
const wayName = (w) => (w > 0 ? "long" : "short"), endName = { target: "It took profit", stop: "It hit the stop", time: "The time was over" };
/* What to draw for the open coin in Setups, and the same in words. */
function setupDrawing(s, frame) {
  const r = coinKit(s, frame), made = r && setupTrades(s, frame), found = r ? r.found.filter(added) : [];
  if (!made || !found.length) return { found, words: [r ? `No setup on ${frameName(frame)} now, so there is no trade to show.` : `${s} has too few candles on ${frameName(frame)} for setups.`], draw: null };
  const worth = (f) => (kit.picks.includes(f.id) ? 100 : 0) + (passed(f.test) && f.tested ? 50 : 0) + { Confirmed: 20, Forming: 10, Weakening: 0 }[stateOf(f)] + (kit.way === f.way ? 5 : 0);
  const f = found.find((y) => y.key === kit.shown) || [...found].sort((a, b) => worth(b) - worth(a))[0], list = made.list[f.key] || [], last = list.at(-1), running = last && last.end === undefined ? last : null, name = `${setupName(f.id, f.way)} ${wayName(f.way)}`;
  const p = r.p, a = r.atr, forming = !f.closed && !running, plan = running ? { ...running, from: running.t, live: true } : forming ? { way: f.way, entry: p, target: p + f.way * SETUP_PLAN.reach * a, stop: p - f.way * SETUP_PLAN.reach * a } : null, over = list.filter((x) => x.end !== undefined), sum = sumTrades(over);
  const words = [plan ? [1, `${name}. ${SETUPS[f.id][f.way > 0 ? 1 : 2]}`] : `${name}. ${SETUPS[f.id][f.way > 0 ? 1 : 2]}`];
  if (running) { const now = f.way * (p / running.entry - 1) - TRADE_FEE; words.push(`The pretend trade ${f.way > 0 ? "bought" : "sold"} at ${price(running.entry)} on ${clock(running.at)}. ${share(now)} if closed now, after fees.`); }
  else if (forming) words.push(`Still forming. If the candle closes like this, the pretend trade starts near ${price(p)}. Wait for ${clock(closeOf(frame, r.candle))}.`);
  else if (last) words.push(`The last pretend trade is closed. ${endName[last.how]} on ${clock(last.end)}: ${share(last.made)} after fees.`);
  if (plan) words.push(...planSteps(2, { ...plan, frame, until: running ? running.at + SETUP_PLAN.hold * KIT_FRAMES[frame] : 0, hold: `${SETUP_PLAN.hold} candles`, atr: SETUP_PLAN.reach }));
  words.push(sum.n ? `On this chart since ${when(made.since, { month: "short", day: "numeric" })}: ${sum.n} finished, ${sum.won} made money, ${share(sum.made / sum.n)} each after fees.` : "It has no earlier finished trade on this chart.", passed(f.test) && f.tested ? "This setup passed our test on many coins." : "This setup has not passed our test on many coins, so do not enter because of this alone.");
  return { found, active: f.key, words, draw: tradeDrawing({ notes: plan ? [{ n: 1, t: running ? running.t : r.candle, v: running ? running.entry : p }] : [], plan: plan && { ...plan, first: 1, until: (running ? running.at : closeOf(frame, r.candle)) + (SETUP_PLAN.hold - 1) * KIT_FRAMES[frame], far: ["", `${SETUP_PLAN.reach} ATR`, `${SETUP_PLAN.reach} ATR`] }, past: over, now: { t: r.candle, p }, step: KIT_FRAMES[frame] }) };
}

/* The steps after the entry, in words. */
const planSteps = (n, { way, entry, target, stop, frame, until, hold, atr, closes }) => [
  [n, `Take profit at ${price(target)}${atr ? `, ${atr} normal candle${atr === 1 ? "" : "s"} (ATR) from the entry` : ""}: ${share(way * (target / entry - 1) - TRADE_FEE)} after fees.`],
  [n + 1, `Give up ${closes ? `if a ${frame} candle closes ${way > 0 ? "under" : "over"}` : "at"} ${price(stop)}: ${share(way * (stop / entry - 1) - TRADE_FEE)} after fees.`],
  [n + 2, until ? `Close on ${when(until)} at the latest.` : `Close after ${hold} at the latest.`]];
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
  const desk = { item: null, frame: "", box: null, run: 0, look: 0 }, words = h("div", { class: "reads", role: "status" }), place = h("div", {}), tools = h("div", { class: "picks one" });
  const root = desk.root = h("div", { class: "kit-stage desk" }, tools, place);
  const nowBars = () => {
    const d = deskData.get(`${desk.item.s}|${desk.frame}`), p = coinPrice(desk.item.s), b = d?.bars.at(-1), size = KIT_FRAMES[desk.frame];
    if (b && p) { const now = Date.now() / 1000; if (now < b[0] + size) d.bars[d.bars.length - 1] = [b[0], Math.max(b[1], p), Math.min(b[2], p), p, b[4]]; else if (now < b[0] + 2 * size) d.bars.push([b[0] + size, p, p, p, p]); }
    return d?.bars || [];
  };
  /* The MA 200 of the timeframe that the strategy looks at, also when the chart shows another one. */
  const trendFrame = () => desk.item.trend || desk.frame;
  const lines = (bars) => {
    const f = trendFrame(), big = f === desk.frame ? bars : deskData.get(`${desk.item.s}|${f}`)?.bars || [], ma = averageLine(big.map((b) => b[3]), MA_LONG), size = f === desk.frame ? 0 : KIT_FRAMES[f], first = bars[0][0], last = bars.at(-1)[0];
    let pts = big.map((b, i) => [b[0] + size, ma[i]]).slice(MA_LONG - 1);
    if (size && pts.length) { const end = pts.at(-1)[1]; pts = pts.filter((p) => p[0] >= first && p[0] < last); pts.push([last, end]); }
    return [bars.map((b) => [b[0], b[3]]), pts];
  };
  const looked = () => (desk.look ? (desk.item.past?.trades || []).find((x) => x.bought === desk.look) : null);
  /* Trendlines, support and resistance on the closed candles, up to the moment of the trade that is shown. */
  const reading = () => {
    const all = nowBars(), t = looked(), size = KIT_FRAMES[desk.frame], end = t ? t.at : all.at(-1)[0], bars = all.filter((b) => (t ? b[0] + size <= end : b[0] < end)).slice(-400), key = [desk.item.s, desk.frame, bars.at(-1)?.[0], desk.look, kit.deskDraw].join();
    if (desk.readKey !== key) { desk.readKey = key; desk.read = readPlot(bars, desk.frame, kit.deskDraw, desk.item.s, false); }
    return desk.read;
  };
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
    const t = looked(), on = kit.deskDraw.includes("steps"), at = t ? t.at : it.plan?.at, s = on && it.study?.(t), out = { notes: [], span: null };
    if (s) {
      const ma = lines(bars)[1], spot = Math.max(first, fit(at || b[0]) - size * (innerWidth < 900 ? 14 : 34)), m = ma.length && ma.reduce((a, q) => (Math.abs(q[0] - spot) < Math.abs(a[0] - spot) ? q : a));
      if (s.trend && m) out.notes.push({ n: 1, t: m[0], v: m[1] });
      if (s.from) { // The candles that were measured, and the lowest one.
        const seen = bars.filter((q) => q[0] + size > s.from && q[0] < s.to), low = seen.length && seen.reduce((a, q) => (q[2] < a[2] ? q : a));
        if (low) { if (s.many) out.span = { from: Math.max(first, s.from) - size / 2, to: Math.min(s.to, seen.at(-1)[0] + size) - size / 2, low: low[2], high: Math.max(...seen.map((q) => q[1])) }; out.notes.push({ n: s.n, t: s.many ? low[0] : seen.at(-1)[0], v: s.many ? low[2] : s.base }); }
      }
    }
    const quiet = (l) => (on ? l.map((q) => ({ ...q, text: "" })) : l); // The numbered step says it already.
    const step = (p, x) => p && { ...p, first: s ? s.first : 0, base: s && !s.pick && s.base, own: s?.pick, until: x?.until, far: s?.far };
    if (t) return tradeDrawing({ ...out, plan: step({ way: t.way, entry: t.entry, target: t.target, stop: t.stop, from: Math.max(first, fit(t.bought)), live: true, over: true }, s), past: past.filter((x) => x.bought === t.bought), extra: quiet(s?.extra || []), now: { t: Math.min(b[0], fit(t.end)), p: t.exit }, step: size });
    return tradeDrawing({ ...out, plan: step(plan, s), past, extra: quiet(it.extra?.() || []), now: { t: b[0], p: b[3] }, step: size });
  };
  desk.paint = () => { if (desk.item && desk.box?.isConnected) { const bars = nowBars(); desk.box.control.update(lines(bars)); const t = looked(), r = reading(); sayLines(words, [...(t ? desk.item.story(t) : desk.item.words(bars.at(-1)[3])), ...(r.words.length ? [`${t ? "What the chart showed then" : `At the close of the last ${frameName(desk.frame)} candle`}: ${r.words.join(" ")}`] : []), !t && setupsHere(bars)].filter(Boolean)); } };
  const build = () => {
    const bars = nowBars(), it = desk.item, name = frameName(desk.frame);
    if (bars.length < 5) return place.replaceChildren(h("p", { class: "empty" }, `${it.s} is too new for a ${name} chart.`));
    const [close, ma] = lines(bars), maName = `MA 200${trendFrame() === desk.frame ? "" : ` on ${trendFrame()}`}`, series = [{ name: "Price", color: "var(--s1)", points: close, width: 0 }, ...(ma.length > 1 ? [{ name: maName, color: "var(--k2)", points: ma, width: 1.5 }] : [])], key = `${it.id}|${desk.frame}|${desk.look}`, was = desk.box && desk.drawn === key ? desk.box.control.zoomed : null;
    const update = (box) => { const old = box.control.update; box.control.update = (l) => old(l.slice(0, series.length)); return box; };
    const box = desk.box = update(chart(series, { fmt: price, axis: (v) => price(v >= 1000 ? Math.round(v) : v), candles: () => nowBars().map((b) => [b[0], b[4], b[1], b[2], b[3]]), trades: drawing, plot: reading, step: KIT_FRAMES[desk.frame], recent: Math.min(bars.length, innerWidth < 900 ? 40 : 90), deep: { older() {}, nodes: () => [[], []] }, label: `${it.s} price on ${name} candles with the pretend trade` }));
    const t = looked(), size = KIT_FRAMES[desk.frame], wide = size * (innerWidth < 900 ? 40 : 90);
    if (was) box.control.zoomed = was; else if (t) { const mid = (t.bought + t.end) / 2; box.control.zoomed = [[mid - wide * 0.65, mid + wide * 0.35], null]; }
    desk.drawn = key;
    const rows = (it.past?.trades || []).filter((x) => x.end).reverse();
    place.replaceChildren(chartPanel(`${it.s}, ${it.title}`, "The app draws its own plan here. These are pretend trades: no order is sent.", h("div", {}, legend([["Price now", "var(--s1)"], ma.length > 1 && [maName, "var(--k2)"], ["Past trade that made money", "var(--pos)", "dash"], ["Past trade that lost", "var(--neg)", "dash"]].filter(Boolean))), box,
      rows.length ? asTable(["Bought", "Price", "Closed", "Price", "Result"], rows.map((x) => [when(x.bought), price(x.entry), when(x.end), price(x.exit), share(x.made)])) : "", () => root));
    desk.box.after(words);
    desk.paint();
  };
  const load = async () => {
    const run = ++desk.run, it = desk.item, f = desk.frame, here = () => run === desk.run && root.isConnected;
    try { await Promise.all([deskBars(it.s, f), deskBars(it.s, it.trend || f)]); } catch { if (here() && !desk.box?.isConnected) { place.replaceChildren(h("p", { class: "note" }, "Could not load the chart from Binance. It will try again by itself.")); setTimeout(() => { if (here()) load(); }, 15000); } return; }
    if (!here()) return;
    build();
    if (it.loadPast && !it.past) try { it.past = await it.loadPast(); if (here()) { desk.item.past ||= it.past; desk.bars(); build(); } } catch { setTimeout(() => { if (here()) load(); }, 20000); } // The plan is shown without them until then.
  };
  const bars = () => { const add = bar?.(desk) || []; tools.replaceChildren(...add, dropdown(DESK_FRAMES.map((f) => [f, frameName(f)]), desk.frame, (f) => { desk.frame = f; bars(); load(); }, "Chart"), ...shows(), h("div", { class: "pick plots" }, h("span", { class: "small muted", "aria-hidden": "true" }, "Draw for me"), h("div", { class: "chips", role: "group", "aria-label": "Draw for me" }, DESK_DRAW.map(([id, name]) => h("button", { type: "button", "aria-pressed": String(kit.deskDraw.includes(id)), onclick: (e) => { const on = !kit.deskDraw.includes(id); kit.deskDraw = DESK_DRAW.map(([k]) => k).filter((k) => (k === id ? on : kit.deskDraw.includes(k))); e.currentTarget.setAttribute("aria-pressed", String(on)); keepKit(); desk.paint(); } }, name))))); };
  /* The plan now, or one of its earlier trades with the analysis of that moment. */
  const shows = () => { const l = (desk.item?.past?.trades || []).filter((x) => x.end).reverse(); return l.length ? [dropdown([...(desk.item.done ? [] : [[0, "The plan now"]]), ...l.map((x) => [x.bought, `${when(x.bought, { month: "short", day: "numeric" })}, ${share(x.made)}`])], desk.look, (v) => { desk.look = v; build(); }, "Show")] : []; };
  /* Shows another signal, or the same one with a newer plan. */
  desk.show = (item) => {
    const same = desk.item?.id === item.id;
    if (same) { item.past ||= desk.item.past; desk.item = item; return desk.paint(); }
    desk.item = item; desk.look = item.done || 0; desk.frame = DESK_FRAMES.includes(item.frame) ? item.frame : "4h"; bars(); place.replaceChildren(h("p", { class: "empty" }, "Loading the chart…")); desk.box = null;
    setTimeout(load);
  };
  desk.bars = bars;
  desk.tick = async () => { if (!desk.item || !root.isConnected) return; if (desk.item.trend) deskBars(desk.item.s, desk.item.trend, 600000).catch(() => {}); const d = deskData.get(`${desk.item.s}|${desk.frame}`); if (d && Date.now() - d.at > 60000) try { await deskBars(desk.item.s, desk.frame); } catch { d.at = Date.now() - 30000; } desk.paint(); };
  return desk;
}
setInterval(() => { if (!document.hidden && kit.root?.isConnected && kit.el?.desk) kit.el.desk.tick(); }, 3000);

/* ---- A pick of the market monitor as a pretend trade ---- */
function pickItem(p) {
  const k = p.way > 0 ? 0 : 1, over = p.result, size = KIT_FRAMES[p.frame], signal = Math.floor(p.at / size) * size, base = { way: p.way, entry: p.entry, target: p.target, stop: p.stop, frame: p.frame, until: p.due };
  const why = [1, p.setups.map((id) => (REASONS[id] ? REASONS[id][k] : SETUPS[id][k + 1])).join(" ")], market = `${whole(p.facts.above)} of coins were above their EMA 36, and Bitcoin was ${p.facts.btc > 0 ? "above" : "below"} its MA 200.${p.proven ? "" : " Monitor picks are still being tested."}`, in1 = `The monitor ${k ? "sold" : "bought"} at ${price(p.entry)} on ${when(p.at)}.`;
  return { id: p.id, s: p.s, frame: p.frame, done: over ? p.at : 0, title: `${p.way > 0 ? "long" : "short"} on ${frameName(p.frame)}`, plan: over ? null : { ...base, from: p.at, at: p.at, live: true },
    past: { trades: over ? [{ ...base, at: p.at, exit: over.exit, bought: p.at, end: over.time, how: over.how, made: over.made }] : [] },
    study: () => ({ n: 1, first: 1, from: signal - size, to: signal, base: p.entry, until: p.due, far: ["", share(p.way * (p.target / p.entry - 1)), share(p.way * (p.stop / p.entry - 1))], pick: true }),
    story: () => [why, in1, ...planSteps(2, base), `${endName[over.how]} on ${when(over.time)}: ${share(over.made)} after fees.`, market],
    words: () => [why, `${in1} ${pickState(p)[0].replace(/\.$/, "")}.`, ...planSteps(2, base), market] };
}
