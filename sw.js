self.addEventListener('install', function (e) { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('push', function (e) {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  const title = (d && d.title) || 'منصة المتنبي في اللغة العربية';
  e.waitUntil(self.registration.showNotification(title, {
    body: (d && d.body) || '',
    dir: 'rtl',
    lang: 'ar',
    tag: (d && d.tag) || 'ustaz',
    renotify: true,
    data: { url: (d && d.url) || '/' }
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(clients.matchAll({ type: 'window' }).then(function (list) {
    for (let i = 0; i < list.length; i++) {
      if (list[i].url.indexOf(location.origin) === 0) { return list[i].focus(); }
    }
    return clients.openWindow(url);
  }));
});
