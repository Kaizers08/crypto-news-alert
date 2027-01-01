"use strict";
/* Older candles and drawing tools for the chart of a coin in Tools. A drawing is kept as times and prices, so it stays in place on every timeframe. */

/* ---- Older candles ---- */
const past = new Map();
const pastKey = (s, frame) => `${feed.src}|${feed.srcKind}|${frame}|${s}`;
/* All candles read so far: the older ones, then those that the rest of the page uses. */
function chartBars(s, frame) {
  const now = barsNow(s, frame), old = past.get(pastKey(s, frame));
  if (!old || !now.length) return now;
  let i = old.bars.length;
  while (i && old.bars[i - 1][0] >= now[0][0]) i--;
  return old.bars = [...old.bars.slice(0, i), ...now];
}
async function loadOlder(s, frame, done) {
  const key = pastKey(s, frame), bars = chartBars(s, frame), old = past.get(key) || { bars, end: false, busy: false, wait: 0 };
  if (s === TOTAL || old.busy || old.end || !bars.length || Date.now() < old.wait) return;
  past.set(key, old); old.busy = true;
  try {
    const first = bars[0][0], more = (await feedCandles(s, frame, 1000, first, true)).filter((b) => b[0] < first);
    if (!more.length) old.end = true;
    old.bars = [...more, ...chartBars(s, frame)];
  } catch { old.wait = Date.now() + 5000; }
  old.busy = false;
  if (past.size > 12) for (const k of past.keys()) if (k !== key) { past.delete(k); break; }
  done(old);
}
/* Work that is the same until a candle or a setting changes, because the chart is painted many times while it is dragged. */
const kept = new Map();
function once(name, bars, make) {
  const b = bars.at(-1), key = `${bars.length}|${bars[0]?.[0]}|${b}|${kit.setAt}|${kit.on}`, old = kept.get(name);
  if (old && old.key === key) return old.v;
  const v = make();
  kept.set(name, { key, v });
  return v;
}

/* ---- The tools ---- name, points, icon, keys */
const INK = {
  trend: ["Trend line", 2, "M5 19L19 5", "Alt T"], ray: ["Ray", 2, "M5 19L20 4M5 19h.01M12 12h.01"], extended: ["Extended line", 2, "M3 21L21 3M9 15h.01M15 9h.01"], arrow: ["Arrow", 2, "M5 19L19 5M11 5h8v8"],
  hline: ["Horizontal line", 1, "M3 12h18M12 12h.01", "Alt H"], hray: ["Horizontal ray", 1, "M5 12h16M5 12h.01"], vline: ["Vertical line", 1, "M12 3v18M12 12h.01", "Alt V"], channel: ["Parallel channel", 3, "M3 15L17 5M7 20L21 10"],
  fib: ["Fib retracement", 2, "M4 5h16M4 10h16M4 14h16M4 19h16", "Alt F"], fibx: ["Fib extension", 3, "M4 20l5-9 4 5M13 4h7M13 8h7M13 12h7"],
  long: ["Long position", 1, "M4 13h16M4 5h16v8H4zM12 11V7M10 8.5l2-2 2 2M4 13v5h16v-5"], short: ["Short position", 1, "M4 11h16M4 11v8h16v-8zM12 13v4M10 15.5l2 2 2-2M4 11V6h16v5"],
  rect: ["Rectangle", 2, "M4 6h16v12H4z"], path: ["Path", Infinity, "M3 17l5-7 5 4 7-9M15 5h5v5"], brush: ["Brush", 0, "M4 19c4 1 5-3 7-6s5-8 8-8-1 6-5 8-6 1-6 1"], marker: ["Highlighter", 0, "M4 20h7M8 15l8-11 4 3-8 11-5 1z"],
  xabcd: ["XABCD pattern", 5, "M3 19L8 5l4 8 4-7 5 13M3 19l9-6 9 6"], cypher: ["Cypher pattern", 5, "M3 18L8 8l4 6 5-10 4 12M3 18l9-4 9 2"], abcd: ["ABCD pattern", 4, "M4 19L9 7l5 7 6-10"], text: ["Text", 1, "M5 6h14M12 6v13"], measure: ["Measure", 2, "M3 16L16 3l5 5L8 21zM8 11l2 2M11 8l2 2M14 5l2 2"], range: ["Price range", 2, "M4 4h16M4 20h16M12 5v14M9 8l3-3 3 3M9 16l3 3 3-3"] };
