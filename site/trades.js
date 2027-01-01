"use strict";
/* Pretend trades, drawn on the charts by the app itself: where it would buy, take profit and give up, and how its earlier trades ended. No order is ever sent.
   For Crash buy and Panic buy the rules are those of tracker/dips.py. A setup bid waits bidBetter() ATR better than the close for 6 candles at most. How it ends is the choice in SETUP_EXITS. */
const TRADE_FEE = 0.002, SETUP_PLAN = { better: 0.1, tryOut: 0.25, wait: 6 }, DESK_DRAW = [["steps", "Strategy steps"], ["trend", "Trendlines"], ["levels", "Support and resistance"]], DESK_FRAMES = ["5m", "15m", "30m", "1h", "2h", "3h", "4h", "1d"];
/* How a setup bid ends. reach: ATR to take profit, risk: ATR to the give up price, hold: the most candles.
   Both were tested for Trendline break short on 4h only: the older period to September 2024, then the later one, after fees and funding. The high win rate wins more often, but one loss is as big as about three wins.
   Take half early: half is sold at half ATR (1). When that candle closes, the give up price moves to the entry, and the rest goes for reach. It was chosen on the older period out of 29 ways to close, and it also held later, on both groups of coins. */
const SETUP_EXITS = {
  rr: { name: "Small stop", reach: 3, risk: 1.5, hold: 48, tests: [[0.450, 0.0106], [0.435, 0.0108]], note: "Small stop: give up at 1.5 ATR, take profit at 3 ATR, so a full win is twice as big as a full loss (RR 1:2). 48 candles at most. In our tests the 4h signal won 45% and 44%, and made +1.06% and +1.08% each after fees. You lose more often than you win, but each loss is smaller." },
  even: { name: "Balanced", reach: 2, risk: 2, hold: 24, tests: [[0.602, 0.0093], [0.590, 0.0085]], note: "Balanced exit: take profit and give up are both 2 ATR away, 24 candles at most. In our tests the 4h signal won 60% and 59%, and made +0.93% and +0.85% each after fees." },
  half: { name: "Take half early", reach: 3, risk: 2, hold: 48, half: 1, tests: [[0.745, 0.0069], [0.737, 0.0073]], note: "Take half early: take profit on half at 1 ATR. When that candle closes, move the give up price to your entry, and let the rest go for 3 ATR. In our tests the 4h signal won 75% and 74%, and made +0.69% and +0.73% each after fees. Many of these wins are small." },
  sure: { name: "High win rate", reach: 1, risk: 3, hold: 48, tests: [[0.792, 0.0037], [0.833, 0.0085]], note: "High win rate exit: take profit at 1 ATR, give up at 3 ATR, 48 candles at most. In our tests the 4h signal won 79% and 83%, and made +0.37% and +0.85% each after fees. One full loss is as big as about 3 wins, and the first result is not clearly more than luck." } };
const bidBetter = () => (trying() ? SETUP_PLAN.tryOut : SETUP_PLAN.better); // Nearer to the close fills more of the 4h signals. On 8h it did not help.
const exitNow = () => SETUP_EXITS[kit.exit] || SETUP_EXITS.even, exitKey = () => `${kit.exit === "even" ? "" : `|${kit.exit}`}${trying() ? "|try" : ""}`; // Each choice keeps its own open bids.
const share = (x) => pct(x, 2), tradeCount = (n) => `${n} pretend trade${n === 1 ? "" : "s"}`;
const sumTrades = (l) => ({ n: l.length, won: l.filter((x) => x.made > 0).length, made: l.reduce((a, x) => a + x.made, 0) });

