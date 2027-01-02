"use strict";
/* ---- TOTAL3 ---- The value of all coins except Bitcoin and Ethereum, as candles the app can read, with a choice of strategies on it.
   TradingView has this chart but does not let apps read it. So ours is made from the live prices of the 25 largest altcoins on Binance times their coin counts, plus the stablecoins.
   Against the real daily TOTAL3 of CoinMarketCap, the daily moves matched 0.997 in the last 90 days and 0.993 in the last year (1 is a perfect match).
   All values are in billions of dollars. */
const TOTAL = "TOTAL3", TOTAL_COINS = 25, TOTAL_BARS = 1000, TOTAL_FROM = Date.UTC(2021, 0, 1) / 1000, TOTAL_TV = "CRYPTOCAP:TOTAL3";
/* CoinGecko counts more small coins than TradingView, so its level is higher. Compared on January 2, 2027: 588.5 on TradingView, 638.2 from CoinGecko. */
const TOTAL_LEVEL = 588.5 / 638.2;
/* All stablecoins at the start of each quarter from 2018, in billions of dollars (DefiLlama). Only the change over time is used. */
const STABLES = [0, 0.1, 0.1, 0, 0.4, 0.6, 1.8, 3, 4.2, 5.5, 11.4, 19.2, 27.4, 63.8, 110.1, 127.1, 161.9, 186.6, 152.7, 148.2, 137.3, 131.2, 127.4, 124.4, 130.1, 150.1, 160.3, 171.4, 201.9, 230.4, 247.3, 293, 301.6, 306.3, 299.9, 302.3, 278.1];
function stablesAt(t) {
  const d = new Date(t * 1000), q = Math.max(0, (d.getUTCFullYear() - 2018) * 4 + (d.getUTCMonth() + (d.getUTCDate() - 1) / 31) / 3), i = Math.floor(q), last = STABLES.length - 1;
  return (i >= last ? STABLES[last] : STABLES[i] + (STABLES[i + 1] - STABLES[i]) * (q - i)) / STABLES[last];
}
/* The coins do not reach their high at the same moment, so the sum of the highs is too high. This much of each wick is kept, measured against 1m candles. */
const totalWick = (size) => (size < 900 ? 0.45 : size < 3600 ? 0.55 : size < 86400 ? 0.66 : 0.7);
/* series: [units, candles] of each coin, a candle is [time, high, low, close, open]. k: what one dollar of these coins stands for. stable: stablecoins now, in dollars.
   Going back, a coin that was not listed yet is taken to have moved like the others. */
function totalBars(series, k, stable, size) {
  const times = [...new Set(series.flatMap(([, rows]) => rows.map((r) => r[0])))].sort((a, b) => a - b), at = new Map(times.map((t, i) => [t, i])), wick = totalWick(size), out = [];
  const coins = series.filter(([, rows]) => rows.length).map(([u, rows]) => { const v = new Array(times.length), first = at.get(rows[0][0]); for (const r of rows) v[at.get(r[0])] = r; for (let i = first + 1; i < v.length; i++) if (!v[i]) { const c = v[i - 1][3]; v[i] = [times[i], c, c, c, c]; } return { u, v, first }; });
  const sum = (i, n, set) => set.reduce((t, c) => t + c.u * c.v[i][n], 0);
  for (let i = times.length - 1, scale = k, later = null; i >= 0; i--) {
    const set = coins.filter((c) => c.first <= i);
    if (times[i] < TOTAL_FROM || set.length < 4) break;
    if (later && later.length !== set.length) scale *= sum(i + 1, 4, later) / sum(i + 1, 4, set);
    later = set;
    const base = stable * stablesAt(times[i]), v = (n) => (base + scale * sum(i, n, set)) / 1e9, c = v(3), o = v(4), top = Math.max(c, o), low = Math.min(c, o);
    out.push([times[i], top + wick * (v(1) - top), low - wick * (low - v(2)), c, o]);
  }
  return out.reverse();
}

