/* The training. It runs every hour, as soon as a new 1h candle has closed. It runs on GitHub (.github/workflows/train.yml), so no computer or phone has to be on.
   It tries every setup of the app, with every exit, on candles that did not exist when the rules were made. That is the only fair test: the old candles have been studied too often.
   Rules, fixed on 2026-12-29 before the first run:
   - Setups count from START, new coins from NEW_START, because the study of new coins used candles up to November 30.
   - Every signal of the 61 large coins counts by itself, with the four checks, the bid and the exits of the app, after 0.2% fees. Funding is not counted.
   - Something found here passes only with 100 trades or more, over 60 days or more, a profit, and t of 3.9 or more, because hundreds of things are tried at once. The setups in NAMED were chosen before, so for them t of 2 is enough.
   - Nothing becomes a signal by itself.
   For the rules in NAMED it also keeps why the losses lost (site/losses.js). That describes them. It changes no rule.
   Candles come from Binance's public archive. It is not the API, so there is no request limit, and a day is there around noon UTC of the next day.
   The hours after that come from Binance spot, which GitHub may read. When the futures day arrives, it replaces them, and the results are worked out again.
   Run: node tools/nightly.mjs. It writes data/training.json. */
import crypto from "node:crypto";
import fs from "node:fs";
import vm from "node:vm";
import zlib from "node:zlib";

const ROOT = new URL("../", import.meta.url), SITE = new URL("site/", ROOT), OUT = new URL(process.env.TRAIN_OUT || "data/training.json", ROOT);
const NOW = process.env.TRAIN_NOW ? Date.parse(process.env.TRAIN_NOW) / 1000 : Date.now() / 1000, DAY = 86400, utc = (s) => Date.parse(`${s}T00:00:00Z`) / 1000, iso = (t) => new Date(t * 1000).toISOString();
const START = utc(process.env.TRAIN_START || "2026-12-29"), NEW_START = utc("2026-12-01"), AGAIN = 30 * DAY; // Days older than AGAIN are finished and stay as they are.
const FRAMES = { "1h": 3600, "4h": 14400, "8h": 28800 }, WARM = 420, MONTHS = 7, LEAST = 100, GROUPS = 15, SURE = 3.9;
const NAMED = [["4h|tbreak-1|rr", "Trendline break short, 4h, Small stop"], ["4h|tbreak-1|even", "Trendline break short, 4h, Balanced"], ["4h|tbreak-1|half", "Trendline break short, 4h, Take half early"], ["4h|tbreak-1|sure", "Trendline break short, 4h, High win rate"], ["8h|tbreak-1|half", "Trendline break short, 8h, Take half early"], ["8h|coil-1|half", "Symmetrical triangle short, 8h, Take half early"], ["4h|play:range:rtrend1", "Range play, with the trend, long, 4h"], ["4h|play:range:rtrend-1", "Range play, with the trend, short, 4h"], ["4h|play:rektproof:best1", "RektProof, Best pair, long, 4h"], ["4h|play:rektproof:best-1", "RektProof, Best pair, short, 4h"]];
const FILES = "https://data.binance.vision/data/futures/um/", LIST = "https://s3-ap-northeast-1.amazonaws.com/data.binance.vision";

const KEPT = new URL(".cache/nightly/", ROOT), SPOT = "https://data-api.binance.vision/api/v3/klines", HOUR = 3600;

