/* The test of Crash buy and Panic buy (tracker/dips.py, site/dips.js).
   Run: node --max-old-space-size=6000 tools/study_crash.mjs 60     (or 240 for the 4h orders; any number of minutes from 15 to 720)
   For Panic buy add the word panic, with 15, 120 or 240. Add next to test the coins ranked 21 to 40, which were not used to choose any rule. Add all to see every rule.
   The first run downloads 4h candles of every USDT coin and 5m candles of the most traded ones, about 700 MB, into .cache/crash.
   Rules of the test: the 20 most traded coins are chosen with what was known before each month, removed coins stay in, 5m candles show what came first,
   the price must go 0.05% through an order to fill it, and candles are tried with three start times. An order whose target would not pay the fees is skipped.
   An order keeps its price until it is filled, until the trend ends, or until the price that the rule gives now is more than 1 ATR away from it (KEEP). Set KEEP=0 to see a new price after every candle. The rules were chosen on trades before September 2024 only. */
import fs from "fs";
import zlib from "zlib";
import { pathToFileURL } from "url";
const WORDS = process.argv.slice(3), PANIC = WORDS.includes("panic"), NEXT = WORDS.includes("next"), ALL = WORDS.includes("all"), FOLDER = WORDS.find((w) => !["panic", "next", "all"].includes(w));
const TF = +process.argv[2] || 60, B = TF / 5, FEE = 0.002, THROUGH = 0.0005, CUT = Date.UTC(2024, 8, 1) / 1000, DAY4 = 14400, KEEP = +(process.env.KEEP ?? 1);
const ROOT = FOLDER ? pathToFileURL(FOLDER.replace(/[\\/]*$/, "/")) : new URL("../.cache/crash/", import.meta.url), A = new URL("all4h/", ROOT), O = new URL(NEXT ? "five2/" : "five/", ROOT);
const STABLE = /^(USDC|TUSD|BUSD|FDUSD|DAI|SUSD|UST|USTC|EUR|GBP|AUD|AEUR|EURI|USD.*|XUSD|BFUSD|RLUSD|RWUSD|PAX|PAXG|XAUT|WBTC|WBETH|BNSOL|U|KGST)$/;
const tag = (t) => new Date(t * 1000).toISOString().slice(0, 7), start = (m) => Date.UTC(+m.slice(0, 4), +m.slice(5) - 1, 1) / 1000, before = (m) => tag(start(m) - 86400);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), json = (u) => JSON.parse(fs.readFileSync(u)), many = (list, work) => { const q = [...list]; return Promise.all(Array.from({ length: 10 }, async () => { for (let x; (x = q.shift()) !== undefined;) await work(x); })); };