/* ---- The strategies ---- Each one is a group of rules that the app already has. */
const TOTAL_GROUPS = {
  lines: ["Trendlines", ["tline", "tbreak", "channel"], "Bounces from a trendline, breaks of it, and channels."],
  levels: ["Support and resistance", ["level", "retest"], "Bounces from a support or resistance, and a break with a retest."],
  averages: ["Moving averages", ["bounce", "ema13", "ema20", "ema50", "ma200", "supertrend", "pullback"], "Bounces from the EMA 13, 20, 36 and 50, the MA 200 and the Supertrend."],
  momentum: ["Breakout and momentum", ["breakout", "momentum", "sweep", "fvg", "divergence", "reversal"], "Breakouts, strong closes, sweeps, RSI divergence and reversals."],
  patterns: ["Chart patterns", ["box", "triangle", "coil", "wedge", "flag", "pennant", "double", "shoulders"], "Triangles, wedges, flags, double bottoms, and head and shoulders."],
  range: ["Range play", [], "A range is swept, fails to break, and comes back."],
  rekt: ["RektProof", [], "The nine setups of the RektProof tab: order blocks, gaps, sweeps and the Monday range."],
};
const TOTAL_EXIT = { stop: 1.5, target: 3, hold: 48 }; // ATR, ATR and candles. For the setups, which have no exit of their own.
/* The lines and the setups of every closed candle. Worked out once for each new candle. */
const totalRead = { key: "", x: null, names: null };
const totalDone = (bars) => bars.length - (Date.now() / 1000 < closeOf(kit.frame, bars.at(-1)[0]) ? 2 : 1);
function totalLines(bars, done) {
  const b = bars[done], key = [bars.length, done, bars[0][0], bars[0][3], ...b].join();
  if (totalRead.key !== key) {
    const x = kitLines(bars.slice(0, done + 1)), names = {};
    for (const way of [1, -1]) { names[way] = []; for (let i = 205; i <= done; i++) names[way][i] = setupsAt(x[way], i); }
    Object.assign(totalRead, { key, x, names });
  }
  return totalRead;
}
/* A setup counts on the first candle that has it. The entry is the close of that candle. */
const findSetups = (group) => (v, put) => {
  const names = totalLines(v.bars, v.done).names[v.way];
  for (let i = 206; i <= v.done; i++) {
    const id = TOTAL_GROUPS[group][1].find((k) => names[i].includes(k) && !names[i - 1].includes(k)), a = v.atr[i];
    if (id && a > 0) put(group, { sig: i, j: i, close: true, entry: v.c[i], stop: v.c[i] - TOTAL_EXIT.stop * a, target: v.c[i] + TOTAL_EXIT.target * a, hold: TOTAL_EXIT.hold, look: { sub: id, i } });
  }
};
const inGroup = (group, find) => (v, put) => find(v, (sub, x) => put(group, { ...x, look: { ...x.look, sub } }));
const totalSub = (id, way) => RANGE_TAB.setups[id]?.name || REKT_TAB.setups[id]?.name || setupName(id, way);
/* This page is in English, also when the lessons are in Tagalog. */
function inEnglish(make) { const was = guide.lang; guide.lang = "en"; try { return make(); } finally { guide.lang = was; } }
function drawTotal(k, t) {
  const { b } = t, own = RANGE_TAB.setups[k.sub] || REKT_TAB.setups[k.sub], intro = `${playTab().setups[b.id].name}: ${totalSub(k.sub, b.way)}. ${own ? `Why: ${b.way > 0 ? own.why : own.short}` : SETUPS[k.sub][b.way > 0 ? 1 : 2]}`;
  if (own) return { ...own.draw(k, { ...t, b: { ...b, id: k.sub } }), intro };
  const bars = kit.data.get(`${kit.frame}|${b.s}`).bars, { x } = totalLines(bars, totalDone(bars)), marks = inEnglish(() => setupMarks(k.sub, b.way, x[b.way], k.i));
  return { intro, boxes: marks.flatMap((m) => m.boxes || []), lines: [], paths: setupLook(b.s, kit.frame, x, b.way, k.sub, k.i, bars).lines, steps: marks.map(({ i, v, side, tag, text }) => ({ i, v, side, tag, text })) };
}
const TOTAL_TAB = { finders: [...["lines", "levels", "averages", "momentum", "patterns"].map(findSetups), inGroup("range", findRanges), ...REKT_FINDERS.map((f) => inGroup("rekt", f))],
  setups: Object.fromEntries(Object.entries(TOTAL_GROUPS).map(([id, [name, , about]]) => [id, { name, why: about, short: about, draw: drawTotal }])) };