/* ---- Reading the archive ---- */
/* A file of the archive never changes, so it is kept and not read again. Lists do change. */
async function fetchFile(url) {
  const file = url.endsWith(".zip") && new URL(`${crypto.createHash("sha1").update(url).digest("hex")}.zip`, KEPT);
  if (file && fs.existsSync(file)) return fs.readFileSync(file);
  const got = await download(url);
  if (file && got) { fs.mkdirSync(KEPT, { recursive: true }); fs.writeFileSync(file, got); }
  return got;
}
async function download(url) {
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (r.status === 404) return null;
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      throw new Error(`HTTP ${r.status}`);
    } catch (e) { if (k === 4) throw new Error(`${url}: ${e.message}`); await new Promise((ok) => setTimeout(ok, 1000 * 2 ** k)); }
  }
}
function unzip(z) {
  const end = z.lastIndexOf(Buffer.from([0x50, 0x4b, 1, 2])), from = 30 + z.readUInt16LE(26) + z.readUInt16LE(28), data = z.subarray(from, from + z.readUInt32LE(end + 20));
  return (z.readUInt16LE(8) ? zlib.inflateRawSync(data) : data).toString();
}
/* [time, high, low, close, open], the order the app uses. */
const candles = (z) => (z ? unzip(z).split("\n").map((l) => l.split(",")).filter((c) => +c[0]).map((c) => [+c[0] / 1000, +c[2], +c[3], +c[4], +c[1]]) : []);
async function each(list, many, job) { const q = [...list.entries()], out = []; await Promise.all(Array.from({ length: many }, async () => { for (let x; (x = q.shift());) out[x[0]] = await job(x[1]); })); return out; }
async function folders(prefix) {
  const out = [];
  for (let mark = ""; ;) {
    const t = (await fetchFile(`${LIST}?delimiter=/&prefix=${prefix}${mark && `&marker=${encodeURIComponent(mark)}`}`)).toString();
    out.push(...[...t.matchAll(/<CommonPrefixes><Prefix>([^<]+)<\/Prefix>/g)].map((m) => m[1].split("/").at(-2)));
    if (!t.includes("<IsTruncated>true")) return out;
    mark = t.match(/<NextMarker>([^<]+)/)[1];
  }
}
const days = (from, to) => { const out = []; for (let t = from; t < to; t += DAY) out.push(iso(t).slice(0, 10)); return out; };
const daily = (s, f, d) => fetchFile(`${FILES}daily/klines/${encodeURIComponent(s)}/${f}/${encodeURIComponent(s)}-${f}-${d}.zip`).then(candles);
const ordered = (l) => [...new Map(l.flat().map((b) => [b[0], b])).values()].sort((a, b) => a[0] - b[0]);
/* Whole months where they exist, and single days for the rest. */
async function history(s, f) {
  const d = new Date(NOW * 1000), months = Array.from({ length: MONTHS + 1 }, (_, k) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - MONTHS + k, 1) / 1000);
  return ordered(await Promise.all(months.map(async (t, k) => {
    const next = months[k + 1] ?? Infinity, z = next < Infinity ? await fetchFile(`${FILES}monthly/klines/${s}/${f}/${s}-${f}-${iso(t).slice(0, 7)}.zip`) : null;
    if (z) return candles(z);
    return next < NOW - 10 * DAY ? [] : (await Promise.all(days(t, Math.min(next, NOW)).map((x) => daily(s, f, x)))).flat(); // An old month that is missing: the coin did not exist yet.
  })));
}
/* The closed hours that the archive does not have yet, from spot. pack: futures sell some coins in packs of 1,000. */
async function newest(s, bars, pack) {
  const from = bars.at(-1)[0] + HOUR, left = Math.floor((NOW - from) / HOUR);
  if (left < 1 || left > 240) return bars;
  try {
    const r = await fetch(`${SPOT}?symbol=${s}USDT&interval=1h&startTime=${from * 1000}&limit=${left + 1}`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) return bars; // Not every coin is on spot. It then waits for the archive.
    const more = (await r.json()).map((c) => [c[0] / 1000, +c[2] * pack, +c[3] * pack, +c[4] * pack, +c[1] * pack]).filter((c) => c[0] >= from && c[0] + HOUR <= NOW);
    return more[0]?.[0] === from && Math.abs(more[0][4] / bars.at(-1)[3] - 1) < 0.05 ? [...bars, ...more] : bars; // Another coin can have the same name on spot.
  } catch { return bars; }
}
/* Larger candles from smaller ones. Only complete ones. */
function larger(bars, size, small) {
  const out = [];
  for (const b of bars) { const t = Math.floor(b[0] / size) * size, l = out.at(-1); if (l?.[0] === t) { l[1] = Math.max(l[1], b[1]); l[2] = Math.min(l[2], b[2]); l[3] = b[3]; l[5]++; } else out.push([t, b[1], b[2], b[3], b[4], 1]); }
  if (out.length && out.at(-1)[5] < size / small) out.pop();
  return out.map((b) => b.slice(0, 5));
}

