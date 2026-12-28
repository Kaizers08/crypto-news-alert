"use strict";
/* ---- Range play ---- The Range Deviation idea: the price leaves a range, fails, and comes back inside. Rules of our test, on 4h candles. */
const RANGE_PLAY = { look: 80, sweep: 0.1, back: 20, wait: 24 };
/* rtrend: enter when the price breaks back, with the trend only. rpost: wait for the retest of the broken high, in both directions. */
function findRanges(v, put) {
  const { h, l, c, atr, done } = v, N = RANGE_PLAY.look, tops = [], lows = [], small = [], last = new Int32Array(v.n).fill(-1);
  for (let p = 3; p <= done - 2; p++) if (h[p] >= h[p - 1] && h[p] >= h[p - 2] && h[p] > h[p + 1] && h[p] > h[p + 2]) small.push(p);
  for (let p = 3; p <= done - 3; p++) {
    if (h[p] >= h[p - 1] && h[p] >= h[p - 2] && h[p] >= h[p - 3] && h[p] > h[p + 1] && h[p] > h[p + 2] && h[p] > h[p + 3]) tops.push(p);
    if (l[p] <= l[p - 1] && l[p] <= l[p - 2] && l[p] <= l[p - 3] && l[p] < l[p + 1] && l[p] < l[p + 2] && l[p] < l[p + 3]) lows.push(p);
  }
  for (let i = 0, j = 0; i < v.n; i++) { while (j < small.length && small[j] + 2 <= i) j++; last[i] = j ? small[j - 1] : -1; }
  const touches = (list, i, fits) => { const out = []; for (const p of list) if (p >= i - N && p + 3 < i && fits(p) && (!out.length || p - out.at(-1) >= N / 8)) out.push(p); return out; };
  for (let i = 205, free = 0; i <= done; i++) {
    if (i < free) continue;
    const a = atr[i - 1], low = leastIn(l, i - N, i), high = mostIn(h, i - N, i), size = high - low;
    if (!(l[i] < low - RANGE_PLAY.sweep * a) || size > Math.sqrt(N) * a || size < 3 * a) continue;
    const top = touches(tops, i, (p) => h[p] >= high - 0.2 * size), floor = touches(lows, i, (p) => l[p] <= low + 0.2 * size);
    if (top.length < 2 || floor.length < 2) continue;
    let deep = l[i], at = i, k = i, roof = null;
    for (; k <= done && k <= i + RANGE_PLAY.back; k++) {
      if (l[k] < deep) { deep = l[k]; at = k; }
      if (c[k] < low - 0.5 * size) break;
      const p = last[at];
      if (p >= 0 && k > at && c[k] > h[p] && c[k] > low) { roof = p; break; }
    }
    const stop = deep - 0.1 * a, base = { stop, target: high, hold: N }, look = { from: i - N, low, high, sweep: at, deep };
    if (roof === null) {
      free = k + 1;
      const p = last[at];
      if (k > done && k <= i + RANGE_PLAY.back && p >= 0) { const entry = Math.max(h[p], low); for (const id of v.trend(done) ? ["rtrend", "rpost"] : ["rpost"]) put(id, { ...base, sig: i, j: -1, entry, forming: true, look: { ...look, roof: p } }); }
      continue;
    }
    free = k + 1;
    if (h[k] >= high) continue;
    look.roof = roof; look.back = k;
    if (v.trend(k)) put("rtrend", { ...base, sig: k, j: k, entry: c[k], close: true, look });
    const entry = Math.min(h[roof], c[k]), until = k + RANGE_PLAY.wait;
    let j = k + 1, over = false;
    for (; j <= until && j < v.n; j++) { if (l[j] <= entry - Math.abs(entry) * PLAY_FILL) break; if (h[j] >= high) { over = true; break; } }
    if (!over && j <= until) put("rpost", { ...base, sig: k, j: j < v.n ? j : -1, entry, until, look });
  }
}
/* What the drawing shows, and the steps in words. k: the look of the bid. */
function drawRange(k, { top, low, v, say, last }) {
  const lines = k.roof >= 0 ? [{ a: k.roof, b: k.back ?? last, v: top(k.roof) }] : [], [lo, hi] = [v(k.low), v(k.high)].sort((a, b) => a - b), up = say.low === "low" ? 1 : -1;
  return { boxes: [{ a: k.from, b: k.back ?? last, lo, hi, name: "Range" }], lines, steps: [{ i: k.from + 4, v: v(k.high), side: -up, text: `The price moved inside a range, from ${price(lo)} to ${price(hi)}.` },
    { i: k.sweep, v: low(k.sweep), side: up, tag: "Sweep", text: `It went ${say.under} the range and touched ${price(v(k.deep))}. Many stops sit there.` },
    ...(k.back ? [{ i: k.back, v: top(k.back), side: -up, tag: "Break back", text: `Then a candle closed back inside, ${say.above} the last small ${say.high} at ${price(top(k.roof))}. The move out of the range failed.` }] : k.roof >= 0 ? [{ i: k.roof, v: top(k.roof), side: -up, text: `Not ready yet. A candle must first close ${say.above} ${price(top(k.roof))}, and back inside the range.` }] : [])] };
}
/* tests: [bids, share that won, average after fees and funding]. First the period to September 2024, then the later one. The 61 large coins. */
const RANGE_TAB = { finders: [findRanges], forming: true,
  about: "4h candles, large coins only. The bid gives up a little past the sweep, and takes profit at the other side of the range. Forming: the range was swept, but the price has not broken back yet.",
  verdict: "With the trend won more often and made money in both periods, but it has few bids, so this can still be luck. As in the post lost or made nothing.",
  setups: { rtrend: { name: "With the trend", why: "the price swept the bottom of its range and closed back inside, in an uptrend.", short: "the price swept the top of its range and closed back inside, in a downtrend.", draw: drawRange, tests: [[150, 0.62, 0.0165], [236, 0.619, 0.0103]] }, rpost: { name: "As in the post", why: "the price swept the bottom of its range and closed back inside. The bid waits for the retest.", short: "the price swept the top of its range and closed back inside. The bid waits for the retest.", draw: drawRange, tests: [[401, 0.424, -0.0038], [478, 0.441, 0.0002]] } },
  lessonsName: "How Range play works", lessons: [["1. Find the range", "The price turns at least twice near the same top and twice near the same bottom. The range is 80 candles long, and not too small or too large."], ["2. Wait for the sweep", "The price leaves the range for a moment. This hits the stops of other traders."], ["3. Wait for the break back", "A candle closes back inside, past the last small swing. If a candle closes far outside instead, the idea is wrong and there is no bid."], ["4. Two ways to enter", "With the trend: enter at that close, only on the right side of the MA 200. As in the post: wait until the price comes back to the broken swing, in both directions."]] };
