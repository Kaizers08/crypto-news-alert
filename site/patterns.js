"use strict";
/* Trendline patterns, and support and resistance. The same rules as tools/patterns.py, which tests them on past candles.
   A swing high is higher than the 3 candles on each side. It is used only after those have closed, so nothing is read from later candles.
   Everything is written for the long side. The same candles upside down give the short side. */
const PATTERN_IDS = ["double", "shoulders", "flag", "pennant", "triangle", "coil", "wedge", "box", "channel", "tbreak", "tline", "level", "retest"], LINE_FAR = 120, LINE_FRESH = 60;
/* How many values of a sorted list are at most x. */
function countTo(list, x) { let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1; if (list[m] <= x) a = m + 1; else b = m; } return a; }
/* The highest or lowest value from a up to, but not including, b. */
function mostIn(v, a, b) { let m = -Infinity; for (let j = a; j < b; j++) if (v[j] > m) m = v[j]; return m; }
function leastIn(v, a, b) { let m = Infinity; for (let j = a; j < b; j++) if (v[j] < m) m = v[j]; return m; }
/* The swing highs of one side, and the lines that can be drawn over them. */
function topsOf(high, low, close, atr) {
  const at = [], ends = new Map(), sets = new Map();
  for (let p = 3; p < high.length - 3; p++) if (high[p] > mostIn(high, p - 3, p) && high[p] >= mostIn(high, p + 1, p + 4)) at.push(p);
  /* The first candle that closed clearly above the line through swing highs p and q. */
  const end = (p, q) => {
    const key = p * 100000 + q;
    if (!ends.has(key)) {
      const slope = (high[q] - high[p]) / (q - p), room = atr[q] / 4, n = Math.min(close.length, p + LINE_FAR + 2);
      let j = p + 1;
      while (j < n && close[j] <= high[p] + slope * (j - p) + room) j++;
      ends.set(key, j < n ? j : Infinity);
    }
    return ends.get(key);
  };
  /* All unbroken lines over the first k swing highs, best first: most touches, then longest. */
  const lines = (k) => {
    if (!sets.has(k)) {
      const last = at[k - 1], out = [], near = at.slice(Math.max(0, k - 40), k).filter((p) => p >= last - LINE_FAR);
      near.forEach((p, a) => {
        for (const q of near.slice(a + 1)) {
          if (q - p < 10 || end(p, q) <= last + 3) continue;
          const slope = (high[q] - high[p]) / (q - p), room = atr[q] / 4;
          let count = 0, touch = q;
          for (const r of near.slice(a)) if (Math.abs(high[r] - (high[p] + slope * (r - p))) <= room) { count++; touch = Math.max(touch, r); }
          out.push([count, touch - p, p, q, slope, touch]);
        }
      });
      sets.set(k, out.sort((a, b) => b[0] - a[0] || b[1] - a[1] || a[2] - b[2] || a[3] - b[3]));
    }
    return sets.get(k);
  };
  let saved = -1, best = null;
  /* The best line over the price just before candle i: [start, its price, slope, touches, last touch]. */
  const line = (i) => {
    if (saved !== i) {
      const k = countTo(at, i - 4), o = k > 1 && lines(k).find((l) => l[2] >= i - LINE_FAR && l[5] >= i - LINE_FRESH && end(l[2], l[3]) >= i);
      best = o ? [o[2], high[o[2]], o[4], o[0], o[5]] : null; saved = i;
    }
    return best;
  };
  return { high, low, close, atr, at, line };
}
/* up: lines over the highs. down: lines under the lows, kept upside down. levels: prices where the market turned at least twice. */
function patternSides(high, low, close, atr) {
  const minus = (v) => v.map((a) => -a), up = topsOf(high, low, close, atr), down = topsOf(minus(low), minus(high), minus(close), atr);
  let saved = -1, list = [];
  const levels = (i) => {
    if (saved !== i) {
      const points = [];
      for (const [side, sign] of [[up, 1], [down, -1]]) for (const p of side.at.slice(countTo(side.at, i - 201), countTo(side.at, i - 4))) points.push([sign * side.high[p], p]);
      points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const room = atr[i - 1] / 2, out = [];
      let group = [];
      for (const point of [...points, [Infinity, 0]]) {
        if (group.length && point[0] - group[0][0] > room) {
          const times = group.map((g) => g[1]), first = Math.min(...times);
          if (group.length > 1 && Math.max(...times) - first >= 10) out.push([group[0][0], group.at(-1)[0], group.length, first]);
          group = [];
        }
        group.push(point);
      }
      list = out; saved = i;
    }
    return list;
  };
  const side = (a, b, way) => ({ up: a, down: b, way, levels, high: a.high, low: a.low, close: a.close, atr: a.atr, doubles: new Map(), heads: new Map() });
  return { "1": side(up, down, 1), "-1": side(down, up, -1) };
}
const lineAt = ([p, v, m], j) => v + m * (j - p);
/* Candle i closed higher, and is the first to close above the line. */
const crossedLine = (s, i, l, room) => s.close[i] > s.close[i - 1] && s.close[i] > lineAt(l, i) + room && s.close[i - 1] <= lineAt(l, i - 1) + room;
/* Candle i came down to a line under the price and closed higher, above it. */
const bouncedLine = (s, i, l, room) => s.low[i] <= lineAt(l, i) + room && s.close[i] > lineAt(l, i) && s.close[i] > s.close[i - 1] && s.close[i - 1] > lineAt(l, i - 1);
const drawnLine = (l, i) => [l[0], l[1], i, lineAt(l, i)];
const turnedLine = (d) => d && [d[0], -d[1], -d[2], d[3], d[4]];
/* The shape between the best line above and the best line below, and which one it is. */
function pairShape(s, i) {
  const u = s.up.line(i), d = turnedLine(s.down.line(i));
  if (!u || !d) return null;
  const start = Math.max(u[0], d[0]);
  if (i - 1 - start < 15) return null;
  const us = lineAt(u, start), ds = lineAt(d, start), ue = lineAt(u, i - 1), de = lineAt(d, i - 1), wide = us - ds, now = ue - de;
  if (wide < 2 * s.atr[i - 1] || now <= wide / 10) return null;
  const top = (ue - us) / wide, low = (de - ds) / wide;
  let kind = null;
  if (now < 0.7 * wide) {
    if (Math.abs(low) <= 0.15) return null; // A descending triangle, which belongs to the short side.
    kind = Math.abs(top) <= 0.15 && low > 0 ? "triangle" : top < 0 && low < 0 ? "wedge" : top < 0 && low > 0 ? "coil" : null;
  } else if (now <= 1.4 * wide) kind = Math.abs(top) <= 0.25 && Math.abs(low) <= 0.25 ? "box" : top * low > 0 ? "channel" : null;
  return kind && [kind, u, d];
}
/* A strong rise (the pole), then a short rest of 5 to 20 candles: [kind, upper line, lower line, pole]. */
function flagShape(s, i) {
  const { high, low } = s;
  let t = i - 21;
  for (let j = i - 20; j < i - 5; j++) if (high[j] > high[t]) t = j;
  let b = t - 10;
  for (let j = t - 9; j <= t; j++) if (low[j] < low[b]) b = j;
  const pole = high[t] - low[b];
  if (pole < 4 * s.atr[t] || mostIn(high, i - 31, i) > high[t] || leastIn(low, t + 1, i) < high[t] - pole / 2) return null;
  const n = i - 1 - t, mid = (n - 1) / 2, square = (n * (n * n - 1)) / 12;
  let ma = 0, mb = 0, a = -Infinity, c = Infinity;
  for (let k = 0; k < n; k++) { ma += (k - mid) * high[t + 1 + k]; mb += (k - mid) * low[t + 1 + k]; }
  ma /= square; mb /= square;
  if (ma > 0) return null;
  for (let k = 0; k < n; k++) { a = Math.max(a, high[t + 1 + k] - ma * k); c = Math.min(c, low[t + 1 + k] - mb * k); }
  const first = a - c, last = a + ma * (n - 1) - (c + mb * (n - 1)), kind = last < 0.7 * first && mb > 0 ? "pennant" : mb <= 0 && 0.6 * first <= last && last <= 1.5 * first ? "flag" : null;
  return kind && [kind, [t + 1, a, ma], [t + 1, c, mb], [b, low[b], t, high[t]]];
}
/* The first candle after r that closed above the neckline, and the first that went below the lowest low. */
function finishOf(s, r, neck, floor) {
  const room = s.atr[r] / 10;
  for (let j = r + 1; j < Math.min(s.close.length, r + 42); j++) {
    if (s.low[j] < floor) return [Infinity, j];
    if (s.close[j] > lineAt(neck, j) + room) return [j, Infinity];
  }
  return [Infinity, Infinity];
}
function highestAt(v, a, b) { for (let j = a + 1; j <= b; j++) if (v[j] > v[a]) a = j; return a; }
/* Two lows at about the same price, r being the second: [neckline, points, breakout, end]. */
function doubleShape(s, r) {
  if (!s.doubles.has(r)) {
    const lows = s.down.at, { low, high } = s;
    let found = null;
    for (let k = countTo(lows, r - 10) - 1; k >= 0 && lows[k] >= r - 80; k--) {
      const left = lows[k], floor = Math.min(low[left], low[r]);
      if (Math.abs(low[left] - low[r]) > s.atr[r] / 2 || leastIn(low, left, r + 1) < floor) continue;
      const n = highestAt(high, left, r);
      if (high[n] - floor >= 3 * s.atr[r] && mostIn(high, Math.max(0, left - 30), left + 1) >= high[n]) { const neck = [n, high[n], 0]; found = [neck, [left, n, r], ...finishOf(s, r, neck, floor)]; break; }
    }
    s.doubles.set(r, found);
  }
  return s.doubles.get(r);
}
/* An upside-down head and shoulders, r being the right shoulder. */
function headShape(s, r) {
  if (!s.heads.has(r)) {
    const lows = s.down.at, { low, high } = s, atr = s.atr[r];
    const lowest = (end) => { let best = null; for (const p of lows.slice(countTo(lows, end - 61), countTo(lows, end - 5))) if (best === null || low[p] < low[best]) best = p; return best; };
    const head = lowest(r), left = head === null ? null : lowest(head);
    let found = null;
    if (left !== null && low[head] < Math.min(low[left], low[r]) - atr && leastIn(low, left, r + 1) >= low[head] && (r - head) / (head - left) >= 0.4 && (r - head) / (head - left) <= 2.5) {
      const a = highestAt(high, left, head), b = highestAt(high, head, r);
      if (b > a) {
        const neck = [a, high[a], (high[b] - high[a]) / (b - a)], tall = lineAt(neck, head) - low[head];
        if (tall >= 3 * atr && Math.abs(low[left] - low[r]) <= 0.35 * tall && mostIn(high, Math.max(0, left - 30), left + 1) >= lineAt(neck, left)) found = [neck, [left, a, head, b, r], ...finishOf(s, r, neck, low[head])];
      }
    }
    s.heads.set(r, found);
  }
  return s.heads.get(r);
}
/* Every pattern around candle i: { id, hit: candle i is the signal, lines, at: the price that matters, touches }. */
function shapesAt(s, i) {
  const out = [], room = s.atr[i - 1] / 10, near = s.atr[i - 1] / 4, k = countTo(s.down.at, i - 4);
  for (const [id, make] of [["double", doubleShape], ["shoulders", headShape]]) for (const r of s.down.at.slice(Math.max(0, k - 3), k).reverse()) {
    const f = i - r <= 40 ? make(s, r) : null;
    if (!f || i > f[2] || i >= f[3]) continue;
    const [neck, points] = f, path = points.map((p, n) => [p, n % 2 ? s.high[p] : s.low[p]]);
    out.push({ id, hit: i === f[2] && s.close[i] > s.close[i - 1], lines: [...path.slice(1).map((b, n) => [...path[n], ...b]), [points[1], neck[1], i, lineAt(neck, i)]], at: lineAt(neck, i) });
    break;
  }
  const f = flagShape(s, i);
  if (f) out.push({ id: f[0], hit: crossedLine(s, i, f[1], room), lines: [drawnLine(f[1], i), drawnLine(f[2], i), f[3]], at: lineAt(f[1], i) });
  const p = pairShape(s, i);
  if (p) out.push({ id: p[0], hit: p[0] === "channel" ? bouncedLine(s, i, p[2], near) : crossedLine(s, i, p[1], room), lines: [drawnLine(p[1], i), drawnLine(p[2], i)], at: lineAt(p[0] === "channel" ? p[2] : p[1], i) });
  const u = s.up.line(i), d = turnedLine(s.down.line(i));
  if (u && u[3] >= 3 && u[2] * (u[4] - u[0]) <= -s.atr[i - 1]) out.push({ id: "tbreak", hit: crossedLine(s, i, u, room), lines: [drawnLine(u, i)], at: lineAt(u, i), touches: u[3] });
  if (d && d[3] >= 3 && d[2] * (d[4] - d[0]) >= s.atr[i - 1]) out.push({ id: "tline", hit: bouncedLine(s, i, d, near), lines: [drawnLine(d, i)], at: lineAt(d, i), touches: d[3] });
  return out;
}
/* Whether candle i held a support, or came back to a broken resistance and held it: the setup and its level, [bottom, top, first candle]. */
function levelTurns(s, i) {
  const { close: c, low } = s, out = new Map(), atr = s.atr[i - 1];
  if (c[i] <= c[i - 1]) return out;
  for (const [a, b, , first] of s.levels(i)) {
    const [bottom, top] = s.way < 0 ? [-b, -a] : [a, b];
    if (!(low[i] <= top + atr / 10 && c[i] > top && c[i - 1] >= bottom)) continue;
    let j = i - 3, before = 0, above = 0;
    while (j > i - 21 && !(c[j - 1] <= top && top < c[j])) j--;
    for (let n = j - 10; n < j; n++) if (c[n] <= top) before++;
    for (let n = i - 10; n < i; n++) if (c[n] > top) above++;
    if (j > i - 21 && leastIn(c, j, i) >= bottom && mostIn(c, j, i) >= top + atr / 2 && before >= 8) { if (!out.has("retest")) out.set("retest", [bottom, top, first]); }
    else if (above >= 8 && !out.has("level")) out.set("level", [bottom, top, first]);
  }
  return out;
}
/* The names of the signals that candle i gives, for the side s. All of them need a close above the last one. */
function patternsAt(s, i) {
  if (s.close[i] <= s.close[i - 1]) return [];
  const hits = new Set(levelTurns(s, i).keys());
  for (const f of shapesAt(s, i)) if (f.hit) hits.add(f.id);
  return PATTERN_IDS.filter((id) => hits.has(id));
}
/* What to draw now: the newest pattern that gave a signal in the last 10 candles, else one that is still building, else the best plain lines. Prices are the right way up. */
function plotLines(bars, x, open) {
  const last = bars.length - 1, done = open ? last - 1 : last, up = (way, v) => way * v, found = [];
  const give = (f, way, i) => ({ id: f.id, way, hit: f.hit, i, at: up(way, f.at), touches: f.touches, lines: f.lines.map(([a, v, b, w]) => [a, up(way, v), b, up(way, w)]) });
  for (let i = last; i > done - 10; i--) for (const way of [1, -1]) for (const f of shapesAt(x[way].marks, i)) if (f.hit) found.push(give(f, way, i));
  if (!found.length) for (const way of [1, -1]) for (const f of shapesAt(x[way].marks, last)) found.push(give(f, way, last));
  const rank = (f) => PATTERN_IDS.indexOf(f.id), newest = Math.max(...found.map((f) => f.i)), best = found.filter((f) => f.i === newest).sort((a, b) => rank(a) - rank(b))[0];
  if (best) return best;
  const near = (l) => (l && Math.abs(lineAt(l, last) - bars[last][3]) <= 10 * x[1].atr[last] ? l : null), u = near(x[1].marks.up.line(last)), d = near(turnedLine(x[1].marks.down.line(last))); // A line far from the price says nothing now.
  return u || d ? { id: "", way: 0, hit: false, i: last, above: u && lineAt(u, last), below: d && lineAt(d, last), lines: [u, d].filter(Boolean).map((l) => drawnLine(l, last)) } : null;
}
/* The nearest supports under the price and resistances over it, at most two of each: [bottom, top, touches, first candle, side]. */
function plotLevels(bars, x) {
  const i = bars.length - 1, price = bars[i][3], all = x[1].marks.levels(i), mid = (l) => (l[0] + l[1]) / 2;
  return [...all.filter((l) => mid(l) > price).slice(0, 2).reverse().map((l) => [...l, -1]), ...all.filter((l) => mid(l) <= price).slice(-2).reverse().map((l) => [...l, 1])];
}