const inkFree = (kind) => INK[kind][1] === 0; // Drawn by hand, without points.
const INK_GROUPS = [["Lines", ["trend", "ray", "extended", "arrow", "hline", "hray", "vline", "channel"]], ["Fibonacci", ["fib", "fibx"]], ["Long and short", ["long", "short"]], ["Patterns", ["xabcd", "cypher", "abcd"]], ["Shapes", ["rect", "path", "brush", "marker"]], ["Text", ["text"]], ["Measure", ["measure", "range"]]];
const INK_ICONS = { star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z", cursor: "M6 3l12 9-5.5 1L15 19l-2.5 1-2.5-6L6 17z", magnet: "M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4", keep: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z", hide: "M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", undo: "M9 7L4 12l5 5M4 12h10a5 5 0 0 1 0 10", redo: "M15 7l5 5-5 5M20 12H10a5 5 0 0 0 0 10", clear: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5" };
const INK_COLORS = ["var(--s1)", "var(--pos)", "var(--neg)", "var(--s2)", "var(--k2)", "var(--k3)", "var(--ink)"], INK_NAMES = ["Blue", "Green", "Red", "Orange", "Yellow", "Pink", "Black or white"], INK_WIDTHS = [[1.5, "Thin"], [2.5, "Medium"], [4, "Thick"]];
const FIBS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618], FIBX = [0, 0.382, 0.618, 1, 1.272, 1.618, 2, 2.618];
const ink = { tool: "cursor", last: {}, magnet: false, keep: false, hide: false, sel: null, draft: null, drag: null, color: INK_COLORS[0], width: 1.5, all: {}, undo: [], redo: [], ids: Date.now(), coin: "", frame: "", box: null, bar: null, edit: null, stars: [], starBar: true, spot: [50, 66], float: null };
try { const s = JSON.parse(localStorage.getItem("drawings") || "{}"); if (s.all && typeof s.all === "object") ink.all = s.all; ink.magnet = s.magnet === true; if (Array.isArray(s.stars)) ink.stars = Object.keys(INK).filter((k) => s.stars.includes(k)); ink.starBar = s.starBar !== false; if (Array.isArray(s.spot) && s.spot.length === 2 && s.spot.every((v) => v >= 0 && v <= 100)) ink.spot = s.spot; if (INK_COLORS.includes(s.color)) ink.color = s.color; if (INK_WIDTHS.some(([w]) => w === s.width)) ink.width = s.width; } catch { /* Starts without drawings. */ }
const inkList = () => ink.all[ink.coin] || (ink.all[ink.coin] = []);
let inkFull = false;
function inkSave() { for (const k of Object.keys(ink.all)) if (!ink.all[k].length) delete ink.all[k]; try { localStorage.setItem("drawings", JSON.stringify({ all: ink.all, magnet: ink.magnet, color: ink.color, width: ink.width, stars: ink.stars, starBar: ink.starBar, spot: ink.spot })); inkFull = false; } catch { inkFull = true; } }
const inkCopy = () => JSON.stringify(inkList());
/* Called before every change, so that it can be undone. */
function inkStep(before = inkCopy()) { ink.undo.push([ink.coin, before]); if (ink.undo.length > 60) ink.undo.shift(); ink.redo = []; }
function inkBack(from, to) { const i = from.findLastIndex((x) => x[0] === ink.coin); if (i < 0) return; const [[, was]] = from.splice(i, 1); to.push([ink.coin, inkCopy()]); ink.all[ink.coin] = JSON.parse(was); ink.sel = ink.draft = null; inkSave(); inkPaint(); }
const inkChosen = () => inkList().find((d) => d.id === ink.sel);
function inkRemove() { if (!inkChosen()) return; inkStep(); ink.all[ink.coin] = inkList().filter((d) => d.id !== ink.sel); ink.sel = null; inkSave(); inkPaint(); }

