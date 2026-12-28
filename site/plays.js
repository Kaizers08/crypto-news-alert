"use strict";
/* ---- Range play and RektProof ---- Pretend bids of two outside strategies, each in its own tab. They are practice, and never become a signal.
   This file has what both share: it follows the bids on closed candles, and draws them. The rules are in range.js and rektproof.js.
   Everything is written for a long. A short is the same thing with the candles upside down, so its prices are negative until playPrice(). */
const PLAY_FRAME = "4h", PLAY_FILL = 0.0005; // A bid counts as filled only when the price goes a little past it.
/* bars: [time, high, low, close, open]. done: the last closed candle. The candle after it is still open. */
function playSide(bars, done, way) {
  const n = bars.length, pick = (k, j = k) => bars.map((b) => way * (b[k] ?? b[j])), h = pick(way > 0 ? 1 : 2), l = pick(way > 0 ? 2 : 1), c = pick(3), o = pick(4, 3), atr = new Float64Array(n), sum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { sum[i + 1] = sum[i] + c[i]; if (i) atr[i] = atr[i - 1] + (Math.max(h[i], c[i - 1]) - Math.min(l[i], c[i - 1]) - atr[i - 1]) / Math.min(i, 14); }
  return { n, done, way, t: bars.map((b) => b[0]), o, h, l, c, atr, trend: (i) => i >= 205 && c[i] > (sum[i + 1] - sum[i - 199]) / 200 };
}
/* What became of one bid. x: { sig, j, entry, stop, target, close, hold }. j: the candle that filled it, or -1 while it waits. close: it was entered at the close of j. */
function playEnd(v, x) {
  for (let k = x.close ? x.j + 1 : x.j; k < v.n; k++) {
    if (v.l[k] <= x.stop) return { k, exit: x.stop, how: "stop" };
    if ((k > x.j ? v.h[k] : k <= v.done ? v.c[k] : -Infinity) >= x.target) return { k, exit: x.target, how: "target" };
    if (k >= x.j + x.hold && k <= v.done) return { k, exit: v.c[k], how: "time" };
  }
  return null;
}
/* Every bid of these candles. finders: functions (v, put), where put(id, x) hands over a bid. A setup has one bid at a time in each direction. */
function playBids(bars, done, finders) {
  const out = [];
  for (const way of [1, -1]) {
    const v = playSide(bars, done, way), found = new Map();
    for (const f of finders) f(v, (id, x) => { if (x.entry > x.stop && x.target > x.entry && (x.j < 0 || x.j >= 205)) (found.get(id) || found.set(id, []).get(id)).push({ hold: 120, ...x }); });
    for (const [id, l] of found) {
      let free = 0, busy = false;
      for (const x of l.filter((b) => b.j >= 0).sort((a, b) => a.j - b.j || a.sig - b.sig)) {
        if (busy || x.j < free) continue;
        const end = playEnd(v, x), b = { ...x, id, way, t: v.t[x.sig], at: v.t[x.j], state: "Working" };
        if (end) { free = end.k; Object.assign(b, { state: "Ended", end: end.k, endT: v.t[end.k], exit: end.exit, how: end.how, made: (end.exit - x.entry) / Math.abs(x.entry) - 0.002 }); } else busy = true;
        out.push(b);
      }
      if (busy) continue;
      const wait = l.filter((b) => b.j < 0).sort((a, b) => b.entry - a.entry || b.sig - a.sig)[0]; // The nearest one is filled first.
      if (wait) out.push({ ...wait, id, way, t: v.t[wait.sig], at: v.t[wait.sig], state: wait.forming ? "Forming" : "Waiting" });
    }
  }
  return out;
}

