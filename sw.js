/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// Offline support: keeps a copy of the app's files and serves them from that
// copy, so Gatehouse works with no connection. Paths are relative to this
// file, so the app works from any folder (for example /gatehouse/).
const VERSION = "0.2.0";
const CACHE = `gatehouse-${VERSION}`;
const FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-maskable.svg",
  "src/ui/styles.css",
  "src/ui/main.js",
  "src/ui/canvas.js",
  "src/ui/symbols.js",
  "src/core/parts.js",
  "src/core/sim.js",
  "src/core/analyze.js",
  "src/core/lessons.js",
  "src/core/storage.js",
  "src/core/chips.js",
  "fonts/chakra-petch-latin-600-normal.woff2",
  "fonts/chakra-petch-latin-700-normal.woff2",
  "fonts/ibm-plex-sans-latin-400-normal.woff2",
  "fonts/ibm-plex-sans-latin-500-normal.woff2",
  "fonts/ibm-plex-sans-latin-600-normal.woff2",
  "fonts/martian-mono-latin-500-normal.woff2",
  "fonts/martian-mono-latin-700-normal.woff2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("gatehouse-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: req.mode === "navigate" });
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch (err) {
        if (req.mode === "navigate") {
          const index = await cache.match("index.html");
          if (index) return index;
        }
        throw err;
      }
    }),
  );
});