/* ---- Painting ---- */
const inkPrice = (v) => price(v >= 1000 ? Math.round(v * 100) / 100 : v), inkShare = (v) => pct(v, 2);
/* A line through two points, made longer on one or both sides until it leaves the chart. */
function stretch(g, a, b, back, ahead) {
  const dx = b[0] - a[0], dy = b[1] - a[1], long = Math.hypot(dx, dy) || 1, far = 4 * (g.W + g.H) + long;
  return [back ? a[0] - (dx / long) * far : a[0], back ? a[1] - (dy / long) * far : a[1], ahead ? b[0] + (dx / long) * far : b[0], ahead ? b[1] + (dy / long) * far : b[1]];
}
/* The lines, areas and words of one drawing in pixels. Painting and touching both use this. */
function inkShape(d, g) {
  const p = d.pts.map(([t, v]) => [g.x(t), g.y(v)]), out = { lines: [], areas: [], words: [], tags: [] }, [a, b, c] = p, L = g.L, R = g.X1, T = g.T, B = g.T + g.plot;
  if (INK[d.kind][0].endsWith("position") && p.length < 3) return { ...out, handles: p };
  const word = (x, y, text, tone, end) => out.words.push({ x, y, text, tone, end });
  if (d.kind === "trend" || d.kind === "arrow") out.lines.push([...a, ...b]);
  if (d.kind === "arrow") { const w = Math.atan2(b[1] - a[1], b[0] - a[0]); for (const k of [2.6, -2.6]) out.lines.push([...b, b[0] + 11 * Math.cos(w + k), b[1] + 11 * Math.sin(w + k)]); }
  if (d.kind === "ray") out.lines.push(stretch(g, a, b, false, true));
  if (d.kind === "extended") out.lines.push(stretch(g, a, b, true, true));
  if (d.kind === "hline" || d.kind === "hray") { out.lines.push([d.kind === "hray" ? a[0] : L, a[1], R, a[1]]); out.tags.push(d.pts[0][1]); }
  if (d.kind === "vline") { out.lines.push([a[0], T, a[0], B]); word(a[0] + 5, B - 7, when(d.pts[0][0])); }
  if (d.kind === "channel") {
    const off = c ? c[1] - (a[1] + ((b[1] - a[1]) * (c[0] - a[0])) / (b[0] - a[0] || 1e-6)) : 0;
    out.lines.push([...a, ...b], [a[0], a[1] + off, b[0], b[1] + off]); out.areas.push({ pts: [a, b, [b[0], b[1] + off], [a[0], a[1] + off]] });
    out.thin = [[a[0], a[1] + off / 2, b[0], b[1] + off / 2]];
  }
  if (d.kind === "rect") { const q = [a, [b[0], a[1]], b, [a[0], b[1]]]; out.areas.push({ pts: q, touch: true }); q.forEach((k, i) => out.lines.push([...k, ...q[(i + 1) % 4]])); }
  if (d.kind === "fib" || (d.kind === "fibx" && c)) {
    const [v0, v1] = [d.pts[0][1], d.pts[1][1]], x0 = d.kind === "fib" ? Math.min(a[0], b[0]) : c[0], x1 = Math.max(x0 + 60, Math.max(...p.map((k) => k[0])));
    for (const k of d.kind === "fib" ? FIBS : FIBX) { const v = d.kind === "fib" ? v1 + (v0 - v1) * k : d.pts[2][1] + (v1 - v0) * k, y = g.y(v); out.lines.push([x0, y, x1, y]); word(x0 + 4, y - 4, `${k} (${inkPrice(v)})`); }
  }
  if (d.kind === "fib" || d.kind === "fibx") { out.thin = [[...a, ...b]]; if (d.kind === "fibx" && c) out.thin.push([...b, ...c]); }
  if (d.kind === "long" || d.kind === "short") {
    const [[, e], [, t], [, s]] = d.pts, x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), way = d.kind === "long" ? 1 : -1, risk = way * (e - s), gain = way * (t - e);
    out.areas.push({ pts: [[x0, a[1]], [x1, a[1]], [x1, b[1]], [x0, b[1]]], color: "var(--pos)", touch: true }, { pts: [[x0, a[1]], [x1, a[1]], [x1, c[1]], [x0, c[1]]], color: "var(--neg)", touch: true });
    out.lines.push([x0, a[1], x1, a[1]]);
    const up = b[1] < a[1];
    word(x0 + 5, up ? b[1] - 6 : b[1] + 15, `Target ${inkPrice(t)} (${inkShare(way * (t / e - 1))})`, "up"); word(x0 + 5, up ? c[1] + 15 : c[1] - 6, `Stop ${inkPrice(s)} (${inkShare(way * (s / e - 1))})`, "down");
    word(x0 + 5, a[1] - 5, risk > 0 && gain > 0 ? `Entry ${inkPrice(e)}, reward ${(gain / risk).toFixed(2)} for each 1 of risk` : `Entry ${inkPrice(e)}. The target or stop is on the wrong side`);
  }
  if (d.kind === "path") { for (let i = 1; i < p.length; i++) out.lines.push([...p[i - 1], ...p[i]]); const [m, n] = p.slice(-2), w = Math.atan2(n[1] - m[1], n[0] - m[0]); if (Math.hypot(n[0] - m[0], n[1] - m[1]) > 8) for (const k of [2.6, -2.6]) out.lines.push([...n, n[0] + 10 * Math.cos(w + k), n[1] + 10 * Math.sin(w + k)]); }
  if (d.kind === "xabcd" || d.kind === "cypher" || d.kind === "abcd") {
    /* The numbers are how long one move is, compared with the move before it. */
    const names = d.kind === "abcd" ? "ABCD" : "XABCD", v = d.pts.map((q) => q[1]), size = (i, j) => Math.abs(v[j] - v[i]), part = (i, j, m, n) => (size(m, n) ? (size(i, j) / size(m, n)).toFixed(3) : "–"), tie = (i, j, text) => { (out.thin ||= []).push([...p[i], ...p[j]]); word((p[i][0] + p[j][0]) / 2, (p[i][1] + p[j][1]) / 2 - 5, text, "", "middle"); };
    for (let i = 1; i < p.length; i++) out.lines.push([...p[i - 1], ...p[i]]);
    p.forEach((q, i) => { const o = p[i ? i - 1 : 1]; word(q[0], q[1] + (o && q[1] > o[1] ? 20 : -11), names[i], "", "middle"); });
    if (names === "ABCD") { if (p[2]) tie(0, 2, part(1, 2, 0, 1)); if (p[3]) tie(1, 3, part(2, 3, 1, 2)); }
    else {
      if (p[2]) { out.areas.push({ pts: p.slice(0, 3) }); tie(0, 2, part(1, 2, 0, 1)); }
      if (p[3]) tie(1, 3, d.kind === "cypher" ? part(0, 3, 0, 1) : part(2, 3, 1, 2));
      if (p[4]) { out.areas.push({ pts: p.slice(2, 5) }); tie(2, 4, d.kind === "cypher" ? part(3, 4, 0, 3) : part(3, 4, 2, 3)); if (d.kind === "xabcd") tie(0, 4, part(1, 4, 0, 1)); }
    }
  }
  if (d.kind === "range") {
    const [[, v0], [, v1]] = d.pts, up = v1 >= v0, mid = (a[0] + b[0]) / 2, tip = up ? 7 : -7;
    out.areas.push({ pts: [a, [b[0], a[1]], b, [a[0], b[1]]], color: up ? "var(--s1)" : "var(--neg)", touch: true });
    out.lines.push([a[0], a[1], b[0], a[1]], [a[0], b[1], b[0], b[1]], [mid, a[1], mid, b[1]]); if (Math.abs(b[1] - a[1]) > 10) out.lines.push([mid, b[1], mid - 5, b[1] + tip], [mid, b[1], mid + 5, b[1] + tip]);
    word(mid, up ? Math.max(T + 14, b[1] - 8) : Math.min(B - 6, b[1] + 16), `${v1 < v0 ? "−" : "+"}${inkPrice(Math.abs(v1 - v0))} (${inkShare(v1 / v0 - 1)})`, up ? "up" : "down", "middle");
  }
  if (inkFree(d.kind)) for (let i = 1; i < p.length; i++) out.lines.push([...p[i - 1], ...p[i]]);
  if (d.kind === "text") out.words.push({ x: a[0], y: a[1], text: d.text || "Text", tone: "own", big: true });
  if (d.kind === "measure") {
    const [[t0, v0], [t1, v1]] = d.pts, far = Math.abs(t1 - t0), up = v1 >= v0, days = Math.floor(far / 86400), hours = Math.floor((far % 86400) / 3600), mins = Math.round((far % 3600) / 60);
    out.areas.push({ pts: [a, [b[0], a[1]], b, [a[0], b[1]]], color: up ? "var(--s1)" : "var(--neg)", touch: true });
    const mid = (a[0] + b[0]) / 2, y = up ? Math.max(T + 14, b[1] - 24) : Math.min(B - 22, b[1] + 16);
    word(mid, y, `${inkShare(v1 / v0 - 1)} (${v1 < v0 ? "−" : "+"}${inkPrice(Math.abs(v1 - v0))})`, up ? "up" : "down", "middle"); word(mid, y + 15, `${Math.round(far / KIT_FRAMES[ink.frame]).toLocaleString("en-US")} candles, ${[days && `${days} d`, hours && `${hours} hr`, !days && mins && `${mins} min`].filter(Boolean).join(" ") || "0 min"}`, "", "middle");
    out.lines.push([a[0], b[1], b[0], b[1]], [mid, a[1], mid, b[1]]);
  }
  out.handles = inkFree(d.kind) ? [] : p;
  return out;
}
/* For chart(): [what stays inside the chart, what may lie on the price scale]. */
function inkNodes(g) {
  if (ink.hide && !ink.draft) return [[], []];
  const inside = [], outside = [], N = (n) => (Number.isFinite(n) ? Math.max(-1e5, Math.min(1e5, n)).toFixed(1) : 0);
  for (const d of [...(ink.hide ? [] : inkList()), ...(ink.draft ? [ink.draft] : [])]) {
    const s = inkShape(d, g), on = d.id === ink.sel || d === ink.draft, color = d.color;
    for (const a of s.areas) inside.push(h("path", { d: `M${a.pts.map((p) => `${N(p[0])},${N(p[1])}`).join("L")}Z`, fill: a.color || color, "fill-opacity": a.color ? 0.18 : 0.12 }));
    for (const l of s.thin || []) inside.push(h("path", { d: `M${N(l[0])},${N(l[1])}L${N(l[2])},${N(l[3])}`, stroke: color, "stroke-width": 1, "stroke-dasharray": "4 4", fill: "none" }));
    if (s.lines.length) inside.push(h("path", { d: s.lines.map((l, i) => `${inkFree(d.kind) && i ? "" : `M${N(l[0])},${N(l[1])}`}L${N(l[2])},${N(l[3])}`).join(""), stroke: color, "stroke-width": d.kind === "marker" ? d.width * 9 : d.width, "stroke-opacity": d.kind === "marker" ? 0.35 : 1, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }));
    for (const w of s.words) inside.push(h("text", { class: `ink-word ${w.tone === "own" ? "" : w.tone || ""}${w.big ? " big" : ""}`, x: N(w.x), y: N(w.y), "text-anchor": w.end || "start", ...(w.tone === "own" ? { style: `fill:${color}` } : {}) }, w.text));
    for (const v of s.tags) { const y = g.y(v); if (y > g.T && y < g.T + g.plot) outside.push(h("rect", { x: g.X1 + 4, y: y - 10, width: g.W - g.X1 - 5, height: 20, rx: 4, fill: color }), h("text", { class: "mark tint", x: g.X1 + 9, y: y + 4 }, inkPrice(v))); }
    if (on) for (const p of s.handles) inside.push(h("circle", { cx: N(p[0]), cy: N(p[1]), r: 5.5, fill: "var(--surface)", stroke: color, "stroke-width": 2 }));
  }
  return [inside, outside];
}
function inkPaint() {
  ink.box?.control.draw();
  ink.box?.classList.toggle("drawing", ink.tool !== "cursor" || Boolean(ink.sel));
  inkBarPaint(); inkEditPaint(); inkStarsPaint();
}

