/*
 * The empty service worker (runbook, "Ritirare il service worker"). Published as `public/sw.js` it replaces the
 * real one on every phone at its next page load with network: it wipes the kept copy of the wedding day and removes
 * itself. It answers no request.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith("r2y-")).map((n) => caches.delete(n)));
      await self.registration.unregister();
    })(),
  ),
);
