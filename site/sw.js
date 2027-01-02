/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v122", SHELL = ["./", "style.css?v=122", "live.js?v=122", "crowd.js?v=122", "dominance.js?v=122", "feed.js?v=122", "ourbit.js?v=122", "patterns.js?v=122", "dips.js?v=122", "saved.js?v=122", "rsi.js?v=122", "tools.js?v=122", "draw.js?v=122", "calendar.js?v=122", "monitor.js?v=122", "setup_tests.js?v=122", "tryout.js?v=122", "play_tests.js?v=122", "plays.js?v=122", "range.js?v=122", "rektproof.js?v=122", "total3.js?v=122", "rekt_guide.js?v=122", "emotions.js?v=122", "trades.js?v=122", "setup_look.js?v=122", "setup_guide.js?v=122", "losses.js?v=122", "coin.js?v=122", "app.js?v=122", "theme.js?v=122", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=122", "icons/logo.svg?v=122"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("signals-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // Files with a version in their address never change, so the saved copy is always right.
  if (new URL(e.request.url).search.startsWith("?v=")) return e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
  // "no-cache" asks the server every time, so an update is never hidden by a saved copy.
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await caches.match(e.request)) || Response.error()));
});