/* ---- Touching ---- */
const toLine = ([x, y], [a, b, c, d]) => { const w = c - a, v = d - b, k = Math.max(0, Math.min(1, ((x - a) * w + (y - b) * v) / (w * w + v * v || 1))); return Math.hypot(x - a - k * w, y - b - k * v); };
const inkInside = ([x, y], pts) => { let on = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [a, b] = pts[i], [c, d] = pts[j]; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) on = !on; } return on; };
/* What is under the pointer: { d, i } where i is the point of the drawing, or -1 for all of it. */
function inkHit(p, g, reach) {
  if (ink.hide) return null;
  const chosen = inkChosen(), list = [...inkList()].reverse();
  if (chosen) { const i = inkShape(chosen, g).handles.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < reach + 5); if (i >= 0) return { d: chosen, i }; }
  for (const d of list) { const s = inkShape(d, g); if (s.lines.some((l) => toLine(p, l) < reach) || s.words.some((w) => w.big && p[0] > w.x - 6 && p[0] < w.x + 9 * w.text.length + 6 && p[1] > w.y - 20 && p[1] < w.y + 8)) return { d, i: -1 }; }
  for (const d of list) if (inkShape(d, g).areas.some((a) => a.touch && inkInside(p, a.pts))) return { d, i: -1 };
  return null;
}
/* The time and price under the pointer. The time is that of a candle; with the magnet, the price is that of its open, high, low or close. */
function inkPoint(p, g, free = false) {
  const t = g.t0 + ((p[0] - g.L) / (g.X1 - g.L)) * (g.t1 - g.t0);
  let v = g.hi - ((p[1] - g.T) / g.plot) * (g.hi - g.lo);
  if (free) return [Math.round(t), +v.toPrecision(8)];
  const bars = chartBars(ink.coin, ink.frame), size = KIT_FRAMES[ink.frame], end = bars.at(-1);
  if (!end) return [Math.round(t), +v.toPrecision(8)];
  if (t > end[0] + size / 2) return [end[0] + Math.round((t - end[0]) / size) * size, +v.toPrecision(8)];
  let lo = 0, hi = bars.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (bars[m][0] < t) lo = m + 1; else hi = m; }
  const b = lo && t - bars[lo - 1][0] < bars[lo][0] - t ? bars[lo - 1] : bars[lo];
  if (ink.magnet) { const near = [b[1], b[2], b[3], b[4]].reduce((x, y) => (Math.abs(y - v) < Math.abs(x - v) ? y : x)); if (Math.abs(g.y(near) - p[1]) < 28) v = near; }
  return [b[0], +v.toPrecision(8)];
}
function inkFinish() {
  const d = ink.draft; ink.draft = null;
  if (!d) return;
  if (d.kind === "long" || d.kind === "short") {
    const g = ink.box.control.scale, risk = (g.hi - g.lo) * 0.1, way = d.kind === "long" ? 1 : -1, [t, v] = d.pts[0], end = t + Math.max(KIT_FRAMES[ink.frame] * 5, Math.round((g.t1 - g.t0) / 4 / KIT_FRAMES[ink.frame]) * KIT_FRAMES[ink.frame]);
    d.pts = [[t, v], [end, +(v + way * risk * 2).toPrecision(8)], [end, +(v - way * risk).toPrecision(8)]];
  }
  if (inkFree(d.kind) && d.pts.length < 2) return inkPaint();
  delete d.k; inkStep(); inkList().push(d); ink.sel = d.id;
  if (!ink.keep || d.kind === "text") ink.tool = "cursor"; else ink.sel = null;
  inkSave(); inkPaint();
  if (d.kind === "text") ink.edit.querySelector("input")?.select();
}
/* A path has as many points as you want. The last one still follows the pointer, so it is left out. */
function inkPathEnd() { const d = ink.draft; if (d?.kind !== "path" || d.k < 2) return; d.pts = d.pts.slice(0, d.k); inkFinish(); }
/* Listens before the chart does, so that drawing does not also move the chart. */
function inkOn(box) {
  const svg = box.querySelector("svg"), at = (e) => { const b = svg.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }, reach = (e) => (e.pointerType === "touch" ? 14 : 7), inPlot = (p, g) => p[0] >= g.L && p[0] <= g.X1 && p[1] >= g.T && p[1] <= g.T + g.plot;
  let start = null, second = false;
  const mine = (e) => { e.stopPropagation(); e.stopImmediatePropagation(); };
  box.addEventListener("pointerdown", (e) => {
    ink.held = true;
    const g = box.control.scale, p = at(e);
    if (e.button || !g || !inPlot(p, g) || (start && e.pointerId !== start.id)) return;
    if (ink.tool === "cursor") {
      const hit = inkHit(p, g, reach(e));
      if (!hit) { if (ink.sel) start = { id: e.pointerId, p, away: true }; return; } // A click on an empty place lets go, a drag moves the chart.
      mine(e); box.focus({ preventScroll: true });
      start = { id: e.pointerId, p, hit, before: inkCopy(), pts: hit.d.pts.map((q) => [...q]), moved: false };
      ink.sel = hit.d.id; box.setPointerCapture(e.pointerId); return inkPaint();
    }
    mine(e); box.focus({ preventScroll: true }); box.setPointerCapture(e.pointerId);
    start = { id: e.pointerId, p, moved: false };
    const n = INK[ink.tool][1], q = inkPoint(p, g, inkFree(ink.tool));
    second = Boolean(ink.draft);
    if (!ink.draft) { ink.sel = null; ink.draft = { id: ++ink.ids, kind: ink.tool, pts: n < 2 ? [q] : [q, [...q]], color: ink.color, width: ink.width, k: 1, ...(ink.tool === "text" ? { text: "Text" } : {}) }; } else ink.draft.pts[ink.draft.k] = q;
    inkPaint();
  }, true);
  box.addEventListener("pointermove", (e) => {
    const g = box.control.scale, p = at(e);
    if (!g) return;
    const far = start && Math.hypot(p[0] - start.p[0], p[1] - start.p[1]) > 6;
    if (start?.hit) {
      mine(e);
      if (!far && !start.moved) return;
      start.moved = true;
      const { d, i } = start.hit, size = KIT_FRAMES[ink.frame], was = start.pts;
      if (i < 0) { const dt = Math.round(((p[0] - start.p[0]) / (g.X1 - g.L)) * (g.t1 - g.t0) / size) * size, dy = p[1] - start.p[1]; d.pts = was.map(([t, v]) => [t + dt, +(v - (dy / g.plot) * (g.hi - g.lo)).toPrecision(8)]); }
      else { const q = inkPoint(p, g); d.pts[i] = q; if ((d.kind === "long" || d.kind === "short") && i) d.pts[3 - i][0] = q[0]; }
      return inkPaint();
    }
    if (ink.tool === "cursor") { box.style.cursor = !start && inPlot(p, g) && inkHit(p, g, reach(e)) ? "pointer" : ""; return; }
    if (start) { mine(e); if (far) start.moved = true; box.control.hover(p); }
    const d = ink.draft;
    if (!d) return;
    if (inkFree(d.kind)) { if (start) { const l = d.pts.at(-1); if (Math.hypot(g.x(l[0]) - p[0], g.y(l[1]) - p[1]) > 3) { d.pts.push(inkPoint(p, g, true)); inkPaint(); } } return; }
    d.pts[INK[d.kind][1] < 2 ? 0 : d.k] = inkPoint([Math.max(g.L, Math.min(g.X1, p[0])), p[1]], g);
    box.control.draw();
  }, true);
  const up = (e) => {
    if (!start || e.pointerId !== start.id) return;
    const s = start; start = null;
    if (s.away) { const p = at(e); if (Math.hypot(p[0] - s.p[0], p[1] - s.p[1]) < 6) { ink.sel = null; inkPaint(); } return; }
    mine(e);
    if (s.hit) { if (s.moved) { inkStep(s.before); inkSave(); } return inkPaint(); }
    const d = ink.draft, n = d && INK[d.kind][1];
    if (!d) return;
    if (e.type === "pointercancel") { ink.draft = null; return inkPaint(); }
    if (n < 2) return inkFinish();
    if (!second && !s.moved) return; // The first of two clicks.
    if (d.kind === "path") { const g = box.control.scale, q = d.pts[d.k], o = d.pts[d.k - 1]; if (Math.hypot(g.x(q[0]) - g.x(o[0]), g.y(q[1]) - g.y(o[1])) < 9) return d.k > 1 ? inkPathEnd() : undefined; }
    if (++d.k >= n) return inkFinish();
    d.pts[d.k] = [...d.pts[d.k - 1]]; inkPaint();
  };
  box.addEventListener("pointerup", up, true); box.addEventListener("pointercancel", up, true);
  svg.addEventListener("dblclick", (e) => { const g = box.control.scale; if (g && (ink.tool !== "cursor" || inkHit(at(e), g, 7))) mine(e); }, true);
}
/* The list waited while the chart was held. Now it catches up. */
for (const type of ["pointerup", "pointercancel", "blur"]) window.addEventListener(type, (e) => { if (!ink.held || (type === "blur" && e.target !== window)) return; ink.held = false; if (ink.late) { ink.late = false; setTimeout(() => paintKit(true)); } }, true);
document.addEventListener("keydown", (e) => {
  if (!ink.box?.isConnected || e.target.closest?.("input, select, textarea, dialog")) return;
  const z = (e.ctrlKey || e.metaKey) && e.key.toLowerCase(), alt = e.altKey && !e.ctrlKey && { KeyT: "trend", KeyH: "hline", KeyV: "vline", KeyF: "fib" }[e.code];
  if (z === "z" && !e.shiftKey) inkBack(ink.undo, ink.redo); else if (z === "y" || (z === "z" && e.shiftKey)) inkBack(ink.redo, ink.undo);
  else if ((e.key === "Delete" || e.key === "Backspace") && ink.sel) inkRemove();
  else if (alt) inkPick(alt);
  else if (e.key === "Enter" && ink.draft?.kind === "path" && ink.draft.k > 1) inkPathEnd();
  else if (e.key === "Escape" && (ink.draft || ink.sel || ink.tool !== "cursor")) { ink.draft = ink.sel = null; ink.tool = "cursor"; inkPaint(); if (!document.fullscreenElement) e.stopImmediatePropagation(); }
  else return;
  e.preventDefault();
}, true);

