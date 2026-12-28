"use strict";
/* Market emotions: which coins are greedy and which are fearful. The score uses only candles, in the same way as in the test on past candles. */
const MOODS = [["Extreme fear", 24], ["Fear", 44], ["Neutral", 55], ["Greed", 75], ["Extreme greed", 100]], MOOD_RANGE = 50, MOOD_SPAN = 60, MOOD_LEAST = 100;
const moodOf = (v) => MOODS.findIndex(([, top]) => Math.round(v) <= top), moodTone = (v) => { const m = moodOf(v); return m < 2 ? "down" : m > 2 ? "up" : "mixed"; };
/* 61 large coins, 4h candles, what the price did in the next 24 hours: [rose, average] before and after February 2025. */
const MOOD_TEST = [[[.541, .0013], [.525, .0024]], [[.488, -.0001], [.479, -.001]], [[.475, .0002], [.454, -.002]], [[.483, .0028], [.446, -.0018]], [[.473, .0062], [.463, .0034]]];
const inScale = (x) => Math.max(0, Math.min(100, x));
/* The last scores of one coin, newest last. RSI, the place between the highest and lowest price, and the distance from the EMA 36, each from 0 to 100. */
function moodLine(bars) {
  const c = bars.map((b) => b[3]), rsi = rsiLine(c), ema = emaLine(c, 36), out = [];
  let atr = 0;
  for (let i = 0; i < bars.length; i++) {
    const before = i ? c[i - 1] : c[i];
    atr += (Math.max(bars[i][1], before) - Math.min(bars[i][2], before) - atr) / Math.min(i + 1, 14);
    if (i < MOOD_LEAST - 1 || i < bars.length - MOOD_SPAN) continue;
    let top = -Infinity, low = Infinity;
    for (let k = i - MOOD_RANGE + 1; k <= i; k++) { top = Math.max(top, bars[k][1]); low = Math.min(low, bars[k][2]); }
    const place = top > low ? (100 * (c[i] - low)) / (top - low) : 50, far = atr ? (c[i] - ema[i]) / atr : 0;
    out.push({ t: bars[i][0], v: (inScale((rsi[i] - 20) / .6) + place + inScale(50 + far * 12.5)) / 3, rsi: rsi[i], place });
  }
  return out;
}
const moodSaved = new Map();
function coinMood(s, frame) {
  const bars = barsNow(s, frame);
  if (bars.length < MOOD_LEAST) return null;
  const id = `${frame}|${s}`, sign = `${feed.run}|${bars.length}|${bars[0][0]}|${bars.at(-1)}`, old = moodSaved.get(id);
  if (old?.sign === sign) return old.made;
  const line = moodLine(bars), made = { s, p: bars.at(-1)[3], line, ...line.at(-1) };
  moodSaved.set(id, { sign, made });
  return made;
}
/* All coins together: the average score, for every candle that is shown. */
function marketMood(rows) {
  const btc = rows.find((r) => r.s === "BTC") || rows[0], sum = new Map(btc.line.map((x) => [x.t, [0, 0]]));
  for (const r of rows) for (const x of r.line) { const a = sum.get(x.t); if (a) { a[0] += x.v; a[1]++; } }
  return [...sum].filter(([, [, n]]) => n >= rows.length / 2).map(([t, [v, n]]) => [t, v / n]);
}
/* The dial: five equal parts with a needle. The needle moves inside its part, so 50 points straight up. */
const MOOD_FROM = [0, 24.5, 44.5, 55.5, 75.5, 100];
function moodDial(v) {
  const m = moodOf(v), at = (r, turn) => { const a = Math.PI * (1 - turn); return `${(200 + r * Math.cos(a)).toFixed(1)} ${(206 - r * Math.sin(a)).toFixed(1)}`; };
  const turn = Math.max(0, Math.min(1, (m + (v - MOOD_FROM[m]) / (MOOD_FROM[m + 1] - MOOD_FROM[m])) / 5));
  return h("div", { class: "dial" }, h("svg", { viewBox: "0 0 400 238", role: "img", "aria-label": `${Math.round(v)} of 100, ${MOODS[m][0]}` }, MOODS.map(([name], i) => {
    const [x, y] = at(146, (i + .5) / 5).split(" "), words = name.split(" ");
    return [h("path", { class: `mood-${i}${i === m ? " now" : ""}`, d: `M${at(192, i / 5)}A192 192 0 0 1 ${at(192, (i + 1) / 5)}L${at(100, (i + 1) / 5)}A100 100 0 0 0 ${at(100, i / 5)}Z` }), words.map((w, k) => h("text", { x, y: +y + 6 + (k - (words.length - 1) / 2) * 19 }, w))];
  }), h("g", { class: "needle", transform: `rotate(${(180 * turn - 90).toFixed(1)} 200 206)` }, h("path", { d: "M200 82L222 204A22 22 0 1 1 178 204Z" }))));
}
const moodKey = () => h("ul", { class: "mood-key" }, MOODS.map(([name, top], i) => h("li", {}, h("span", { class: `num mood-${i}` }, `${i ? MOODS[i - 1][1] + 1 : 0}–${top}`), name)));
const moodWord = (v) => h("strong", { class: moodTone(v) }, MOODS[moodOf(v)][0]);
const moodWhy = (r) => `RSI ${Math.round(r.rsi)}, ${r.place >= 85 ? "near its highest price" : r.place <= 15 ? "near its lowest price" : `${Math.round(r.place)}% up its range`}`;