/* What our test said about TOTAL3, like PLAY_TESTS: [signals, share that won, average] until August 2024, then after it. Made from 15m candles of the 25 coins since January 2022. */
const TOTAL_TESTS = {
  "15m": { lines: [[3083, 0.329, -0.002], [2641, 0.344, -0.0018]], levels: [[6094, 0.338, -0.0019], [5126, 0.337, -0.0019]], averages: [[3981, 0.341, -0.0019], [3574, 0.35, -0.0018]], momentum: [[8631, 0.345, -0.0019], [7781, 0.343, -0.0019]], patterns: [[2142, 0.333, -0.0019], [1907, 0.339, -0.0019]], range: [[151, 0.351, -0.0037], [130, 0.369, -0.0024]], rekt: [[3894, 0.267, -0.0029], [3491, 0.286, -0.0026]], all2: [[8325, 0.335, -0.002], [7380, 0.34, -0.0019]], all3: [[5688, 0.334, -0.002], [4946, 0.337, -0.002]], all4: [[3008, 0.331, -0.002], [2509, 0.356, -0.0017]] },
  "30m": { lines: [[1557, 0.326, -0.0022], [1368, 0.349, -0.0018]], levels: [[3008, 0.336, -0.002], [2613, 0.336, -0.002]], averages: [[2062, 0.354, -0.0018], [1824, 0.348, -0.0018]], momentum: [[4362, 0.354, -0.0017], [3995, 0.345, -0.0019]], patterns: [[1057, 0.355, -0.0017], [902, 0.344, -0.0019]], range: [[81, 0.407, -0.004], [69, 0.435, -0.0027]], rekt: [[2184, 0.266, -0.0029], [1957, 0.277, -0.0026]], all2: [[4301, 0.342, -0.002], [3770, 0.341, -0.0019]], all3: [[2832, 0.343, -0.0019], [2541, 0.341, -0.002]], all4: [[1634, 0.338, -0.0019], [1336, 0.344, -0.0018]] },
  "45m": { lines: [[1008, 0.345, -0.0021], [916, 0.34, -0.0021]], levels: [[1917, 0.348, -0.0017], [1763, 0.34, -0.0019]], averages: [[1337, 0.353, -0.0017], [1246, 0.349, -0.0018]], momentum: [[2960, 0.356, -0.0016], [2704, 0.347, -0.002]], patterns: [[679, 0.367, -0.0014], [618, 0.371, -0.0012]], range: [[52, 0.481, -0.0025], [41, 0.366, -0.004]], rekt: [[1532, 0.277, -0.0027], [1421, 0.281, -0.0024]], all2: [[2779, 0.356, -0.0017], [2542, 0.347, -0.0019]], all3: [[1960, 0.351, -0.0017], [1784, 0.35, -0.0018]], all4: [[1074, 0.347, -0.002], [937, 0.352, -0.0016]] },
  "1h": { lines: [[789, 0.336, -0.0023], [698, 0.345, -0.002]], levels: [[1511, 0.34, -0.0022], [1371, 0.343, -0.002]], averages: [[999, 0.353, -0.0018], [883, 0.333, -0.0023]], momentum: [[2149, 0.342, -0.0017], [1980, 0.357, -0.0016]], patterns: [[479, 0.372, -0.0012], [440, 0.366, -0.0017]], range: [[45, 0.422, -0.0057], [40, 0.45, -0.0032]], rekt: [[1182, 0.286, -0.0021], [1011, 0.288, -0.0023]], all2: [[2040, 0.339, -0.0019], [1911, 0.348, -0.0018]], all3: [[1453, 0.351, -0.0015], [1303, 0.349, -0.0017]], all4: [[837, 0.35, -0.0021], [746, 0.358, -0.0017]] },
  "2h": { lines: [[393, 0.346, -0.0021], [357, 0.37, -0.0008]], levels: [[741, 0.332, -0.0026], [652, 0.339, -0.002]], averages: [[521, 0.378, -0.001], [431, 0.339, -0.0016]], momentum: [[1051, 0.353, -0.0015], [967, 0.374, -0.0012]], patterns: [[225, 0.387, -0.0007], [197, 0.381, -0.0004]], range: [[22, 0.455, -0.0033], [10, 0.7, 0.0134]], rekt: [[620, 0.298, -0.0022], [564, 0.285, -0.002]], all2: [[1032, 0.351, -0.0014], [920, 0.346, -0.0017]], all3: [[708, 0.363, -0.0017], [694, 0.347, -0.0014]], all4: [[452, 0.356, -0.002], [348, 0.374, -0.0005]] },
  "3h": { lines: [[270, 0.348, -0.0025], [235, 0.383, -0.0007]], levels: [[444, 0.336, -0.0027], [423, 0.338, -0.0019]], averages: [[318, 0.355, -0.0018], [299, 0.351, -0.0012]], momentum: [[700, 0.34, -0.0021], [644, 0.371, -0.0005]], patterns: [[168, 0.375, -0.0024], [138, 0.442, 0.0028]], range: [[10, 0.7, 0.0092], [12, 0.667, 0.0131]], rekt: [[474, 0.302, -0.0017], [386, 0.29, -0.0031]], all2: [[665, 0.334, -0.0019], [620, 0.366, -0.0001]], all3: [[476, 0.37, -0.0012], [433, 0.372, -0.0001]], all4: [[261, 0.318, -0.0028], [240, 0.4, 0.0002]] },
  "4h": { lines: [[195, 0.359, -0.001], [178, 0.36, -0.0009]], levels: [[340, 0.326, -0.0022], [311, 0.331, -0.0021]], averages: [[242, 0.368, -0.0008], [210, 0.329, -0.0021]], momentum: [[541, 0.36, -0.001], [465, 0.368, -0.0013]], patterns: [[123, 0.341, -0.0032], [101, 0.396, 0.0019]], range: [[8, 0.5, 0.0176], [8, 0.625, 0.0114]], rekt: [[318, 0.321, -0.0005], [328, 0.302, -0.002]], all2: [[519, 0.36, -0.0007], [468, 0.348, -0.0012]], all3: [[386, 0.352, -0.0006], [326, 0.356, -0.0011]], all4: [[222, 0.315, -0.0033], [171, 0.351, -0.0014]] },
  "8h": { lines: [[97, 0.392, 0.002], [90, 0.322, -0.0006]], levels: [[164, 0.378, 0.0006], [152, 0.375, -0.0009]], averages: [[99, 0.414, 0.0039], [99, 0.404, 0.0012]], momentum: [[256, 0.371, -0.0001], [240, 0.354, -0.0004]], patterns: [[67, 0.403, 0.0021], [61, 0.311, -0.0019]], range: [[3, 0.667, 0.0069], [6, 0.333, -0.0149]], rekt: [[182, 0.302, -0.0024], [173, 0.353, 0.0006]], all2: [[245, 0.38, 0.0001], [238, 0.361, -0.0009]], all3: [[181, 0.387, 0.0008], [154, 0.37, 0.001]], all4: [[102, 0.363, 0.0025], [92, 0.359, 0.0018]] },
  "1d": { lines: [[31, 0.258, -0.015], [21, 0.476, 0.0181]], levels: [[46, 0.304, -0.0073], [50, 0.42, -0.0008]], averages: [[33, 0.273, -0.0153], [33, 0.394, 0.0027]], momentum: [[67, 0.373, 0.0013], [77, 0.39, 0.0036]], patterns: [[17, 0.353, -0.0042], [22, 0.273, -0.0113]], range: [[2, 0, -0.1214], [2, 0.5, -0.0294]], rekt: [[69, 0.304, -0.0045], [75, 0.307, -0.0066]], all2: [[76, 0.329, -0.011], [79, 0.405, 0.0061]], all3: [[56, 0.357, 0.003], [56, 0.375, -0.0011]], all4: [[27, 0.259, -0.0134], [37, 0.297, -0.0097]] },
};

