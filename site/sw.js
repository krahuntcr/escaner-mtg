// Service worker: guarda la app, el lector de texto y la base de datos para usarlos sin internet.
const SHELL = 'shell-v2';
const DATA = 'data-v1';
const IMGS = 'imgs-v1';
const FILES = [
  './', 'index.html', 'app.css', 'app.js', 'glossary.js', 'synergy.js', 'coach.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'vendor/tesseract/tesseract.min.js', 'vendor/tesseract/worker.min.js',
  'vendor/tesseract/tesseract-core-simd-lstm.wasm.js', 'vendor/tesseract/tesseract-core-lstm.wasm.js',
  'vendor/tesseract/lang/eng.traineddata.gz',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => ![SHELL, DATA, IMGS].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Imágenes de Scryfall: se guardan las que ya viste para verlas offline
  if (/(^|\.)scryfall\.(com|io)$/.test(url.hostname) && (url.searchParams.get('format') === 'image' || req.destination === 'image')) {
    e.respondWith(caches.open(IMGS).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok || r.type === 'opaque') c.put(req, r.clone());
      return r;
    }));
    return;
  }
  if (url.origin !== location.origin) return;

  // Versión de los datos: primero la red, si no hay internet la copia guardada
  if (url.pathname.endsWith('/data/meta.json')) {
    e.respondWith(fetch(req).then((r) => { const cp = r.clone(); caches.open(DATA).then((c) => c.put(req, cp)); return r; }).catch(() => caches.match(req)));
    return;
  }
  // Base de datos (cartas y precons): se guarda por versión y se borra la anterior
  if (url.pathname.includes('/data/')) {
    e.respondWith(caches.open(DATA).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      try {
        const r = await fetch(req);
        if (r.ok) {
          for (const k of await c.keys()) { const u = new URL(k.url); if (u.pathname === url.pathname && u.search !== url.search) c.delete(k); }
          c.put(req, r.clone());
        }
        return r;
      } catch (err) {
        const old = (await c.keys()).find((k) => new URL(k.url).pathname === url.pathname);
        if (old) return c.match(old);
        throw err;
      }
    }));
    return;
  }
  // App: copia guardada primero, y se actualiza en segundo plano
  e.respondWith(caches.open(SHELL).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
    return hit || (await net) || (req.mode === 'navigate' ? c.match('index.html') : Response.error());
  }));
});
