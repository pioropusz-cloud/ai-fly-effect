// Keeps the whole app on the device. build.py fills in the version and the file list,
// so every new version is downloaded whole and shows the next time the app is opened.
const CACHE = 'aifly-1d89c1434229';
const FILES = [
 "./",
 "app.css",
 "app.js",
 "apple-touch-icon.png",
 "art.js",
 "favicon.png",
 "figtree-latin-400-normal.woff2",
 "figtree-latin-500-normal.woff2",
 "figtree-latin-600-normal.woff2",
 "figtree-latin-700-normal.woff2",
 "figtree-latin-ext-400-normal.woff2",
 "figtree-latin-ext-500-normal.woff2",
 "figtree-latin-ext-600-normal.woff2",
 "figtree-latin-ext-700-normal.woff2",
 "fonts.css",
 "funkcje.json",
 "icon-192.png",
 "icon-512.png",
 "install.js",
 "manifest.webmanifest",
 "maskable-512.png",
 "milenijne.json",
 "mynerve-greek-400-normal.woff2",
 "mynerve-latin-400-normal.woff2",
 "mynerve-latin-ext-400-normal.woff2",
 "stix-two-text-greek-500-normal.woff2",
 "stix-two-text-greek-600-normal.woff2",
 "stix-two-text-latin-500-normal.woff2",
 "stix-two-text-latin-600-normal.woff2",
 "stix-two-text-latin-ext-500-normal.woff2",
 "stix-two-text-latin-ext-600-normal.woff2",
 "store.js",
 "szachy.json",
 "text.js"
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith('aifly-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then((c) => c.match(key, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
});