/* ---- The app's own code, without a page ---- */
function appCode() {
  const any = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => "" : k === "length" ? 0 : any()), apply: () => any(), construct: () => any(), set: () => true });
  const ctx = vm.createContext({ console, document: any(), window: any(), localStorage: { getItem: () => null, setItem() {} }, navigator: { onLine: true }, location: { hash: "" }, setInterval() {}, setTimeout() {}, clearTimeout() {}, addEventListener() {}, matchMedia: () => any(), fetch: () => new Promise(() => {}), CSS: any(), URL, Intl, getComputedStyle: () => any(), AbortSignal, performance, requestAnimationFrame() {}, WebSocket: function () {}, MutationObserver: function () { return any(); }, history: any(), innerWidth: 1200 });
  for (const [, f] of fs.readFileSync(new URL("index.html", SITE), "utf8").matchAll(/src="([^"?]+\.js)/g)) try { vm.runInContext(fs.readFileSync(new URL(f, SITE), "utf8"), ctx, { filename: f }); } catch (e) { if (!/app|calendar/.test(f)) throw new Error(`${f}: ${e.message}`); } // app.js starts the page, which is not here.
  return (code) => vm.runInContext(code, ctx);
}

const book = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : { start: iso(START).slice(0, 10), newStart: iso(NEW_START).slice(0, 10), days: {}, coins: {} };
if (book.shown && !process.env.TRAIN_FORCE && Math.floor(NOW / HOUR) * HOUR <= book.shown.through) { console.log("No new candle since the last training."); process.exit(0); }
const app = appCode(), COINS = JSON.parse(app("JSON.stringify([...SETUP_COINS])")), started = Date.now(), log = (...x) => console.log(`${((Date.now() - started) / 1000).toFixed(0)}s`, ...x);

