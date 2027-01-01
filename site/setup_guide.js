"use strict";
/* ---- The lesson of Setups ---- Why a coin has a setup: its checklist with the real numbers, what each drawing means, how to plot it by hand, and a manual of all 26 setups.
   Every rule is worked out again from the candles, with the limits of setupsAt() in tools.js and patterns.js. When all rules of a list pass, that candle has the setup, and when one fails it has not.
   It uses the words, the language button and the picture of rekt_guide.js. w holds the candles of one side, upside down for a short, so P() makes a real price of them. */
const MA_NAMES = { bounce: ["m", "EMA 36"], ema13: ["s", "EMA 13"], ema20: ["e20", "EMA 20"], ema50: ["e50", "EMA 50"], ma200: ["l", "MA 200"] };
const inAtr = (v, a) => `${(v / a).toFixed(2)} ATR`;
/* The candles and lines of a pattern around candle i. null when the pattern is not there. */
function shapeParts(w, i, id) {
  const s = w.marks, u = s.up.line(i), d = turnedLine(s.down.line(i));
  if (id === "tbreak") return u && { u, room: s.atr[i - 1] / 10 };
  if (id === "tline") return d && { d, room: s.atr[i - 1] / 4 };
  if (id === "flag" || id === "pennant") { const f = flagShape(s, i); return f && f[0] === id ? { u: f[1], d: f[2], pole: f[3], room: s.atr[i - 1] / 10 } : null; }
  if (id === "double" || id === "shoulders") {
    const k = countTo(s.down.at, i - 4);
    for (const r of s.down.at.slice(Math.max(0, k - 3), k).reverse()) { const f = i - r <= 40 ? (id === "double" ? doubleShape : headShape)(s, r) : null; if (f && i <= f[2] && i < f[3]) return { neck: f[0], at: f[1], first: f[2], r }; }
    return null;
  }
  const p = pairShape(s, i);
  return p && p[0] === id ? { u: p[1], d: p[2], room: s.atr[i - 1] / (id === "channel" ? 4 : 10) } : null;
}
/* The swing low that a sweep used, or the swing high that a breakout used. -1: none. */
function sweptLow({ low }, i) { let floor = low[i - 1]; for (let j = i - 2; j > i - 51; j--) { if (low[j] < floor && j <= i - 3 && swingLow(low, j)) return j; floor = Math.min(floor, low[j]); } return -1; }
function brokenHigh({ close, high }, i) { let roof = Math.max(...close.slice(i - 4, i)); for (let j = i - 5; j > i - 51; j--) { if (high[j] >= roof && high[j] > Math.max(high[j - 2], high[j - 1], high[j + 1], high[j + 2])) return j; roof = Math.max(roof, close[j]); } return -1; }
/* The Fair Value Gap that candle i dipped into: [its first candle, bottom, top]. The same search as inGap(). */
function gapOf({ high, low, close, atr }, i) {
  let floor = Infinity;
  for (let k = i - 1; k > i - 51; k--) { const bottom = high[k - 2], top = low[k]; if (top - bottom >= atr[k] / 4 && floor > bottom && low[i] < top && close[i] > bottom) return [k - 2, bottom, top]; floor = Math.min(floor, low[k]); }
  return null;
}
const earlierLow = ({ low }, p) => { for (let j = p - 5; j > p - 41; j--) if (swingLow(low, j)) return j; return -1; };
/* The level that candle i held, with how often the market turned there and, for a retest, the candle that broke it. */
function levelParts(w, i, id) {
  const s = w.marks, l = levelTurns(s, i).get(id);
  if (!l) return null;
  const [bottom, top, first] = l, raw = s.levels(i).find(([a, b, , f]) => f === first && (s.way < 0 ? -b : a) === bottom);
  let j = i - 3; while (j > i - 21 && !(w.close[j - 1] <= top && top < w.close[j])) j--;
  return { bottom, top, first, n: raw ? raw[2] : 2, j };
}

