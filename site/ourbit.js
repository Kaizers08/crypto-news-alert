"use strict";
/* ---- Ourbit ---- It does not let websites read its candles, but it does send its live futures prices over a WebSocket.
   So on Ourbit Perpetual the coins and the prices marked "Ourbit" are its own, and the candles and bids come from Binance futures. TradingView has no Ourbit charts.
   All prices at once are about 200 KB, so they are asked for every 10 seconds. The open coin is sent as it changes. */
const OURBIT = "wss://futures.ourbit.com/edge", OURBIT_EVERY = 10000;
/* names: the coin in our list -> its name on Ourbit and how many of its units are one of ours. */
const obit = { ws: null, at: 0, full: false, tries: 0, next: 0, prices: new Map(), names: new Map(), all: 0, pinged: 0, coin: "", asked: 0 };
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
    obit.at = Date.now(); obit.all = 0; obit.coin = "";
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
    };
    ws.onclose = () => { if (ws !== obit.ws) return; obit.ws = null; obit.next = Date.now() + Math.min(60, 2 ** obit.tries++) * 1000; };
    return;
  }
  if (obit.ws.readyState !== 1) return;
  const say = (method, param = {}) => obit.ws.send(JSON.stringify({ method, param })), coin = obit.names.get(kit.open)?.id || "";
  if (Date.now() - obit.all > OURBIT_EVERY - 200) { obit.all = Date.now(); say("sub.tickers"); }
  if (Date.now() - obit.pinged > 15000) { obit.pinged = Date.now(); say("ping"); }
  if (coin !== obit.coin) { if (obit.coin) say("unsub.ticker", { symbol: obit.coin }); if (coin) say("sub.ticker", { symbol: coin }); obit.coin = coin; }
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

/* ---- On the page ---- */
const ourbitTag = (s) => ourbitOn() && obit.names.has(s) && h("span", { class: "small num ourbit-price", "data-ourbit": s }, ourbitText(s));
function ourbitText(s) { const p = ourbitPrice(s); return p ? `Ourbit ${price(p)}` : "Ourbit …"; }
/* Above the chart of a coin: the two prices beside each other, and the way to the coin on Ourbit. */
function ourbitLine(s) {
  const x = ourbitOn() && obit.names.get(s);
  return x && h("p", { class: "small ourbit-line" }, h("span", { class: "num", "data-ourbit-gap": s }, ourbitGap(s)), " ", h("a", { href: `https://futures.ourbit.com/exchange/${encodeURIComponent(x.id)}`, target: "_blank", rel: "noopener noreferrer" }, `Open ${s} on Ourbit`));
}
function ourbitGap(s) {
  const p = ourbitPrice(s), b = kitPrice(s), d = p && b && p / b - 1;
  return !p ? "Waiting for the price of Ourbit…" : `Ourbit ${price(p)}${b ? `, ${Math.abs(d) < 0.00005 ? "the same as" : `${plain1(Math.abs(d), 2)} ${d > 0 ? "above" : "below"}`} Binance ${price(b)}` : ""}. The chart and the bids use Binance prices.`;
}
function paintOurbit(id) {
  if (!kit.root?.isConnected) return;
  const mine = (s) => !id || obit.names.get(s)?.id === id, put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  for (const el of kit.root.querySelectorAll("[data-ourbit]")) if (mine(el.dataset.ourbit)) put(el, ourbitText(el.dataset.ourbit));
  for (const el of kit.root.querySelectorAll("[data-ourbit-gap]")) if (mine(el.dataset.ourbitGap)) put(el, ourbitGap(el.dataset.ourbitGap));
}
