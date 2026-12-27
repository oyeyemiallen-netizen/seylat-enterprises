/*
 * Shows SEYLAT alerts on the device, including when the app is closed, and opens the right screen when one
 * is tapped. It keeps no copies of pages or data, so it can never show an out-of-date shop.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let message = {};
  try { message = event.data ? event.data.json() : {}; } catch { /* not a SEYLAT message */ }
  const data = message.data || message.notification || {};
  event.waitUntil(
    self.registration.showNotification(data.title || 'Seylat Enterprises', {
      body: data.body || 'You have a new message.',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      // The same message shown twice replaces itself instead of appearing again.
      tag: data.tag || undefined,
      data: { url: data.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
  if (target.origin !== self.location.origin) return;
  const isAdmin = url => new URL(url).pathname.startsWith('/admin');
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const same = open.find(c => isAdmin(c.url) === isAdmin(target.href));
    if (!same) return self.clients.openWindow(target.href);
    same.postMessage({ type: 'seylat-open', url: target.pathname + target.search });
    return same.focus();
  })());
});
