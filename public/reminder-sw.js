/* Svayu Service Worker Notification Action Handler
 * Imported by Workbox SW in production and registered directly in dev mode.
 */

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const action = event.action || 'open';
  const data = notification.data || {};
  notification.close();

  const payload = {
    type: 'SVAYU_REMINDER_ACTION',
    action,
    data,
    timestamp: Date.now(),
  };

  event.waitUntil(
    (async () => {
      // Broadcast to any open tab/window via BroadcastChannel
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('svayu-reminder-actions');
        ch.postMessage(payload);
        ch.close();
      }

      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      if (action === 'open' || !action) {
        for (const client of clientList) {
          if ('focus' in client) {
            await client.focus();
            client.postMessage(payload);
            return;
          }
        }
        if (self.clients.openWindow) {
          await self.clients.openWindow(data.url || '/');
        }
        return;
      }

      // For Taken / Completed / Snooze / Skip, notify all open clients or persist directly if closed
      if (clientList.length > 0) {
        for (const client of clientList) {
          client.postMessage(payload);
        }
      } else if (data.endpoint && data.body) {
        // App closed: attempt direct backend API update best-effort
        const body = Object.assign({}, data.body);
        if (action === 'taken') body.status = 'taken';
        else if (action === 'completed') body.status = 'completed';
        else if (action === 'skip') body.status = data.channel === 'medicine' ? 'skipped_instructed' : 'skipped';
        else if (action.startsWith('snooze-')) {
          const mins = Number(action.split('-')[1]) || 10;
          body.status = data.channel === 'medicine' ? 'delayed' : 'snoozed';
          body.snoozeMinutes = mins;
        }
        try {
          await fetch(data.endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
        } catch (_err) {
          // Offline — will reconcile on next app open
        }
      }
    })()
  );
});