let next = 0;
async function ask(path) { // Slow on purpose: stays under the request limit of Binance.
  for (let k = 0; k < 8; k++) {
    const at = next = Math.max(next + 65, Date.now());
    await sleep(at - Date.now());
    try {
      const r = await fetch("https://data-api.binance.vision/api/v3" + path, { signal: AbortSignal.timeout(20000) });
      if (r.ok) { if (+r.headers.get("x-mbx-used-weight-1m") > 3500) next = Date.now() + 15000; return await r.json(); }
      if (r.status === 400) return [];
      if (r.status === 429 || r.status === 418) { next = Date.now() + 70000; continue; }
    } catch { /* Tried again. */ }
    await sleep(800 * k);
  }
  throw Error(path);
}
async function download4h() {
  fs.mkdirSync(A, { recursive: true });
  const list = new URL("_list.json", A);
  if (!fs.existsSync(list)) fs.writeFileSync(list, JSON.stringify((await ask("/exchangeInfo")).symbols.filter((s) => s.quoteAsset === "USDT" && (!/(UP|DOWN|BULL|BEAR)$/.test(s.baseAsset) || s.symbol === "JUPUSDT")).map((s) => [s.baseAsset, s.status])));
  await many(json(list), async ([s]) => {
    const f = new URL(encodeURIComponent(s) + ".json", A), out = [];
    if (fs.existsSync(f)) return;
    for (let t = 1604188800000; ;) {
      const r = await ask(`/klines?symbol=${encodeURIComponent(s)}USDT&interval=4h&limit=1000&startTime=${t}`);
      for (const k of r) out.push([k[0] / 1000, +k[2], +k[3], +k[4], +k[7]]);
      if (r.length < 1000) break;
      t = r.at(-1)[0] + 1;
    }
    fs.writeFileSync(f, JSON.stringify(out));
  });
}
/* The 20 coins with the most traded value in the 30 days before each month. */
function chooseCoins() {
  const months = [], sold = new Map(), use = {}, end = Date.now() / 1000;
  for (let t = start("2021-01"); start(tag(t + 32 * 86400)) <= end; t = start(tag(t + 32 * 86400))) { months.push(t); sold.set(t, []); }
  for (const [s] of json(new URL("_list.json", A))) {
    const f = new URL(encodeURIComponent(s) + ".json", A);
    if (STABLE.test(s) || !fs.existsSync(f)) continue;
    const b = json(f), at = new Map(b.map((x, i) => [x[0], i]));
    for (const t of b.length < 260 ? [] : months) { const i = at.get(t - DAY4); if (i >= 205) sold.get(t).push([b.slice(i - 179, i + 1).reduce((v, x) => v + x[4], 0), s]); }
  }
  for (const t of months) { const top = sold.get(t).sort((a, b) => b[0] - a[0]).slice(NEXT ? 20 : 0, NEXT ? 40 : 20).map((x) => x[1]); if (top.length >= (NEXT ? 15 : 20)) use[tag(t)] = top.includes("BTC") ? top : [...top, "BTC"]; }
  return use;
}
async function download5m(use) {
  const need = new Set(Object.entries(use).flatMap(([m, l]) => l.flatMap((s) => [`${s} ${m}`, `${s} ${before(m)}`])));
  await many(need, async (key) => {
    const [s, m] = key.split(" "), out = new URL(`${encodeURIComponent(s)}_${m}.f32`, O);
    if (fs.existsSync(out)) return;
    let z = null;
    for (let k = 0; k < 5 && !z; k++) try {
      const r = await fetch(`https://data.binance.vision/data/spot/monthly/klines/${encodeURIComponent(s)}USDT/5m/${encodeURIComponent(s)}USDT-5m-${m}.zip`, { signal: AbortSignal.timeout(40000) });
      if (r.status === 404) return;
      if (r.ok) z = Buffer.from(await r.arrayBuffer());
    } catch { await sleep(1500 * (k + 1)); }
    if (!z) throw Error(`Could not download ${key}`);
    const from = 30 + z.readUInt16LE(26) + z.readUInt16LE(28), size = z.readUInt32LE(z.lastIndexOf(Buffer.from([0x50, 0x4b, 1, 2])) + 20), t0 = start(m), n = (start(tag(t0 + 32 * 86400)) - t0) / 300, d = new Float32Array(n * 3).fill(NaN);
    for (const line of zlib.inflateRawSync(z.subarray(from, from + size)).toString().split("\n")) {
      const c = line.split(","), t = +c[0], i = Math.round((t / (t > 1e14 ? 1e6 : 1e3) - t0) / 300);
      if (t && i >= 0 && i < n) d.set([+c[2], +c[3], +c[4]], i * 3);
    }
    fs.writeFileSync(out, Buffer.from(d.buffer));
  });
}

await download4h();
fs.mkdirSync(O, { recursive: true });
const listFile = new URL("_use.json", O);
if (!fs.existsSync(listFile)) fs.writeFileSync(listFile, JSON.stringify(chooseCoins()));
const use = json(listFile), months = Object.keys(use).sort();
await download5m(use);

