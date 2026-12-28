/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v105", SHELL = ["./", "style.css?v=105", "live.js?v=105", "crowd.js?v=105", "dominance.js?v=105", "feed.js?v=105", "patterns.js?v=105", "dips.js?v=105", "saved.js?v=105", "rsi.js?v=105", "tools.js?v=105", "draw.js?v=105", "calendar.js?v=105", "monitor.js?v=105", "setup_tests.js?v=105", "tryout.js?v=105", "play_tests.js?v=105", "plays.js?v=105", "range.js?v=105", "rektproof.js?v=105", "emotions.js?v=105", "trades.js?v=105", "setup_look.js?v=105", "coin.js?v=105", "app.js?v=105", "theme.js?v=105", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=105", "icons/logo.svg?v=105"];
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