/* ---- Bitcoin ---- The BTC.D tab has the same page for Bitcoin. Only the candles, the texts and the tests are different. */
/* Made like TOTAL_TESTS, from the 15m candles of BTC on Binance. */
const BTC_TESTS = {
  "15m": { lines: [[3429, 0.323, -0.0021], [2766, 0.326, -0.002]], levels: [[6691, 0.324, -0.0021], [5562, 0.318, -0.0022]], averages: [[4111, 0.329, -0.0021], [3716, 0.336, -0.002]], momentum: [[8877, 0.334, -0.0019], [7943, 0.328, -0.0021]], patterns: [[1993, 0.315, -0.0022], [1705, 0.325, -0.0021]], range: [[129, 0.558, -0.0018], [145, 0.414, -0.003]], rekt: [[3797, 0.288, -0.0026], [3505, 0.297, -0.0023]], all2: [[8367, 0.329, -0.0021], [7410, 0.329, -0.0021]], all3: [[5916, 0.329, -0.002], [5004, 0.327, -0.0022]], all4: [[3370, 0.325, -0.0021], [2774, 0.323, -0.0021]] },
  "30m": { lines: [[1682, 0.337, -0.0019], [1400, 0.347, -0.0019]], levels: [[3181, 0.323, -0.0024], [2718, 0.334, -0.0022]], averages: [[2029, 0.349, -0.0016], [1814, 0.346, -0.0019]], momentum: [[4382, 0.336, -0.0021], [4004, 0.333, -0.0021]], patterns: [[1041, 0.338, -0.0021], [850, 0.338, -0.0021]], range: [[59, 0.492, -0.002], [77, 0.442, -0.0032]], rekt: [[2108, 0.274, -0.003], [1931, 0.287, -0.0026]], all2: [[4142, 0.34, -0.0019], [3718, 0.343, -0.0021]], all3: [[2995, 0.323, -0.0024], [2616, 0.33, -0.0022]], all4: [[1704, 0.319, -0.0024], [1442, 0.334, -0.002]] },
  "45m": { lines: [[1138, 0.338, -0.0021], [987, 0.339, -0.0021]], levels: [[2075, 0.329, -0.0026], [1869, 0.35, -0.0018]], averages: [[1344, 0.336, -0.0022], [1224, 0.353, -0.0017]], momentum: [[3013, 0.34, -0.002], [2680, 0.344, -0.002]], patterns: [[706, 0.351, -0.0017], [586, 0.334, -0.0019]], range: [[50, 0.48, -0.0024], [48, 0.396, -0.0039]], rekt: [[1470, 0.284, -0.0026], [1390, 0.287, -0.0024]], all2: [[2810, 0.343, -0.002], [2544, 0.344, -0.0018]], all3: [[2023, 0.333, -0.0025], [1790, 0.336, -0.0019]], all4: [[1118, 0.332, -0.0023], [1005, 0.355, -0.0018]] },
  "1h": { lines: [[821, 0.336, -0.0022], [720, 0.356, -0.0019]], levels: [[1599, 0.341, -0.0022], [1426, 0.341, -0.0023]], averages: [[1036, 0.333, -0.002], [928, 0.353, -0.0019]], momentum: [[2199, 0.352, -0.0019], [2015, 0.344, -0.002]], patterns: [[522, 0.337, -0.0022], [422, 0.339, -0.0022]], range: [[25, 0.52, -0.0044], [35, 0.629, 0.0021]], rekt: [[1116, 0.275, -0.0034], [1041, 0.284, -0.0028]], all2: [[2087, 0.341, -0.0018], [1955, 0.347, -0.0019]], all3: [[1488, 0.333, -0.0026], [1356, 0.339, -0.0024]], all4: [[896, 0.329, -0.0027], [758, 0.354, -0.0021]] },
  "2h": { lines: [[444, 0.345, -0.002], [340, 0.35, -0.0013]], levels: [[804, 0.345, -0.0026], [744, 0.325, -0.0025]], averages: [[485, 0.377, -0.0015], [445, 0.391, -0.0002]], momentum: [[1080, 0.364, -0.0014], [1003, 0.351, -0.0019]], patterns: [[231, 0.355, -0.0019], [199, 0.347, -0.0019]], range: [[11, 0.545, 0.0015], [12, 0.25, -0.0139]], rekt: [[598, 0.294, -0.0031], [541, 0.309, -0.0019]], all2: [[1055, 0.36, -0.0013], [972, 0.344, -0.0016]], all3: [[774, 0.332, -0.0035], [695, 0.355, -0.0013]], all4: [[446, 0.339, -0.0026], [396, 0.343, -0.0021]] },
  "3h": { lines: [[286, 0.301, -0.0049], [242, 0.318, -0.0027]], levels: [[528, 0.348, -0.0022], [497, 0.334, -0.0024]], averages: [[306, 0.366, -0.0006], [295, 0.329, -0.0032]], momentum: [[738, 0.359, -0.0017], [671, 0.356, -0.0017]], patterns: [[160, 0.35, -0.0012], [156, 0.346, -0.0031]], range: [[13, 0.462, -0.0049], [12, 0.417, -0.0088]], rekt: [[412, 0.291, -0.002], [413, 0.332, -0.0012]], all2: [[683, 0.346, -0.0018], [642, 0.333, -0.0022]], all3: [[513, 0.32, -0.0035], [477, 0.352, -0.0019]], all4: [[282, 0.34, -0.0025], [286, 0.332, -0.003]] },
  "4h": { lines: [[212, 0.377, 0.0001], [181, 0.315, -0.0042]], levels: [[385, 0.332, -0.0028], [376, 0.332, -0.0029]], averages: [[233, 0.386, 0.0007], [223, 0.332, -0.0025]], momentum: [[511, 0.384, -0.0005], [504, 0.335, -0.0028]], patterns: [[129, 0.357, -0.0031], [112, 0.393, 0.0006]], range: [[9, 0.556, 0.0093], [8, 0.5, -0.0082]], rekt: [[318, 0.289, -0.0032], [329, 0.319, -0.001]], all2: [[541, 0.357, -0.001], [504, 0.341, -0.0019]], all3: [[383, 0.342, -0.0028], [344, 0.317, -0.0042]], all4: [[219, 0.365, -0.0014], [207, 0.362, -0.0012]] },
  "8h": { lines: [[84, 0.369, -0.0019], [93, 0.323, -0.0029]], levels: [[170, 0.347, -0.0034], [163, 0.294, -0.0062]], averages: [[105, 0.362, -0.0033], [99, 0.354, -0.0017]], momentum: [[256, 0.363, -0.0012], [253, 0.34, -0.0017]], patterns: [[58, 0.397, 0.004], [53, 0.283, -0.0098]], range: [[4, 0.25, -0.0074], [9, 0.333, -0.0196]], rekt: [[165, 0.315, -0.005], [156, 0.282, -0.0029]], all2: [[259, 0.367, -0.0014], [245, 0.306, -0.0049]], all3: [[176, 0.369, -0.0014], [161, 0.317, -0.0034]], all4: [[103, 0.34, -0.0024], [107, 0.327, -0.0041]] },
  "1d": { lines: [[32, 0.313, -0.0126], [21, 0.238, -0.0111]], levels: [[41, 0.317, -0.004], [52, 0.327, -0.0008]], averages: [[24, 0.292, -0.0152], [36, 0.306, -0.0124]], momentum: [[79, 0.329, -0.0067], [74, 0.351, 0.0012]], patterns: [[11, 0.182, -0.0377], [20, 0.35, -0.0005]], range: [[2, 0.5, -0.0059], [0, 0, 0]], rekt: [[61, 0.361, 0.0065], [73, 0.247, -0.0131]], all2: [[76, 0.355, 0.0019], [78, 0.321, -0.0042]], all3: [[55, 0.291, -0.0107], [64, 0.313, -0.0054]], all4: [[27, 0.37, -0.0062], [33, 0.273, -0.0084]] },
};
const deskOn = () => kit.view === "total3" || kit.view === "btc", deskCoin = () => (kit.view === "btc" ? coinHere("BTC") || "BTC" : TOTAL), deskTests = () => (kit.view === "btc" ? BTC_TESTS : TOTAL_TESTS);
/* Some platforms give few candles at a time, and 45m and 3h are joined from smaller ones. So older ones are added until the strategies have enough. */
async function moreBars(s, frame) {
  const run = feed.run, key = `${frame}|${s}`, d = kit.data.get(key);
  if (!d || d.deep) return;
  d.deep = true;
  try {
    for (let n = 0; n < 4 && d.bars.length && d.bars.length < TOTAL_BARS * 0.7; n++) {
      const first = d.bars[0][0], more = (await feedCandles(s, frame, TOTAL_BARS, first, true)).filter((b) => b[0] < first);
      if (!more.length || run !== feed.run) break;
      d.bars = [...more, ...d.bars].slice(-TOTAL_BARS);
    }
  } catch { d.deep = false; } // Tried again with the next candles.
}

