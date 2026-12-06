// Service worker mínimo del panel: permite instalarlo como app y mostrar avisos. No guarda datos ni respuestas.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function () {});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (ls) {
    for (var i = 0; i < ls.length; i++) { if (/admin\.html/.test(ls[i].url) && 'focus' in ls[i]) return ls[i].focus(); }
    return self.clients.openWindow('admin.html');
  }));
});
