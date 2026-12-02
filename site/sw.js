// pdfbrick.com itself, kept for reading without internet: the page is fetched fresh when the network is there and
// comes from this cache when it is not. The app under /app/ has its own worker and is left entirely to it.
const CACHE = 'pdfbrick-site-v2';
const FILES = ['./', 'index.html', 'assets/site.js', 'assets/theme.js', 'assets/send.js', 'assets/icon.svg', 'assets/archivo.woff2', 'assets/apple-touch-icon.png',
  'assets/doc.webp', 'assets/sheet.webp', 'assets/story.webp', 'assets/terminal.webp', 'assets/tools.webp'];

self.addEventListener('install', e => {
  // each file on its own: one that cannot be fetched does not stop the rest from being kept
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(FILES.map(f => c.add(f)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('pdfbrick-site-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/app/') || url.pathname.startsWith('/app')) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && r.type === 'basic') { const copy = r.clone(); void caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then(r => r ?? caches.match('index.html')).then(r => r ?? Response.error())));
});
