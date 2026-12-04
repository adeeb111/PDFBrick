// PDFBrick Web works offline after the first visit. Nothing is sent anywhere: this only keeps the app's own files on
// the device.
// - The page is fetched fresh when the network is there (so updates arrive); a failed or error answer never replaces
//   the copy kept for offline use.
// - On install, every file of this build (offline-files.json, written by the build) is fetched into the cache, each on
//   its own, so one file that fails does not stop the rest. Files with a content hash in their name never change and
//   are served from the cache; the few without one (icons, the manifest) are served from the cache and refreshed.
// - OCR language data is large and is kept once OCR has been used online.
// - Each build has its own cache; older ones are removed when the new one takes over.
const VERSION = 'pdfbrick-app-v2';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './favicon.svg'];
let CACHE = VERSION;

// The build's own list. Without it the worker does not install: a cache holding only the page would leave every tool
// broken offline, so the previous build's worker and cache stay until the list can be read.
async function listed() {
  const r = await fetch('./offline-files.json', { cache: 'no-store' });
  const list = r.ok ? await r.json() : null;
  if (!list?.version || !Array.isArray(list.files)) throw new Error('offline-files.json could not be read');
  return list;
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const list = await listed();
    CACHE = `${VERSION} ${list.version}`;
    const c = await caches.open(CACHE);
    await Promise.allSettled([...SHELL, ...list.files.map(f => `./${f}`)].map(async u => { const r = await fetch(u, { cache: 'reload' }); if (r.ok) await c.put(u, r); }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    // The cache this worker filled is kept and the app's older ones go. Names are not ordered by age, so the kept one
    // is this build's own: from install, or read again from the list if the browser restarted the worker in between.
    // Other caches on the site (the landing page's) are not the app's to remove.
    if (CACHE === VERSION) CACHE = await listed().then(l => `${VERSION} ${l.version}`, () => VERSION);
    // (if even that fails, nothing is removed: which cache is this build's is not known)
    const keys = await caches.keys();
    if (CACHE !== VERSION) await Promise.all(keys.filter(k => k.startsWith(VERSION) && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

const hashed = u => /\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/.test(u);

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); }
      return r.ok ? r : caches.match('./index.html').then(hit => hit || r);
    }).catch(() => caches.match('./index.html').then(hit => hit || new Response('PDFBrick Web has not been opened online on this device yet, so it cannot start offline.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))));
    return;
  }
  // (Vary headers are ignored: a file stored without an Origin header is the same file)
  e.respondWith(caches.match(req, { ignoreVary: true, ignoreSearch: false }).then(hit => {
    if (hit && hashed(req.url)) return hit;
    const fresh = fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return r; });
    if (hit) { fresh.catch(() => undefined); return hit; }
    return fresh.catch(() => new Response('', { status: 504, statusText: 'Offline, and this part of PDFBrick was not kept on this device' }));
  }));
});
