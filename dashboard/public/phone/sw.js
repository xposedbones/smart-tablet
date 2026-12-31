self.addEventListener('push', event => {
  const { title, location } = event.data.json();
  event.waitUntil(self.registration.showNotification(title || 'Home HQ', {
    body: location + ' · Tap for driving directions',
    data: { location }, icon: '/icon-192.png'
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const destination = encodeURIComponent(event.notification.data.location);
  event.waitUntil(self.clients.openWindow('https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + destination));
});