/* The checklist: [passed, rule, the real numbers]. Without candles (w null) it is the plain list of the manual. */
function setupRules(id, way, w = null, i = 0) {
  const k = wayWords(way), out = [], P = (v) => price(way * v), rule = (en, tl, get) => { const [ok, value] = w ? get() : [null, ""]; out.push([Boolean(ok) || (w ? false : null), T(en, tl), value || ""]); };
  const c = w?.close, hi = w?.high, lo = w?.low, count = (line, n = 10) => { let a = 0; for (let j = i - n; j < i; j++) if (c[j] > line[j]) a++; return a; };
  const order = (a, an, b, bn) => rule(`${an} is ${k.above} ${bn}`, `Nasa ${k.up ? "itaas" : "ilalim"} ng ${bn} ang ${an}`, () => [w[a][i] > w[b][i], `${P(w[a][i])} ${T("and", "at")} ${P(w[b][i])}`]);
  const higher = () => rule(`The candle closed ${k.over} than the one before it`, `Nagsara ang candle nang ${k.tOver} kaysa sa nauna`, () => [c[i] > c[i - 1], `${P(c[i - 1])} → ${P(c[i])}`]);
  const closed = (a, n) => rule(`The price closed ${k.above} the ${n}`, `Nagsara ang presyo ${k.tAbove} ${n}`, () => [c[i] > w[a][i], `${T("close", "close")} ${P(c[i])}, ${n} ${P(w[a][i])}`]);
  if (MA_NAMES[id]) {
    const [a, n] = MA_NAMES[id];
    if (id === "bounce" || id === "ema13") { order("s", "EMA 13", "m", "EMA 36"); order("m", "EMA 36", "l", "MA 200"); }
    if (id === "ema20" || id === "ema50") { order("e20", "EMA 20", "e50", "EMA 50"); order("e50", "EMA 50", "l", "MA 200"); }
    rule(`The ${n} is ${k.up ? "rising" : "falling"}: ${k.over} than 10 candles ago`, `${k.up ? "Pataas" : "Pababa"} ang ${n}: ${k.tOver} kaysa 10 candle ang nakaraan`, () => [w[a][i] > w[a][i - 10], `${P(w[a][i - 10])} → ${P(w[a][i])}`]);
    rule(`At least 8 of the 10 candles before it closed ${k.above} the line`, `8 o higit sa 10 candle bago nito ang nagsara ${k.tAbove} linya`, () => [count(w[a]) >= 8, T(`${count(w[a])} of 10`, `${count(w[a])} sa 10`)]);
    rule(`The candle went ${k.under} the line`, `Lumampas ang candle ${k.tUnder} linya`, () => [lo[i] < w[a][i], `${k.low} ${P(lo[i])}, ${n} ${P(w[a][i])}`]);
    closed(a, n); higher();
  } else if (id === "supertrend") {
    rule(`The Supertrend line was ${k.under} the price for the 10 candles before it`, `Nasa ${k.up ? "ilalim" : "itaas"} ng presyo ang Supertrend sa 10 candle bago nito`, () => [w.st.slice(i - 10, i).every((v) => !Number.isNaN(v))]);
    rule("The candle came within 0.25 ATR of the line", "Lumapit ang candle sa linya, 0.25 ATR o mas malapit pa", () => [lo[i] <= w.st[i] + w.atr[i] / 4, `${k.low} ${P(lo[i])}${Number.isNaN(w.st[i]) ? "" : `, ${T("line", "linya")} ${P(w.st[i])}`}`]);
    higher();
  } else if (id === "momentum") {
    closed("s", "EMA 13"); order("s", "EMA 13", "m", "EMA 36"); closed("l", "MA 200");
    rule(`RSI is ${k.up ? "60 or more" : "40 or less"}`, `RSI na ${k.up ? "60 o higit" : "40 o mas mababa"}`, () => [w.rsi[i] >= 60, `RSI ${(k.up ? w.rsi[i] : 100 - w.rsi[i]).toFixed(1)}`]);
    rule(`The close is at most 0.5 ATR from the ${k.top} price of the last 20 candles`, `0.5 ATR o mas malapit ang close sa ${k.tTop} na presyo ng huling 20 candle`, () => { const top = Math.max(...hi.slice(i - 20, i)); return [c[i] >= top - w.atr[i] / 2, `${T("close", "close")} ${P(c[i])}, ${k.high} ${P(top)}`]; });
  } else if (id === "pullback") {
    order("m", "EMA 36", "l", "MA 200");
    rule(`The price closed ${k.under} the EMA 13: it is resting`, `Nagsara ang presyo ${k.tUnder} EMA 13: nagpapahinga ito`, () => [w.s[i] > c[i], `${T("close", "close")} ${P(c[i])}, EMA 13 ${P(w.s[i])}`]);
    closed("m", "EMA 36");
  } else if (id === "reversal") {
    rule(`The price is still ${k.under} the MA 200`, `Nasa ${k.up ? "ilalim" : "itaas"} pa ng MA 200 ang presyo`, () => [w.l[i] > c[i], `${T("close", "close")} ${P(c[i])}, MA 200 ${P(w.l[i])}`]);
    closed("m", "EMA 36"); closed("s", "EMA 13");
    rule(`RSI is ${k.up ? "50 or more" : "50 or less"}`, `RSI na ${k.up ? "50 o higit" : "50 o mas mababa"}`, () => [w.rsi[i] >= 50, `RSI ${(k.up ? w.rsi[i] : 100 - w.rsi[i]).toFixed(1)}`]);
    rule(`It is new: at most 3 of the 10 candles before it closed ${k.above} the EMA 36`, `Bago pa lang: 3 o mas kaunti sa 10 candle bago nito ang nagsara ${k.tAbove} EMA 36`, () => [count(w.m) <= 3, T(`${count(w.m)} of 10`, `${count(w.m)} sa 10`)]);
  } else if (id === "divergence") {
    const p = i - 2, ok = w && swingLow(lo, p), j = ok ? earlierLow(w, p) : -1;
    rule(`There is a new swing ${k.low}: ${k.less} than the 2 candles on each side`, `May bagong swing ${k.low}: ${k.tLess} kaysa sa 2 candle sa bawat gilid`, () => [ok, P(lo[p])]);
    rule(`There is an earlier swing ${k.low}, 5 to 40 candles before it`, `May mas naunang swing ${k.low}, 5 hanggang 40 candle bago nito`, () => [j >= 0, j >= 0 ? P(lo[j]) : ""]);
    rule(`The price made a ${k.less} ${k.low}`, `Gumawa ang presyo ng ${k.tLess} na ${k.low}`, () => [j >= 0 && lo[p] < lo[j], j >= 0 ? `${P(lo[j])} → ${P(lo[p])}` : ""]);
    const R = (n) => (k.up ? w.rsi[n] : 100 - w.rsi[n]).toFixed(1);
    rule(`But the RSI made a ${k.over} ${k.low}`, `Pero gumawa ang RSI ng ${k.tOver} na ${k.low}`, () => [j >= 0 && w.rsi[p] > w.rsi[j], j >= 0 ? `RSI ${R(j)} → ${R(p)}` : ""]);
  } else if (id === "sweep" || id === "fvg") {
    const j = w ? sweptLow(w, i) : -1;
    rule(`There is an earlier swing ${k.low} that no candle has passed since, at most 50 candles ago`, `May naunang swing ${k.low} na hindi pa nalalampasan, hanggang 50 candle ang nakaraan`, () => [j >= 0, j >= 0 ? T(`${P(lo[j])}, ${i - j} candles ago`, `${P(lo[j])}, ${i - j} candle ang nakaraan`) : ""]);
    rule(`The candle went ${k.under} it`, `Lumampas dito ang candle ${k.up ? "pababa" : "pataas"}`, () => [j >= 0 && lo[i] < lo[j], `${k.low} ${P(lo[i])}`]);
    rule(`The same candle closed back ${k.above} it`, `Nagsara pabalik ${k.tAbove} presyong iyon ang parehong candle`, () => [j >= 0 && c[i] > lo[j], `close ${P(c[i])}`]);
    if (id === "fvg") rule("The candle also went into a Fair Value Gap of at least 0.25 ATR that was not filled yet, and closed past its far side", "Pumasok din ang candle sa Fair Value Gap na 0.25 ATR o higit at hindi pa napupunan, at hindi nagsara lampas sa kabilang dulo nito", () => { const g = gapOf(w, i); return [g, g ? [g[1], g[2]].map((v) => way * v).sort((a, b) => a - b).map(price).join("–") : ""]; });
  } else if (id === "breakout") {
    const j = w ? brokenHigh(w, i) : -1;
    closed("e20", "EMA 20"); order("e20", "EMA 20", "e50", "EMA 50"); closed("l", "MA 200");
    rule(`There is a swing ${k.high}, 5 to 50 candles ago, and no candle closed ${k.above} it since`, `May swing ${k.high}, 5 hanggang 50 candle ang nakaraan, at wala pang candle na nagsara ${k.tAbove} presyong iyon`, () => [j >= 0, j >= 0 ? T(`${P(hi[j])}, ${i - j} candles ago`, `${P(hi[j])}, ${i - j} candle ang nakaraan`) : ""]);
    rule(`This candle is the first to close ${k.above} it, by at least 0.1 ATR`, `Ito ang unang candle na nagsara ${k.tAbove} presyong iyon, nang 0.1 ATR o higit`, () => [j >= 0 && c[i] >= hi[j] + w.atr[i] / 10, `close ${P(c[i])}`]);
  } else if (id === "level" || id === "retest") {
    const l = w && levelParts(w, i, id), name = (id === "level") === k.up ? "support" : "resistance", V = () => [l.bottom, l.top].map((v) => way * v).sort((a, b) => a - b).map(price).join("–");
    rule(`There is a ${name}: a price where the market turned at least 2 times, over at least 10 candles`, `May ${name}: presyo kung saan bumaliktad ang market nang 2 beses o higit, sa loob ng 10 candle o higit`, () => [l, l ? T(`${V()}, ${l.n} turns`, `${V()}, ${l.n} beses`) : ""]);
    if (id === "retest") {
      rule(`The price closed through it 3 to 20 candles ago, after 8 or more of 10 candles on the other side`, "Nagsara ang presyo lampas dito 3 hanggang 20 candle ang nakaraan, matapos ang 8 o higit sa 10 candle sa kabilang panig", () => [l, l ? T(`${i - l.j} candles ago`, `${i - l.j} candle ang nakaraan`) : ""]);
      rule(`It then closed at least 0.5 ATR past it, and never closed back behind it`, "Pagkatapos ay nagsara ito nang 0.5 ATR o higit lampas dito, at hindi na nagsara pabalik", () => [l]);
    } else rule(`At least 8 of the 10 candles before it closed ${k.above} it`, `8 o higit sa 10 candle bago nito ang nagsara ${k.tAbove} presyong iyon`, () => { let n = 0; if (l) for (let j = i - 10; j < i; j++) if (c[j] > l.top) n++; return [l && n >= 8, l ? T(`${n} of 10`, `${n} sa 10`) : ""]; });
    rule("The candle came back to it, within 0.1 ATR", "Bumalik dito ang candle, 0.1 ATR o mas malapit pa", () => [l && lo[i] <= l.top + w.atr[i - 1] / 10, `${k.low} ${P(lo[i])}`]);
    rule(`It closed ${k.above} it`, `Nagsara ito ${k.tAbove} presyong iyon`, () => [l && c[i] > l.top, `close ${P(c[i])}`]); higher();
  } else {
    const q = w && shapeParts(w, i, id), a = w?.marks.atr, one = id === "tbreak" || id === "tline", side = (l, j) => lineAt(l, j);
    const broke = (line, room, name, tName) => rule(`This candle is the first to close ${k.above} ${name}, by at least 0.1 ATR`, `Ito ang unang candle na nagsara ${k.tAbove} ${tName}, nang 0.1 ATR o higit`, () => [q && c[i] > side(line(), i) + room() && (q.neck ? q.first === i : c[i - 1] <= side(line(), i - 1) + room()), q ? `close ${P(c[i])}, ${T("line", "linya")} ${P(side(line(), i))}` : ""]);
    if (one) {
      const line = q && (q.u || q.d), flat = line && line[2] * (line[4] - line[0]), falls = (id === "tbreak") === k.up, pts = falls ? "high" : "low", back = id === "tline";
      rule(`A line touches at least 3 swing ${pts}s, and no candle closed clearly past it`, `May linyang dumidikit sa 3 o higit na swing ${pts}, at wala pang candle na malinaw na nagsara lampas dito`, () => [line && line[3] >= 3, line ? T(`${line[3]} touches`, `${line[3]} dikit`) : ""]);
      rule(`The line ${falls ? "falls" : "rises"} by at least 1 ATR between its first and last touch`, `${falls ? "Bumaba" : "Tumaas"} ang linya nang 1 ATR o higit mula una hanggang huling dikit`, () => [line && (back ? flat >= a[i - 1] : flat <= -a[i - 1]), line ? inAtr(Math.abs(flat), a[i - 1]) : ""]);
      if (back) {
        rule("The candle came within 0.25 ATR of the line", "Lumapit ang candle sa linya, 0.25 ATR o mas malapit pa", () => [line && lo[i] <= side(line, i) + q.room, line ? `${k.low} ${P(lo[i])}, ${T("line", "linya")} ${P(side(line, i))}` : ""]);
        rule(`This candle and the one before it closed ${k.above} the line`, `Nagsara ${k.tAbove} linya ang candle na ito at ang nauna`, () => [line && c[i] > side(line, i) && c[i - 1] > side(line, i - 1), `close ${P(c[i])}`]);
      } else broke(() => line, () => q.room, "the line", "linya");
    } else if (id === "flag" || id === "pennant") {
      const t = q?.pole[2], tall = q && q.pole[3] - q.pole[1], n = q && i - 1 - t, first = q && side(q.u, t + 1) - side(q.d, t + 1), last = q && side(q.u, i - 1) - side(q.d, i - 1);
      rule(`The pole: the price ${k.up ? "rose" : "fell"} at least 4 ATR within 10 candles`, `Ang pole: ${k.up ? "tumaas" : "bumaba"} ang presyo nang 4 ATR o higit sa loob ng 10 candle`, () => [q && tall >= 4 * a[t], q ? inAtr(tall, a[t]) : ""]);
      rule("Then it rested for 5 to 20 candles and gave back less than half", "Saka nagpahinga ng 5 hanggang 20 candle at wala pang kalahati ang ibinalik", () => [q && n >= 5 && n <= 20, q ? countOf(n) : ""]);
      if (id === "flag") rule(`Both lines of the rest drift ${k.up ? "down" : "up"}, and stay about as wide`, `Parehong ${k.up ? "pababa" : "pataas"} ang dalawang linya ng pahinga, at halos pareho ang lapad`, () => [q, q ? T(`${whole(last / first)} of the first width`, `${whole(last / first)} ng unang lapad`) : ""]);
      else rule("The two lines of the rest come together: less than 70% as wide at the end", "Nagsasalubong ang dalawang linya ng pahinga: wala pang 70% ng unang lapad sa dulo", () => [q, q ? whole(last / first) : ""]);
      broke(() => q.u, () => q.room, `the ${k.up ? "upper" : "lower"} line`, `${k.up ? "itaas" : "ibaba"} na linya`); higher();
    } else if (id === "double" || id === "shoulders") {
      const at = q?.at, r = q?.r, atr = q && a[r];
      if (id === "double") {
        const [l, n] = at || [];
        rule(`Two swing ${k.low}s at about the same price: at most 0.5 ATR apart`, `Dalawang swing ${k.low} sa halos parehong presyo: 0.5 ATR o mas mababa ang pagitan`, () => [q && Math.abs(lo[l] - lo[r]) <= atr / 2, q ? `${P(lo[l])} ${T("and", "at")} ${P(lo[r])}` : ""]);
        rule(`They are 10 to 80 candles apart, and nothing between them went ${k.less}`, `10 hanggang 80 candle ang pagitan, at walang ${k.tLess} na presyo sa gitna`, () => [q, q ? countOf(r - l) : ""]);
        rule(`The ${k.high} between them (the neckline) is at least 3 ATR away`, `3 ATR o higit ang layo ng ${k.high} sa gitna (neckline)`, () => [q && hi[n] - Math.min(lo[l], lo[r]) >= 3 * atr, q ? `${P(hi[n])}, ${inAtr(hi[n] - Math.min(lo[l], lo[r]), atr)}` : ""]);
      } else {
        const [l, , head] = at || [], tall = q && lineAt(q.neck, head) - lo[head];
        rule(`Three swing ${k.low}s, and the middle one (the head) is at least 1 ATR ${k.less} than the other two`, `Tatlong swing ${k.low}, at ang gitna (head) ay 1 ATR o higit na ${k.tLess} kaysa sa dalawa`, () => [q && lo[head] < Math.min(lo[l], lo[r]) - atr, q ? `${P(lo[l])}, ${P(lo[head])}, ${P(lo[r])}` : ""]);
        rule("The two shoulders are alike: their prices differ by at most 35% of the height", "Magkahawig ang dalawang shoulder: 35% ng taas o mas maliit ang pagkakaiba ng presyo", () => [q && Math.abs(lo[l] - lo[r]) <= 0.35 * tall, q ? whole(Math.abs(lo[l] - lo[r]) / tall) : ""]);
        rule("The time from head to right shoulder is 0.4 to 2.5 times that from left shoulder to head", "0.4 hanggang 2.5 beses ang tagal mula head hanggang kanang shoulder kumpara sa kaliwang shoulder hanggang head", () => [q, q ? `${((r - head) / (head - l)).toFixed(1)}×` : ""]);
        rule("The neckline is at least 3 ATR from the head", "3 ATR o higit ang layo ng neckline sa head", () => [q && tall >= 3 * atr, q ? inAtr(tall, atr) : ""]);
      }
      rule(`Before the pattern, the price came from ${k.above} the neckline`, `Bago ang pattern, galing ang presyo ${k.tAbove} neckline`, () => [q]);
      broke(() => q.neck, () => a[r] / 10, "the neckline, within 40 candles", "neckline, sa loob ng 40 candle"); higher();
    } else {
      const start = q && Math.max(q.u[0], q.d[0]), wide = q && side(q.u, start) - side(q.d, start), now = q && side(q.u, i - 1) - side(q.d, i - 1), top = q && (side(q.u, i - 1) - side(q.u, start)) / wide, low = q && (side(q.d, i - 1) - side(q.d, start)) / wide, rate = () => T(`${whole(now / wide)} of the first width`, `${whole(now / wide)} ng unang lapad`);
      rule("One line over the highs and one under the lows, each with at least 2 touches, side by side for at least 15 candles", "Isang linya sa mga high at isa sa mga low, may 2 o higit na dikit ang bawat isa, at 15 candle o higit na magkasabay", () => [q, q ? countOf(i - 1 - start) : ""]);
      rule("They were at least 2 ATR apart", "2 ATR o higit ang layo nila sa isa't isa", () => [q && wide >= 2 * a[i - 1], q ? inAtr(wide, a[i - 1]) : ""]);
      const narrow = () => rule("They come together: less than 70% of the first width", "Nagsasalubong sila: wala pang 70% ng unang lapad", () => [q && now < 0.7 * wide, q ? rate() : ""]), same = () => rule("They stay about as far apart: 70% to 140% of the first width", "Halos pareho ang layo nila: 70% hanggang 140% ng unang lapad", () => [q && now >= 0.7 * wide && now <= 1.4 * wide, q ? rate() : ""]);
      if (id === "channel") { same(); rule("Both lines go the same way, up or down", "Pareho ang direksyon ng dalawang linya, pataas o pababa", () => [q && top * low > 0]); }
      if (id === "box") { same(); rule("Both lines are almost flat: each moved at most 25% of the width", "Halos pantay ang dalawang linya: 25% ng lapad o mas kaunti ang galaw ng bawat isa", () => [q && Math.abs(top) <= 0.25 && Math.abs(low) <= 0.25]); }
      if (id === "triangle") { narrow(); rule(k.up ? "The upper line is flat and the lower line rises" : "The lower line is flat and the upper line falls", k.up ? "Pantay ang itaas na linya at pataas ang ibaba" : "Pantay ang ibabang linya at pababa ang itaas", () => [q && Math.abs(top) <= 0.15 && low > 0]); }
      if (id === "coil") { narrow(); rule("The upper line falls and the lower line rises", "Pababa ang itaas na linya at pataas ang ibaba", () => [q && top < 0 && low > 0]); }
      if (id === "wedge") { narrow(); rule(`Both lines ${k.up ? "fall" : "rise"}`, `Parehong ${k.up ? "pababa" : "pataas"} ang dalawang linya`, () => [q && top < 0 && low < 0]); }
      if (id === "channel") {
        rule(`The candle came within 0.25 ATR of the ${k.up ? "lower" : "upper"} line`, `Lumapit ang candle sa ${k.up ? "ibabang" : "itaas na"} linya, 0.25 ATR o mas malapit pa`, () => [q && lo[i] <= side(q.d, i) + q.room, q ? `${k.low} ${P(lo[i])}, ${T("line", "linya")} ${P(side(q.d, i))}` : ""]);
        rule(`This candle and the one before it closed ${k.above} that line`, `Nagsara ${k.tAbove} linyang iyon ang candle na ito at ang nauna`, () => [q && c[i] > side(q.d, i) && c[i - 1] > side(q.d, i - 1), `close ${P(c[i])}`]);
      } else broke(() => q.u, () => q.room, `the ${k.up ? "upper" : "lower"} line`, `${k.up ? "itaas" : "ibaba"} na linya`);
      higher();
    }
    if (one) higher();
  }
  return out;
}

