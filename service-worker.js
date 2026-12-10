const CACHE_NAME = "vault-draw-v16";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./draw-engine.js",
  "./state-store.js",
  "./sound.js",
  "./manifest.webmanifest",
  "./assets/icon.svg",
  "./assets/the-urmston.svg",
  "./assets/digi-print-logo.svg",
  "./assets/fonts/mountains-of-christmas-latin-700-normal.woff2",
];

self.addEventListener("install", (event) => {
  // cache: "reload" skips the browser's short-term HTTP cache, so a new version
  // never stores stale copies of files left over from the previous version.
  const requests = APP_SHELL.map((url) => new Request(url, { cache: "reload" }));
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(requests)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const sameOrigin = new URL(event.request.url).origin === self.location.origin;
      const refreshable = sameOrigin && event.request.mode !== "navigate";
      // Background refresh checks with the server (cheap if unchanged) instead of reusing a stale copy.
      const network = fetch(refreshable ? new Request(event.request, { cache: "no-cache" }) : event.request)
        .then((response) => {
          if (response.ok && sameOrigin) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached || caches.match("./index.html"));
      return cached || network;
    }),
  );
});
