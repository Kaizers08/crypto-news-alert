/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v120", SHELL = ["./", "style.css?v=120", "live.js?v=120", "crowd.js?v=120", "dominance.js?v=120", "feed.js?v=120", "ourbit.js?v=120", "patterns.js?v=120", "dips.js?v=120", "saved.js?v=120", "rsi.js?v=120", "tools.js?v=120", "draw.js?v=120", "calendar.js?v=120", "monitor.js?v=120", "setup_tests.js?v=120", "tryout.js?v=120", "play_tests.js?v=120", "plays.js?v=120", "range.js?v=120", "rektproof.js?v=120", "total3.js?v=120", "rekt_guide.js?v=120", "emotions.js?v=120", "trades.js?v=120", "setup_look.js?v=120", "setup_guide.js?v=120", "losses.js?v=120", "coin.js?v=120", "app.js?v=120", "theme.js?v=120", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=120", "icons/logo.svg?v=120"];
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
