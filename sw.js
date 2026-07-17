// Simple offline cache for Mind Gym (PWA)
const CACHE = "mindgym-v8";
const ASSETS = [
  "./", "./index.html", "./css/style.css", "./icon.svg", "./manifest.json",
  "./fonts/InterVariable.woff2",
  "./js/data.js", "./js/store.js", "./js/srs.js", "./js/trainers.js", "./js/ui.js",
  "./js/coach.js", "./js/intake.js", "./js/knowledge.js", "./js/settings.js", "./js/app.js"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