/* ---- 1. Every setup on the large coins ---- */
const hours = new Map((await each([...new Set(["BTC", ...COINS])], 6, async (s) => { /* Futures sell some coins in packs of 1,000. */ const own = await history(`${s}USDT`, "1h"), pack = own.length ? 1 : 1000, bars = pack === 1 ? own : await history(`1000${s}USDT`, "1h"); return [s, bars.length ? await newest(s, bars, pack) : bars]; })).filter(([, b]) => b.length));
const last = Math.max(...[...hours.values()].map((b) => b.at(-1)[0] + 3600)), first = Math.max(START, Math.floor((last - AGAIN) / DAY) * DAY);
log("coins with candles", hours.size, "of", COINS.length, "| candles until", iso(last), "| up to date", [...hours.values()].filter((b) => b.at(-1)[0] + HOUR === last).length);
if (hours.size < COINS.length * 0.8 || last < NOW - 4 * DAY) throw new Error("Too few candles, so nothing is counted today.");
app(`const NAMED_IDS = new Set(${JSON.stringify(NAMED.map(([id]) => id))});`);
app(`function train(s, frame, bars, lead, from) {
  const why = (id, b) => { if (!NAMED_IDS.has(id)) return null; const r = readLoss(lossBid({ ...b, entry: Math.abs(b.entry), stop: Math.abs(b.stop), target: Math.abs(b.target), stop0: b.stop0 === undefined ? undefined : Math.abs(b.stop0) }), bars, s === "BTC" ? null : lead); return r && [r.kind, r.against ? 1 : 0]; };
  const out = [], x = kitLines(bars), sides = guideSides(bars, x[1], s, frame), ma = averageLine(lead.map((b) => b[3]), MA_LONG), btc = new Map(lead.map((b, i) => [b[0], b[3] > ma[i]]).slice(MA_LONG - 1));
  kit.view = "setupbids";
  for (let i = MA_LONG + 11; i < bars.length; i++) {
    const t = bars[i][0], a = x[1].atr[i];
    if (closeOf(frame, t) < from || !(a > 0)) continue;
    for (const way of [1, -1]) {
      const checks = bidChecks(x, sides, btc, way, i, t);
      if (!checks.every(([ok]) => ok)) continue;
      const was = setupsAt(x[way], i - 1), ids = setupsAt(x[way], i).filter((id) => !was.includes(id));
      if (!ids.length) continue;
      for (const exit of Object.keys(SETUP_EXITS)) {
        kit.exit = exit;
        const plan = exitNow(), better = frame === TRY_FRAME ? SETUP_PLAN.tryOut : SETUP_PLAN.better, entry = bars[i][3] - way * better * a;
        const b = setupEnd({ i, t, way, entry, target: entry + way * plan.reach * a, stop: entry - way * plan.risk * a, half: plan.half && entry + way * plan.half * a }, bars, frame);
        if (b.made !== undefined) for (const id of ids) { const k = frame + "|" + id + way + "|" + exit; out.push([k, closeOf(frame, t), b.made, why(k, b)]); }
      }
    }
  }
  if (frame === "4h") for (const view of ["range", "rektproof"]) for (const b of playBids(bars, bars.length - 1, PLAY_TABS[view]().finders)) if (b.made !== undefined && b.t + 14400 >= from) { const k = frame + "|play:" + view + ":" + b.id + b.way; out.push([k, b.t + 14400, b.made, why(k, b)]); }
  if (frame === "4h") for (const b of mixBids(playBids(bars, bars.length - 1, REKT_TAB.finders).map((b) => ({ ...b, endAt: b.end, entry: b.way * b.entry })), MIX_BEST, 2)) if (b.made !== undefined && b.t + 14400 >= from) { const k = frame + "|play:rektproof:best" + b.way; out.push([k, b.t + 14400, b.made, why(k, b)]); }
  return JSON.stringify(out);
}`);
const run = app("train"), fresh = {}, causes = {}, KINDS = JSON.parse(app("JSON.stringify(LOSS_KINDS)")); // causes: for each day and rule, the losses of each kind, then how many losses and wins had Bitcoin against them.
let trades = 0;
for (const [frame, size] of Object.entries(FRAMES)) {
  const cut = (b) => larger(b, size, 3600).slice(-(WARM + Math.ceil(AGAIN / size) + 60)), lead = cut(hours.get("BTC"));
  for (const s of COINS) {
    const bars = cut(hours.get(s) || []);
    if (bars.length <= 230) continue;
    for (const [id, t, made, why] of JSON.parse(run(s, frame, bars, lead, first))) { // A day keeps, for each rule: trades, wins, and the sum of the results.
      const d = iso(t).slice(0, 10), x = ((fresh[d] ??= {})[id] ??= [0, 0, 0]);
      x[0]++; x[1] += made > 0 ? 1 : 0; x[2] += made; trades++;
      if (why) { const y = ((causes[d] ??= {})[id] ??= Array(KINDS.length + 2).fill(0)); if (why[0] !== "win") y[KINDS.indexOf(why[0])]++; y[KINDS.length + (why[0] === "win" ? 1 : 0)] += why[1]; }
    }
  }
  log(frame, "done");
}
for (const d of Object.keys(book.days)) if (utc(d) >= first) { delete book.days[d]; delete book.causes?.[d]; } // These days are worked out again, because their open trades may have ended.
for (const [d, rules] of Object.entries(fresh)) if (utc(d) >= first) { for (const x of Object.values(rules)) x[2] = +x[2].toFixed(5); book.days[d] = rules; }
book.causes = { ...book.causes, ...Object.fromEntries(Object.entries(causes).filter(([d]) => utc(d) >= first)) };