/* ---- The candles ---- */
/* saved: the candles of each coin by timeframe. k: how many dollars of TOTAL3 stand behind one dollar of our coins. auto: the page picks which signal is on the chart. */
const total = { saved: new Map(), prices: new Map(), day: new Map(), k: 0, now: 0, at: 0, polling: false, dayAt: 0, months: null, auto: true, busy: "", tests: "" };
const totalCoins = () => app.dominance.coins.filter(([s]) => s !== "ETH").slice(0, TOTAL_COINS);
const totalSum = (prices) => totalCoins().reduce((t, [s, u]) => t + u * (prices.get(s) || 0), 0);
const totalPrice = () => (Date.now() - total.at < 60000 && total.now) || null;
const TOTAL_JOINS = { "45m": ["15m", 3], "3h": ["1h", 3] }; // Binance does not have these two.
/* Read all candles the first time, and only the newest ones after that. */
async function totalRows(frame, want = TOTAL_BARS) {
  const [small, times] = TOTAL_JOINS[frame] || [frame, 1], step = KIT_FRAMES[small], whole = KIT_FRAMES[frame], old = total.saved.get(frame), queue = totalCoins(), out = new Map(old || []);
  const ask = async (s, n, end) => (await get(`${REST}/klines?symbol=${encodeURIComponent(s)}USDT&interval=${small}&limit=${n}${end ? `&endTime=${end}` : ""}`)).map((r) => [r[0] / 1000, +r[2], +r[3], +r[4], +r[1]]);
  let failed = 0;
  await Promise.all(Array.from({ length: 12 }, async () => {
    for (let c; (c = queue.shift());) try {
      const [s] = c, had = out.get(s), gap = had && Math.ceil((Date.now() / 1000 - had.at(-1)[0]) / step) + 2;
      if (had && gap < 400) { const fresh = await ask(s, Math.max(3, gap)); if (fresh.length) out.set(s, [...had.filter((r) => r[0] < fresh[0][0]), ...fresh].slice(-want * times)); continue; }
      let rows = await ask(s, Math.min(1000, want * times));
      for (let n = 1; n < times && rows.length === n * 1000 && want * times > 1000; n++) rows = [...await ask(s, 1000, rows[0][0] * 1000 - 1), ...rows];
      out.set(s, rows);
    } catch { failed++; }
  }));
  if (failed > 3 || out.size < TOTAL_COINS - 3) throw new Error("too few coins");
  if (want === TOTAL_BARS) total.saved.set(frame, out);
  if (times === 1) return out;
  const joined = new Map();
  for (const [s, rows] of out) { // The first candle can be cut in half, so it is left out.
    const l = []; for (const r of rows) { const t = Math.floor(r[0] / whole) * whole, b = l.at(-1); if (b && b[0] === t) { b[1] = Math.max(b[1], r[1]); b[2] = Math.min(b[2], r[2]); b[3] = r[3]; } else if (l.length || r[0] === t) l.push([t, ...r.slice(1)]); }
    joined.set(s, l);
  }
  return joined;
}
/* The level: TOTAL3 from the published BTC.D, the value of Bitcoin and that of Ethereum, brought to the level of TradingView. It is kept in this browser, so that the lines you drew stay on the candles. When it is more than 2% off, it is set again and the lines move with it. */
async function totalLevel() {
  if (total.k) return;
  await Promise.race([shareNow(), new Promise((go) => setTimeout(go, 4000))]);
  const size = app.dominance, eth = size.coins.find(([s]) => s === "ETH")[1], btc = size.btc * total.prices.get("BTC"), real = (btc / latestShare().v - btc - eth * total.prices.get("ETH")) * TOTAL_LEVEL, names = totalCoins().map(([s]) => s).join(), all = totalCoins().every(([s]) => total.prices.has(s)), k = (real - size.stable) / totalSum(total.prices);
  if (!(k > 0)) throw new Error("sizes do not add up");
  let old = null; try { old = JSON.parse(localStorage.getItem("total3") || "null"); } catch { /* A new level. */ }
  const was = old?.names === names && old.k > 0 ? old : null;
  if (was && Math.abs((size.stable + was.k * totalSum(total.prices)) / real - 1) < 0.02) { total.k = was.k; return; }
  total.k = k;
  if (!all) return; // A coin did not answer. The next visit sets the level.
  if (was && ink.all[TOTAL]?.length) { const base = size.stable / 1e9; for (const d of ink.all[TOTAL]) d.pts = d.pts.map(([t, v]) => [t, +(base + ((v - base) * k) / was.k).toPrecision(8)]); inkSave(); }
  try { localStorage.setItem("total3", JSON.stringify({ k, names })); } catch { /* It is worked out again next time. */ }
}
const totalMade = (rows, frame) => { const size = app.dominance; return totalBars(totalCoins().filter(([s]) => rows.get(s)?.length).map(([s, u]) => [u, rows.get(s)]), total.k, size.stable, KIT_FRAMES[frame]); };
async function totalPrices() {
  const names = ["BTC", "ETH", ...totalCoins().map(([s]) => s)], ask = (path) => get(`${REST}/${path}symbols=${encodeURIComponent(JSON.stringify(names.map((s) => `${s}USDT`)))}`);
  for (const r of await ask("ticker/price?")) total.prices.set(r.symbol.slice(0, -4), +r.price);
  if (total.k) { total.now = (app.dominance.stable + total.k * totalSum(total.prices)) / 1e9; total.at = Date.now(); }
  if (Date.now() - total.dayAt > 60000) { total.dayAt = Date.now(); ask("ticker/24hr?type=MINI&").then((l) => { for (const r of l) total.day.set(r.symbol.slice(0, -4), +r.openPrice); }).catch(() => {}); }
}
async function loadTotal() {
  const frame = kit.frame, run = ++kit.run, here = () => run === kit.run && kit.view === "total3" && kit.root?.isConnected, hull = kit.on.includes("hull") && hullFrame(frame);
  const old = (f) => { const d = kit.data.get(`${f}|${TOTAL}`), last = d?.bars.at(-1); return !d || Date.now() - d.at > 600000 || ((d.rolled || Date.now() / 1000 >= closeOf(f, last[0]) + 2) && Date.now() - d.at > 20000); };
  const read = async (f) => { if (!old(f)) return; const rows = await totalRows(f), bars = totalMade(rows, f); if (!bars.length) throw new Error("no candles"); kit.data.set(`${f}|${TOTAL}`, { at: Date.now(), n: bars.length, bars }); };
  try {
    if (!app.dominance) throw new Error("no sizes yet");
    if (!total.k) { await totalPrices(); await totalLevel(); await totalPrices(); }
    await Promise.all([read(frame), hull && read(hull)]);
    kit.problem = "";
    if (!total.months) { total.months = []; totalRows("1d", 32).then((rows) => { total.months = totalMade(rows, "1d"); if (kit.view === "total3") paintKit(true); }).catch(() => { total.months = null; }); }
  } catch (e) { console.warn(e); if (here()) { kit.problem = whyNot("Could not load the coins of TOTAL3 from Binance. It will try again by itself.", gate); setTimeout(() => { if (here() && !document.hidden) loadKit(); }, 10000); } }
  if (here()) { kit.waiting = 0; paintKit(true); }
}
setInterval(async () => {
  if (document.hidden || kit.view !== "total3" || !kit.root?.isConnected || !total.k || total.polling) return;
  total.polling = true;
  try { await totalPrices(); moveKit(); } catch { /* Tried again in a moment. */ } finally { total.polling = false; }
}, 5000);

