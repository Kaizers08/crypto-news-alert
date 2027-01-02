/* Candles are kept in the browser, so a second visit shows the list at once and reads only the newest candles. */
const saved = { base: new Map(), read: new Set(), wrote: new Map(), db: null };
const savedKey = (frame) => `${feed.src}|${feed.srcKind}|${frame}${ourbitOn() && obit.files.get(frame)?.coins ? "|ourbit" : ""}`;
function openSaved() {
  return (saved.db ||= new Promise((done, no) => { const q = indexedDB.open("candles", 1); q.onupgradeneeded = () => q.result.createObjectStore("frames"); q.onsuccess = () => done(q.result); q.onerror = () => no(q.error); q.onblocked = () => no(new Error("blocked")); }));
}
const answer = (q) => new Promise((done, no) => { q.onsuccess = () => done(q.result); q.onerror = () => no(q.error); });
/* A coin whose last candle is still open is shown right away, and read again when it is older than 3 minutes. The others only save work: just their missing candles are read. */
async function useSaved(frames) {
  if (ourbitOn()) await Promise.all([...new Set(frames)].map(ourbitFile));
  const run = feed.run, now = Date.now() / 1000;
  await Promise.all([...new Set(frames)].map(async (f) => {
    const key = savedKey(f), mark = `${run}|${key}`;
    if (saved.read.has(mark)) return;
    saved.read.add(mark);
    try {
      const all = await within(1500, openSaved().then((db) => answer(db.transaction("frames").objectStore("frames").get(key))));
      if (!all || run !== feed.run) return;
      for (const [s, { n, v, at }] of all) {
        if (!feed.list.has(s) || kit.data.has(`${f}|${s}`)) continue;
        const bars = []; for (let i = 0; i < v.length; i += 5) bars.push([v[i], v[i + 1], v[i + 2], v[i + 3], v[i + 4]]);
        const last = bars.at(-1), p = feed.prices.get(s);
        if (!last || (p && (p / last[3] > 3 || p / last[3] < 1 / 3))) continue; // Another coin took this name.
        saved.base.set(`${run}|${f}|${s}`, { n, bars });
        if (now < closeOf(f, last[0])) kit.data.set(`${f}|${s}`, { at: Date.now() - at < 180000 ? at : 0, n, bars: bars.slice() });
      }
    } catch { /* A private window has no storage. Everything is read from the exchange. */ }
  }));
}
/* What is already known of a coin: this visit first, then the last one. */
const known = (f, s) => kit.data.get(`${f}|${s}`) || saved.base.get(`${feed.run}|${f}|${s}`);
function saveCandles(frame) {
  const key = savedKey(frame), run = feed.run;
  if (Date.now() - (saved.wrote.get(key) || 0) < 300000) return;
  saved.wrote.set(key, Date.now());
  (window.requestIdleCallback || setTimeout)(async () => {
    if (run !== feed.run) return;
    const all = new Map(), ahead = `${frame}|`;
    for (const [k, d] of kit.data) if (k.startsWith(ahead) && d.at && d.bars.length) all.set(k.slice(ahead.length), { n: d.n, at: d.at, v: Float64Array.from(d.bars.flat()) });
    if (all.size < 20) return;
    try {
      const db = await openSaved(), store = db.transaction("frames", "readwrite").objectStore("frames");
      store.put(all, key);
      const keys = await answer(store.getAllKeys()), order = [...saved.wrote.keys()];
      const old = keys.filter((k) => k !== key).sort((a, b) => order.indexOf(a) - order.indexOf(b));
      for (const k of old.slice(0, Math.max(0, old.length - 7))) store.delete(k); // About 8 MB each, so only a few are kept.
    } catch { /* No room. The app works without it. */ }
  });
}
