"use strict";
/* RSI divergence, the usual rule: the RSI (14) turns with 5 candles on both sides, and the turn before it is at most 60 candles back.
   Bullish: the price made a lower low while the RSI made a higher low. Bearish: the price made a higher high while the RSI made a lower high.
   A turn is known only 5 candles later, so the divergence starts to count there and never looks ahead. */
const RSI_SIDE = 5, RSI_FAR = 61, RSI_LASTS = 14;
/* Two periods, the older one first: [cases, share that won, average after fees]. Entered when it was confirmed, target and stop 2 ATR, 24 candles, on 61 large coins.
   We tried 1,509 rules on 7 timeframes: regular and hidden, six ways to find the turns, and with RSI under 30, the trend, Bitcoin or a turn of the price as confirmation. None made money clearly in both periods. */
const RSI_TESTS = {"5m":{"1":[[17347,0.471,-0.0017],[8334,0.479,-0.0018]],"-1":[[18168,0.464,-0.0018],[7201,0.472,-0.0018]]},"15m":{"1":[[19028,0.472,-0.0024],[8020,0.45,-0.0026]],"-1":[[17607,0.485,-0.0019],[7524,0.486,-0.0019]]},"30m":{"1":[[9733,0.475,-0.0024],[3911,0.469,-0.0025]],"-1":[[8817,0.484,-0.0022],[3608,0.496,-0.0022]]},"1h":{"1":[[7943,0.486,-0.002],[7885,0.482,-0.0019]],"-1":[[8399,0.495,-0.002],[7160,0.52,-0.0009]]},"2h":{"1":[[3628,0.512,0.0017],[3741,0.504,-0.0007]],"-1":[[4085,0.5,-0.0026],[3367,0.542,0.0014]]},"4h":{"1":[[1712,0.48,-0.0031],[1749,0.457,-0.0056]],"-1":[[1923,0.514,-0.0005],[1505,0.497,-0.0021]]},"1d":{"1":[[237,0.523,0.0097],[325,0.4,-0.0369]],"-1":[[263,0.536,0.0101],[225,0.498,-0.0011]]}};
/* Every divergence on these candles: { way, a, b }, where a and b are the candles of the two turns. */
function rsiDivergences(bars, line) {
  const out = [];
  for (const way of [1, -1]) {
    const far = (i) => (way > 0 ? bars[i][2] : -bars[i][1]);
    let a = -1;
    for (let b = 20; b < bars.length - RSI_SIDE; b++) { // The first RSI values are not steady yet.
      let turn = true;
      for (let j = 1; j <= RSI_SIDE && turn; j++) turn = way * line[b] < way * line[b - j] && way * line[b] < way * line[b + j];
      if (!turn) continue;
      if (a >= 0 && b - a <= RSI_FAR && far(b) < far(a) && way * line[b] > way * line[a]) out.push({ way, a, b });
      a = b;
    }
  }
  return out.sort((p, q) => p.b - q.b);
}
/* The side at every candle. It ends after 14 candles, or as soon as the price goes past the turn. */
function rsiSides(bars, line) {
  const starts = new Map(rsiDivergences(bars, line).map((d) => [d.b + RSI_SIDE, d])), out = [];
  let now = null;
  for (let i = 0; i < bars.length; i++) {
    now = starts.get(i) || now;
    if (now && (i - now.b - RSI_SIDE >= RSI_LASTS || (now.way > 0 ? bars[i][2] < bars[now.b][2] : bars[i][1] > bars[now.b][1]))) now = null;
    out.push(now ? now.way : 0);
  }
  return out;
}
/* What chart() draws: the RSI under the candles, and a line between the two turns on both. */
function rsiPane(bars, open) {
  const line = rsiLine(bars.map((b) => b[3]));
  return { line: bars.map((b, i) => [b[0], line[i]]).slice(14), marks: rsiDivergences(bars, line).map(({ way, a, b }) => ({ way, from: bars[a][0], to: bars[b][0], price: way > 0 ? [bars[a][2], bars[b][2]] : [bars[a][1], bars[b][1]], rsi: [line[a], line[b]], forming: open && b + RSI_SIDE === bars.length - 1 })) };
}
const rsiColor = (way) => (way > 0 ? "var(--pos)" : "var(--neg)");
function paneShapes({ line, marks }, { x, L, X1, t0, t1, top, bottom, id }) {
  const a = Math.max(0, line.findIndex((p) => p[0] >= t0) - 1), z = line.findIndex((p) => p[0] > t1), seen = line.slice(a, z < 0 ? undefined : z + 1), last = line.at(-1)[1], lo = Math.min(25, last - 4, ...seen.map((p) => p[1] - 4)), hi = Math.max(75, last + 4, ...seen.map((p) => p[1] + 4)), y = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top), near = (v) => Math.abs(y(v) - y(last)) < 17;
  return [h("line", { x1: L, x2: X1, y1: top - 6, y2: top - 6, stroke: "var(--axis)" }), h("rect", { x: L, y: y(70), width: X1 - L, height: y(30) - y(70), fill: "var(--ink)", "fill-opacity": 0.04 }),
    ...[70, 30].flatMap((v) => [h("line", { x1: L, x2: X1, y1: y(v), y2: y(v), stroke: "var(--ink-2)", "stroke-opacity": 0.5, "stroke-dasharray": "3 4" }), !near(v) && h("text", { x: X1 + 8, y: y(v) + 4 }, String(v))].filter(Boolean)),
    h("g", { "clip-path": `url(#${id}r)` }, h("path", { d: `M${seen.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("L")}`, fill: "none", stroke: "var(--ink-2)", "stroke-width": 1.5, "stroke-linejoin": "round" }),
      marks.filter((m) => m.to >= t0 && m.from <= t1).map((m) => [divergenceLine(m, x, y, m.rsi), h("text", { class: "zone-name", x: x(m.to), y: m.way > 0 ? Math.min(bottom - 3, y(m.rsi[1]) + 16) : Math.max(top + 9, y(m.rsi[1]) - 8), "text-anchor": "middle" }, `${m.way > 0 ? "Bullish" : "Bearish"}${m.forming ? ", forming" : ""}`)])),
    h("text", { class: "zone-name", x: L + 6, y: top + 9 }, "RSI 14"),
    h("rect", { x: X1 + 4, y: y(last) - 10, width: 34, height: 20, rx: 4, fill: "var(--surface)", stroke: "var(--ink-2)", "stroke-width": 1.5 }), h("text", { class: "value", x: X1 + 11, y: y(last) + 4 }, last.toFixed(0))];
}
const divergenceLine = (m, x, y, [a, b]) => h("g", {}, h("line", { x1: x(m.from), y1: y(a), x2: x(m.to), y2: y(b), stroke: rsiColor(m.way), "stroke-width": 2, "stroke-linecap": "round", "stroke-dasharray": m.forming ? "4 5" : null }), [[m.from, a], [m.to, b]].map(([t, v]) => h("circle", { cx: x(t), cy: y(v), r: 3, fill: rsiColor(m.way) })));
/* Its past result on this timeframe, in words. */
function rsiTest(frame) {
  const t = RSI_TESTS[frame], name = frameName(frame);
  if (!t) return `RSI divergence is not tested on ${name}.`;
  const say = ([, won, avg]) => `${whole(won)} won, ${pct(avg, 2)} each`;
  return `RSI divergence on ${name} in our test, after fees. Bullish: ${say(t[1][0])}, and later ${say(t[1][1])}. Bearish: ${say(t[-1][0])}, and later ${say(t[-1][1])}. It did not pass, so use it to confirm a trade, not to start one.`;
}
