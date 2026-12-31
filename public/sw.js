// Makes the offline inspections page open without a connection. Nothing else is cached: every other page needs the network,
// and no company data is ever put in this cache (inspections are kept in the page's own database on the device).
const CACHE = "nm-offline-v1", PAGE = "/offline";

async function store() {
  const res = await fetch(PAGE, { cache: "no-store" }); if (!res.ok || res.redirected) return;
  const cache = await caches.open(CACHE), html = await res.clone().text();
  const files = new Set([...html.matchAll(/static\/[A-Za-z0-9_\-./()[\]%]+?\.(?:js|css|woff2)/g)].map((m) => "/_next/" + m[0]));
  await Promise.all([...files].map(async (u) => {
    if (await cache.match(u)) return; const r = await fetch(u); if (!r.ok) return; await cache.put(u, r.clone());
    if (u.endsWith(".css")) await Promise.all([...(await r.text()).matchAll(/url\(([^)]+\.woff2)\)/g)].map(async (m) => { const f = new URL(m[1].replace(/["']/g, ""), new URL(u, location.origin)); const x = await fetch(f); if (x.ok) await cache.put(f, x); }));
  }));
  await cache.put(PAGE, res);                                                            // last, so a half-finished download never replaces a working copy
  for (const k of await cache.keys()) { const p = new URL(k.url).pathname; if (p.endsWith(".js") && !files.has(p) && !files.has(decodeURI(p))) await cache.delete(k); }
}
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(store()); });
self.addEventListener("activate", (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener("message", (e) => { if (e.data === "refresh") e.waitUntil(store().catch(() => undefined)); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url); if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(async () => {
      const page = await (await caches.open(CACHE)).match(PAGE); if (!page) return Response.error();
      return u.pathname === PAGE ? page : Response.redirect(PAGE + "?from=" + encodeURIComponent(u.pathname), 302);
    }));
  } else if (u.pathname.startsWith("/_next/static/")) e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request)) ?? fetch(e.request)));
});
