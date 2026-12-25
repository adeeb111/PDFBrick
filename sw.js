// pdfbrick.com itself, kept for reading without internet: the page is fetched fresh when the network is there and
// comes from this cache when it is not. The app under /app/ has its own worker and is left entirely to it.
// the publish stamps the commit into the name, so each version of the site starts a fresh cache and drops the old one
const CACHE = 'pdfbrick-site-b1c40a7';
// privacy.html and get, under both its addresses (/get and get.html), are kept too (the app links to the first; offline they fell back to the home page)
const FILES = ['./', 'index.html', 'privacy.html', 'get', 'get.html', 'assets/get.js', 'assets/site.js', 'assets/theme.js', 'assets/reel.js', 'assets/hero.jpg', 'assets/hero-dark.jpg', 'assets/page.css', 'assets/send.js', 'assets/icon.svg', 'assets/archivo.woff2', 'assets/apple-touch-icon.png', 'assets/icon-512.png',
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
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname === '/app' || url.pathname.startsWith('/app/')) return;
  // offline, only a page falls back to the home page: a picture, font or sitemap that is not kept gets an error, not HTML
  e.respondWith(fetch(e.request).then(r => {
    // (a part of a film, 206, cannot be kept: offline the film's picture shows)
    if (r.status === 200 && r.type === 'basic') { const copy = r.clone(); void caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then(r => r ?? (e.request.mode === 'navigate' ? caches.match('index.html') : undefined)).then(r => r ?? Response.error())));
});