/* The numbers on the chart, in the order of time: { i, v, side, tag, text, lines: how many lines are drawn by then, boxes }. */
function setupMarks(id, way, w, i) {
  const k = wayWords(way), P = (v) => price(way * v), out = [], c = w.close, hi = w.high, lo = w.low, add = (j, v, side, tag, en, tl, more = {}) => out.push({ i: j, v: way * v, side: side * way, tag, text: T(en, tl), lines: 99, boxes: [], ...more }), at = `${T("This candle closed at", "Nagsara ang candle na ito sa")} ${P(c[i])}`;
  if (MA_NAMES[id] || id === "supertrend") {
    const [a, n] = MA_NAMES[id] || ["st", "Supertrend"], j = i - 10;
    add(j, w[a][j], 1, n, `The ${n} line, ${k.up ? "under" : "over"} the price. Traders watch it as a moving ${k.up ? "support" : "resistance"}.`, `Ang linya ng ${n}, nasa ${k.up ? "ilalim" : "itaas"} ng presyo. Binabantayan ito bilang gumagalaw na ${k.up ? "support" : "resistance"}.`);
    add(i, lo[i], 1, T("Touch and turn", "Touch and turn"), `The price came to the line, with its ${k.low} at ${P(lo[i])}. ${at}, back on the right side.`, `Dumikit ang presyo sa linya, ${k.low} na ${P(lo[i])}. ${at}, balik sa tamang panig.`);
  } else if (id === "momentum") {
    let j = i - 20; for (let q = i - 20; q < i; q++) if (hi[q] > hi[j]) j = q;
    add(j, hi[j], -1, `20-candle ${k.high}`, `The ${k.top} price of the last 20 candles, ${P(hi[j])}.`, `Ang ${k.tTop} na presyo ng huling 20 candle, ${P(hi[j])}.`);
    add(i, hi[i], -1, "Strong close", `${at}, at or near that price, with a strong RSI.`, `${at}, nasa presyong iyon o malapit dito, at malakas ang RSI.`);
  } else if (id === "pullback" || id === "reversal") {
    add(i - 10, w.m[i - 10], id === "pullback" ? 1 : -1, "EMA 36", "The EMA 36, the middle average.", "Ang EMA 36, ang gitnang average.");
    if (id === "pullback") add(i, lo[i], 1, "Rest", `${at}: past the EMA 13 (${P(w.s[i])}), but still ${k.above} the EMA 36 (${P(w.m[i])}). The trend is resting, not broken.`, `${at}: lampas sa EMA 13 (${P(w.s[i])}), pero nasa ${k.up ? "itaas" : "ilalim"} pa ng EMA 36 (${P(w.m[i])}). Nagpapahinga ang trend, hindi sira.`);
    else add(i, lo[i], 1, "First close past it", `${at}, ${k.above} the EMA 36 (${P(w.m[i])}). The MA 200 is still further, at ${P(w.l[i])}.`, `${at}, ${k.tAbove} EMA 36 (${P(w.m[i])}). Mas malayo pa ang MA 200, nasa ${P(w.l[i])}.`);
  } else if (id === "divergence") {
    const p = i - 2, j = earlierLow(w, p), R = (n) => (k.up ? w.rsi[n] : 100 - w.rsi[n]).toFixed(1);
    add(j, lo[j], 1, `First ${k.low}`, `The earlier ${k.low}, ${P(lo[j])}. RSI was ${R(j)}.`, `Ang naunang ${k.low}, ${P(lo[j])}. RSI na ${R(j)}.`);
    add(p, lo[p], 1, `Second ${k.low}`, `A ${k.less} ${k.low}, ${P(lo[p])}, but RSI was ${R(p)}. The ${k.up ? "selling" : "buying"} is getting weaker.`, `${k.up ? "Mas mababang" : "Mas mataas na"} ${k.low}, ${P(lo[p])}, pero ${R(p)} ang RSI. Humihina ang ${k.up ? "nagbebenta" : "bumibili"}.`);
    add(i, hi[i], -1, "Confirmed", `Two candles later the ${k.low} is certain. ${at}.`, `Makalipas ang dalawang candle, sigurado na ang ${k.low}. ${at}.`);
  } else if (id === "sweep" || id === "fvg") {
    const j = sweptLow(w, i), g = id === "fvg" && gapOf(w, i);
    add(j, lo[j], 1, `Old ${k.low}`, `An old swing ${k.low} at ${P(lo[j])}. Many traders keep their stops just past it.`, `Lumang swing ${k.low} sa ${P(lo[j])}. Maraming trader ang may stop lampas dito.`);
    if (g) add(g[0] + 1, (g[1] + g[2]) / 2, 0, "", "The Fair Value Gap: a move so fast that it left an empty part between candles.", "Ang Fair Value Gap: sobrang bilis ng galaw kaya may naiwang bakante sa pagitan ng mga candle.", { boxes: [{ a: g[0], b: i, lo: Math.min(way * g[1], way * g[2]), hi: Math.max(way * g[1], way * g[2]), name: "Fair value gap" }] });
    add(i, lo[i], 1, "Sweep", `The price went to ${P(lo[i])}, past the old ${k.low}, and came back. ${at}.`, `Umabot ang presyo sa ${P(lo[i])}, lampas sa lumang ${k.low}, saka bumalik. ${at}.`);
  } else if (id === "breakout") {
    const j = brokenHigh(w, i);
    add(j, hi[j], -1, `Swing ${k.high}`, `The last clear swing ${k.high}, ${P(hi[j])}. This is the line to break.`, `Ang huling malinaw na swing ${k.high}, ${P(hi[j])}. Ito ang linyang babasagin.`);
    add(i, hi[i], -1, "Break", `${at}, the first close past the line.`, `${at}, ang unang close lampas sa linya.`);
  } else if (id === "level" || id === "retest") {
    const l = levelParts(w, i, id);
    add(Math.max(l.first, i - 90), l.top, -1, k.up === (id === "level") ? "Support" : "Resistance", `The market turned ${l.n} times at this price, between the two lines.`, `${l.n} beses bumaliktad ang market sa presyong ito, sa pagitan ng dalawang linya.`);
    if (id === "retest") add(l.j, hi[l.j], -1, "Break", `Here the price closed through it, at ${P(c[l.j])}.`, `Dito nagsara ang presyo lampas dito, sa ${P(c[l.j])}.`);
    add(i, lo[i], 1, id === "retest" ? "Retest" : "Turn", `The price came back to it, with its ${k.low} at ${P(lo[i])}, and held. ${at}.`, `Bumalik dito ang presyo, ${k.low} na ${P(lo[i])}, at kumapit. ${at}.`);
  } else {
    const q = shapeParts(w, i, id);
    if (id === "tbreak" || id === "tline") {
      const l = q.u || q.d, side = q.u ? -1 : 1, pts = (side < 0) === k.up ? "high" : "low";
      add(l[0], l[1], side, "First touch", `The line starts at this swing ${pts}, ${P(l[1])}.`, `Dito nagsisimula ang linya, swing ${pts} na ${P(l[1])}.`);
      add(l[4], lineAt(l, l[4]), side, "Last touch", `The last of its ${l[3]} touches.`, `Ang huli sa ${l[3]} na dikit nito.`);
      add(i, q.u ? hi[i] : lo[i], side, q.u ? "Break" : "Turn", q.u ? `${at}, past the line (${P(lineAt(l, i))}). It is the first close there.` : `The price came to the line (${P(lineAt(l, i))}) and turned. ${at}.`, q.u ? `${at}, lampas sa linya (${P(lineAt(l, i))}). Ito ang unang close doon.` : `Dumikit ang presyo sa linya (${P(lineAt(l, i))}) at bumaliktad. ${at}.`);
    } else if (id === "flag" || id === "pennant") {
      const [b, v, t, top] = q.pole;
      add(b, v, 1, "Start of the pole", `The strong move starts here, at ${P(v)}.`, `Dito nagsimula ang malakas na galaw, sa ${P(v)}.`);
      add(t, top, -1, "End of the pole", `It ends at ${P(top)}. Then the price rests between the two lines.`, `Natapos ito sa ${P(top)}. Saka nagpahinga ang presyo sa pagitan ng dalawang linya.`);
      add(i, hi[i], -1, "Break", `${at}, out of the rest and in the direction of the pole.`, `${at}, palabas ng pahinga at sa direksyon ng pole.`);
    } else if (id === "double") {
      const [a, n, r] = q.at;
      add(a, lo[a], 1, `First ${k.low}`, `The price turned here the first time, at ${P(lo[a])}.`, `Unang beses bumaliktad ang presyo dito, sa ${P(lo[a])}.`);
      add(n, hi[n], -1, "Neckline", `The ${k.high} between them, ${P(hi[n])}. This is the line to break.`, `Ang ${k.high} sa gitna, ${P(hi[n])}. Ito ang linyang babasagin.`);
      add(r, lo[r], 1, `Second ${k.low}`, `It turned again at about the same price, ${P(lo[r])}.`, `Bumaliktad ulit sa halos parehong presyo, ${P(lo[r])}.`);
      add(i, hi[i], -1, "Break", `${at}, past the neckline.`, `${at}, lampas sa neckline.`);
    } else if (id === "shoulders") {
      const [a, , head, b, r] = q.at;
      add(a, lo[a], 1, "Left shoulder", `The first ${k.low}, ${P(lo[a])}.`, `Ang unang ${k.low}, ${P(lo[a])}.`);
      add(head, lo[head], 1, "Head", `The ${k.up ? "deepest" : "highest"} one, ${P(lo[head])}.`, `Ang ${k.up ? "pinakamalalim" : "pinakamataas"}, ${P(lo[head])}.`);
      add(b, hi[b], -1, "Neckline", `The line through the two ${k.high}s between them. This is the line to break.`, `Ang linya sa dalawang ${k.high} sa pagitan nila. Ito ang linyang babasagin.`);
      add(r, lo[r], 1, "Right shoulder", `The third ${k.low}, ${P(lo[r])}, is ${k.up ? "higher" : "lower"} than the head.`, `Ang ikatlong ${k.low}, ${P(lo[r])}, ay ${k.up ? "mas mataas" : "mas mababa"} kaysa sa head.`);
      add(i, hi[i], -1, "Break", `${at}, past the neckline (${P(lineAt(q.neck, i))}).`, `${at}, lampas sa neckline (${P(lineAt(q.neck, i))}).`);
    } else {
      const up = { l: q.u, side: -1, n: 0 }, down = { l: q.d, side: 1, n: 0 };
      for (const { l, side } of [up, down].sort((a, b) => a.l[0] - b.l[0])) { const upper = (side < 0) === k.up; add(l[0], l[1], side, upper ? "Upper line" : "Lower line", `The ${upper ? "upper" : "lower"} line, with ${l[3]} touches. It is now at ${P(lineAt(l, i))}.`, `Ang ${upper ? "itaas" : "ibabang"}${upper ? " na" : ""} linya, may ${l[3]} dikit. Nasa ${P(lineAt(l, i))} ito ngayon.`); }
      if (id === "channel") add(i, lo[i], 1, "Turn", `The price came to the line and turned. ${at}.`, `Dumikit ang presyo sa linya at bumaliktad. ${at}.`);
      else add(i, hi[i], -1, "Break", `${at}, the first close outside the lines.`, `${at}, ang unang close sa labas ng mga linya.`);
    }
  }
  return out;
}

