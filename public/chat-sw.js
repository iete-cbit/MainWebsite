/* Shows chat notifications, also while the website is closed. See api/_lib/push.js for what is sent. */
self.addEventListener('install', () => self.skipWaiting());

const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });
const tellPages = (message) => windows().then((open) => open.forEach((page) => page.postMessage(message)));
const setCount = (count) =>
  Promise.resolve(count ? self.navigator.setAppBadge?.(count) : self.navigator.clearAppBadge?.()).catch(() => {});

function readAlert(event) {
  try {
    return event.data.json();
  } catch {
    return { title: 'New chat message', body: 'Open your chats to read it.', url: '/chats', tag: 'chats' };
  }
}

self.addEventListener('push', (event) => {
  const alert = readAlert(event);
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(alert.title, {
        body: alert.body,
        tag: alert.tag, // one notification per chat
        renotify: true, // and a sound for every message in it
        icon: alert.icon || '/images/app-192.png',
        badge: '/images/app-badge.png',
        vibrate: [180, 80, 180],
        timestamp: alert.at || Date.now(),
        data: { url: alert.url, chat: alert.chat },
        actions: alert.chat
          ? [{ action: 'reply', title: 'Reply' }, { action: 'read', title: 'Mark as read' }]
          : [],
      }),
      alert.chat && setCount(alert.waiting),
      tellPages({ chatNews: true }),
    ])
  );
});

const markAsRead = (id) =>
  fetch('/api/chat?action=act', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, what: 'read' }),
  })
    .catch(() => {})
    .then(() => self.registration.getNotifications())
    .then((left) => Promise.all([setCount(left.filter((n) => n.data?.chat).length), tellPages({ chatNews: true })]));

self.addEventListener('notificationclick', (event) => {
  const { url = '/chats', chat } = event.notification.data || {};
  event.notification.close();
  if (event.action === 'read') {
    event.waitUntil(markAsRead(chat));
    return;
  }
  event.waitUntil(
    windows().then((open) => {
      const chats = open.find((page) => new URL(page.url).pathname.startsWith('/chats'));
      if (!chats) return self.clients.openWindow(url);
      chats.postMessage({ openChat: url });
      return chats.focus();
    })
  );
});
