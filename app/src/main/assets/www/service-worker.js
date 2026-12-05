/* =========================================================
   Chronocarp — Service Worker
   Guarda en caché todos los archivos de la app para que
   funcione sin conexión una vez instalada.
   Al publicar cambios, sube el número de CACHE_VERSION.
   ========================================================= */

const CACHE_VERSION = 'chronocarp-v138';

const APP_FILES = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './map.js',
  './lib/leaflet/leaflet.js',
  './lib/leaflet/leaflet.css',
  './i18n.js',
  './i18n-en.js',
  './i18n-fr.js',
  './i18n-de.js',
  './i18n-it.js',
  './i18n-pt.js',
  './i18n-nl.js',
  './i18n-pl.js',
  './i18n-cs.js',
  './i18n-hu.js',
  './i18n-ro.js',
  './baits.js',
  './bait-icons.js',
  './logo-data.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-48.png',
  './icons/logo.png',
  './img/alarms/delkim-evr.png',
  './img/alarms/delkim-txid.png',
  './sounds/aplausos.mp3',
  './sounds/firma.mp3',
  './img/alarms/fox-micron-mx.png',
  './img/alarms/fox-micron-rxplus.png',
  './img/alarms/nash-siren-r3.png',
  './img/alarms/nash-siren-r4.png',
  './img/brands/delkim.png',
  './img/brands/fox.png',
  './img/brands/nash.png'
];

// Instalación: precarga de todos los archivos
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting())
  );
});

// Activación: elimina cachés de versiones anteriores
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Peticiones: primero caché (funciona sin cobertura); si no está, red y se guarda
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(cached => {
      if (cached) return cached;
      return fetch(req).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then(cache => cache.put(req, copy));
        }
        return res;
      }).catch(() => req.mode === 'navigate' ? caches.match('./index.html') : undefined);
    })
  );
});
