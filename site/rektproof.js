"use strict";
/* ---- RektProof ---- The ideas of the course as rules that can be tested, on 4h candles, and what our tests said. The words are our own. */
/* Structure breaks and the zones they leave: order blocks, breakers, and a zone that is entered after a sweep. */
function findBlocks(v, put) {
  const { o, h, l, c, atr, done, n } = v, tops = [], lows = [], filled = (j, entry) => l[j] <= entry - Math.abs(entry) * PLAY_FILL;
  for (let i = 6; i <= done; i++) {
    const p0 = i - 3, turn = (a, s) => s * a[p0] >= s * a[p0 - 1] && s * a[p0] >= s * a[p0 - 2] && s * a[p0] >= s * a[p0 - 3] && s * a[p0] > s * a[p0 + 1] && s * a[p0] > s * a[p0 + 2] && s * a[p0] > s * a[p0 + 3];
    if (turn(h, 1)) tops.push(p0);
    if (turn(l, -1)) lows.push(p0);
    const p = tops.at(-1);
    if (p === undefined || !(c[i] > h[p]) || i - p > 80 || mostIn(c, p + 1, i) > h[p]) continue; // Only the first close above the swing high.
    let q = p + 1; for (let k = p + 1; k <= i; k++) if (l[k] < l[q]) q = k;
    const old = lows.findLast((x) => x < p) ?? -1, swept = old >= 0 && l[q] < l[old], a = atr[i], stop = l[q] - 0.1 * a;
    let b = -1; for (let k = q; k > Math.max(p, q - 6); k--) if (c[k] < o[k]) { b = k; break; }
    let br = -1; if (swept) { let s = p + 1; while (s <= q && l[s] >= l[old]) s++; for (let k = s - 1; k >= p; k--) if (c[k] > o[k]) { br = k; break; } }
    const look = { top: p, low: q, break: i, block: b }, live = new Set(), trend = v.trend(i), zone = b >= 0 && h[b] < c[i];
    if (zone) live.add("ob");
    if (b >= 0 && trend) live.add("obest");
    if (b >= 0 && swept) live.add("sweepote");
    if (br >= 0 && h[br] < c[i]) live.add("breaker");
    let peak = h[i], tap = -1, tapLow = 0, watch = zone, j = i + 1;
    const plan = (id) => {
      if (id === "ob") return { entry: h[b], stop, target: peak, look };
      if (id === "breaker") return { entry: h[br], stop: Math.min(l[br], l[old]) - 0.1 * a, target: peak, look: { ...look, block: br, old } };
      const entry = peak - 0.705 * (peak - l[q]);
      return id === "obest" ? { entry, stop, target: entry + (entry - stop), look: { ...look, peak } } : { entry, stop, target: peak, look: { ...look, old, peak } };
    }, fits = (id, x) => { const risk = x.entry - x.stop, far = risk / Math.abs(x.entry); return id === "obest" ? far >= 0.04 : far >= 0.002 && x.target - x.entry >= risk; };
    for (; j <= i + 60 && j < n; j++) {
      for (const id of live) { const x = plan(id); if (filled(j, x.entry)) { live.delete(id); if (fits(id, x)) put(id, { ...x, sig: i, j }); } }
      if (watch) {
        if (tap < 0) { if (l[j] <= h[b]) { tap = j; tapLow = l[j]; } }
        else if (j - tap < 4) tapLow = Math.min(tapLow, l[j]);
        else if (j <= done && l[j] < tapLow && l[j] > stop && c[j] > tapLow) { watch = false; const x = { entry: c[j], stop: l[j] - 0.1 * a, target: peak }; if (fits("tap", x)) put("tap", { ...x, sig: j, j, close: true, look: { ...look, tap, sweep: j } }); }
        else if (l[j] <= stop) watch = false;
      }
      if (l[j] <= stop) { live.clear(); break; }
      peak = Math.max(peak, h[j]);
    }
    if (j >= n && j <= i + 60) for (const id of live) { const x = plan(id); if (fits(id, x)) put(id, { ...x, sig: i, j: -1, until: i + 60 }); }
  }
}
/* A gap of three candles, with the trend. The bid is at the top of the gap. */
function findGaps(v, put) {
  const { h, l, atr, done, n } = v;
  for (let i = 206; i <= done; i++) {
    const size = l[i] - h[i - 2];
    if (size < 0.5 * atr[i] || !v.trend(i)) continue;
    const entry = l[i], stop = Math.min(l[i - 2], l[i - 3]) - 0.1 * atr[i], x = { entry, stop, target: entry + 2 * (entry - stop), sig: i, look: { gap: i } };
    if ((entry - stop) / Math.abs(entry) < 0.002) continue;
    let j = i + 1; while (j <= i + 60 && j < n && l[j] > entry - Math.abs(entry) * PLAY_FILL) j++;
    if (j <= i + 60) put("gbest", { ...x, j: j < n ? j : -1, until: i + 60 });
  }
}
/* The first two swing points are the range. One side is swept, then the structure breaks back. */
function findSwingRanges(v, put) {
  const { h, l, c, atr, done } = v; let low = -1;
  for (let i = 6; i <= done; i++) {
    const p = i - 3, turn = (a, s) => { for (let d = 1; d < 4; d++) if (s * a[p] < s * a[p - d] || s * a[p] <= s * a[p + d]) return false; return true; };
    if (turn(l, -1)) low = p;
    if (!turn(h, 1) || low < 0 || low >= p || p - low > 40 || h[p] - l[low] < 3 * atr[i]) continue;
    const size = h[p] - l[low]; let sweep = -1, deep = 0, at = -1, roof = -1;
    for (let j = i + 1; j < i + 80 && j <= done; j++) {
      if (sweep < 0) { if (h[j] > h[p]) break; if (l[j] < l[low]) { sweep = j; deep = l[j]; } }
      if (sweep < 0) continue;
      if (c[j] < l[low] - 0.5 * size || j - sweep > 30) break;
      if (l[j] < deep || j === sweep) { deep = l[j]; at = j; roof = -1; for (let k = j - 2; k > p; k--) if (h[k] > h[k - 1] && h[k] >= h[k + 1]) { roof = k; break; } }
      else if (roof >= 0 && c[j] > h[roof] && c[j] > l[low]) {
        const stop = deep - 0.1 * atr[i], risk = c[j] - stop;
        if (h[p] - c[j] >= risk && risk / Math.abs(c[j]) >= 0.002) put("rrange", { entry: c[j], stop, target: h[p], sig: j, j, close: true, look: { from: low, low: l[low], high: h[p], sweep: at, deep, roof, back: j } });
        break;
      }
    }
  }
}
/* Weeks start on Monday, 00:00 UTC, like the daily candle. */
function playWeeks(v) {
  const out = new Map();
  for (let i = 0; i <= v.done; i++) { const day = Math.floor(v.t[i] / 86400) + 3, k = Math.floor(day / 7), w = out.get(k) || out.set(k, { monday: [], rest: [] }).get(k); (day % 7 === 0 ? w.monday : w.rest).push(i); }
  return out;
}
/* Monday makes a range. Its low, or the Monday low of last week, is swept, and a candle closes back above it. */
function findWeeks(v, put) {
  const { h, l, c, atr } = v, weeks = playWeeks(v), lowOf = (w) => Math.min(...w.monday.map((i) => l[i]));
  for (const [k, w] of weeks) {
    if (w.monday.length < 6) continue;
    const high = Math.max(...w.monday.map((i) => h[i])), low = lowOf(w), before = weeks.get(k - 1);
    const back = (id, line, more) => {
      let deep = Infinity;
      for (const j of w.rest) {
        if (l[j] < line) deep = Math.min(deep, l[j]);
        if (h[j] >= high) return;
        if (deep < line && c[j] > line) { const stop = deep - 0.1 * atr[j], risk = c[j] - stop; if (high - c[j] >= risk && risk / Math.abs(c[j]) >= 0.002) put(id, { entry: c[j], stop, target: high, sig: j, j, close: true, hold: 42, look: { monday: w.monday[0], high, line, ...more, back: j } }); return; }
      }
    };
    back("monday", low, { low });
    if (before?.monday.length >= 6) { const old = lowOf(before); if (!before.rest.some((i) => l[i] < old)) back("po3", old, { low, old: before.monday[0] }); }
  }
}
const REKT_FINDERS = [findBlocks, findGaps, findSwingRanges, findWeeks];
/* What the drawing shows, and the steps in words. */
const rektLow = (k, { top, low, say }) => { const up = say.low === "low" ? 1 : -1; return [{ i: k.low, v: low(k.low), side: up, tag: k.old >= 0 ? "Sweep" : `Swing ${say.low}`, text: `The price made a ${say.low} at ${price(low(k.low))}${k.old >= 0 ? `. It swept the older ${say.low} at ${price(low(k.old))}` : ""}.` }, { i: k.break, v: top(k.break), side: -up, tag: "Structure break", text: `Then a candle closed ${say.above} the last swing ${say.high} at ${price(top(k.top))}. The structure changed.` }]; };
function drawBlock(k, t) {
  const [lo, hi] = k.block >= 0 ? [t.top(k.block), t.low(k.block)].sort((a, b) => a - b) : [];
  return { boxes: [{ a: k.block, b: t.last, lo, hi, name: t.b.id === "breaker" ? "Breaker" : "Order block" }], lines: [{ a: k.top, b: k.break, v: t.top(k.top) }, ...(k.old >= 0 ? [{ a: k.old, b: k.low, v: t.low(k.old) }] : [])],
    steps: [...rektLow(k, t), { i: k.block, v: t.b.way > 0 ? hi : lo, side: -t.b.way, left: true, text: k.peak !== undefined ? `The box is the last candle before the move. The bid is at 0.705 of the way back${t.b.id === "obest" ? ", and only when the stop is 4% or more away" : ""}.` : k.sweep ? "The price touched the box, came back later, and swept the first touch." : t.b.id === "breaker" ? "The box is the old zone that the sweep broke. It can work from the other side now, so the bid waits at its edge.": "The box is the zone where the move began. The bid waits at its edge." }] };
}
function drawGap(k, { top, low, say, last }) {
  const i = k.gap, [lo, hi] = [top(i - 2), low(i)].sort((a, b) => a - b);
  return { boxes: [{ a: i - 2, b: last, lo, hi, name: "Fair value gap" }], lines: [], steps: [{ i: i - 1, v: top(i - 1), side: say.low === "low" ? -1 : 1, text: `The price moved so fast that it left a gap, from ${price(lo)} to ${price(hi)}.` }] };
}
function drawMonday(k, { v, low, say }) {
  const [lo, hi] = [v(k.low), v(k.high)].sort((a, b) => a - b), up = say.low === "low" ? 1 : -1;
  return { boxes: [{ a: k.monday, b: k.monday + 5, lo, hi, name: "Monday" }], lines: [{ a: k.old ?? k.monday, b: k.back, v: v(k.line) }], steps: [{ i: k.monday + 2, v: v(k.high), side: -up, text: `Monday moved between ${price(lo)} and ${price(hi)}.` }, { i: k.back, v: low(k.back), side: up, tag: "Sweep and close back", text: `The price swept ${k.old === undefined ? "Monday's" : "last week's Monday"} ${say.low} at ${price(v(k.line))}, and a candle closed back ${say.above} it.` }] };
}
/* The daily profile: at which price did yesterday spend the most hours? The value area holds 69% of that time. bars: the 1h candles of one day. */
function dayProfile(bars) {
  const lo = Math.min(...bars.map((b) => b[2])), hi = Math.max(...bars.map((b) => b[1])), N = 40, u = (hi - lo) / N, v = new Float64Array(N); let all = 0, best = 0;
  if (!(u > 0)) return null;
  for (const b of bars) for (let k = Math.floor((b[2] - lo) / u); k <= Math.min(N - 1, Math.floor((b[1] - lo) / u)); k++) { v[k]++; all++; }
  for (let k = 0; k < N; k++) if (v[k] > v[best]) best = k;
  let a = best, z = best, sum = v[best];
  while (sum < 0.69 * all) { if (z + 1 < N && (a === 0 || v[z + 1] >= v[a - 1])) sum += v[++z]; else if (a > 0) sum += v[--a]; else break; }
  return { poc: lo + (best + 0.5) * u, low: lo + a * u, high: lo + (z + 1) * u };
}
/* Lines to look at: the last full Monday, and yesterday's profile. */
function rektMap(s) {
  const now = Math.floor(Date.now() / 86400000), four = kit.data.get(`${PLAY_FRAME}|${s}`)?.bars || [], hour = kit.data.get(`1h|${s}`)?.bars || [], day = (l, d) => l.filter((b) => Math.floor(b[0] / 86400) === d);
  let m = now - ((now + 3) % 7); if (m === now) m -= 7;
  const monday = day(four, m), last = day(hour, now - 1), p = last.length === 24 ? dayProfile(last) : null;
  return [...(monday.length === 6 ? [{ name: "Monday high", v: Math.max(...monday.map((b) => b[1])) }, { name: "Monday low", v: Math.min(...monday.map((b) => b[2])) }] : []), ...(p ? [{ name: "Yesterday POC", v: p.poc }, { name: "Value area high", v: p.high }, { name: "Value area low", v: p.low }] : [])];
}
/* tests: [bids, share that won, average after fees and funding]. First the period to September 2024, then the later one. The 61 large coins. */
const REKT_TAB = { finders: REKT_FINDERS, map: rektMap, load: async (s) => { await readKit("1h", [s], 99); if (playing()) refreshPlay(s); },
  about: "4h candles, large coins only. A bid is placed by the app when the setup is there, and closes at take profit, give up, or when its time is over.",
  verdict: "No setup of this course made a clear profit in both periods. We also trained 410 versions of the order block and the fair value gap, and none of them passed. They did about as well as entering at a random time in the same trend.",
  setups: {
    obest: { name: "Order block, wide stop", why: "the structure broke up in an uptrend. The bid is 70.5% of the way back into the move.", short: "the structure broke down in a downtrend. The bid is 70.5% of the way back into the move.", draw: drawBlock, tests: [[3541, 0.519, 0.003], [2816, 0.524, 0.002]] }, gbest: { name: "Fair value gap", why: "the price jumped and left a gap in an uptrend. The bid is at the top of the gap.", short: "the price dropped and left a gap in a downtrend. The bid is at the bottom of the gap.", draw: drawGap, tests: [[5475, 0.396, 0.0065], [5016, 0.348, -0.0001]] },
    ob: { name: "Order block, edge", why: "the structure broke up. The bid is at the edge of the last red candle before the move.", short: "the structure broke down. The bid is at the edge of the last green candle before the move.", draw: drawBlock, tests: [[9607, 0.284, -0.0028], [9167, 0.28, -0.004]] }, sweepote: { name: "Sweep, then 0.705", why: "an old low was swept before the structure broke up.", short: "an old high was swept before the structure broke down.", draw: drawBlock, tests: [[3233, 0.29, -0.0052], [3151, 0.297, -0.0037]] },
    breaker: { name: "Breaker", why: "a zone was broken by a sweep, and then the structure broke up. That zone may hold the price now.", short: "a zone was broken by a sweep, and then the structure broke down. That zone may stop the price now.", draw: drawBlock, tests: [[1328, 0.31, -0.005], [1246, 0.324, -0.0025]] }, rrange: { name: "Range and sweep", why: "the low of the range was swept, and the structure broke back up.", short: "the high of the range was swept, and the structure broke back down.", draw: drawRange, tests: [[885, 0.375, -0.0056], [902, 0.408, 0.0008]] },
    tap: { name: "Zone after a sweep", why: "the first touch of the zone was swept, and a candle closed back above it.", short: "the first touch of the zone was swept, and a candle closed back below it.", draw: drawBlock, tests: [[3695, 0.188, -0.0051], [3543, 0.183, -0.0042]] }, monday: { name: "Monday range", why: "the low of Monday was swept, and a candle closed back above it.", short: "the high of Monday was swept, and a candle closed back below it.", draw: drawMonday, tests: [[4694, 0.255, -0.0062], [4692, 0.29, 0.0006]] }, po3: { name: "Power of 3", why: "the Monday low of last week was swept, and a candle closed back above it.", short: "the Monday high of last week was swept, and a candle closed back below it.", draw: drawMonday, tests: [[608, 0.262, -0.0025], [497, 0.27, -0.0029]] } },
  lessonsName: "The ideas in short", lessons: [["Structure", "In an uptrend the highs and lows go up. When a candle closes past the last swing, the structure changed."], ["Order block", "The last opposite candle before a strong move. The idea is that large traders still have orders there, so the price may turn when it comes back."],
    ["0.705", "A price that is 70.5% of the way back into the move. Entering there gives a smaller stop than entering at the edge."], ["Sweep", "The price goes a little past an old high or low, hits the stops there, and turns."], ["Breaker", "An order block that failed. After the structure changes, the same zone can work from the other side."],
    ["Fair value gap", "A move so fast that the first and third candle do not touch. The price often comes back to this gap. Our bid waits at its near edge."], ["Range", "A sweep of one side and a close back inside often aims for the other side."], ["Zone after a sweep", "Do not enter at the first touch of a zone. Wait until that touch is swept, and a candle closes back."],
    ["Monday range", "The high and low of Monday are the borders of the week. In our test, when one side was taken on Tuesday or Wednesday, the other side was taken in the same week 48% of the time. That is close to a coin flip."],
    ["Profile, POC and value area", "The POC is the price where the day spent the most time. The value area holds 69% of that time. In our test, the next day touched the POC 68% of the time. That does not say which way to trade."], ["Power of 3", "First a quiet range, then a false move that sweeps an old low or high, then the real move."]] };