/* ---- The page ---- */
function totalView() {
  const e = kit.el, btc = kit.view === "btc", redraw = () => kit.holder.replaceChildren(kitChart(deskCoin(), kit.frame)), again = () => { total.auto = true; plays.back = 0; paintKit(true); if (kit.chart?.box.isConnected && !tvLook()) redraw(); };
  Object.assign(total, { auto: true, tests: "" }); kit.open = deskCoin(); kit.chartFrame = kit.frame; plays.open = ""; plays.back = 0;
  e.now = h("div", { class: "metrics strip" }); e.said = h("section", { class: "panel" }); e.says = h("div", { class: "score-list" }); e.ended = h("div", {}); e.scores = h("div", {});
  kit.holder = h("div", {}, h("p", { class: "empty" }, "Loading the chart…"));
  kit.stage = h("div", { class: tvLook() ? "kit-stage tv-on" : "kit-stage" }, h("div", { class: "kit-bar picks" }, frameButtons(), dropdown([["candles", "Candles"], ["line", "Line"], ["tv", "TradingView"]], kit.look, (k) => { kit.look = k; keepKit(); redraw(); }, "Chart"), guidePicker(), plotPicker(redraw)), kit.holder);
  return [btc && h("div", { class: "picks" }, dominancePick()), e.now, btc && (e.gap = h("div", {})), h("h2", {}, "Strategy"), mixButtons(again), h("div", { class: "coin-detail total-stage" }, kit.stage), e.said, h("h2", {}, "What each strategy says now"), e.says, e.ended, e.scores,
    !btc && sect("total-source", "How this TOTAL3 is made", h("p", {}, "TOTAL3 is the value of all coins except Bitcoin and Ethereum, here in billions of dollars. TradingView does not let apps read its chart. So the app adds up the live prices of the 25 largest altcoins on Binance, times the number of coins, and adds the stablecoins."), h("p", {}, "We compared it with the real daily TOTAL3. It went the same way on 98% of the days in the last 90 days. The level was within about 2% back to April 2025, and up to 18% off in 2022 to 2024, because it uses the number of coins of today."), h("p", {}, "The level was set to that of TradingView on January 2, 2027. In the month before that, the candles we looked at were within about 1% of theirs. The price can still differ a little, and so can the thin lines of the candles. Choose TradingView above the chart to see theirs."))].filter(Boolean);
}
/* One line for each signal: its strategy, its prices, and how it is doing. */
function totalRow(b, p) {
  const x = TOTAL_TAB.setups[b.id], made = b.state === "Ended" ? b.made : b.state === "Working" && p ? b.way * (p / b.entry - 1) - TRADE_FEE : null, step = KIT_FRAMES[kit.frame], on = plays.open === playKey(b);
  const cells = b.state === "Ended" ? [["Entry", price(b.entry)], ["Closed at", price(b.exit)], ["Result", h("span", { class: made > 0 ? "up" : "down" }, `${made > 0 ? "Win" : "Loss"} ${share(made)}`)], ["Closed", when(b.endT + step)]]
    : [["Entry", price(b.entry)], ["Take profit", price(b.target)], ["Give up", price(b.stop)], b.state === "Working" ? ["Now", made === null ? "–" : h("span", { class: made > 0 ? "up" : "down" }, share(made))] : ["Now", b.state]];
  return h("button", { type: "button", class: "score-row", "aria-pressed": String(on), "data-signal": playKey(b), onclick: () => openTotal(b) }, h("span", { class: "score-name" }, h("strong", {}, b.others ? `${b.others.length + 1} agree${b.against.length ? `, ${b.against.length} against` : ""}` : x.name), h("span", { class: "small" }, h("span", { class: b.way > 0 ? "up" : "down" }, b.way > 0 ? "▲ Long" : "▼ Short"), h("span", { class: "muted" }, ` ${b.others ? nameList([...b.others, b.id]) : totalSub(b.look.sub, b.way)}`))), cells.map(([k, v]) => h("span", { class: "score-num num" }, h("span", { class: "small muted" }, k), h("span", {}, v))));
}
function openTotal(b) {
  total.auto = false; plays.open = playKey(b); plays.back = 0;
  if (tvLook()) { kit.look = "candles"; keepKit(); openView(kit.view); total.auto = false; plays.open = playKey(b); } // TradingView cannot show our drawing.
  kit.chart = null; paintKit(true);
  const at = kit.stage.getBoundingClientRect().top; if (at < 0 || at > innerHeight * 0.6) scrollBy({ top: at - document.querySelector("header").offsetHeight - 12, behavior: "instant" });
}
function paintTotal(force) {
  const e = kit.el, s = deskCoin(), btc = kit.view === "btc", bars = barsNow(s, kit.frame), ids = playIds(), frame = frameName(kit.frame);
  if (!e.says) return;
  if (e.gap && !e.gap.firstChild) { const line = ourbitLine(s); if (line) e.gap.append(line); } // The coins of Ourbit can come later.
  kit.open = s;
  if (!bars.length) { kit.holder.replaceChildren(tvLook() ? kitChart(s, kit.frame) : h("p", { class: "empty" }, kit.problem ? "The chart is not available now." : "Loading the chart…")); for (const k of ["now", "said", "says", "ended"]) e[k].replaceChildren(); return; }
  const p = kitPrice(s) || bars.at(-1)[3], all = playsOf(s), list = listOf(all), mix = mixing(), live = (b) => b.state === "Working" || b.state === "Waiting" || b.state === "Forming", rank = { Working: 0, Waiting: 1, Forming: 2 }, sorted = (l) => l.filter(live).sort((a, b) => rank[a.state] - rank[b.state] || b.at - a.at), past = list.filter((b) => b.state === "Ended").sort((a, b) => b.endT - a.endT);
  const working = (way) => ids.filter((id) => all.some((b) => b.id === id && b.way === way && b.state === "Working")), every = { 1: working(1), "-1": working(-1) }, both = every[1].filter((id) => every[-1].includes(id)), up = every[1].filter((id) => !both.includes(id)), down = every[-1].filter((id) => !both.includes(id));
  /* The combined direction: enough must agree, and more than those on the other side. */
  const side = up.length >= mixNeed() && up.length > down.length ? 1 : down.length >= mixNeed() && down.length > up.length ? -1 : 0;
  const now = sorted(list), lead = mix && side ? [...now, ...sorted(all)].find((b) => b.way === side) : now[0], known = [...list, ...all].some((b) => playKey(b) === plays.open);
  if (total.auto || (plays.open && !known)) { total.auto = true; plays.open = lead ? playKey(lead) : ""; }
  /* The chart is made again when something else has to be drawn. New prices only move it. */
  const sign = [kit.frame, kit.look, plays.open, kit.chart?.box.isConnected].join();
  if (!kit.chart?.box.isConnected || (!tvLook() && e.shown !== sign)) { if (!ink.draft) { kit.holder.replaceChildren(kitChart(s, kit.frame)); e.shown = [kit.frame, kit.look, plays.open, true].join(); } }
  const key = [p, kit.frame, ids, mix && mixNeed(), plays.open, total.day.size, total.months?.length, btc && ["1h", "1d"].map((f) => kit.data.get(`${f}|${s}`)?.bars.length), all.length, list.length, now.map(playKey)].join();
  if (!force && e.key === key) return;
  e.key = key;
  const months = btc ? kit.data.get(`1d|${s}`)?.bars : total.months, before = (n) => months?.at(-1 - n)?.[3], open = btc ? kit.data.get(`1h|${s}`)?.bars.find((b) => b[0] >= Date.now() / 1000 - 86400)?.[4] : total.day.size > TOTAL_COINS - 3 && (app.dominance.stable + total.k * totalSum(total.day)) / 1e9, moved = (name, from) => h("div", {}, h("span", { class: "small muted" }, name), h("strong", { class: `num metric ${!from ? "" : p >= from ? "up" : "down"}` }, from ? pct(p / from - 1, 2) : "–"));
  e.now.replaceChildren(h("div", {}, h("span", { class: "small muted" }, btc ? "Bitcoin now" : "TOTAL3 now"), h("strong", { class: "num metric" }, btc ? price(p) : `$${p.toFixed(1)}B`)), moved("24 hours", open), moved("7 days", before(7)), moved("30 days", before(30)));
  const main = now.find((b) => b.state === "Working"), sum = sumTrades(past), test = ids.length === 1 || mix ? chosenTest() : undefined;
  const says = `${up.length} of ${ids.length} ${ids.length === 1 ? "strategy says" : "strategies say"} long and ${down.length} say${down.length === 1 ? "s" : ""} short on ${frame}.${both.length ? ` ${nameList(both).replaceAll(" + ", " and ")} ${both.length > 1 ? "have" : "has"} both.` : ""}`;
  e.said.replaceChildren(...[h("p", { class: "leader" }, ids.length === 1 ? (both.length ? `${nameList(ids)} has both a long and a short` : main ? `${nameList(ids)} says ${main.way > 0 ? "long" : "short"}` : `${nameList(ids)} has no signal now`) : mix ? `Combined: ${side ? (side > 0 ? "long" : "short") : up.length + down.length + both.length ? "mixed, wait" : "no signal now"}` : `${up.length} long, ${down.length} short`),
    ids.length > 1 && h("p", {}, says, mix && ` Combined says a direction only when ${mixNeed()} or more agree and fewer are against it.`),
    sum.n > 0 && h("p", {}, `On this chart, since ${when(Math.min(...past.map((b) => b.at)), { month: "short", day: "numeric", year: "numeric" })}: ${sum.n} finished signal${sum.n === 1 ? "" : "s"}, ${whole(sum.won / sum.n)} won, `, signedShare(sum.made / sum.n), " each after fees."),
    h("p", {}, test && !playFew(test) ? [`In our long test on ${frame}: ${whole(test[0][1])} won and `, signedShare(test[0][2]), ` each until August 2024, then ${whole(test[1][1])} and `, signedShare(test[1][2]), " each."] : ids.length === 1 || (mix && ids.length === Object.keys(TOTAL_GROUPS).length) ? `The long test has too few signals on ${frame} to judge this.` : "This choice was not in our long test."),
    h("p", { class: "note" }, btc ? "Practice only. No strategy here made a clear profit on Bitcoin in our tests, so do not follow it with real money." : "Practice only. You cannot buy TOTAL3 itself, and no strategy here made a clear profit in our tests. Use it to read the altcoin market.")].filter(Boolean));
  const one = ids.map((id) => [id, sorted(all.filter((b) => b.id === id))]), held = e.says.contains(document.activeElement) && document.activeElement.dataset.signal;
  e.says.replaceChildren(...(mix ? now.map((b) => totalRow(b, p)) : []), ...one.flatMap(([, l]) => l.map((b) => totalRow(b, p))), ...one.filter(([, l]) => !l.length).map(([id]) => h("div", { class: "score-row" }, h("span", { class: "score-name" }, h("strong", {}, TOTAL_TAB.setups[id].name), h("span", { class: "small muted" }, "No signal now")))));
  if (held) [...e.says.querySelectorAll("[data-signal]")].find((b) => b.dataset.signal === held)?.focus({ preventScroll: true });
  const endedKey = [kit.frame, past.length, past[0]?.endT, plays.open, ids, mix].join();
  if (e.endedKey !== endedKey) { e.endedKey = endedKey; e.ended.replaceChildren(past.length ? sect("total-past", `Finished signals (${past.length})`, h("p", { class: "small muted" }, "Worked out from past candles with the rules of today. Press one to see it on the chart."), h("div", { class: "score-list" }, past.slice(0, 30).map((b) => totalRow(b, p))), past.length > 30 && h("p", { class: "small muted" }, `The latest 30 of ${past.length}.`)) : ""); }
  paintTotalTests();
}
/* Every test result of this timeframe, good or bad. */
function paintTotalTests() {
  const frame = kit.frame, tests = deskTests()[frame], sign = `${kit.view}|${frame}`, num = (k, v, up) => h("span", { class: "score-num num" }, h("span", { class: "small muted" }, k), h("span", { class: up === undefined ? null : up ? "up" : "down" }, v));
  if (total.tests === sign) return;
  total.tests = sign;
  const names = [...Object.entries(TOTAL_GROUPS).map(([id, [name, , about]]) => [id, name, about]), ...[2, 3, 4].map((n) => [`all${n}`, `All combined, ${n} or more agree`, ""])];
  kit.el.scores.replaceChildren(sect("total-tests", "The strategies and their test results", h("p", {}, tests ? `Our test on ${frameName(frame)} goes back to January 2022. Older is until August 2024, later is after it. Long and short together, after a fee of 0.2%.` : `We did not test ${frameName(frame)}. ${KIT_FRAMES[frame] < 900 ? "The fees take more on small timeframes." : "It has too few candles."}`),
    h("div", { class: "score-list" }, names.filter(([id]) => tests || TOTAL_GROUPS[id]).map(([id, name, about]) => h("div", { class: "score-row" }, h("span", { class: "score-name" }, h("strong", {}, name), about && h("span", { class: "small muted" }, about)), (tests?.[id] || []).flatMap(([n, won, avg], i) => [num(i ? "Later, won" : "Older, won", n < 30 ? "Too few" : whole(won)), num("Each", n < 30 ? "–" : share(avg), n < 30 ? undefined : avg > 0)])))),
    h("p", { class: "small muted" }, "Setups without their own exit give up at 1.5 ATR, take profit at 3 ATR, and close after 48 candles. So they can win less than half of the time and still come out even.")));
}
/* TradingView's own TOTAL3, with its drawing tools. */
function totalTv(frame) {
  const full = tool("Full screen", () => fullScreen(kit.stage, full));
  if (bigger && bigger.part === kit.stage) { full.textContent = "Exit full screen"; Object.assign(bigger, { button: full, after: () => {} }); }
  const panel = h("section", { class: "panel chart-panel" }, h("div", { class: "chart-head" }, h("div", {}, h("h2", {}, `TOTAL3 on TradingView, ${frameName(frame)}`), h("p", { class: "small muted" }, "The original chart. Lines drawn here are not saved. Choose “Candles” for lines that stay, and for the strategies.")), h("div", { class: "chips" }, full, tvGo(TOTAL_TV, TOTAL, frame))), h("div", { class: "tv" }, tvFrame(TOTAL_TV, TOTAL, frame)));
  panel.control = { update() {}, draw() {}, reset() {}, zoomed: null };
  kit.chart = { s: TOTAL, frame, box: panel, look: "tv", lines: "" };
  return panel;
}
