/* The page of one coin, the TradingView chart of any exchange, and the signals of the open timeframe. */
const TV_FROM = { binance: ["Binance", "BINANCE"], okx: ["OKX", "OKX"], bybit: ["Bybit", "BYBIT"], bingx: ["BingX", "BINGX"], bitget: ["Bitget", "BITGET"], gate: ["Gate", "GATE"], htx: ["HTX", "HTX"], kucoin: ["KuCoin", "KUCOIN"], mexc: ["MEXC", "MEXC"], phemex: ["Phemex", "PHEMEX"] };
/* A stock or commodity has its own page with charts. Every coin opens the live chart. */
const chartHref = (s) => (app.assets.some((a) => a.symbol === s && a.class !== "crypto") ? `#/asset/${encodeURIComponent(s)}` : `#/coin/${encodeURIComponent(s)}`);
const chartLink = (s, text = s) => h("a", { class: "chart-link", href: chartHref(s) }, text);
/* The same coin can have another name here, such as 1000PEPE for PEPE. */
const coinHere = (s) => (feed.list.has(s) ? s : [...feed.list.keys()].find((k) => bare(k)[0] === bare(s)[0]) || "");
/* The name of a coin on TradingView. Most exchanges count a pack such as 1000PEPE as PEPE. */
/* TradingView has no charts of Ourbit, so those show Binance. */
const tvHome = () => (TV_FROM[feed.ex] ? feed.ex : "binance");
function tvName(s, from = tvHome(), spot = feed.kind === "spot") {
  if (s === TOTAL) return TOTAL_TV;
  const [coin, size] = bare(s);
  return `${TV_FROM[from][1]}:${size > 1 && (spot || !["binance", "bybit", "bingx"].includes(from)) ? coin : s}USDT${spot ? "" : ".P"}`;
}
/* The news assets that are not coins have their own names there. Stocks keep theirs. */
const TV_OTHER = { SP500: "SP:SPX", GOLD: "TVC:GOLD", SILVER: "TVC:SILVER", OIL: "TVC:USOIL", NATGAS: "NYMEX:NG1!", COPPER: "COMEX:HG1!" };
const tvAsset = (a) => (a.class === "crypto" ? tvName(a.symbol, "binance", true) : TV_OTHER[a.symbol] || (a.class === "forex" ? `FX_IDC:${a.symbol}` : a.symbol));
/* The arrow on a chart. It opens the same coin and timeframe on TradingView, in a new tab. */
const tvUrl = (name, frame) => `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(name)}&interval=${TV[frame] || "240"}`;
function tvGo(name, title, frame, kind = "") {
  const a = h("a", { class: `tv-go ${kind}`.trim(), href: tvUrl(name, frame), target: "_blank", rel: "noopener noreferrer", title: `Open ${title} on TradingView`, "aria-label": `Open ${title} on TradingView, in a new tab` }, h("svg", { viewBox: "0 0 20 20", "aria-hidden": "true" }, h("path", { d: "M6 14 14.5 5.5M7.5 5H15v7.5" })));
  return a;
}
function coinView() {
  const e = kit.el, s = kit.coinAt;
  e.top = h("div", {}); kit.open = coinHere(s); kit.bidOpen = ""; kit.back = 0; kit.chartFrame = kit.own;
  return [tvPanel(s), e.top];
}
function paintCoin(force) {
  const e = kit.el, s = kit.open = coinHere(kit.coinAt), key = `coin|${s}|${kit.frame}`;
  if (kitFull()) return;
  if (!s) { kit.key = ""; return e.top.replaceChildren(h("p", { class: "note" }, `${feedName()} does not have ${kit.coinAt}. Choose another platform under “Change”, or use the TradingView chart above.`)); }
  if (kit.key === key && kit.detail && e.top.contains(kit.detail)) return;
  if (!kit.detail || kit.detailKey !== key) { kit.detail = coinDetail(s, kit.frame); kit.detailKey = key; }
  kit.key = key;
  e.top.replaceChildren(h("section", { class: "panel coin-page" }, h("p", { class: "leader num", "data-kp": s }, price(kitPrice(s) || feed.prices.get(s))), kit.detail));
}
/* TradingView's own chart shows every exchange, also those this app cannot read. The app may show it, but not read its numbers. */
function tvFrame(name, title, frame) {
  const set = { symbol: name, interval: TV[frame], theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light", style: "1", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, locale: "en", width: "100%", height: "100%", hide_side_toolbar: name !== TOTAL_TV && kit.view !== "btc", allow_symbol_change: false, save_image: false };
  return h("iframe", { title: `${title}, TradingView`, src: `https://www.tradingview-widget.com/embed-widget/advanced-chart/?locale=en#${encodeURIComponent(JSON.stringify(set))}`, referrerpolicy: "origin", loading: "lazy", sandbox: "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" });
}
const tvFrom = () => (TV_FROM[kit.tv] ? kit.tv : tvHome()), tvPick = (change) => dropdown(Object.entries(TV_FROM).map(([id, [name]]) => [id, name]), tvFrom(), (id) => { kit.tv = id; keepKit(); change(); }, "Exchange");
/* The large chart of a coin, from TradingView in place of ours. The page of a coin has one already, so it always shows ours below it. */
const tvLook = () => kit.look === "tv" && kit.view !== "coin";
function tvChart(s, frame) {
  if (s === TOTAL) return totalTv(frame);
  const box = h("div", { class: "tv" }), go = h("span", {}), title = h("h2", {}), full = tool("Full screen", () => fullScreen(kit.stage, full));
  if (bigger && bigger.part === kit.stage) { full.textContent = "Exit full screen"; Object.assign(bigger, { button: full, after: () => {} }); }
  const draw = () => {
    const from = tvFrom(), name = tvName(s, from), on = `${s} on ${TV_FROM[from][0]}`;
    title.textContent = `${on}, ${frameName(frame)}`; go.replaceChildren(tvGo(name, on, frame)); box.replaceChildren(tvFrame(name, on, frame));
  };
  draw();
  /* The rest of the page asks this chart to update itself, but TradingView does that alone. */
  const panel = h("section", { class: "panel chart-panel" }, h("div", { class: "chart-head" }, h("div", {}, title, h("p", { class: "small muted" }, "Live price of this exchange, shown by TradingView.")), h("div", { class: "chips" }, full, go)), h("div", { class: "picks one" }, tvPick(draw)), box,
    h("p", { class: "small muted" }, `The app cannot read this price, so its setups and bids are not drawn here, and the bid prices in the list still follow ${feedName()}. Choose “Candles” to see them. If the chart says the symbol does not exist, that exchange does not have ${s}.`), tvPlan(s));
  panel.control = { update() {}, draw() {}, reset() {}, zoomed: null };
  kit.chart = { s, frame, box: panel, look: "tv", lines: "" };
  return panel;
}
/* A TradingView chart loads again when its place on the page changes, so the list stands still while one is open. */
const tvHeld = () => tvLook() && Boolean(kit.open && kit.detail?.isConnected && kit.detail.querySelector(".tv iframe"));
function tvPanel(s) {
  const box = h("div", { class: "tv" }), go = h("span", {});
  let from = tvFrom(), frame = kit.chartFrame;
  const draw = () => {
    const name = tvName(s, from, false);
    go.replaceChildren(tvGo(name, `${s} on ${TV_FROM[from][0]}`, frame));
    box.replaceChildren(tvFrame(name, `${s} on ${TV_FROM[from][0]}`, frame));
  };
  draw();
  return h("section", { class: "panel tv-panel" }, h("div", { class: "tv-head" }, h("h2", {}, `${s} on TradingView`), go), h("div", { class: "picks" }, tvPick(() => { from = kit.tv; draw(); })), box,
    h("p", { class: "small muted" }, `Live futures price of the exchange you choose. If the chart says the symbol does not exist, that exchange does not have ${s}.`));
}

/* ---- The signals of the open timeframe, on top of Setups ---- */
/* The timeframes where a setup passed our test. */
const signalFrames = () => Object.keys(SETUP_TESTS).filter((f) => KIT_FRAMES[f] && Object.values(SETUP_TESTS[f].rows).some((r) => r[2]));
function signalsNow(frame) {
  const btc = btcNow(frame);
  return kitCoins().filter((s) => SETUP_COINS.has(s)).flatMap((s) => {
    const b = openBid(s, frame), x = b || nextBid(s, btc, frame);
    return x && proven(frame, x.ids, x.way, s).length ? [{ ...bidRow(s, frame, x), state: !b ? "Planned" : b.bought ? "Working" : "Waiting" }] : [];
  }).sort((a, b) => (a.state === "Working") - (b.state === "Working"));
}
/* Only the timeframe that was pressed. Signals of another one are never mixed in. */
function paintSignals() {
  const box = kit.el.signals, here = frameName(kit.frame);
  if (!box) return;
  const list = signalFrames().includes(kit.frame) ? signalsNow(kit.frame) : [], key = [kit.frame, ...list.map((b) => `${b.s}${b.state}${b.entry}${b.p}`)].join();
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  const far = (b) => (b.state === "Working" ? "In the trade" : `${b.state}, ${plain1(Math.abs(b.entry / b.p - 1))} ${b.entry < b.p ? "lower" : "higher"}`);
  if (!list.length) return box.replaceChildren();
  box.replaceChildren(h("section", { class: "panel" }, h("h2", {}, `${list.length} signal${list.length === 1 ? "" : "s"} on ${here} now`),
    h("ul", { class: "lines brief" }, list.map((b) => h("li", {}, h("button", { type: "button", "data-signal": b.s, onclick: () => showBid(b.s, b.frame) }, h("span", {}, h("strong", {}, b.s), " ", wayWord(b.way), h("span", { class: "small muted" }, ` ${mainSetup(b)}`)), h("span", { class: "num" }, `Bid ${price(b.entry)}`, h("span", { class: "small muted" }, ` ${far(b)}`))))))));
}
