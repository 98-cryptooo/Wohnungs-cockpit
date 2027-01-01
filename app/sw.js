// Service Worker: Cache-first fuer die App-Shell, alle Pfade relativ (GitHub Pages Unterpfad).
// Bei jeder Aenderung an der App die Version hochzaehlen, damit der Cache erneuert wird.
// Der Origin wird mit anderen Apps geteilt: nur eigene Caches (Praefix cockpit-shell-) anfassen.
const PREFIX = 'cockpit-shell-';
const VERSION = PREFIX + 'v39';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './js/state.js',
  './js/util.js',
  './js/calendar.js',
  './js/config.js',
  './js/live.js',
  './js/poll.js',
  './js/places.js',
  './js/liveCore.js',
  './js/settings.js',
  './js/settingsui.js',
  './js/weather.js',
  './js/cook.js',
  './js/core.js',
  './js/household.js',
  './js/setup.js',
  './js/sync.js',
  './js/confirm.js',
  './js/night.js',
  './js/standby.js',
  './js/commute.js',
  './js/device.js',
  './js/info.js',
  './js/leave.js',
  './js/light.js',
  './js/nav.js',
  './js/sheet.js',
  './js/shopui.js',
  './js/spring.js',
  './js/tasksui.js',
  './js/today.js',
  './js/views.js',
  './js/wake.js',
  './js/tasks.js',
  './js/reminders.js',
  './js/meals.js',
  './js/mealsui.js',
  './js/recipeimport.js',
  './js/recipesui.js',
  './js/recipeimage.js',
  './js/nutrition.js',
  './js/notify.js',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Netzwerkabfragen (Sync, Wetter, Arbeitsweg) nie abfangen
  event.respondWith(
    caches.open(VERSION).then((c) => c.match(req, { ignoreSearch: true })).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => (req.mode === 'navigate'
        ? caches.open(VERSION).then((c) => c.match('./index.html'))
        : Response.error()));
    })
  );
});

// Benachrichtigung vom Server (Edge Function notify). Inhalt: {title, body, tag}.
self.addEventListener('push', (event) => {
  let msg = {};
  try { msg = event.data ? event.data.json() : {}; } catch (e) { msg = {}; }
  const title = typeof msg.title === 'string' && msg.title ? msg.title.slice(0, 80) : 'Cockpit';
  const body = typeof msg.body === 'string' ? msg.body.slice(0, 400) : 'Neuer Eintrag';
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: 'cockpit-' + (typeof msg.tag === 'string' ? msg.tag.slice(0, 20) : 'neu') + '-' + Date.now(),
    data: { url: './' }
  }));
});

// Antippen der Benachrichtigung: offenes Cockpit nach vorne holen, sonst oeffnen
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL('./', self.registration.scope).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const hit = list.find((c) => c.url.indexOf(self.registration.scope) === 0);
    if (hit) return hit.focus();
    return self.clients.openWindow(url);
  }));
});
