"use strict";
/* ---- The lesson of RektProof ---- Why a bid is where it is: the criteria with their real numbers, how each drawing was made, a trade plan, and a manual.
   Every number is worked out again from the candles with the limits in REKT. All words are our own, in English and in Tagalog.
   Prices are written for a long, as in plays.js: v holds the candles, upside down for a short, and P() makes a real price of them. */
const guide = { lang: "en" };
try { if (localStorage.getItem("rektLang") === "tl") guide.lang = "tl"; } catch { /* Starts in English. */ }
const T = (en, tl) => (guide.lang === "tl" ? tl : en);
/* The words that turn around for a short. */
function wayWords(way) {
  const up = way > 0;
  return { up, dir: up ? "long" : "short", high: up ? "high" : "low", low: up ? "low" : "high", top: up ? "highest" : "lowest", above: up ? "above" : "under", under: up ? "under" : "above", over: up ? "higher" : "lower", less: up ? "lower" : "higher", candle: up ? "red" : "green", other: up ? "green" : "red", trend: up ? "uptrend" : "downtrend", go: up ? "up" : "down", buy: up ? "buy" : "sell", bought: up ? "bought" : "sold",
    tTop: up ? "pinakamataas" : "pinakamababa", tAbove: up ? "sa itaas ng" : "sa ilalim ng", tUnder: up ? "sa ilalim ng" : "sa itaas ng", tOver: up ? "mas mataas" : "mas mababa", tLess: up ? "mas mababa" : "mas mataas", tCandle: up ? "pula" : "berde", tOther: up ? "berde" : "pula", tGo: up ? "pataas" : "pababa", tBuy: up ? "bibili" : "magbebenta", tBought: up ? "bumili" : "nagbenta", edge: up ? "top" : "bottom", tEdge: up ? "itaas" : "ilalim", far: up ? "bottom" : "top", tFar: up ? "ilalim" : "itaas" };
}
const countOf = (n) => `${n} candle${n === 1 || guide.lang === "tl" ? "" : "s"}`, farOf = (a, b) => plain1(Math.abs(a / b - 1)), minus = (w) => (w.up ? "−" : "+");
/* Two prices with the lower one first, also for a short. */
const spanOf = (x, a, b, word) => [a, b].map((v) => x.b.way * v).sort((p, q) => p - q).map(price).join(word);
/* Everything the lesson needs to know about one bid. bars: the candles it was found on. */
function bidParts(b, bars) {
  const v = playSide(bars, bars.length - 1, b.way), k = b.look, w = wayWords(b.way), P = (x) => price(b.way * x), end = b.j >= 0 ? b.j : v.n, x = { b, v, k, w, P, id: b.id, end };
  const most = (a, i, j) => { let m = i; for (let q = i; q < j; q++) if (a[q] > a[m]) m = q; return m; }, least = (a, i, j) => { let m = i; for (let q = i; q < j; q++) if (a[q] < a[m]) m = q; return m; };
  if (["obest", "ob", "sweepote", "breaker", "tap"].includes(b.id)) {
    Object.assign(x, { p: k.top, q: k.low, i: k.break, z: k.block, old: k.old ?? -1, atr: v.atr[k.break] });
    x.peakAt = most(v.h, x.i, Math.max(x.i + 1, end)); x.peak = v.h[x.peakAt];
    x.base = b.id === "breaker" ? Math.min(v.l[x.z], v.l[x.old]) : b.id === "tap" ? v.l[k.sweep] : v.l[x.q];
    if (b.id === "breaker") { x.cut = x.p + 1; while (x.cut < x.i && v.l[x.cut] >= v.l[x.old]) x.cut++; }
    if (b.id === "tap") x.touch = v.l[least(v.l, k.tap, k.tap + REKT.apart)];
    x.entry = b.id === "ob" || b.id === "breaker" ? v.h[x.z] : b.id === "tap" ? v.c[k.sweep] : x.peak - REKT.back * (x.peak - v.l[x.q]);
  } else if (b.id === "gbest") Object.assign(x, { i: k.gap, atr: v.atr[k.gap], base: Math.min(v.l[k.gap - 2], v.l[k.gap - 3]), entry: v.l[k.gap] });
  else if (b.id === "rrange") {
    let p = k.from + 1; while (p < v.n && !(v.h[p] === k.high && isTop(v.h, p, 1))) p++;
    x.first = p + REKT.swing + 1; while (x.first < k.back && v.l[x.first] >= k.low) x.first++;
    Object.assign(x, { p, i: k.back, atr: v.atr[p + REKT.swing], base: k.deep, entry: v.c[k.back], goal: k.high });
  } else { // Monday range and Power of 3.
    const from = k.monday + k.wide + 1; x.deepAt = least(v.l, from, k.back + 1);
    Object.assign(x, { i: k.back, atr: v.atr[k.back], base: v.l[x.deepAt], entry: v.c[k.back], goal: k.high, day: k.wide + 1 });
  }
  x.stop = x.base - REKT.room * x.atr; x.risk = x.entry - x.stop;
  x.target = b.id === "obest" ? x.entry + x.risk : b.id === "gbest" ? x.entry + REKT.gapPays * x.risk : x.goal ?? x.peak;
  if (["obest", "gbest"].includes(b.id)) { let sum = 0; for (let q = x.i - 199; q <= x.i; q++) sum += v.c[q]; x.ma = sum / 200; }
  return x;
}
/* An empty one for the manual: the same sentences, without numbers. */
const noParts = (id, way = 1) => ({ id, w: wayWords(way), none: true });