/* Is the last closed 4h candle above its MA 200? */
function up4h(s) { const b = json(new URL(encodeURIComponent(s) + ".json", A)), m = new Map(); let v = 0; b.forEach((x, i) => { v += x[3] - (i >= 200 ? b[i - 200][3] : 0); if (i >= 199) m.set(x[0] + DAY4, x[3] > v / 200); }); return m; }
/* Months in a row in which the coin was in the top 20, with one month before them to warm up. */
function parts(s) { const l = []; for (const m of months) if (use[m].includes(s)) { if (l.at(-1)?.at(-1) === before(m)) l.at(-1).push(m); else l.push([before(m), m]); } return l; }
function load(s, part) {
  const p = part.map((m) => { const f = new URL(`${encodeURIComponent(s)}_${m}.f32`, O); if (!fs.existsSync(f)) return new Float32Array((start(tag(start(m) + 32 * 86400)) - start(m)) / 100).fill(NaN); const b = fs.readFileSync(f); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }), n = p.reduce((a, x) => a + x.length, 0) / 3, [H, L, C] = [0, 1, 2].map(() => new Float32Array(n));
  let i = 0, last = NaN;
  for (const x of p) for (let k = 0; k < x.length; k += 3, i++) if (x[k + 2] === x[k + 2]) { H[i] = x[k]; L[i] = x[k + 1]; C[i] = last = x[k + 2]; } else H[i] = L[i] = C[i] = last;
  return { H, L, C, n, t0: start(part[0]), from: start(part[1]) };
}
/* Candles of TF minutes that start o small candles late: close, low, ATR and MA 200. */
function candles(d, o) {
  const n = Math.floor((d.n - o) / B), [l, c, a, m] = [0, 1, 2, 3].map(() => new Float64Array(n));
  let atr = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    let hi = -1, lo = 1e18;
    const z = o + i * B, p = i ? c[i - 1] : NaN;
    for (let k = z; k < z + B; k++) { if (d.H[k] > hi) hi = d.H[k]; if (d.L[k] < lo) lo = d.L[k]; }
    l[i] = lo; c[i] = d.C[z + B - 1];
    if (c[i] === c[i]) { sum += c[i]; if (p === p) atr += (Math.max(hi, p) - Math.min(lo, p) - atr) / Math.min(i, 14); }
    if (i >= 200 && c[i - 200] === c[i - 200]) sum -= c[i - 200];
    a[i] = atr; m[i] = i >= 199 ? sum / 200 : NaN;
  }
  return { n, l, c, a, m };
}
const starts = [0, Math.round(B / 3), Math.round(2 * B / 3)], own = TF <= 120, btc4 = up4h("BTC"), btcOwn = starts.map(() => new Map());
for (const g of parts("BTC")) { const d = load("BTC", g); starts.forEach((o, j) => { const b = candles(d, o); for (let i = 199; i < b.n; i++) btcOwn[j].set(d.t0 + (o + (i + 1) * B) * 300, b.c[i] > b.m[i]); }); }
const rules = [];
for (const low of PANIC ? [24, 96] : [0]) for (const trend of PANIC ? ["4h", "4h down"] : own ? ["own", "4h"] : ["4h"]) for (const deep of PANIC ? [2, 3, 6, 10] : [3, 4, 5, 6]) for (const gain of [0.5, 1, 2]) for (const room of [3, 6]) for (const hold of [12, 36]) rules.push({ low, trend, deep, gain, room, hold, busy: 0, bid: null, bids: 0, trades: [] });
const used = PANIC ? { 15: [24, "4h", 10, 2, 6, 12], 120: [96, "4h down", 3, 1, 6, 12], 240: [24, "4h down", 3, 1, 6, 12] }[TF] : { 60: [0, "own", 6, 1, 3, 12], 240: [0, "4h", 4, 1, 3, 12], 15: [0, "4h", 6, 2, 6, 36] }[TF];
if (used && !ALL) rules.splice(0, rules.length, ...rules.filter((r) => [r.low, r.trend, r.deep, r.gain, r.room, r.hold].join() === used.join()));
for (const s of new Set(months.flatMap((m) => use[m]))) {
  const big = up4h(s);
  for (const g of parts(s)) {
    const d = load(s, g);
    starts.forEach((o, j) => {
      const b = candles(d, o);
      for (const r of rules) { r.busy = 0; r.bid = null; }
      for (let i = PANIC ? 100 : 60; i < b.n - 1; i++) {
        const z = o + (i + 1) * B, t = d.t0 + z * 300, a = b.a[i], t4 = Math.floor(t / DAY4) * DAY4;
        if (t < d.from || !(b.c[i] > 0) || !(a > 0)) continue;
        const ok = { own: b.c[i] > b.m[i] && btcOwn[j].get(t), "4h": big.get(t4) && btc4.get(t4), "4h down": big.get(t4) === false && btc4.get(t4) === false };
        const lows = PANIC ? { 24: Math.min(...b.l.subarray(i - 23, i + 1)), 96: Math.min(...b.l.subarray(i - 95, i + 1)) } : { 0: b.c[i] };
        for (const r of rules) {
          if (z < r.busy) continue;
          const fresh = lows[r.low] - r.deep * a;
          if (r.bid && (!ok[r.trend] || Math.abs(fresh - r.bid.entry) > KEEP * r.bid.a)) r.bid = null;
          if (!r.bid && ok[r.trend] && fresh > 0 && r.gain * a > FEE * fresh) { r.bid = { entry: fresh, a, at: t }; r.bids++; }
          if (!r.bid || b.l[i + 1] > r.bid.entry * (1 - THROUGH)) continue;
          const { entry, a: size } = r.bid;
          r.bid = null;
          let y = z, out = NaN;
          while (d.L[y] > entry * (1 - THROUGH)) y++;
          const end = Math.min(d.n, z + r.hold * B), target = entry + r.gain * size, stop = entry - r.room * size;
          for (y++; y < end; y++) {
            if (d.H[y] >= target * (1 + THROUGH)) { out = target; break; }
            if ((y + 1 - o) % B === 0 && d.C[y] < stop) { out = d.C[y]; break; }
          }
          if (!(out === out)) out = d.C[y = Math.min(y, end - 1)];
          r.busy = y + 1;
          r.trades.push([t, out / entry - 1 - FEE, s, j, entry]);
        }
      }
    });
  }
}
const pct = (v, n = 2) => `${(100 * v).toFixed(n)}%`;
function sum(l) {
  if (!l.length) return "no trades";
  const mean = l.reduce((a, x) => a + x[1], 0) / l.length, years = {};
  for (const [t, r] of l) (years[tag(t).slice(0, 4)] ||= []).push(r);
  return `${l.length} trades, won ${pct(l.filter((x) => x[1] > 0).length / l.length, 1)}, ${pct(mean)} each, worst ${pct(Math.min(...l.map((x) => x[1])), 1)} (${Object.entries(years).map(([y, v]) => `${y} ${pct(v.reduce((a, x) => a + x, 0) / v.length)}`).join(", ")})`;
}
for (const r of rules) {
  console.log(`${TF} minutes, trend ${r.trend}, buy ${r.deep} ATR under ${r.low ? `the low of ${r.low} candles` : "the close"}, target ${r.gain}, stop ${r.room}, ${r.hold} candles\n  older: ${sum(r.trades.filter((x) => x[0] < CUT))}\n  newer: ${sum(r.trades.filter((x) => x[0] >= CUT))}, on ${new Set(r.trades.filter((x) => x[0] >= CUT).map((x) => Math.floor(x[0] / 86400))).size} days`);
}
if (process.env.LOG) fs.writeFileSync(process.env.LOG, JSON.stringify(rules[0].trades));
