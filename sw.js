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

/* ------------------------------------------------------------------
   التثبيت كتطبيق: لازم عامل الخدمة يكون عنده معالج fetch.
   السياسة: الشبكة الأول دايمًا. الكاش للاحتياطي وقت انقطاع الشبكة فقط،
   وبيحفظ ملفات ثابتة (css/js/صور) مش صفحات HTML ولا طلبات Supabase،
   عشان الدخول والبيانات والتحديثات ما تبقاش قديمة.
   ------------------------------------------------------------------ */
const USTAZ_CACHE = 'ustaz-static-v1';
const USTAZ_STATIC = /\.(?:css|js|mjs|png|jpg|jpeg|webp|gif|svg|ico|woff2?)$/i;

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  /* أي طلب خارج الموقع (Supabase وغيره) يروح للشبكة مباشرة بدون كاش */
  if (url.origin !== self.location.origin) return;
  if (/^\/(rest|auth|realtime|storage|functions)\//.test(url.pathname)) return;
  /* صفحات HTML والمسارات: الشبكة زي العادي، بدون أي تدخل */
  if (req.mode === 'navigate' || !USTAZ_STATIC.test(url.pathname)) return;
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(USTAZ_CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) { return hit || Response.error(); });
    })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return (k !== USTAZ_CACHE && k.indexOf('ustaz-') === 0) ? caches.delete(k) : null;
      }));
    })
  );
});
