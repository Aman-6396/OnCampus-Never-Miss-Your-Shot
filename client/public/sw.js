/**
 * OnCampus service worker — handles incoming Web Push events only. It does
 * not do any offline caching; that's a separate concern this module doesn't
 * need to solve.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = { title: 'OnCampus', body: 'You have a placement update.', url: '/portal/notifications' };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    // Non-JSON payload — fall back to the defaults above rather than failing silently.
  }

  const options = {
    body: data.body,
    icon: '/brand/oncampus-icon.png',
    badge: '/brand/oncampus-icon.png',
    tag: data.tag || 'oncampus-notification',
    data: { url: data.url || '/portal/notifications' },
    renotify: true
  };

  event.waitUntil(self.registration.showNotification(data.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/portal/notifications';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(targetUrl) && 'focus' in client) return client.focus();
      }
      // Focus any open tab of the app if the exact URL isn't already open.
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate?.(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
