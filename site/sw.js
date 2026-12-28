/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v81", SHELL = ["./", "style.css?v=81", "live.js?v=81", "crowd.js?v=81", "dominance.js?v=81", "feed.js?v=81", "patterns.js?v=81", "dips.js?v=81", "tools.js?v=81", "draw.js?v=81", "calendar.js?v=81", "monitor.js?v=81", "setup_tests.js?v=81", "trades.js?v=81", "setup_look.js?v=81", "app.js?v=81", "theme.js?v=81", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png"];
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