/* ---- What chart() draws ---- */
/* plan: { way, entry, target, stop, from, live, until, over, far, first }. past: finished trades. extra: other lines the app looks at. notes: numbered steps, { n, t, v }. span: the candles that were measured. */
function tradeDrawing({ plan, past = [], extra = [], notes = [], span = null, look = null, bids = [], boxes = [], now, step }) {
  const out = { levels: [...extra], zones: [], links: [], marks: [], notes: [...notes], span, look, bids, boxes, rulers: [], limit: null, path: null };
  for (const [i, x] of past.entries()) {
    out.links.push({ from: x.t, a: x.entry, to: x.endT, b: x.exit, good: x.made > 0 });
    out.marks.push({ t: x.t, v: x.entry, up: x.way > 0, good: null }, { t: x.endT, v: x.exit, dot: true, good: x.made > 0, text: i >= past.length - 5 ? share(x.made) : "" });
  }
  if (!plan) return out;
  const { way, entry, target, stop, from, live: open, far = [], first = 0 } = plan, begin = from || now.t, end = plan.until && plan.until < now.t + step * 40 ? Math.max(plan.until, begin + step * 3) : now.t + step * 16, tail = (i) => (far[i] ? `, ${far[i]}` : "");
  out.zones.push({ from: begin, to: end, a: entry, b: target, good: true }, { from: begin, to: end, a: entry, b: stop, good: false });
  out.levels.push({ v: target, text: `Take profit ${price(target)}${tail(1)}`, kind: "good", under: way < 0 }, { v: entry, text: `${plan.miss ? "Not bought" : open ? (way > 0 ? "Bought" : "Sold") : way > 0 ? "Buy" : "Sell"} ${price(entry)}${tail(0)}`, kind: "entry", under: way > 0 }, { v: stop, text: `Give up ${price(stop)}${tail(2)}`, kind: "bad" });
  if (plan.half && !plan.halved) out.levels.push({ v: plan.half, text: `Take half ${price(plan.half)}, 1 ATR`, kind: "good", under: way < 0 });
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
  const tags = [], badge = (n) => { let X = x(n.t), Y = n.top ? g.T + 12 : y(n.v) + (n.side || 0) * 16; if (X < L - 10 || X > X1 + 10) return null; X = Math.max(L + 10, Math.min(X1 - 10, X)); for (let i = 0; i < 8 && put.some(([a, b]) => Math.hypot(a - X, b - Y) < 21); i++) X += X > X1 - 40 ? -22 : 22; put.push([X, Y]); if (n.tag && g.W >= 500) tags.push([n.tag, X, Y]); return [h("g", { class: "step-dot" }, h("circle", { cx: X, cy: Y, r: 9.5 }), h("text", { x: X, y: Y + 4, "text-anchor": "middle" }, n.n))]; };
  const dots = d.notes.flatMap(badge), named = [];
  /* The name of a step stands beside its number, where it covers no other number or name. */
  for (const [tag, X, Y] of tags) {
    const wide = tag.length * 7 + 4, spots = [0, -15, 15].flatMap((dy) => (X > X1 - 130 ? [-1, 1] : [1, -1]).map((way) => ({ way, y: Y + dy, a: way > 0 ? X + 13 : X - 13 - wide, b: way > 0 ? X + 13 + wide : X - 13 })));
    const spot = spots.find((q) => q.a > L && q.b < X1 && !put.some(([x0, y0]) => x0 + 10 > q.a && x0 - 10 < q.b && Math.abs(y0 - q.y) < 17) && !named.some((o) => o.a < q.b && o.b > q.a && Math.abs(o.y - q.y) < 14));
    if (spot) { named.push(spot); dots.push(h("text", { class: "setup-name", x: X + spot.way * 14, y: spot.y + 4, "text-anchor": spot.way > 0 ? "start" : "end" }, tag)); }
  }
  /* The name of a box, in its middle, or beside the number that stands there. */
  const boxName = (q) => {
    const a = clampX(x(q.from)), b = clampX(x(q.to)), mid = (a + b) / 2, Y = y(q.lo) - y(q.hi) > 40 ? y(q.hi) + 16 : (y(q.lo) + y(q.hi)) / 2 + 4, half = q.name.length * 3.6, hit = put.find(([X, V]) => Math.abs(X - mid) < half + 11 && Math.abs(V + 4 - Y) < 16), left = hit && hit[0] - a > b - hit[0];
    return h("text", { class: "setup-name", x: hit ? hit[0] + (left ? -14 : 14) : mid, y: Y, "text-anchor": hit ? (left ? "end" : "start") : "middle" }, q.name);
  };
  return [
    ...d.bids.map((k) => h("line", { class: `bid-line ${k.kind}`, x1: x(k.from), x2: Math.max(x(k.to), x(k.from) + 3), y1: y(k.v), y2: y(k.v) })),
    ...d.boxes.map((q) => h("rect", { class: "span-box", x: clampX(x(q.from)), y: y(q.hi), width: Math.max(0, clampX(x(q.to)) - clampX(x(q.from))), height: Math.max(3, y(q.lo) - y(q.hi)), rx: 2 })),
    d.span && h("rect", { class: "span-box", x: clampX(x(d.span.from)), y: y(d.span.high) - 4, width: Math.max(0, clampX(x(d.span.to)) - clampX(x(d.span.from))), height: y(d.span.low) - y(d.span.high) + 8, rx: 4 }),
    d.limit && h("line", { class: "time-end", x1: x(d.limit), x2: x(d.limit), y1: g.T, y2: g.H - g.B }),
    ...d.zones.map((z) => h("rect", { x: clampX(x(z.from)), y: Math.min(y(z.a), y(z.b)), width: Math.max(0, clampX(x(z.to)) - clampX(x(z.from))), height: Math.abs(y(z.a) - y(z.b)), fill: z.good ? "var(--pos)" : "var(--neg)", "fill-opacity": 0.12 })),
    ...d.levels.map((l) => h("line", { x1: L, x2: X1, y1: y(l.v), y2: y(l.v), stroke: LEVEL_COLOR[l.kind], "stroke-width": 1.5, "stroke-dasharray": l.kind === "look" ? "2 5" : "7 5" })),
    ...d.links.map((k) => h("line", { x1: x(k.from), y1: y(k.a), x2: x(k.to), y2: y(k.b), stroke: k.good ? "var(--pos)" : "var(--neg)", "stroke-width": 2, "stroke-dasharray": "3 3" })),
    d.path && h("path", { class: "trade-path", d: `M${d.path.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join("L")}` }),
    d.path && h("circle", { cx: x(d.path.at(-1)[0]), cy: y(d.path.at(-1)[1]), r: 3.5, fill: "var(--soft)" }),
    ...d.marks.flatMap((m) => { const X = x(m.t), Y = y(m.v), k = m.up ? 1 : -1; return [
      m.dot ? h("circle", { cx: X, cy: Y, r: 4.5, fill: m.good ? "var(--pos)" : "var(--neg)", stroke: "var(--surface)", "stroke-width": 1.5 }) : h("path", { d: `M${X},${Y + 2 * k}l6,${11 * k}h-12z`, fill: "var(--s1)", stroke: "var(--surface)", "stroke-width": 1.5 }),
      m.text && h("text", { class: "zone-name", x: X, y: m.dot ? Y - 9 : Y + (k > 0 ? 26 : -17), "text-anchor": "middle" }, m.text)]; }),
    ...names.map(([l, at]) => h("text", { class: `zone-name level ${l.kind}`, x: l.kind === "look" ? L + 6 : X1 - (g.W < 500 && d.notes.length ? 72 : 6), y: at, "text-anchor": l.kind === "look" ? "start" : "end" }, g.W < 500 ? l.text.split(", ")[0] : l.text)),
    ...(d.look ? lookShapes(d.look, g) : []),
    ...d.rulers.map((r) => { const X = x(r.t), a = y(r.a), b = y(r.b), k = Math.sign(b - a) * Math.min(6, Math.abs(b - a) / 2); return h("path", { class: "ruler", d: `M${X - 5},${a}h10M${X},${a}V${b}M${X - 4},${b - k}L${X},${b}L${X + 4},${b - k}` }); }),
    ...d.boxes.filter((q) => q.name && x(q.to) > L + 30 && x(q.from) < X1 - 30).map(boxName),
    ...dots].filter(Boolean);
}
/* The setup itself: its lines, its candle and its name. */
function lookShapes(k, { x, y, L, X1, T, H, B }) {
  const X = x(k.t), wide = k.name.length * 3.6, side = X + wide > X1 - 4 ? "end" : X - wide < L + 4 ? "start" : "middle";
  return [h("line", { class: "setup-spot", x1: X, x2: X, y1: T, y2: H - B }), ...k.lines.map((l) => h("path", { class: "setup-line large", d: `M${l.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join("L")}` })),
    h("text", { class: "setup-name large", x: X + (side === "end" ? -6 : side === "start" ? 6 : 0), y: k.way > 0 ? H - B - 8 : T + 14, "text-anchor": side }, k.name)];
}
/* The prices that must fit in the chart: those of the plan while it is in view, and the earlier bids in view. */
const tradeValues = (d, t0, t1) => [...d.boxes.filter((q) => q.to >= t0 && q.from <= t1).flatMap((q) => [q.lo, q.hi]), ...(!d.zones.length || d.zones.some((z) => z.to >= t0 && z.from <= t1) ? d.levels.map((l) => l.v) : []), ...d.bids.filter((k) => k.to >= t0 && k.from <= t1).map((k) => k.v)];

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
const TESTED_GUIDES = ["heuristic", "hull", "ema36", "ema13", "ma200"]; // The test was done with these five. RSI divergence has no vote here.
function bidChecks(x, sides, btc, way, i, t) {
  const w = x[way], name = wayName(way), five = TESTED_GUIDES.map((id) => sides[id]), up = five.filter((v) => v[i] === way).length, down = five.filter((v) => v[i] === -way).length, far = (w.close[i] - w.m[i]) / w.atr[i], over = (ok) => ((way > 0) === ok ? "above" : "below"), trend = w.close[i] > w.l[i], lead = btc.get(t), big = lead === (way > 0);
  return [[trend, `The price is ${over(trend)} its MA 200, ${trend ? "the right side for" : "the wrong side for"} a ${name}.`],
    [lead !== undefined && big, lead === undefined ? "Bitcoin is not known yet." : `Bitcoin is ${over(big)} its MA 200, ${big ? "the right side for" : "the wrong side for"} a ${name}.`],
    [up - down >= 3, `${up} of the 5 indicators agree with this ${name}, ${down} ${down === 1 ? "is" : "are"} against it.`],
    [far < 2, far < 2 ? "The price has not run far from its EMA 36 yet." : `The price already ran ${far.toFixed(1)} normal candles (ATR) from its EMA 36. That is late.`]];
}
/* The bid waits at a fixed price, a little better than the close. Tested for Trendline break short on 4h: 60.2% won and +0.93% each to September 2024, 59.0% and +0.85% after that, and 9 of 10 bids were filled. On the 60 coins that were most traded at that time, so without hindsight: 59.3% and +1.09%, then 58.3% and +1.27%. Waiting for a price further away made less. */
let keptBids = new Map(); // A bid that is open stays the same, also after a reload.
try { keptBids = new Map(JSON.parse(localStorage.getItem("setupBids2") || "[]")); } catch { /* It is worked out again. */ }
let keepTimer = 0; // Many coins load at once, so they are saved together.
function keepBids() { clearTimeout(keepTimer); keepTimer = setTimeout(() => { try { localStorage.setItem("setupBids2", JSON.stringify([...keptBids].slice(-2000))); } catch { /* It is worked out again. */ } }, 1000); }
/* One bid at a time: the next setup counts only after the last bid has ended. */
function setupBids(s, frame) {
  const r = coinKit(s, frame), lead = barsNow("BTC", frame);
  if (!r) return null;
  const all = r.bars, n = r.open ? all.length - 1 : all.length, entry = kit.data.get(`${frame}|${s}`), sign = `${n}|${all[0][0]}|${all[n - 1][0]}|${lead.length}|${kit.off}|${guideKey(s, frame)}${exitKey()}`, key = `${s}|${frame}${exitKey()}`, plan = exitNow();
  if (n <= MA_LONG + 1) return null;
  if (entry.bidSign === sign) return touched(entry.bids, r, key);
  guidesOf(r, frame);
  const bars = all.slice(0, n), x = kitLines(bars), ma = averageLine(lead.map((b) => b[3]), MA_LONG), btc = new Map(lead.map((b, i) => [b[0], b[3] > ma[i]]).slice(MA_LONG - 1)), kept = keptBids.get(key), list = [], known = new Map();
  const names = (way, i) => { const k = way * i; if (!known.has(k)) known.set(k, setupsAt(x[way], i).filter((id) => !kit.off.includes(id) && mayBid(id, way))); return known.get(k); };
  let last = null;
  for (let i = MA_LONG + 1; i < n; i++) {
    const t = bars[i][0], a = x[1].atr[i], busy = last && (last.endT === undefined || last.endT > t);
    const make = (o) => { const level = bars[i][3] - o.way * bidBetter() * a; last = setupEnd({ i, t, placed: closeOf(frame, t), at: closeOf(frame, t), entry: level, target: level + o.way * plan.reach * a, stop: level - o.way * plan.risk * a, half: plan.half && level + o.way * plan.half * a, ...o }, bars, frame); list.push(last); };
    if (kept?.t === t) {
      if (busy) list.pop();
      make({ way: kept.way, ids: kept.ids, entry: kept.entry, target: kept.target, stop: kept.stop, half: kept.half, checks: bidChecks(x, r.sides, btc, kept.way, i, t) });
      if (kept.over) Object.assign(last, kept.over); // The price touched it while the page was open.
      continue;
    }
    if (!(a > 0) || busy && (!SETUP_COINS.has(s) || proven(frame, last.ids, last.way, s).length)) continue;
    const good = [1, -1].flatMap((way) => { // The checks come first, because looking for setups takes longer.
      const checks = bidChecks(x, r.sides, btc, way, i, t);
      if (i === MA_LONG + 1 || !checks.every(([ok]) => ok)) return [];
      const ids = names(way, i).filter((id) => !names(way, i - 1).includes(id));
      return ids.length ? [{ way, ids, checks }] : [];
    }).sort((m, o) => proven(frame, o.ids, o.way, s).length - proven(frame, m.ids, m.way, s).length || o.ids.length - m.ids.length)[0];
    if (!good || busy && !proven(frame, good.ids, good.way, s).length) continue;
    if (busy) { // A signal does not wait for a practice bid to end.
      const p = bars[i][3], end = { endT: t, end: closeOf(frame, t) };
      Object.assign(last, last.bought && last.bought <= t ? { ...end, exit: p, how: "signal", made: madeBy(last, p) } : { ...end, miss: true, bought: undefined, exit: undefined, how: undefined, made: undefined });
    }
    make(good);
  }
  if (last && last.end === undefined && kept?.t !== last.t) {
    keptBids.delete(key); keptBids.set(key, { t: last.t, way: last.way, ids: last.ids, entry: last.entry, target: last.target, stop: last.stop0 ?? last.stop, half: last.half });
    keepBids();
  }
  entry.bidSign = sign;
  return touched(entry.bids = { since: bars[MA_LONG + 1][0], list, x, btc, sides: r.sides, n }, r, key);
}
const reaches = (x, b) => (x.way > 0 ? b[2] <= x.entry * 0.9995 : b[1] >= x.entry * 1.0005);
/* Did this candle end the bid? In the candle that filled it, only its close can show that the target came afterwards. When one candle touched both, the stop counts. */
function hitBy(x, b) {
  const first = x.bought === b[0], bad = x.way > 0 ? b[2] <= x.stop : b[1] >= x.stop, good = x.way > 0 ? b[first ? 3 : 1] >= x.target : b[first ? 3 : 2] <= x.target;
  return bad || good ? { exit: bad ? x.stop : x.target, how: bad ? "stop" : "target" } : null;
}
const madeBy = (x, exit) => x.way * ((x.halved ? (x.half + exit) / 2 : exit) / x.entry - 1) - TRADE_FEE;
/* One candle of a bid that is in. With Take half early it also remembers when the half was taken. The stop comes first when a candle touched both. */
function stepBid(x, b) {
  const hit = hitBy(x, b), first = x.bought === b[0];
  if (!x.half) return hit;
  if (hit?.how === "stop") return x.halved && b[4] ? { ...hit, exit: x.way > 0 ? Math.min(x.stop, b[4]) : Math.max(x.stop, b[4]) } : hit;
  if (!x.halved && (x.way > 0 ? b[first ? 3 : 1] >= x.half : b[first ? 3 : 2] <= x.half)) x.halved = b[0];
  return hit;
}
/* The candle closed after the half was taken: from now on the give up price is the entry, with the fees. */
function moveStop(x) { if (x.halved && x.stop0 === undefined) { x.stop0 = x.stop; x.stop = x.entry * (1 + x.way * TRADE_FEE); } }
/* A bid is bought, and stops, the moment the price touches it. It does not wait for the candle to close. */
function touched(made, r, key) {
  const x = made.list.at(-1), b = r.bars.at(-1), now = Math.floor(Date.now() / 1000);
  if (!r.open || !x || x.end !== undefined || b[0] <= x.t) return made;
  if (!x.bought && reaches(x, b)) Object.assign(x, { bought: b[0], at: now });
  const hit = x.bought && stepBid(x, b);
  if (hit) {
    const over = { ...hit, bought: x.bought, at: x.at, endT: b[0], end: now, made: madeBy(x, hit.exit), ...(x.halved ? { halved: x.halved, stop: x.stop } : {}) }, kept = keptBids.get(key);
    Object.assign(x, over);
    if (kept?.t === x.t) { kept.over = over; keepBids(); }
  }
  return made;
}
/* What became of a bid on the closed candles. */
function setupEnd(x, bars, frame) {
  let from = 0;
  for (let j = x.i + 1; j < bars.length; j++) {
    const b = bars[j], ends = { endT: b[0], end: closeOf(frame, b[0]) };
    if (!x.bought && reaches(x, b)) { x = { ...x, bought: b[0], at: b[0] }; from = j; }
    if (!x.bought) { if (j - x.i >= SETUP_PLAN.wait) return { ...x, ...ends, miss: true }; continue; }
    const hit = stepBid(x, b) || (j - from >= exitNow().hold ? { exit: b[3], how: "time" } : null);
    if (hit) return { ...x, ...ends, ...hit, made: madeBy(x, hit.exit) };
    moveStop(x);
  }
  return x;
}
/* Each line is a sentence, or [number, sentence] for a step that has the same number on the chart. */
function sayLines(el, list) {
  const key = JSON.stringify(list);
  if (el.dataset.said === key) return;
  el.dataset.said = key;
  /* The numbered steps and the first sentence are always there. The rest opens with one press. */
  const line = (w) => (Array.isArray(w) ? h("p", { class: "step" }, h("b", { class: "step-n" }, String(w[0])), h("span", {}, w[1])) : h("p", {}, w)), steps = list.some((w) => w[0] === 1), first = list.find((w) => !Array.isArray(w)), main = (w) => !steps || w === first || typeof w[0] === "number", rest = list.filter((w) => !main(w));
  el.replaceChildren(...list.filter(main).map(line), ...(rest.length ? [tuck("chart-more", "Checks and earlier results", rest.map(line))] : []));
}
const wayName = (w) => (w > 0 ? "long" : "short"), endName = { target: "It took profit", stop: "It hit the stop", time: "The time was over", signal: "It was closed for a signal" }, endOf = (x) => (x.halved && x.how === "stop" ? "Took half, then the rest closed near the entry" : endName[x.how]);
const checkLines = (l) => l.map(([ok, text]) => [ok ? "✓" : "✗", text]);
/* The result of one setup in our test, as [passed, sentence]. */
function proofLine(frame, id, way, s) {
  const sure = exitNow().tests, t = setupTest(frame, id, way), name = `${setupName(id, way)} ${wayName(way)}`, on = frameName(frame), told = (x) => `${whole(x[1])} won, ${share(x[2])} each`;
  const tryOut = trying() && frame === TRY_FRAME && TRY_OUTS[`${id}${way}`];
  if (tryOut) return [false, `${name} on ${on} is a try-out, not proven: ${told(tryOut[0])} in the older period, and ${told(tryOut[1])} in the later one, after fees.`];
  if (!t || !(t[0] || t[1])) return [false, `We have no test of ${name} on ${on}, so it is only practice.`];
  if (t[2] && !SETUP_COINS.has(s)) return [false, `${name} on ${on} passed on the ${SETUP_COINS.size} large coins of our test. On other coins, like ${s}, only 52% won and it made about nothing after fees, so here it is only practice.`];
  if (sure && t[2]) return [true, `${name} on ${on} passed our test. With the “${exitNow().name}” exit: ${told([0, ...sure[0]])} in the older period, and ${told([0, ...sure[1]])} in the later one, after fees.`];
  return [Boolean(t[2]), `${name} on ${on} ${t[2] ? "passed our test" : "did not pass our test"}: ${[t[0] && `${told(t[0])} in the older period`, t[1] && `${told(t[1])} in the later one`].filter(Boolean).join(", and ")}, after fees.${kit.exit !== "even" ? " That test used the Balanced exit." : ""}`];
}
/* What to draw for the open coin in Setups, and the same in words. */
/* seen: the timeframe of the chart. On a page with its own timeframe, the bids stay on that one. */
function setupDrawing(s, seen) {
  const frame = fixedBids() ? kit.frame : seen;
  const r = coinKit(s, frame), made = r && setupBids(s, frame), name = frameName(frame), size = KIT_FRAMES[frame];
  if (!made) return { list: [], words: [`${s} has too few candles on ${name} for setups.`], draw: null };
  const p = r.p, over = made.list.filter((x) => x.end !== undefined), back = over.find((x) => x.t === kit.back), last = made.list.at(-1), running = last && last.end === undefined ? last : null, next = !back && !running ? nextBid(s, btcNow(frame), frame) : null, b = back || running || next, done = over.filter((x) => !x.miss), sum = sumTrades(done);
  const why = (x) => `${x.ids.map((id) => setupName(id, x.way)).join(", ")} ${wayName(x.way)}. ${SETUPS[x.ids[0]][x.way > 0 ? 1 : 2]}`, until = b?.bought ? b.bought + exitNow().hold * size : 0, words = [], turn = b && (b.way > 0 ? "fall" : "rise");
  if (b) {
    words.push([1, why(b)], ...checkLines(b.checks), ...checkLines(b.ids.map((id) => proofLine(frame, id, b.way, s))));
    if (b === next) words.push(`Planned bid at ${price(b.entry)}. This ${name} candle is still open. If the setup holds when it closes at ${clock(b.closes)}, the app places the bid, and then its price stays fixed. The final price can differ a little from this plan.`);
    else if (b.miss) words.push(`The bid waited at ${price(b.entry)} from ${when(b.placed)}. Not bought: it ended on ${when(b.end)}, because the price did not ${turn} to it in time.`);
    else if (!b.bought) words.push(`The bid waits at ${price(b.entry)} since ${when(b.placed)}. The price must ${turn} ${plain1(Math.abs(b.entry / p - 1))} to reach it. If that does not happen before ${when(b.placed + SETUP_PLAN.wait * size)}, the bid ends and the app looks for a new setup.`);
    else words.push(`The bid was placed on ${when(b.placed)} and ${b.way > 0 ? "bought" : "sold"} at ${price(b.entry)}.${back ? "" : ` ${share(madeBy(b, p))} if closed now, after fees. It stops the moment the price touches take profit or give up.`}`);
    if (!b.miss) words.push(...(b.half ? halfSteps : planSteps)(2, { ...b, frame, until, hold: `${exitNow().hold} candles`, atr: exitNow().reach }));
    if (back && !b.miss) words.push(`${back.made > 0 ? "It worked" : "It did not work"}. ${endOf(back)} on ${when(back.end)}: ${share(back.made)} after fees.`, ...lossWords(back, s, frame));
  } else {
    const found = r.found.filter(added), worth = (f) => ({ Confirmed: 20, Forming: 10, Weakening: 0 })[stateOf(f)] + (kit.picks.includes(f.id) ? 5 : 0), f = [...found].sort((a, c) => worth(c) - worth(a))[0];
    if (!f) words.push("No bid now. There is no setup on this candle. The app waits for a new one.");
    else {
      guidesOf(r, frame); // The bids can be older than the newest candle, and then its indicators are not worked out yet.
      const i = f.closed ? made.n - 1 : r.bars.length - 1, full = f.closed ? made.x : kitLines(r.bars), checks = bidChecks(full, r.sides, made.btc, f.way, i, r.bars[i][0]), good = checks.every(([ok]) => ok), label = `${setupName(f.id, f.way)} ${wayName(f.way)}`;
      words.push(`No bid now. ${!f.closed ? `${label} is still forming. The app decides when the candle closes at ${clock(closeOf(frame, r.candle))}. These are the checks so far:` : good ? `${label} was confirmed at ${clock(f.confirmed)}. It is not new any more, so the app waits for the next setup.` : `${label} was confirmed at ${clock(f.confirmed)}, but it did not pass every check:`}`, ...checkLines(checks));
    }
  }
  words.push(done.length ? `Since ${when(made.since, { month: "short", day: "numeric" })} the app has ${sum.n} finished bid${sum.n === 1 ? "" : "s"} on ${name}: ${sum.won} worked, ${sum.n - sum.won} did not, ${share(sum.made / sum.n)} each after fees.` : `It has no earlier finished bid on ${name}.`);
  const plan = b && { ...b, from: b.bought || b.placed && b.placed - size || r.candle, live: Boolean(b.bought) && !back, over: Boolean(back), first: 1, until, far: ["", `${exitNow().reach} ATR`, b.stop0 !== undefined ? "at the entry" : `${exitNow().risk} ATR`] };
  const shown = back ? [back] : pastShown(over), look = b && lookOf(s, frame, b);
  return { list: over, words, from: look?.from, draw: tradeDrawing({ look, notes: b ? [{ n: 1, t: b.t || r.candle, v: b.entry }] : [], plan, past: shown.filter((x) => !x.miss).map((x) => ({ ...x, t: x.bought })), bids: shown.filter((x) => x.miss).map((x) => ({ from: x.t, to: x.endT, v: x.entry, kind: "miss" })), now: back ? { t: back.endT, p: back.exit || back.entry } : { t: seen === frame ? r.candle : barsNow(s, seen).at(-1)?.[0] || r.candle, p }, step: KIT_FRAMES[seen] }) };
}
/* ---- Earlier bids: what became of them, and which ones to show ---- */
const BID_FILTERS = { all: "All", good: "Worked", bad: "Did not work", miss: "Not bought", none: "Hide" };
const bidKind = (x) => (x.made === undefined ? "miss" : x.made > 0 ? "good" : "bad"), pastShown = (l) => l.filter((x) => kit.past === "all" || bidKind(x) === kit.past);
/* Two dropdowns: which kind of earlier bids to draw, and one of them to look at closely. key gives the number of a bid, and time when it was. */
function pastPicker(list, key, look, now, open, filter, time = key, name = () => "") {
  if (!list.length) return [];
  const count = (k) => (k === "all" ? list.length : list.filter((x) => bidKind(x) === k).length), day = (x) => when(time(x), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const l = pastShown(list).slice(-60).reverse(), chosen = list.find((x) => key(x) === look);
  if (chosen && !l.includes(chosen)) l.unshift(chosen);
  return [dropdown(Object.entries(BID_FILTERS).filter(([k]) => k === "none" || k === "all" || count(k) || k === kit.past).map(([k, n]) => [k, k === "none" ? n : `${n} (${count(k)})`]), kit.past, (k) => { kit.past = k; filter(); }, "Earlier bids"),
    l.length > 0 && dropdown([...(now ? [[0, now]] : []), ...l.map((x) => [key(x), `${day(x)}${name(x)}: ${x.made === undefined ? "not bought" : `${x.made > 0 ? "worked" : "did not work"}, ${share(x.made)}`}`])], look, open, "Show")].filter(Boolean);
}

/* The same for Take half early. The numbers are those on the chart. */
const halfSteps = (n, b) => [
  [n, `${b.halved ? `Half took profit at ${price(b.half)}. The rest goes for` : `Take profit on half at ${price(b.half)}, 1 normal candle (ATR) from the entry: ${share(b.way * (b.half / b.entry - 1) - TRADE_FEE)} after fees on that half. Then the rest goes for`} ${price(b.target)}, ${b.atr} ATR from the entry.`],
  [n + 1, b.stop0 !== undefined ? `The give up price moved to ${price(b.stop)}, near the entry.` : `Give up at ${price(b.stop)}: ${share(b.way * (b.stop / b.entry - 1) - TRADE_FEE)} after fees. After half took profit, wait until that ${b.frame} candle closes, and then move it to ${price(b.entry * (1 + b.way * TRADE_FEE))}, near the entry.`],
  [n + 2, b.until ? `Close on ${when(b.until)} at the latest.` : `Close after ${b.hold} at the latest.`]];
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
      rows.length ? asTable(["Bought", "Price", "Closed", "Price", "Result"], rows.map((x) => [when(x.bought), price(x.entry), when(x.end), price(x.exit), share(x.made)])) : "", () => root, tvGo(tvName(it.s, "binance", true), it.s, desk.frame)));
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
  const bars = () => { const add = bar?.(desk) || [], drawn = h("span", {}), count = () => { const n = kit.deskDraw.length; drawn.textContent = n === DESK_DRAW.length ? "All" : n ? `${n} of ${DESK_DRAW.length}` : "None"; }; count(); tools.replaceChildren(...add, dropdown(DESK_FRAMES.map((f) => [f, frameName(f)]), desk.frame, (f) => { desk.frame = f; bars(); load(); }, "Chart"), ...shows(), dropPanel("Draw for me", drawn, h("div", { class: "drop-list" }, DESK_DRAW.map(([id, name]) => h("div", { class: "drop-row" }, h("button", { type: "button", "aria-pressed": String(kit.deskDraw.includes(id)), onclick: (e) => { const on = !kit.deskDraw.includes(id); kit.deskDraw = DESK_DRAW.map(([k]) => k).filter((k) => (k === id ? on : kit.deskDraw.includes(k))); e.currentTarget.setAttribute("aria-pressed", String(on)); count(); keepKit(); desk.paint(); } }, name)))))); };
  const shows = () => pastPicker(earlier(), keyOf, desk.look, desk.item?.done ? "" : "Now", (v) => { desk.look = v; build(); }, () => { bars(); desk.paint(); });
  /* Shows another signal, or the same one with a newer plan. */
  desk.show = (item) => {
    const same = desk.item?.id === item.id;
    if (same) { item.past ||= desk.item.past; desk.item = item; return desk.paint(); }
    desk.item = item; desk.look = item.done || kit.lookAt || 0; kit.lookAt = 0; desk.frame = DESK_FRAMES.includes(item.frame) ? item.frame : "4h"; bars(); place.replaceChildren(h("p", { class: "empty" }, "Loading the chart…")); desk.box = null;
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
const BID_FROM = ["Crash buy", "Panic buy", "Monitor picks"], BID_TIMES = ["15m", "1h", "2h", "3h", "4h"], BID_STATES = [["all", "Current"], ["Working", "Working"], ["Waiting", "Waiting"], ["Ended", "History"]], RESULTS = [["all", "All"], ["good", "Wins"], ["bad", "Losses"], ["miss", "Not bought"]], NEW_BID = 12 * 3600;
/* The setup bid that is open for a coin now, or null. */
function openBid(s, frame = kit.frame) { const b = setupBids(s, frame)?.list.at(-1); return b && b.end === undefined ? b : null; }
function showBid(s, frame = kit.frame) {
  kit.placed = kit.proof = "all"; kit.group = kit.query = ""; kit.bidPicks = []; kit.bidWay = {};
  if (KIT_FRAMES[frame] && frame !== kit.frame) { kit.frame = kit.chartFrame = frame; keepKit(); }
  if (kit.view === "setupbids" && kit.root?.isConnected) showView("setupbids"); else location.hash = "#/tools/setupbids";
  const wait = (n) => { if (kit.view === "setupbids" && kit.el?.bids?.isConnected) { if (kit.open !== s) openCoin(s); setTimeout(() => document.querySelector(`.bid-list [data-coin="${s}"]`)?.scrollIntoView({ block: "start" }), 60); } else if (n) setTimeout(() => wait(n - 1), 100); }; wait(30); }
/* Is Bitcoin above its MA 200 on the running candle? */
function btcNow(frame = kit.frame) {
  const lead = barsNow("BTC", frame);
  return new Map(lead.length > MA_LONG ? [[lead.at(-1)[0], lead.at(-1)[3] > averageLine(lead.slice(-MA_LONG).map((b) => b[3]), MA_LONG).at(-1)]] : []);
}
/* A setup that is still forming and passes all four checks. It gets a bid when the candle closes, if it still holds. */
const planned = new Map(); // The planned price is set when the app first sees the setup, so it does not move with the price.
function nextBid(s, btc, frame = kit.frame) {
  const r = coinKit(s, frame);
  if (!r?.open) return null;
  const fresh = r.found.filter((f) => f.still && !f.closed && !kit.off.includes(f.id) && mayBid(f.id, f.way)), i = r.bars.length - 1;
  if (!fresh.length) return null;
  guidesOf(r, frame);
  const good = [1, -1].map((way) => {
    const side = (line) => ({ [i]: way * line[i] }), ids = fresh.filter((f) => f.way === way).map((f) => f.id);
    return { way, ids, checks: ids.length ? bidChecks({ [way]: { close: side(r.x.close), m: side(r.x.m), l: side(r.x.l), atr: r.x.atr } }, r.sides, btc, way, i, r.candle) : [] };
  }).filter((o) => o.ids.length && o.checks.every(([ok]) => ok)).sort((a, b) => proven(frame, b.ids, b.way, s).length - proven(frame, a.ids, a.way, s).length || b.ids.length - a.ids.length)[0];
  if (!good) return null;
  const key = `${s}|${frame}|${good.way}${exitKey()}`, old = planned.get(key), entry = r.p - good.way * bidBetter() * r.atr, { reach, risk, half } = exitNow();
  const plan = old?.candle === r.candle ? old : { candle: r.candle, entry, target: entry + good.way * reach * r.atr, stop: entry - good.way * risk * r.atr, half: half && entry + good.way * half * r.atr };
  planned.set(key, plan);
  return { ...plan, ...good, closes: closeOf(frame, r.candle), p: r.p };
}
/* A signal is early in the first candle after it, or when its candle is still open. */
const isEarly = (b) => !b.at || Date.now() / 1000 - b.at < KIT_FRAMES[b.frame];
function bidRow(s, frame, x) {
  return { bid: x, from: x.ids.map((id) => setupName(id, x.way)).join(", "), ids: x.ids, passed: proven(frame, x.ids, x.way, s).length > 0, s, frame, way: x.way, t: x.t, entry: x.entry, target: x.target, stop: x.stop, half: x.half, halved: x.halved, p: coinKit(s, frame).p };
}
function setupBidsNow() {
  const btc = btcNow(), frame = kit.frame;
  return kitCoins().flatMap((s) => {
    const b = openBid(s), next = b ? null : nextBid(s, btc);
    return b ? [{ ...bidRow(s, frame, b), at: b.at, state: b.bought ? "Working" : "Waiting", ends: b.placed + SETUP_PLAN.wait * KIT_FRAMES[frame] }] : next ? [{ ...bidRow(s, frame, next), at: 0, closes: next.closes, state: "Waiting" }] : [];
  });
}
/* The order of Setup bids, Try-out, Range play and RektProof: always under their strategy, unless one list is chosen. By time, the strategy with the newest or oldest bid comes first, and so do the coins in it. The time is when a bid was placed, and for a finished one when it closed. */
const byTime = () => kit.bidSort !== "setup", oneList = () => kit.bidSort === "list";
const bidTime = (b) => (b.state === "Ended" ? b.at : b.closes || b.bid.placed);
const sortByTime = (list, timeOf) => list.sort((a, b) => (kit.bidSort === "old" ? timeOf(a) - timeOf(b) : timeOf(b) - timeOf(a)));
/* Beside the name of a strategy, while the list is sorted by time. */
const groupTime = (g, timeOf) => byTime() && h("span", { class: "muted group-time" }, `${kit.bidSort === "old" ? "Oldest" : "Latest"} ${when(timeOf(g.l[0]))}`);
function bidSorter() {
  return dropdown([["setup", "By strategy"], ["new", "Latest first"], ["old", "Oldest first"], ["list", "One list, latest first"]], kit.bidSort, (k) => { kit.bidSort = k; kit.group = kit.open = kit.bidOpen = plays.open = ""; kit.back = 0; kit.detail = null; kit.limit = pageSize(); keepKit(); paintKit(true); }, "Sort by time", "wide-name");
}
/* Both, long or short. Each of the four tabs has its own choice, until the app is closed. */
const bidWay = () => kit.bidWay[kit.view] || 0, rightWay = (b) => !bidWay() || b.way === bidWay(), waySaid = () => (bidWay() ? `${wayName(bidWay())} ` : "");
/* Why a direction can be empty: a bid needs Bitcoin on its side of the MA 200. */
const againstBtc = () => { const up = [...btcNow().values()][0]; return kit.placed === "Ended" || up === undefined || up === bidWay() > 0 ? "" : `Bitcoin is ${up ? "above" : "below"} its MA 200 on ${frameName(kit.frame)}, so the app places no new ${waySaid()}bid now. `; };
const bidWayButtons = () => wayButtons(bidWay(), (k) => { kit.bidWay[kit.view] = k; kit.group = kit.open = kit.bidOpen = plays.open = ""; kit.back = 0; kit.detail = null; kit.limit = pageSize(); paintKit(true); });
/* How many of the large coins gave a signal in the last 24 hours. In our test, 10 or more at the same time did worse in both periods. */
const CROWD = 10;
function signalCrowd(frame) {
  const from = Date.now() / 1000 - 86400;
  return [...SETUP_COINS].filter((s) => (setupBids(s, frame)?.list || []).slice(-8).some((b) => b.placed > from && proven(frame, b.ids, b.way, s).length)).length;
}
/* Every bid that ended, on the candles that are loaded. */
function setupBidsEnded() {
  const frame = kit.frame;
  return kitCoins().flatMap((s) => (setupBids(s, frame)?.list || []).filter((b) => b.end !== undefined).map((b) => ({ ...bidRow(s, frame, b), at: b.end, bought: b.bought, state: "Ended", how: b.how, exit: b.exit, made: b.made })));
}
/* Every setup of this timeframe: its result in our test, how its finished bids did lately on these coins, and its bids now. */
function setupScores(bids) {
  const all = new Map(), at = (id, way) => { const k = `${id}${way}`; return all.get(k) || all.set(k, { k, id, way, test: setupTest(kit.frame, id, way), n: 0, won: 0, made: 0, now: 0 }).get(k); };
  for (const id of Object.keys(SETUPS)) if (!kit.off.includes(id)) for (const way of [1, -1]) if (setupTest(kit.frame, id, way)) at(id, way);
  for (const s of kitCoins()) if (SETUP_COINS.has(s)) for (const b of setupBids(s, kit.frame)?.list || []) if (b.end !== undefined && !b.miss) for (const id of b.ids) { const x = at(id, b.way); x.n++; x.made += b.made; if (b.made > 0) x.won++; }
  for (const b of bids) for (const id of b.ids) at(id, b.way).now++;
  return [...all.values()].sort((a, b) => (b.test?.[2] || 0) - (a.test?.[2] || 0) || (b.now > 0) - (a.now > 0) || b.now - a.now || b.n - a.n);
}
function scoreRow(x) {
  const told = (n, won, avg) => (n ? [h("span", {}, `${whole(won)} won`), h("span", { class: avg > 0 ? "up" : "down" }, `${share(avg)} each`)] : h("span", { class: "muted" }, "None yet")), t = x.test;
  return h("button", { type: "button", class: "score-row", disabled: !x.now, onclick: () => { kit.placed = kit.proof = "all"; kit.query = kit.open = ""; kit.bidPicks = []; kit.bidWay = {}; kit.bidSort = "setup"; kit.group = x.k; kit.limit = pageSize(); showView("setupbids"); setTimeout(() => document.querySelector(`[data-group="${x.k}"]`)?.scrollIntoView({ block: "start" }), 60); } },
    h("span", { class: "score-name" }, h("strong", {}, setupName(x.id, x.way)), h("span", { class: "small" }, h("span", { class: x.way > 0 ? "up" : "down" }, x.way > 0 ? "▲ Long" : "▼ Short"), " ", h("span", { class: t?.[2] ? "badge green" : "muted" }, t?.[2] ? "Passed" : "Not passed"))),
    [["Older test", t?.[0] && told(...t[0])], ["Later test", t?.[1] && told(...t[1])], ["Last weeks", told(x.n, x.won / x.n, x.made / x.n)], ["Bids now", h("span", {}, String(x.now))]].map(([k, v]) => h("span", { class: "score-num num" }, h("span", { class: "small muted" }, k), v || h("span", { class: "muted" }, "–"))));
}
/* The earlier bids of Crash buy and Panic buy for every coin, as far back as 1,000 candles go. They are read one after another, only when History is open. */
const pastBids = { map: new Map(), busy: false, left: 0 };
async function loadPastBids() {
  const names = app.dips?.coins || [], jobs = Object.keys(DIP_STYLES).flatMap((k) => names.map((s) => [k, s])), here = () => kit.view === "bids" && kit.placed === "Ended" && kit.root?.isConnected;
  if (pastBids.busy) return;
  const queue = jobs.filter(([k, s]) => !(Date.now() - pastBids.map.get(`${k}|${s}`)?.at < 1800000));
  if (!queue.length) return;
  pastBids.busy = true; pastBids.left = queue.length;
  let shown = Date.now();
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let job; here() && (job = queue.shift());) {
      const id = job.join("|");
      try { pastBids.map.set(id, { at: Date.now(), trades: (await dipHistory(id, job[1], DIP_STYLES[job[0]])).trades.filter((x) => x.end) }); } catch { /* Tried again the next time. */ }
      pastBids.left = queue.length;
      if (here() && Date.now() - shown > 1500) { shown = Date.now(); paintKit(true); }
    }
  }));
  pastBids.busy = false; pastBids.left = 0;
  if (here()) paintKit(true);
}
function strategyBidsNow() {
  const dips = Object.keys(DIP_STYLES).filter((k) => app.dips?.coins?.length && dipData.at[k]).flatMap((k) => dipRows(k).rows.filter((r) => ["waiting", "filled", "open"].includes(r.state)).map((r) => ({ from: DIP_STYLES[k].strategy, s: r.s, frame: DIP_STYLES[k].frame, way: 1, entry: r.entry, target: r.target, stop: r.stop, at: r.state === "waiting" ? r.placed : r.at, p: coinPrice(r.s) || kitPrice(r.s) || r.p, state: r.state === "waiting" ? "Waiting" : "Working", go: () => { kit.dip = `${k}|${r.s}`; kit.dipChosen = true; location.hash = `#/tools/${k}`; } })));
  const picks = (app.monitor?.open || []).filter((p) => !pickHit(p)).map((p) => ({ from: "Monitor picks", s: p.s, frame: p.frame, way: p.way, entry: p.entry, target: p.target, stop: p.stop, at: p.at, p: live.coins.get(p.s)?.p || kitPrice(p.s), state: "Working", go: () => openPick(p.id) }));
  const ended = Object.keys(DIP_STYLES).filter((k) => app.dips?.coins?.length && dipData.at[k]).flatMap((k) => {
    const st = DIP_STYLES[k], base = (s) => ({ from: st.strategy, s, frame: st.frame, way: 1, state: "Ended", p: live.coins.get(s)?.p || kitPrice(s), go: () => { kit.dip = `${k}|${s}`; kit.dipChosen = true; location.hash = `#/tools/${k}`; } }), done = (app.dips[st.id]?.done || []).filter((x) => x.result);
    const fresh = dipRows(k).rows.filter((r) => ["target", "stop", "time"].includes(r.state) && !done.some((x) => x.s === r.s && x.at === r.at)).map((r) => { const exit = r.state === "target" ? r.target : r.exit || r.p; return { ...base(r.s), entry: r.entry, target: r.target, stop: r.stop, open: r.at, at: r.end || Math.floor(Date.now() / 1000 / st.step) * st.step, how: r.state, made: exit / r.entry - 1 - TRADE_FEE }; });
    const old = app.dips.coins.flatMap((s) => (pastBids.map.get(`${k}|${s}`)?.trades || []).map((x) => ({ ...base(s), entry: x.entry, target: x.target, stop: x.stop, exit: x.exit, at: x.end, bought: x.bought, how: x.how, made: x.made, go: () => { kit.lookAt = x.placed || x.bought; base(s).go(); } })));
    const known = (s, t) => old.some((x) => x.s === s && Math.abs(Math.floor(x.bought / st.step) * st.step - t) < st.step); // The same trade is shown once.
    return [...old, ...[...fresh, ...done.map((x) => ({ ...base(x.s), entry: x.entry, target: x.target, stop: x.stop, at: x.result.time, how: x.result.how, made: x.result.made, open: x.at }))].filter((x) => !known(x.s, x.open))];
  });
  const over = [...(app.monitor?.open || []).filter((p) => pickHit(p)).map((p) => [p, pickHit(p)]), ...(app.monitor?.done || []).map((p) => [p, { how: p.result.how, at: p.result.time, made: p.result.made }])].map(([p, x]) => ({ from: "Monitor picks", s: p.s, frame: p.frame, way: p.way, entry: p.entry, target: p.target, stop: p.stop, at: x.at, p: live.coins.get(p.s)?.p || kitPrice(p.s), state: "Ended", how: x.how, made: x.made, go: () => openPick(p.id) }));
  return [...picks, ...dips, ...over, ...ended];
}
function pickBidSetup(id) { kit.bidPicks = !id ? [] : kit.bidPicks.includes(id) ? kit.bidPicks.filter((x) => x !== id) : [...kit.bidPicks, id]; kit.limit = pageSize(); paintKit(true); }
/* The strategies to choose from, each with its number of bids under the chosen status. */
function paintBidPicks(bids) {
  const e = kit.el, { bidPicks } = kit, ids = Object.keys(SETUPS).filter((id) => !kit.off.includes(id) || bidPicks.includes(id)), at = e.bidTiles.contains(document.activeElement) && document.activeElement.dataset.tile, place = e.bidTiles.scrollTop, n = (id) => bids.filter((b) => !id || b.ids.includes(id)).length, both = (id) => (SETUPS[id][4] ? `${SETUPS[id][0]}, ${SETUPS[id][4].toLowerCase()}` : SETUPS[id][0]);
  e.bidChosen.textContent = !bidPicks.length ? "All strategies" : bidPicks.length === 1 ? both(bidPicks[0]) : `${bidPicks.length} chosen`;
  e.bidTiles.replaceChildren(...[["", "All strategies"], ...ids.map((id) => [id, both(id)])].map(([id, name]) => h("div", { class: "drop-row" }, h("button", { type: "button", "data-tile": id || "all", "aria-pressed": String(id ? bidPicks.includes(id) : !bidPicks.length), onclick: () => pickBidSetup(id) }, h("span", {}, name, id && [1, -1].some((w) => setupTest(kit.frame, id, w)?.[2]) && h("span", { class: "small muted" }, `Passed our test on ${frameName(kit.frame)}, ${[1, -1].filter((w) => setupTest(kit.frame, id, w)?.[2]).map(wayName).join(" and ")}`))), h("span", { class: "num small" }, String(n(id))))));
  e.bidTiles.scrollTop = place; if (at) e.bidTiles.querySelector(`[data-tile="${at}"]`)?.focus({ preventScroll: true });
}
function bidsView() {
  const e = kit.el, tools = bidDesk();
  e.top = h("div", {}); e.bids = e.list = h("ul", { class: tools ? "list group-list" : "list coins bid-list" });
  if (tools) { e.inner = h("ul", { class: "list coins bid-list with-charts" }); e.groupRows = new Map(); e.flat = h("ul", { class: "list coins bid-list with-charts" }); e.sort = bidSorter(); e.way = bidWayButtons(); }
  if (tools) kit.from = "all";
  e.from = tools ? null : statePicker("from", BID_FROM, "Strategy");
  e.frame = tools ? null : statePicker("bidFrame", BID_TIMES, "Timeframe");
  if (!tools && kit.placed === "Ended") setTimeout(loadPastBids);
  e.placed = button(BID_STATES, kit.placed, (k) => { kit.placed = k; kit.limit = pageSize(); kit.open = kit.bidOpen = ""; kit.back = 0; paintKit(true); if (tools) loadKit(); else if (k === "Ended") loadPastBids(); }, "Status"); e.placed.classList.add("fit");
  e.result = button(RESULTS, kit.result, (k) => { kit.result = k; kit.limit = pageSize(); paintKit(true); }, "Result"); e.result.classList.add("fit");
  if (tools) { e.proof = button([["all", "All"], ["yes", "Signals only"]], kit.proof, (k) => { kit.proof = k; kit.limit = pageSize(); paintKit(true); }, "Setups"); e.proof.classList.add("fit"); }
  if (tools) { e.exit = button(Object.entries(SETUP_EXITS).map(([k, x]) => [k, x.name]), kit.exit, (k) => { kit.exit = k; kit.back = 0; kit.detailKey = ""; keepKit(); paintKit(true); }, "Exit"); e.exit.classList.add("fit"); }
  if (tools) { e.bidChosen = h("span", {}); e.bidTiles = h("div", { class: "drop-list" }); e.strategy = dropPanel("Strategy", e.bidChosen, h("p", { class: "drop-top small muted" }, "Choose one or more. You see the bids that came from any of them."), e.bidTiles); e.strategy.classList.add("strategy"); }
  e.scores = h("div", { class: "scores" });
  if (tools && !trying()) [e.more, e.moreRow] = moreFilters(() => Number(kit.bidPicks.length > 0) + Number(kit.proof !== "all") + Number(kit.exit !== "rr"), e.strategy, e.proof, e.exit);
  if (trying()) return [h("div", { class: "picks bid-picks" }, e.placed, e.sort, e.way, e.result, finder()), e.top, e.scores, e.list, e.flat];
  return [h("div", { class: "picks bid-picks" }, tools && frameButtons(), e.from, e.frame, e.placed, e.sort, e.way, e.result, e.more, finder()), e.moreRow || "", e.top, e.scores, e.list, ...(tools ? [e.flat] : [])];
}
/* ---- The strategies of Setup bids. Press one and its coins open under it. A bid that came from more than one setup is under each of them. ---- */
const groupIds = (b) => b.ids.filter((id) => !kit.bidPicks.length || kit.bidPicks.includes(id)), groupOf = (b) => { const ids = groupIds(b); return `${proven(b.frame, ids, b.way, b.s)[0] || ids[0]}${b.way}`; };
function bidGroups(list, all) {
  const groups = new Map(), each = (l, act) => { for (const b of l) for (const id of groupIds(b)) act(`${id}${b.way}`, id, b); };
  each(list, (k, id, b) => { const g = groups.get(k) || groups.set(k, { k, id, way: b.way, l: [], all: [], sure: 0 }).get(k); g.l.push(b); if (proven(b.frame, [id], b.way, b.s).length) g.sure++; });
  each(all, (k, id, b) => groups.get(k)?.all.push(b));
  return [...groups.values()].sort((a, b) => b.sure - a.sure || b.l.length - a.l.length);
}
function pressGroup(k, row) {
  const top = row.getBoundingClientRect().top;
  kit.group = kit.group === k ? "" : k; kit.open = kit.bidOpen = ""; kit.back = 0; kit.limit = pageSize(); paintKit(true);
  scrollBy({ top: row.getBoundingClientRect().top - top, behavior: "instant" }); // The strategy stays under the pointer when the one above it closes.
}
function groupCells(g) {
  const past = kit.placed === "Ended", t = setupTest(kit.frame, g.id, g.way), sum = past && sumTrades(g.all.filter((b) => b.state === "Ended" && b.made !== undefined)), n = (state) => String(g.all.filter((b) => b.state === state).length), told = (won, avg) => [h("span", {}, `${whole(won)} won`), h("span", { class: avg > 0 ? "up" : "down" }, `${share(avg)} each`)];
  const sure = exitNow().tests, last = t?.[1] || t?.[0], tryOut = trying() && TRY_OUTS[g.k], test = tryOut ? told(tryOut[1][1], tryOut[1][2]) : !t?.[2] ? null : sure ? told(...sure[1]) : told(last[1], last[2]); // Only a setup that passed shows its numbers here.
  return [h("span", { class: "score-name" }, h("strong", {}, setupName(g.id, g.way)), h("span", { class: "small" }, h("span", { class: g.way > 0 ? "up" : "down" }, g.way > 0 ? "▲ Long" : "▼ Short"), " ", trying() ? h("span", { class: "badge practice" }, "Not proven") : h("span", { class: t?.[2] ? "badge green" : "muted" }, t?.[2] ? "Passed" : "Not passed"), g.sure > 0 && h("span", { class: "muted" }, ` ${g.sure} signal${g.sure === 1 ? "" : "s"}`)), groupTime(g, bidTime)),
    (past ? [["Wins", String(sum.won)], ["Losses", String(sum.n - sum.won)], ["Won", sum.n ? whole(sum.won / sum.n) : "–"], ["Each", sum.n ? h("span", { class: sum.made > 0 ? "up" : "down" }, share(sum.made / sum.n)) : "–"]] : [["Coins", String(g.l.length)], ["Working", n("Working")], ["Waiting", n("Waiting")], [tryOut ? "Later training" : "Our test", test || h("span", { class: "muted" }, t ? "–" : "No test")]]).map(([k, v]) => h("span", { class: "score-num num" }, h("span", { class: "small muted" }, k), Array.isArray(v) ? v : h("span", {}, v)))];
}
/* The rows are kept and only changed where needed, so an open chart does not move and no click is lost. */
function putGroups(ul, groups, shown, make, none) {
  if (kitFull()) { kit.key = ""; return; }
  const e = kit.el, now = [kit.view, kit.bidSort, bidWay(), plays.placed, plays.result, kit.frame, kit.placed, kit.result, kit.proof, kit.exit, kit.query, kit.bidPicks].join("|"), spot = (g) => { const i = e.order.indexOf(g.k); return i < 0 ? 999 : i; };
  if (kit.group && e.orderFor === now) groups.sort((a, b) => spot(a) - spot(b)); // While a strategy is open, the others keep their places.
  e.orderFor = now; e.order = groups.map((g) => g.k);
  const rows = groups.map((g) => {
    let li = e.groupRows.get(g.k);
    if (!li) { const row = h("button", { type: "button", class: "score-row group-row", "data-group": g.k, onclick: () => pressGroup(g.k, row) }); e.groupRows.set(g.k, li = h("li", {}, row)); }
    const cells = (playing() ? playCells(g) : groupCells(g)).flat(), row = li.firstChild, said = cells.map((c) => c.innerHTML).join("");
    if (li.said !== said) { li.said = said; row.replaceChildren(...cells); }
    row.setAttribute("aria-expanded", String(g.k === kit.group));
    return li;
  }), open = groups.findIndex((g) => g.k === kit.group);
  if (open < 0) { e.inner.remove(); e.inner.replaceChildren(); } else { putList(e.inner, shown, make, ""); if (e.inner.parentNode !== rows[open]) rows[open].append(e.inner); }
  if (!rows.length) return ul.replaceChildren(h("li", { class: "empty" }, none));
  for (const li of [...ul.children]) if (!rows.includes(li)) li.remove();
  rows.forEach((li, i) => { if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] || null); });
}
/* The setup that is drawn, and how many others agreed with it. */
const mainSetup = (b) => `${setupName(proven(b.frame, b.ids, b.way, b.s)[0] || b.ids[0], b.way)}${b.ids.length > 1 ? ` and ${b.ids.length - 1} more` : ""}`;
/* The setup behind the bid, in one line. The large chart also has the four checks. */
function whyBid(b) {
  const id = proven(b.frame, b.ids, b.way, b.s)[0] || b.ids[0];
  return SETUPS[id][b.way > 0 ? 1 : 2];
}
function paintScores(bids, loading) {
  const e = kit.el, name = frameName(kit.frame), test = SETUP_TESTS[kit.frame], rows = setupScores(bids), good = rows.filter((x) => x.test?.[2]), show = kit.allScores ? rows : rows.slice(0, 6);
  e.scores.replaceChildren(h("details", { class: "panel", open: kit.scoresOpen ? true : null, ontoggle: (v) => { kit.scoresOpen = v.currentTarget.open; } }, h("summary", {}, `Which setups work on ${name}`),
    h("p", {}, !test ? `We have not tested bids on ${name}, so none of them are signals.` : good.length ? `${good.map((x) => `${setupName(x.id, x.way)} ${wayName(x.way)}`).join(", ")} passed. The other ${rows.length - good.length} did not.` : `No setup passed on ${name}, so there are no signals here. All the bids here are practice.`),
    h("p", { class: "small muted" }, `To pass, a setup must make money after fees in ${test && !test.older ? "two separate periods, and we have only one here" : "two separate periods"}, clearly more than luck. ${test ? `Older test: ${test.older ? test.older.join(" to ") : "none"}. Later test: ${test.later.join(" to ")}. ` : ""}All results are from the same ${SETUP_COINS.size} large coins, and a signal is only given on those. Last weeks: bids that finished lately. ${kit.frame === "4h" ? "The two tests entered at the close, on coins that are large today. That looks a little too good. With the waiting bid, and on the 60 coins that were most traded at that time, Trendline break short won 59% and made +1.09% each in the older test, and 58% and +1.27% in the later one." : ""}${loading ? " Still loading." : ""} Press a setup to open its coins.`),
    kit.exit !== "even" && h("p", { class: "small muted" }, `You chose the “${exitNow().name}” exit. The two tests here used the Balanced exit, but “Last weeks” uses yours.`),
    h("div", { class: "score-list" }, show.map(scoreRow)), rows.length > 6 && h("button", { type: "button", class: "more", onclick: () => { kit.allScores = !kit.allScores; paintKit(true); } }, kit.allScores ? "Show fewer" : `Show all ${rows.length} setups`)));
}
/* Wins and losses: all together, and for each setup or strategy that was used. */
function paintHistory(past, tools, loading) {
  const e = kit.el, done = past.filter((b) => !(b.made === undefined)), sure = sumTrades(tools ? done.filter((b) => b.passed) : []), all = sumTrades(done), missed = past.length - done.length, first = done.reduce((t, b) => Math.min(t, b.at), Infinity), groups = new Map();
  const add = (k, name, way, b) => { const g = groups.get(k) || groups.set(k, { k, name, way, l: [] }).get(k); g.l.push(b); };
  if (!tools) for (const b of done) add(`${b.from}, ${b.frame}`, `${b.from}, ${b.frame}`, b.way, b);
  const rows = [...groups.values()].map((g) => ({ ...g, ...sumTrades(g.l) })).sort((a, b) => b.n - a.n || b.made - a.made), show = kit.allScores ? rows : rows.slice(0, 6), signed = (v) => h("span", { class: v > 0 ? "up" : "down" }, share(v));
  e.top.replaceChildren(h("section", { class: "panel" }, h("p", { class: "leader" }, !all.n && loading ? "Looking for the earlier bids…" : all.n ? `${all.won} win${all.won === 1 ? "" : "s"}, ${all.n - all.won} loss${all.n - all.won === 1 ? "" : "es"}` : "No finished bid yet"),
    all.n > 0 && h("p", {}, `${whole(all.won / all.n)} won, and each bid made `, signed(all.made / all.n), ` on average after fees, since ${when(first, { month: "short", day: "numeric" })}.${missed ? ` ${missed} more were not bought, because the price did not come to them.` : ""}${loading ? " Still loading more." : ""}`),
    tools && !trying() && kit.proof === "all" && h("p", {}, sure.n ? `Signals only: ${sure.won} win${sure.won === 1 ? "" : "s"}, ${sure.n - sure.won} loss${sure.n - sure.won === 1 ? "" : "es"}, ${whole(sure.won / sure.n)} won and ${share(sure.made / sure.n)} each after fees. The rest is practice.` : "All of these are practice bids. No signal has finished here."),
    tools && lossPanel(done, kit.frame),
    tuck("history-help", "Where these results come from", h("p", { class: "small muted" }, tools ? `Worked out from past candles with the rules of today, so it also has bids from before you opened the page. ${all.n < 100 ? "This is a small number of bids, so it can still change a lot. " : ""}All bids are pretend.` : `Crash buy and Panic buy are worked out from past candles with the rules of today: about 10 days back on 15m, 6 weeks on 1h, 12 weeks on 2h and 5 months on 4h. Monitor picks are only those that the robot saved. Many coins crash together, so many wins or losses can come from one bad day. All bids are pretend.`))));
  const box = h("section", { class: "panel" }, h("h2", {}, "Wins and losses of each strategy"),
    h("div", { class: "score-list" }, show.map((g) => h("div", { class: "score-row" },
      h("span", { class: "score-name" }, h("strong", {}, g.name), h("span", { class: `small ${g.way > 0 ? "up" : "down"}` }, g.way > 0 ? "▲ Long" : "▼ Short")),
      [["Wins", String(g.won)], ["Losses", String(g.n - g.won)], ["Won", whole(g.won / g.n)], ["Each", signed(g.made / g.n)]].map(([k, v]) => h("span", { class: "score-num num" }, h("span", { class: "small muted" }, k), h("span", {}, v)))))),
    rows.length > 6 && h("button", { type: "button", class: "more", onclick: () => { kit.allScores = !kit.allScores; paintKit(true); } }, kit.allScores ? "Show fewer" : `Show all ${rows.length}`));
  e.scores.replaceChildren(...(rows.length ? [box] : []));
}
function paintBids(force) {
  const e = kit.el, tools = bidDesk(), bids = tools ? [...setupBidsNow(), ...setupBidsEnded()] : strategyBidsNow(), found = bids.filter((b) => sought(b.s)), open = found.filter((b) => (tools || kit.bidFrame === "all" || b.frame === kit.bidFrame) && (!tools || ((kit.proof === "all" || b.passed) && rightWay(b)))), all = open.filter((b) => !tools || !kit.bidPicks.length || b.ids.some((id) => kit.bidPicks.includes(id))), fits = (b, from, placed) => (from === "all" || b.from === from) && (placed === "all" ? b.state !== "Ended" : b.state === placed), resultOf = (b, k) => k === "all" || bidKind(b) === k;
  const made = (b) => (b.state === "Ended" ? b.made : b.p && b.entry ? madeBy(b, b.p) : null), off = (b) => (b.p && b.entry ? b.way * (1 - b.entry / b.p) : 1), isNew = (b) => b.state !== "Ended" && b.at > 0 && Date.now() / 1000 - b.at < NEW_BID;
  if (e.frame) countStates(e.frame, BID_TIMES, (x) => found.filter((b) => b.frame === x && fits(b, kit.from, kit.placed)).length);
  if (e.from) countStates(e.from, BID_FROM, (x) => all.filter((b) => fits(b, x, kit.placed)).length);
  BID_STATES.forEach(([k, name], i) => { const text = `${name} (${all.filter((b) => fits(b, kit.from, k)).length})`; if (e.placed.children[i].textContent !== text) e.placed.children[i].textContent = text; });
  const past = all.filter((b) => fits(b, kit.from, "Ended"));
  e.result.hidden = kit.placed !== "Ended"; e.result.children[3].hidden = !tools;
  RESULTS.forEach(([k, name], i) => { const text = `${name} (${past.filter((b) => resultOf(b, k)).length})`; if (e.result.children[i].textContent !== text) e.result.children[i].textContent = text; });
  const list = all.filter((b) => fits(b, kit.from, kit.placed) && (kit.placed !== "Ended" || resultOf(b, kit.result))).sort((a, b) => (tools && kit.placed !== "Ended" ? Boolean(b.passed) - Boolean(a.passed) || Boolean(a.closes) - Boolean(b.closes) || (b.state === "Waiting") - (a.state === "Waiting") : Boolean(a.closes) - Boolean(b.closes) || (a.state === "Waiting") - (b.state === "Waiting")) || (a.state === "Waiting" ? off(a) - off(b) : b.at - a.at));
  const flat = tools && oneList();
  if (tools && byTime()) sortByTime(list, bidTime);
  if (tools && !flat && kit.open && !kit.group) { const b = list.find((x) => x.s === kit.open && (!kit.back || x.t === kit.back)); if (b) kit.group = groupOf(b); }
  const groups = tools ? bidGroups(list, all) : [];
  if (tools && byTime()) sortByTime(groups, (g) => bidTime(g.l[0]));
  const shown = tools && !flat ? groups.find((g) => g.k === kit.group)?.l || [] : list;
  const loading = tools ? kit.waiting > 0 : kit.placed === "Ended" && pastBids.busy, key = [kit.view, kit.bidSort, bidWay(), kit.bidFrame, pastBids.left, kit.frame, kit.exit, kit.proof, kit.group, kit.bidPicks, groups.map((g) => `${g.k}${g.l.length}`), open.length, kit.allScores, kit.off, kit.from, kit.placed, kit.result, kit.query, kit.open, kit.bidOpen, kit.limit, loading, all.length, list.length, ...shown.slice(0, kit.limit).map((b) => `${b.from}${b.s}${b.frame}${b.entry}${b.state}${b.p}`)].join();
  if (!force && key === kit.key) return;
  kit.key = key;
  if (tools) paintBidPicks(open.filter((b) => fits(b, "all", kit.placed)));
  const on = all.filter((b) => b.state === "Working"), over = all.filter((b) => b.state === "Ended"), wait = all.length - on.length - over.length, some = (n) => `${n} bid${n === 1 ? "" : "s"}`;
  const tapped = tools ? "A bid stops the moment the price touches its take profit or give up price. Then the app looks for a new setup." : "Monitor picks stop the moment the price touches take profit or give up. Crash buy and Panic buy take profit the same way, but give up only when a candle closes under the price, because that is how they passed our tests.";
  if (kit.placed === "Ended") paintHistory(past, tools, loading); else if (!tools) e.scores.replaceChildren();
  const exitNote = tools && h("p", { class: "small muted" }, exitNow().note);
  if (kit.placed !== "Ended" && trying()) e.top.replaceChildren(tryPanel(all.filter((b) => b.state !== "Ended"), loading));
  else if (kit.placed !== "Ended" && tools) { const live = [...on, ...all.filter((b) => b.state === "Waiting")], good = live.filter((b) => b.passed), waits = good.filter((b) => b.state === "Waiting"), ready = waits.filter(isEarly), late = waits.length - ready.length, few = (n, name) => `${n} ${name}${n === 1 ? "" : "s"}`, crowd = signalFrames().includes(kit.frame) ? signalCrowd(kit.frame) : 0, test = kit.frame === "4h" && exitNow().tests; e.top.replaceChildren(h("section", { class: "panel" }, h("p", { class: "leader" }, `${few(good.length, "signal")}${kit.proof === "yes" ? "" : ` and ${few(live.length - good.length, "practice bid")}`} on ${frameName(kit.frame)} now${bidWay() ? `, ${waySaid()}only` : ""}`),
    h("p", {}, ready.length ? [`You can still bid on ${ready.length === 1 ? "1 signal" : `${ready.length} signals`}: `, ...ready.slice(0, 8).flatMap((b, i) => [i ? ", " : "", h("button", { type: "button", class: "chart-link", onclick: () => showBid(b.s) }, b.s)]), "."] : `${!signalFrames().includes(kit.frame) ? `No setup on ${frameName(kit.frame)} passed our test, so every bid here is practice. Do not follow them. Only ${signalFrames().map(frameName).join(" and ")} has signals.` : good.length ? `There is no new ${waySaid()}signal to bid on now. The signals here are already filled or too old.` : `There is no ${waySaid()}signal to follow now. Waiting is better than a weak bid.`}`, loading ? " Still checking more coins…" : ""),
    test && h("p", {}, "The 4h signal in our tests, after fees: ", h("strong", {}, `${whole(test[0][0])} won, ${share(test[0][1])} each`), ". Later period: ", h("strong", {}, `${whole(test[1][0])} won, ${share(test[1][1])} each`), "."),
    ready.length > 0 && h("p", { class: "small muted" }, `Bid within ${frameName(kit.frame)} after a signal comes. In our tests, a bid placed one candle later made less than half of the profit with every exit.${late ? ` ${late} older signal${late === 1 ? " still waits, but it is" : "s still wait, but they are"} late now.` : ""}`),
    crowd >= CROWD && h("p", { class: "note" }, `Be careful: ${crowd} large coins gave a signal in the last 24 hours. In our tests, when it was ${CROWD} or more, the Balanced exit won only 44% and 56%, and made −0.02% and +0.53% each. With fewer it won 62% and 60%, and made +1.01% and +0.97%.`),
    tuck("setup-help", "About these bids and charts", exitNote, h("p", {}, "Press a strategy to open its coins, or choose “One list, latest first” to see all bids together. One bid can come from more than one strategy, and then the coin is under each of them."), h("p", {}, "The thick line and the name show where the setup is. The blue line is the price to bid, green is take profit and red is give up. Press a coin for its large chart and every reason."), h("p", {}, `Waiting: the bid sits at a fixed price. Planned: the setup is still forming, so the bid is placed when the ${frameName(kit.frame)} candle closes, if it still holds. Working: the price came to the bid.`), h("p", { class: "small muted" }, `A signal needs a setup that passed our test. Every other bid is practice, so do not follow it. ${tapped} All bids are pretend.`)))); }
  else if (kit.placed !== "Ended") e.top.replaceChildren(h("section", { class: "panel" }, h("p", { class: "leader" }, `${some(on.length)} working now, ${wait} waiting`),
    h("p", {}, `${on.some((b) => made(b) === null) ? "Loading the live prices…" : `${on.filter((b) => made(b) > 0).length} of ${on.length} are in profit now, after fees.`}${loading ? " Still checking more coins…" : ""}`),
    tuck("bids-help", "What the words mean", h("p", {}, "Working: the app is already in. Waiting: the bid is placed, but the price has not come down to it yet."), h("p", { class: "small muted" }, "Press a coin to see its chart. All bids are pretend. The number in profit is not a win rate, because finished bids are under History."), h("p", { class: "small muted" }, tapped))));
  if (tools && !trying() && kit.placed !== "Ended") { paintScores(bids.filter((b) => b.state !== "Ended"), loading); }
  if (tools) { e.list.hidden = flat; e.flat.hidden = !flat; }
  (flat ? (make, none) => putList(e.flat, list, make, none, (b) => b.s === kit.open && (b.state !== "Ended" || kit.bidOpen === `${b.s}|${b.t}`)) : tools ? (make, none) => putGroups(e.list, groups, shown, make, none) : (make, none) => putList(e.list, list, make, none))((b) => {
    const m = made(b), cells = [tools ? nameCell(b.s, b.p) : h("span", { class: "coin-name" }, h("span", { class: "sym" }, b.s), h("span", { class: "small num muted", "data-p": b.s }, price(b.p))), h("span", { class: [b.entry, b.target, b.stop].some((v) => price(v).length > 10) ? "bid-cells long" : "bid-cells" }, h("span", {}, h("strong", { class: b.way > 0 ? "up" : "down" }, b.way > 0 ? "▲ Long" : "▼ Short"), h("span", { class: "small muted" }, tools ? mainSetup(b) : `${b.from}, ${b.frame}`), h("span", { class: "bid-marks" }, tools && h("span", { class: b.passed ? "badge green" : "badge practice" }, b.passed ? "Signal" : trying() ? "Not proven" : "Practice"), isNew(b) && h("span", { class: "badge new-bid" }, "New"))),
      (b.exit ? [["Bid", b.entry], ["Closed at", b.exit], ["Take profit", b.target]] : [[b.closes ? "Planned bid" : "Bid", b.entry], b.half && !b.halved ? ["Take half", b.half, b.target] : [b.half ? "Take the rest" : "Take profit", b.target], [b.halved && b.stop !== b.bid?.stop0 && b.bid?.stop0 !== undefined ? "Give up, moved" : "Give up", b.stop]]).map(([k, v, rest]) => h("span", { class: "bid-num" }, h("span", { class: "small muted" }, k), h("span", { class: "num" }, price(v)), rest && h("span", { class: "small muted" }, `Rest at ${price(rest)}`))),
        tools && h("span", { class: "bid-why small muted" }, `Why: ${whyBid(b)}`), tools && b.state === "Ended" && b.made <= 0 && h("span", { class: "bid-why small" }, lossWords(b, b.s, b.frame)[0])), tools && bidChart(b),
      h("span", { class: "coin-side small" }, b.state === "Ended" ? [m === undefined ? h("strong", { class: "muted" }, "Not bought") : h("strong", { class: `num ${m > 0 ? "up" : "down"}` }, `${m > 0 ? "Win" : "Loss"} ${share(m)}`), m !== undefined && h("span", {}, endOf(b)), h("span", { class: "muted" }, when(b.at))] : b.state === "Waiting" ? [h("strong", {}, b.closes ? "Planned" : "Waiting"), h("span", { class: "num muted" }, `${plain1(Math.abs(off(b)))} ${b.entry < b.p ? "lower" : "higher"}`), b.closes ? h("span", { class: "muted" }, `Will be placed ${clock(b.closes)}`) : [tools && h("span", { class: "muted" }, `Placed ${when(b.bid.placed)}`), b.ends && h("span", { class: "muted" }, `Until ${clock(b.ends)}`)]] : [h("strong", { class: `num ${m > 0 ? "up" : m < 0 ? "down" : ""}` }, m === null ? "–" : share(m)), tools && h("span", { class: "muted" }, `Placed ${when(b.bid.placed)}`), h("span", { class: "muted" }, tools ? `In since ${when(b.bid.bought)}` : when(b.at))])];
    return b.go ? h("li", {}, h("button", { type: "button", class: "coin-row", "data-coin": `${b.from}|${b.s}|${b.frame}`, onclick: b.go }, cells)) : b.state === "Ended" ? pastItem(b, ...cells) : coinItem(b.s, kit.frame, String(b.at), ...cells);
  }, loading ? loadingText() : trying() && bidWay() > 0 ? "The setups of Try-out are short only, so there is no long bid here. Choose “Both” or “Short”." : tools && bidWay() ? `No ${waySaid()}bid like this on ${frameName(kit.frame)} here. ${againstBtc()}Choose “Both” to see the other direction too.` : tools && kit.bidPicks.length ? `No bid from ${kit.bidPicks.length === 1 ? "this strategy" : "these strategies"} on ${frameName(kit.frame)} here. Choose “All strategies” to see the rest.` : kit.placed === "Ended" ? tools && kit.proof === "yes" ? `No finished signal on ${frameName(kit.frame)} yet. To see the practice bids, press “All”.` : "No finished bid like this yet." : tools && kit.proof === "yes" ? `No signal on ${frameName(kit.frame)} now. Waiting is better than a weak bid. To see the other bids, press “All”.` : "No coin has a bid like this now. The app waits for a setup that passes its checks.");
  if (!tools) follow("tools"); // Live prices for the coins of this list.
}