function emotionsView() {
  const e = kit.el;
  Object.assign(e, { top: h("div", {}, h("p", { class: "empty" }, "Loading…")), index: h("section", { class: "panel" }), movers: h("div", { class: "two" }), lines: h("div", {}), list: h("ul", { class: "list coins" }), box: null, boxFrame: "" });
  return [howTo("emotions"), h("div", { class: "picks" }, frameButtons()), h("div", { class: "dials" }, e.top, e.index), moodKey(), e.movers, e.lines,
    h("h2", {}, "Every coin"), h("div", { class: "picks" }, dropdown([["greed", "Most greedy"], ["fear", "Most fearful"]], kit.moodSort || "greed", (k) => { kit.moodSort = k; paintKit(true); }, "Order"), finder()), e.list,
    h("details", {}, h("summary", {}, "Does greed or fear say where the price goes?"), h("p", {}, "Not by itself. We tested this same score on 61 large coins with 4h candles, from May 2023 to December 2026. This is what the coins did in the next 24 hours, before fees."),
      h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Emotion", "Rose, before Feb 2025", "Average", "Rose, after", "Average"].map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, MOOD_TEST.map(([a, b], i) => h("tr", {}, h("th", { scope: "row" }, MOODS[i][0]), h("td", {}, whole(a[0])), h("td", {}, pct(a[1], 2)), h("td", {}, whole(b[0])), h("td", {}, pct(b[1], 2))))))),
      h("p", {}, "Coins in extreme fear rose a little more often, but coins in extreme greed made larger moves when they rose. Compared with the other coins at the same time, the difference was close to zero. So use this page to see the mood, not as a reason to buy or sell.")),
    h("details", {}, h("summary", {}, "How the score is made"), h("dl", {}, [["Score of a coin", `The average of three things, each from 0 to 100: the RSI, where the price is between its highest and lowest price of the last ${MOOD_RANGE} candles, and how far it is above or below its EMA 36.`], ["All coins now", "The average score of all the coins in this list. Every coin counts the same."], ["The five levels", "0 to 24 is extreme fear, 25 to 44 fear, 45 to 55 neutral, 56 to 75 greed, and 76 to 100 extreme greed."], ["Fear & Greed Index", "A daily number from alternative.me, mostly about Bitcoin. It uses price swings, volume, social media and Bitcoin's share of the market, so it can differ from our score."], ["Crowded", "On Binance futures, one side pays the other 0.03% or more every 8 hours. It is a warning beside the score and is not part of it."]].map(([a, b]) => [h("dt", {}, a), h("dd", {}, b)])))];
}
/* The daily index of alternative.me. The robot reads it, because some networks block that site. */
function paintIndex() {
  const x = app.emotion, now = x?.days?.at(-1);
  const head = [h("h2", {}, "Fear & Greed Index"), h("p", { class: "small muted" }, "Once a day, mostly about Bitcoin")];
  if (!now) return kit.el.index.replaceChildren(...head, h("p", {}, "Not available yet. It comes with the next update of the app."));
  const back = (n) => x.days.findLast(([t]) => t <= now[0] - n * 86400 + 3600), cell = (name, n) => { const d = back(n); return metric(name, d ? `${d[1]}` : "–", d ? MOODS[moodOf(d[1])][0] : ""); };
  kit.el.index.replaceChildren(...head, moodDial(now[1]), h("p", { class: "answer" }, `${now[1]}`, h("span", { class: "answer-note" }, ` ${MOODS[moodOf(now[1])][0]}`)), h("div", { class: "metrics three" }, cell("Yesterday", 1), cell("Last week", 7), cell("Last month", 30)),
    h("p", { class: "small muted" }, `Number of ${when(now[0], { month: "short", day: "numeric" })}, from `, h("a", { href: "https://alternative.me/crypto/fear-and-greed-index/", target: "_blank", rel: "noopener" }, "alternative.me"), ".", Date.now() / 1000 - now[0] > 2 * 86400 && " This is an old number."));
}
function paintEmotions(force) {
  const e = kit.el, frame = kit.frame, name = frameName(frame), coins = kitCoins(), rows = coins.map((s) => coinMood(s, frame)).filter(Boolean);
  paintIndex();
  if (rows.length < Math.min(10, coins.length) && (kit.waiting || !rows.length)) { kit.key = ""; e.box = null; e.lines.replaceChildren(); e.movers.replaceChildren(); e.top.replaceChildren(h("p", { class: "empty" }, loadingText())); return e.list.replaceChildren(); }
  if (!crowd.asking && Date.now() - crowd.at > 300000 && Date.now() - (kit.moodAsked || 0) > 60000) { kit.moodAsked = Date.now(); funding().then(() => { if (kit.view === "emotions") paintKit(true); }).catch(() => { /* The page works without it. */ }); }
  const line = marketMood(rows), v = line.at(-1)[1], then = line.at(-1 - LOOK)?.[1];
  if (!e.box || e.boxFrame !== frame || e.boxStart !== line[0][0] || e.boxCount !== line.length) {
    e.boxFrame = frame; e.boxStart = line[0][0]; e.boxCount = line.length;
    e.box = chart([{ name: "Market", color: "var(--s1)", points: line }], { fmt: (x) => `${Math.round(x)}`, range: [0, 100], label: `Average emotion of all coins on ${name} candles` });
    e.lines.replaceChildren(chartPanel(`Market emotion over time, ${name}`, "The average score of all the coins. Under 45 is fear and over 55 is greed.", null, e.box, asTable(["Time", "Score", "Emotion"], line.map(([t, x]) => [when(t), Math.round(x), MOODS[moodOf(x)][0]]).filter((_, i) => i % 5 === 4))));
  } else e.box.control.update([line]);
  const sorted = [...rows].sort((a, b) => b.v - a.v), list = (kit.moodSort === "fear" ? [...sorted].reverse() : sorted).filter((r) => sought(r.s));
  const key = ["emotions", frame, kit.moodSort, kit.query, kit.open, kit.limit, rows.length, Math.round(v), crowd.at, sorted.map((r) => r.s + Math.round(r.v))].join();
  if (!force && key === kit.key) return;
  kit.key = key;
  const n = (f) => rows.filter((r) => f(moodOf(r.v))).length, greedy = n((m) => m > 2), afraid = n((m) => m < 2), calm = rows.length - greedy - afraid, btc = rows.find((r) => r.s === "BTC"), eth = rows.find((r) => r.s === "ETH"), d = then === undefined ? 0 : Math.round(v) - Math.round(then);
  e.top.replaceChildren(h("section", { class: "panel" }, h("h2", {}, "All coins now"), h("p", { class: "small muted" }, `Live, on ${name} candles`), moodDial(v), h("p", { class: "answer" }, `${Math.round(v)}`, h("span", { class: "answer-note" }, ` ${MOODS[moodOf(v)][0]}`)),
    h("p", {}, h("strong", {}, greedy > afraid ? "Greed is stronger. " : afraid > greedy ? "Fear is stronger. " : "Greed and fear are equal. "), `Of ${rows.length} coins, ${greedy} are greedy, ${afraid} are fearful and ${calm} are neutral.`),
    h("div", { class: "split-bar", "aria-hidden": "true" }, h("span", { style: `flex:${greedy};background:var(--pos)` }), h("span", { style: `flex:${calm};background:var(--axis)` }), h("span", { style: `flex:${afraid};background:var(--neg)` })),
    h("div", { class: "metrics three" }, btc && metric("BTC", `${Math.round(btc.v)}`, MOODS[moodOf(btc.v)][0], moodTone(btc.v)), eth && metric("ETH", `${Math.round(eth.v)}`, MOODS[moodOf(eth.v)][0], moodTone(eth.v)), metric(`Change, ${LOOK} candles`, d ? `${d > 0 ? "+" : "−"}${Math.abs(d)}` : "0", d > 0 ? "more greed" : d < 0 ? "more fear" : "no change"))));
  const scrolls = [...e.movers.querySelectorAll("ul")].map((u) => u.scrollTop);
  const side = (title, about, part) => h("section", { class: "panel" }, h("h2", {}, title), h("p", { class: "small muted" }, about), part.length ? h("ul", { class: "movers", tabindex: 0, "aria-label": title }, part.map((r) => h("li", {}, h("a", { href: chartHref(r.s) }, h("span", {}, h("span", { class: "sym" }, r.s), " ", h("span", { class: "small muted" }, moodWhy(r))), h("span", { class: `num ${moodTone(r.v)}` }, Math.round(r.v)))))) : h("p", { class: "muted" }, "No coin right now."));
  e.movers.replaceChildren(side(`Greedy coins (${greedy})`, "Buyers are in control and may be paying too much.", sorted.filter((r) => moodOf(r.v) > 2).slice(0, 15)), side(`Fearful coins (${afraid})`, "Sellers are in control and may be selling too low.", sorted.filter((r) => moodOf(r.v) < 2).slice(-15).reverse()));
  e.movers.querySelectorAll("ul").forEach((u, i) => { u.scrollTop = scrolls[i] || 0; });
  putList(e.list, list, (r) => {
    const f = crowd.rows && futureOf(crowd.rows, r.s, r.p), s = f ? crowdSide(f.rate) : 0;
    return coinItem(r.s, frame, moodOf(r.v), nameCell(r.s, r.p), h("span", { class: "small muted" }, moodWhy(r), s ? `. ${s > 0 ? "Longs" : "Shorts"} are crowded` : ""), h("span", { class: "coin-side small" }, h("strong", { class: "num" }, Math.round(r.v)), moodWord(r.v)));
  }, "No coin with that name here.");
}