/* What the idea is, and how to draw it by hand. Both for one direction. */
function setupIdea(id, way) {
  const k = wayWords(way), avg = (n, en, tl) => T(`In a${k.up ? "n uptrend" : " downtrend"} the price often comes back to the ${n}. When it touches the line and closes back ${k.above} it, the trend may go on.${en}`, `Sa ${k.trend}, madalas bumalik ang presyo sa ${n}. Kapag dumikit ito sa linya at nagsara pabalik ${k.tAbove} linya, puwedeng magpatuloy ang trend.${tl}`);
  return {
    bounce: () => avg("EMA 36", "", ""), ema13: () => avg("EMA 13", " This line is close to the price, so it is for strong trends.", " Malapit ang linyang ito sa presyo, kaya pang-malakas na trend."), ema20: () => avg("EMA 20", " This line is close to the price, so it is for strong trends.", " Malapit ang linyang ito sa presyo, kaya pang-malakas na trend."), ema50: () => avg("EMA 50", " It is a deeper rest than at the EMA 36.", " Mas malalim itong pahinga kaysa sa EMA 36."), ma200: () => avg("MA 200", " It is the slowest line, and the most watched one.", " Ito ang pinakamabagal at pinakabinabantayang linya."),
    supertrend: () => T(`The Supertrend is a line that follows the price at 3 ATR. While it stays ${k.under} the price, the trend is ${k.go}. A touch that holds may be a place to join.`, `Ang Supertrend ay linyang sumusunod sa presyo, 3 ATR ang layo. Habang nasa ${k.up ? "ilalim" : "itaas"} ito ng presyo, ${k.tGo} ang trend. Kapag dumikit at kumapit, puwedeng doon sumabay.`),
    momentum: () => T(`A strong move often goes on for a while. All averages are on one side, and the price is at its ${k.top} of 20 candles.`, `Madalas magpatuloy muna ang malakas na galaw. Nasa isang panig ang lahat ng average, at nasa ${k.tTop} ng 20 candle ang presyo.`),
    pullback: () => T(`The trend is ${k.go}, but the price rests a little. You wait for a better price instead of ${k.up ? "buying high" : "selling low"}.`, `${k.up ? "Pataas" : "Pababa"} ang trend, pero nagpapahinga ang presyo. Naghihintay ka ng mas magandang presyo sa halip na ${k.up ? "bumili sa taas" : "magbenta sa baba"}.`),
    reversal: () => T(`The long trend is still ${k.up ? "down" : "up"}, but the price just crossed its middle average. It can be the start of a turn. It goes against the long trend, so it fails often.`, `${k.up ? "Pababa" : "Pataas"} pa ang mahabang trend, pero kakatawid lang ng presyo sa gitnang average. Puwedeng simula ito ng pagbaliktad. Kontra ito sa mahabang trend, kaya madalas pumalya.`),
    divergence: () => T(`The price goes ${k.less}, but the RSI does not. The push ${k.up ? "down" : "up"} loses strength, so a turn may be near. It is early, so it is often too early.`, `${k.up ? "Bumababa" : "Tumataas"} pa ang presyo, pero hindi na ang RSI. Humihina ang tulak ${k.up ? "pababa" : "pataas"}, kaya baka malapit nang bumaliktad. Maaga ito, kaya madalas masyadong maaga.`),
    sweep: () => T(`Many stops sit just past an old ${k.low}. The price takes them and comes straight back, so the move past it was false.`, `Maraming stop ang nasa lampas lang ng lumang ${k.low}. Kinukuha iyon ng presyo saka agad bumabalik, kaya peke ang paglampas.`),
    fvg: () => T("A sweep and a Fair Value Gap at the same place. Two reasons to turn there instead of one.", "Sweep at Fair Value Gap sa iisang lugar. Dalawa ang dahilan para bumaliktad doon, hindi isa."),
    breakout: () => T(`A swing ${k.high} is where the price was stopped before. The first close past it shows that ${k.up ? "buyers" : "sellers"} are stronger now.`, `Ang swing ${k.high} ang lugar kung saan napigil ang presyo dati. Ang unang close lampas dito ang nagpapakitang mas malakas na ang ${k.up ? "bumibili" : "nagbebenta"}.`),
    level: () => T("The market remembers prices. Where it turned two or more times, it may turn again.", "Natatandaan ng market ang presyo. Kung saan ito bumaliktad nang dalawang beses o higit, puwede itong bumaliktad ulit."),
    retest: () => T(`A broken ${k.up ? "resistance" : "support"} often becomes ${k.up ? "support" : "resistance"}. You do not chase the break. You wait until the price comes back and holds.`, `Ang nabasag na ${k.up ? "resistance" : "support"} ay madalas nagiging ${k.up ? "support" : "resistance"}. Hindi hinahabol ang break. Hinihintay na bumalik ang presyo at kumapit.`),
    tline: () => T(`The line joins ${k.low}s that keep going ${k.go}. While it holds, the trend is alive.`, `Pinagdudugtong ng linya ang mga ${k.low} na patuloy na ${k.tGo}. Habang kumakapit ito, buhay ang trend.`),
    tbreak: () => T(`The line held the price at least 3 times. The first close past it says that the old ${k.up ? "downtrend" : "uptrend"} may be over.`, `Tatlong beses o higit na pinigil ng linya ang presyo. Ang unang close lampas dito ang nagsasabing baka tapos na ang lumang ${k.up ? "downtrend" : "uptrend"}.`),
    channel: () => T(`The price moves between two lines that run side by side. Traders ${k.buy} at the ${k.up ? "lower" : "upper"} one.`, `Gumagalaw ang presyo sa pagitan ng dalawang magkasabay na linya. Sa ${k.up ? "ibaba" : "itaas"} ${k.tBuy} ang mga trader.`),
    box: () => T("Buyers and sellers are equally strong, so the price goes sideways. The close outside shows who won.", "Pantay ang lakas ng bumibili at nagbebenta, kaya patagilid ang presyo. Ang close sa labas ang nagsasabi kung sino ang nanalo."),
    triangle: () => T(`${k.up ? "Sellers wait at one price, but buyers pay more each time" : "Buyers wait at one price, but sellers accept less each time"}, until the flat line breaks.`, `${k.up ? "Sa iisang presyo naghihintay ang nagbebenta, pero pataas nang pataas ang bayad ng bumibili" : "Sa iisang presyo naghihintay ang bumibili, pero pababa nang pababa ang tinatanggap ng nagbebenta"}, hanggang mabasag ang pantay na linya.`),
    coil: () => T("The moves get smaller and smaller, like a spring. The close outside shows the direction.", "Paliit nang paliit ang galaw, parang spring. Ang close sa labas ang nagpapakita ng direksyon."),
    wedge: () => T(`The price still goes ${k.up ? "down" : "up"}, but each push is smaller. A close past the ${k.up ? "upper" : "lower"} line may start the turn.`, `${k.up ? "Pababa" : "Pataas"} pa ang presyo, pero paliit ang bawat tulak. Ang close lampas sa ${k.up ? "itaas" : "ibaba"} na linya ang puwedeng simula ng pagbaliktad.`),
    flag: () => T(`After a strong move the price rests and drifts a little back. The break says that the move may go on.`, "Matapos ang malakas na galaw, nagpapahinga ang presyo at bahagyang bumabalik. Ang break ang nagsasabing baka magpatuloy ang galaw."),
    pennant: () => T("After a strong move the price rests in a small triangle. The break says that the move may go on.", "Matapos ang malakas na galaw, nagpapahinga ang presyo sa maliit na triangle. Ang break ang nagsasabing baka magpatuloy ang galaw."),
    double: () => T(`The market tried twice to go ${k.less} and failed at the same price. The close past the neckline confirms it.`, `Dalawang beses sinubukan ng market na lumampas at pumalya sa iisang presyo. Ang close lampas sa neckline ang kumpirmasyon.`),
    shoulders: () => T(`The third push does not reach the second one, so the old trend is tired. The close past the neckline confirms it.`, "Hindi naabot ng ikatlong tulak ang ikalawa, kaya pagod na ang lumang trend. Ang close lampas sa neckline ang kumpirmasyon."),
  }[id]();
}
function setupSteps(id, way) {
  const k = wayWords(way), open = (more, tl) => T(`Open the coin on your timeframe, for example 4h.${more ? ` Add ${more}.` : ""}`, `Buksan ang coin sa timeframe mo, halimbawa 4h.${more ? ` Idagdag ang ${tl || more}.` : ""}`), wait = T("Wait until the candle closes. While it is open, the setup can still disappear.", "Hintaying magsara ang candle. Habang bukas pa, puwede pang mawala ang setup."), pts = (up) => (up === k.up ? "high" : "low");
  const swing = (word, n) => T(`Find a swing ${word}: a candle that stands out from the ${n} candles on each side.`, `Maghanap ng swing ${word}: candle na nakalampas sa ${n} candle sa bawat gilid.`), line = (word, n) => T(`Take the tool Trend line. Draw it from one swing ${word} to a later one, at least 10 candles further. It needs at least ${n} touches, and no candle may have closed clearly past it.`, `Kunin ang Trend line. Iguhit mula sa isang swing ${word} papunta sa mas bago, 10 candle o higit ang layo. Dapat may ${n} o higit na dikit, at walang candle na malinaw na nagsara lampas dito.`);
  const brk = (what, tl) => T(`Wait for the first candle that closes ${k.above} ${what}. A wick alone does not count.`, `Hintayin ang unang candle na magsasara ${k.tAbove} ${tl}. Hindi sapat ang buntot lang.`);
  if (MA_NAMES[id]) { const n = MA_NAMES[id][1], set = { bounce: "EMA 13, EMA 36, MA 200", ema13: "EMA 13, EMA 36, MA 200", ema20: "EMA 20, EMA 50, MA 200", ema50: "EMA 20, EMA 50, MA 200", ma200: "MA 200" }[id], l = set.split(", "); return [open(`${l.length > 1 ? "the lines" : "the line"} ${set}`, set), ...(l.length > 1 ? [T(`Check their order: ${l.join(`, then `)}, from ${k.up ? "top to bottom" : "bottom to top"}.`, `Tingnan ang pagkakasunod: ${l.join(", saka ")}, mula ${k.up ? "itaas pababa" : "ibaba pataas"}.`)] : []), T(`Check that the ${n} goes ${k.go}, and that the price was ${k.above} it for most of the last 10 candles.`, `Tingnan kung ${k.tGo} ang ${n}, at kung nasa ${k.up ? "itaas" : "ilalim"} nito ang presyo sa halos lahat ng huling 10 candle.`), T(`Look for a candle that touches or passes the line and closes back ${k.above} it, ${k.over} than the last close.`, `Maghanap ng candle na dumikit o lumampas sa linya at nagsara pabalik ${k.tAbove} linya, ${k.tOver} kaysa sa huling close.`), wait]; }
  return {
    supertrend: () => [open("the indicator Supertrend with 10 and 3", "indicator na Supertrend, 10 at 3"), T(`The line must be ${k.under} the price for at least 10 candles.`, `Dapat nasa ${k.up ? "ilalim" : "itaas"} ng presyo ang linya nang 10 candle o higit.`), T(`Look for a candle that comes very close to the line and closes ${k.over} than the last one.`, `Maghanap ng candle na lumapit nang husto sa linya at nagsara nang ${k.tOver} kaysa sa nauna.`), wait],
    momentum: () => [open("EMA 13, EMA 36, MA 200 and RSI 14", "EMA 13, EMA 36, MA 200 at RSI 14"), T(`Check that the price is ${k.above} the EMA 13 and the MA 200, and the EMA 13 ${k.above} the EMA 36.`, `Tingnan kung nasa ${k.up ? "itaas" : "ilalim"} ng EMA 13 at MA 200 ang presyo, at nasa ${k.up ? "itaas" : "ilalim"} ng EMA 36 ang EMA 13.`), T(`Put a horizontal line at the ${k.top} price of the last 20 candles.`, `Maglagay ng horizontal line sa ${k.tTop} na presyo ng huling 20 candle.`), T(`The candle must close at that line, past it, or at most half an ATR from it, with RSI at ${k.up ? "60 or more" : "40 or less"}.`, `Dapat magsara ang candle sa linya, lampas dito, o kalahating ATR o mas malapit, at RSI na ${k.up ? "60 o higit" : "40 o mas mababa"}.`), wait],
    pullback: () => [open("EMA 13, EMA 36 and MA 200", "EMA 13, EMA 36 at MA 200"), T(`Check the trend: the EMA 36 must be ${k.above} the MA 200.`, `Tingnan ang trend: dapat nasa ${k.up ? "itaas" : "ilalim"} ng MA 200 ang EMA 36.`), T(`Look for a candle that closes between the EMA 13 and the EMA 36.`, "Maghanap ng candle na nagsara sa pagitan ng EMA 13 at EMA 36."), wait],
    reversal: () => [open("EMA 13, EMA 36, MA 200 and RSI 14", "EMA 13, EMA 36, MA 200 at RSI 14"), T(`The price must still be ${k.under} the MA 200, and ${k.under} the EMA 36 for most of the last 10 candles.`, `Dapat nasa ${k.up ? "ilalim" : "itaas"} pa ng MA 200 ang presyo, at nasa ${k.up ? "ilalim" : "itaas"} ng EMA 36 sa halos lahat ng huling 10 candle.`), T(`Look for a candle that closes ${k.above} both the EMA 13 and the EMA 36, with RSI at 50 or ${k.up ? "more" : "less"}.`, `Maghanap ng candle na nagsara ${k.tAbove} EMA 13 at EMA 36, at RSI na 50 o ${k.up ? "higit" : "mas mababa"}.`), wait],
    divergence: () => [open("RSI 14"), T(`Mark two swing ${k.low}s, 5 to 40 candles apart. Each is ${k.less} than the 2 candles on both sides.`, `Markahan ang dalawang swing ${k.low}, 5 hanggang 40 candle ang pagitan. Bawat isa ay ${k.tLess} kaysa sa 2 candle sa magkabilang gilid.`), T(`Draw a trend line between them on the price: it must go ${k.up ? "down" : "up"}.`, `Gumuhit ng trend line sa pagitan nila sa presyo: dapat ${k.up ? "pababa" : "pataas"}.`), T(`Draw the same line on the RSI, at the same candles: it must go ${k.go}.`, `Iguhit ang parehong linya sa RSI, sa parehong mga candle: dapat ${k.tGo}.`), T(`Wait 2 more candles, so you are sure that the second ${k.low} is a swing.`, `Maghintay ng 2 candle pa, para siguradong swing ang ikalawang ${k.low}.`)],
    sweep: () => [open(""), swing(k.low, 2), T("Put a horizontal line there. Since then, no candle may have passed it.", "Maglagay doon ng horizontal line. Mula noon, dapat walang candle na lumampas dito."), T(`Look for a candle whose wick passes the line and that closes back ${k.above} it.`, `Maghanap ng candle na lumampas ang buntot sa linya at nagsara pabalik ${k.tAbove} linya.`), wait],
    fvg: () => [open(""), swing(k.low, 2), T("Put a horizontal line there.", "Maglagay doon ng horizontal line."), T(`Find a Fair Value Gap: three candles where the ${k.low} of the third does not touch the ${k.high} of the first. Draw a rectangle over the empty part.`, `Maghanap ng Fair Value Gap: tatlong candle na hindi nagdikit ang ${k.low} ng ikatlo at ${k.high} ng una. Gumuhit ng rectangle sa bakanteng bahagi.`), T(`Look for a candle that passes the line, goes into the rectangle, and closes back ${k.above} the line.`, `Maghanap ng candle na lumampas sa linya, pumasok sa rectangle, at nagsara pabalik ${k.tAbove} linya.`), wait],
    breakout: () => [open("EMA 20, EMA 50 and MA 200", "EMA 20, EMA 50 at MA 200"), T(`Check the trend: price ${k.above} the EMA 20, the EMA 20 ${k.above} the EMA 50, and the price ${k.above} the MA 200.`, `Tingnan ang trend: presyo ${k.tAbove} EMA 20, EMA 20 ${k.tAbove} EMA 50, at presyo ${k.tAbove} MA 200.`), swing(k.high, 2), T("Put a horizontal line there. It must be at least 5 candles old, with no close past it since.", "Maglagay doon ng horizontal line. Dapat 5 candle o higit na ang tanda, at wala pang close lampas dito."), brk("the line", "linya"), wait],
    level: () => [open(""), T(`Look back up to 200 candles. Find a price where swings turned two or more times, at most half an ATR apart.`, "Tumingin pabalik hanggang 200 candle. Hanapin ang presyo kung saan dalawang beses o higit bumaliktad, kalahating ATR o mas malapit ang pagitan."), T("Draw a rectangle from the lowest to the highest of those turns. That is the level.", "Gumuhit ng rectangle mula pinakamababa hanggang pinakamataas sa mga pagbaliktad na iyon. Iyon ang level."), T(`Look for a candle that comes to it and closes ${k.above} it, ${k.over} than the last close.`, `Maghanap ng candle na dumikit dito at nagsara ${k.tAbove} level, ${k.tOver} kaysa sa huling close.`), wait],
    retest: () => [open(""), T(`Draw the ${k.up ? "resistance" : "support"}: a rectangle over a price where the market turned two or more times.`, `Iguhit ang ${k.up ? "resistance" : "support"}: rectangle sa presyo kung saan dalawang beses o higit bumaliktad ang market.`), T(`Wait until a candle closes ${k.above} it, and the price then goes at least half an ATR further.`, `Hintaying may magsara ${k.tAbove} rectangle, at lumayo pa ang presyo nang kalahating ATR o higit.`), T("Do not chase it. Wait until the price comes back to the rectangle, within 20 candles.", "Huwag habulin. Hintaying bumalik ang presyo sa rectangle, sa loob ng 20 candle."), T(`Look for a candle that touches it and closes ${k.above} it, ${k.over} than the last close.`, `Maghanap ng candle na dumikit dito at nagsara ${k.tAbove} rectangle, ${k.tOver} kaysa sa huling close.`), wait],
    tline: () => [open(""), line(pts(false), 3), T(`The line must go ${k.go}.`, `Dapat ${k.tGo} ang linya.`), T(`Look for a candle that comes to the line and closes ${k.above} it, ${k.over} than the last close.`, `Maghanap ng candle na lumapit sa linya at nagsara ${k.tAbove} linya, ${k.tOver} kaysa sa huling close.`), wait],
    tbreak: () => [open(""), line(pts(true), 3), T(`The line must go ${k.up ? "down" : "up"}.`, `Dapat ${k.up ? "pababa" : "pataas"} ang linya.`), brk("the line", "linya"), wait],
    channel: () => [open(""), line("high", 2), T("Draw a second line under the lows in the same way. The two must run side by side and go the same way.", "Gumuhit ng ikalawang linya sa ilalim ng mga low, sa parehong paraan. Dapat magkasabay at pareho ang direksyon."), T(`Look for a candle that comes to the ${k.up ? "lower" : "upper"} line and closes ${k.above} it.`, `Maghanap ng candle na lumapit sa ${k.up ? "ibabang" : "itaas na"} linya at nagsara ${k.tAbove} linya.`), wait],
    box: () => [open(""), T("Draw one line over the highs and one under the lows. Both must be almost flat, with at least 2 touches each.", "Gumuhit ng linya sa mga high at isa sa mga low. Dapat halos pantay ang dalawa, may 2 o higit na dikit ang bawat isa."), T("They must run side by side for at least 15 candles.", "Dapat 15 candle o higit na magkasabay ang mga ito."), brk(`the ${k.up ? "upper" : "lower"} line`, `${k.up ? "itaas" : "ibaba"} na linya`), wait],
    triangle: () => [open(""), T(`Draw a flat line at the ${k.high}s, with at least 2 touches.`, `Gumuhit ng pantay na linya sa mga ${k.high}, may 2 o higit na dikit.`), T(`Draw a line at the ${k.low}s. It must go ${k.go}, towards the flat one.`, `Gumuhit ng linya sa mga ${k.low}. Dapat ${k.tGo}, papunta sa pantay na linya.`), brk("the flat line", "pantay na linya"), wait],
    coil: () => [open(""), T("Draw a falling line over the highs and a rising line under the lows, with at least 2 touches each.", "Gumuhit ng pababang linya sa mga high at pataas na linya sa mga low, may 2 o higit na dikit ang bawat isa."), T("The space between them must have shrunk by 30% or more.", "Dapat lumiit na nang 30% o higit ang pagitan nila."), brk(`the ${k.up ? "upper" : "lower"} line`, `${k.up ? "itaas" : "ibaba"} na linya`), wait],
    wedge: () => [open(""), T(`Draw a line over the highs and one under the lows, with at least 2 touches each. Both must go ${k.up ? "down" : "up"}.`, `Gumuhit ng linya sa mga high at isa sa mga low, may 2 o higit na dikit ang bawat isa. Dapat parehong ${k.up ? "pababa" : "pataas"}.`), T("They must come closer together.", "Dapat palapit sila sa isa't isa."), brk(`the ${k.up ? "upper" : "lower"} line`, `${k.up ? "itaas" : "ibaba"} na linya`), wait],
    flag: () => [open("ATR 14"), T(`Find the pole: a ${k.up ? "rise" : "drop"} of at least 4 ATR within 10 candles. Draw a line from its start to its end.`, `Hanapin ang pole: ${k.up ? "pagtaas" : "pagbaba"} na 4 ATR o higit sa loob ng 10 candle. Gumuhit ng linya mula simula hanggang dulo.`), T(`Draw two lines around the rest after it, 5 to 20 candles long. Both must drift ${k.up ? "down" : "up"}.`, `Gumuhit ng dalawang linya sa pahinga pagkatapos nito, 5 hanggang 20 candle. Dapat parehong bahagyang ${k.up ? "pababa" : "pataas"}.`), T("The rest may give back less than half of the pole.", "Dapat wala pang kalahati ng pole ang ibinalik ng pahinga."), brk(`the ${k.up ? "upper" : "lower"} line`, `${k.up ? "itaas" : "ibaba"} na linya`), wait],
    pennant: () => [open("ATR 14"), T(`Find the pole: a ${k.up ? "rise" : "drop"} of at least 4 ATR within 10 candles. Draw a line from its start to its end.`, `Hanapin ang pole: ${k.up ? "pagtaas" : "pagbaba"} na 4 ATR o higit sa loob ng 10 candle. Gumuhit ng linya mula simula hanggang dulo.`), T("Draw two lines around the rest after it, 5 to 20 candles long. They must come together, like a small triangle.", "Gumuhit ng dalawang linya sa pahinga pagkatapos nito, 5 hanggang 20 candle. Dapat magsalubong, parang maliit na triangle."), brk(`the ${k.up ? "upper" : "lower"} line`, `${k.up ? "itaas" : "ibaba"} na linya`), wait],
    double: () => [open("ATR 14"), T(`Find two swing ${k.low}s at about the same price, 10 to 80 candles apart.`, `Maghanap ng dalawang swing ${k.low} sa halos parehong presyo, 10 hanggang 80 candle ang pagitan.`), T(`Put a horizontal line at the ${k.top} price between them. That is the neckline. It must be at least 3 ATR away.`, `Maglagay ng horizontal line sa ${k.tTop} na presyo sa gitna nila. Iyon ang neckline. Dapat 3 ATR o higit ang layo.`), brk("the neckline", "neckline"), wait],
    shoulders: () => [open("ATR 14"), T(`Find three swing ${k.low}s. The middle one is the ${k.up ? "deepest" : "highest"}, and the other two are at about the same price.`, `Maghanap ng tatlong swing ${k.low}. ${k.up ? "Pinakamalalim" : "Pinakamataas"} ang gitna, at halos pareho ang presyo ng dalawa.`), T(`Draw a line through the two ${k.high}s between them. That is the neckline.`, `Gumuhit ng linya sa dalawang ${k.high} sa pagitan nila. Iyon ang neckline.`), brk("the neckline", "neckline"), wait],
  }[id]();
}