/* ---- The two tabs ---- */
/* pick: the chosen setup of each tab. open: the row whose large chart is open. */
const plays = { pick: { range: "rtrend", rektproof: "two" }, placed: "all", result: "all", open: "", made: new Map() };
const PLAY_TABS = { range: () => RANGE_TAB, rektproof: () => REKT_TAB }, playing = () => Boolean(PLAY_TABS[kit.view]), playTab = () => PLAY_TABS[kit.view]();
const playPrice = (b, v) => b.way * v, playName = (id) => playTab().setups[id].name, playKey = (b) => [b.s, b.id, b.way, b.t, b.at].join("|");
const playLost = (x) => x.tests.every(([, , avg]) => avg < 0), playBadge = (x) => h("span", { class: "badge practice" }, playLost(x) ? "Lost in tests" : "Not proven");
const playIds = () => { const tab = playTab(), id = plays.pick[kit.view]; return tab.groups?.[id] || [id]; };
/* The bids of one coin. They change only when a candle makes a new high or low, or a new one opens. */
function playsOf(s) {
  const bars = barsNow(s, PLAY_FRAME), last = bars.at(-1);
  if (bars.length <= MA_LONG + 10) return [];
  const done = bars.length - (Date.now() / 1000 < closeOf(PLAY_FRAME, last[0]) ? 2 : 1), sign = [bars.length, done, bars[0][0], last[0], last[1], last[2]].join(), key = `${kit.view}|${s}`, old = plays.made.get(key);
  if (old?.sign === sign) return old.list;
  const list = playBids(bars, done, playTab().finders).map((b) => ({ ...b, s, end: undefined, endAt: b.end, entry: playPrice(b, b.entry), stop: playPrice(b, b.stop), target: playPrice(b, b.target), exit: b.exit === undefined ? undefined : playPrice(b, b.exit) }));
  plays.made.set(key, { sign, list });
  return list;
}
function playsView() {
  const e = kit.el, tab = playTab(), again = () => { kit.limit = pageSize(); plays.open = ""; paintKit(true); };
  e.top = h("div", {}); e.scores = h("div", { class: "scores" }); e.list = h("ul", { class: "list coins bid-list with-charts" });
  e.placed = button([["all", "Current"], ["Working", "Working"], ["Waiting", "Waiting"], ...(tab.forming ? [["Forming", "Forming"]] : []), ["Ended", "History"]], plays.placed = plays.placed === "Forming" && !tab.forming ? "all" : plays.placed, (k) => { plays.placed = k; again(); }, "Status"); e.placed.classList.add("fit");
  e.result = button([["all", "All"], ["good", "Wins"], ["bad", "Losses"]], plays.result, (k) => { plays.result = k; again(); }, "Result"); e.result.classList.add("fit");
  const pick = (k) => { plays.pick[kit.view] = k; again(); };
  if (tab.groups) { e.pick = dropdown(tab.choices(), plays.pick[kit.view], pick, "Setup"); } else { e.pick = button(tab.choices(), plays.pick[kit.view], pick, "Setup"); e.pick.classList.add("fit"); }
  return [h("div", { class: "picks bid-picks play-picks" }, e.pick, e.placed, e.result, finder()), e.top, e.list, e.scores];
}
function paintPlays(force) {
  const e = kit.el, tab = playTab(), ids = playIds(), every = kitCoins().filter(sought).flatMap(playsOf).filter((b) => ids.includes(b.id)), now = (b) => kitPrice(b.s) || kit.data.get(`${PLAY_FRAME}|${b.s}`)?.bars.at(-1)?.[3];
  const isIn = (b, k) => (k === "all" ? b.state === "Working" || b.state === "Waiting" : b.state === k), kind = (b) => (b.made > 0 ? "good" : "bad"), far = (b) => Math.abs(b.entry / now(b) - 1), rank = { Working: 0, Waiting: 1, Forming: 2 };
  const past = every.filter((b) => b.state === "Ended"), list = every.filter((b) => isIn(b, plays.placed) && (plays.placed !== "Ended" || plays.result === "all" || kind(b) === plays.result)).sort((a, b) => (b.endT || 0) - (a.endT || 0) || rank[a.state] - rank[b.state] || (a.state === "Working" ? b.at - a.at : far(a) - far(b)));
  const loading = kit.waiting > 0, key = [kit.view, ids, plays.placed, plays.result, plays.open, kit.query, kit.limit, loading, plays.map, every.length, list.length, ...list.slice(0, kit.limit).map((b) => `${playKey(b)}${b.entry}${b.state}${b.state === "Ended" ? "" : now(b)}`)].join();
  if (!force && key === kit.key) return;
  kit.key = key;
  [...e.placed.children].forEach((b) => { const name = b.textContent.split(" (")[0], k = { Current: "all", History: "Ended" }[name] || name, text = `${name} (${every.filter((x) => isIn(x, k)).length})`; if (b.textContent !== text) b.textContent = text; });
  e.result.hidden = plays.placed !== "Ended";
  const n = (state) => every.filter((b) => b.state === state).length, sum = sumTrades(past), old = plays.placed === "Ended", signed = (v) => h("span", { class: v > 0 ? "up" : "down" }, share(v));
  e.top.replaceChildren(h("section", { class: "panel" },
    h("p", { class: "leader" }, !old ? `${n("Working")} working and ${n("Waiting")} waiting on ${PLAY_FRAME} now` : sum.n ? `${sum.won} win${sum.won === 1 ? "" : "s"}, ${sum.n - sum.won} loss${sum.n - sum.won === 1 ? "" : "es"}` : loading ? "Looking for the earlier bids…" : "No finished bid yet"),
    h("p", { class: "note" }, "Practice only. These bids did not make a steady profit in our tests, so do not follow them with real money."),
    old && sum.n > 0 && h("p", {}, `${whole(sum.won / sum.n)} won, and each bid made `, signed(sum.made / sum.n), ` on average after fees, since ${when(Math.min(...past.map((b) => b.at)), { month: "short", day: "numeric" })}.`),
    old && h("p", { class: "small muted" }, "Worked out from past candles with the rules of today, so it also has bids from before you opened the page. These are only the last weeks. Many coins move together, so a good result here can come from one strong move. The long tests count more. All bids are pretend."),
    ids.length < 3 && ids.map((id) => playTestLine(id)), h("p", { class: "small muted" }, tab.about, loading ? " Still checking more coins…" : "")));
  paintPlayTests(tab, ids);
  putList(e.list, list, (b) => playRow(b, now(b)), loading ? loadingText() : old ? "No finished bid like this yet." : "No coin has a bid like this now.");
}
const playTestText = ([n, won, avg]) => [`${whole(won)} won, `, h("span", { class: avg > 0 ? "up" : "down" }, `${share(avg)} each`), ` (${n.toLocaleString("en-US")} bids)`];
const playTestLine = (id) => { const x = playTab().setups[id]; return h("p", {}, h("strong", {}, x.name), " in our tests. To September 2024: ", playTestText(x.tests[0]), ". After it: ", playTestText(x.tests[1]), "."); };
/* The test results of every setup of this tab, good or bad, and the ideas in short. */
function paintPlayTests(tab, ids) {
  const e = kit.el, sign = [kit.view, ids].join(); // Drawn once for each choice, so an open part stays open.
  if (e.testsFor === sign) return;
  e.testsFor = sign;
  const num = (k, v, up) => h("span", { class: "score-num num" }, h("span", { class: "small muted" }, k), h("span", { class: up === undefined ? null : up ? "up" : "down" }, v));
  e.scores.replaceChildren(sect("play-tests", "What our tests said",
    h("p", {}, tab.verdict), h("div", { class: "score-list" }, Object.entries(tab.setups).map(([id, x]) => h("div", { class: "score-row" }, h("span", { class: "score-name" }, h("strong", {}, x.name), h("span", {}, playBadge(x))), x.tests.flatMap(([, won, avg], i) => [num(i ? "Later, won" : "Older, won", whole(won)), num("Each", share(avg), avg > 0)])))),
    h("p", { class: "small muted" }, `Older: up to September 2024. Later: after it. Long and short together, on the ${SETUP_COINS.size} large coins, after fees and funding. To pass, a setup must make a clear profit in both periods.`)),
    sect("play-lessons", tab.lessonsName, tab.lessons.map(([name, text]) => h("div", {}, h("h3", {}, name), h("p", {}, text)))));
}
function playRow(b, p) {
  const x = playTab().setups[b.id], open = plays.open === playKey(b), size = Math.abs(b.stop / b.entry - 1), made = b.state === "Ended" ? b.made : b.state === "Working" && p ? b.way * (p / b.entry - 1) - TRADE_FEE : null, off = p ? b.entry / p - 1 : 0, step = KIT_FRAMES[PLAY_FRAME];
  const cell = (k, v, more) => h("span", { class: "bid-num" }, h("span", { class: "small muted" }, k), h("span", { class: "num" }, price(v)), more && h("span", { class: "small muted" }, more));
  const row = h("button", { type: "button", class: "coin-row", "aria-expanded": String(open), "data-coin": playKey(b), onclick: () => openPlay(b) }, nameCell(b.s, p),
    h("span", { class: [b.entry, b.target, b.stop].some((v) => price(v).length > 10) ? "bid-cells long" : "bid-cells" }, h("span", {}, h("strong", { class: b.way > 0 ? "up" : "down" }, b.way > 0 ? "▲ Long" : "▼ Short"), h("span", { class: "small muted" }, x.name), h("span", { class: "bid-marks" }, playBadge(x))),
      cell(b.forming ? "Possible bid" : "Bid", b.entry), b.exit === undefined ? cell("Take profit", b.target, `${plain1(Math.abs(b.target / b.entry - 1))} away`) : cell("Closed at", b.exit), cell("Give up", b.stop, `${plain1(size)} away`)),
    playChart(b, p, false),
    h("span", { class: "coin-side small" }, b.state === "Ended" ? [h("strong", { class: `num ${made > 0 ? "up" : "down"}` }, `${made > 0 ? "Win" : "Loss"} ${share(made)}`), h("span", {}, endName[b.how]), h("span", { class: "muted" }, when(b.endT + step))]
      : b.state === "Working" ? [h("strong", { class: `num ${made > 0 ? "up" : "down"}` }, made === null ? "–" : share(made)), h("span", { class: "muted" }, `Since ${when(b.at)}`)]
        : [h("strong", {}, b.state), h("span", { class: "num muted" }, `${plain1(Math.abs(off))} ${off < 0 ? "lower" : "higher"}`), b.state === "Waiting" && h("span", { class: "muted" }, `Until ${when(b.t + (b.until - b.sig + 1) * step)}`)]));
  return h("li", { class: open ? "coin-open" : null }, row, open && playDetail(b, p));
}
function openPlay(b) {
  const k = playKey(b);
  plays.open = plays.open === k ? "" : k; paintKit(true);
  const row = [...kit.el.list.querySelectorAll("[data-coin]")].find((x) => x.dataset.coin === k);
  row?.focus({ preventScroll: true });
  if (plays.open) { row?.scrollIntoView({ block: "start", behavior: "instant" }); playTab().load?.(b.s); }
}
function playDetail(b, p) {
  const steps = playLook(b).steps, map = playTab().map?.(b.s) || [];
  return h("div", { class: "play-detail" }, playChart(b, p, true, map), h("div", { class: "reads" }, steps.map((x, i) => h("p", { class: "step" }, h("span", { class: "step-n" }, String(i + 1)), h("span", {}, x.text)))),
    map.length > 0 && h("p", { class: "small muted" }, "The thin dotted lines are places to watch, not bids: ", map.map((m) => `${m.name} ${price(m.v)}`).join(", "), "."),
    h("p", {}, h("a", { href: chartHref(b.s) }, `Open the live chart of ${b.s}`)));
}
/* The drawing of a bid: boxes, lines and numbered steps, at candle numbers and real prices. The last three steps are the same for every setup. */
function playLook(b) {
  const bars = kit.data.get(`${PLAY_FRAME}|${b.s}`).bars, x = playTab().setups[b.id], top = (i) => bars[i][b.way > 0 ? 1 : 2], low = (i) => bars[i][b.way > 0 ? 2 : 1], up = b.way > 0, look = x.draw(b.look, { b, top, low, v: (n) => b.way * n, say: up ? { low: "low", high: "high", under: "under", above: "above", back: "up" } : { low: "high", high: "low", under: "above", above: "under", back: "down" }, last: b.j >= 0 ? b.j : bars.length - 1 });
  look.steps.push({ i: b.j >= 0 ? b.j : bars.length - 1, v: b.entry, text: b.forming ? `If it breaks back, the bid would be about ${price(b.entry)}.` : `${b.state === "Waiting" ? `Wait to ${up ? "buy" : "sell"}` : up ? "Buy" : "Sell"} at ${price(b.entry)}.` },
    { i: (b.j >= 0 ? b.j : bars.length - 1) + 3, v: b.target, text: `Take profit at ${price(b.target)}, ${plain1(Math.abs(b.target / b.entry - 1))} away.` }, { i: (b.j >= 0 ? b.j : bars.length - 1) + 3, v: b.stop, text: `Give up at ${price(b.stop)}, ${plain1(Math.abs(b.stop / b.entry - 1))} away. This is the most you should lose, plus fees.${b.state === "Forming" ? "" : ` It also closes after ${b.hold} candles.`}` });
  return look;
}
function playChart(b, p, large, map = []) {
  const all = kit.data.get(`${PLAY_FRAME}|${b.s}`).bars, look = playLook(b), W = large ? Math.min(980, Math.max(330, kit.el.body.clientWidth - 28)) : 380, H = large ? (W < 600 ? 330 : 420) : 190, R = Math.max(94, 12 + (5 + price(b.entry).length) * 6.7), T = 18, B = 16;
  const firsts = [...look.boxes.map((q) => q.a), ...look.lines.map((q) => q.a), ...look.steps.slice(0, -3).map((q) => q.i)], end = b.endAt === undefined ? all.length - 1 : Math.min(all.length - 1, b.endAt + 5), i0 = Math.max(0, Math.min(Math.min(...firsts) - 3, b.sig - 40), large ? 0 : end - 130), i1 = Math.max(end, b.sig + 8) + (b.endAt === undefined ? 6 : 1);
  const bars = all.slice(i0, end + 1), shown = [...look.boxes.flatMap((q) => [q.lo, q.hi]), b.entry, b.stop, b.target, ...bars.flatMap((q) => [q[1], q[2]])], lo = Math.min(...shown), hi = Math.max(...shown), f = (v) => v.toFixed(1), x = (i) => 4 + ((i - i0 + 0.5) / (i1 - i0 + 1)) * (W - R - 4), y = (v) => T + ((hi - v) / (hi - lo || 1)) * (H - T - B), cut = (i) => x(Math.max(i0, i));
  const w = Math.max(1, ((W - R) / (i1 - i0 + 1)) * 0.65), candle = (up) => bars.map((q, n) => [q, x(i0 + n)]).filter(([q]) => (q[3] >= (q[4] ?? q[3])) === up).map(([q, X]) => { const a = y(Math.max(q[3], q[4] ?? q[3])), c = Math.max(a + 1, y(Math.min(q[3], q[4] ?? q[3]))); return `M${f(X)},${f(y(q[1]))}V${f(y(q[2]))}M${f(X - w / 2)},${f(a)}h${f(w)}V${f(c)}h${f(-w)}z`; }).join("");
  const from = x(b.j >= 0 ? b.j : all.length - 1), to = b.endAt === undefined ? W - R : x(b.endAt), names = [], put = [];
  let said = 0;
  for (const [text, v, tone] of [["Take profit", b.target, "good"], [`${b.state === "Working" || b.state === "Ended" ? "In" : b.way > 0 ? "Buy" : "Sell"} ${price(b.entry)}`, b.entry, "entry"], ["Give up", b.stop, "bad"]].sort((m, n) => n[1] - m[1])) names.push([text, Math.max(y(v) + 4, names.length ? names.at(-1)[1] + 13 : 10), tone, v]);
  const zone = (v, tone) => h("rect", { class: `mini-zone ${tone}`, x: f(from), y: f(Math.min(y(b.entry), y(v))), width: f(Math.max(3, to - from)), height: f(Math.abs(y(v) - y(b.entry))) });
  const badge = (s, n) => { let X = Math.max(12, Math.min(W - R - 12, x(s.i))), Y = Math.max(12, Math.min(H - 12, y(s.v) + (s.side || 0) * 15)); for (let k = 0; k < 10 && put.some(([a, c]) => Math.hypot(a - X, c - Y) < 21); k++) X += X > W - R - 34 || s.left ? -22 : 22; put.push([X, Y]); return h("g", { class: "step-dot" }, h("circle", { cx: f(X), cy: f(Y), r: 9.5 }), h("text", { x: f(X), y: f(Y + 4), "text-anchor": "middle" }, String(n + 1))); };
  return h("svg", { class: `bid-chart${large ? " chart play-chart" : ""}`, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" }, look.boxes.map((q) => h("rect", { class: "span-box", x: f(cut(q.a) - w), y: f(y(q.hi)), width: f(Math.max(2 * w, x(q.b) - cut(q.a) + 2 * w)), height: f(Math.max(2, y(q.lo) - y(q.hi))), rx: 2 })), zone(b.target, "good"), zone(b.stop, "bad"),
    h("path", { class: "mini-candle good", d: candle(true) }), h("path", { class: "mini-candle bad", d: candle(false) }),
    map.filter((m) => m.v <= hi && m.v >= lo).sort((m, n) => n.v - m.v).map((m) => { said = Math.max(said + 13, y(m.v) - 4); return [h("line", { class: "play-map", x1: 4, x2: W - R, y1: f(y(m.v)), y2: f(y(m.v)) }), h("text", { class: "setup-name", x: 8, y: f(said) }, m.name)]; }),
    names.map(([, , tone, v]) => h("line", { class: `mini-level ${tone}`, x1: f(from), x2: W - R + 4, y1: f(y(v)), y2: f(y(v)) })),
    look.lines.map((q) => h("path", { class: "setup-line", d: `M${f(cut(q.a))},${f(y(q.v))}H${f(x(q.b))}` })),
    b.exit !== undefined && h("circle", { class: `mini-end ${b.made > 0 ? "good" : "bad"}`, cx: f(to), cy: f(y(b.exit)), r: 4 }),
    large && look.steps.map(badge), names.map(([text, Y, tone]) => h("text", { class: `mini-name ${tone}`, x: W - R + 8, y: f(Math.min(H - 3, Y)) }, text)));
}
