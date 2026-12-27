/* The training and the two tests of one timeframe. Called by train_setups.py, which explains the rules.
   The model is 120 small decision trees, each one correcting the ones before it. */
import fs from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
const ROBOT = isMainThread ? process.argv[3] === "robot" : workerData.robot, HIDDEN = [42, 54]; // The robot on GitHub cannot read Binance futures, so its model learns without funding, open interest and the ratios.
const WIDE = isMainThread ? process.argv[4] === "wide" : workerData.wide; // A target of 4 ATR with the same stop, and twice the time.
const F = isMainThread ? process.argv[2] : workerData.frame, HOME = new URL(WIDE ? "../.cache/train/wide/" : "../.cache/train/", import.meta.url), STEPS = { "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800, "45m": 2700, "1h": 3600, "2h": 7200, "3h": 10800, "4h": 14400, "1d": 86400 };
const STEP = STEPS[F], AHEAD = WIDE ? 48 : 24, FEE = 0.002, SETUPS = 30, INPUTS = 58, WIDTH = 4 + INPUTS, ALL = INPUTS + SETUPS, BINS = 24, NONE = 99, MOST = 120000;

function read(kind) {
  const open = (end, Kind) => { const b = fs.readFileSync(new URL(`${F}-${kind}.${end}`, HOME)); return new Kind(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  const t = open("t", Float64Array), x = open("x", Float32Array), order = Uint32Array.from(t.keys()).sort((a, b) => t[a] - t[b]), n = order.length;
  const d = { n, time: new Float64Array(new SharedArrayBuffer(8 * n)), won: new Uint8Array(new SharedArrayBuffer(n)), made: new Float32Array(n), x: Array.from({ length: ALL }, () => new Float32Array(new SharedArrayBuffer(4 * n))) };
  order.forEach((s, i) => {
    const o = s * WIDTH;
    d.time[i] = t[s]; d.won[i] = x[o + 2]; d.made[i] = x[o + 3] - FEE;
    for (let f = 0; f < INPUTS; f++) d.x[f][i] = ROBOT && f >= HIDDEN[0] && f < HIDDEN[1] ? 0 : x[o + 4 + f];
    for (let k = 0; k < SETUPS; k++) d.x[INPUTS + k][i] = ((k < 20 ? x[o] >> k : x[o + 1] >> (k - 20)) & 1);
  });
  return d;
}
const thin = (v) => (v.length <= MOST ? v : Array.from({ length: MOST }, (_, k) => v[Math.floor(k * (v.length / MOST))]));

function train(d, rows, rounds = 120, rate = 0.05, depth = 4) {
  const n = rows.length, Q = BINS + 1;
  const edges = d.x.map((c) => { const v = Float32Array.from(rows, (i) => c[i]).sort(), e = []; for (let q = 1; q < BINS; q++) { const a = v[Math.floor((q * n) / BINS)]; if (!e.length || a > e.at(-1)) e.push(a); } return e; });
  const bin = (e, v) => { let a = 0, b = e.length; while (a < b) { const c = (a + b) >> 1; if (e[c] < v) a = c + 1; else b = c; } return a; };
  const bins = d.x.map((c, f) => Uint8Array.from(rows, (i) => bin(edges[f], c[i])));
  let start = 0;
  for (const i of rows) start += d.won[i] / n;
  const base = Math.log(start / (1 - start)), sum = new Float64Array(n).fill(base), g = new Float64Array(n), w = new Float64Array(n), trees = [], used = new Array(ALL).fill(0);
  for (let round = 0; round < rounds; round++) {
    for (let i = 0; i < n; i++) { const p = 1 / (1 + Math.exp(-sum[i])); g[i] = d.won[rows[i]] - p; w[i] = p * (1 - p); }
    const node = new Uint8Array(n), levels = [];
    for (let level = 0; level < depth; level++) {
      const K = 1 << level, best = Array.from({ length: K }, () => [1e-9, 0, NONE]);
      for (let f = 0; f < ALL; f++) {
        const G = new Float64Array(K * Q), H = new Float64Array(K * Q), z = bins[f];
        for (let i = 0; i < n; i++) { const q = node[i] * Q + z[i]; G[q] += g[i]; H[q] += w[i]; }
        for (let a = 0; a < K; a++) {
          let gAll = 0, hAll = 0, gl = 0, hl = 0;
          for (let c = 0; c < Q; c++) { gAll += G[a * Q + c]; hAll += H[a * Q + c]; }
          for (let c = 0; c < BINS; c++) {
            gl += G[a * Q + c]; hl += H[a * Q + c];
            if (hl < 100 || hAll - hl < 100) continue;
            const gain = gl * gl / (hl + 20) + (gAll - gl) ** 2 / (hAll - hl + 20) - gAll * gAll / (hAll + 20);
            if (gain > best[a][0]) best[a] = [gain, f, c];
          }
        }
      }
      for (const [gain, f, c] of best) if (c < NONE) used[f] += gain;
      levels.push(best.map((b) => [b[1], b[2]]));
      for (let i = 0; i < n; i++) { const [, f, c] = best[node[i]]; node[i] = node[i] * 2 + (bins[f][i] > c ? 1 : 0); }
    }
    const G = new Float64Array(1 << depth), H = new Float64Array(1 << depth);
    for (let i = 0; i < n; i++) { G[node[i]] += g[i]; H[node[i]] += w[i]; }
    const leaves = [...G].map((v, i) => rate * v / (H[i] + 20));
    for (let i = 0; i < n; i++) sum[i] += leaves[node[i]];
    trees.push([levels, leaves]);
  }
  const model = (from, i) => { // The chance that setup i of any set of candles wins.
    let s = base;
    for (const [levels, leaves] of trees) { let a = 0; for (const l of levels) { const [f, c] = l[a]; a = a * 2 + (c < NONE && from.x[f][i] > edges[f][c] ? 1 : 0); } s += leaves[a]; }
    return 1 / (1 + Math.exp(-s));
  };
  return Object.assign(model, { used, kept: { edges, base, trees } });
}

/* Setups close in time move together, so they are counted as one block of 24 candles when judging luck. */
const block = (d, i) => Math.floor(d.time[i] / (AHEAD * STEP));
function average(d, rows, value) {
  let m = 0, e = 0;
  const b = new Map();
  for (const i of rows) { const k = block(d, i), c = b.get(k) || [0, 0]; c[0]++; c[1] += value(i); b.set(k, c); m += value(i); }
  m /= rows.length;
  for (const [n, s] of b.values()) e += (s - m * n) ** 2;
  return [m, m / (Math.sqrt(e) / rows.length)];
}
function judge(d, rows, group) {
  const middle = d.time[rows[rows.length >> 1]], halves = [(i) => d.time[i] < middle, (i) => d.time[i] >= middle], date = (i) => new Date(d.time[i] * 1000).toISOString().slice(0, 10);
  const parts = { weak: [], middle: [], best: [] }, won = (i) => d.won[i], made = (i) => d.made[i], round = (v, k = 4) => +v.toFixed(k);
  for (const i of rows) parts[group(i)].push(i);
  const gap = (keep) => {
    const a = parts.best.filter(keep), b = parts.weak.filter(keep), ma = average(d, a, won)[0], mb = average(d, b, won)[0], blocks = new Map();
    for (const [v, m, s] of [[a, ma, 1], [b, mb, -1]]) for (const i of v) blocks.set(block(d, i), (blocks.get(block(d, i)) || 0) + s * (d.won[i] - m) / v.length);
    let e = 0;
    for (const v of blocks.values()) e += v * v;
    return [ma - mb, (ma - mb) / Math.sqrt(e)];
  };
  const out = { from: date(rows[0]), to: date(rows.at(-1)), n: rows.length };
  for (const [k, v] of Object.entries(parts)) { const [avg, t] = average(d, v, made); out[k] = { n: v.length, won: round(average(d, v, won)[0]), avg: round(avg, 5), t: round(t, 2), halves: halves.map((f) => round(average(d, v.filter(f), made)[0], 5)) }; }
  const [g, t] = gap(() => true), both = halves.map((f) => gap(f)[0]);
  return { ...out, gap: [round(g), round(t, 2), ...both.map((v) => round(v))], grade: g >= 0.04 && t >= 3 && both.every((v) => v > 0), money: out.best.avg > 0 && out.best.t >= 3 && out.best.halves.every((v) => v > 0) };
}
/* What the monitor would have shown: at each candle, only the one setup with the highest chance, and only from the best group. */
function picks(d, rows, chance, group) {
  const top = new Map();
  for (const i of rows) if (group(i) === "best" && !(chance(i) <= chance(top.get(d.time[i]) ?? -1))) top.set(d.time[i], i);
  const v = [...top.values()], middle = d.time[rows[rows.length >> 1]], made = (i) => d.made[i], days = (d.time[rows.at(-1)] - d.time[rows[0]]) / 86400;
  const [avg, t] = average(d, v, made), halves = [(i) => d.time[i] < middle, (i) => d.time[i] >= middle].map((f) => average(d, v.filter(f), made)[0]);
  return { n: v.length, perDay: +(v.length / days).toFixed(2), won: +average(d, v, (i) => d.won[i])[0].toFixed(4), avg: +avg.toFixed(5), t: +t.toFixed(2), halves: halves.map((x) => +x.toFixed(5)) };
}
const named = (p, [low, high]) => (p >= high ? "best" : p >= low ? "middle" : "weak");
/* The limits of the groups come from the last part of the training candles, never from the test. */
function limits(d, rows, wait) {
  const from = d.time[rows[Math.floor(rows.length * 0.82)]], model = train(d, thin(rows.filter((i) => d.time[i] < from - wait))), p = rows.filter((i) => d.time[i] >= from).map((i) => model(d, i)).sort((a, b) => a - b);
  return { model, cut: [0.5, 0.8].map((v) => p[Math.floor(v * p.length)]) };
}

/* Every training runs in a thread of its own, on the same candles in memory. */
if (!isMainThread) {
  const { d, old, wait, from, to } = workerData, rows = [...Array(d.n).keys()], names = ["weak", "middle", "best"];
  if (from !== undefined) {
    const { model, cut } = limits(d, rows.filter((i) => d.time[i] < from - wait), wait);
    parentPort.postMessage({ groups: rows.filter((i) => d.time[i] >= from && d.time[i] < to).map((i) => { const p = model(d, i); return [i, names.indexOf(named(p, cut)), p]; }) });
  } else if (workerData.cuts) parentPort.postMessage({ cut: limits(d, rows, wait).cut });
  else { const model = train(d, thin(rows)); parentPort.postMessage({ used: model.used, kept: model.kept, chances: old && Float64Array.from({ length: old.n }, (_, i) => model(old, i)) }); }
} else {
  const d = read("recent"), old = fs.existsSync(new URL(`${F}-older.t`, HOME)) ? read("older") : null, wait = (AHEAD + 1) * STEP, ends = [0.5, 0.6, 0.7, 0.8, 0.9, 1].map((q) => (q === 1 ? Infinity : d.time[Math.floor(q * d.n)])), names = ["weak", "middle", "best"];
  const run = (job) => new Promise((done, fail) => new Worker(new URL(import.meta.url), { workerData: { frame: F, robot: ROBOT, wide: WIDE, d, wait, ...job } }).once("message", done).once("error", fail));
  const [last, whole, ...folds] = await Promise.all([run({ cuts: true }), run({ old }), ...[0, 1, 2, 3, 4].map((k) => run({ from: ends[k], to: ends[k + 1] }))]);
  const all = folds.flatMap((f) => f.groups), groups = new Map(all), chances = new Map(all.map(([i, , p]) => [i, p])), rows = [...groups.keys()], tag = ROBOT ? `${F}-robot` : F, out = { frame: F, later: { ...judge(d, rows, (i) => names[groups.get(i)]), picks: picks(d, rows, (i) => chances.get(i) ?? -1, (i) => names[groups.get(i)]) }, used: whole.used };
  if (old) { const every = [...Array(old.n).keys()], group = (i) => named(whole.chances[i], last.cut); out.older = { ...judge(old, every, group), picks: picks(old, every, (i) => whole.chances[i] ?? -1, group) }; }
  fs.writeFileSync(new URL(`result-${tag}.json`, HOME), JSON.stringify(out));
  fs.writeFileSync(new URL(`model-${tag}.json`, HOME), JSON.stringify({ ...whole.kept, cut: last.cut }));
  const say = (name, r) => r && console.log(`${tag.padStart(3)} ${name} ${r.from} to ${r.to} n ${r.n} | weak ${(r.weak.won * 100).toFixed(1)}% ${(r.weak.avg * 100).toFixed(2)}% | best n ${r.best.n} ${(r.best.won * 100).toFixed(1)}% ${(r.best.avg * 100).toFixed(2)}% t ${r.best.t} halves ${r.best.halves.map((v) => (v * 100).toFixed(2))} | gap ${(r.gap[0] * 100).toFixed(1)} t ${r.gap[1]} | grade ${r.grade ? "YES" : "no"} money ${r.money ? "YES" : "no"} | picks ${r.picks.perDay} a day ${(r.picks.won * 100).toFixed(1)}% ${(r.picks.avg * 100).toFixed(2)}% t ${r.picks.t} halves ${r.picks.halves.map((v) => (v * 100).toFixed(2))}`);
  say("later", out.later); say("older", out.older);
}
