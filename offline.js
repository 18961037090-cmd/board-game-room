const cacheName = "qiyuan-v1-" + self.registration.scope;
const files = [
  "./", "index.html", "style.css", "chess.js", "puzzles.js", "games.js", "app.js",
  "ai-worker.js", "engine/expert.js", "engine/stockfish.js", "engine/stockfish.wasm",
  "engine/stockfish.worker.js"
];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || !url.href.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    let response;
    try {
      response = await fetch(request);
      if (response.ok && files.some(file => new URL(file, self.registration.scope).href === url.href)) {
        await cache.put(request, response.clone());
      }
    } catch {
      response = await cache.match(request) ?? (request.mode === "navigate" ? await cache.match("index.html") : undefined);
    }
    if (!response || response.status === 0) return response ?? Response.error();
    const headers = new Headers(response.headers);
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
    headers.set("Cross-Origin-Embedder-Policy", "require-corp");
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  })());
});