/* ---- 2. New coins: short about a day after the listing, from the study of 2026-12-28 ---- */
/* The first candle from 12 to 28 hours where sellers are ahead since the listing. Take profit 20%, stop 20% or 10%, at most 14 days. The page leaves out stocks, because only it can ask Binance what kind each one is. */
const known = new Set(await folders("data/futures/um/monthly/klines/")), here = (await folders("data/futures/um/daily/klines/")).filter((s) => s.endsWith("USDT"));
for (const s of here) if (!known.has(s) && !book.coins[s]) book.coins[s] = {};
let looked = 0;
await each(Object.entries(book.coins).filter(([, c]) => !c.done), 6, async ([s, c]) => {
  looked++;
  const from = c.listed ? c.listed - DAY : NOW - 45 * DAY, z = (await Promise.all(days(Math.floor(from / DAY) * DAY, Math.min(NOW, from + 46 * DAY)).map((d) => fetchFile(`${FILES}daily/klines/${encodeURIComponent(s)}/4h/${encodeURIComponent(s)}-4h-${d}.zip`)))).filter(Boolean);
  const rows = [...new Map(z.flatMap((f) => unzip(f).split("\n")).map((l) => l.split(",").map(Number)).filter((r) => r[0]).map((r) => [r[0], r])).values()].sort((a, b) => a[0] - b[0]);
  if (!rows.length) return;
  c.listed = rows[0][0] / 1000;
  if (c.listed < NEW_START || c.listed < NOW - 44 * DAY && !c.at) return void (c.done = 1, c.old = 1); // Listed before the test began.
  let all = 0, buys = 0, i = -1;
  for (let k = 0; k < Math.min(rows.length, 7) && i < 0; k++) { all += rows[k][7]; buys += rows[k][10]; if (k >= 2 && buys / all <= 0.5) i = k; }
  if (i < 0) { if (rows.length >= 7) { c.done = 1; c.skip = 1; } return; }
  const e = rows[i][4]; c.at = rows[i][0] / 1000 + 14400; c.entry = e; c.made = {};
  for (const stop of [20, 10]) for (let k = i + 1; k < rows.length; k++) {
    const [, open, high, low, close] = rows[k], up = e * (1 + stop / 100), exit = high >= up ? Math.max(up, open) : low <= e * 0.8 ? e * 0.8 : k === i + 84 ? close : 0;
    if (exit) { c.made[stop] = +(1 - exit / e - 0.002).toFixed(5); break; }
  }
  if (c.made[20] !== undefined && c.made[10] !== undefined) c.done = 1;
});
for (const s of Object.keys(book.coins)) if (book.coins[s].old && known.has(s)) delete book.coins[s];
log("new coins looked at", looked, "| in the test", Object.values(book.coins).filter((c) => c.at).length);

/* ---- 3. The result so far ---- */
/* Trades of the same four days often move together, so they count as one group. */
const sums = new Map();
for (const [d, rules] of Object.entries(book.days)) for (const [id, [n, won, made]] of Object.entries(rules)) { const x = sums.get(id) || sums.set(id, { n: 0, won: 0, made: 0, groups: new Map() }).get(id), g = Math.floor(utc(d) / DAY / 4), y = x.groups.get(g) || [0, 0]; x.n += n; x.won += won; x.made += made; x.groups.set(g, [y[0] + n, y[1] + made]); }
const told = (id, name) => { const x = sums.get(id); if (!x) return { id, name, n: 0 }; const avg = x.made / x.n; let e = 0; for (const [n, m] of x.groups.values()) e += (m - avg * n) ** 2; return { id, name, n: x.n, groups: x.groups.size, won: +(x.won / x.n).toFixed(4), each: +avg.toFixed(5), t: x.groups.size > 3 && e > 0 ? +(x.made / Math.sqrt(e)).toFixed(2) : 0 }; };
const whyOf = (id) => { const l = Object.values(book.causes).map((x) => x[id]).filter(Boolean); return l.length ? { why: l.reduce((a, x) => a.map((v, i) => v + x[i])) } : {}; };
const others = [...sums.keys()].filter((id) => !NAMED.some(([n]) => n === id)).map((id) => told(id)), named = NAMED.map(([id, name]) => ({ ...told(id, name), ...whyOf(id), ok: 0 })).map((x) => ({ ...x, ok: x.n >= LEAST && x.groups >= GROUPS && x.each > 0 && x.t >= 2 ? 1 : 0 }));
book.shown = { at: Math.floor(NOW), through: last, start: book.start, newStart: book.newStart, days: Object.keys(book.days).length, coins: hours.size, tried: sums.size, trades: [...sums.values()].reduce((a, x) => a + x.n, 0), least: LEAST, named,
  best: others.filter((x) => x.n >= 30 && x.each > 0).sort((a, b) => b.t - a.t || b.each - a.each).slice(0, 5), passed: others.filter((x) => x.n >= LEAST && x.groups >= GROUPS && x.each > 0 && x.t >= SURE), fresh: Object.entries(book.coins).filter(([, c]) => c.at).map(([s, c]) => [s.replace(/USDT$/, ""), c.at, c.entry, c.made[20] ?? null, c.made[10] ?? null]).sort((a, b) => b[1] - a[1]) };
fs.writeFileSync(OUT, `${JSON.stringify(book)}\n`);
log("trades worked out", trades, "| rules", sums.size, "| passed", book.shown.passed.length, "| file", fs.statSync(OUT).size);
for (const x of named) console.log(" ", x.name, x.n, x.n ? `${(x.won * 100).toFixed(1)}% ${(x.each * 100).toFixed(2)}% t ${x.t}` : "");
