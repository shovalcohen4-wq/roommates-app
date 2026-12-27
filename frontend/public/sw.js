// מקבל התראות Push ומציג אותן כשהאפליקציה סגורה או ברקע. אין כאן שמירת דפים במטמון
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let n = {};
  try { n = e.data.json(); } catch { /* הודעה ריקה */ }
  e.waitUntil((async () => {
    // כשהאפליקציה פתוחה מול העיניים, הפעמון מתעדכן ואין צורך בהתראת מערכת
    const open = await self.clients.matchAll({ type: 'window' });
    if (open.some((c) => c.visibilityState === 'visible')) return;
    await self.registration.showNotification(n.title || 'דירה משותפת', {
      body: n.body || '', dir: 'rtl', lang: 'he', icon: '/icon-192.png', tag: n.id, data: { link: n.link },
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const link = e.notification.data && e.notification.data.link;
  const url = new URL(typeof link === 'string' && /^\/[^/\\]/.test(link) ? link : '/', self.location.origin).href;
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    if (!open) return self.clients.openWindow(url);
    await open.focus();
    return open.navigate(url);
  })());
});
