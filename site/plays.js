"use strict";
/* ---- Range play and RektProof ---- Pretend bids of two outside strategies, each in its own tab. They are practice, and never become a signal.
   This file has what both share: it follows the bids on closed candles, and draws them. The rules are in range.js and rektproof.js.
   Everything is written for a long. A short is the same thing with the candles upside down, so its prices are negative until playPrice(). */
const PLAY_FRAMES = Object.keys(KIT_FRAMES).filter((f) => f !== "1M"), PLAY_FILL = 0.0005; // A bid counts as filled only when the price goes a little past it.
/* bars: [time, high, low, close, open]. done: the last closed candle. The candle after it is still open. */
function playSide(bars, done, way) {
  const n = bars.length, pick = (k, j = k) => bars.map((b) => way * (b[k] ?? b[j])), h = pick(way > 0 ? 1 : 2), l = pick(way > 0 ? 2 : 1), c = pick(3), o = pick(4, 3), atr = new Float64Array(n), sum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { sum[i + 1] = sum[i] + c[i]; if (i) atr[i] = atr[i - 1] + (Math.max(h[i], c[i - 1]) - Math.min(l[i], c[i - 1]) - atr[i - 1]) / Math.min(i, 14); }
  return { bars, n, done, way, step: bars[1][0] - bars[0][0], t: bars.map((b) => b[0]), o, h, l, c, atr, trend: (i) => i >= 205 && c[i] > (sum[i + 1] - sum[i - 199]) / 200 };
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
/* The combined analysis. list: the bids of one coin with real prices. When a strategy buys while enough of the others already hold the same coin in the same direction, that is one combined bid. It keeps the prices of the strategy that joined last. */
function mixBids(list, ids, need) {
  const out = [], agree = (b, on) => [...new Set(on.filter((x) => x.id !== b.id).map((x) => x.id))];
  for (const way of [1, -1]) {
    const mine = list.filter((b) => b.way === way && ids.includes(b.id));
    let on = [], last = null; // Inside one candle, the bid nearest to the price is filled first, and a bid at the close comes last.
    for (const b of mine.filter((x) => x.state === "Working" || x.state === "Ended").sort((x, y) => x.j - y.j || Number(x.close || 0) - Number(y.close || 0) || way * (y.entry - x.entry))) {
      on = on.filter((x) => x.endAt === undefined || x.endAt > b.j);
      const others = agree(b, on), mates = on.filter((x) => x.id !== b.id); on.push(b);
      if (others.length + 1 < need || (last && (last.endAt === undefined || last.endAt > b.j))) continue;
      out.push(last = { ...b, others, mates });
    }
    if (last && last.endAt === undefined) continue;
    const now = mine.filter((x) => x.state === "Working"), wait = mine.filter((x) => x.state === "Waiting").sort((x, y) => way * (y.entry - x.entry)).find((x) => agree(x, now).length + 1 >= need);
    if (wait) out.push({ ...wait, others: agree(wait, now), mates: now.filter((x) => x.id !== wait.id).sort((x, y) => x.j - y.j) });
  }
  /* The strategies that were in the other direction at that time. */
  return out.map((b) => ({ ...b, against: agree({ id: "" }, list.filter((x) => x.way === -b.way && ids.includes(x.id) && x.j >= 0 && (b.j < 0 ? x.state === "Working" : x.j < b.j && (x.endAt === undefined || x.endAt > b.j)))) }));
}

/* ---- The two tabs ---- */
/* pick: the chosen setup of each tab. open: the row whose large chart is open. */
const plays = { pick: { range: "all", rektproof: "all", total3: "all", btc: "all" }, placed: "all", result: "all", open: "", back: 0, made: new Map(), mine: { range: false, rektproof: false }, scan: new Map(), scanning: false, scanAt: 0 };
const PLAY_TABS = { range: () => RANGE_TAB, rektproof: () => REKT_TAB, total3: () => TOTAL_TAB, btc: () => TOTAL_TAB }, playing = () => Boolean(PLAY_TABS[kit.view]), playTab = (view = kit.view) => PLAY_TABS[view](), playTitle = () => KIT_TOOLS.find(([k]) => k === kit.view)[1];
const playPrice = (b, v) => b.way * v, playKey = (b) => [b.s, b.id, b.way, b.t, b.at].join("|");
const playTests = (id, frame = kit.frame) => (deskOn() ? deskTests() : PLAY_TESTS)[frame]?.[id], playFew = (t) => !t || t.some(([n]) => n < 30), playGood = (t) => !playFew(t) && t.every(([, , avg]) => avg > 0);
const playBadge = (id) => { const t = playTests(id); return h("span", { class: "badge practice" }, playFew(t) ? "Too few tests" : t.every(([, , avg]) => avg < 0) ? "Lost in tests" : "Not proven"); };
const playIds = () => { const all = Object.keys(playTab().setups), id = plays.pick[kit.view]; return mixes() ? all.filter((k) => !mixPick.ids.length || mixPick.ids.includes(k)) : id === "all" ? all : [id]; };
/* RektProof, TOTAL3 and BTC can combine their strategies, and each keeps its own choice. ids: the chosen ones, or none for all. need: how many must agree. */
const mixPicks = { rektproof: { on: true, ids: [], need: 2 }, total3: { on: true, ids: [], need: 2 }, btc: { on: true, ids: [], need: 2 } }, MIX_KEYS = { rektproof: "rektMix", total3: "totalMix", btc: "btcMix" }, mixes = () => Boolean(mixPicks[kit.view]);
for (const [view, key] of Object.entries(MIX_KEYS)) try { const s = JSON.parse(localStorage.getItem(key) || "{}"), m = mixPicks[view]; if (s.on === false) m.on = false; if (Array.isArray(s.ids)) m.ids = s.ids; if ([3, 4].includes(s.need)) m.need = s.need; } catch { /* Starts with all of them. */ }
let mixPick = mixPicks.rektproof; // The one of the open page.
const mixing = () => mixes() && mixPick.on && playIds().length > 1, mixNeed = () => Math.min(mixPick.need, playIds().length);
const isBest = (ids = playIds()) => kit.view === "rektproof" && ids.length === 2 && MIX_BEST.every((k) => ids.includes(k)), nameList = (ids) => ids.map((k) => playTab().setups[k].name).join(" + ");
/* The bids of the page: those of each chosen strategy, or the combined ones. */
const mixed = new WeakMap();
function listOf(list) {
  const ids = playIds();
  if (!mixing()) return list.filter((b) => ids.includes(b.id));
  const sign = `${ids}|${mixNeed()}`, old = mixed.get(list);
  if (old?.sign === sign) return old.out;
  const out = mixBids(list, ids, mixNeed());
  mixed.set(list, { sign, out });
  return out;
}
/* The test of what is chosen: one strategy, all of them together, or a pair. Other mixes were not tested. */
function chosenTest(frame = kit.frame) {
  const ids = playIds(), n = Object.keys(playTab().setups).length;
  if (ids.length === 1) return playTests(ids[0], frame);
  return mixing() ? (deskOn() ? deskTests() : PLAY_MIX)[frame]?.[ids.length === n ? `all${mixNeed()}` : ids.join("+")] : undefined;
}
const mixTested = () => playIds().length === 2 || playIds().length === Object.keys(playTab().setups).length;
/* The buttons above the list. */
function mixButtons(again) {
  const rekt = kit.view === "rektproof", key = MIX_KEYS[kit.view], where = rekt ? "on the same coin and direction" : "on the direction";
  mixPick.ids = mixPick.ids.filter((k) => playTab().setups[k]); // Only strategies that still exist.
  const all = Object.entries(playTab().setups), saved = () => { sync(); try { localStorage.setItem(key, JSON.stringify(mixPick)); } catch { /* Lasts until the app is closed. */ } kit.group = ""; again(); };
  const how = button([["mix", "Combined"], ["each", "One by one"]], mixPick.on ? "mix" : "each", (k) => { mixPick.on = k === "mix"; saved(); }, "Show the strategies");
  const chip = (text, act) => h("button", { type: "button", onclick: () => { act(); saved(); } }, text), whole9 = chip("All strategies", () => { mixPick.ids = []; }), best = chip("Best pair", () => { mixPick.ids = [...MIX_BEST]; mixPick.on = true; });
  const each = all.map(([id, x]) => [id, chip(x.name, () => { const l = mixPick.ids.includes(id) ? mixPick.ids.filter((k) => k !== id) : [...mixPick.ids, id]; mixPick.ids = l.length === all.length ? [] : l; })]);
  const need = button([["2", "2 or more"], ["3", "3 or more"], ["4", "4 or more"]], String(mixPick.need), (k) => { mixPick.need = Number(k); saved(); }, "How many must agree"), needs = h("div", { class: "mix-need" }, h("span", { class: "small muted" }, "How many must agree"), need), hint = h("p", { class: "small muted" });
  function sync() {
    const n = mixPick.ids.length || all.length, press = (b, on) => b.setAttribute("aria-pressed", String(on));
    press(whole9, !mixPick.ids.length); press(best, mixPick.on && isBest(mixPick.ids)); for (const [id, b] of each) press(b, mixPick.ids.includes(id));
    [...how.children].forEach((b, i) => press(b, mixPick.on === (i === 0))); [...need.children].forEach((b, i) => { b.hidden = i + 2 > n; press(b, i + 2 === Math.min(mixPick.need, n)); });
    needs.hidden = !mixPick.on || n < 3;
    hint.textContent = !mixPick.on ? "Each strategy has its own list. Choose one or more." : n === 1 ? "Choose one more strategy to combine them." : n === 2 ? `A bid shows only when both strategies agree ${where}.` : `Choose the strategies. A bid shows only when enough of them agree ${where}.`;
  }
  sync();
  return h("section", { class: "mix-bar", "aria-label": "Combine strategies" }, how, h("div", { class: "chips", role: "group", "aria-label": "Strategies" }, whole9, rekt && best, each.map(([, b]) => b)), needs, hint);
}
/* The bids of one coin. They change only when a candle makes a new high or low, or a new one opens. */
function playsOf(s, frame = kit.frame, view = kit.view) {
  const bars = barsNow(s, frame), last = bars.at(-1);
  if (bars.length <= MA_LONG + 10) return [];
  const done = bars.length - (Date.now() / 1000 < closeOf(frame, last[0]) ? 2 : 1), sign = [bars.length, done, bars[0][0], last[0], last[1], last[2]].join(), key = `${view}|${frame}|${s}`, old = plays.made.get(key);
  if (old?.sign === sign) return old.list;
  const list = playBids(bars, done, playTab(view).finders).map((b) => ({ ...b, s, end: undefined, endAt: b.end, entry: playPrice(b, b.entry), stop: playPrice(b, b.stop), target: playPrice(b, b.target), exit: b.exit === undefined ? undefined : playPrice(b, b.exit) }));
  plays.made.set(key, { sign, list });
  return list;
}
/* The same page as Setup bids: the strategies, and under each one its coins. Only the setups are different. */
function playsView() {
  const e = kit.el, tab = playTab(), again = () => { kit.limit = pageSize(); plays.open = kit.open = ""; kit.detail = null; paintKit(true); };
  e.top = h("div", {}); e.scores = h("div", { class: "scores" }); e.list = h("ul", { class: "list group-list" }); e.inner = h("ul", { class: "list coins bid-list with-charts" }); e.own = h("ul", { class: "list coins bid-list with-charts" }); e.times = h("div", {}); e.groupRows = new Map();
  if (plays.placed === "Forming" && !tab.forming) plays.placed = "all";
  const rekt = kit.view === "rektproof";
  e.pick = !rekt && dropdown([["all", "All strategies"], ...Object.entries(tab.setups).map(([id, x]) => [id, x.name])], plays.pick[kit.view], (k) => { plays.pick[kit.view] = k; kit.group = ""; again(); }, "Strategy");
  e.placed = button([["all", "Current"], ["Working", "Working"], ["Waiting", "Waiting"], ...(tab.forming ? [["Forming", "Forming"]] : []), ["Ended", "History"]], plays.placed, (k) => { plays.placed = k; again(); }, "Status"); e.placed.classList.add("fit");
  e.result = button([["all", "All"], ["good", "Wins"], ["bad", "Losses"]], plays.result, (k) => { plays.result = k; again(); }, "Result"); e.result.classList.add("fit");
  e.which = button([["all", "All coins"], ["mine", "★ Watchlist"]], kit.onlyFavs ? "mine" : "all", (k) => { plays.mine[kit.view] = kit.onlyFavs = k === "mine"; again(); }, "Coins"); e.which.classList.add("fit");
  const [more, row] = moreFilters(() => Number(!rekt && plays.pick[kit.view] !== "all") + Number(kit.onlyFavs), ...(rekt ? [] : [e.pick]), e.which);
  return [...(rekt ? [rektManual(), mixButtons(again)] : []), h("div", { class: "picks bid-picks play-picks" }, frameButtons(), e.placed, bidSorter(), bidWayButtons(), e.result, more, finder()), row, e.top, sect("play-more", "Other timeframes, tests and the ideas", e.times, e.scores), e.list, e.own];
}
function paintPlays(force) {
  const e = kit.el, tab = playTab(), ids = playIds(), mine = kit.onlyFavs, frame = frameName(kit.frame), coins = kitCoins(), every = coins.filter((s) => sought(s) && (!mine || favs.has(s))).flatMap((s) => listOf(playsOf(s))).filter(rightWay), now = (b) => kitPrice(b.s) || kit.data.get(`${kit.frame}|${b.s}`)?.bars.at(-1)?.[3];
  const isIn = (b, k) => (k === "all" ? b.state === "Working" || b.state === "Waiting" : b.state === k), far = (b) => Math.abs(b.entry / now(b) - 1), rank = { Waiting: 0, Working: 1, Forming: 2 }, old = plays.placed === "Ended";
  paintTimesOf(every);
  const past = every.filter((b) => b.state === "Ended"), list = every.filter((b) => isIn(b, plays.placed) && (!old || plays.result === "all" || (b.made > 0 ? "good" : "bad") === plays.result)).sort((a, b) => (b.endT || 0) - (a.endT || 0) || rank[a.state] - rank[b.state] || (a.state === "Working" ? b.at - a.at : far(a) - far(b)));
  /* The watchlist shows its coins right away, also without a bid. A coin that you search for shows too, so you can add it there. */
  const own = mine ? [...favs, ...(kit.query.trim() ? coins : [])].filter((s, i, l) => sought(s) && l.indexOf(s) === i && !list.some((b) => b.s === s)).map((s) => ({ s, none: true, id: "none", way: 0, t: 0, at: 0 })) : [];
  const mix = mixing(), flat = oneList() || mix, placed = (b) => (old ? b.endT : b.t);
  if (byTime()) sortByTime(list, placed); else if (mine && !old) list.sort((a, b) => coins.indexOf(a.s) - coins.indexOf(b.s)); // The bids of one coin stay together. The order inside a coin does not change.
  else if (mix && !old) list.sort((a, b) => b.others.length - a.others.length); // The most agreement first.
  const groups = new Map(), order = Object.keys(tab.setups);
  for (const b of list) { const k = `${b.id}${b.way}`; (groups.get(k) || groups.set(k, { k, id: b.id, way: b.way, l: [], all: [] }).get(k)).l.push(b); }
  for (const b of every) groups.get(`${b.id}${b.way}`)?.all.push(b);
  const rows = [...groups.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id) || b.way - a.way), shown = groups.get(kit.group)?.l || [];
  if (byTime()) sortByTime(rows, (g) => placed(g.l[0]));
  const loading = kit.waiting > 0, key = [kit.view, kit.frame, kit.bidSort, bidWay(), mine, mix && mixNeed(), [...favs], own.map((b) => `${b.s}${now(b)}`), ids, plays.placed, plays.result, plays.open, kit.group, kit.query, kit.limit, loading, every.length, rows.map((g) => [g.k, g.l.length]), ...(mine || flat ? list : shown).slice(0, kit.limit).map((b) => `${playKey(b)}${b.entry}${b.state}${b.state === "Ended" ? "" : now(b)}`)].join();
  if (!force && key === kit.key) return;
  kit.key = key; paintManual();
  [...e.placed.children].forEach((b) => { const name = b.textContent.split(" (")[0], k = { Current: "all", History: "Ended" }[name] || name, text = `${name} (${every.filter((x) => isIn(x, k)).length})`; if (b.textContent !== text) b.textContent = text; });
  e.result.hidden = !old; const count = `★ Watchlist (${favs.size})`; if (e.which.lastChild.textContent !== count) e.which.lastChild.textContent = count;
  const n = (state) => every.filter((b) => b.state === state).length, sum = sumTrades(past), test = mix && chosenTest(), clear = mix && isBest() && MIX_CLEAR.includes(kit.frame);
  e.top.replaceChildren(h("section", { class: "panel" },
    h("p", { class: "leader" }, !old ? `${mix ? `${ids.length === 2 ? "Both agree" : `${mixNeed()} or more agree`}: ` : ""}${n("Working")} working and ${n("Waiting")} waiting on ${frame} now${bidWay() ? `, ${waySaid()}only` : ""}${mine ? ", on your watchlist" : ""}` : sum.n ? `${sum.won} win${sum.won === 1 ? "" : "s"}, ${sum.n - sum.won} loss${sum.n - sum.won === 1 ? "" : "es"}` : loading ? "Looking for the earlier bids…" : "No finished bid yet"),
    h("p", { class: "note" }, clear ? "Practice only. This pair made a profit in both of our tests, but it was the best of many mixes, so it can still be luck." : "Practice only. These did not make a steady profit in our tests."),
    mix && h("p", {}, playFew(test) ? (mixTested() ? `This mix has too few tests on ${frame}.` : "We did not test this mix. Its own finished bids are under History.") : [`In our tests on ${frame}, this mix won ${whole(test[0][1])} and made `, signedShare(test[0][2]), ` each in the older period, then ${whole(test[1][1])} and `, signedShare(test[1][2]), " each later, after fees and funding."], !isBest() && ` The Best pair button has the only mix with a clear profit in both periods, on ${MIX_CLEAR.map(frameName).join(", ")}.`),
    old && sum.n > 0 && h("p", {}, `${whole(sum.won / sum.n)} won, and each bid made `, h("span", { class: sum.made > 0 ? "up" : "down" }, share(sum.made / sum.n)), ` on average after fees, since ${when(Math.min(...past.map((b) => b.at)), { month: "short", day: "numeric" })}.`),
    loading && !old && h("p", { class: "small muted" }, "Still checking more coins…"),
    old && lossPanel(past, kit.frame), old && tuck("play-history", "Where these results come from", h("p", { class: "small muted" }, "Worked out from past candles with the rules of today, so it also has bids from before you opened the page. These are only the last weeks. Many coins move together, so a good result here can come from one strong move. The long tests count more. All bids are pretend.")),
    tuck("play-help", "About these bids and charts", h("p", {}, tab.about), kit.view === "rektproof" && h("p", {}, "Combined works like an analyst: it looks at all the strategies you chose on each coin. When a strategy buys or sells while enough of the others already have a bid working in the same direction, that is one combined bid. It uses the prices of the strategy that joined last. Some strategies use the same move of the price, so they often agree. More agreement did not win more often in our tests."), h("p", {}, "Do not follow these bids with real money."), h("p", {}, "Press a strategy to open its coins, or choose “One list, latest first” to see all bids together. Then press a coin for its live chart, with the setup drawn on it and numbered steps."), h("p", {}, "The box is the zone of the setup. The blue line is the price to bid, green is take profit and red is give up."), h("p", {}, "The chart starts without indicators, so the candles are easy to see. Add them above the chart. They are not saved for your other pages."))));
  paintPlayTests(tab);
  e.list.hidden = mine || flat; e.own.hidden = !mine && !flat;
  if (mine) return putList(e.own, [...list, ...own], (b) => (b.none ? playNone(b, now(b), old, loading) : playRow(b, now(b), list.find((x) => x.s === b.s) === b)), favs.size ? "No coin on this watchlist has that name." : `Your ${favName()} is empty. Press ☆ beside a coin, or find a coin above and add it. This list is only for ${playTitle()}.`, (b) => playKey(b) === plays.open);
  if (flat && mix && !list.length && !loading) return putList(e.own, [], playRow, old ? "No finished bid of this mix yet." : `No coin has ${ids.length === 2 ? "both strategies" : `${mixNeed()} or more strategies`} in the same direction on ${frame} now. ${ids.length > 2 && mixNeed() > 2 ? "Choose a lower number, or try" : "Try"} another timeframe.`);
  const alone = ids.length === 1 && !playTests(ids[0]);
  const none = alone ? `${tab.setups[ids[0]].name} needs a full Monday on the chart, so it does not work on ${frame}. Choose ${ids[0] === "po3" ? "1h" : "30m"} to 1D.` : loading ? loadingText() : bidWay() ? `No ${waySaid()}bid like this on ${frame} here. Choose “Both” to see the other direction too.` : old ? "No finished bid like this yet." : "No coin has a bid like this now.";
  if (flat) putList(e.own, list, (b) => playRow(b, now(b), list.find((x) => x.s === b.s) === b), none, (b) => playKey(b) === plays.open); else putGroups(e.list, rows, shown, (b) => playRow(b, now(b)), none);
}
const signedShare = (v) => h("span", { class: v > 0 ? "up" : "down" }, share(v));
/* What the analyst says about one combined bid. */
function mixWords(b) {
  const dir = b.way > 0 ? "long" : "short", n = b.others.length + 1, name = playTab().setups[b.id].name;
  return `${n} of ${playIds().length} strategies say ${dir}${b.state === "Waiting" ? " if this bid is filled" : ""}: ${nameList([...b.others, b.id])}. ${b.against.length ? `Against it: ${nameList(b.against)}.` : "None of them is against it."} The prices are from ${name}.`;
}
/* One strategy in the list. */
function playCells(g) {
  const x = playTab().setups[g.id], old = plays.placed === "Ended", sum = old && sumTrades(g.all.filter((b) => b.state === "Ended")), n = (state) => String(g.all.filter((b) => b.state === state).length), t = playTests(g.id), [, won, avg] = t?.[1] || [], signed = (v) => h("span", { class: v > 0 ? "up" : "down" }, share(v));
  return [h("span", { class: "score-name" }, h("strong", {}, x.name), h("span", { class: "small" }, h("span", { class: g.way > 0 ? "up" : "down" }, g.way > 0 ? "▲ Long" : "▼ Short"), " ", playBadge(g.id)), groupTime(g, (b) => (old ? b.endT : b.t) + KIT_FRAMES[kit.frame])),
    (old ? [["Wins", String(sum.won)], ["Losses", String(sum.n - sum.won)], ["Won", whole(sum.won / sum.n)], ["Each", signed(sum.made / sum.n)]] : [["Coins", String(g.l.length)], ["Working", n("Working")], ["Waiting", n("Waiting")], ["Test, both ways", playFew(t) ? "Too few" : [h("span", {}, `${whole(won)} won`), h("span", { class: avg > 0 ? "up" : "down" }, `${share(avg)} each`)]]]).map(([k, v]) => h("span", { class: "score-num num" }, h("span", { class: "small muted" }, k), Array.isArray(v) ? v : h("span", {}, v)))];
}
/* The test results of every setup of this tab, good or bad, and the ideas in short. */
function paintPlayTests(tab) {
  const e = kit.el, frame = kit.frame, sign = `${kit.view}|${frame}`, tested = Object.entries(tab.setups).filter(([id]) => playTests(id)), plus = tested.filter(([id]) => playGood(playTests(id))).map(([, x]) => x.name); // Drawn once, so an open part stays open.
  if (e.testsFor === sign) return;
  e.testsFor = sign;
  const num = (k, v, up) => h("span", { class: "score-num num" }, h("span", { class: "small muted" }, k), h("span", { class: up === undefined ? null : up ? "up" : "down" }, v));
  e.scores.replaceChildren(sect("play-tests", `What our tests said about ${frameName(frame)}`,
    h("p", {}, `On ${frameName(frame)}, no setup here made a clear profit in both periods. ${plus.length ? `${plus.join(" and ")} made a profit in both, but it can still be luck.` : "None made a profit in both."}${KIT_FRAMES[frame] < 3600 ? " The moves are small here, so the fees take more than most setups make." : ""}`), tab.trained && h("p", {}, tab.trained), h("div", { class: "score-list" }, tested.map(([id, x]) => h("div", { class: "score-row" }, h("span", { class: "score-name" }, h("strong", {}, x.name), h("span", {}, playBadge(id))), playTests(id).flatMap(([n, won, avg], i) => [num(i ? "Later, won" : "Older, won", n < 30 ? "–" : whole(won)), num("Each", n < 30 ? "–" : share(avg), n < 30 ? undefined : avg > 0)])))),
    h("p", { class: "small muted" }, `Older: ${playPast(frame)}. Long and short together, on the ${SETUP_COINS.size} large coins, after fees and funding. To pass, a setup must make a clear profit in both periods.`)),
    tab.lessons && sect("play-lessons", tab.lessonsName, tab.lessons.map(([name, text]) => h("div", {}, h("h3", {}, name), h("p", {}, text)))));
}
function playRow(b, p, noted = true) {
  const x = playTab().setups[b.id], open = plays.open === playKey(b), size = Math.abs(b.stop / b.entry - 1), made = b.state === "Ended" ? b.made : b.state === "Working" && p ? b.way * (p / b.entry - 1) - TRADE_FEE : null, off = p ? b.entry / p - 1 : 0, step = KIT_FRAMES[kit.frame];
  const cell = (k, v, more) => h("span", { class: "bid-num" }, h("span", { class: "small muted" }, k), h("span", { class: "num" }, price(v)), more && h("span", { class: "small muted" }, more));
  const row = h("button", { type: "button", class: "coin-row", "aria-expanded": String(open), "data-coin": playKey(b), onclick: () => openPlay(b) }, nameCell(b.s, p),
    h("span", { class: [b.entry, b.target, b.stop].some((v) => price(v).length > 10) ? "bid-cells long" : "bid-cells" }, h("span", {}, h("strong", { class: b.way > 0 ? "up" : "down" }, b.way > 0 ? "▲ Long" : "▼ Short"), h("span", { class: "small muted" }, b.others ? `${b.others.length + 1} agree${b.against.length ? `, ${b.against.length} against` : ""}` : x.name), h("span", { class: "bid-marks" }, b.others ? h("span", { class: "badge practice" }, isBest() && MIX_CLEAR.includes(kit.frame) ? "Promising" : "Practice") : playBadge(b.id))),
      cell(b.forming ? "Possible bid" : "Bid", b.entry), b.exit === undefined ? cell("Take profit", b.target, `${plain1(Math.abs(b.target / b.entry - 1))} away`) : cell("Closed at", b.exit), cell("Give up", b.stop, `${plain1(size)} away`), h("span", { class: "bid-why small muted" }, b.others ? mixWords(b) : `Why: ${b.way > 0 ? x.why : x.short}`)),
    playChart(b),
    h("span", { class: "coin-side small" }, b.state === "Ended" ? [h("strong", { class: `num ${made > 0 ? "up" : "down"}` }, `${made > 0 ? "Win" : "Loss"} ${share(made)}`), h("span", {}, endName[b.how]), h("span", { class: "muted" }, when(b.endT + step))]
      : b.state === "Working" ? [h("strong", { class: `num ${made > 0 ? "up" : "down"}` }, made === null ? "–" : share(made)), h("span", { class: "muted" }, `Placed ${when(b.t + step)}`), h("span", { class: "muted" }, `In since ${when(b.close ? b.at + step : b.at)}`)]
        : [h("strong", {}, b.state), h("span", { class: "num muted" }, `${plain1(Math.abs(off))} ${off < 0 ? "lower" : "higher"}`), b.state === "Waiting" && h("span", { class: "muted" }, `Placed ${when(b.t + step)}`), b.state === "Waiting" && h("span", { class: "muted" }, `Until ${when(b.t + (b.until - b.sig + 1) * step)}`)]));
  return h("li", { class: open ? "has-fav coin-open" : "has-fav" }, row, favButton(b.s), tvGo(tvName(b.s), b.s, kit.frame, "in-row"), noted && noteRow(b.s), open && playDetail(b));
}
/* A coin of the watchlist without a bid. Its chart can still be opened. */
function playNone(b, p, old, loading) {
  const open = plays.open === playKey(b), bars = kit.data.get(`${kit.frame}|${b.s}`)?.bars.length || 0;
  return h("li", { class: open ? "has-fav coin-open" : "has-fav" }, h("button", { type: "button", class: "coin-row none-row", "aria-expanded": String(open), "data-coin": playKey(b), onclick: () => openPlay(b) }, nameCell(b.s, p),
    h("span", { class: "muted" }, !kitCoins().includes(b.s) ? `Not on ${feedName()}` : !bars && loading ? "Loading…" : bars <= MA_LONG + 10 ? `Too new for ${frameName(kit.frame)}` : old ? `No finished ${waySaid()}bid on ${frameName(kit.frame)} yet` : `No ${waySaid()}bid on ${frameName(kit.frame)} now`)), favButton(b.s), noteRow(b.s), open && playDetail(b));
}
/* ---- Every timeframe ---- The app also checks the timeframes that you do not look at, a little at a time, and shows how many bids each has. */
async function scanPlays() {
  if (plays.scanning || (plays.scanRun === feed.run && Date.now() - plays.scanAt < 300000)) return;
  plays.scanning = true;
  const run = feed.run, here = () => run === feed.run && playing() && kit.root?.isConnected && !document.hidden;
  let done = true;
  try {
    for (const f of [...new Set([kit.frame, ...kit.stars.filter((x) => PLAY_FRAMES.includes(x)), "4h", "1h", "1d", ...PLAY_FRAMES])]) {
      if (!here()) { done = false; break; }
      const names = kitCoins();
      await useSaved([f]);
      const failed = await readJobs(names.map((s) => [f, s, CHART_BARS]), undefined, "back", here);
      if (!here()) { done = false; break; }
      const found = { range: [], rektproof: [], lists: [] };
      for (const s of names) {
        for (const b of playsOf(s, f, "range")) if (b.state === "Working" || b.state === "Waiting") found.range.push([b.id, s, b.way]);
        found.lists.push([s, playsOf(s, f, "rektproof")]);
        await new Promise((go) => setTimeout(go)); // The page stays quick between two coins.
      }
      plays.scan.set(`${run}|${f}`, { found, failed: failed > 5 });
      if (here()) paintKit();
    }
  } finally { plays.scanning = false; }
  if (done) { plays.scanAt = Date.now(); plays.scanRun = run; }
}
/* One button for each timeframe. The chosen strategy and the watchlist count here too. now: the bids of the chosen timeframe. */
function paintTimesOf(now) {
  const e = kit.el, ids = playIds(), mine = kit.onlyFavs, one = ids.length === 1 || mixing(), tiles = PLAY_FRAMES.map((f) => {
    const x = plays.scan.get(`${feed.run}|${f}`), n = f === kit.frame && !kit.query.trim() && !kit.waiting ? now.filter((b) => b.state === "Working" || b.state === "Waiting").length : x && (kit.view === "rektproof" ? x.found.lists.flatMap(([s, l]) => listOf(l).filter((b) => b.state === "Working" || b.state === "Waiting").map((b) => [b.id, s, b.way])) : x.found.range).filter(([id, s, way]) => ids.includes(id) && rightWay({ way }) && (!mine || favs.has(s))).length;
    const t = one && chosenTest(f), good = ids.filter((id) => playGood(playTests(id, f))).length;
    return { f, bids: n === undefined ? "Checking…" : x?.failed ? "Could not load" : `${n} bid${n === 1 ? "" : "s"}`, test: one ? (playFew(t) ? (mixing() && !mixTested() ? "Not tested" : "Too few tests") : `${whole(t[1][1])} won, ${share(t[1][2])}`) : `${good} of ${ids.length} in profit`, up: one ? !playFew(t) && t[1][2] > 0 : good > 0, known: n !== undefined };
  }), sign = JSON.stringify([kit.frame, tiles]);
  if (e.timesFor === sign) return;
  e.timesFor = sign;
  const known = tiles.filter((x) => x.known).length, title = known < tiles.length ? `Bids on every timeframe: ${known} of ${tiles.length} checked` : "Bids on every timeframe";
  if (!e.tiles) e.times.replaceChildren(sect("play-times", h("span", {}), e.tiles = h("div", { class: "time-tiles", role: "group", "aria-label": "Timeframes with bids" }), e.tilesNote = h("p", { class: "small muted" })));
  e.times.querySelector("summary span").textContent = title;
  e.tilesNote.textContent = `Bids: working or waiting now. ${one ? "Under it: how often this won in the later test, and what each bid made after fees." : "Under it: how many setups made a profit in both of our tests. Press a timeframe to see its bids. None of them is proven yet."}`;
  const at = e.tiles.contains(document.activeElement) && document.activeElement.dataset.time;
  e.tiles.replaceChildren(...tiles.map((x) => h("button", { type: "button", "data-time": x.f, "aria-pressed": String(x.f === kit.frame), onclick: () => { if (x.f !== kit.frame) { pickFrame(x.f); paintFrames(); } } }, h("strong", {}, frameName(x.f)), h("span", { class: "num" }, x.bids), h("span", { class: `small num ${x.up ? "up" : "muted"}` }, x.test))));
  if (at) e.tiles.querySelector(`[data-time="${at}"]`)?.focus({ preventScroll: true });
}
function openPlay(b) {
  const k = playKey(b), same = plays.open === k;
  plays.back = 0; plays.open = same ? "" : k; kit.open = same ? "" : b.s; kit.chartFrame = kit.frame; kit.detail = kit.chart = null; kit.detailKey = "";
  paintKit(true);
  [...kit.root.querySelectorAll("[data-coin]")].find((x) => x.dataset.coin === k)?.focus({ preventScroll: true });
  center();
  if (same) return;
  kit.moved = false; seeChart(); loadOpen(b.s, true); playTab().load?.(b.s);
}
/* The same coin page as in Setup bids. It is kept while the prices move, so the zoom is not lost. */
function playDetail(b) {
  if (!kit.detail || kit.detailKey !== playKey(b)) { kit.detail = coinDetail(b.s, kit.frame); kit.detailKey = playKey(b); }
  return kit.detail;
}
/* On TOTAL3 and BTC you can also open what one strategy says while they are combined. */
const shownPlay = (s) => [...listOf(playsOf(s)), ...(deskOn() ? playsOf(s) : [])].find((b) => playKey(b) === plays.open);
function refreshPlay(s) { if (kit.open === s && kit.chart?.box.isConnected) refreshChart(); }
/* What the live chart draws for the open bid. Everything is a time and a price, so it stays in place on every timeframe. */
function playDrawing(s, frame) {
  const ended = listOf(playsOf(s)).filter((x) => x.state === "Ended"), opened = shownPlay(s), list = ended.filter((x) => x !== opened).sort((x, y) => x.t - y.t), back = list.find((x) => playKey(x) === plays.back), b = back || opened, bars = kit.data.get(`${kit.frame}|${s}`)?.bars || [], step = KIT_FRAMES[frame], own = KIT_FRAMES[kit.frame];
  const drawnPast = (l) => l.map((x) => ({ ...x, t: x.at })), count = sumTrades(list), tally = list.length ? [`${mixing() ? "This mix" : playIds().length > 1 && deskOn() ? "The chosen strategies" : playIds().length > 1 ? playTitle() : playTab().setups[playIds()[0]].name} ha${deskOn() && !mixing() && playIds().length > 1 ? "ve" : "s"} ${count.n} earlier finished bid${count.n === 1 ? "" : "s"} on ${s}, ${frameName(kit.frame)}: ${count.won} worked, ${count.n - count.won} did not, ${share(count.made / count.n)} each after fees.`] : [];
  if (!b) return { list, words: [!plays.open ? "Nothing to enter now." : plays.open.includes("|none|") ? `${s} has no bid of ${playTitle()} on ${frameName(kit.frame)} now.` : "This bid is not on the list any more. Choose another one.", ...tally], draw: list.length ? tradeDrawing({ plan: null, past: drawnPast(pastShown(list)), now: { t: barsNow(s, frame).at(-1)?.[0], p: kitPrice(s) || bars.at(-1)[3] }, step }) : null, from: 0 };
  const lesson = kit.view === "rektproof" && lessonLook(b), look = lesson || playLook(b), at = (i) => bars[Math.min(i, bars.length - 1)][0] + Math.max(0, i - bars.length + 1) * own, over = b.state === "Ended", p = kitPrice(s) || bars.at(-1)[3], now = over ? { t: b.endT, p: b.exit } : { t: barsNow(s, frame).at(-1)?.[0] || bars.at(-1)[0], p };
  const seen = [b.entry, b.stop, b.target, ...look.boxes.flatMap((q) => [q.lo, q.hi])], lo = Math.min(...seen), hi = Math.max(...seen), room = (hi - lo) * 0.25, map = playTab().map?.(s) || [];
  const words = [...(look.intro ? [look.intro] : []), ...(b.others ? [mixWords(b)] : []), ...(lesson ? [] : look.steps.map((x, i) => [i + 1, x.text]))];
  if (over) words.push(`${b.made > 0 ? "It worked" : "It did not work"}. ${endName[b.how]} on ${when(b.endT + own)}: ${share(b.made)} after fees.`, ...(lesson || deskOn() ? [] : lossWords(b, s, frame)));
  else if (b.state === "Working") words.push(`${share(b.way * (p / b.entry - 1) - TRADE_FEE)} if closed now, after fees.`);
  words.push(...tally, "Practice only. This setup is not proven, so do not follow it with real money.");
  if (map.length) words.push(`Places to watch, not bids: ${map.map((m) => `${m.name} ${price(m.v)}`).join(", ")}.`);
  const far = (v) => plain1(Math.abs(v / b.entry - 1)), first = Math.min(...look.boxes.map((q) => q.a), ...look.lines.map((q) => q.a), b.sig, ...(lesson ? matesOf(b).map((x) => readBid(x).p ?? x.sig) : [])), from = Math.min(at(Math.max(0, first - 6)), ...(look.paths || []).map((l) => l[0][0]));
  const lines = [...look.lines.map((q) => [[at(q.a), q.v], [at(q.b), q.v]]), ...(look.paths || [])], more = lesson && words.slice(words.findIndex((x) => tally.includes(x) || String(x).startsWith("Practice only"))).filter((x) => !String(x).startsWith("Practice only")), tell = lesson && ((el) => paintPlan(el, b, more));
  /* A step of the lesson: only what was drawn up to that step. The dashed line stands at its candle. */
  if (lesson && lesson.n) {
    const has = (k) => lesson.parts.has(k), end = over ? b.endT : barsNow(s, frame).at(-1)[0] + step * 16, begin = b.j >= 0 ? b.at : now.t, zone = (v, good) => ({ from: begin, to: end, a: b.entry, b: v, good });
    const draw = tradeDrawing({ plan: null, boxes: look.boxes.map((q) => ({ ...q, from: at(q.a) - own / 2, to: at(q.b) + own / 2 })), look: { id: b.id, way: b.way, t: at(lesson.spot), name: "", lines }, notes: look.steps.map((x) => ({ n: x.n, t: at(x.put ?? x.i), v: x.v, side: x.side, tag: x.tag })), past: has("end") && over ? drawnPast([b]) : [], now, step });
    if (has("entry")) draw.levels.push({ v: b.entry, text: `${b.way > 0 ? "Buy" : "Sell"} ${price(b.entry)}`, kind: "entry", under: b.way > 0 });
    if (has("stop")) { draw.levels.push({ v: b.stop, text: `Give up ${price(b.stop)}, ${far(b.stop)}`, kind: "bad" }); draw.zones.push(zone(b.stop, false)); }
    if (has("target")) { draw.levels.push({ v: b.target, text: `Take profit ${price(b.target)}, ${far(b.target)}`, kind: "good", under: b.way < 0 }); draw.zones.push(zone(b.target, true)); }
    return { list, first: opened?.state === "Ended" ? "This bid" : "Now", words, from, end: over ? b.endT : 0, tell, draw };
  }
  return { list, first: opened?.state === "Ended" ? "This bid" : "Now", words, from, end: over ? b.endT : 0, tell, draw: tradeDrawing({ boxes: look.boxes.map((q) => ({ ...q, from: at(q.a) - own / 2, to: at(q.b) + own / 2 })), look: { id: b.id, way: b.way, t: b.t, name: "", lines },
    notes: look.steps.map((x, i) => ({ n: x.n || i + 1, t: at(x.put ?? x.i), v: x.v, side: x.side, tag: x.tag })), plan: { way: b.way, entry: b.entry, target: b.target, stop: b.stop, from: b.state === "Working" || over ? b.at : 0, live: b.state === "Working", over: over || b.state === "Forming", until: b.state === "Working" ? b.at + b.hold * own : over ? b.endT : 0, far: ["", far(b.target), far(b.stop)] },
    past: drawnPast(back ? [back] : [...(over ? [b] : []), ...pastShown(list)]), extra: map.filter((m) => m.v > lo - room && m.v < hi + room).map((m) => ({ v: m.v, text: m.name, kind: "look" })), now, step }) };
}
/* A finished bid opens in the middle of the chart. The others open at the newest candle. */
function playView(s, frame) {
  const d = playDrawing(s, frame), first = barsNow(s, frame)[0]?.[0], own = KIT_FRAMES[kit.frame];
  return d.end && first <= d.from ? [[d.from, d.end + 16 * own], null] : null;
}
/* The drawing of a bid: boxes, lines and numbered steps, at candle numbers and real prices. The last three steps are the same for every setup. */
function playLook(b) {
  const bars = kit.data.get(`${kit.frame}|${b.s}`).bars, x = playTab().setups[b.id], top = (i) => bars[i][b.way > 0 ? 1 : 2], low = (i) => bars[i][b.way > 0 ? 2 : 1], up = b.way > 0, look = x.draw(b.look, { b, top, low, v: (n) => b.way * n, say: up ? { low: "low", high: "high", under: "under", above: "above", back: "up" } : { low: "high", high: "low", under: "above", above: "under", back: "down" }, last: b.j >= 0 ? b.j : bars.length - 1 });
  look.steps.push({ i: b.j >= 0 ? b.j : bars.length - 1, v: b.entry, text: b.forming ? `If it breaks back, the bid would be about ${price(b.entry)}.` : `${b.state === "Waiting" ? `Wait to ${up ? "buy" : "sell"}` : up ? "Buy" : "Sell"} at ${price(b.entry)}.` },
    { i: (b.j >= 0 ? b.j : bars.length - 1) + 3, v: b.target, text: `Take profit at ${price(b.target)}, ${plain1(Math.abs(b.target / b.entry - 1))} away.` }, { i: (b.j >= 0 ? b.j : bars.length - 1) + 3, v: b.stop, text: `Give up at ${price(b.stop)}, ${plain1(Math.abs(b.stop / b.entry - 1))} away. This is the most you should lose, plus fees.${b.state === "Forming" ? "" : ` It also closes after ${b.hold} candles.`}` });
  return look;
}
/* The small drawing in the list. */
function playChart(b) {
  const all = kit.data.get(`${kit.frame}|${b.s}`).bars, look = playLook(b), W = 380, H = 190, R = Math.max(94, 12 + (5 + price(b.entry).length) * 6.7), T = 18, B = 16;
  const firsts = [...look.boxes.map((q) => q.a), ...look.lines.map((q) => q.a), ...look.steps.slice(0, -3).map((q) => q.i)], end = b.endAt === undefined ? all.length - 1 : Math.min(all.length - 1, b.endAt + 5), i0 = Math.max(0, Math.min(Math.min(...firsts) - 3, b.sig - 40), end - 130), i1 = Math.max(end, b.sig + 8) + (b.endAt === undefined ? 6 : 1);
  const bars = all.slice(i0, end + 1), shown = [...look.boxes.flatMap((q) => [q.lo, q.hi]), b.entry, b.stop, b.target, ...bars.flatMap((q) => [q[1], q[2]])], lo = Math.min(...shown), hi = Math.max(...shown), f = (v) => v.toFixed(1), x = (i) => 4 + ((i - i0 + 0.5) / (i1 - i0 + 1)) * (W - R - 4), y = (v) => T + ((hi - v) / (hi - lo || 1)) * (H - T - B), cut = (i) => x(Math.max(i0, i));
  const w = Math.max(1, ((W - R) / (i1 - i0 + 1)) * 0.65), candle = (up) => bars.map((q, n) => [q, x(i0 + n)]).filter(([q]) => (q[3] >= (q[4] ?? q[3])) === up).map(([q, X]) => { const a = y(Math.max(q[3], q[4] ?? q[3])), c = Math.max(a + 1, y(Math.min(q[3], q[4] ?? q[3]))); return `M${f(X)},${f(y(q[1]))}V${f(y(q[2]))}M${f(X - w / 2)},${f(a)}h${f(w)}V${f(c)}h${f(-w)}z`; }).join("");
  const from = x(b.j >= 0 ? b.j : all.length - 1), to = b.endAt === undefined ? W - R : x(b.endAt), names = [];
  for (const [text, v, tone] of [["Take profit", b.target, "good"], [`${b.state === "Working" || b.state === "Ended" ? "In" : b.way > 0 ? "Buy" : "Sell"} ${price(b.entry)}`, b.entry, "entry"], ["Give up", b.stop, "bad"]].sort((m, n) => n[1] - m[1])) names.push([text, Math.max(y(v) + 4, names.length ? names.at(-1)[1] + 13 : 10), tone, v]);
  const zone = (v, tone) => h("rect", { class: `mini-zone ${tone}`, x: f(from), y: f(Math.min(y(b.entry), y(v))), width: f(Math.max(3, to - from)), height: f(Math.abs(y(v) - y(b.entry))) });
  return h("svg", { class: "bid-chart", viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" }, look.boxes.map((q) => h("rect", { class: "span-box", x: f(cut(q.a) - w), y: f(y(q.hi)), width: f(Math.max(2 * w, x(q.b) - cut(q.a) + 2 * w)), height: f(Math.max(2, y(q.lo) - y(q.hi))), rx: 2 })), zone(b.target, "good"), zone(b.stop, "bad"),
    h("path", { class: "mini-candle good", d: candle(true) }), h("path", { class: "mini-candle bad", d: candle(false) }),
    names.map(([, , tone, v]) => h("line", { class: `mini-level ${tone}`, x1: f(from), x2: W - R + 4, y1: f(y(v)), y2: f(y(v)) })),
    look.lines.map((q) => h("path", { class: "setup-line", d: `M${f(cut(q.a))},${f(y(q.v))}H${f(x(q.b))}` })),
    b.exit !== undefined && h("circle", { class: `mini-end ${b.made > 0 ? "good" : "bad"}`, cx: f(to), cy: f(y(b.exit)), r: 4 }),
    names.map(([text, Y, tone]) => h("text", { class: `mini-name ${tone}`, x: W - R + 8, y: f(Math.min(H - 3, Y)) }, text)));
}