/* ---- The criteria ---- Each: [passed, the rule, what this bid had]. null: not known yet. */
const isTop = (a, p, s) => { for (let d = 1; d <= REKT.swing; d++) if (s * a[p] < s * a[p - d] || s * a[p] <= s * a[p + d]) return false; return true; };
function criteriaOf(x) {
  const { id, w, v, k, P, b } = x, out = [], on = (test, rule, value) => out.push([x.none ? null : test(), rule, x.none ? "" : value()]), many = (a, b) => countOf(b - a);
  const trend = () => on(() => v.c[x.i] > x.ma, T(`${id === "gbest" ? "The third candle" : "The candle that broke the structure"} closed ${w.above} the MA 200, so the trend is ${w.go}`, `Nagsara ang ${id === "gbest" ? "ikatlong candle" : "candle na bumasag sa structure"} ${w.tAbove} MA 200, kaya ${w.tGo} ang trend`), () => T(`close ${P(v.c[x.i])}, MA 200 ${P(x.ma)}`, `close ${P(v.c[x.i])}, MA 200 ${P(x.ma)}`));
  if (["obest", "ob", "sweepote", "breaker", "tap"].includes(id)) {
    on(() => isTop(v.h, x.p, 1), T(`There is a swing ${w.high}: a candle ${w.over} than the ${REKT.swing} candles on each side`, `May swing ${w.high}: candle na ${w.tOver} kaysa sa ${REKT.swing} candle sa bawat gilid`), () => P(v.h[x.p]));
    on(() => v.c[x.i] > v.h[x.p] && x.i - x.p <= REKT.breakIn && mostIn(v.c, x.p + 1, x.i) <= v.h[x.p], T(`A candle closed ${w.above} it for the first time, at most ${REKT.breakIn} candles later`, `May unang candle na nagsara ${w.tAbove} swing na iyon, sa loob ng ${REKT.breakIn} candle`), () => T(`${many(x.p, x.i)} later, close ${P(v.c[x.i])}`, `makalipas ang ${many(x.p, x.i)}, close ${P(v.c[x.i])}`));
    if (id === "obest") trend();
    if (["sweepote", "breaker"].includes(id)) on(() => isTop(v.l, x.old, -1) && v.l[x.q] < v.l[x.old], T(`Before the break, the price swept an older swing ${w.low}`, `Bago ang break, nilampasan (sweep) ang mas lumang swing ${w.low}`), () => T(`${P(v.l[x.q])}, past ${P(v.l[x.old])}`, `${P(v.l[x.q])}, lampas sa ${P(v.l[x.old])}`));
    if (id === "breaker") on(() => v.c[x.z] > v.o[x.z] && x.z < x.cut && v.h[x.z] < v.c[x.i], T(`A ${w.other} candle stands before that sweep, and the break closed past it. That candle is the breaker`, `May ${w.tOther}ng candle bago ang sweep, at lumampas dito ang close ng break. Iyon ang breaker`), () => `${spanOf(x, v.l[x.z], v.h[x.z], "–")}`);
    else on(() => v.c[x.z] < v.o[x.z] && x.q - x.z < REKT.zone && x.z <= x.q && (id !== "ob" && id !== "tap" || v.h[x.z] < v.c[x.i]), T(`A ${w.candle} candle is at the ${w.low} of the move, or at most ${REKT.zone - 1} candles before it. That is the order block`, `May ${w.tCandle}ng candle sa ${w.low} ng galaw, o hanggang ${REKT.zone - 1} candle bago nito. Iyon ang order block`), () => `${spanOf(x, v.l[x.z], v.h[x.z], "–")}`);
    if (id === "tap") {
      on(() => v.l[k.tap] <= v.h[x.z], T("The price came back and touched the order block. The app does not enter yet", "Bumalik ang presyo at tumama sa order block. Hindi pa papasok ang app"), () => P(x.touch));
      on(() => k.sweep - k.tap >= REKT.apart && v.l[k.sweep] < x.touch && v.c[k.sweep] > x.touch, T(`At least ${REKT.apart} candles later, one candle swept that first touch and closed back ${w.above} it`, `Makalipas ang ${REKT.apart} candle o higit, may candle na lumampas sa unang tama at nagsara pabalik ${w.tAbove} presyong iyon`), () => T(`${many(k.tap, k.sweep)} later, close ${P(v.c[k.sweep])}`, `makalipas ang ${many(k.tap, k.sweep)}, close ${P(v.c[k.sweep])}`));
      on(() => v.l[k.sweep] > v.l[x.q] - REKT.room * x.atr, T(`It did not reach the give up line of the move itself`, `Hindi nito inabot ang ${w.low} ng buong galaw`), () => T(`${P(v.l[k.sweep])}, the ${w.low} is ${P(v.l[x.q])}`, `${P(v.l[k.sweep])}, ang ${w.low} ay ${P(v.l[x.q])}`));
    }
  } else if (id === "gbest") {
    on(() => v.l[x.i] - v.h[x.i - 2] >= REKT.gap * x.atr, T(`Three candles leave a gap: the ${w.low} of the third is ${w.above} the ${w.high} of the first, by at least ${REKT.gap} ATR`, `May gap sa tatlong candle: ang ${w.low} ng ikatlo ay na${w.tAbove} ${w.high} ng una, nang ${REKT.gap} ATR o higit`), () => `${((v.l[x.i] - v.h[x.i - 2]) / x.atr).toFixed(2)} ATR`);
    trend();
  } else if (id === "rrange") {
    on(() => isTop(v.l, k.from, -1) && isTop(v.h, x.p, 1) && x.p - k.from <= REKT.range, T(`A swing ${w.low}, then a swing ${w.high}, at most ${REKT.range} candles apart. They are the range`, `May swing ${w.low}, tapos swing ${w.high}, na hanggang ${REKT.range} candle ang pagitan. Iyon ang range`), () => `${spanOf(x, k.low, k.high, "–")}`);
    on(() => k.high - k.low >= REKT.tall * x.atr, T(`The range is at least ${REKT.tall} ATR tall`, `Hindi bababa sa ${REKT.tall} ATR ang taas ng range`), () => `${((k.high - k.low) / x.atr).toFixed(1)} ATR`);
    on(() => k.deep < k.low && mostIn(v.h, x.p + REKT.swing + 1, x.first + 1) <= k.high, T(`The ${w.low} of the range was swept first, before the ${w.high}`, `Ang ${w.low} ng range ang unang nilampasan, hindi ang ${w.high}`), () => P(k.deep));
    on(() => v.c[x.i] > v.h[k.roof] && v.c[x.i] > k.low && x.i - x.first <= REKT.backIn, T(`At most ${REKT.backIn} candles later, a candle closed back inside the range and ${w.above} the last small ${w.high}`, `Sa loob ng ${REKT.backIn} candle, may nagsara pabalik sa loob ng range at ${w.tAbove} huling maliit na ${w.high}`), () => T(`${P(v.h[k.roof])}, close ${P(v.c[x.i])}`, `${P(v.h[k.roof])}, close ${P(v.c[x.i])}`));
  } else {
    on(() => Math.floor(v.t[k.monday] / 86400 + 3) % 7 === 0 && k.wide + 1 >= 1, T("Monday (from 00:00 UTC, 8 AM in the Philippines) is finished, and its high and low are marked", "Tapos na ang Lunes (mula 00:00 UTC, 8 AM sa Pilipinas) at nakamarka ang high at low nito"), () => `${spanOf(x, k.low, k.high, "–")}`);
    on(() => x.base < k.line, id === "monday" ? T(`Later in the week, the price swept the ${w.low} of Monday`, `Sa parehong linggo, nilampasan ang ${w.low} ng Lunes`) : T(`The price swept the ${w.low} of the Monday of last week, which was still untouched last week`, `Nilampasan ang ${w.low} ng Lunes noong nakaraang linggo, na hindi pa nagalaw noon`), () => T(`${P(x.base)}, past ${P(k.line)}`, `${P(x.base)}, lampas sa ${P(k.line)}`));
    on(() => v.c[x.i] > k.line, T(`A candle closed back ${w.above} that line`, `May candle na nagsara pabalik ${w.tAbove} linyang iyon`), () => `close ${P(v.c[x.i])}`);
    on(() => mostIn(v.h, k.monday + k.wide + 1, x.i + 1) < k.high, T(`The ${w.high} of this Monday was not touched before that`, `Hindi pa naabot ang ${w.high} ng Lunes na ito bago iyon`), () => P(k.high));
  }
  if (["obest", "ob", "sweepote", "breaker", "gbest"].includes(id)) on(() => (b.j < 0 ? null : b.j - b.sig <= REKT.wait), T(`The price came back to the bid within ${REKT.wait} candles`, `Bumalik ang presyo sa bid sa loob ng ${REKT.wait} candle`), () => (b.j < 0 ? T("still waiting", "naghihintay pa") : T(`after ${many(b.sig, b.j)}`, `makalipas ang ${many(b.sig, b.j)}`)));
  if (id === "obest") on(() => x.risk / Math.abs(x.entry) >= REKT.wide, T(`Give up is at least ${REKT.wide * 100}% away. A smaller stop is hit too easily by normal moves`, `Hindi bababa sa ${REKT.wide * 100}% ang layo ng give up. Madaling matamaan ng normal na galaw ang mas maliit`), () => plain1(x.risk / Math.abs(x.entry)));
  else if (id !== "gbest") on(() => x.target - x.entry >= x.risk && x.risk / Math.abs(x.entry) >= REKT.least, T("Take profit is at least as far away as give up", "Ang take profit ay kasinlayo ng give up o mas malayo pa"), () => T(`${((x.target - x.entry) / x.risk).toFixed(1)} to 1`, `${((x.target - x.entry) / x.risk).toFixed(1)} sa 1`));
  return out;
}

/* ---- Why the prices are there ---- Each: [the reason, the sum]. */
function pricesOf(x) {
  const { id, w, v, k, P } = x, sum = (text) => (x.none ? "" : text());
  const entry = id === "obest" || id === "sweepote" ? [T(`${REKT.back * 100}% of the way back into the move, from its ${w.high} to its ${w.low}. Waiting there gives a better price than entering at the break.`, `${REKT.back * 100}% ng pagbalik sa galaw, mula ${w.high} hanggang ${w.low} nito. Mas maganda ang presyo rito kaysa pumasok agad sa break.`), sum(() => `${P(x.peak)} ${minus(w)} ${REKT.back} × ${price(Math.abs(x.peak - v.l[x.q]))} = ${P(x.entry)}`)]
    : id === "gbest" ? [T(`The near edge of the gap: the ${w.low} of the third candle.`, `Ang malapit na gilid ng gap: ang ${w.low} ng ikatlong candle.`), ""]
    : id === "ob" || id === "breaker" ? [T(`The near edge of the box: the ${w.high} of that candle.`, `Ang malapit na gilid ng kahon: ang ${w.high} ng candle na iyon.`), ""]
    : [T("The close of the candle that came back. The app enters only after that candle has closed.", "Ang close ng candle na bumalik. Papasok lang ang app kapag nagsara na ang candle na iyon."), ""];
  const from = id === "gbest" ? T(`the ${w.low} of the first candle, or of the candle before it if that is ${w.less}`, `${w.low} ng unang candle, o ng candle bago nito kung ${w.tLess} iyon`) : id === "breaker" ? T(`the ${w.low} of the breaker, or the older swing ${w.low} if that is ${w.less}`, `${w.low} ng breaker, o ng mas lumang swing ${w.low} kung ${w.tLess} iyon`) : id === "tap" ? T(`the ${w.low} of the candle that swept`, `${w.low} ng candle na nag-sweep`) : ["rrange", "monday", "po3"].includes(id) ? T(`the end of the sweep`, `dulo ng sweep`) : T(`the ${w.low} of the move`, `${w.low} ng buong galaw`);
  const stop = [T(`A little past ${from}. If the price gets there, the idea was wrong. The extra room is ${REKT.room} ATR.`, `Lampas nang kaunti sa ${from}. Kapag umabot dito, mali ang idea. Ang dagdag na layo ay ${REKT.room} ATR.`), sum(() => `${P(x.base)} ${minus(w)} ${REKT.room} × ${price(x.atr)} = ${P(x.stop)}`)];
  const far = sum(() => price(x.risk)), plus = w.up ? "+" : "−";
  const target = id === "obest" ? [T("As far from the entry as give up (1 to 1).", "Kasinlayo ng give up mula sa entry (1 sa 1)."), sum(() => `${P(x.entry)} ${plus} ${far} = ${P(x.target)}`)] : id === "gbest" ? [T(`${REKT.gapPays} times as far from the entry as give up (${REKT.gapPays} to 1).`, `${REKT.gapPays}× ng layo ng give up mula sa entry (${REKT.gapPays} sa 1).`), sum(() => `${P(x.entry)} ${plus} ${REKT.gapPays} × ${far} = ${P(x.target)}`)]
    : id === "rrange" ? [T(`The other side of the range: its ${w.high}.`, `Ang kabilang gilid ng range: ang ${w.high} nito.`), ""] : id === "monday" || id === "po3" ? [T(`The ${w.high} of this Monday.`, `Ang ${w.high} ng Lunes na ito.`), ""] : [T(`The ${w.top} price after the break.`, `Ang ${w.tTop} na presyo pagkatapos ng break.`), ""];
  return { entry, stop, target };
}

