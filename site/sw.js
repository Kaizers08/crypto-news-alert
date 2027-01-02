/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v121", SHELL = ["./", "style.css?v=121", "live.js?v=121", "crowd.js?v=121", "dominance.js?v=121", "feed.js?v=121", "ourbit.js?v=121", "patterns.js?v=121", "dips.js?v=121", "saved.js?v=121", "rsi.js?v=121", "tools.js?v=121", "draw.js?v=121", "calendar.js?v=121", "monitor.js?v=121", "setup_tests.js?v=121", "tryout.js?v=121", "play_tests.js?v=121", "plays.js?v=121", "range.js?v=121", "rektproof.js?v=121", "total3.js?v=121", "rekt_guide.js?v=121", "emotions.js?v=121", "trades.js?v=121", "setup_look.js?v=121", "setup_guide.js?v=121", "losses.js?v=121", "coin.js?v=121", "app.js?v=121", "theme.js?v=121", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=121", "icons/logo.svg?v=121"];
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
