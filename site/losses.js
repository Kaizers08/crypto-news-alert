"use strict";
/* ---- Loss review ---- Why did a bid lose? The answer is read from the candles, the same way for every bid, and wins are read too, because a thing that wins have just as often is not the reason.
   It describes what happened. It never changes a rule by itself. tools/nightly.mjs uses the same code. */
const LOSS_KINDS = ["market", "near", "shaken", "start", "half", "time"], LOSS_SIGNS = ["btcside", "trend", "btcmove", "tight", "wild", "crowd"];
const LOSS_AFTER = 24, LOSS_CROWD = 5; // Candles to look at after the stop. Other bids of the same kind in the 24 hours before.
const lossLines = new WeakMap();
/* ATR 14 and MA 200 of candles [time, high, low, close, open]. The last candle can still move, so it is not kept. */
function lossSeries(bars) {
  const sign = `${bars.length}|${bars[0][0]}`, old = lossLines.get(bars);
  if (old?.sign === sign) return old;
  const n = bars.length, atr = new Float64Array(n), ma = new Float64Array(n), at = new Map();
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const [t, h, l, c] = bars[i], p = i ? bars[i - 1][3] : c;
    at.set(t, i); sum += c - (i >= 200 ? bars[i - 200][3] : 0); ma[i] = i >= 199 ? sum / 200 : NaN;
    atr[i] = i ? atr[i - 1] + (Math.max(h, p) - Math.min(l, p) - atr[i - 1]) / Math.min(i, 14) : h - l;
  }
  const out = { sign, atr, ma, at };
  lossLines.set(bars, out);
  return out;
}
/* x: { way, entry, stop, target, t (its signal), from (the candle that filled it), to (the candle that ended it), how, made, close (it entered at the close of from) }. lead: the candles of Bitcoin, or null for Bitcoin itself. near: how many bids of the same kind came in the 24 hours before.
   signs were known before the entry: true, false, or null when they cannot be worked out. */
function readLoss(x, bars, lead, near = null) {
  const v = lossSeries(bars), a = v.at.get(x.from), z = v.at.get(x.to), g = v.at.get(x.t);
  if (a === undefined || z === undefined || g === undefined) return null;
  const { way } = x, good = (b) => way * (b[way > 0 ? 1 : 2] - x.entry) / (way * (x.target - x.entry));
  /* Inside the first and the last candle nobody knows what came first, so those are left out. */
  let best = 0, after = 0;
  for (let i = a + 1; i < (x.how === "stop" ? z : z + 1); i++) best = Math.max(best, good(bars[i]));
  if (x.how === "stop") for (let i = z + 1; i < bars.length && i <= z + LOSS_AFTER && !after; i++) if (good(bars[i]) >= 1) after = i - z;
  const out = { best: Math.min(1, best), after, candles: z - a, size: Math.abs(x.entry - x.stop) / v.atr[g], btc: null, signs: { btcside: null, trend: v.ma[g] ? way * (bars[g][3] - v.ma[g]) < 0 : null, btcmove: null, tight: Math.abs(x.entry - x.stop) < v.atr[g], wild: null, crowd: near === null ? null : near >= LOSS_CROWD } };
  if (g >= 114) { let sum = 0; for (let i = g - 99; i <= g; i++) sum += v.atr[i] / bars[i][3]; out.signs.wild = v.atr[g] / bars[g][3] > 1.5 * sum / 100; }
  let against = false;
  if (lead) {
    const b = lossSeries(lead), i = b.at.get(x.from), j = b.at.get(x.to), k = b.at.get(x.t);
    if (i > 0 && j !== undefined) { const start = x.close ? lead[i][3] : lead[i - 1][3]; out.btc = lead[j][3] / start - 1; against = way * (lead[j][3] - start) < -b.atr[i]; }
    if (k >= 6) { out.signs.btcmove = way * (lead[k][3] - lead[k - 6][3]) < -b.atr[k]; if (b.ma[k]) out.signs.btcside = way * (lead[k][3] - b.ma[k]) < 0; }
  }
  out.against = against;
  out.kind = x.made > 0 ? "win" : x.how !== "stop" ? "time" : against ? "market" : best >= 0.7 ? "near" : after ? "shaken" : best < 0.25 ? "start" : "half";
  return out;
}
/* The bids of the list in one form, whichever page they come from. */
const lossBid = (b) => ({ way: b.way, entry: b.entry, stop: b.stop0 ?? b.stop, target: b.target, t: b.t, from: b.bought || b.at, to: b.endT, how: b.how, made: b.made, close: b.close });