/* ---- One setup of one coin ---- */
const learn = { s: "", key: "", n: 0 }, guiding = () => kit.view === "setups" || kit.view === "watch", setupGroup = (r) => { const worth = { Confirmed: 2, Forming: 1, Weakening: 0 }, mine = (f) => (kit.picks.includes(f.id) ? 2 : 0) + (kit.way === f.way ? 1 : 0); return r.found.filter(added).sort((a, b) => mine(b) - mine(a) || worth[stateOf(b)] - worth[stateOf(a)]); };
/* The setup that is explained for this coin: the chosen one, or the first. null: none, or the bid of the app was chosen. */
function learned(s) {
  const r = guiding() && coinKit(s, kit.frame);
  if (!r) return null;
  const l = setupGroup(r);
  if (learn.s === s && learn.key === "bid" && drawsSetups()) return null;
  return (learn.s === s && l.find((f) => f.key === learn.key)) || l[0] || null;
}
/* Everything about it. A setup is explained at the candle where it began. */
function setupParts(s, f) {
  const r = coinKit(s, kit.frame), { bars } = r, w = r.sidesX[f.way], found = f.closed ? bars.findIndex((b) => b[0] === f.first) : bars.length - 1, i = found < 0 ? bars.length - 2 : found;
  guidesOf(r, kit.frame);
  const made = setupBids(s, kit.frame), bid = made?.list.find((x) => x.t === bars[i][0] && x.way === f.way && x.ids.includes(f.id)), exit = exitNow(), a = w.atr[i], entry = bid?.entry ?? bars[i][3] - f.way * bidBetter() * a;
  const checks = made ? bidChecks(r.sidesX, r.sides, made.btc, f.way, i, bars[i][0]) : [];
  return { s, f, r, bars, w, i, bid, checks, atr: a, entry, stop: bid ? bid.stop0 ?? bid.stop : entry - f.way * exit.risk * a, target: bid?.target ?? entry + f.way * exit.reach * a, exit, rules: setupRules(f.id, f.way, w, i), marks: setupMarks(f.id, f.way, w, i), look: setupLook(s, kit.frame, r.sidesX, f.way, f.id, i, bars), age: bars.length - 1 - i };
}
/* The four checks before a bid, in the chosen language. */
function checkWords([ok, text], n, way) {
  if (guide.lang !== "tl") return text;
  const d = wayName(way), side = ok ? "tamang" : "maling", m = text.match(/^(\d+).*?, (\d+) /);
  return n === 0 ? `Nasa ${side} panig ng MA 200 ang presyo para sa ${d}.` : n === 1 ? (/not known/.test(text) ? "Hindi pa alam ang Bitcoin." : `Nasa ${side} panig ng MA 200 ang Bitcoin para sa ${d}.`) : n === 2 ? `${m?.[1]} sa 5 indicator ang sang-ayon sa ${d}, ${m?.[2]} ang kontra.` : ok ? "Hindi pa malayo ang presyo sa EMA 36." : `${text.match(/[\d.]+/)?.[0]} ATR na ang layo ng presyo sa EMA 36. Huli na iyon.`;
}
/* How the setup did in the test of the bids, older and later. */
function setupResult(frame, id, way) {
  const t = setupTest(frame, id, way), name = frameName(frame), told = ([n, won, avg]) => `${whole(won)} ${T("won", "panalo")}, ${share(avg)} ${T("each", "bawat trade")}${n ? ` (${n.toLocaleString("en-US")} trade${n === 1 || guide.lang === "tl" ? "" : "s"})` : ""}`, own = t?.[2] && exitNow().tests;
  if (!t || !(t[0] || t[1])) return T(`We have no test of this on ${name}, so it is only practice.`, `Wala pa tayong test nito sa ${name}, kaya practice lang.`);
  const parts = own ? own.map((x) => told([0, ...x])) : [t[0] && told(t[0]), t[1] && told(t[1])];
  return `${t[2] ? T("This setup passed our test", "Pumasa ang setup na ito sa test natin") : T("This setup did not pass our test", "Hindi pumasa ang setup na ito sa test natin")} ${T("on", "sa")} ${name}: ${[parts[0] && `${parts[0]} ${T("in the older period", "sa lumang data")}`, parts[1] && `${parts[1]} ${T("in the later one", "sa bagong data")}`].filter(Boolean).join(", ")}, ${T("after fees", "bawas ang fees")}. ${t[2] ? T("Only on the large coins of our test.", "Sa malalaking coin lang ng test natin.") : T("Use it to learn, not as a reason to enter.", "Gamitin sa pag-aaral, hindi bilang dahilan para pumasok.")}${!own && Math.min(...[t[0], t[1]].filter(Boolean).map((x) => x[0])) < 100 ? T(" Too few trades to trust these numbers.", " Masyadong kaunti ang trades para pagkatiwalaan ang mga numerong ito.") : ""}${own || kit.exit === "even" ? "" : T(" That test used the Balanced exit.", " Balanced ang exit sa test na iyon.")}`;
}
/* Entry, give up and take profit in words, with the sum. */
function setupPrices(p) {
  const { f, entry, stop, target, exit, atr } = p, k = wayWords(f.way), m = k.up ? "−" : "+", q = k.up ? "+" : "−", c = p.bars[p.i][3], better = bidBetter(), A = price(atr);
  return [["entry", entry, `${k.up ? T("Buy", "Bumili") : T("Sell", "Magbenta")} ${T("a little better than the close: 0.1 ATR.", "sa bahagyang mas magandang presyo kaysa sa close: 0.1 ATR.")}`, `${price(c)} ${m} ${better} × ${A} = ${price(c - f.way * better * atr)}`],
    ["stop", stop, T(`${exit.risk} ATR away. If the price gets there, the idea was wrong.`, `${exit.risk} ATR ang layo. Kapag umabot dito, mali ang idea.`), `${price(entry)} ${m} ${exit.risk} × ${A} = ${price(entry - f.way * exit.risk * atr)}`],
    ["target", target, T(`${exit.reach} ATR away.${exit.half ? ` Take half at ${exit.half} ATR, ${price(entry + f.way * exit.half * atr)}.` : ""}`, `${exit.reach} ATR ang layo.${exit.half ? ` Kunin ang kalahati sa ${exit.half} ATR, ${price(entry + f.way * exit.half * atr)}.` : ""}`), `${price(entry)} ${q} ${exit.reach} × ${A} = ${price(entry + f.way * exit.reach * atr)}`]];
}
function setupStory(p) {
  const { f, s, i, bid, checks, age, exit } = p, name = setupName(f.id, f.way), dir = wayName(f.way), frame = frameName(kit.frame), state = stateOf(f), bad = checks.filter(([ok]) => !ok).length, closes = clock(closeOf(kit.frame, p.r.candle));
  const gone = state === "Weakening" ? setupRules(f.id, f.way, p.w, p.bars.length - 1).filter(([ok]) => !ok).map(([, rule]) => rule) : [];
  return {
    title: `${name}, ${dir}: ${s}, ${frame}`,
    why: T(`The app found this setup because every rule in the checklist passed on ${s}. ${setupIdea(f.id, f.way)}`, `Nakita ng app ang setup na ito dahil pasado sa ${s} ang lahat ng rule sa checklist. ${setupIdea(f.id, f.way)}`),
    state: state === "Forming" ? T(`Forming: the candle is still open until ${closes}, so this can still disappear.`, `Forming: bukas pa ang candle hanggang ${closes}, kaya puwede pa itong mawala.`) : `${T(`Confirmed on ${when(closeOf(kit.frame, p.bars[i][0]))}, ${countOf(age)} ago.`, `Kumpirmado noong ${when(closeOf(kit.frame, p.bars[i][0]))}, ${countOf(age)} ang nakaraan.`)}${state === "Weakening" ? T(` It is weakening: with the price now, ${gone.length ? `this no longer holds: ${gone.slice(0, 2).join("; ")}.` : "the setup no longer holds."}`, ` Humihina na ito: sa presyo ngayon, ${gone.length ? `hindi na pasado ang: ${gone.slice(0, 2).join("; ")}.` : "hindi na buo ang setup."}`) : ""}${age > 6 ? T(" That is old. The app bids only when a setup is new.", " Luma na iyon. Nagbi-bid lang ang app kapag bago ang setup.") : ""}`,
    bid: bid ? (bid.miss ? T("The app placed a bid on this setup, but the price did not come to it.", "Nag-bid ang app sa setup na ito, pero hindi lumapit ang presyo.") : bid.end !== undefined ? T(`The app entered on this setup. It is finished: ${share(bid.made)} after fees.`, `Pumasok ang app sa setup na ito. Tapos na: ${share(bid.made)} bawas ang fees.`) : bid.bought ? T("The app has a bid working on this setup.", "May gumaganang bid ang app sa setup na ito.") : T("The app has a bid waiting on this setup.", "May naghihintay na bid ang app sa setup na ito.")) : bad ? T(`The app placed no bid on it, because ${bad} of the 4 checks failed.`, `Hindi nag-bid ang app dito, dahil ${bad} sa 4 na check ang bagsak.`) : !f.closed ? T("All 4 checks pass so far. The app decides when the candle closes.", "Pasado ang 4 na check sa ngayon. Magpapasya ang app kapag nagsara ang candle.") : checks.length ? T("All 4 checks pass, but the app has no bid of its own on it. Usually another bid on this coin was still open.", "Pasado ang 4 na check, pero walang sariling bid ang app dito. Kadalasan, may bukas pang ibang bid sa coin na ito.") : "",
    ratio: T(`For each 1 you can lose, you can win ${(exit.reach / exit.risk).toFixed(1)}, before fees. Close it after ${exit.hold} candles if neither price is reached. This is the “${exit.name}” exit of Setup bids.`, `Sa bawat 1 na puwedeng matalo, ${(exit.reach / exit.risk).toFixed(1)} ang puwedeng mapanalunan, bago ang fees. Isara pagkatapos ng ${exit.hold} candle kung walang naabot. Ito ang “${exit.name}” na exit ng Setup bids.`),
    test: setupResult(kit.frame, f.id, f.way), note: setupTest(kit.frame, f.id, f.way)?.[2] && SETUP_COINS.has(s) && !bad && f.closed ? T("The Setup bids tab shows if this is a signal now.", "Makikita sa Setup bids kung signal ito ngayon.") : T("For learning. This is not a signal.", "Pang-aral. Hindi ito signal."),
  };
}
/* Every step of the lesson: the drawings, then the prices. */
function setupLesson(p) {
  const heads = { entry: T("Entry", "Entry"), stop: T("Give up", "Give up"), target: T("Take profit", "Take profit") };
  return [...p.marks.map((m) => ({ ...m, part: "" })), ...setupPrices(p).map(([part, v, text, sum]) => ({ i: p.i + (part === "entry" ? 2 : 4), v, side: 0, tag: "", part, text: `${heads[part]} ${T("at", "sa")} ${price(v)}. ${text} ${sum}`, boxes: [], lines: 99 }))];
}
const learnStep = (p) => (learn.s === p.s && learn.key === p.f.key ? learn.n : 0);
/* What kitChart() draws and says for it. */
function guideDrawing(s, seen) {
  const f = learned(s), p = f && setupParts(s, f);
  if (!p) return setupDrawing(s, seen);
  const n = learnStep(p), steps = setupLesson(p).map((x, j) => ({ ...x, n: j + 1 })), shown = n ? steps.slice(0, n) : steps, own = KIT_FRAMES[kit.frame], step = KIT_FRAMES[seen], at = (i) => p.bars[Math.min(i, p.bars.length - 1)][0] + Math.max(0, i - p.bars.length + 1) * own, now = { t: barsNow(s, seen).at(-1)?.[0] || p.r.candle, p: p.r.p }, has = (k) => shown.some((x) => x.part === k), end = Math.max(now.t, at(p.i)) + step * 16, far = (v) => plain1(Math.abs(v / p.entry - 1));
  const draw = tradeDrawing({ plan: null, boxes: shown.flatMap((x) => x.boxes).map((q) => ({ ...q, from: at(q.a) - own / 2, to: at(q.b) + own / 2 })), look: { ...p.look, t: n ? at(shown.at(-1).part ? p.i : shown.at(-1).i) : p.look.t, name: "" }, notes: shown.map((x) => ({ n: x.n, t: at(x.i), v: x.v, side: x.side, tag: x.tag })), past: [], now, step });
  const zone = (v, good) => ({ from: at(p.i) + own, to: end, a: p.entry, b: v, good });
  if (has("entry")) draw.levels.push({ v: p.entry, text: `${f.way > 0 ? "Buy" : "Sell"} ${price(p.entry)}`, kind: "entry", under: f.way > 0 });
  if (has("stop")) { draw.levels.push({ v: p.stop, text: `Give up ${price(p.stop)}, ${far(p.stop)}`, kind: "bad" }); draw.zones.push(zone(p.stop, false)); }
  if (has("target")) { draw.levels.push({ v: p.target, text: `Take profit ${price(p.target)}, ${far(p.target)}`, kind: "good", under: f.way < 0 }); draw.zones.push(zone(p.target, true)); }
  return { list: [], words: [], from: Math.min(p.look.from, ...p.marks.map((m) => at(m.i))) - 4 * own, tell: (el) => paintSetupPlan(el, p), draw };
}
function paintSetupPlan(el, p) {
  const n = learnStep(p), story = setupStory(p), steps = setupLesson(p), last = steps.length, { f } = p, sign = JSON.stringify([n, guide.lang, story, p.rules, p.checks, steps.map((x) => x.text)]);
  if (el.dataset.said === sign) return;
  const act = el.contains(document.activeElement) && document.activeElement.dataset.act; el.dataset.said = sign; el.removeAttribute("role");
  const go = (k) => { Object.assign(learn, { s: p.s, key: f.key, n: k }); if (k) seeSetup(p, steps[k - 1]); refreshChart(); }, press = (name, text, k, off, look) => h("button", { type: "button", "data-act": name, class: look, disabled: off, onclick: () => go(k) }, text);
  const num = (k) => h("b", { class: "step-n" }, String(k)), line = (k, text) => h("p", { class: "step" }, num(k), h("span", {}, text)), part = (title, ...kids) => h("section", {}, h("h3", {}, title), kids), checks = (list) => h("ul", { class: "plan-checks" }, list.map(([ok, rule, value]) => h("li", {}, planTick(ok), h("span", {}, rule, value && h("span", { class: "num plan-value" }, value))))), prices = setupPrices(p), names = { entry: "Entry", stop: "Give up", target: "Take profit" }, base = p.marks.length;
  const lesson = n > 0 && h("div", { class: "plan-lesson" }, h("p", { class: "small muted" }, T(`Step ${n} of ${last}. `, `Step ${n} sa ${last}. `), steps[n - 1].part ? T("The prices", "Ang mga presyo") : T("The setup", "Ang setup")), h("p", { class: "plan-now", role: "status" }, num(n), h("span", {}, steps[n - 1].text)),
    h("div", { class: "plan-acts" }, press("back", T("Back", "Nakaraan"), n - 1, n === 1), press("next", T("Next", "Susunod"), n + 1, n === last, "main"), press("all", T("Show all", "Ipakita lahat"), 0)));
  el.replaceChildren(h("div", { class: "plan" }, h("div", { class: "plan-head" }, h("h2", {}, story.title), langButtons(refreshAll)),
    lesson || h("div", { class: "plan-acts" }, !tvLook() && press("start", T(`Teach me, step by step (${last} steps)`, `Turuan mo ako, step by step (${last} steps)`), 1, false, "main"), !tvLook() && h("button", { type: "button", "data-act": "save", onclick: (e) => saveSetup(p, e.currentTarget) }, T("Download this setup", "I-download ang setup na ito"))),
    !n && [part(T("Why this coin", "Bakit itong coin"), h("p", {}, story.why), h("p", {}, story.state)),
      part(T("Checklist: is it this setup?", "Checklist: ito ba talaga ang setup?"), checks(p.rules)),
      part(T("What the numbers on the chart mean", "Ano ang ibig sabihin ng mga numero sa chart"), p.marks.map((m, j) => line(j + 1, m.text))),
      p.checks.length > 0 && part(T("Checklist: would the app bid on it?", "Checklist: magbi-bid ba ang app dito?"), checks(p.checks.map((c, j) => [c[0], checkWords(c, j, f.way), ""])), h("p", {}, story.bid)),
      part(T("The prices, if you plot a trade on it", "Ang mga presyo, kung ipa-plot mo bilang trade"), h("div", { class: "plan-prices" }, prices.map(([k, v, text, sum], j) => h("div", {}, num(base + j + 1), h("span", { class: "plan-name" }, names[k], h("strong", { class: `num ${k === "stop" ? "down" : k === "target" ? "up" : ""}` }, price(v)), k !== "entry" && h("span", { class: "small muted" }, `${farOf(v, p.entry)} ${T("away", "ang layo")}`)), h("span", {}, text, h("span", { class: "num plan-value" }, sum))))), h("p", {}, story.ratio)),
      part(T("How good is it", "Gaano ito kaganda"), h("p", {}, story.test))],
    tuck("plan-plot", T("Plot it yourself", "Ikaw mismo ang mag-plot"), h("ol", { class: "plan-plot" }, [...setupSteps(f.id, f.way), ...prices.map(([k, , text, sum]) => `${names[k]}: ${text} ${sum}`)].map((x) => h("li", {}, x))), h("p", { class: "small muted" }, T("Your prices can differ a little from ours when your chart is from another exchange.", "Puwedeng magkaiba nang kaunti ang presyo mo kung ibang exchange ang chart mo."))),
    h("p", { class: "small muted" }, story.note)));
  if (act) (el.querySelector(`[data-act="${act}"]:not(:disabled)`) || el.querySelector(".plan-acts button:not(:disabled)"))?.focus({ preventScroll: true });
}
/* A step that is out of view comes into view. */
function seeSetup(p, step) {
  if (tvLook() || !kit.chart) return;
  const own = KIT_FRAMES[kit.frame], time = (i) => p.bars[Math.max(0, Math.min(i, p.bars.length - 1))][0], t = time(step.i);
  if (t < barsNow(p.s, kit.chart.frame)[0][0]) viewFrame(kit.frame); // This chart does not go back that far.
  const c = kit.chart.box.control, view = c.zoomed[0];
  if (!view || t < view[0] || t > view[1]) c.zoomed = [[Math.max(barsNow(p.s, kit.chart.frame)[0][0], time(Math.min(...p.marks.map((m) => m.i), p.i - 25) - 6)), p.bars.at(-1)[0] + 20 * own], null];
}
/* The setups of the open coin, to choose which one is explained. */
function setupChooser(s, redraw) {
  const r = guiding() && coinKit(s, kit.frame), list = r ? setupGroup(r) : [];
  if (!list.length) return "";
  const box = h("div", { class: "chips setup-chooser", role: "group", "aria-label": "Setup to explain" }), paint = () => { const now = learned(s)?.key || "bid"; box.replaceChildren(...[...list.map((f) => [f.key, `${wayMark(f.way)} ${setupName(f.id, f.way)}`]), ...(drawsSetups() ? [["bid", T("The app's bid", "Ang bid ng app")]] : [])].map(([k, name]) => h("button", { type: "button", "aria-pressed": String(k === now), "data-pick": k, onclick: () => { Object.assign(learn, { s, key: k, n: 0 }); redraw(); paint(); box.querySelector(`[data-pick="${k}"]`)?.focus({ preventScroll: true }); } }, name))); };
  paint();
  return h("div", { class: "setup-learn" }, h("span", { class: "small muted" }, "Explain this setup"), box);
}
/* The picture of one setup, made in this browser. */
async function saveSetup(p, press) {
  const story = setupStory(p);
  await savePicture(press, `Setup-${p.s}-${setupName(p.f.id, p.f.way).replace(/ /g, "-")}-${frameName(kit.frame)}`, () => drawPicture(story.title, (put, head) => {
    const list = (l) => l.forEach(([ok, rule, value]) => put(`${ok ? "✓" : "✗"} ${rule}${value ? `: ${value}` : ""}`));
    head(T("Why this coin", "Bakit itong coin")); put(story.why); put(story.state);
    head(T("Checklist: is it this setup?", "Checklist: ito ba talaga ang setup?")); list(p.rules);
    head(T("Numbers on the chart", "Mga numero sa chart")); setupLesson(p).forEach((x, j) => put(`${j + 1}. ${x.text}`)); put(story.ratio);
    if (p.checks.length) { head(T("Checklist: would the app bid on it?", "Checklist: magbi-bid ba ang app dito?")); list(p.checks.map((c, j) => [c[0], checkWords(c, j, p.f.way), ""])); put(story.bid); }
    head(T("How to plot it", "Paano ito i-plot")); setupSteps(p.f.id, p.f.way).forEach((x, j) => put(`${j + 1}. ${x}`));
    head(T("How good is it", "Gaano ito kaganda")); put(story.test);
    return story.note;
  }));
}

