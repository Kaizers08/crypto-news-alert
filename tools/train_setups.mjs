/* The training and the two tests of one timeframe. Called by train_setups.py, which explains the rules.
   The model is 120 small decision trees, each one correcting the ones before it. */
import fs from "node:fs";
const F = process.argv[2], HOME = new URL("../.cache/train/", import.meta.url), STEPS = { "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800, "45m": 2700, "1h": 3600, "2h": 7200, "3h": 10800, "4h": 14400, "1d": 86400 };
const STEP = STEPS[F], AHEAD = 24, FEE = 0.002, SETUPS = 26, INPUTS = 21, WIDTH = 4 + INPUTS, ALL = INPUTS + SETUPS, BINS = 24, NONE = 99, MOST = 120000;

function read(kind) {
  const open = (end, Kind) => { const b = fs.readFileSync(new URL(`${F}-${kind}.${end}`, HOME)); return new Kind(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  const t = open("t", Float64Array), x = open("x", Float32Array), order = Uint32Array.from(t.keys()).sort((a, b) => t[a] - t[b]), n = order.length;
  const d = { n, time: new Float64Array(n), won: new Uint8Array(n), made: new Float32Array(n), x: Array.from({ length: ALL }, () => new Float32Array(n)) };
  order.forEach((s, i) => {
    const o = s * WIDTH;
    d.time[i] = t[s]; d.won[i] = x[o + 2]; d.made[i] = x[o + 3] - FEE;
    for (let f = 0; f < INPUTS; f++) d.x[f][i] = x[o + 4 + f];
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
  const base = Math.log(start / (1 - start)), sum = new Float64Array(n).fill(base), g = new Float64Array(n), w = new Float64Array(n), trees = [];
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
      levels.push(best.map((b) => [b[1], b[2]]));
      for (let i = 0; i < n; i++) { const [, f, c] = best[node[i]]; node[i] = node[i] * 2 + (bins[f][i] > c ? 1 : 0); }
    }
    const G = new Float64Array(1 << depth), H = new Float64Array(1 << depth);
    for (let i = 0; i < n; i++) { G[node[i]] += g[i]; H[node[i]] += w[i]; }
    const leaves = [...G].map((v, i) => rate * v / (H[i] + 20));
    for (let i = 0; i < n; i++) sum[i] += leaves[node[i]];
    trees.push([levels, leaves]);
  }
  return (from, i) => { // The chance that setup i of any set of candles wins.
    let s = base;
    for (const [levels, leaves] of trees) { let a = 0; for (const l of levels) { const [f, c] = l[a]; a = a * 2 + (c < NONE && from.x[f][i] > edges[f][c] ? 1 : 0); } s += leaves[a]; }
    return 1 / (1 + Math.exp(-s));
  };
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
const named = (p, [low, high]) => (p >= high ? "best" : p >= low ? "middle" : "weak");
/* The limits of the groups come from the last part of the training candles, never from the test. */
function limits(d, rows, wait) {
  const from = d.time[rows[Math.floor(rows.length * 0.82)]], model = train(d, thin(rows.filter((i) => d.time[i] < from - wait))), p = rows.filter((i) => d.time[i] >= from).map((i) => model(d, i)).sort((a, b) => a - b);
  return { model, cut: [0.5, 0.8].map((v) => p[Math.floor(v * p.length)]) };
}

const d = read("recent"), rows = [...Array(d.n).keys()], wait = (AHEAD + 1) * STEP, ends = [0.5, 0.6, 0.7, 0.8, 0.9, 1].map((q) => (q === 1 ? Infinity : d.time[Math.floor(q * d.n)])), groups = new Map();
for (let k = 0; k < 5; k++) {
  const { model, cut } = limits(d, rows.filter((i) => d.time[i] < ends[k] - wait), wait);
  for (const i of rows) if (d.time[i] >= ends[k] && d.time[i] < ends[k + 1]) groups.set(i, named(model(d, i), cut));
}
const out = { frame: F, later: judge(d, [...groups.keys()], (i) => groups.get(i)) };
if (fs.existsSync(new URL(`${F}-older.t`, HOME))) {
  const old = read("older"), { cut } = limits(d, rows, wait), model = train(d, thin(rows));
  out.older = judge(old, [...Array(old.n).keys()], (i) => named(model(old, i), cut));
}
fs.writeFileSync(new URL(`result-${F}.json`, HOME), JSON.stringify(out));
const say = (name, r) => r && console.log(`${F.padStart(3)} ${name} ${r.from} to ${r.to} n ${r.n} | weak ${(r.weak.won * 100).toFixed(1)}% ${(r.weak.avg * 100).toFixed(2)}% | best ${(r.best.won * 100).toFixed(1)}% ${(r.best.avg * 100).toFixed(2)}% t ${r.best.t} | gap ${(r.gap[0] * 100).toFixed(1)} t ${r.gap[1]} | grade ${r.grade ? "YES" : "no"} money ${r.money ? "YES" : "no"}`);
say("later", out.later); say("older", out.older);