/* ---- The drawings, one at a time ---- Each step: the sentence, the place of its number, and the boxes and lines that come with it. key: the same thing is not drawn twice. */
function storyOf(x) {
  const { id, w, v, k, P, b } = x, out = [], up = b.way, end = b.j >= 0 ? b.j : v.n - 1, real = (n) => b.way * n, box = (a, z, lo, hi, name) => { const [m, n] = [real(lo), real(hi)].sort((p, q) => p - q); return { a, b: z, lo: m, hi: n, name }; };
  const add = (key, i, n, side, tag, text, more = {}) => out.push({ key: `${key}${i}`, i, v: real(n), side: side * up, tag, text, boxes: [], lines: [], ...more });
  if (["obest", "ob", "sweepote", "breaker", "tap"].includes(id)) {
    if (x.old >= 0) add("old", x.old, v.l[x.old], 1, `Old ${w.low}`, T(`An older swing ${w.low} at ${P(v.l[x.old])}. Many traders keep their stops just past it.`, `Mas lumang swing ${w.low} sa ${P(v.l[x.old])}. Maraming trader ang naglalagay ng stop lampas dito.`));
    add("top", x.p, v.h[x.p], -1, `Swing ${w.high}`, T(`A swing ${w.high} at ${P(v.h[x.p])}: ${w.over} than the ${REKT.swing} candles on each side. This is the line to break.`, `Swing ${w.high} sa ${P(v.h[x.p])}: ${w.tOver} kaysa sa ${REKT.swing} candle sa bawat gilid. Ito ang linyang babasagin.`), { lines: [{ a: x.p, b: x.i, v: real(v.h[x.p]) }] });
    const swept = x.old >= 0;
    add("low", x.q, v.l[x.q], 1, swept ? "Sweep" : `Start of the move`, swept ? T(`The price swept the older ${w.low} and reached ${P(v.l[x.q])}. This is the ${w.low} of the move.`, `Nilampasan ng presyo ang lumang ${w.low} at umabot sa ${P(v.l[x.q])}. Ito ang ${w.low} ng galaw.`) : T(`The ${w.low} of the move, at ${P(v.l[x.q])}. The move starts here.`, `Ang ${w.low} ng galaw, sa ${P(v.l[x.q])}. Dito nagsimula ang galaw.`), swept ? { lines: [{ a: x.old, b: x.q, v: real(v.l[x.old]) }] } : {});
    add("break", x.i, v.h[x.i], -1, "Structure break", T(`A candle closed at ${P(v.c[x.i])}, ${w.above} the line. The structure broke ${w.go}, so the app looks only for a ${w.dir}.`, `Nagsara ang candle sa ${P(v.c[x.i])}, ${w.tAbove} linya. Nabasag ang structure ${w.tGo}, kaya ${w.dir} lang ang hahanapin ng app.`));
    if (id === "obest" || id === "sweepote") add("peak", x.peakAt, v.h[x.peakAt], -1, `${w.up ? "Top" : "Bottom"} of the move`, T(`The move went on to ${P(x.peak)}. The way back is measured from here to ${P(v.l[x.q])}.`, `Umabot ang galaw sa ${P(x.peak)}. Mula rito hanggang ${P(v.l[x.q])} susukatin ang pagbalik.`));
    add(id === "breaker" ? "breaker" : "zone", x.z, (v.l[x.z] + v.h[x.z]) / 2, 0, "", id === "breaker" ? T(`The ${w.other} candle before the sweep, ${spanOf(x, v.l[x.z], v.h[x.z], " to ")}. The sweep broke this zone, and then the price came back past it. It may now work from the other side.`, `Ang ${w.tOther}ng candle bago ang sweep, ${spanOf(x, v.l[x.z], v.h[x.z], " hanggang ")}. Nabasag ito ng sweep, tapos nalampasan ulit pabalik. Puwede na itong gumana sa kabilang panig.`)
      : T(`The order block: the last ${w.candle} candle before the move ${w.go}, ${spanOf(x, v.l[x.z], v.h[x.z], " to ")}. The idea is that large traders still have orders here.`, `Ang order block: ang huling ${w.tCandle}ng candle bago ang galaw ${w.tGo}, ${spanOf(x, v.l[x.z], v.h[x.z], " hanggang ")}. Ang idea: may naiwan pang order dito ang malalaking trader.`), { put: Math.min(end, x.i + 2), boxes: [box(x.z, end, v.l[x.z], v.h[x.z], id === "breaker" ? "Breaker" : "Order block")] }); // The number stands in the box, away from the first candles.
    if (id === "tap") {
      add("tap", k.tap, v.l[k.tap], 1, "First touch", T(`The first touch of the box, as far as ${P(x.touch)}. The app still waits.`, `Unang tama sa kahon, hanggang ${P(x.touch)}. Naghihintay pa ang app.`));
      add("tapsweep", k.sweep, v.l[k.sweep], 1, "Sweep and close back", T(`This candle swept the first touch and closed back at ${P(v.c[k.sweep])}.`, `Nilampasan ng candle na ito ang unang tama at nagsara pabalik sa ${P(v.c[k.sweep])}.`));
    }
  } else if (id === "gbest") {
    const i = x.i;
    add("gap", i - 1, v.h[i - 1], -1, "Fast candle", T(`The price moved fast here. Compare the candle before it with the candle after it.`, `Mabilis ang galaw dito. Ikumpara ang candle bago nito at ang candle pagkatapos.`));
    add("gapbox", i, v.l[i], 1, "", T(`They do not touch. The empty part, ${spanOf(x, v.h[i - 2], v.l[i], " to ")}, is the fair value gap. It is ${((v.l[i] - v.h[i - 2]) / x.atr).toFixed(2)} ATR wide. The price may come back to fill it.`, `Hindi sila nagkadikit. Ang bakanteng bahagi, ${spanOf(x, v.h[i - 2], v.l[i], " hanggang ")}, ang fair value gap. Nasa ${((v.l[i] - v.h[i - 2]) / x.atr).toFixed(2)} ATR ang laki. Puwedeng bumalik ang presyo para punan ito.`), { boxes: [box(i - 2, end, v.h[i - 2], v.l[i], "Fair value gap")] });
  } else if (id === "rrange") {
    add("rlow", k.from, k.low, 1, `Range ${w.low}`, T(`A swing ${w.low} at ${P(k.low)}. This is one side of the range.`, `Swing ${w.low} sa ${P(k.low)}. Ito ang isang gilid ng range.`));
    add("rhigh", x.p, k.high, -1, `Range ${w.high}`, T(`Then a swing ${w.high} at ${P(k.high)}, the other side. The box between them is the range.`, `Sumunod ang swing ${w.high} sa ${P(k.high)}, ang kabilang gilid. Ang kahon sa pagitan ang range.`), { boxes: [box(k.from, k.back, k.low, k.high, "Range")] });
    add("rsweep", k.sweep, v.l[k.sweep], 1, "Sweep", T(`The price went ${w.under} the range, to ${P(k.deep)}, and hit the stops there.`, `Lumampas ang presyo ${w.tUnder} range, hanggang ${P(k.deep)}, at tinamaan ang mga stop doon.`));
    add("rback", k.back, v.h[k.back], -1, "Break back", T(`A candle closed at ${P(v.c[k.back])}: back inside the range, and ${w.above} the last small ${w.high} at ${P(v.h[k.roof])}.`, `Nagsara ang candle sa ${P(v.c[k.back])}: nakabalik sa loob ng range at ${w.tAbove} huling maliit na ${w.high} sa ${P(v.h[k.roof])}.`), { lines: [{ a: k.roof, b: k.back, v: real(v.h[k.roof]) }] });
  } else {
    const last = id === "po3";
    if (last) add("oldday", k.old, k.line, 1, "Last Monday", T(`The Monday ${w.low} of last week, at ${P(k.line)}. The price did not go past it that week.`, `Ang ${w.low} ng Lunes noong nakaraang linggo, sa ${P(k.line)}. Hindi ito nalampasan noong linggong iyon.`));
    add("monday", k.monday + Math.floor(k.wide / 2), k.high, -1, "", T(`Monday moved between ${price(Math.min(real(k.low), real(k.high)))} and ${price(Math.max(real(k.low), real(k.high)))}. This box is the range of the week.`, `Gumalaw ang Lunes mula ${price(Math.min(real(k.low), real(k.high)))} hanggang ${price(Math.max(real(k.low), real(k.high)))}. Ang kahong ito ang range ng linggo.`), { boxes: [box(k.monday, k.monday + k.wide, k.low, k.high, "Monday")] });
    add("msweep", x.deepAt, v.l[x.deepAt], 1, "Sweep", T(`The price swept ${last ? "the line of last week" : `Monday's ${w.low}`} and reached ${P(x.base)}.`, `Nilampasan ng presyo ang ${last ? "linya ng nakaraang linggo" : `${w.low} ng Lunes`} at umabot sa ${P(x.base)}.`), { lines: [{ a: last ? k.old : k.monday, b: k.back, v: real(k.line) }] });
    add("mback", k.back, v.h[k.back], -1, "Close back", T(`Then a candle closed back ${w.above} the line, at ${P(v.c[k.back])}. The move out was false.`, `Pagkatapos, may nagsara pabalik ${w.tAbove} linya, sa ${P(v.c[k.back])}. Peke ang paglampas.`));
  }
  return out;
}

/* ---- Plot it yourself ---- The same steps by hand, for TradingView or paper. */
function plotSteps(x) {
  const { id, w, v, k, P } = x, n = (make) => (x.none ? "" : ` (${make()})`), out = [], block = ["obest", "ob", "sweepote", "breaker", "tap"].includes(id), old = id === "sweepote" || id === "breaker";
  out.push(id === "monday" || id === "po3" ? T("Open the coin on a timeframe from 30m to 1D, for example 4h, and set the time of the chart to UTC.", "Buksan ang coin sa timeframe na 30m hanggang 1D, halimbawa 4h, at gawing UTC ang oras ng chart.") : T(`Open the coin on ${x.none ? "your timeframe, for example 4h" : frameName(kit.frame)}. Add the indicator ATR with length 14${id === "obest" || id === "gbest" ? ", and a moving average (MA) with length 200" : ""}.`, `Buksan ang coin sa ${x.none ? "timeframe mo, halimbawa 4h" : frameName(kit.frame)}. Idagdag ang indicator na ATR, length 14${id === "obest" || id === "gbest" ? ", at moving average (MA), length 200" : ""}.`));
  if (id === "obest") out.push(T(`Check the trend. For a ${w.dir}, the price must be ${w.above} the MA 200${n(() => P(x.ma))}. If not, stop here.`, `Tingnan ang trend. Para sa ${w.dir}, dapat na${w.tAbove} MA 200 ang presyo${n(() => P(x.ma))}. Kung hindi, tumigil na.`));
  if (block) {
    out.push(T(`Find the swing ${w.high}: a candle whose ${w.high} is ${w.over} than the ${REKT.swing} candles before it and the ${REKT.swing} after it. Put a horizontal line there${n(() => P(v.h[x.p]))}.`, `Hanapin ang swing ${w.high}: candle na ang ${w.high} ay ${w.tOver} kaysa sa ${REKT.swing} candle bago nito at ${REKT.swing} pagkatapos. Lagyan ng horizontal line${n(() => P(v.h[x.p]))}.`));
    if (old) out.push(T(`Find an older swing ${w.low} before it${n(() => P(v.l[x.old]))}. The price must go past it before the break${n(() => P(v.l[x.q]))}. If it does not, this is not a ${id === "breaker" ? "breaker" : "sweep"}.`, `Hanapin ang mas lumang swing ${w.low} bago nito${n(() => P(v.l[x.old]))}. Dapat lumampas dito ang presyo bago ang break${n(() => P(v.l[x.q]))}. Kung hindi, hindi ito ${id === "breaker" ? "breaker" : "sweep"}.`));
    out.push(T(`Wait until a candle closes ${w.above} the line. The body must close there. A wick alone does not count.`, `Hintaying may candle na magsara ${w.tAbove} linya. Dapat doon magsara ang katawan ng candle. Hindi sapat ang buntot lang.`));
    if (id === "obest" || id === "sweepote") {
      out.push(T(`Check for the order block: a ${w.candle} candle at the ${w.low} of the move, or at most ${REKT.zone - 1} candles before it. Draw a rectangle over it${n(() => `${spanOf(x, v.l[x.z], v.h[x.z], " to ")}`)}. It shows where the move began. The bid does not wait at its edge.`, `Tingnan kung may order block: ${w.tCandle}ng candle sa ${w.low} ng galaw, o hanggang ${REKT.zone - 1} candle bago nito. Lagyan ng rectangle${n(() => `${spanOf(x, v.l[x.z], v.h[x.z], " hanggang ")}`)}. Ipinapakita nito kung saan nagsimula ang galaw. Hindi sa gilid nito ang bid.`));
      out.push(T(`Take the tool Fib retracement. Press the ${w.low} of the move${n(() => P(v.l[x.q]))}, then its ${w.high}${n(() => P(x.peak))}. In the settings, add the level ${REKT.back}. That line is the entry${n(() => P(x.entry))}. While the price makes a new ${w.high}, move the second point with it.`, `Kunin ang Fib retracement. Pindutin ang ${w.low} ng galaw${n(() => P(v.l[x.q]))}, saka ang ${w.high} nito${n(() => P(x.peak))}. Sa settings, idagdag ang level na ${REKT.back}. Iyon ang entry${n(() => P(x.entry))}. Habang gumagawa ng bagong ${w.high} ang presyo, ilipat doon ang ikalawang point.`));
    } else if (id === "breaker") out.push(T(`Find the last ${w.other} candle before the price went past the older ${w.low}. Draw a rectangle from its low to its high${n(() => `${spanOf(x, v.l[x.z], v.h[x.z], " to ")}`)}. The ${w.edge} of the box is the entry${n(() => P(x.entry))}.`, `Hanapin ang huling ${w.tOther}ng candle bago nalampasan ang lumang ${w.low}. Gumuhit ng rectangle mula low hanggang high nito${n(() => `${spanOf(x, v.l[x.z], v.h[x.z], " hanggang ")}`)}. Ang ${w.tEdge} ng kahon ang entry${n(() => P(x.entry))}.`));
    else out.push(T(`Find the ${w.low} of the move${n(() => P(v.l[x.q]))}. Take the last ${w.candle} candle there, at most ${REKT.zone - 1} candles before it. Draw a rectangle from its low to its high${n(() => `${spanOf(x, v.l[x.z], v.h[x.z], " to ")}`)}.${id === "ob" ? ` The ${w.edge} of the box is the entry${n(() => P(x.entry))}.` : ""}`, `Hanapin ang ${w.low} ng galaw${n(() => P(v.l[x.q]))}. Kunin ang huling ${w.tCandle}ng candle doon, hanggang ${REKT.zone - 1} candle bago nito. Gumuhit ng rectangle mula low hanggang high nito${n(() => `${spanOf(x, v.l[x.z], v.h[x.z], " hanggang ")}`)}.${id === "ob" ? ` Ang ${w.tEdge} ng kahon ang entry${n(() => P(x.entry))}.` : ""}`));
    if (id === "tap") {
      out.push(T(`Wait for the first touch of the box. Mark the ${w.up ? "lowest" : "highest"} price of that candle and the ${REKT.apart - 1} after it${n(() => P(x.touch))}. Do not enter yet.`, `Hintayin ang unang tama sa kahon. Markahan ang ${w.up ? "pinakamababang" : "pinakamataas na"} presyo ng candle na iyon at ng ${REKT.apart - 1} kasunod${n(() => P(x.touch))}. Huwag munang pumasok.`));
      out.push(T(`Wait for a candle that goes past that price but closes back ${w.above} it. Enter at its close${n(() => P(x.entry))}.`, `Hintayin ang candle na lalampas sa presyong iyon pero magsasara pabalik ${w.tAbove} rito. Pumasok sa close nito${n(() => P(x.entry))}.`));
    }
  } else if (id === "gbest") {
    out.push(T(`Find three candles in a row with one fast move ${w.go}. Compare the first with the third. There is a gap only when the ${w.low} of the third${n(() => P(v.l[x.i]))} is ${w.above} the ${w.high} of the first${n(() => P(v.h[x.i - 2]))}.`, `Humanap ng tatlong magkakasunod na candle na may isang mabilis na galaw ${w.tGo}. Ikumpara ang una at ikatlo. May gap lang kapag ang ${w.low} ng ikatlo${n(() => P(v.l[x.i]))} ay na${w.tAbove} ${w.high} ng una${n(() => P(v.h[x.i - 2]))}.`));
    out.push(T(`Measure the gap. It must be at least half of the ATR of the third candle${n(() => `${price(v.l[x.i] - v.h[x.i - 2])}, and half of the ATR is ${price(x.atr * REKT.gap)}`)}.`, `Sukatin ang gap. Dapat kalahati o higit ng ATR sa ikatlong candle${n(() => `${price(v.l[x.i] - v.h[x.i - 2])}, at ang kalahati ng ATR ay ${price(x.atr * REKT.gap)}`)}.`));
    out.push(T(`Check the trend. The third candle must close ${w.above} the MA 200${n(() => P(x.ma))}.`, `Tingnan ang trend. Dapat magsara ang ikatlong candle ${w.tAbove} MA 200${n(() => P(x.ma))}.`));
    out.push(T(`Draw a rectangle over the gap. Its near edge, the ${w.low} of the third candle, is the entry${n(() => P(x.entry))}.`, `Gumuhit ng rectangle sa gap. Ang malapit na gilid, ang ${w.low} ng ikatlong candle, ang entry${n(() => P(x.entry))}.`));
  } else if (id === "rrange") {
    out.push(T(`Find a swing ${w.low} and the next swing ${w.high}, at most ${REKT.range} candles apart. Each must stand out from the ${REKT.swing} candles on both sides. Draw a rectangle between them${n(() => `${spanOf(x, k.low, k.high, " to ")}`)}.`, `Hanapin ang swing ${w.low} at ang kasunod na swing ${w.high}, hanggang ${REKT.range} candle ang pagitan. Dapat lampas ang bawat isa sa ${REKT.swing} candle sa magkabilang gilid. Gumuhit ng rectangle sa pagitan${n(() => `${spanOf(x, k.low, k.high, " hanggang ")}`)}.`));
    out.push(T(`Check the size. The range must be at least ${REKT.tall} times the ATR${n(() => `${price(k.high - k.low)}, and ${REKT.tall} × ATR is ${price(REKT.tall * x.atr)}`)}.`, `Tingnan ang laki. Dapat ${REKT.tall} beses ng ATR o higit ang range${n(() => `${price(k.high - k.low)}, at ang ${REKT.tall} × ATR ay ${price(REKT.tall * x.atr)}`)}.`));
    out.push(T(`Wait until the price goes ${w.under} the box. Mark the end of that sweep${n(() => P(k.deep))}, and the last small ${w.high} before it${n(() => P(v.h[k.roof]))}.`, `Hintaying lumampas ang presyo ${w.tUnder} kahon. Markahan ang dulo ng sweep${n(() => P(k.deep))} at ang huling maliit na ${w.high} bago nito${n(() => P(v.h[k.roof]))}.`));
    out.push(T(`Wait for a candle that closes back inside the box and ${w.above} that small ${w.high}. Enter at its close${n(() => P(x.entry))}.`, `Hintayin ang candle na magsasara pabalik sa loob ng kahon at ${w.tAbove} maliit na ${w.high}. Pumasok sa close nito${n(() => P(x.entry))}.`));
  } else {
    out.push(T(`When Monday is over, draw a rectangle from its low to its high${n(() => `${spanOf(x, k.low, k.high, " to ")}`)}.`, `Pagkatapos ng Lunes, gumuhit ng rectangle mula low hanggang high nito${n(() => `${spanOf(x, k.low, k.high, " hanggang ")}`)}.`));
    if (id === "po3") out.push(T(`Go back one week. Put a horizontal line at the ${w.low} of that Monday${n(() => P(k.line))}. It counts only if the price did not go past it in the rest of that week.`, `Bumalik ng isang linggo. Lagyan ng horizontal line ang ${w.low} ng Lunes na iyon${n(() => P(k.line))}. Pasok lang ito kung hindi nalampasan sa natitirang araw ng linggong iyon.`));
    out.push(T(`Wait until the price goes past ${id === "po3" ? "that line" : `the ${w.low} of the box`} and a candle closes back ${w.above} it. Enter at that close${n(() => P(x.entry))}.`, `Hintaying lumampas ang presyo sa ${id === "po3" ? "linyang iyon" : `${w.low} ng kahon`} at may candle na magsara pabalik ${w.tAbove} rito. Pumasok sa close na iyon${n(() => P(x.entry))}.`));
    out.push(T(`If the price touches the ${w.high} of the box first${n(() => P(k.high))}, there is no trade this week.`, `Kung mauna ang tama sa ${w.high} ng kahon${n(() => P(k.high))}, walang trade ngayong linggo.`));
  }
  const why = pricesOf(x), join = ([a, b]) => `${a}${b ? ` ${b}.` : ""}`;
  out.push(T(`Give up: ${join(why.stop)} Use the ATR of the candle ${block ? "that broke the structure" : id === "gbest" ? "that closed the gap" : id === "rrange" ? `${REKT.swing} after the second swing` : "that closed back"}.`, `Give up: ${join(why.stop)} Gamitin ang ATR ng candle ${block ? "na bumasag sa structure" : id === "gbest" ? "na kumumpleto sa gap" : id === "rrange" ? `na ika-${REKT.swing} pagkatapos ng ikalawang swing` : "na nagsara pabalik"}.`));
  out.push(T(`Take profit: ${join(why.target)}`, `Take profit: ${join(why.target)}`));
  out.push(T("Last check: go through the criteria one by one. If one of them fails, there is no trade.", "Huling check: isa-isahin ang criteria. Kapag may isang bumagsak, walang trade."));
  return out;
}
const IDEAS = {
  obest: () => T("The structure broke in the direction of the trend. The idea is that the price comes back part of the way before it goes on, so the bid waits deep in that way back.", "Nabasag ang structure sa direksyon ng trend. Ang idea: babalik muna ang presyo bago magpatuloy, kaya malalim sa pagbalik naghihintay ang bid."),
  gbest: () => T("A move so fast that it leaves an empty part between the first and the third candle. The idea is that the price comes back to that part, then goes on with the trend.", "Sobrang bilis ng galaw kaya may naiwang bakante sa pagitan ng una at ikatlong candle. Ang idea: babalikan iyon ng presyo, saka magpapatuloy sa trend."),
  ob: () => T("The last opposite candle before a strong move. The idea is that large traders still have orders there. The bid waits at its edge.", "Ang huling kabaligtad na candle bago ang malakas na galaw. Ang idea: may naiwan pang order doon ang malalaking trader. Sa gilid nito naghihintay ang bid."),
  sweepote: () => T("First the price goes past an old low, where many stops are. Then it turns and breaks the structure. The bid waits at 0.705 of the way back.", "Lalampas muna ang presyo sa lumang low, kung saan maraming stop. Saka ito babaliktad at babasagin ang structure. Sa 0.705 ng pagbalik naghihintay ang bid."),
  breaker: () => T("A zone that failed. A sweep broke it, then the price came back past it. The idea is that the same zone now works from the other side.", "Isang zone na bumigay. Binasag ito ng sweep, tapos nalampasan ulit pabalik. Ang idea: gagana na ang zone sa kabilang panig."),
  rrange: () => T("The price goes out of one side of a range, hits the stops there, and comes back. The idea is that it then goes to the other side.", "Lalabas ang presyo sa isang gilid ng range, tatamaan ang mga stop, saka babalik. Ang idea: pupunta ito sa kabilang gilid."),
  tap: () => T("Do not enter at the first touch of an order block. Wait until that touch is swept and a candle closes back.", "Huwag pumasok sa unang tama sa order block. Hintaying malampasan ang tamang iyon at may candle na magsara pabalik."),
  monday: () => T("The high and low of Monday are the borders of the week. The idea is that a false move past one side goes on to the other side. In our test, when one side was taken on Tuesday or Wednesday, the other side was taken in the same week 48% of the time. That is close to a coin flip.", "Ang high at low ng Lunes ang hangganan ng linggo. Ang idea: kapag peke ang paglampas sa isang gilid, pupunta ang presyo sa kabila. Sa test natin, kapag nakuha ang isang gilid ng Martes o Miyerkules, 48% lang ng panahon nakuha ang kabila sa parehong linggo. Halos toss coin."),
  po3: () => T("Three parts: a quiet range, a false move that sweeps an old low or high, then the real move. Here the old line is the Monday of last week.", "May tatlong bahagi: tahimik na range, pekeng galaw na lalampas sa lumang low o high, saka ang totoong galaw. Dito, ang lumang linya ay ang Lunes ng nakaraang linggo."),
};

/* ---- The trade plan and the lesson of the open bid ---- */
const partsOf = new WeakMap(), matesOf = (b) => b.mates || [];
function readBid(b) {
  const bars = kit.data.get(`${kit.frame}|${b.s}`).bars, old = partsOf.get(b);
  if (old && old.bars === bars && old.n === bars.length) return old.x;
  const x = bidParts(b, bars);
  partsOf.set(b, { bars, n: bars.length, x });
  return x;
}
/* The steps of a bid. all: also those of the strategies that agreed. The last ones are the entry, give up, take profit, and the result. */
function lessonSteps(b, all) {
  const out = [], seen = new Set(), mates = all ? matesOf(b) : [], name = (x) => playTab().setups[x.id].name, step = KIT_FRAMES[kit.frame], group = [...mates, b];
  group.forEach((one, n) => {
    const x = readBid(one), head = mates.length ? T(`Strategy ${n + 1} of ${group.length}: ${name(one)}`, `Strategy ${n + 1} sa ${group.length}: ${name(one)}`) : name(one);
    for (const s of storyOf(x)) if (!seen.has(s.key)) { seen.add(s.key); out.push({ ...s, head }); }
    if (one !== b) out.push({ key: `in${one.id}`, i: one.j, v: one.entry, side: one.way, tag: `${name(one).split(",")[0]} in`, head, boxes: [], lines: [], text: T(`${name(one)} ${x.w.bought} here at ${price(one.entry)}, on ${when(one.close ? one.at + step : one.at)}. Its bid was still open when the next one came.`, `Dito ${x.w.tBought} ang ${name(one)} sa ${price(one.entry)}, noong ${when(one.close ? one.at + step : one.at)}. Bukas pa ang bid nito nang dumating ang susunod.`) });
  });
  const x = readBid(b), { w } = x, why = pricesOf(x), i = b.j >= 0 ? b.j : x.v.n - 1, wait = b.state === "Waiting", plan = T("The trade plan", "Ang trade plan"), said = ([a, s]) => `${a}${s ? ` ${s}.` : ""}`, base = { boxes: [], lines: [], head: plan };
  if (mates.length) out.push({ ...base, key: "agree", i: b.sig, v: null, text: T(`Now ${group.length} strategies say ${w.dir} on ${b.s}${wait ? ", as soon as the last bid is filled" : ""}: ${group.map(name).join(" + ")}. That is why the app chose this coin.`, `Ngayon, ${group.length} strategy na ang nagsasabing ${w.dir} sa ${b.s}${wait ? ", kapag napuno ang huling bid" : ""}: ${group.map(name).join(" + ")}. Ito ang dahilan kung bakit pinili ng app ang coin na ito.`) });
  out.push({ ...base, key: "entry", part: "entry", i, v: b.entry, text: `${wait ? T(`Wait to ${w.buy} at ${price(b.entry)}.`, `Hintaying ${w.up ? "bumili" : "magbenta"} sa ${price(b.entry)}.`) : T(`The app ${w.bought} at ${price(b.entry)}.`, `${w.up ? "Bumili" : "Nagbenta"} ang app sa ${price(b.entry)}.`)} ${said(why.entry)}` });
  out.push({ ...base, key: "stop", part: "stop", i: i + 3, v: b.stop, text: `${T(`Give up at ${price(b.stop)}, ${farOf(b.stop, b.entry)} away.`, `Give up sa ${price(b.stop)}, ${farOf(b.stop, b.entry)} ang layo.`)} ${said(why.stop)}` });
  out.push({ ...base, key: "target", part: "target", i: i + 3, v: b.target, text: `${T(`Take profit at ${price(b.target)}, ${farOf(b.target, b.entry)} away.`, `Take profit sa ${price(b.target)}, ${farOf(b.target, b.entry)} ang layo.`)} ${said(why.target)}` });
  if (all) out.push({ ...base, key: "end", part: "end", i: b.endAt ?? i, v: null, text: endWords(b) });
  return out;
}
const END_WORDS = { target: () => T("It reached take profit", "Naabot ang take profit"), stop: () => T("It hit give up", "Tinamaan ang give up"), time: () => T("The time was over, so it closed", "Naubos ang oras, kaya isinara") };
function endWords(b) {
  if (b.state === "Ended") return `${b.made > 0 ? T("It worked.", "Panalo.") : T("It did not work.", "Talo.")} ${END_WORDS[b.how]()} ${T("on", "noong")} ${when(b.endT + KIT_FRAMES[kit.frame])}: ${share(b.made)} ${T("after fees", "bawas ang fees")}. ${b.made > 0 ? T("One win does not prove the setup. The test over many bids counts more.", "Hindi patunay ang isang panalo. Mas mahalaga ang test sa maraming bid.") : T("All criteria passed and it still lost. That is normal, and it is why give up is set before the entry.", "Pasado ang lahat ng criteria pero natalo pa rin. Normal iyon, kaya nakatakda ang give up bago pumasok.")}`;
  return b.state === "Working" ? T("The bid is still open. It ends at give up, at take profit, or when its time is over.", "Bukas pa ang bid. Matatapos ito sa give up, sa take profit, o kapag naubos ang oras.") : T("The bid still waits. The price has not reached it.", "Naghihintay pa ang bid. Hindi pa ito naaabot ng presyo.");
}
const lossOf = (b) => (b.state === "Ended" ? lossWords(b, b.s, kit.frame) : []);
/* The step that is open in the lesson, from 1. 0: everything is shown. */
const lessonAt = (b) => (plays.lesson?.key === playKey(b) ? plays.lesson.n : 0);
/* What the chart shows for it. The numbers are those of the steps. */
function lessonLook(b) {
  const n = lessonAt(b), steps = lessonSteps(b, n > 0), shown = n ? steps.slice(0, n) : steps;
  return { n, all: steps, steps: shown.map((s, i) => ({ ...s, n: i + 1 })).filter((s) => s.v !== null), boxes: shown.flatMap((s) => s.boxes), lines: shown.flatMap((s) => s.lines), parts: new Set(shown.map((s) => s.part)), spot: n ? shown.at(-1).i : b.sig };
}
const planTick = (ok) => h("b", { class: `plan-tick ${ok === null ? "wait" : ok ? "ok" : "no"}`, "aria-label": ok === null ? T("Not known yet", "Hindi pa alam") : ok ? T("Passed", "Pasado") : T("Failed", "Bagsak") }, ok === null ? "…" : ok ? "✓" : "✗");
const criteriaList = (x) => h("ul", { class: "plan-checks" }, criteriaOf(x).map(([ok, rule, value]) => h("li", {}, x.none ? h("span", {}, "•") : planTick(ok), h("span", {}, rule, value && h("span", { class: "num plan-value" }, value)))));
const langButtons = (again) => { const el = button([["en", "English"], ["tl", "Tagalog"]], guide.lang, (k) => { guide.lang = k; try { localStorage.setItem("rektLang", k); } catch { /* Lasts until the app is closed. */ } again(); }, "Language of the lesson"); el.classList.add("plan-lang"); return el; };
/* The rest of the plan, in words. Used by the page and by the picture. */
function planWords(b) {
  const mates = matesOf(b), group = [...mates, b], w = wayWords(b.way), name = (x) => playTab().setups[x.id].name, ids = playIds(), t = chosenTest(), one = !b.others, frame = frameName(kit.frame), step = KIT_FRAMES[kit.frame], ratio = Math.abs((b.target - b.entry) / (b.entry - b.stop)), told = (r) => `${whole(r[1])} ${T("won", "panalo")}, ${share(r[2])} ${T("each", "bawat trade")}`;
  const mine = one ? playTests(b.id) : t;
  return {
    title: `${T("Trade plan", "Trade plan")}: ${b.s} ${w.dir}, ${frame}`,
    why: one ? T(`${name(b)} found all of its criteria on ${b.s}. ${IDEAS[b.id]()}`, `Nakita ng ${name(b)} ang lahat ng criteria nito sa ${b.s}. ${IDEAS[b.id]()}`)
      : T(`${group.length} of the ${ids.length} strategies you chose say ${w.dir} on this coin at the same time, and you asked for ${mixNeed()} or more.`, `${group.length} sa ${ids.length} strategy na pinili mo ang sabay na nagsasabing ${w.dir} sa coin na ito, at ${mixNeed()} o higit ang hinihingi mo.`),
    when: one ? [] : group.map((x) => `${name(x)}: ${x.j < 0 ? T(`waits at ${price(x.entry)}`, `naghihintay sa ${price(x.entry)}`) : T(`entered at ${price(x.entry)}, ${when(x.close ? x.at + step : x.at)}`, `pumasok sa ${price(x.entry)}, ${when(x.close ? x.at + step : x.at)}`)}`),
    against: one ? "" : b.against.length ? T(`Against it: ${nameList(b.against)}.`, `Kontra: ${nameList(b.against)}.`) : T("None of your strategies is against it.", "Walang kontra sa mga strategy mo."),
    ratio: T(`For each 1 you can lose, you can win ${ratio.toFixed(1)}, before fees.`, `Sa bawat 1 na puwedeng matalo, ${ratio.toFixed(1)} ang puwedeng mapanalunan, bago ang fees.`),
    leave: `${T(`Close it after ${b.hold} candles if neither price is reached.`, `Isara pagkatapos ng ${b.hold} candle kung walang naabot sa dalawang presyo.`)}${b.state === "Waiting" ? T(` Cancel the bid on ${when(b.t + (b.until - b.sig + 1) * step)} if it is not filled, or earlier if the price reaches give up first.`, ` Kanselahin ang bid sa ${when(b.t + (b.until - b.sig + 1) * step)} kung hindi pa napuno, o mas maaga kung maunang maabot ang give up.`) : ""}`,
    test: playFew(mine) ? (one || mixTested() ? T(`Too few tests on ${frame} to say how good it is.`, `Kulang ang tests sa ${frame} para masabi kung gaano ito kaganda.`) : T("We did not test this mix, so its real win rate is not known.", "Hindi pa natin nasubukan ang mix na ito, kaya hindi alam ang totoong win rate.")) : T(`In our tests on ${frame}: ${told(mine[0])} in the older period, then ${told(mine[1])} in the later one, after fees and funding.`, `Sa tests natin sa ${frame}: ${told(mine[0])} sa lumang data, tapos ${told(mine[1])} sa bagong data, bawas ang fees at funding.`),
    note: T("Practice only. Do not follow it with real money.", "Practice lang. Huwag sundan gamit ang totoong pera."),
  };
}
/* The lesson starts with the whole story in view, also when that was long ago. Later it moves the chart only when the step is out of view. */
function seeLesson(b, k, start) {
  if (tvLook() || !kit.chart) return;
  const bars = kit.data.get(`${kit.frame}|${b.s}`).bars, own = KIT_FRAMES[kit.frame], steps = lessonSteps(b, true), time = (i) => bars[Math.max(0, Math.min(i, bars.length - 1))][0], t = time(steps[k - 1].i);
  if (t < barsNow(b.s, kit.chart.frame)[0][0]) viewFrame(kit.frame); // This chart does not go back that far.
  const c = kit.chart.box.control, view = c.zoomed[0];
  if (start || !view || t < view[0] || t > view[1]) c.zoomed = [[Math.max(barsNow(b.s, kit.chart.frame)[0][0], time(Math.min(...steps.map((s) => s.i)) - 6)), (b.endT || bars.at(-1)[0]) + 16 * own], null];
}
/* The part under the chart. It is drawn again only when something in it changes. */
function paintPlan(el, b, more) {
  const n = lessonAt(b), sign = JSON.stringify([playKey(b), n, guide.lang, b.state, b.entry, b.target, playIds(), mixing() && mixNeed(), more]);
  if (el.dataset.said === sign) return;
  el.dataset.said = sign; el.removeAttribute("role");
  const act = el.contains(document.activeElement) && document.activeElement.dataset.act, p = planWords(b), steps = lessonSteps(b, n > 0), total = lessonSteps(b, true).length, w = wayWords(b.way), last = steps.length;
  const go = (k) => { plays.lesson = k ? { key: playKey(b), n: k } : null; if (k) seeLesson(b, k, !n); refreshChart(); }, press = (act, text, k, off, look) => h("button", { type: "button", "data-act": act, class: look, disabled: off, onclick: () => go(k) }, text);
  const num = (k) => h("b", { class: "step-n" }, String(k)), line = (k, text) => h("p", { class: "step" }, num(k), h("span", {}, text)), own = steps.filter((s) => !s.part), prices = steps.filter((s) => s.part), part = (title, ...kids) => h("section", {}, h("h3", {}, title), kids);
  const names = { entry: "Entry", stop: "Give up", target: "Take profit" }, value = { entry: b.entry, stop: b.stop, target: b.target }, why = pricesOf(readBid(b));
  const lesson = n > 0 && h("div", { class: "plan-lesson" }, h("p", { class: "small muted" }, `${T("Step", "Step")} ${n} ${T("of", "sa")} ${last}. ${steps[n - 1].head}`), h("p", { class: "plan-now", role: "status" }, num(n), h("span", {}, steps[n - 1].text)),
    h("div", { class: "plan-acts" }, press("back", T("Back", "Nakaraan"), n - 1, n === 1), press("next", T("Next", "Susunod"), n + 1, n === last, "main"), press("all", T("Show all", "Ipakita lahat"), 0)),
    h("p", { class: "small muted" }, T("The dashed line is the candle of this step. The app did not know the candles after it yet.", "Ang putol-putol na linya ang candle ng step na ito. Hindi pa alam ng app noon ang mga candle pagkatapos nito.")));
  el.replaceChildren(h("div", { class: "plan" },
    h("div", { class: "plan-head" }, h("h2", {}, p.title), langButtons(refreshAll)),
    lesson || h("div", { class: "plan-acts" }, press("start", T(`Teach me, step by step (${total} steps)`, `Turuan mo ako, step by step (${total} steps)`), 1, false, "main"), !tvLook() && h("button", { type: "button", "data-act": "save", onclick: (e) => savePlan(b, e.currentTarget) }, T("Download this trade", "I-download ang trade na ito"))),
    n === 0 && [part(T("Why this coin", "Bakit itong coin"), h("p", {}, p.why), p.when.length > 0 && h("ul", { class: "plan-when" }, p.when.map((x) => h("li", {}, x))), p.against && h("p", {}, p.against)),
      part(T("What the numbers on the chart mean", "Ano ang ibig sabihin ng mga numero sa chart"), own.map((s, i) => line(i + 1, s.text))),
      part(T("The plan", "Ang plano"), h("div", { class: "plan-prices" }, prices.map((s, i) => h("div", {}, num(own.length + i + 1), h("span", { class: "plan-name" }, names[s.part], h("strong", { class: `num ${s.part === "stop" ? "down" : s.part === "target" ? "up" : ""}` }, price(value[s.part])), s.part !== "entry" && h("span", { class: "small muted" }, `${farOf(value[s.part], b.entry)} ${T("away", "ang layo")}`)), h("span", {}, why[s.part][0], why[s.part][1] && h("span", { class: "num plan-value" }, why[s.part][1]))))), h("p", {}, p.ratio), h("p", {}, p.leave)),
      part(T("Criteria: why it entered", "Criteria: bakit pumasok"), [...matesOf(b), b].map((x) => [b.others && h("h4", {}, playTab().setups[x.id].name), criteriaList(readBid(x))])),
      part(T("How good is it", "Gaano ito kaganda"), h("p", {}, p.test)),
      part(T("What happened", "Ano ang nangyari"), [endWords(b), ...lossOf(b)].map((x) => h("p", {}, x)))],
    tuck("plan-plot", T("Plot it yourself", "Ikaw mismo ang mag-plot"), [...matesOf(b), b].map((x) => [b.others && h("h4", {}, playTab().setups[x.id].name), h("ol", { class: "plan-plot" }, plotSteps(readBid(x)).map((s) => h("li", {}, s)))]), h("p", { class: "small muted" }, T("Your prices can differ a little from ours when your chart is from another exchange.", "Puwedeng magkaiba nang kaunti ang presyo mo kung ibang exchange ang chart mo."))),
    more.length > 0 && tuck("chart-more", T("Earlier results and places to watch", "Mga naunang resulta at presyong babantayan"), more.map((x) => h("p", {}, x))),
    h("p", { class: "small muted" }, p.note)));
  if (act) (el.querySelector(`[data-act="${act}"]:not(:disabled)`) || el.querySelector(".plan-acts button:not(:disabled)"))?.focus({ preventScroll: true });
}
/* A new language: the plan and the manual are written again. */
function refreshAll() { if (tvLook()) { const el = kit.root?.querySelector(".tv-plan"); if (el) el.tell(); } else if (kit.chart?.box.isConnected) refreshChart(); for (const m of [kit.el.manual, kit.el.setupManual]) if (m) m.sign = ""; paintManual(); paintSetupManual(); }
/* Under a TradingView chart the app cannot draw, but the plan and the steps to plot it can still be read. */
function tvPlan(s) {
  const f = learned(s);
  if (kit.view !== "rektproof" && !f) return "";
  const el = h("div", { class: "reads tv-plan" });
  el.tell = f ? () => { const now = learned(s); learn.n = 0; if (now) paintSetupPlan(el, setupParts(s, now)); } : () => { const b = shownPlay(s); if (b) { plays.lesson = null; paintPlan(el, b, []); el.querySelector('[data-act="start"]')?.remove(); } };
  el.tell();
  return el;
}

/* ---- The picture of one trade ---- Made in this browser from the chart on the page. Nothing is sent. */
const DRAWN = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-dasharray", "stroke-opacity", "stroke-linecap", "stroke-linejoin", "opacity", "font-size", "font-weight", "font-family", "text-anchor", "paint-order"];
function plainSvg(svg) {
  const copy = svg.cloneNode(true), from = [svg, ...svg.querySelectorAll("*")], to = [copy, ...copy.querySelectorAll("*")];
  from.forEach((el, i) => { const now = getComputedStyle(el); for (const k of DRAWN) to[i].style.setProperty(k, now.getPropertyValue(k)); to[i].removeAttribute("class"); });
  const [, , W, H] = svg.getAttribute("viewBox").split(" ").map(Number);
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg"); copy.setAttribute("width", W); copy.setAttribute("height", H);
  return { copy, W, H };
}
/* title and words under the chart that is open now. fill(put, head) gives the words, and returns the last line. */
async function drawPicture(title, fill) {
  await document.fonts.ready;
  const { copy, W, H } = plainSvg(kit.chart.box.querySelector("svg")), wide = 1200, pad = 36, inner = wide - 2 * pad, tall = Math.round((H / W) * inner), css = getComputedStyle(document.documentElement), color = (k) => css.getPropertyValue(k).trim(), font = getComputedStyle(document.body).fontFamily;
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`; await img.decode(); // The page allows only pictures of its own or written out like this.
  const rows = [], put = (text, o = {}) => rows.push({ text, size: 19, weight: 400, color: "--ink", gap: 6, left: 0, ...o }), head = (text) => put(text, { size: 22, weight: 700, before: 20 });
  const note = fill(put, head);
  put(`${note} ${feedName()}, ${when(Date.now() / 1000, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.`, { color: "--ink-2", size: 16, before: 18 });
  const canvas = document.createElement("canvas"), c = canvas.getContext("2d"), use = (r) => { c.font = `${r.weight} ${r.size}px ${font}`; };
  for (const r of rows) { use(r); r.lines = [""]; for (const word of r.text.split(" ")) { const next = r.lines.at(-1) ? `${r.lines.at(-1)} ${word}` : word; if (c.measureText(next).width > inner - r.left) r.lines.push(word); else r.lines[r.lines.length - 1] = next; } }
  let y = pad + 44 + tall + 10;
  for (const r of rows) { y += r.before || 0; r.y = y; y += r.lines.length * r.size * 1.4 + r.gap; }
  const k = 1.5; canvas.width = wide * k; canvas.height = Math.ceil((y + pad) * k); c.scale(k, k);
  c.fillStyle = color("--surface"); c.fillRect(0, 0, wide, y + pad); c.textBaseline = "top";
  c.fillStyle = color("--ink"); c.font = `700 28px ${font}`; c.fillText(title, pad, pad); c.drawImage(img, pad, pad + 44, inner, tall);
  for (const r of rows) { use(r); c.fillStyle = color(r.color); r.lines.forEach((t, i) => c.fillText(t, pad + r.left, r.y + i * r.size * 1.4)); }
  return new Promise((done, fail) => canvas.toBlob((x) => (x ? done(x) : fail(new Error("no picture"))), "image/png"));
}
const planPicture = (b) => { const p = planWords(b), steps = lessonSteps(b, false); return drawPicture(p.title, (put, head) => {
    head(T("Why this coin", "Bakit itong coin")); put(p.why); p.when.forEach((x) => put(x, { left: 20 })); if (p.against) put(p.against);
    head(T("Numbers on the chart", "Mga numero sa chart")); steps.forEach((s, i) => put(`${i + 1}. ${s.text}`));
    put(p.ratio); put(p.leave);
    head(T("Criteria: why it entered", "Criteria: bakit pumasok"));
    for (const x of [...matesOf(b), b]) { if (b.others) put(playTab().setups[x.id].name, { weight: 700, before: 6 }); for (const [ok, rule, value] of criteriaOf(readBid(x))) put(`${ok === null ? "…" : ok ? "✓" : "✗"} ${rule}${value ? `: ${value}` : ""}`); }
    head(T("How good is it", "Gaano ito kaganda")); put(p.test);
    head(T("What happened", "Ano ang nangyari")); [endWords(b), ...lossOf(b)].forEach((x) => put(x));
    return p.note;
  }); };
async function savePicture(press, name, make) {
  const text = press.textContent;
  press.disabled = true;
  try {
    const url = URL.createObjectURL(await make()), a = h("a", { href: url, download: `${name}.png` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch { press.textContent = T("Could not make the picture. Try again.", "Hindi nagawa ang picture. Subukan ulit."); setTimeout(() => { press.textContent = text; }, 4000); }
  press.disabled = false;
}
const savePlan = (b, press) => savePicture(press, `RektProof-${b.s}-${wayName(b.way)}-${frameName(kit.frame)}`, () => planPicture(b));

/* ---- The manual ---- */
const COLORS_OF = () => [["Blue box", T("The zone of the setup: an order block, a gap, a range or a Monday.", "Ang zone ng setup: order block, gap, range o Lunes.")], ["Thick line", T("A swing or a line that the price broke or swept.", "Swing o linyang binasag o nilampasan ng presyo.")], ["Blue line", T("The entry: the price where the app buys or sells.", "Ang entry: presyo kung saan bibili o magbebenta ang app.")], ["Green", T("Take profit, and the part where the bid wins.", "Take profit, at ang bahaging panalo ang bid.")], ["Red", T("Give up, and the part where the bid loses.", "Give up, at ang bahaging talo ang bid.")], ["Numbers", T("The order in which things happened. Each number has a sentence under the chart.", "Ang pagkakasunod ng mga nangyari. May paliwanag ang bawat numero sa ilalim ng chart.")], ["Dotted lines", T("Places to watch: Monday high and low, and yesterday's POC and value area. They are not bids.", "Mga presyong babantayan: high at low ng Lunes, at POC at value area kahapon. Hindi ito mga bid.")]];
const BASICS = () => [["Structure", T("In an uptrend the highs and lows go up. When a candle closes past the last swing, the structure changed.", "Sa uptrend, pataas ang mga high at low. Kapag may candle na nagsara lampas sa huling swing, nagbago ang structure.")], ["Sweep", T("The price goes a little past an old high or low, hits the stops there, and turns.", "Lumalampas nang kaunti ang presyo sa lumang high o low, tinatamaan ang mga stop doon, saka bumabaliktad.")], ["ATR", T("The usual size of one candle, from the last 14 candles.", "Ang karaniwang laki ng isang candle, mula sa huling 14 na candle.")], ["Long / short", T("Long earns when the price rises. Short earns when it falls.", "Kumikita ang long kapag tumaas ang presyo. Kumikita ang short kapag bumaba.")], ["POC, value area", T("The POC is the price where the day spent the most time. The value area holds 69% of that time. In our test, the next day touched the POC 68% of the time. That does not say which way to trade.", "Ang POC ang presyong pinakamatagal na tinigilan sa isang araw. Nasa value area ang 69% ng oras na iyon. Sa test natin, 68% ng panahon ay tinamaan ang POC kinabukasan. Hindi nito sinasabi kung long o short.")]];
const pairs = (list) => h("dl", { class: "plan-words" }, list.flatMap(([a, b]) => [h("dt", {}, a), h("dd", {}, b)]));
/* How the coins were chosen, with the numbers of this moment. */
function pickCounts() {
  const coins = kitCoins(), ids = playIds(), live = (b) => b.state === "Working" || b.state === "Waiting", ready = coins.filter((s) => (kit.data.get(`${kit.frame}|${s}`)?.bars.length || 0) > MA_LONG + 10), any = ready.filter((s) => playsOf(s).some((b) => live(b) && ids.includes(b.id))), mix = ready.filter((s) => listOf(playsOf(s)).some(live));
  return { coins: coins.length, ready: ready.length, any: any.length, mix: mix.length };
}
const HOW_PICKED = (x) => [x ? T(`It looks only at the large coins: ${x.coins} now.`, `Malalaking coin lang ang tinitingnan nito: ${x.coins} ngayon.`) : T("It looks only at the large coins.", "Malalaking coin lang ang tinitingnan nito."),
  x ? T(`${x.ready} of them have enough candles on ${frameName(kit.frame)}. It needs more than 200 for the MA 200.`, `${x.ready} sa mga ito ang may sapat na candle sa ${frameName(kit.frame)}. Higit 200 ang kailangan para sa MA 200.`) : T("The coin needs more than 200 candles, for the MA 200.", "Kailangan ng coin ng higit 200 candle, para sa MA 200."),
  x ? T(`On ${x.any} coins, at least one of your strategies has all of its criteria and a bid.`, `Sa ${x.any} coin, may kahit isang strategy mo na pasado ang lahat ng criteria at may bid.`) : T("Each strategy checks its own criteria on every closed candle. If one criterion fails, there is no bid.", "Tinitingnan ng bawat strategy ang sariling criteria sa bawat nagsarang candle. Kapag may isang bumagsak, walang bid."),
  x && mixing() ? T(`On ${x.mix} of those, ${mixNeed()} or more agree on the same direction. Only these are on the list.`, `Sa ${x.mix} sa mga iyon, ${mixNeed()} o higit ang nagkakasundo sa direksyon. Ito lang ang nasa listahan.`) : T("In Combined, a coin is chosen only when enough strategies agree on the same direction at the same time.", "Sa Combined, pipiliin lang ang coin kapag sapat ang mga strategy na sabay na nagkakasundo sa direksyon."),
  T("The app does not choose a coin by its name, news or a feeling. The rules are the same for every coin.", "Hindi pumipili ang app dahil sa pangalan, balita o pakiramdam. Pareho ang rules sa lahat ng coin.")];
function testLine(id, frame) {
  const t = playTests(id, frame), told = (r) => `${whole(r[1])} ${T("won", "panalo")}, ${share(r[2])} ${T("each", "bawat trade")}`;
  return playFew(t) ? T(`On ${frameName(frame)}: too few tests.`, `Sa ${frameName(frame)}: kulang ang tests.`) : T(`On ${frameName(frame)}: ${told(t[0])} in the older period, ${told(t[1])} in the later one, after fees and funding.`, `Sa ${frameName(frame)}: ${told(t[0])} sa lumang data, ${told(t[1])} sa bagong data, bawas ang fees at funding.`);
}
/* One strategy: the idea, the criteria, how to plot it, and where the prices go. */
function strategyParts(id, frame) {
  const x = noParts(id);
  return [h("p", {}, IDEAS[id]()), h("p", { class: "small muted" }, T("Written for a long. For a short, turn everything upside down: high becomes low, above becomes under, red becomes green.", "Nakasulat ito para sa long. Sa short, baligtarin ang lahat: ang high ay low, ang itaas ay ilalim, ang pula ay berde.")),
    h("h4", {}, T("Criteria", "Criteria")), criteriaList(x), h("h4", {}, T("How to plot it", "Paano ito i-plot")), h("ol", { class: "plan-plot" }, plotSteps(x).map((s) => h("li", {}, s))), h("h4", {}, T("How it did", "Ang resulta nito")), h("p", {}, testLine(id, frame))];
}
/* The newest win and the newest loss of one strategy. */
function examplesOf(id) {
  const l = kitCoins().flatMap((s) => playsOf(s)).filter((b) => b.id === id && b.state === "Ended").sort((a, b) => b.endT - a.endT);
  return [l.find((b) => b.made > 0), l.find((b) => b.made <= 0)].filter(Boolean);
}
/* An example opens in the list, as the only strategy, under History. The saved choice of the buttons does not change. */
function openExample(b) {
  Object.assign(mixPick, { on: false, ids: [b.id] }); plays.placed = "Ended"; plays.result = "all"; plays.mine.rektproof = false; kit.query = ""; kit.bidWay.rektproof = 0;
  openView(kit.view); kit.group = `${b.id}${b.way}`; paintKit(true); openPlay(b); loadKit();
}
function rektManual() {
  const body = h("div", { class: "manual" }), box = sect("rekt-manual", "Learn how it works", body);
  box.addEventListener("toggle", () => paintManual());
  kit.el.manual = { box, body, sign: "" };
  return box;
}
function paintManual() {
  const m = kit.el.manual;
  if (!m || !m.box.open) return;
  const x = pickCounts(), sign = JSON.stringify([guide.lang, kit.frame, playIds(), mixing() && mixNeed(), x, kit.waiting > 0]);
  if (m.sign === sign || (m.sign && m.body.contains(document.activeElement) && document.activeElement !== document.body && m.sign.split(",")[0] === sign.split(",")[0])) return; // It does not change under the hands of the reader.
  m.sign = sign;
  const names = playTab().setups, fill = (id, el) => { if (el.childElementCount) return; const l = examplesOf(id); el.replaceChildren(...(l.length ? l.map((b) => h("button", { type: "button", class: "example", onclick: () => openExample(b) }, playChart(b), h("span", {}, h("strong", { class: b.made > 0 ? "up" : "down" }, `${b.made > 0 ? T("A win", "Panalo") : T("A loss", "Talo")} ${share(b.made)}`), ` ${b.s} ${wayName(b.way)}, ${when(b.at, { month: "short", day: "numeric" })}. ${T("Press to open it.", "Pindutin para buksan.")}`))) : [h("p", { class: "small muted" }, T("No finished example on this timeframe yet.", "Wala pang tapos na halimbawa sa timeframe na ito."))])); };
  m.body.replaceChildren(h("div", { class: "plan-head" }, h("p", {}, T("Learn the strategies here. Then open a coin below and press “Teach me, step by step”.", "Pag-aralan dito ang mga strategy. Saka magbukas ng coin sa ibaba at pindutin ang “Turuan mo ako, step by step”.")), langButtons(refreshAll)),
    h("p", {}, h("a", { class: "more manual-file", href: `manual/rektproof-${guide.lang}.pdf`, download: `RektProof-manual-${guide.lang === "tl" ? "Tagalog" : "English"}.pdf` }, T("Download the manual (PDF)", "I-download ang manual (PDF)"))),
    h("h3", {}, T("How the app picks a coin", "Paano pumipili ng coin ang app")), h("ol", { class: "plan-plot" }, HOW_PICKED(x).map((s) => h("li", {}, s))),
    h("h3", {}, T("How to read the chart", "Paano basahin ang chart")), pairs(COLORS_OF()), h("h3", {}, T("Words to know", "Mga salitang dapat alam")), pairs(BASICS()),
    h("h3", {}, T("The nine strategies", "Ang siyam na strategy")), ...Object.keys(names).map((id) => { const el = h("div", { class: "examples" }), d = tuck(`learn-${id}`, names[id].name, strategyParts(id, kit.frame), el); d.addEventListener("toggle", () => { if (d.open) fill(id, el); }); if (d.open) fill(id, el); return d; }),
    h("h3", {}, T("Why combine them", "Bakit pinagsasama")), h("p", {}, combineWords()),
    h("p", { class: "small muted" }, T("Practice only. These are our own rules and words, made from the public ideas of the course. They do not replace it.", "Practice lang. Sariling rules at salita natin ito, batay sa mga idea ng course. Hindi nito pinapalitan ang course.")));
}
const combineWords = () => { const [a, b] = PLAY_MIX["4h"][MIX_BEST.join("+")] || PLAY_MIX["4h"]["obest+gbest"], all = PLAY_MIX["4h"].all2, name = MIX_BEST.map((k) => playTab().setups[k].name).join(" + "); return T(`One strategy can be wrong. When two different ones agree, there may be a better reason to enter. In our tests on 4h, only ${name} did clearly better together: ${whole(a[1])} won and ${share(a[2])} each, then ${whole(b[1])} and ${share(b[2])} later. All nine with 2 or more agreeing: ${whole(all[0][1])} and ${share(all[0][2])}, then ${whole(all[1][1])} and ${share(all[1][2])}. More agreement did not win more often.`, `Puwedeng magkamali ang isang strategy. Kapag magkasundo ang dalawang magkaiba, maaaring mas may dahilan para pumasok. Sa tests natin sa 4h, ang ${name} lang ang malinaw na gumanda nang magkasama: ${whole(a[1])} panalo at ${share(a[2])} bawat trade, tapos ${whole(b[1])} at ${share(b[2])} sa bagong data. Lahat ng siyam na may 2 o higit na magkasundo: ${whole(all[0][1])} at ${share(all[0][2])}, tapos ${whole(all[1][1])} at ${share(all[1][2])}. Hindi mas madalas manalo kapag mas marami ang sang-ayon.`); };
