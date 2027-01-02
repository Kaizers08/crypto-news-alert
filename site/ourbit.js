"use strict";
/* ---- Ourbit ---- It does not let websites read its candles, but it does send its live futures prices over a WebSocket.
   So the tracker copies the candles of the large coins every 15 minutes (tracker/ourbit.py), from 1h to 1W. Other coins and smaller timeframes use the candles of Binance futures. TradingView has no Ourbit charts.
   All prices at once are about 200 KB, so they are asked for every 10 seconds. The open coin is sent as it changes. */
const OURBIT = "wss://futures.ourbit.com/edge", OURBIT_EVERY = 10000;
/* names: the coin in our list -> its name on Ourbit and how many of its units are one of ours. */
const obit = { ws: null, at: 0, full: false, tries: 0, next: 0, prices: new Map(), names: new Map(), all: 0, pinged: 0, coin: "", line: "", asked: 0, files: new Map() };
const ourbitOn = () => feed.ex === "ourbit" && feed.kind === "perp";
const ourbitWanted = () => ourbitOn() && !document.hidden && (Date.now() - obit.asked < 10000 || Boolean(kit.root?.isConnected));
function ourbitPrice(s) { const x = obit.names.get(s), p = x && obit.prices.get(x.id); return ourbitOn() && p && Date.now() - p.at < 45000 ? p.p * x.size : null; }
function runOurbit() {
  const old = obit.ws;
  if (old && (!ourbitWanted() || Date.now() - obit.at > 30000)) { obit.ws = null; old.close(); }
  if (!ourbitWanted()) return;
  if (!obit.ws) {
    if (Date.now() < obit.next) return;
    const ws = obit.ws = new WebSocket(OURBIT);
    obit.at = Date.now(); obit.all = 0; obit.coin = obit.line = "";
    ws.onopen = runOurbit;
    ws.onmessage = (e) => {
      if (ws !== obit.ws) return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      obit.at = Date.now();
      if (m.channel === "push.tickers" && Array.isArray(m.data)) {
        for (const r of m.data) if (+r.lastPrice > 0) obit.prices.set(r.symbol, { p: +r.lastPrice, at: Date.now() });
        if (m.data.length > 300) { obit.full = true; obit.tries = 0; } // The first answer has every coin. The next ones only have what changed.
        if (obit.full && ws.readyState === 1) ws.send('{"method":"unsub.tickers","param":{}}');
        paintOurbit();
      } else if (m.channel === "push.ticker" && +m.data?.lastPrice > 0) { obit.prices.set(m.data.symbol, { p: +m.data.lastPrice, at: Date.now() }); paintOurbit(m.data.symbol); }
      else if (m.channel === "push.kline" && m.data) ourbitCandle(m.data);
    };
    ws.onclose = () => { if (ws !== obit.ws) return; obit.ws = null; obit.next = Date.now() + Math.min(60, 2 ** obit.tries++) * 1000; };
    return;
  }
  if (obit.ws.readyState !== 1) return;
  const say = (method, param = {}) => obit.ws.send(JSON.stringify({ method, param })), coin = obit.names.get(kit.open)?.id || "";
  if (Date.now() - obit.all > OURBIT_EVERY - 200) { obit.all = Date.now(); say("sub.tickers"); }
  if (Date.now() - obit.pinged > 15000) { obit.pinged = Date.now(); say("ping"); }
  if (coin !== obit.coin) { if (obit.coin) say("unsub.ticker", { symbol: obit.coin }); if (coin) say("sub.ticker", { symbol: coin }); obit.coin = coin; }
  const size = OURBIT_LIVE[kit.chartFrame], line = coin && size && ourbitOwn(kit.open, kit.chartFrame) ? `${coin}|${size}` : "";
  if (line !== obit.line) { const sub = (way, x) => { const [symbol, interval] = x.split("|"); say(`${way}.kline`, { symbol, interval }); }; if (obit.line) sub("unsub", obit.line); if (line) sub("sub", line); obit.line = line; }
}
setInterval(runOurbit, 1000);
/* Every USDT coin of Ourbit with its price, for the coin list. */
async function ourbitList() {
  obit.full = false; obit.all = 0; obit.asked = Date.now(); runOurbit();
  for (let i = 0; i < 50 && !obit.full; i++) { await new Promise((go) => setTimeout(go, 100)); obit.asked = Date.now(); }
  if (!obit.full) throw new Error("no answer");
  return new Map([...obit.prices].filter(([id, p]) => id.endsWith("_USDT") && Date.now() - p.at < 45000).map(([id, p]) => [id.slice(0, -5).toUpperCase(), p.p]));
}
/* Binance can sell 1000SHIB where Ourbit sells SHIB. The name on Ourbit keeps its own capitals. */
function ourbitPair(s, sold, here, there) { const id = [...obit.prices.keys()].find((k) => k.toUpperCase() === `${sold}_USDT`); if (id) obit.names.set(s, { id, size: 10 ** Math.round(Math.log10(here / there)) }); }

