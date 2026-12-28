/* Which setups deserve a bid? Every setup, side and timeframe, with the four checks of the app, a target and a stop of 2 ATR and 24 candles.
   The rule was fixed before the first run: a setup passes only when it made money after 0.2% fees in both periods, with t of 2 or more and at least 100 cases in each.
   About 500 results are looked at, so luck alone could pass less than one of them. 1d has no older candles, so nothing can pass there.
   Checked again on 4h with the code of the app: on these 61 coins Trendline break short won 62.5% and made +1.17% each (1500 cases), but on 690 other coins only 52.1% and +0.04% (11294 cases). So it is a signal on the 61 coins only.
   Reads the cases that train_setups.py left in .cache/train and writes site/setup_tests.js. Run: node tools/study_setup_bids.mjs */
import fs from "node:fs";
const HOME = new URL("../.cache/train/", import.meta.url), WIDTH = 62, FEE = 0.002, FRAMES = { "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800, "45m": 2700, "1h": 3600, "2h": 7200, "3h": 10800, "4h": 14400, "1d": 86400 };
const IDS = ["bounce", "momentum", "pullback", "reversal", "divergence", "sweep", "ema13", "ema20", "ema50", "ma200", "supertrend", "breakout", "fvg", ...fs.readFileSync(new URL("patterns.py", import.meta.url), "utf8").match(/^IDS = \[([^\]]+)\]/m)[1].match(/\w+/g)];
const open = (name, Kind) => { const b = fs.readFileSync(new URL(name, HOME)); return new Kind(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

function study(frame, kind) {
  if (!fs.existsSync(new URL(`${frame}-${kind}.t`, HOME))) return null;
  const t = open(`${frame}-${kind}.t`, Float64Array), x = open(`${frame}-${kind}.x`, Float32Array), all = new Map(), span = 24 * FRAMES[frame];
  let from = Infinity, to = 0;
  for (let k = 0; k < t.length; k++) {
    const o = k * WIDTH, v = o + 4;
    from = Math.min(from, t[k]); to = Math.max(to, t[k]);
    if (!(x[v + 6] > 0 && x[v + 16] > 0 && x[v + 26] >= 3 && x[v + 5] < 2)) continue; // The four checks: MA 200, Bitcoin, the indicators, and not far from the EMA 36.
    const names = IDS.filter((_, i) => ((i < 20 ? x[o] >> i : x[o + 1] >> (i - 20)) & 1));
    if (!names.length) continue;
    for (const id of [...names, "all"]) {
      const key = `${id}|${x[v]}`, s = all.get(key) || all.set(key, { n: 0, won: 0, made: 0, blocks: new Map() }).get(key), b = Math.floor(t[k] / span), made = x[o + 3] - FEE, c = s.blocks.get(b) || [0, 0];
      s.n++; s.won += x[o + 2]; s.made += made; c[0]++; c[1] += made; s.blocks.set(b, c);
    }
  }
  for (const s of all.values()) { s.avg = s.made / s.n; let e = 0; for (const [n, m] of s.blocks.values()) e += (m - s.avg * n) ** 2; s.t = s.made / Math.sqrt(e || 1); } // Setups of the same time count as one.
  return { all, from, to };
}
const out = {}, day = (t) => new Date(t * 1000).toISOString().slice(0, 7);
for (const frame of Object.keys(FRAMES)) {
  const older = study(frame, "older"), later = study(frame, "recent"), rows = {};
  for (const id of IDS) for (const way of [1, -1]) {
    const a = older?.all.get(`${id}|${way}`), b = later.all.get(`${id}|${way}`), ok = (s) => s && s.n >= 100 && s.avg > 0 && s.t >= 2;
    const put = (s) => (s ? [s.n, +(s.won / s.n).toFixed(3), +s.avg.toFixed(4)] : 0);
    if (a || b) rows[`${id}${way}`] = [put(a), put(b), ok(a) && ok(b) ? 1 : 0];
    if (ok(a) && ok(b)) console.log(`PASS ${frame} ${id} ${way > 0 ? "long" : "short"}: ${a.n} ${(a.won / a.n * 100).toFixed(1)}% ${(a.avg * 100).toFixed(2)}% t ${a.t.toFixed(1)} | ${b.n} ${(b.won / b.n * 100).toFixed(1)}% ${(b.avg * 100).toFixed(2)}% t ${b.t.toFixed(1)}`);
  }
  const sum = (r) => { if (!r) return "none"; const l = [1, -1].map((w) => r.all.get(`all|${w}`)).filter(Boolean), n = l.reduce((s, y) => s + y.n, 0); return `${day(r.from)}..${day(r.to)} n ${n} ${(l.reduce((s, y) => s + y.won, 0) / n * 100).toFixed(1)}% ${(l.reduce((s, y) => s + y.made, 0) / n * 100).toFixed(3)}%`; };
  console.log(frame, "| older", sum(older), "| later", sum(later));
  out[frame] = { older: older && [day(older.from), day(older.to)], later: [day(later.from), day(later.to)], rows };
}
fs.writeFileSync(new URL("../site/setup_tests.js", import.meta.url), `/* Made by tools/study_setup_bids.mjs. For each setup and side: [cases, share that won, average after fees] in the older and in the later period, then 1 when it passed both. */\nconst SETUP_TESTS = ${JSON.stringify(out)};\n/* A setup that passed is a signal on these coins only. On other coins it did not make money. */\nconst SETUP_COINS = new Set(${JSON.stringify(Object.keys(JSON.parse(fs.readFileSync(new URL("candles-4h-recent.json", HOME), "utf8"))).map((s) => s.replace(/USDT$/, "")).sort())});\n`);
