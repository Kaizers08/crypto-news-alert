"use strict";
/* Where a setup is on the chart: its lines, its candle and its name. Used by the small chart of every setup bid and by the large chart. */
const setupLooks = new Map();
/* x: kitLines of the candles. i: the candle of the setup. Returns lines as lists of [time, price], and the candle. Shorts are kept upside down, so way turns them back. */
function setupLook(s, frame, x, way, id, i, bars) {
  const key = [s, frame, bars[i][0], id, way].join("|");
  if (setupLooks.has(key)) return setupLooks.get(key);
  const w = x[way], out = [], from = Math.max(0, i - 45), seg = (a, v, b, u) => out.push([[bars[a][0], way * v], [bars[b][0], way * u]]);
  const curve = { bounce: w.m, pullback: w.m, reversal: w.m, ema13: w.s, ema20: w.e20, ema50: w.e50, ma200: w.l, supertrend: w.st }[id];
  if (curve) out.push(bars.slice(from, i + 1).map((b, n) => [b[0], way * curve[from + n]]).filter((p) => !Number.isNaN(p[1])));
  else if (id === "level" || id === "retest") { const l = levelTurns(w.marks, i).get(id); if (l) for (const v of l.slice(0, 2)) seg(Math.max(l[2], i - 90), v, i, v); }
  else if (id === "momentum") { const top = Math.max(...w.high.slice(i - 20, i)); seg(i - 20, top, i, top); }
  else if (id === "breakout") { let roof = Math.max(...w.close.slice(i - 4, i)); for (let j = i - 5; j > i - 51; j--) { if (w.high[j] >= roof && w.high[j] > Math.max(w.high[j - 2], w.high[j - 1], w.high[j + 1], w.high[j + 2])) { seg(j, w.high[j], i, w.high[j]); break; } roof = Math.max(roof, w.close[j]); } }
  else if (id === "sweep" || id === "fvg") { let floor = w.low[i - 1]; for (let j = i - 2; j > i - 51; j--) { if (w.low[j] < floor && j <= i - 3 && swingLow(w.low, j)) { seg(j, w.low[j], i, w.low[j]); break; } floor = Math.min(floor, w.low[j]); } }
  else if (id === "divergence") { const p = i - 2; for (let j = p - 5; j > p - 41; j--) if (swingLow(w.low, j)) { seg(j, w.low[j], p, w.low[p]); break; } }
  else { const l = shapesAt(w.marks, i).filter((f) => f.id === id), f = l.find((v) => v.hit) || l[0]; if (f) for (const [a, v, b, u] of f.lines) seg(a, v, b, u); }
  const look = { id, way, t: bars[i][0], lines: out, from: Math.min(bars[Math.max(0, i - 25)][0], ...out.map((l) => l[0]?.[0] ?? Infinity)), name: setupName(id, way) };
  if (setupLooks.size > 4000) setupLooks.clear();
  setupLooks.set(key, look);
  return look;
}
/* The look of a bid, also of one that is only planned. The setup that passed our test comes first. */
function lookOf(s, frame, b) {
  const r = coinKit(s, frame), id = proven(frame, b.ids, b.way, s)[0] || b.ids[0], made = b.i !== undefined && setupBids(s, frame);
  if (b.i !== undefined) return made?.x && r.bars[b.i]?.[0] === b.t ? setupLook(s, frame, made.x, b.way, id, b.i, r.bars) : null;
  return setupLook(s, frame, r.sidesX, b.way, id, r.bars.length - 1, r.bars);
}
/* The small chart in the list: the candles, the setup and the bid. Everything on it is also in words beside it. */
function bidChart(b) {
  const look = lookOf(b.s, b.frame, b.bid);
  return look && miniChart(b, look);
}
/* notes: numbers on it, { n, t, v, side }. */
function miniChart(b, look, notes = []) {
  const all = barsNow(b.s, b.frame), W = 380, H = 190, R = Math.max(94, 12 + (5 + price(b.entry).length) * 6.7), T = 16, B = 16, size = KIT_FRAMES[b.frame];
  const over = b.bid.endT, bars = all.filter((q) => q[0] >= Math.max(look.from - 3 * size, look.t - 100 * size) && (!over || q[0] <= over + 5 * size)).slice(over ? 0 : -130), t0 = bars[0][0] - size, t1 = Math.max(bars.at(-1)[0], look.t + 8 * size) + size;
  const half = b.half && !b.halved && b.half, seen = [b.entry, b.target, b.stop, ...bars.flatMap((q) => [q[1], q[2]])], lo = Math.min(...seen), hi = Math.max(...seen), f1 = (v) => v.toFixed(1), x = (t) => ((t - t0) / (t1 - t0)) * (W - R), y = (v) => T + ((hi - v) / (hi - lo || 1)) * (H - T - B);
  const w = Math.max(1, ((W - R) / ((t1 - t0) / size)) * 0.65), draw = (up) => bars.filter((q) => (q[3] >= (q[4] ?? q[3])) === up).map((q) => { const X = x(q[0]), a = y(Math.max(q[3], q[4])), c = Math.max(a + 1, y(Math.min(q[3], q[4]))); return `M${f1(X)},${f1(y(q[1]))}V${f1(y(q[2]))}M${f1(X - w / 2)},${f1(a)}h${f1(w)}V${f1(c)}h${f1(-w)}z`; }).join("");
  const X = x(look.t), end = over ? x(over) : W - R, at = bars.find((q) => q[0] === look.t), spot = at ? (b.way > 0 ? y(at[2]) + 13 : y(at[1]) - 6) : T, names = [];
  for (const [text, v, tone] of [["Take profit", b.target, "good"], ...(half ? [["Take half", half, "good"]] : []), [`${b.state === "Ended" || b.state === "Working" ? "In" : b.way > 0 ? "Buy" : "Sell"} ${price(b.entry)}`, b.entry, "entry"], ["Give up", b.stop, "bad"]].sort((m, n) => n[1] - m[1])) names.push([text, Math.max(y(v) + 4, names.length ? names.at(-1)[1] + 13 : 10), tone, v]);
  const zone = (v, tone) => h("rect", { class: `mini-zone ${tone}`, x: f1(X), y: f1(Math.min(y(b.entry), y(v))), width: f1(Math.max(2, end - X)), height: f1(Math.abs(y(v) - y(b.entry))) });
  return h("svg", { class: "bid-chart", viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" }, zone(b.target, "good"), zone(b.stop, "bad"),
    h("rect", { class: "mini-spot", x: f1(X - Math.max(4, w)), y: T, width: f1(Math.max(8, 2 * w)), height: H - T - B }),
    h("path", { class: "mini-candle good", d: draw(true) }), h("path", { class: "mini-candle bad", d: draw(false) }),
    names.map(([, , tone, v]) => h("line", { class: `mini-level ${tone}`, x1: f1(tone === "entry" ? X : X), x2: W - R + 4, y1: f1(y(v)), y2: f1(y(v)) })),
    look.lines.map((l) => h("path", { class: "setup-line", d: `M${l.map(([t, v]) => `${f1(x(t))},${f1(y(v))}`).join("L")}` })),
    b.exit && h("circle", { class: `mini-end ${b.made > 0 ? "good" : "bad"}`, cx: f1(x(over)), cy: f1(y(b.exit)), r: 4 }),
    h("text", { class: "setup-name", x: f1(Math.max(4 + look.name.length * 3.3, Math.min(W - R - look.name.length * 3.3, X))), y: f1(Math.max(11, Math.min(H - 4, spot))), "text-anchor": "middle" }, look.name),
    names.map(([text, Y, tone]) => h("text", { class: `mini-name ${tone}`, x: W - R + 8, y: f1(Math.min(H - 3, Y)) }, text)),
    notes.map((q) => { const cx = Math.max(7, Math.min(W - R - 7, x(q.t))), cy = Math.max(7, Math.min(H - 7, y(q.v) + (q.side || 0) * 12)); return h("g", { class: "step-dot" }, h("circle", { cx: f1(cx), cy: f1(cy), r: 6.5 }), h("text", { x: f1(cx), y: f1(cy + 3), "text-anchor": "middle" }, q.n)); }));
}