/* ---- The manual of the setups ---- */
const SETUP_COLORS = () => [["Thick line", T("The line or the average that the setup uses.", "Ang linya o average na ginagamit ng setup.")], ...COLORS_OF().slice(2, 6), ["Blue box", T("A Fair Value Gap, in the setup Sweep in FVG.", "Fair Value Gap, sa setup na Sweep in FVG.")]];
const SETUP_WORDS = () => [["EMA / MA", T("The average of the last closes. EMA 13 is fast, EMA 36 is in the middle, MA 200 is slow. Price over the MA 200 is an uptrend, under it a downtrend.", "Average ng mga huling close. Mabilis ang EMA 13, gitna ang EMA 36, mabagal ang MA 200. Uptrend kapag nasa itaas ng MA 200 ang presyo, downtrend kapag nasa ilalim.")], ["RSI", T("From 0 to 100. High means that the price rose fast lately, low means that it fell fast.", "Mula 0 hanggang 100. Mataas kapag mabilis ang pagtaas ng presyo kamakailan, mababa kapag mabilis ang pagbaba.")], ["Swing high / low", T("A candle that stands out from those on both sides. The market turned there.", "Candle na nakalampas sa mga katabi sa magkabilang gilid. Doon bumaliktad ang market.")], ...BASICS().slice(2, 4), ["Confirmed", T("The candle has closed, so the setup is certain.", "Sarado na ang candle, kaya sigurado na ang setup.")], ["Forming", T("The candle is still open. The setup can disappear.", "Bukas pa ang candle. Puwede pang mawala ang setup.")], ["Weakening", T("It was there when the candle closed, but the price now no longer fits.", "Nandoon ito nang magsara ang candle, pero hindi na tugma ang presyo ngayon.")]];
const SETUP_HOW = () => [T("The app checks every coin of the list on every candle of your timeframe.", "Tinitingnan ng app ang bawat coin sa listahan, sa bawat candle ng timeframe mo."), T("The coin needs more than 200 candles, for the MA 200.", "Kailangan ng coin ng higit 200 candle, para sa MA 200."), T("Each setup has its own checklist. All of its rules must pass on the same candle.", "May sariling checklist ang bawat setup. Dapat pasado ang lahat ng rule sa iisang candle."), T("A setup only says that the shape is there. It does not say that the price will follow.", "Sinasabi lang ng setup na nandoon ang hugis. Hindi nito sinasabing susunod ang presyo."), T("For a bid, the app also needs four checks: the side of the MA 200, Bitcoin on the same side, 3 indicators ahead, and a price that has not run away.", "Para mag-bid, kailangan din ng app ng apat na check: panig ng MA 200, Bitcoin sa parehong panig, lamang ng 3 ang indicator, at hindi pa malayo ang tinakbo ng presyo.")];
/* The newest finished win and loss of the app from this setup, with what the numbers mean. */
function setupExamples(id) {
  const frame = kit.frame, l = kitCoins().flatMap((s) => { const m = setupBids(s, frame); return (m?.list || []).filter((b) => b.end !== undefined && !b.miss && b.ids.includes(id) && b.i !== undefined && barsNow(s, frame)[b.i]?.[0] === b.t).map((b) => ({ s, b, m })); }).sort((a, b) => b.b.end - a.b.end);
  return [l.find((x) => x.b.made > 0), l.find((x) => x.b.made <= 0)].filter(Boolean);
}
function exampleView(id, { s, b, m }) {
  const frame = kit.frame, bars = barsNow(s, frame), marks = setupMarks(id, b.way, m.x[b.way], b.i), look = setupLook(s, frame, m.x, b.way, id, b.i, bars);
  return h("figure", { class: "example" }, h("figcaption", {}, h("strong", { class: b.made > 0 ? "up" : "down" }, `${b.made > 0 ? T("A win", "Panalo") : T("A loss", "Talo")} ${share(b.made)}`), ` ${s} ${wayName(b.way)}, ${when(b.end, { month: "short", day: "numeric" })}`), miniChart({ s, frame, way: b.way, entry: b.entry, target: b.target, stop: b.stop0 ?? b.stop, exit: b.exit, made: b.made, state: "Ended", bid: b }, { ...look, name: "", from: Math.min(look.from, ...marks.map((x) => bars[x.i][0])) }, marks.map((x, n) => ({ n: n + 1, t: bars[x.i][0], v: x.v, side: x.side }))), h("ol", { class: "plan-plot" }, marks.map((x) => h("li", {}, x.text))));
}
function setupManualParts(id, frame) {
  const way = kit.way || 1, k = wayWords(way), other = T(`Written for a ${k.dir}. For a ${k.up ? "short" : "long"}, turn everything upside down.`, `Nakasulat ito para sa ${k.dir}. Sa ${k.up ? "short" : "long"}, baligtarin ang lahat.`);
  return [h("p", {}, setupIdea(id, way)), h("p", { class: "small muted" }, other), h("h4", {}, "Checklist"), h("ul", { class: "plan-checks" }, setupRules(id, way).map(([, rule]) => h("li", {}, h("span", {}, "•"), h("span", {}, rule)))), h("h4", {}, T("How to plot it", "Paano ito i-plot")), h("ol", { class: "plan-plot" }, [...setupSteps(id, way), T(`Entry: 0.1 ATR better than the close. Give up: ${exitNow().risk} ATR from the entry. Take profit: ${exitNow().reach} ATR from the entry.`, `Entry: 0.1 ATR na mas maganda kaysa sa close. Give up: ${exitNow().risk} ATR mula sa entry. Take profit: ${exitNow().reach} ATR mula sa entry.`), T("Last check: go through the checklist one by one. If one rule fails, it is not this setup.", "Huling check: isa-isahin ang checklist. Kapag may isang bumagsak, hindi ito ang setup.")].map((x) => h("li", {}, x))), h("h4", {}, T("How it did", "Ang resulta nito")), ...[1, -1].map((w) => h("p", {}, h("strong", {}, `${setupName(id, w)}, ${wayName(w)}: `), setupResult(frame, id, w)))];
}
function setupManual() {
  const body = h("div", { class: "manual" }), box = sect("setup-manual", "Learn the setups", body);
  box.addEventListener("toggle", () => paintSetupManual());
  kit.el.setupManual = { box, body, sign: "" };
  return box;
}
function paintSetupManual() {
  const m = kit.el.setupManual;
  if (!m || !m.box.open) return;
  const sign = JSON.stringify([guide.lang, kit.frame, kit.way, kit.exit]);
  if (m.sign === sign) return; // It does not change under the hands of the reader.
  m.sign = sign;
  const one = (id) => { const el = h("div", { class: "examples" }), fill = () => { if (!d.open || el.childElementCount) return; const l = setupExamples(id); el.replaceChildren(...(l.length ? l.map((x) => exampleView(id, x)) : [h("p", { class: "small muted" }, T("No finished example on this timeframe lately.", "Walang tapos na halimbawa sa timeframe na ito kamakailan."))])); }, d = tuck(`setup-${id}`, SETUPS[id][4] ? `${SETUPS[id][0]}, ${SETUPS[id][4].toLowerCase()}` : SETUPS[id][0], setupManualParts(id, kit.frame), h("h4", {}, T("Real examples of the app", "Totoong halimbawa ng app")), el); d.addEventListener("toggle", fill); fill(); return d; };
  m.body.replaceChildren(h("div", { class: "plan-head" }, h("p", {}, T("Learn the setups here. Then open a coin below and press “Teach me, step by step”.", "Pag-aralan dito ang mga setup. Saka magbukas ng coin sa ibaba at pindutin ang “Turuan mo ako, step by step”.")), langButtons(refreshAll)),
    h("p", {}, h("a", { class: "more manual-file", href: `manual/setups-${guide.lang}.pdf`, download: `Setups-manual-${guide.lang === "tl" ? "Tagalog" : "English"}.pdf` }, T("Download the manual (PDF)", "I-download ang manual (PDF)"))),
    h("h3", {}, T("How the app finds a setup", "Paano nakikita ng app ang setup")), h("ol", { class: "plan-plot" }, SETUP_HOW().map((x) => h("li", {}, x))), h("h3", {}, T("How to read the chart", "Paano basahin ang chart")), pairs(SETUP_COLORS()), h("h3", {}, T("Words to know", "Mga salitang dapat alam")), pairs(SETUP_WORDS()),
    ...Object.entries(SETUP_KINDS).flatMap(([kind, name]) => [h("h3", {}, name), ...Object.keys(SETUPS).filter((id) => SETUPS[id][3] === kind).map(one)]),
    h("p", { class: "small muted" }, T("For learning. Most setups did not pass our tests. Only the ones marked as a signal in Setup bids did.", "Pang-aral. Karamihan sa mga setup ay hindi pumasa sa tests natin. Ang mga may markang signal lang sa Setup bids ang pumasa.")));
}