/* ---- Its candles ---- */
const OURBIT_FRAMES = ["1h", "2h", "3h", "4h", "8h", "1d", "1w"], OURBIT_LIVE = { "1h": "Min60", "4h": "Hour4", "1d": "Day1" };
/* The file of a timeframe. One that did not load stays off until the coins are read again, so that candles of two sources are not mixed. */
function ourbitFile(frame) {
  if (!ourbitOn() || !OURBIT_FRAMES.includes(frame)) return null;
  const old = obit.files.get(frame);
  if (old && (old.coins ? Date.now() - old.at < 300000 : old.busy || old.run === feed.run)) return old.coins ? old : old.busy;
  const file = old || { coins: null }, run = feed.run;
  if (file.busy) return file;
  file.busy = get(`data/ourbit/${frame}.json`).then((r) => { file.coins = r.coins; file.step = r.step; file.made = new Map(); }).catch(() => {}).then(() => { file.at = Date.now(); file.run = run; file.busy = null; return file; });
  obit.files.set(frame, file);
  return file.coins ? file : file.busy; // The last copy is used while a newer one loads.
}
/* Does this coin have its own Ourbit candles on this timeframe? */
const ourbitOwn = (s, frame) => ourbitOn() && Boolean(obit.files.get(frame)?.coins?.[obit.names.get(s)?.id]);
/* The last n candles of Ourbit, or null when the tracker does not copy this coin. What happened after the copy comes from Binance futures, moved to the level of Ourbit, until the next copy. Older candles than the copy has are also from Binance. */
async function ourbitCandles(s, frame, n, other) {
  const file = await ourbitFile(frame), x = obit.names.get(s), coin = x && file?.coins?.[x.id];
  if (!coin) return null;
  const [at, first, flat] = coin;
  let own = file.made.get(x.id);
  if (!own) { own = []; for (let i = 0; i < flat.length; i += 4) own.push([first + (i / 4) * file.step, flat[i] * x.size, flat[i + 1] * x.size, flat[i + 2] * x.size, flat[i + 3] * x.size]); file.made.set(x.id, own); }
  const late = Math.ceil((Date.now() / 1000 - own.at(-1)[0]) / file.step) + 1, out = own.slice(), tail = await other(Math.max(3, late));
  const same = tail.filter((b) => b[0] + file.step <= at).map((b) => [b, own.find((o) => o[0] === b[0])]).filter(([, o]) => o).at(-1), k = same ? same[1][3] / same[0][3] : 1;
  for (const b of tail) if (b[0] + file.step > at) {
    const [, high, low, close, open] = b.map((v, i) => (i ? v * k : v)), last = out.at(-1);
    if (last[0] === b[0]) out[out.length - 1] = [b[0], Math.max(last[1], high), Math.min(last[2], low), close, last[4]]; else if (b[0] > last[0]) out.push([b[0], high, low, close, open]);
  }
  if (n > out.length && n >= 99) { const t = out[0][0], older = (await other(n - out.length, t)).filter((b) => b[0] < t); return [...older, ...out]; }
  return out.slice(-Math.max(n, 30)); // A little more than asked, so that the copy replaces what came from Binance.
}
/* The open candle of the open chart, as Ourbit sends it. */
function ourbitCandle(d) {
  const s = kit.open, frame = kit.chartFrame, x = obit.names.get(s), entry = kit.data.get(`${frame}|${s}`), last = entry?.bars.at(-1);
  if (!last || !x || d.symbol !== x.id || OURBIT_LIVE[frame] !== d.interval || d.t !== last[0] || !(d.l > 0) || !ourbitOwn(s, frame)) return;
  obit.prices.set(d.symbol, { p: +d.c, at: Date.now() });
  entry.bars[entry.bars.length - 1] = [d.t, d.h * x.size, d.l * x.size, d.c * x.size, d.o * x.size];
}

/* ---- On the page ---- */
const ourbitTag = (s) => ourbitOn() && obit.names.has(s) && h("span", { class: "small num ourbit-price", "data-ourbit": s }, ourbitText(s));
function ourbitText(s) { if (ourbitOwn(s, kit.frame)) return "Ourbit candles"; const p = ourbitPrice(s); return p ? `Ourbit ${price(p)}` : "Ourbit …"; }
/* Above the chart of a coin: the two prices beside each other, and the way to the coin on Ourbit. */
function ourbitLine(s) {
  const x = ourbitOn() && obit.names.get(s);
  return x && h("p", { class: "small ourbit-line" }, h("span", { class: "num", "data-ourbit-gap": s }, ourbitGap(s)), " ", h("a", { href: `https://futures.ourbit.com/exchange/${encodeURIComponent(x.id)}`, target: "_blank", rel: "noopener noreferrer" }, `Open ${s} on Ourbit`));
}
function ourbitGap(s) {
  const p = ourbitPrice(s), b = feed.prices.get(s), own = ourbitOwn(s, kit.chartFrame), d = p && b && p / b - 1;
  return !p ? "Waiting for the price of Ourbit…" : `Ourbit ${price(p)}${b ? `, ${Math.abs(d) < 0.00005 ? "the same as" : `${plain1(Math.abs(d), 2)} ${d > 0 ? "above" : "below"}`} Binance ${price(b)}` : ""}. ${own ? "This chart uses the candles of Ourbit." : "This chart uses the candles of Binance."}`;
}
function paintOurbit(id) {
  if (!kit.root?.isConnected) return;
  const mine = (s) => !id || obit.names.get(s)?.id === id, put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  for (const el of kit.root.querySelectorAll("[data-ourbit]")) if (mine(el.dataset.ourbit)) put(el, ourbitText(el.dataset.ourbit));
  for (const el of kit.root.querySelectorAll("[data-ourbit-gap]")) if (mine(el.dataset.ourbitGap)) put(el, ourbitGap(el.dataset.ourbitGap));
}
