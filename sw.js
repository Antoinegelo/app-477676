// Service worker : l'appli s'ouvre même hors connexion (les fichiers de l'appli sont gardés en cache).
const CACHE = "studio-extraits-v1";
const FICHIERS = ["./", "index.html", "style.css", "manifest.webmanifest", "js/app.js", "js/analyse.js", "js/rendu.js",
  "js/modeles.js", "js/whisper-worker.js", "icones/icone-192.png", "icones/apple-touch-icon.png",
  "fonts/MontserratExtraBold.ttf", "fonts/MontserratMedium.ttf", "fonts/InterSemiBold.ttf", "fonts/BebasNeue-Regular.ttf",
  "fonts/Anton-Regular.ttf", "fonts/CormorantSemiBold.ttf", "fonts/PlayfairBold.ttf", "fonts/CourierPrime-Regular.ttf"];

self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS))); self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))));
  self.clients.claim();
});
// Réseau d'abord (pour recevoir les mises à jour), cache si hors connexion. Les modèles Whisper ne passent pas par ici.
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    const copie = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copie)); return r;
  }).catch(() => caches.match(e.request)));
});