/* ---- The bar ---- */
const inkIcon = (d) => h("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }, h("path", { d }));
function inkPick(tool) { ink.tool = tool; ink.draft = null; ink.sel = null; if (tool !== "cursor") { ink.hide = false; const g = INK_GROUPS.find(([, l]) => l.includes(tool)); ink.last[g[0]] = tool; } inkClose(); inkPaint(); }
function inkClose() { ink.bar?.parentNode?.querySelector(".ink-menu")?.remove(); ink.bar?.querySelectorAll("[aria-expanded=true]").forEach((b) => b.setAttribute("aria-expanded", "false")); }
document.addEventListener("pointerdown", (e) => { if (!e.target.closest?.(".ink-menu, .ink-bar")) inkClose(); });
function inkMenu(button, tools) {
  const open = button.getAttribute("aria-expanded") === "true";
  inkClose();
  if (open) return;
  const wrap = ink.bar.parentNode, a = button.getBoundingClientRect(), b = wrap.getBoundingClientRect(), flat = getComputedStyle(ink.bar).flexDirection === "row";
  const item = (id) => h("div", { class: "ink-item" }, h("button", { type: "button", "aria-pressed": String(ink.tool === id), onclick: () => inkPick(id) }, inkIcon(INK[id][2]), h("span", {}, INK[id][0]), INK[id][3] && h("span", { class: "small muted keys" }, INK[id][3])), inkStar(id));
  const menu = h("div", { class: "ink-menu" }, tools ? tools.map(item) : [h("p", { class: "small muted" }, "Press the star of a tool to put it on the favorites bar."), h("button", { type: "button", role: "switch", class: "ink-switch", "aria-checked": String(ink.starBar), onclick: (e) => { ink.starBar = !ink.starBar; e.currentTarget.setAttribute("aria-checked", String(ink.starBar)); inkSave(); inkStarsPaint(); } }, "Show the favorites bar"), ...INK_GROUPS.flatMap(([name, l]) => [h("p", { class: "small muted ink-kind" }, name), ...l.map(item)])]);
  wrap.append(menu); button.setAttribute("aria-expanded", "true");
  menu.style.left = `${flat ? Math.max(0, Math.min(a.left - b.left, b.width - menu.offsetWidth)) : a.right - b.left + 6}px`; menu.style.top = `${flat ? a.bottom - b.top + 6 : Math.max(0, Math.min(a.top - b.top, b.height - menu.offsetHeight))}px`;
  menu.querySelector("button").focus({ preventScroll: true });
}
/* ---- Favorites ---- The tools with a star are on a small bar that can be dragged to any place on the chart. */
function inkStar(id) {
  const name = INK[id][0], el = h("button", { type: "button", class: "ink-star", onclick: () => { ink.stars = Object.keys(INK).filter((k) => (k === id ? !ink.stars.includes(id) : ink.stars.includes(k))); if (ink.stars.includes(id)) ink.starBar = true; ink.bar.parentNode.querySelector(".ink-switch")?.setAttribute("aria-checked", String(ink.starBar)); inkSave(); show(); inkStarsPaint(); } }), show = () => { const on = ink.stars.includes(id); el.textContent = on ? "★" : "☆"; el.setAttribute("aria-pressed", String(on)); el.setAttribute("aria-label", `${name} in favorites`); el.title = on ? "Remove from favorites" : "Add to favorites"; };
  show();
  return el;
}
/* A place from 0 to 100 on both sides, so the bar is always whole inside the chart. */
function inkStarPlace(bar) { const [x, y] = ink.spot; bar.style.left = `${x}%`; bar.style.top = `${y}%`; bar.style.transform = `translate(-${x}%, -${y}%)`; }
function inkStarGrip(bar) {
  const move = (x, y) => { ink.spot = [x, y].map((v) => Math.round(Math.max(0, Math.min(100, v)) * 10) / 10); inkStarPlace(bar); };
  let from = null;
  return h("button", { type: "button", class: "ink-grip", title: "Drag to move the bar", "aria-label": "Move the favorites bar. Drag it, or use the arrow keys.",
    onpointerdown: (e) => { if (e.button) return; e.preventDefault(); e.currentTarget.focus({ preventScroll: true }); e.currentTarget.setPointerCapture(e.pointerId); ink.held = true; from = { x: e.clientX, y: e.clientY, spot: ink.spot }; },
    onpointermove: (e) => { if (!from) return; const w = Math.max(1, ink.float.clientWidth - bar.offsetWidth), t = Math.max(1, ink.float.clientHeight - bar.offsetHeight); move(from.spot[0] + ((e.clientX - from.x) / w) * 100, from.spot[1] + ((e.clientY - from.y) / t) * 100); },
    onpointerup: () => { if (from) { from = null; inkSave(); } }, onpointercancel: () => { from = null; },
    onkeydown: (e) => { const step = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] }[e.key]; if (!step) return; e.preventDefault(); move(ink.spot[0] + step[0], ink.spot[1] + step[1]); inkSave(); } }, h("i", { "aria-hidden": "true" }));
}
function inkStarsPaint() {
  const el = ink.float, on = ink.starBar && ink.stars.length > 0;
  if (!el) return;
  const list = on ? ink.stars.join() : "";
  if (el.dataset.list !== list) {
    el.dataset.list = list;
    if (!on) el.replaceChildren();
    else { const bar = h("div", { class: "ink-stars", role: "toolbar", "aria-label": "Favorite tools" }); bar.append(inkStarGrip(bar), ...ink.stars.map((id) => h("button", { type: "button", "data-ink": id, title: INK[id][0], "aria-label": INK[id][0], onclick: () => inkPick(ink.tool === id ? "cursor" : id) }, inkIcon(INK[id][2])))); inkStarPlace(bar); el.replaceChildren(bar); }
  }
  for (const b of el.querySelectorAll("[data-ink]")) b.setAttribute("aria-pressed", String(b.dataset.ink === ink.tool));
}
function inkBarPaint() {
  const bar = ink.bar;
  if (!bar) return;
  const mine = (list) => list.some((x) => x[0] === ink.coin), key = [ink.tool, JSON.stringify(ink.last), ink.magnet, ink.keep, ink.hide, inkList().length, mine(ink.undo), mine(ink.redo)].join();
  if (bar.dataset.key === key) return;
  bar.dataset.key = key;
  const b = (icon, name, act, on, off) => h("button", { type: "button", title: name, "aria-label": name, ...(on === undefined ? {} : { "aria-pressed": String(Boolean(on)) }), disabled: Boolean(off), onclick: act }, inkIcon(icon));
  const focus = bar.contains(document.activeElement) && document.activeElement.getAttribute("aria-label");
  bar.replaceChildren(b(INK_ICONS.cursor, "Move and select", () => inkPick("cursor"), ink.tool === "cursor"),
    ...INK_GROUPS.map(([name, tools]) => { const now = tools.includes(ink.tool) ? ink.tool : ink.last[name] || tools[0], many = tools.length > 1, el = b(INK[now][2], many ? `${name}: ${tools.map((t) => INK[t][0]).join(", ")}` : name, () => (many ? inkMenu(el, tools) : inkPick(ink.tool === now ? "cursor" : now)), tools.includes(ink.tool)); if (many) { el.classList.add("many"); el.setAttribute("aria-expanded", "false"); } return el; }),
    (() => { const el = b(INK_ICONS.star, "Favorite tools", () => inkMenu(el)); el.classList.add("many"); el.setAttribute("aria-expanded", "false"); return el; })(), h("i", { "aria-hidden": "true" }),
    b(INK_ICONS.magnet, "Magnet: points snap to the open, high, low or close", () => { ink.magnet = !ink.magnet; inkSave(); inkPaint(); }, ink.magnet), b(INK_ICONS.keep, "Keep drawing with the same tool", () => { ink.keep = !ink.keep; inkPaint(); }, ink.keep),
    b(INK_ICONS.hide, ink.hide ? "Show drawings" : "Hide drawings", () => { ink.hide = !ink.hide; ink.sel = null; inkPaint(); }, ink.hide), b(INK_ICONS.undo, "Undo", () => inkBack(ink.undo, ink.redo), undefined, !mine(ink.undo)), b(INK_ICONS.redo, "Redo", () => inkBack(ink.redo, ink.undo), undefined, !mine(ink.redo)),
    b(INK_ICONS.clear, `Remove all drawings on ${ink.coin}`, () => { inkStep(); ink.all[ink.coin] = []; ink.sel = ink.draft = null; inkSave(); inkPaint(); }, undefined, !inkList().length));
  if (focus) [...bar.children].find((x) => x.getAttribute("aria-label") === focus)?.focus({ preventScroll: true });
}
/* The color, thickness and words of the chosen drawing, or what to do next with a tool. */
function inkEditPaint() {
  const el = ink.edit, d = inkChosen();
  if (!el) return;
  const say = ink.tool === "cursor" ? "" : inkFree(ink.tool) ? "Hold and draw." : ink.tool === "path" ? "Click each corner. Click the last one again to finish." : INK[ink.tool][1] < 2 ? "Click where you want it." : `Click point ${ink.draft ? ink.draft.k + 1 : 1} of ${INK[ink.tool][1]}.`, key = d ? `${d.id}|${d.color}|${d.width}|${inkFull}` : say;
  const ends = !d && ink.draft?.kind === "path" && ink.draft.k > 1;
  if (el.dataset.key === key + ends) return;
  el.dataset.key = key + ends; el.hidden = !key;
  if (!d) return el.replaceChildren(...(say ? [h("span", { class: "small" }, `${INK[ink.tool][0]}. ${say}`), ends && h("button", { type: "button", onclick: inkPathEnd }, "Finish"), h("button", { type: "button", onclick: () => inkPick("cursor") }, "Cancel")] : []));
  const set = (o) => { inkStep(); Object.assign(d, o); Object.assign(ink, { color: d.color, width: d.width }); inkSave(); inkPaint(); }, plain = !["long", "short"].includes(d.kind);
  el.replaceChildren(...[d.kind === "text" && h("input", { type: "text", value: d.text, maxlength: 80, "aria-label": "Text", oninput: (e) => { d.text = e.target.value; inkSave(); ink.box.control.draw(); }, onkeydown: (e) => { if (e.key === "Enter") { ink.sel = null; inkPaint(); } } }),
    plain && h("span", { class: "swatches" }, INK_COLORS.map((c, i) => h("button", { type: "button", class: "swatch", style: `--c:${c}`, title: INK_NAMES[i], "aria-label": INK_NAMES[i], "aria-pressed": String(c === d.color), onclick: () => set({ color: c }) }))),
    plain && d.kind !== "text" && INK_WIDTHS.map(([w, n]) => h("button", { type: "button", class: "weight", title: n, "aria-label": n, "aria-pressed": String(w === d.width), onclick: () => set({ width: w }) }, h("i", { style: `height:${w}px` }))),
    h("button", { type: "button", onclick: () => { inkStep(); const g = ink.box.control.scale, copy = { ...d, id: ++ink.ids, pts: d.pts.map(([t, v]) => [t + 3 * KIT_FRAMES[ink.frame], +(v - (g.hi - g.lo) * 0.04).toPrecision(8)]) }; inkList().push(copy); ink.sel = copy.id; inkSave(); inkPaint(); } }, "Copy"),
    h("button", { type: "button", onclick: inkRemove }, "Delete"), inkFull && h("span", { class: "small mixed" }, "This device has no room left to save it.")].flat().filter(Boolean));
}
/* Puts the bar beside the chart. */
function inkWrap(box, s, frame) {
  if (ink.coin !== s || ink.frame !== frame) { ink.sel = ink.draft = null; }
  Object.assign(ink, { coin: s, frame, box, bar: h("div", { class: "ink-bar", role: "toolbar", "aria-label": "Drawing tools" }), edit: h("div", { class: "ink-edit", hidden: true }), float: h("div", { class: "ink-float" }) });
  const wrap = h("div", { class: "ink-wrap" });
  box.before(wrap); wrap.append(ink.bar, box, ink.edit, ink.float);
  inkOn(box); inkPaint();
}
