"use strict";
/* Pretend trades, drawn on the charts by the app itself: where it would buy, take profit and give up, and how its earlier trades ended. No order is ever sent.
   For Crash buy and Panic buy the rules are those of tracker/dips.py. A setup uses the distances of the market monitor: 2 ATR to the target and to the stop, 24 candles at most. */
const TRADE_FEE = 0.002, SETUP_PLAN = { reach: 2, hold: 24 }, DESK_DRAW = [["steps", "Strategy steps"], ["trend", "Trendlines"], ["levels", "Support and resistance"]], DESK_FRAMES = ["5m", "15m", "30m", "1h", "2h", "3h", "4h", "1d"];
const share = (x) => pct(x, 2), tradeCount = (n) => `${n} pretend trade${n === 1 ? "" : "s"}`;
const sumTrades = (l) => ({ n: l.length, won: l.filter((x) => x.made > 0).length, made: l.reduce((a, x) => a + x.made, 0) });

/* ---- What chart() draws ---- */
/* plan: { way, entry, target, stop, from, live, until, over, far, first }. past: finished trades. extra: other lines the app looks at. notes: numbered steps, { n, t, v }. span: the candles that were measured. */
function tradeDrawing({ plan, past = [], extra = [], notes = [], span = null, bids = [], now, step }) {
  const out = { levels: [...extra], zones: [], links: [], marks: [], notes: [...notes], span, bids, rulers: [], limit: null, path: null };
  for (const [i, x] of past.entries()) {
    out.links.push({ from: x.t, a: x.entry, to: x.endT, b: x.exit, good: x.made > 0 });
    out.marks.push({ t: x.t, v: x.entry, up: x.way > 0, good: null }, { t: x.endT, v: x.exit, dot: true, good: x.made > 0, text: i >= past.length - 5 ? share(x.made) : "" });
  }
  if (!plan) return out;
  const { way, entry, target, stop, from, live: open, far = [], first = 0 } = plan, begin = from || now.t, end = plan.until && plan.until < now.t + step * 40 ? Math.max(plan.until, begin + step * 3) : now.t + step * 16, tail = (i) => (far[i] ? `, ${far[i]}` : "");
  out.zones.push({ from: begin, to: end, a: entry, b: target, good: true }, { from: begin, to: end, a: entry, b: stop, good: false });
  out.levels.push({ v: target, text: `Take profit ${price(target)}${tail(1)}`, kind: "good", under: way < 0 }, { v: entry, text: `${plan.miss ? "Not bought" : open ? (way > 0 ? "Bought" : "Sold") : way > 0 ? "Buy" : "Sell"} ${price(entry)}${tail(0)}`, kind: "entry", under: way > 0 }, { v: stop, text: `Give up ${price(stop)}${tail(2)}`, kind: "bad" });
  if (open) out.marks.push({ t: from, v: entry, up: way > 0, good: null });
  if (first) { // The steps of the plan itself.
    const side = (open || plan.over ? begin : now.t) + step * 1.6;
    if (plan.base) { out.rulers.push({ t: side, a: plan.base, b: entry }); out.notes.push({ n: first, t: side, v: (plan.base + entry) / 2 }); } 
    out.notes.push({ n: first + 1, t: side + step * 2.6, v: target }, { n: first + 2, t: side + step * 2.6, v: stop });
    if (end === plan.until && !plan.miss) { out.limit = end; out.notes.push({ n: first + 3, t: end, top: true }); }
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
    ...d.bids.map((k) => h("line", { class: `bid-line ${k.kind}`, x1: x(k.from), x2: Math.max(x(k.to), x(k.from) + 3), y1: y(k.v), y2: y(k.v) })),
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
/* The prices that must fit in the chart: those of the plan while it is in view, and the earlier bids in view. */
const tradeValues = (d, t0, t1) => [...(!d.zones.length || d.zones.some((z) => z.to >= t0 && z.from <= t1) ? d.levels.map((l) => l.v) : []), ...d.bids.filter((k) => k.to >= t0 && k.from <= t1).map((k) => k.v)];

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
/* Every bid the strategy would have placed for this coin, as far back as its candles go, and what became of it.
   A bid keeps its price until it is bought, the trend ends, or the market has moved more than 1 ATR away from it. The bid that the robot holds now wins over ours. */
async function dipPast(s, st) {
  const now = Date.now() / 1000, own = st.trend === "own", size = own ? st.step : 14400, way = st.trend !== "down", robot = app.dips?.[st.id]?.bids?.[s];
  const [bars, coin4, btc4] = await Promise.all([deskBars(s, st.frame), own ? null : deskBars(s, "4h"), deskBars("BTC", own ? st.frame : "4h")]);
  const shut = (l, k) => (l || []).filter((b) => b[0] + k <= now), mine = dipTrend(own ? shut(bars, size) : shut(coin4, size), size), btc = dipTrend(shut(btc4, size), size), at = (t) => Math.floor(t / size) * size;
  const orders = dipOrders(bars, (t) => btc.get(at(t)) === way && mine.get(at(t)) === way, st), known = bars.findIndex((b) => mine.has(at(b[0])) && btc.has(at(b[0]))), trades = [], bids = [];
  let free = 0, bid = null;
  const stop = (t, why) => { if (bid) Object.assign(bid, { until: t, why }); bid = null; };
  for (let i = Math.max(1, known); i < bars.length; i++) {
    const o = orders[i - 1], [t, , low] = bars[i];
    if (t < free) continue;
    if (bid && !dipStays(bid, o)) stop(t, o ? "moved" : "off");
    if (robot && robot.at === t && bid?.placed !== t) stop(t, "moved");
    if (!bid && (o?.pays || robot?.at === t)) bids.push(bid = { ...o, ...(robot?.at === t ? robot : {}), placed: t });
    if (!bid || low > bid.entry * 0.9995) continue;
    const small = (await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=5m&limit=1000&startTime=${t * 1000}`, true)).filter((k) => k[0] / 1000 + 300 <= now).map((k) => [k[0] / 1000, +k[2], +k[3], +k[4]]), x = dipFollow({ ...bid, at: t }, st, small);
    if (!x) continue;
    trades.push(x); bid.trade = x;
    stop(x.bought, "bought");
    if (!x.end) break;
    free = x.end;
  }
  return { since: bars[Math.max(0, known)]?.[0], trades, bids };
}

/* ---- Setups ---- */
/* The app thinks before it bids. It needs a new setup on a closed candle and all four checks. Only a setup that passed our test is a signal; the other bids are practice.
   Tested on 61 coins with the same target and stop: on 4h, 52.4% won and +0.17% each after fees from 2020 to 2024, and 52.6% and +0.16% after that. No other timeframe made money in both tests. */
/* Did this setup pass our test on this timeframe? The rule is in tools/study_setup_bids.mjs. */
const setupTest = (frame, id, way) => SETUP_TESTS[frame]?.rows[`${id}${way}`] || null, proven = (frame, ids, way, s) => (SETUP_COINS.has(s) ? ids.filter((id) => setupTest(frame, id, way)?.[2]) : []);
function bidChecks(x, sides, btc, way, i, t) {
  const w = x[way], name = wayName(way), up = Object.values(sides).filter((v) => v[i] === way).length, down = Object.values(sides).filter((v) => v[i] === -way).length, far = (w.close[i] - w.m[i]) / w.atr[i], over = (ok) => ((way > 0) === ok ? "above" : "below"), trend = w.close[i] > w.l[i], lead = btc.get(t), big = lead === (way > 0);
  return [[trend, `The price is ${over(trend)} its MA 200, ${trend ? "the right side for" : "the wrong side for"} a ${name}.`],
    [lead !== undefined && big, lead === undefined ? "Bitcoin is not known yet." : `Bitcoin is ${over(big)} its MA 200, ${big ? "the right side for" : "the wrong side for"} a ${name}.`],
    [up - down >= 3, `${up} of the 5 indicators agree with this ${name}, ${down} ${down === 1 ? "is" : "are"} against it.`],
    [far < 2, far < 2 ? "The price has not run far from its EMA 36 yet." : `The price already ran ${far.toFixed(1)} normal candles (ATR) from its EMA 36. That is late.`]];
}
let keptBids = new Map(); // A bid that is open stays the same, also after a reload.
try { keptBids = new Map(JSON.parse(localStorage.getItem("setupBids") || "[]")); } catch { /* It is worked out again. */ }
let keepTimer = 0; // Many coins load at once, so they are saved together.
function keepBids() { clearTimeout(keepTimer); keepTimer = setTimeout(() => { try { localStorage.setItem("setupBids", JSON.stringify([...keptBids].slice(-2000))); } catch { /* It is worked out again. */ } }, 1000); }
/* One bid at a time: the next setup counts only after the last bid has ended. */
function setupBids(s, frame) {
  const r = coinKit(s, frame), lead = barsNow("BTC", frame);
  if (!r) return null;
  const all = r.bars, n = r.open ? all.length - 1 : all.length, entry = kit.data.get(`${frame}|${s}`), sign = `${n}|${all[0][0]}|${all[n - 1][0]}|${lead.length}|${kit.off}|${guideKey(s, frame)}`;
  if (n <= MA_LONG + 1) return null;
  if (entry.bidSign === sign) return entry.bids;
  guidesOf(r, frame);
  const bars = all.slice(0, n), x = kitLines(bars), ma = averageLine(lead.map((b) => b[3]), MA_LONG), btc = new Map(lead.map((b, i) => [b[0], b[3] > ma[i]]).slice(MA_LONG - 1)), key = `${s}|${frame}`, kept = keptBids.get(key), list = [], before = {};
  let last = null;
  for (let i = MA_LONG + 1; i < n; i++) {
    const t = bars[i][0], a = x[1].atr[i], p = bars[i][3], options = [];
    for (const way of [1, -1]) {
      const ids = setupsAt(x[way], i).filter((id) => !kit.off.includes(id)), fresh = before[way] ? ids.filter((id) => !before[way].includes(id)) : [];
      before[way] = ids;
      if (fresh.length) options.push({ way, ids: fresh });
    }
    const make = (o) => { last = setupEnd({ i, t, at: closeOf(frame, t), entry: p, target: p + o.way * SETUP_PLAN.reach * a, stop: p - o.way * SETUP_PLAN.reach * a, checks: bidChecks(x, r.sides, btc, o.way, i, t), ...o }, bars, frame); list.push(last); };
    if (kept?.t === t) { if (last && (last.endT === undefined || last.endT > t)) list.pop(); make({ way: kept.way, ids: kept.ids, entry: kept.entry, target: kept.target, stop: kept.stop }); continue; }
    const busy = last && (last.endT === undefined || last.endT > t);
    if (!(a > 0) || busy && (!options.some((o) => proven(frame, o.ids, o.way, s).length) || proven(frame, last.ids, last.way, s).length)) continue;
    const good = options.filter((o) => bidChecks(x, r.sides, btc, o.way, i, t).every(([ok]) => ok)).sort((m, o) => proven(frame, o.ids, o.way, s).length - proven(frame, m.ids, m.way, s).length || o.ids.length - m.ids.length)[0];
    if (!good || busy && !proven(frame, good.ids, good.way, s).length) continue;
    if (busy) Object.assign(last, { exit: p, how: "signal", endT: t, end: closeOf(frame, t), made: last.way * (p / last.entry - 1) - TRADE_FEE }); // A signal does not wait for a practice bid to end.
    make(good);
  }
  if (last && last.end === undefined && kept?.t !== last.t) {
    keptBids.delete(key); keptBids.set(key, { t: last.t, way: last.way, ids: last.ids, entry: last.entry, target: last.target, stop: last.stop });
    keepBids();
  }
  entry.bidSign = sign;
  return entry.bids = { since: bars[MA_LONG + 1][0], list, x, btc, sides: r.sides, n };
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
const wayName = (w) => (w > 0 ? "long" : "short"), endName = { target: "It took profit", stop: "It hit the stop", time: "The time was over", signal: "It was closed for a signal" };
const checkLines = (l) => l.map(([ok, text]) => [ok ? "✓" : "✗", text]);
/* The result of one setup in our test, as [passed, sentence]. */
function proofLine(frame, id, way, s) {
  const t = setupTest(frame, id, way), name = `${setupName(id, way)} ${wayName(way)}`, on = frameName(frame), told = (x) => `${whole(x[1])} won, ${share(x[2])} each`;
  if (!t || !(t[0] || t[1])) return [false, `We have no test of ${name} on ${on}, so it is only practice.`];
  if (t[2] && !SETUP_COINS.has(s)) return [false, `${name} on ${on} passed on the ${SETUP_COINS.size} large coins of our test. On other coins, like ${s}, only 52% won and it made about nothing after fees, so here it is only practice.`];
  return [Boolean(t[2]), `${name} on ${on} ${t[2] ? "passed our test" : "did not pass our test"}: ${[t[0] && `${told(t[0])} in the older period`, t[1] && `${told(t[1])} in the later one`].filter(Boolean).join(", and ")}, after fees.`];
}
/* What to draw for the open coin in Setups, and the same in words. */
function setupDrawing(s, frame) {
  const r = coinKit(s, frame), made = r && setupBids(s, frame), name = frameName(frame);
  if (!made) return { list: [], words: [`${s} has too few candles on ${name} for setups.`], draw: null };
  const p = r.p, over = made.list.filter((x) => x.end !== undefined), back = over.find((x) => x.t === kit.back), last = made.list.at(-1), running = last && last.end === undefined ? last : null, b = back || running, sum = sumTrades(over), size = KIT_FRAMES[frame];
  const why = (x) => `${x.ids.map((id) => setupName(id, x.way)).join(", ")} ${wayName(x.way)}. ${SETUPS[x.ids[0]][x.way > 0 ? 1 : 2]}`, until = b && b.at + SETUP_PLAN.hold * size, words = [];
  if (b) {
    words.push([1, why(b)], ...checkLines(b.checks), ...checkLines(b.ids.map((id) => proofLine(frame, id, b.way, s))), `${b.way > 0 ? "Bought" : "Sold"} at ${price(b.entry)} on ${when(b.at)}.${back ? "" : ` ${share(b.way * (p / b.entry - 1) - TRADE_FEE)} if closed now, after fees. The bid stays at this price until it ends. Then the app looks for a new setup.`}`,
      ...planSteps(2, { ...b, frame, until, atr: SETUP_PLAN.reach }));
    if (back) words.push(`${back.made > 0 ? "It worked" : "It did not work"}. ${endName[back.how]} on ${when(back.end)}: ${share(back.made)} after fees.`);
  } else {
    const found = r.found.filter(added), worth = (f) => ({ Confirmed: 20, Forming: 10, Weakening: 0 })[stateOf(f)] + (kit.picks.includes(f.id) ? 5 : 0), f = [...found].sort((a, c) => worth(c) - worth(a))[0];
    if (!f) words.push(`No bid now. There is no setup on this candle. The app waits for a new one.`);
    else {
      const i = f.closed ? made.n - 1 : r.bars.length - 1, full = f.closed ? made.x : kitLines(r.bars), checks = bidChecks(full, r.sides, made.btc, f.way, i, r.bars[i][0]), good = checks.every(([ok]) => ok), label = `${setupName(f.id, f.way)} ${wayName(f.way)}`;
      words.push(`No bid now. ${!f.closed ? `${label} is still forming. The app decides when the candle closes at ${clock(closeOf(frame, r.candle))}. These are the checks so far:` : good ? `${label} was confirmed at ${clock(f.confirmed)}. It is not new any more, so the app waits for the next setup.` : `${label} was confirmed at ${clock(f.confirmed)}, but it did not pass every check:`}`, ...checkLines(checks));
    }
  }
  words.push(sum.n ? `Since ${when(made.since, { month: "short", day: "numeric" })} the app made ${sum.n} finished bid${sum.n === 1 ? "" : "s"} on this chart: ${sum.won} worked, ${sum.n - sum.won} did not, ${share(sum.made / sum.n)} each after fees.` : "It has no earlier finished bid on this chart.");
  const plan = b && { ...b, from: b.t, live: true, over: Boolean(back), first: 1, until: b.at + (SETUP_PLAN.hold - 1) * size, far: ["", `${SETUP_PLAN.reach} ATR`, `${SETUP_PLAN.reach} ATR`] };
  return { list: over, words, draw: tradeDrawing({ notes: b ? [{ n: 1, t: b.t, v: b.entry }] : [], plan, past: back ? [back] : pastShown(over), now: back ? { t: back.endT, p: back.exit } : { t: r.candle, p }, step: size }) };
}
/* ---- Earlier bids: what became of them, and which ones to show ---- */
const BID_FILTERS = { all: "All", good: "Worked", bad: "Did not work", miss: "Not bought", none: "Hide" };
const bidKind = (x) => (x.made === undefined ? "miss" : x.made > 0 ? "good" : "bad"), pastShown = (l) => l.filter((x) => kit.past === "all" || bidKind(x) === kit.past);
/* Two dropdowns: which kind of earlier bids to draw, and one of them to look at closely. key gives the number of a bid. */
function pastPicker(list, key, look, now, open, filter) {
  if (!list.length) return [];
  const count = (k) => (k === "all" ? list.length : list.filter((x) => bidKind(x) === k).length), day = (x) => when(key(x), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const l = pastShown(list).slice(-60).reverse(), chosen = list.find((x) => key(x) === look);
  if (chosen && !l.includes(chosen)) l.unshift(chosen);
  return [dropdown(Object.entries(BID_FILTERS).filter(([k]) => k === "none" || k === "all" || count(k) || k === kit.past).map(([k, n]) => [k, k === "none" ? n : `${n} (${count(k)})`]), kit.past, (k) => { kit.past = k; filter(); }, "Earlier bids"),
    l.length > 0 && dropdown([...(now ? [[0, now]] : []), ...l.map((x) => [key(x), `${day(x)}: ${x.made === undefined ? "not bought" : `${x.made > 0 ? "worked" : "did not work"}, ${share(x.made)}`}`])], look, open, "Show")].filter(Boolean);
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
  const keyOf = (x) => x.placed || x.bought;
  /* Every earlier bid: the trades that ended, and the bids that were never bought. */
  const earlier = () => { const past = desk.item?.past; return past ? (past.bids ? past.bids.flatMap((o) => (o.trade ? (o.trade.end ? [o.trade] : []) : o.until ? [{ ...o, way: 1, at: o.placed, bought: o.placed, end: o.until, miss: true }] : [])) : past.trades.filter((x) => x.end)) : []; };
  const looked = () => (desk.look ? earlier().find((x) => keyOf(x) === desk.look) : null);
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
    const old = earlier().filter((x) => x.end > first), bids = pastShown(old).filter((x) => x.placed).map((x) => ({ from: Math.max(first, x.placed), to: x.miss ? x.end : x.bought, v: x.entry, kind: bidKind(x) })), past = pastShown(old).filter((x) => !x.miss && x.bought >= first).map((x) => ({ ...x, t: fit(x.bought), endT: fit(x.end - 1) })), plan = it.plan && { ...it.plan, from: it.plan.from && Math.max(first, fit(it.plan.from)) };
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
    if (t) return tradeDrawing({ ...out, bids: t.placed ? [{ from: Math.max(first, t.placed), to: t.miss ? t.end : t.bought, v: t.entry, kind: bidKind(t) }] : [], plan: { ...step({ way: t.way, entry: t.entry, target: t.target, stop: t.stop, from: Math.max(first, fit(t.bought)), live: !t.miss, over: true, miss: t.miss }, s), ...(t.miss ? { until: t.end } : {}) }, past: t.miss ? [] : [{ ...t, t: fit(t.bought), endT: fit(t.end - 1) }], extra: quiet(s?.extra || []), now: { t: Math.min(b[0], fit(t.end)), p: t.miss ? t.entry : t.exit }, step: size });
    return tradeDrawing({ ...out, bids, plan: step(plan, s), past, extra: quiet(it.extra?.() || []), now: { t: b[0], p: b[3] }, step: size });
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
    place.replaceChildren(chartPanel(`${it.s}, ${it.title}`, "The app draws its own plan here. These are pretend trades: no order is sent.", h("div", {}, legend([["Price now", "var(--s1)"], ma.length > 1 && [maName, "var(--k2)"], ["Earlier bid that worked", "var(--pos)", "dash"], ["Did not work", "var(--neg)", "dash"], it.past?.bids && ["Not bought", "var(--ink-2)"]].filter(Boolean))), box,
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
  const shows = () => pastPicker(earlier(), keyOf, desk.look, desk.item?.done ? "" : "Now", (v) => { desk.look = v; build(); }, () => { bars(); desk.paint(); });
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

/* ---- The bids of now. Tools has the setup bids and Strategies has the bids of the strategies, each on its own page. ---- */
const BID_FROM = ["Crash buy", "Panic buy", "Monitor picks"], BID_STATES = [["all", "All"], ["Working", "Working now"], ["Waiting", "Waiting"]], NEW_BID = 12 * 3600;
/* The setup bid that is open for a coin now, or null. */
function openBid(s, frame = kit.frame) { const b = setupBids(s, frame)?.list.at(-1); return b && b.end === undefined ? b : null; }
function showBid(s) { location.hash = "#/tools/setupbids"; kit.placed = kit.proof = "all"; kit.one = kit.query = ""; const wait = (n) => { if (kit.view === "setupbids" && kit.el?.bids?.isConnected) { if (kit.open !== s) openCoin(s); } else if (n) setTimeout(() => wait(n - 1), 100); }; wait(30); }
/* Is Bitcoin above its MA 200 on the running candle? */
function btcNow() {
  const lead = barsNow("BTC", kit.frame);
  return new Map(lead.length > MA_LONG ? [[lead.at(-1)[0], lead.at(-1)[3] > averageLine(lead.slice(-MA_LONG).map((b) => b[3]), MA_LONG).at(-1)]] : []);
}
/* A setup that is still forming and passes all four checks. It gets a bid when the candle closes, if it still holds. */
function nextBid(s, btc) {
  const r = coinKit(s, kit.frame);
  if (!r?.open) return null;
  const fresh = r.found.filter((f) => f.still && !f.closed && !kit.off.includes(f.id)), i = r.bars.length - 1;
  if (!fresh.length) return null;
  guidesOf(r, kit.frame);
  const good = [1, -1].map((way) => ({ way, ids: fresh.filter((f) => f.way === way).map((f) => f.id) })).filter(({ way, ids }) => {
    const side = (line) => ({ [i]: way * line[i] });
    return ids.length && bidChecks({ [way]: { close: side(r.x.close), m: side(r.x.m), l: side(r.x.l), atr: r.x.atr } }, r.sides, btc, way, i, r.candle).every(([ok]) => ok);
  }).sort((a, b) => b.ids.length - a.ids.length)[0];
  return good ? { ...good, closes: closeOf(kit.frame, r.candle), p: r.p } : null;
}
function setupBidsNow() {
  const btc = btcNow(), frame = kit.frame;
  return kitCoins().flatMap((s) => {
    const b = openBid(s), next = b ? null : nextBid(s, btc), x = b || next, base = x && { from: x.ids.map((id) => setupName(id, x.way)).join(", "), ids: x.ids, passed: proven(frame, x.ids, x.way, s).length > 0, s, frame, way: x.way };
    return b ? [{ ...base, entry: b.entry, target: b.target, stop: b.stop, at: b.at, p: coinKit(s, frame).p, checks: b.checks, state: "Working" }] : next ? [{ ...base, at: 0, closes: next.closes, p: next.p, state: "Waiting" }] : [];
  });
}
/* Every setup of this timeframe: its result in our test, how its finished bids did lately on these coins, and its bids now. */
function setupScores(bids) {
  const all = new Map(), at = (id, way) => { const k = `${id}${way}`; return all.get(k) || all.set(k, { k, id, way, test: setupTest(kit.frame, id, way), n: 0, won: 0, made: 0, now: 0 }).get(k); };
  for (const id of Object.keys(SETUPS)) if (!kit.off.includes(id)) for (const way of [1, -1]) if (setupTest(kit.frame, id, way)) at(id, way);
  for (const s of kitCoins()) if (SETUP_COINS.has(s)) for (const b of setupBids(s, kit.frame)?.list || []) if (b.end !== undefined) for (const id of b.ids) { const x = at(id, b.way); x.n++; x.made += b.made; if (b.made > 0) x.won++; }
  for (const b of bids) for (const id of b.ids) at(id, b.way).now++;
  return [...all.values()].sort((a, b) => (b.test?.[2] || 0) - (a.test?.[2] || 0) || (b.now > 0) - (a.now > 0) || b.now - a.now || b.n - a.n);
}
function scoreRow(x) {
  const told = (n, won, avg) => (n ? [h("span", {}, `${whole(won)} won`), h("span", { class: avg > 0 ? "up" : "down" }, `${share(avg)} each`)] : h("span", { class: "muted" }, "None yet")), t = x.test;
  return h("button", { type: "button", class: "score-row", "aria-pressed": String(kit.one === x.k), onclick: () => { kit.one = kit.one === x.k ? "" : x.k; kit.limit = 60; paintKit(true); } },
    h("span", { class: "score-name" }, h("strong", {}, setupName(x.id, x.way)), h("span", { class: "small" }, h("span", { class: x.way > 0 ? "up" : "down" }, x.way > 0 ? "▲ Long" : "▼ Short"), " ", h("span", { class: t?.[2] ? "badge green" : "muted" }, t?.[2] ? "Passed" : "Not passed"))),
    [["Older test", t?.[0] && told(...t[0])], ["Later test", t?.[1] && told(...t[1])], ["Last weeks", told(x.n, x.won / x.n, x.made / x.n)], ["Bids now", h("span", {}, String(x.now))]].map(([k, v]) => h("span", { class: "score-num num" }, h("span", { class: "small muted" }, k), v || h("span", { class: "muted" }, "–"))));
}
function strategyBidsNow() {
  const dips = Object.keys(DIP_STYLES).filter((k) => app.dips?.coins?.length && dipData.at[k]).flatMap((k) => dipRows(k).rows.filter((r) => ["waiting", "filled", "open"].includes(r.state)).map((r) => ({ from: DIP_STYLES[k].strategy, s: r.s, frame: DIP_STYLES[k].frame, way: 1, entry: r.entry, target: r.target, stop: r.stop, at: r.state === "waiting" ? r.placed : r.at, p: coinPrice(r.s) || kitPrice(r.s) || r.p, state: r.state === "waiting" ? "Waiting" : "Working", go: () => { kit.dip = `${k}|${r.s}`; kit.dipChosen = true; location.hash = `#/tools/${k}`; } })));
  const picks = (app.monitor?.open || []).map((p) => ({ from: "Monitor picks", s: p.s, frame: p.frame, way: p.way, entry: p.entry, target: p.target, stop: p.stop, at: p.at, p: live.coins.get(p.s)?.p || kitPrice(p.s), state: "Working", go: () => openPick(p.id) }));
  return [...picks, ...dips];
}
function bidsView() {
  const e = kit.el, tools = kit.view === "setupbids";
  e.top = h("div", {}); e.bids = e.list = h("ul", { class: "list coins bid-list" });
  if (tools) kit.from = "all";
  e.from = tools ? null : statePicker("from", BID_FROM, "Strategy");
  e.placed = button(BID_STATES, kit.placed, (k) => { kit.placed = k; kit.limit = 60; paintKit(true); }, "Status");
  if (tools) { e.proof = button([["yes", "Signals"], ["all", "Signals and practice"]], kit.proof, (k) => { kit.proof = k; kit.limit = 60; paintKit(true); }, "Setups"); e.scores = h("div", { class: "scores" }); }
  return [h("div", { class: "picks bid-picks" }, tools && frameButtons(), e.from, e.placed, e.proof, finder()), e.top, e.scores, e.list];
}
/* Why the app bid, in one line. The chart has the whole story. */
function whyBid(b) {
  const id = proven(b.frame, b.ids, b.way, b.s)[0] || b.ids[0];
  return `${SETUPS[id][b.way > 0 ? 1 : 2]} ${b.state === "Waiting" ? "So far the" : "The"} coin and Bitcoin are both ${b.way > 0 ? "above" : "below"} their MA 200, at least 3 more indicators agree than disagree, and it was not late.`;
}
function paintScores(bids, loading) {
  const e = kit.el, name = frameName(kit.frame), test = SETUP_TESTS[kit.frame], rows = setupScores(bids), good = rows.filter((x) => x.test?.[2]), show = kit.allScores ? rows : rows.filter((x, i) => i < 6 || x.k === kit.one);
  e.scores.replaceChildren(h("section", { class: "panel" }, h("h2", {}, `Which setups work on ${name}`),
    h("p", {}, !test ? `We have not tested bids on ${name}, so none of them are signals.` : good.length ? `${good.map((x) => `${setupName(x.id, x.way)} ${wayName(x.way)}`).join(", ")} passed. The other ${rows.length - good.length} did not.` : `No setup passed on ${name}, so there are no signals here. The bids below are practice.`),
    h("p", { class: "small muted" }, `To pass, a setup must make money after fees in ${test && !test.older ? "two separate periods, and we have only one here" : "two separate periods"}, clearly more than luck. ${test ? `Older test: ${test.older ? test.older.join(" to ") : "none"}. Later test: ${test.later.join(" to ")}. ` : ""}All results are from the same ${SETUP_COINS.size} large coins, and a signal is only given on those. Last weeks: bids that finished lately.${loading ? " Still loading." : ""} Press a setup to see only its bids.`),
    h("div", { class: "score-list" }, show.map(scoreRow)), rows.length > 6 && h("button", { type: "button", class: "more", onclick: () => { kit.allScores = !kit.allScores; paintKit(true); } }, kit.allScores ? "Show fewer" : `Show all ${rows.length} setups`)));
}
function paintBids(force) {
  const e = kit.el, tools = kit.view === "setupbids", bids = tools ? setupBidsNow() : strategyBidsNow(), all = bids.filter((b) => sought(b.s) && (!tools || (kit.proof === "all" || b.passed) && (!kit.one || b.ids.some((id) => `${id}${b.way}` === kit.one)))), fits = (b, from, placed) => (from === "all" || b.from === from) && (placed === "all" || b.state === placed);
  const made = (b) => (b.p && b.entry ? b.way * (b.p / b.entry - 1) - TRADE_FEE : null), off = (b) => (b.p && b.entry ? 1 - b.entry / b.p : 1), isNew = (b) => b.at > 0 && Date.now() / 1000 - b.at < NEW_BID;
  if (e.from) countStates(e.from, BID_FROM, (x) => all.filter((b) => fits(b, x, kit.placed)).length);
  BID_STATES.forEach(([k, name], i) => { const text = `${name} (${all.filter((b) => fits(b, kit.from, k)).length})`; if (e.placed.children[i].textContent !== text) e.placed.children[i].textContent = text; });
  const list = all.filter((b) => fits(b, kit.from, kit.placed)).sort((a, b) => (a.state === "Waiting") - (b.state === "Waiting") || (a.state === "Waiting" ? off(a) - off(b) : b.at - a.at));
  const loading = tools && kit.waiting > 0, key = [kit.view, kit.frame, kit.proof, kit.one, kit.allScores, kit.off, kit.from, kit.placed, kit.query, kit.open, kit.limit, loading, all.length, list.length, ...list.slice(0, kit.limit).map((b) => `${b.from}${b.s}${b.frame}${b.entry}${b.state}${b.p}`)].join();
  if (!force && key === kit.key) return;
  kit.key = key;
  const on = all.filter((b) => b.state === "Working"), wait = all.length - on.length, some = (n) => `${n} bid${n === 1 ? "" : "s"}`;
  e.top.replaceChildren(h("section", { class: "panel" }, h("p", { class: "leader" }, tools && kit.proof === "yes" ? `${on.length + wait} signal${on.length + wait === 1 ? "" : "s"} on ${frameName(kit.frame)} now` : `${some(on.length)} working now, ${wait} waiting`),
    h("p", {}, `Working: the app is already in. ${on.some((b) => made(b) === null) ? "Loading the live prices…" : `${on.filter((b) => made(b) > 0).length} of ${on.length} are in profit now, after fees.`} Waiting: ${tools ? `a setup is forming and passes the checks. The app enters when the ${frameName(kit.frame)} candle closes, if it still holds.` : "the bid is placed, but the price has not come down to it yet."}${loading ? " Still checking more coins…" : ""}`),
    h("p", { class: "small muted" }, tools ? "A signal needs a setup that passed our test. Every other bid is practice, so do not follow it. The number in profit is not a win rate, because finished bids are not in this list. All bids are pretend." : "Press a coin to see its chart. All bids are pretend. The number in profit is not a win rate, because finished bids are not in this list.")));
  if (tools) paintScores(bids, loading);
  putList(e.list, list, (b) => {
    const m = made(b), cells = [tools ? nameCell(b.s, b.p) : h("span", { class: "coin-name" }, h("span", { class: "sym" }, b.s), h("span", { class: "small num muted", "data-p": b.s }, price(b.p))), h("span", { class: "bid-cells" }, h("span", {}, h("strong", { class: b.way > 0 ? "up" : "down" }, b.way > 0 ? "▲ Long" : "▼ Short"), h("span", { class: "small muted" }, tools ? b.from : `${b.from}, ${b.frame}`), h("span", { class: "bid-marks" }, tools && b.passed && h("span", { class: "badge green" }, "Signal"), isNew(b) && h("span", { class: "badge new-bid" }, "New"))),
      b.entry ? [["Bid", b.entry], ["Take profit", b.target], ["Give up", b.stop]].map(([k, v]) => h("span", { class: "bid-num" }, h("span", { class: "small muted" }, k), h("span", { class: "num" }, price(v)))) : h("span", { class: "bid-later small muted" }, "No bid yet. The price is set when the candle closes."),
        tools && h("span", { class: "bid-why small muted" }, `Why: ${whyBid(b)}`)),
      h("span", { class: "coin-side small" }, b.state === "Waiting" ? [h("strong", {}, "Waiting"), h("span", { class: "num muted" }, b.entry ? `${plain1(off(b))} lower` : `Closes ${clock(b.closes)}`)] : [h("strong", { class: `num ${m > 0 ? "up" : m < 0 ? "down" : ""}` }, m === null ? "–" : share(m)), h("span", { class: "muted" }, when(b.at))])];
    return b.go ? h("li", {}, h("button", { type: "button", class: "coin-row", "data-coin": `${b.from}|${b.s}|${b.frame}`, onclick: b.go }, cells)) : coinItem(b.s, kit.frame, String(b.at), ...cells);
  }, loading ? loadingText() : tools && kit.proof === "yes" ? `No signal on ${frameName(kit.frame)} now. Waiting is better than a weak bid. To see the other bids, press “Signals and practice”.` : "No coin has a bid like this now. The app waits for a setup that passes its checks.");
  if (!tools) follow("tools"); // Live prices for the coins of this list.
}
