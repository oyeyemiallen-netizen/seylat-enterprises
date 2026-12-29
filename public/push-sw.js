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
  event.waitUntil((async () => {
    // While the person is looking at the app, it shows and sounds the alert itself. (Apple's browsers require
    // every push to be shown.)
    const apple = /iPhone|iPad|Macintosh(?!.*(Chrome|Firefox))/.test(self.navigator.userAgent);
    const staff = String(data.url || '/').startsWith('/admin');
    const open = apple ? [] : await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (open.some(c => c.focused && c.visibilityState === 'visible' && new URL(c.url).pathname.startsWith('/admin') === staff)) return;
    await self.registration.showNotification(data.title || 'Seylat Enterprises', {
      body: data.body || 'You have a new message.',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      // The same message shown twice replaces itself instead of appearing again.
      tag: data.tag || undefined,
      silent: data.silent === '1',
      data: { url: data.url || '/' },
    });
  })());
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
