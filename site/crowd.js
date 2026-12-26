"use strict";
/* Which side of the perpetual market is crowded, from Binance futures. A warning, never a signal. */
const FUTURES = "https://fapi.binance.com", CROWDED = 0.0003, GROWING = 0.05;
const crowd = { at: 0, rows: null, asking: null, growth: new Map() };

/* Coins pay every 1, 4 or 8 hours, so every rate is turned into 8 hours before comparing. */
function perEight(rows, info) {
  const hours = new Map(info.map((r) => [r.symbol, +r.fundingIntervalHours || 8])), newest = Math.max(...rows.map((r) => r.time));
  return rows.filter((r) => /^[A-Z0-9]+USDT$/.test(r.symbol) && +r.markPrice > 0 && newest - r.time < 3600000 && r.nextFundingTime > 0).map((r) => {
    const name = r.symbol.slice(0, -4), [coin, size] = bare(name);
    return { symbol: r.symbol, name, coin, p: +r.markPrice, one: +r.markPrice / size, rate: (+r.lastFundingRate * 8) / (hours.get(r.symbol) || 8) };
  });
}
async function funding() {
  if (crowd.rows && Date.now() - crowd.at < 300000) return crowd.rows;
  crowd.asking ||= Promise.all([get(`${FUTURES}/fapi/v1/premiumIndex`), get(`${FUTURES}/fapi/v1/fundingInfo`)]).then(([rows, info]) => { crowd.rows = perEight(rows, info); crowd.at = Date.now(); return crowd.rows; }).finally(() => { crowd.asking = null; });
  return crowd.asking;
}
/* Tickers repeat, so the price has to agree too. */
function futureOf(rows, s, p) {
  const [coin, size] = bare(s), near = (a, b) => a / b > 0.9 && a / b < 1.1;
  return rows.find((r) => (r.name === s && near(r.p, p)) || (r.coin === coin && near(r.one, p / size)));
}
/* Change in the number of open contracts over 24 hours. In dollars, a higher price alone would look like new money. */
async function growth(symbol) {
  const old = crowd.growth.get(symbol);
  if (old && Date.now() - old.at < 300000) return old.v;
  let v = null;
  try { const r = await get(`${FUTURES}/futures/data/openInterestHist?symbol=${encodeURIComponent(symbol)}&period=1h&limit=25`); if (r.length === 25 && +r[0].sumOpenInterest > 0) v = r.at(-1).sumOpenInterest / r[0].sumOpenInterest - 1; } catch { /* Shown without it. */ }
  crowd.growth.set(symbol, { at: Date.now(), v });
  return v;
}
const crowdSide = (rate) => (rate >= CROWDED ? 1 : rate <= -CROWDED ? -1 : 0);
const rateText = (x) => `${Math.abs(x * 100).toFixed(2)}%`;
function crowdText(rate, more) {
  const side = crowdSide(rate), up = more !== null && more >= GROWING ? " and growing" : "";
  return side > 0 ? `Longs are crowded${up}: they pay ${rateText(rate)} every 8 hours. A drop can force many to sell.` : side < 0 ? `Shorts are crowded${up}: they pay ${rateText(rate)} every 8 hours. A rise can force many to buy back.` : "";
}
async function crowdPanel() {
  const head = [h("h2", {}, "Crowded coins"), h("p", { class: "small muted" }, "Perpetual contracts on Binance where one side pays the other 0.03% or more every 8 hours. About 0.01% is normal. This is a warning about risk, not a signal, and we have not tested the 0.03% limit yet.")];
  let rows;
  try { rows = await funding(); } catch { return [...head, h("p", { class: "note" }, "Could not read Binance futures. Some networks block it. Try another connection.")]; }
  const sides = [["Crowded longs", rows.filter((r) => crowdSide(r.rate) > 0).sort((a, b) => b.rate - a.rate)], ["Crowded shorts", rows.filter((r) => crowdSide(r.rate) < 0).sort((a, b) => a.rate - b.rate)]].map(([t, l]) => [t, l.slice(0, 10), l.length]);
  await Promise.all(sides.flatMap(([, l]) => l.map(async (r) => { r.more = await growth(r.symbol); })));
  return [...head, h("div", { class: "crowds" }, sides.map(([t, l, n]) => h("section", {}, h("h3", {}, `${t} (${n})`), l.length ? h("table", {}, h("thead", {}, h("tr", {}, ["Coin", "Paid per 8 hr", "Open contracts, 24 hr"].map((x) => h("th", { scope: "col" }, x)))),
    h("tbody", {}, l.map((r) => h("tr", {}, h("th", { scope: "row" }, r.name), h("td", {}, rateText(r.rate)), h("td", {}, pct(r.more), r.more >= GROWING && h("span", { class: "small muted" }, " growing")))))) : h("p", { class: "muted" }, "None right now."))))];
}
