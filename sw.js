// Page files: network first, cached copy when offline. Model and runtime (large, rarely change): cached after first use.
const CACHE = "facedetector-v1";
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(["/", "/style.css", "/detect.js", "/app.js", "/vendor/ort.wasm.min.js", "/icon-192.png", "/manifest.json"])).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  const big = u.pathname.startsWith("/model/") || u.pathname.startsWith("/vendor/ort-wasm");
  const store = r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; };
  e.respondWith(big ? caches.match(e.request).then(hit => hit || fetch(e.request).then(store))
                    : fetch(e.request).then(store).catch(() => caches.match(e.request)));
});
