"use strict";
/* The platform the Tools page reads: every coin it lists, its prices and its candles, straight from the platform's own public data.
   Some networks block some platforms. Then the coin list comes from CoinGecko and the candles from Binance, for the coins both have. */
const USDT_END = /^(.+?)[-_]?USDT$/;
/* rush is read at the moment of the call. */
async function getFrom(g, url, units = 1, rush = feed.rush) { const r = await ask(g, url, units, rush); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }
const limits = { futures: newGate("futuresPause", 1500, 60000, `${FUTURES}/fapi/v1/ping`) /* Binance allows 2400 a minute for everyone on the same network. So this page stays well below it, and leaves room for another tab or phone. */, okx: newGate("okxPause", 30, 2000, "https://www.okx.com/api/v5/public/time", "OKX"), bybit: newGate("bybitPause", 250, 5000, "https://api.bybit.com/v5/market/time", "Bybit"), bitget: newGate("bitgetPause", 14, 1000, "https://api.bitget.com/api/v2/public/time", "Bitget"), gate: newGate("gatePause", 170, 10000, "https://api.gateio.ws/api/v4/spot/time", "Gate"), htx: newGate("htxPause", 100, 3000, "https://api.hbdm.com/api/v1/timestamp", "HTX") };
limits.futures.front = 1.2; limits.gate.front = 1.1;
const table1 = (o) => (f) => o[f];
const listRow = (id, s, p, q) => ({ id, s, p: +p, q: +q || 0 });
/* BTC-USDT-270326 and BTCUSDT_270326 are contracts that end on 26 March 2027. */
function dated(id) { const m = /^([A-Z0-9]+?)[-_]?USDT[-_](\d\d)(\d\d)(\d\d)$/.exec(id); return m && Date.UTC(2000 + +m[2], m[3] - 1, +m[4], 8) > Date.now() ? `${m[1]} ${+m[4]} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m[3] - 1]} ${2000 + +m[2]}` : null; }
const named = (kind) => (id) => (kind === "futures" ? dated(id) : (USDT_END.exec(id) || [])[1] || null);
const ok1 = (r) => { if (r.code !== undefined && !/^0+$/.test(String(r.code)) || r.retCode) throw new Error("refused"); return r; };
const ok2 = (r) => { if (r.status !== "ok") throw new Error("refused"); return r; };
const rowsOf = (rows, kind, id, p, q) => rows.map((r) => { const s = named(kind)(r[id]); return s && +r[p] > 0 ? listRow(r[id], s, r[p], typeof q === "function" ? q(r) : r[q]) : null; }).filter(Boolean);
/* The futures coins of Binance. The last list is kept, so the page also opens in a minute when Binance is busy. After 5 minutes without an answer the list is not used any more. */
async function keptList(kind, read) {
  const key = `futuresList-${kind}`;
  try {
    const rows = await read();
    feed.down = 0; feed.kept = false;
    try { localStorage.setItem(key, JSON.stringify([Date.now(), rows.map((r) => [r.id, r.s, r.p, Math.round(r.q)])])); } catch { /* No room. */ }
    return rows;
  } catch (e) {
    feed.down ||= Date.now();
    let old = null;
    try { old = JSON.parse(localStorage.getItem(key)); } catch { /* None yet. */ }
    if (!old || Date.now() - old[0] > 259200000 || Date.now() - feed.down > 300000) throw e;
    feed.kept = true;
    return old[1].map((r) => listRow(...r));
  }
}
/* The prices of all Binance futures, sent by Binance itself every second. They do not count as requests, so they stay live when Binance refuses requests. */
const TAPE = "wss://fstream.binance.com/market/ws/!miniTicker@arr", tape = { ws: null, at: 0, synced: false, painted: 0, tries: 0, next: 0 };
const tapeWanted = () => feed.src === "binance" && feed.srcKind === "perp" && feed.list.size > 0 && !document.hidden && kit.root?.isConnected;
const tapeLive = () => Boolean(tape.ws) && Date.now() - tape.at < 6000 && tapeWanted();
function runTape() {
  if (tape.ws && (!tapeWanted() || Date.now() - tape.at > 20000)) { const old = tape.ws; tape.ws = null; old.close(); }
  if (tape.ws || !tapeWanted() || Date.now() < tape.next) return;
  const ws = tape.ws = new WebSocket(TAPE);
  tape.at = Date.now() - 6000; tape.synced = false;
  ws.onmessage = (e) => {
    if (ws !== tape.ws || feed.src !== "binance" || feed.srcKind !== "perp") return;
    let rows; try { rows = JSON.parse(e.data); } catch { return; }
    if (!Array.isArray(rows)) return;
    if (tape.list !== feed.list) { tape.list = feed.list; tape.names = new Map([...feed.list.values()].map((r) => [r.id, r.s])); }
    for (const x of rows) { const s = tape.names.get(x.s); if (s && +x.c > 0) feed.prices.set(s, +x.c); }
    tape.at = feed.priced = Date.now(); tape.tries = 0;
  };
  ws.onclose = () => { if (ws !== tape.ws) return; tape.ws = null; tape.next = Date.now() + Math.min(60, 2 ** tape.tries++) * 1000; };
}
/* native: the candle sizes the platform has, in its own words. The rest are joined from smaller ones. max: candles in one answer. Every candle becomes [time, high, low, close, open]. */
const PLATFORMS = {
  binance: { name: "Binance", kinds: ["perp", "spot"], max: 1000,
    native: (f) => (f === "45m" || f === "3h" ? null : f),
    list: async (kind) => (kind === "spot" ? rowsOf((await getFrom(gate, `${REST}/ticker/24hr?type=MINI`, 80)).filter((r) => r.count && Date.now() - r.closeTime < 86400000), kind, "symbol", "lastPrice", "quoteVolume")
      : keptList(kind, async () => rowsOf((await getFrom(limits.futures, `${FUTURES}/fapi/v1/ticker/24hr`, 40, true)).filter((r) => Date.now() - r.closeTime < 86400000), kind, "symbol", "lastPrice", "quoteVolume"))),
    prices: async (kind) => (kind === "spot" ? await getFrom(gate, `${REST}/ticker/price`, 4, true) : await getFrom(limits.futures, `${FUTURES}/fapi/v1/ticker/price`, 2, true)).map((r) => [r.symbol, +r.price]),
    candles: async (id, kind, f, n, end) => (await getFrom(kind === "spot" ? gate : limits.futures, `${kind === "spot" ? REST : `${FUTURES}/fapi/v1`}/klines?symbol=${encodeURIComponent(id)}&interval=${f}&limit=${n}${end ? `&endTime=${end * 1000 - 1}` : ""}`, kind === "spot" ? 2 : n < 100 ? 1 : n < 500 ? 2 : n <= 1000 ? 5 : 10)).map((r) => [r[0] / 1000, +r[2], +r[3], +r[4], +r[1]]) },
  okx: { name: "OKX", kinds: ["perp", "spot"], max: 300,
    native: table1({ "1m": "1m", "3m": "3m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1H", "2h": "2H", "4h": "4H", "1d": "1Dutc", "1w": "1Wutc", "1M": "1Mutc" }),
    list: async (kind) => rowsOf(ok1(await getFrom(limits.okx, `https://www.okx.com/api/v5/market/tickers?instType=${{ perp: "SWAP", futures: "FUTURES", spot: "SPOT" }[kind]}`)).data.map((r) => ({ ...r, key: kind === "perp" ? r.instId.replace(/-SWAP$/, "") : r.instId })), kind, "key", "last", (r) => (kind === "spot" ? r.volCcy24h : r.volCcy24h * r.last)).map((r) => (kind === "perp" ? { ...r, id: `${r.id}-SWAP` } : r)),
    candles: async (id, kind, f, n, end) => ok1(await getFrom(limits.okx, `https://www.okx.com/api/v5/market/${end ? "history-" : ""}candles?instId=${id}&bar=${f}&limit=${end ? Math.min(n, 100) : n}${end ? `&after=${end * 1000}` : ""}`)).data.map((r) => [r[0] / 1000, +r[2], +r[3], +r[4], +r[1]]).reverse() },
  bybit: { name: "Bybit", kinds: ["perp", "spot"], max: 1000,
    native: table1({ "1m": "1", "3m": "3", "5m": "5", "15m": "15", "30m": "30", "1h": "60", "2h": "120", "4h": "240", "1d": "D", "1w": "W", "1M": "M" }),
    list: async (kind) => { // Dated ones are named BTCUSDT-26MAR27.
      const rows = ok1(await getFrom(limits.bybit, `https://api.bybit.com/v5/market/tickers?category=${kind === "spot" ? "spot" : "linear"}`)).result.list;
      if (kind !== "futures") return rowsOf(rows, kind, "symbol", "lastPrice", "turnover24h");
      return rows.map((r) => { const m = /^([A-Z0-9]+?)(?:USDT)?-(\d{1,2})([A-Z]{3})(\d\d)$/.exec(r.symbol); return m && +r.lastPrice > 0 ? listRow(r.symbol, `${m[1]} ${+m[2]} ${m[3][0]}${m[3].slice(1).toLowerCase()} 20${m[4]}`, r.lastPrice, r.turnover24h) : null; }).filter(Boolean);
    },
    candles: async (id, kind, f, n, end) => ok1(await getFrom(limits.bybit, `https://api.bybit.com/v5/market/kline?category=${kind === "spot" ? "spot" : "linear"}&symbol=${id}&interval=${f}&limit=${n}${end ? `&end=${end * 1000 - 1}` : ""}`)).result.list.map((r) => [r[0] / 1000, +r[2], +r[3], +r[4], +r[1]]).reverse() },
  bitget: { name: "Bitget", kinds: ["perp", "spot"], max: 1000,
    native: (f, kind) => (kind === "spot" ? { "1m": "1min", "3m": "3min", "5m": "5min", "15m": "15min", "30m": "30min", "1h": "1h", "4h": "4h", "1d": "1Dutc", "1w": "1Wutc", "1M": "1Mutc" } : { "1m": "1m", "3m": "3m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1H", "4h": "4H", "1d": "1Dutc", "1w": "1Wutc", "1M": "1Mutc" })[f],
    list: async (kind) => rowsOf(ok1(await getFrom(limits.bitget, `https://api.bitget.com/api/v2/${kind === "spot" ? "spot/market/tickers" : "mix/market/tickers?productType=USDT-FUTURES"}`)).data, kind, "symbol", "lastPr", "quoteVolume"),
    candles: async (id, kind, f, n, end) => ok1(await getFrom(limits.bitget, `https://api.bitget.com/api/v2/${kind === "spot" ? "spot" : "mix"}/market/candles?symbol=${id}${kind === "spot" ? "" : "&productType=usdt-futures"}&granularity=${f}&limit=${n}${end ? `&endTime=${end * 1000}` : ""}`)).data.map((r) => [r[0] / 1000, +r[2], +r[3], +r[4], +r[1]]).sort((a, b) => a[0] - b[0]).filter((b) => !end || b[0] < end) },
  gate: { name: "Gate", kinds: ["perp", "spot"], max: 1000,
    native: table1({ "1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1h", "4h": "4h", "1d": "1d" }),
    list: async (kind) => { const rows = await getFrom(limits.gate, `https://api.gateio.ws/api/v4/${kind === "spot" ? "spot" : "futures/usdt"}/tickers`); return kind === "spot" ? rowsOf(rows.filter((r) => +r.quote_volume > 0 && !/\d[LS]_USDT$/.test(r.currency_pair)), kind, "currency_pair", "last", "quote_volume") : rowsOf(rows.filter((r) => +r.volume_24h_quote > 0), kind, "contract", "last", "volume_24h_quote"); },
    candles: async (id, kind, f, n, end) => { const step = KIT_FRAMES[f] || 86400, range = end ? `&from=${end - n * step}&to=${end - 1}` : `&limit=${n}`; return kind === "spot" ? (await getFrom(limits.gate, `https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${encodeURIComponent(id)}&interval=${f}${range}`)).map((r) => [+r[0], +r[3], +r[4], +r[2], +r[5]])
      : (await getFrom(limits.gate, `https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract=${encodeURIComponent(id)}&interval=${f}${range}`)).map((r) => [r.t, +r.h, +r.l, +r.c, +r.o]); } },
  htx: { name: "HTX", kinds: ["perp"], max: 1000, join: { "1d": ["4h", 6], "1w": ["4h", 42], "1M": ["4h", 186] }, // Its day starts at 16:00 UTC, so days are joined from 4h candles.
    native: table1({ "1m": "1min", "5m": "5min", "15m": "15min", "30m": "30min", "1h": "60min", "4h": "4hour" }),
    list: async (kind) => rowsOf(ok2(await getFrom(limits.htx, "https://api.hbdm.com/linear-swap-ex/market/detail/batch_merged?business_type=swap")).ticks, kind, "contract_code", "close", "trade_turnover"),
    candles: async (id, kind, f, n, end) => { const step = { "60min": 3600, "4hour": 14400 }[f] || parseInt(f, 10) * 60; return ok2(await getFrom(limits.htx, `https://api.hbdm.com/linear-swap-ex/market/history/kline?contract_code=${encodeURIComponent(id)}&period=${f}${end ? `&from=${end - n * step}&to=${end - 1}` : `&size=${n}`}`)).data.map((r) => [r.id, +r.high, +r.low, +r.close, +r.open]); } },
  bingx: { name: "BingX", kinds: ["perp", "spot"], max: 0 }, // BingX does not let websites read its data, on any network.
  ourbit: { name: "Ourbit", kinds: ["perp", "spot"], max: 0 }, // Only its live futures prices can be read (ourbit.js).
};
/* Seconds between two price updates. Some platforms send a large answer each time, so they are asked less often. */
const EVERY = { binance: 3, okx: 5, bybit: 10, bitget: 10, gate: 10, htx: 10 };
/* Futures with an end date can still be read, but no platform offers them now: too few have enough candles. To bring them back, add "futures" to its kinds. */
const FEED_KINDS = { perp: "Perpetual", futures: "Futures with end date", spot: "Spot" };
const feed = { ex: "binance", kind: "perp", top: "all", src: null, srcKind: "perp", list: new Map(), prices: new Map(), priced: 0, missing: [], at: 0, run: 0, note: "", opening: null, rush: false, late: null, falls: 0, down: 0, kept: false };
try { const [ex, kind, top] = (localStorage.getItem("toolsMarket") || "").split("|"); if (PLATFORMS[ex]) Object.assign(feed, { ex, kind: PLATFORMS[ex].kinds.includes(kind) ? kind : "perp" }); if (top === "100") feed.top = top; } catch { /* Starts on Binance perpetual. */ }
const feedName = () => `${PLATFORMS[feed.ex].name} ${{ perp: "perpetual", futures: "futures", spot: "spot" }[feed.kind]}`;
const byVolume = (rows) => new Map([...rows].sort((a, b) => b.q - a.q).map((r) => [r.s, r]));
const sourceOf = (src, kind) => `${PLATFORMS[src].name} ${{ perp: "futures", futures: "futures", spot: "spot" }[kind]}`;
/* One lost request is common on a phone, so it is tried once more right away. */
async function twice(read) { try { return await read(); } catch { await new Promise((done) => setTimeout(done, 1500)); return read(); } }
const within = (ms, job) => Promise.race([job, new Promise((_, no) => setTimeout(() => no(new Error("too slow")), ms))]);
/* Platforms that did not answer on this network, remembered for a day so nobody waits for them again. They are still asked in the background. */
function blockedHere() { try { const o = JSON.parse(localStorage.getItem("blockedPlatforms") || "{}"); return Object.keys(o).filter((ex) => Date.now() - o[ex] < 86400000); } catch { return []; } }
function setBlocked(ex, yes) {
  if (yes === blockedHere().includes(ex)) return;
  try { const o = JSON.parse(localStorage.getItem("blockedPlatforms") || "{}"); if (yes) o[ex] = Date.now(); else delete o[ex]; localStorage.setItem("blockedPlatforms", JSON.stringify(o)); } catch { /* It is asked again next time. */ }
  feed.redraw?.();
}
/* The platform's own list, or null when it does not answer in time. If it answers later, the page moves to its own data. */
async function ownList(ex, kind) {
  const had = feed.late;
  feed.late = null;
  if (had && had.ex === ex && had.kind === kind) return had.rows;
  const known = blockedHere().includes(ex), read = () => PLATFORMS[ex].list(kind);
  const job = (known ? read() : twice(read)).then((rows) => (rows.length || kind === "futures" ? rows : null)).catch(() => null).then((rows) => { if (rows) setBlocked(ex, false); else if (navigator.onLine) setBlocked(ex, true); return rows; });
  const rows = known ? null : await within(2000, job).catch(() => { setBlocked(ex, true); return null; }); // Forgotten again as soon as it answers.
  if (!rows) job.then(async (late) => {
    if (!late) return;
    try { await feed.opening; } catch { /* Read again below. */ }
    if (feed.ex !== ex || feed.kind !== kind || feed.src === ex) return;
    Object.assign(feed, { at: 1, opening: null, run: feed.run + 1, late: { ex, kind, rows: late } });
    kit.data = new Map(); // Candles of two sources are never mixed.
    if (kit.root?.isConnected) loadKit();
  });
  return rows;
}
/* Another platform with its own coins, prices and candles, for when Binance does not answer. */
async function backup(kind) {
  for (const ex of ["gate", "htx"]) if (PLATFORMS[ex].kinds.includes(kind)) try { const rows = await within(8000, PLATFORMS[ex].list(kind)); if (rows.length > 50) return [ex, rows, `Binance is not answering, so the coins, prices and candles here come from ${PLATFORMS[ex].name}. The app goes back to Binance by itself.`]; } catch { /* The next one. */ }
  return null;
}
/* Reads the coin list of the chosen platform. A new listing appears here within 10 minutes. */
function openFeed() {
  if (feed.opening) return feed.opening;
  if (feed.list.size && Date.now() - feed.at < 600000) return Promise.resolve();
  const run = feed.run, { ex, kind } = feed, own = PLATFORMS[ex], skip = new Set(app.live.exclude);
  const job = (async () => {
    let rows = null, src = ex, srcKind = kind, missing = [], note = "";
    if (own.list && ex !== "binance") rows = await ownList(ex, kind);
    else if (own.list) try { rows = await (paused(limits.futures) ? (f) => f() : twice)(() => own.list(kind)); if (!rows.length && kind !== "futures") throw new Error("no coins"); } catch { rows = null; }
    /* Prices must match Binance, so the app first waits for it. After 2.5 minutes it takes Binance spot, and another platform only when that is silent too. */
    if (!rows && ex === "binance" && kind === "perp" && Date.now() - feed.down < 150000) throw new Error("wait");
    if (!rows && ex === "binance" && kind === "perp") try {
      const all = app.live.markets?.find((x) => x.id === ex)?.perp || [];
      rows = await PLATFORMS.binance.list("spot"); srcKind = "spot"; missing = all.filter((s) => !rows.some((r) => bare(r.s)[0] === bare(s)[0])).sort();
      note = "Binance futures did not answer, so the coins, prices and candles here come from Binance spot. They can differ a little from the futures price. The app will try futures again in 2 minutes.";
    } catch { rows = null; srcKind = kind; missing = []; }
    const other = !rows && ex === "binance" && await backup(kind);
    if (other) [src, rows, note] = other;
    if (!rows && ex !== "binance") {
      let off = null;
      const through = await throughBinance(ex, kind).catch(() => null), spare = through ? null : await backup(kind);
      if (!through && !spare) throw new Error("no list");
      if (spare) [src, rows] = spare; else { [rows, missing, srcKind, off] = through; src = "binance"; }
      note = !spare && ourbitOn() && obit.full ? `The large coins marked “Ourbit candles” use the candles and live prices of Ourbit, from 1h to 1W. Other coins and smaller timeframes use ${sourceOf(src, srcKind)}, because Ourbit does not let apps read those.${off !== null ? ` For half of the coins, the two prices are less than ${off < 0.0005 ? "0.05" : (off * 100).toFixed(2)}% apart.` : ""} Small coins can differ more, so check the price on Ourbit before you trade.` : spare ? `${own.name} and Binance are not answering, so the coins, prices and candles here come from ${PLATFORMS[src].name}.` : `${own.list ? `This network does not let ${own.name} through` : `${own.name} does not let websites read its data`}, so you see the coins of ${own.name} with the prices and candles of ${sourceOf(src, srcKind)}.${off !== null ? ` For half of the coins, the prices of the two are less than ${off < 0.0005 ? "0.05" : (off * 100).toFixed(2)}% apart, by CoinGecko.` : ""} Check the price on ${own.name} before you trade.${own.list ? ` The TradingView chart of each coin shows the price of ${own.name} itself.` : ""}`;
    }
    if (run !== feed.run) return;
    if (!rows) throw new Error("no list");
    if (feed.at && (src !== feed.src || srcKind !== feed.srcKind)) { feed.run++; feed.prices = new Map(); kit.data = new Map(); } // Candles of two sources are never mixed.
    if (other) feed.falls++; // Each time Binance refuses, the app stays a little longer on the other platform: 2 minutes, then 4, 6, 8 and 10.
    Object.assign(feed, { src, srcKind, missing, note, at: Date.now() + (other ? Math.min(10, 2 * feed.falls) * 60000 - 600000 : feed.kept && src === "binance" && srcKind === "perp" ? -540000 : srcKind !== kind && ex === "binance" ? -480000 : 0), list: byVolume(rows.filter((r) => !skip.has(r.s))) });
    for (const r of feed.list.values()) feed.prices.set(r.s, r.p);
    feed.priced = Date.now();
  })().finally(() => { if (feed.opening === job) feed.opening = null; });
  return (feed.opening = job);
}
/* Coins with the same name can be different coins, so the price has to agree within 10%. */
async function throughBinance(ex, kind) {
  const sent = ex === "ourbit" && kind === "perp" ? await ourbitList().catch(() => null) : null, asked = !sent && kind === "perp" && GECKO[ex] ? within(3000, get(`https://api.coingecko.com/api/v3/derivatives/exchanges/${GECKO[ex]}?include_tickers=unexpired`)).catch(() => null) : null;
  let kindHere = "perp", here = null, off = null;
  if (kind === "spot") { here = await twice(() => PLATFORMS.binance.list("spot")).catch(() => null); if (here) kindHere = "spot"; } // Spot is compared with spot.
  const perp = here ? null : twice(() => PLATFORMS.binance.list("perp")).catch(() => null);
  here ||= await within(1500, perp).catch(() => null);
  if (!here) { // Spot is asked while the futures get more time, so it is ready when they fail.
    const spot = PLATFORMS.binance.list("spot").catch(() => null);
    here = await within(2500, perp).catch(() => null);
    if (!here) { here = await spot || await perp; if (here && here === await spot) kindHere = "spot"; }
    if (!here) throw new Error("no list");
  }
  const by = new Map(), put = (k, r, p) => by.set(k, [...(by.get(k) || []), [r, p]]);
  for (const r of here) { const [coin, size] = bare(r.s); put(coin, r, r.p / size); if (size > 1) put(r.s, r, r.p); }
  const m = (app.live.markets || []).find((x) => x.id === ex) || {}, rows = new Map(), missing = [];
  let found = sent;
  if (asked) try { found = new Map((await asked).tickers.filter((r) => r.contract_type === "perpetual" && r.target === "USDT" && +(r.converted_last?.usd || 0)).map((r) => [r.base.toUpperCase(), +r.last >= 1 ? +r.last : +r.converted_last.usd])); } catch { /* The tracker's list below. */ }
  if (kind === "futures") return [[], [], kindHere, null];
  if (found && found.size > 50) { const gaps = []; for (const [s, p] of found) { const [coin, size] = bare(s), hit = [[coin, p / size], [s, p]].flatMap(([k, q]) => (by.get(k) || []).filter(([, b]) => q / b > 0.9 && q / b < 1.1))[0]; if (hit) { rows.set(hit[0].s, hit[0]); if (sent) ourbitPair(hit[0].s, s, hit[0].p, p); if (p >= 1) gaps.push(Math.min(...[p / size, p].map((q) => Math.abs(q / hit[1] - 1)))); } else missing.push(s); } gaps.sort((a, b) => a - b); if (gaps.length > 50) off = gaps[gaps.length >> 1]; }
  else { for (const s of m[kind] || []) { const hit = (by.get(bare(s)[0]) || [])[0]; if (hit) rows.set(hit[0].s, hit[0]); else missing.push(s); } missing.push(...(m[`${kind}Rest`] || [])); }
  return [[...rows.values()], [...new Set(missing)].sort(), kindHere, off];
}
async function pollPrices() {
  if (!feed.list.size || paused(gateOf())) return false;
  const run = feed.run, p = PLATFORMS[feed.src], rows = p.prices ? await p.prices(feed.srcKind) : (await p.list(feed.srcKind)).map((r) => [r.id, r.p]);
  if (run !== feed.run) return false;
  const now = new Map(rows);
  for (const r of feed.list.values()) if (now.get(r.id) > 0) feed.prices.set(r.s, now.get(r.id));
  feed.priced = Date.now();
  return true;
}
const gateOf = () => (!feed.src || (feed.src === "binance" && feed.srcKind === "spot") ? gate : feed.src === "binance" ? limits.futures : limits[feed.src]);
/* Where a candle of this size starts. Weeks start on Monday, all in UTC. */
function startOf(frame, t) {
  if (frame === "1M") { const d = new Date(t * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth()) / 1000; }
  const step = KIT_FRAMES[frame], from = frame === "1w" ? 345600 : 0;
  return Math.floor((t - from) / step) * step + from;
}
const JOIN = { "3m": ["1m", 3], "45m": ["15m", 3], "2h": ["1h", 2], "3h": ["1h", 3], "8h": ["4h", 2], "1w": ["1d", 7], "1M": ["1d", 31] };
/* The last n candles of a coin, or the last n before end. */
async function feedCandles(s, frame, n, end = 0, rush = false) {
  const own = !end && ourbitOn() && await ourbitCandles(s, frame, n, (k, to) => plainCandles(s, frame, k, to, rush));
  return own || plainCandles(s, frame, n, end, rush);
}
async function plainCandles(s, frame, n, end = 0, rush = false) {
  const row = feed.list.get(s), p = PLATFORMS[feed.src], own = p.native(frame, feed.srcKind);
  if (!row) return [];
  const read = (f, k) => { feed.rush = rush; try { return p.candles(row.id, feed.srcKind, p.native(f, feed.srcKind), Math.min(k, p.max), end); } finally { feed.rush = false; } };
  if (own) return read(frame, n);
  const [from, many] = p.join?.[frame] || JOIN[frame], rows = await read(from, n * many), out = [];
  for (const r of rows) {
    const t = startOf(frame, r[0]), b = out.at(-1);
    if (b && b[0] === t) { b[1] = Math.max(b[1], r[1]); b[2] = Math.min(b[2], r[2]); b[3] = r[3]; } else if (b || r[0] === t) out.push([t, ...r.slice(1)]); // Starts at the first whole candle.
  }
  return out;
}
/* A dropdown with its name above it. options: [[id, text]], the same as for button(). */
function dropdown(options, current, pick, label, look = "") {
  const box = h("select", { "aria-label": label, onchange: () => pick(options[box.selectedIndex][0]) }, options.map(([id, text]) => h("option", { selected: id === current }, text)));
  return h("label", { class: `pick ${look}` }, h("span", { class: "small muted" }, label), box);
}
/* The same look for a choice of several things at once. */
function dropPanel(label, chosen, ...parts) {
  return h("div", { class: "pick" }, h("span", { class: "small muted", "aria-hidden": "true" }, label), h("details", { class: "drop", ontoggle: (e) => { // Near the right edge it opens to the left.
    const b = e.currentTarget.querySelector(".drop-body"); b.classList.remove("flip"); if (e.currentTarget.open && b.getBoundingClientRect().right > document.documentElement.clientWidth) b.classList.add("flip");
  } }, h("summary", {}, h("span", { class: "sr" }, `${label}: `), chosen), h("div", { class: "drop-body" }, parts)));
}
const closeDrops = (but) => { for (const d of document.querySelectorAll("details.drop[open]")) if (!but || !d.contains(but)) d.open = false; };
document.addEventListener("pointerdown", (e) => { if (!e.target.closest?.("dialog")) closeDrops(e.target); });
document.addEventListener("keydown", (e) => { const d = document.querySelector("details.drop[open]"); if (e.key === "Escape" && d && !document.querySelector("dialog[open]")) { e.stopPropagation(); d.open = false; d.firstChild.focus(); } });
/* Text that is only needed now and then. It stays open or closed when the page is drawn again. */
const folds = new Set();
const tuck = (key, title, ...kids) => h("details", { class: "fold", open: folds.has(key), ontoggle: (e) => { folds[e.currentTarget.open ? "add" : "delete"](key); } }, h("summary", {}, title), kids);
/* A part of a page that opens when you need it. */
const sect = (key, title, ...kids) => h("details", { class: "sect", open: folds.has(key), ontoggle: (e) => { folds[e.currentTarget.open ? "add" : "delete"](key); } }, h("summary", {}, title), kids);
/* The choice of platform, kind and number of coins. */
function feedPicker(changed) {
  const keep = () => { try { localStorage.setItem("toolsMarket", `${feed.ex}|${feed.kind}|${feed.top}`); } catch { /* Lasts until the app is closed. */ } };
  const box = h("div", { class: "picks" }), set = (o, name) => { const list = o.ex || o.kind; Object.assign(feed, o); if (list) { feed.run++; feed.opening = null; feed.list = new Map(); feed.prices = new Map(); feed.missing = []; feed.note = ""; feed.at = 0; } keep(); draw(); box.querySelector(`[aria-label="${name}"]`).focus(); changed(Boolean(list)); };
  const draw = () => box.replaceChildren(dropdown(Object.entries(PLATFORMS).map(([id, p]) => [id, !p.list || blockedHere().includes(id) ? `${p.name} (Binance ${id === "ourbit" ? "candles" : "prices"})` : p.name]), feed.ex, (ex) => set({ ex, kind: PLATFORMS[ex].kinds.includes(feed.kind) ? feed.kind : "perp" }, "Platform"), "Platform"),
    dropdown(PLATFORMS[feed.ex].kinds.map((k) => [k, FEED_KINDS[k]]), feed.kind, (kind) => set({ kind }, "Market"), "Market"), dropdown([["100", "Top 100"], ["all", "All coins"]], feed.top, (top) => set({ top }, "Coins"), "Coins"));
  draw();
  feed.redraw = () => { if (box.isConnected && !box.contains(document.activeElement)) draw(); };
  return box;
}
