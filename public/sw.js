/* Service worker: guarda en caché todo lo que usa la app (mismo origen) para abrir sin conexión.
   Estrategia: red primero para el HTML (recibe actualizaciones), caché primero para el resto (archivos con huella). */
const CACHE = 'editor-pdf-v1';
const VIGENTES = /*VIGENTES*/[]; // archivos con huella de esta versión (los escribe la compilación)

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', './icono.svg', './manifest.webmanifest']))); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('editor-pdf-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => caches.open(CACHE)).then(async c => { // quita lo de versiones anteriores, sin volver a bajar lo que no cambió
      if (!VIGENTES.length) return;
      for (const r of await c.keys()) { const n = new URL(r.url).pathname.split('/assets/')[1]; if (n && !VIGENTES.includes(n)) await c.delete(r); }
    }).then(() => self.clients.claim())); });

/* La página avisa qué archivos bajó antes de que este service worker la atendiera. */
self.addEventListener('message', e => {
  const urls = (e.data && e.data.guardar) || []; if (!Array.isArray(urls) || !urls.length) return;
  e.waitUntil(caches.open(CACHE).then(async c => { for (const u of urls) try { if (new URL(u).origin === location.origin && !(await c.match(u))) await c.add(u); } catch { /* sin red: la próxima vez */ } }));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const esHtml = e.request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  if (esHtml) {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('./'))));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); } return res; })));
});
