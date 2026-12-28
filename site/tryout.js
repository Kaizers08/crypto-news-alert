"use strict";
/* ---- Try-out ---- Setups that won often in our training but are not proven yet. They have their own tab, and never become a signal.
   Trained on 8h candles with the Take half early exit, on the large coins, after fees and funding. Each: [bids, share that won, average], first the period to September 2024, then the later one. */
const TRY_FRAME = "8h", TRY_OUTS = { "tbreak-1": [[269, 0.784, 0.0182], [229, 0.716, 0.0066]], "coil-1": [[110, 0.818, 0.0221], [96, 0.75, 0.0114]] };
const trying = () => kit.view === "tryout", bidDesk = () => trying() || kit.view === "setupbids";
/* In the tab only these setups may bid, and only in the direction that was trained. */
const mayBid = (id, way) => !trying() || Boolean(TRY_OUTS[`${id}${way}`]);
/* The tab has a fixed timeframe and exit. The choices of the other pages are put away, and come back after it. */
function tryChoices(v) {
  if (kit.before) { Object.assign(kit, kit.before); kit.before = null; }
  const play = Boolean(PLAY_TABS[v]); // Range play and RektProof keep their own timeframe.
  if (v !== "tryout" && !play) return;
  const { frame, chartFrame, exit, proof, bidPicks, off, group } = kit;
  kit.before = { frame, chartFrame, exit, proof, bidPicks, off, group };
  if (play) { kit.before.on = kit.on; kit.on = []; kit.frame = kit.chartFrame = kit.playFrame; kit.group = plays.open = ""; return; }
  Object.assign(kit, { frame: TRY_FRAME, chartFrame: TRY_FRAME, exit: "half", proof: "all", bidPicks: [], off: kit.off.filter((id) => !TRY_OUTS[`${id}-1`]), group: "" });
}
function tryPanel(live, loading) {
  const on = live.filter((b) => b.state === "Working").length, wait = live.length - on;
  return h("section", { class: "panel" }, h("p", { class: "leader" }, `${on} working and ${wait} waiting on ${TRY_FRAME} now`),
    h("p", { class: "note" }, "Not proven yet. Do not follow these with real money."),
    h("p", {}, `In training they won 72% to 82%, and made +0.66% to +2.21% each after fees. That can still be luck.${loading ? " Still checking more coins…" : ""}`),
    tuck("try-help", "How each bid ends", h("p", { class: "small muted" }, `How each bid ends: take profit on half at 1 ATR. When that ${TRY_FRAME} candle closes, the give up price moves to the entry, and the rest goes for 3 ATR. Only the ${SETUP_COINS.size} large coins are checked. Finished bids are under History.`)));
}