/* ---- In words ---- RektProof can speak Tagalog. The other pages are in English. */
const lossSay = (en, tl) => (kit.view === "rektproof" ? T(en, tl) : en);
const lossRead = (b, s, frame) => { const x = b.bid || b; return x.made === undefined || !x.endT ? null : readLoss(lossBid(x), barsNow(s, frame), s === "BTC" ? null : barsNow("BTC", frame)); };
const LOSS_NAMES = { market: "Bitcoin turned against it", near: "Almost won, then turned", shaken: "Stopped first, then reached take profit", start: "Wrong from the start", half: "Turned halfway", time: "Closed before it reached a price" };
/* Why this bid lost. Empty for a win, and when the candles are not there. */
function lossWords(b, s, frame) {
  const r = lossRead(b, s, frame);
  if (!r || r.kind === "win") return [];
  const way = (b.bid || b).way, far = whole(r.best), n = r.after, why = {
    market: () => lossSay(`Bitcoin ${r.btc > 0 ? "rose" : "fell"} ${plain1(Math.abs(r.btc))} while this ${wayName(way)} was open, more than one usual candle. Most coins move with it.`, `${r.btc > 0 ? "Tumaas" : "Bumaba"} ng ${plain1(Math.abs(r.btc))} ang Bitcoin habang bukas ang ${wayName(way)} na ito, higit sa karaniwang candle. Sumasabay rito ang karamihan ng coin.`),
    near: () => lossSay(`It came ${far} of the way to take profit, then turned back.`, `Umabot ito sa ${far} ng layo papuntang take profit, saka bumalik.`),
    shaken: () => lossSay(`The idea was right, but give up was hit first. The price reached take profit ${n} candle${n === 1 ? "" : "s"} later.`, `Tama ang direksyon, pero naunang tinamaan ang give up. Naabot ang take profit makalipas ang ${n} candle.`),
    start: () => lossSay(`It went wrong from the start. At best it came ${far} of the way to take profit, and Bitcoin was not the reason.`, `Mali na ito sa simula pa lang. Hanggang ${far} lang ng layo papuntang take profit ang naabot, at hindi Bitcoin ang dahilan.`),
    half: () => lossSay(`It came ${far} of the way to take profit, then turned. Bitcoin was not the reason.`, `Umabot ito sa ${far} ng layo papuntang take profit, saka bumaliktad. Hindi Bitcoin ang dahilan.`),
    time: () => lossSay("It closed before the price reached take profit or give up.", "Nagsara ito bago maabot ang take profit o give up."),
  }[r.kind]();
  const signs = { btcside: lossSay("Bitcoin was on the wrong side of its MA 200", "nasa maling panig ng MA 200 ang Bitcoin"), trend: lossSay("the coin was on the wrong side of its MA 200", "nasa maling panig ng MA 200 ang coin"), btcmove: lossSay("Bitcoin was already moving against it", "gumagalaw na pakontra ang Bitcoin"), tight: lossSay("give up was closer than one usual candle", "mas malapit sa isang karaniwang candle ang give up"), wild: lossSay("the candles were much larger than usual", "mas malaki kaysa karaniwan ang mga candle") }, seen = Object.keys(signs).filter((k) => r.signs[k]).map((k) => signs[k]);
  return [`${lossSay("Why it lost:", "Bakit natalo:")} ${why}${r.kind === "market" && n ? lossSay(` The price still reached take profit ${n} candle${n === 1 ? "" : "s"} after give up.`, ` Naabot pa rin ang take profit ${n} candle matapos ang give up.`) : ""}`, seen.length ? `${lossSay("Already true before the entry:", "Totoo na bago pumasok:")} ${seen.join(lossSay("; ", "; "))}. ${lossSay("Winning bids had this too, so it is a warning, not a rule.", "Mayroon din nito ang mga nanalong bid, kaya babala ito at hindi rule.")}` : lossSay("We found no warning sign before the entry.", "Wala kaming nakitang babala bago pumasok.")];
}
/* All the finished bids of a list together. l: bids, as the page keeps them. */
function lossSum(l, frame) {
  const count = Object.fromEntries(LOSS_KINDS.map((k) => [k, 0])), out = { count, lost: 0, won: 0, lostBtc: 0, wonBtc: 0 };
  for (const b of l) { const r = lossRead(b, b.s, frame); if (!r) continue; const win = r.kind === "win"; out[win ? "won" : "lost"]++; if (!win) count[r.kind]++; if (r.against) out[win ? "wonBtc" : "lostBtc"]++; }
  return out;
}
const lossTable = (count, lost) => h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Reason", "Losses", "Share"].map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, LOSS_KINDS.filter((k) => count[k]).sort((a, b) => count[b] - count[a]).map((k) => h("tr", {}, h("td", {}, LOSS_NAMES[k]), h("td", {}, count[k]), h("td", {}, whole(count[k] / lost)))))));
const lossBtc = (x) => `Bitcoin moved clearly against ${whole(x.lostBtc / x.lost)} of the losses${x.won ? ` and ${whole(x.wonBtc / x.won)} of the wins` : ""}.`;
function lossPanel(l, frame) {
  const x = lossSum(l, frame);
  return x.lost > 0 && tuck("loss-review", `Why ${x.lost === 1 ? "it" : "they"} lost (${x.lost})`, lossTable(x.count, x.lost), h("p", {}, lossBtc(x)), h("p", { class: "small muted" }, "Each loss has one main reason, read from its candles. Open a bid to see its own. A turn of Bitcoin is not known before the entry. We looked at six warning signs in our long tests, and none was clear in both periods, so no rule changed. Nothing here changes a rule by itself."));
}
