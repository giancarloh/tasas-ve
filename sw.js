"use strict";
/* Shell offline de Tasas VE v15. Las APIs nunca se cachean aquí:
   la última respuesta válida vive en localStorage (assets/app.v15.js).
   Red primero para que una PWA instalada reciba la versión nueva;
   la caché solo entra sin conexión. */
const CACHE = "tasas-ve-shell-v15";
const SHELL = [
  "./",
  "./index.html",
  "./assets/styles.v15.css",
  "./assets/app.v15.js",
  "./assets/theme.v15.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./og-image.png",
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(
            e.request.mode === "navigate" ? "./index.html" : e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(
        e.request.mode === "navigate" ? "./index.html" : e.request))
  );
});
