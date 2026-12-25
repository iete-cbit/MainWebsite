/* Shows chat notifications. A push carries no content; the message is asked from this website itself. */
self.addEventListener('push', (event) => {
  event.waitUntil(
    fetch('/api/chat?action=alert', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .catch(() => ({ title: 'New chat message', body: 'Open your chats to read it.', url: '/chats', tag: 'chats' }))
      .then((alert) =>
        self.registration.showNotification(alert.title, {
          body: alert.body,
          tag: alert.tag,
          renotify: true,
          icon: '/IETE_Logo.png',
          data: { url: alert.url },
        })
      )
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/chats', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).pathname.startsWith('/chats'));
      if (!open) return self.clients.openWindow(url);
      open.postMessage({ openChat: new URL(url).pathname });
      return open.focus();
    })
  );
});
