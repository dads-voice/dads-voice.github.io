// Network first so updates show up right away; the cached copy keeps the app working without internet.
const CACHE = 'dads-voice-app-v1';
const SHELL = ['./', 'index.html', 'lm.json', 'stories.json', 'guide.html', 'manifest.webmanifest', 'icon.svg', 'apple-touch-icon.png', 'voice/worker.js', 'voice/g2p.js'];
// The natural voice files are big and never change, so voice/worker.js downloads them once into a cache of their own
const VOICE = 'dads-voice-sounds-v1', VOICE_FILE = /\/voice\/(?!(worker|g2p)\.js$|samples\/)/;
// Always straight from the network: it says whether a new version exists
const LIVE = /\/version\.json$/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  // Other apps on this address keep their own caches
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('dads-voice-app-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || LIVE.test(url.pathname)) return;
  // A voice download goes straight to the network: big files passed through here were sometimes dropped halfway
  if (VOICE_FILE.test(url.pathname) && url.search === '?get') return;
  if (VOICE_FILE.test(url.pathname)) {
    e.respondWith(caches.open(VOICE).then(c => c.match(url.origin + url.pathname)).then(hit => hit || fetch(req)));
    return;
  }
  // Hosts like GitHub Pages let browsers reuse a file for a while; no-cache checks for a new version every time
  e.respondWith(
    fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then(res => {
        if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.open(CACHE).then(c => c.match(req, { ignoreSearch: true })
        .then(hit => hit || (req.mode === 'navigate' ? c.match('index.html') : Response.error()))))
  );
});
