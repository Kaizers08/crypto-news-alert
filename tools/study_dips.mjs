/* The test of Crash buy (tracker/dips.py, site/dips.js). Run: node --max-old-space-size=6000 tools/study_dips.mjs   (first run downloads the 4h candles of every USDT coin on Binance, about 10 minutes)
   Every 4h, for the 20 coins most traded in the past 30 days among all coins that existed then, also those removed later: with the coin and Bitcoin above their MA 200, a buy limit DEEP ATR under the close, valid for one candle.
   It sells at 1 ATR above the entry, at the close of a candle that ends 3 ATR under it, or after 12 candles. A target in the candle that filled the order does not count. Fee 0.2%.
   The depth and the number of coins were chosen on trades before September 2024 only. */
import fs from "fs";
const O = new URL("../.cache/dips/", import.meta.url), API = "https://data-api.binance.vision/api/v3", CUT = 1726243200, STEP = 14400, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STABLE = /^(USDC|TUSD|BUSD|FDUSD|DAI|SUSD|UST|USTC|EUR|GBP|AUD|AEUR|EURI|USD.*|XUSD|BFUSD|RLUSD|RWUSD|PAX|PAXG|XAUT|WBTC|WBETH|BNSOL|U|KGST)$/;
fs.mkdirSync(O, { recursive: true });
let turn = 0;
async function get(path) {
  for (let k = 0; k < 8; k++) {
    const at = turn = Math.max(turn + 65, Date.now()); await sleep(at - Date.now());
    try { const r = await fetch(API + path, { signal: AbortSignal.timeout(20000) }); if (r.ok) return await r.json(); if (r.status === 400) return []; if (r.status === 429 || r.status === 418) turn = Date.now() + 70000; } catch { /* Asked again below. */ }
    await sleep(800 * k);
  }
  throw Error(path);
}
const names = new URL("_list.json", O);
if (!fs.existsSync(names)) fs.writeFileSync(names, JSON.stringify((await get("/exchangeInfo")).symbols.filter((s) => s.quoteAsset === "USDT" && (s.symbol === "JUPUSDT" || !/(UP|DOWN|BULL|BEAR)$/.test(s.baseAsset))).map((s) => [s.baseAsset, s.status])));
const list = JSON.parse(fs.readFileSync(names)), queue = [...list], file = (s) => new URL(`${encodeURIComponent(s)}.json`, O);
await Promise.all(Array.from({ length: 10 }, async () => { for (let a; (a = queue.shift());) if (!fs.existsSync(file(a[0]))) {
  const out = []; for (let t = 1604188800000; ;) { const r = await get(`/klines?symbol=${encodeURIComponent(a[0])}USDT&interval=4h&limit=1000&startTime=${t}`); for (const k of r) out.push([k[0] / 1000, +k[2], +k[3], +k[4], +k[7]]); if (r.length < 1000) break; t = r.at(-1)[0] + 1; }
  fs.writeFileSync(file(a[0]), JSON.stringify(out)); } }));

const coins = new Map(), days = new Map();
for (const [s, status] of list) if (!STABLE.test(s)) {
  const b = JSON.parse(fs.readFileSync(file(s))); if (b.length < 260) continue;
  const n = b.length, d = { s, b, dead: status !== "TRADING", up: new Uint8Array(n), atr: new Float64Array(n), sold: new Float64Array(n) };
  for (let i = 0, m = 0, a = 0, v = 0; i < n; i++) {
    m += b[i][3] - (i >= 200 ? b[i - 200][3] : 0); v += b[i][4] - (i >= 180 ? b[i - 180][4] : 0);
    if (i) a += (Math.max(b[i][1], b[i - 1][3]) - Math.min(b[i][2], b[i - 1][3]) - a) / Math.min(i, 14);
    d.up[i] = i >= 199 && b[i][3] > m / 200; d.atr[i] = a; d.sold[i] = v;
    if (i >= 205) days.set(b[i][0], [...(days.get(b[i][0]) || []), v]);
  }
  coins.set(s, d);
}
for (const l of days.values()) l.sort((a, b) => b - a);
const btc = coins.get("BTC"), market = new Map(btc.b.map((b, i) => [b[0], btc.up[i]]));
function trades({ s, b, dead, up, atr, sold }, deep) {
  const out = [];
  for (let i = 205; i < b.length - 1; i++) {
    const a = atr[i], e = b[i][3] - deep * a;
    if (!up[i] || !market.get(b[i][0]) || b[i + 1][0] - b[i][0] !== STEP || e <= 0 || b[i + 1][2] > e) continue;
    let j = i + 1, x = null;
    for (; j < b.length; j++) { if (j > i + 1 && b[j][1] >= e + a) { x = e + a; break; } if (b[j][3] < e - 3 * a || j - i >= 12) { x = b[j][3]; break; } }
    if (x === null) { if (!dead) break; j = b.length - 1; x = b[j][3]; }
    out.push({ s, t: b[i][0] + STEP, made: x / e - 1.002, rank: days.get(b[i][0]).findIndex((v) => v <= sold[i]) + 1 }); i = j - 1;
  }
  return out;
}
const show = (name, l) => {
  if (l.length < 10) return console.log(name, l.length);
  const n = l.length, m = l.reduce((a, x) => a + x.made, 0) / n, weeks = new Map(); for (const x of l) { const w = Math.floor(x.t / 604800); weeks.set(w, (weeks.get(w) || 0) + x.made - m); }
  console.log(name, `${n} trades, won ${(100 * l.filter((x) => x.made > 0).length / n).toFixed(1)}%, average ${(100 * m).toFixed(2)}%, t ${(m * n / Math.sqrt([...weeks.values()].reduce((a, v) => a + v * v, 0))).toFixed(2)}, worst ${(100 * Math.min(...l.map((x) => x.made))).toFixed(1)}%`);
};
console.log(coins.size, "coins,", [...coins.values()].filter((d) => d.dead).length, "removed since");
for (const deep of [3, 4]) { const all = [...coins.values()].flatMap((d) => trades(d, deep)); for (const top of [20, 30, 50, 100, 1000]) for (const [k, f] of [["before", (x) => x.t < CUT], ["after ", (x) => x.t >= CUT]]) show(`${deep} ATR, top ${top}, ${k} September 2024:`, all.filter((x) => x.rank <= top && f(x))); }
