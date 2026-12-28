/* Svayu Service Worker Notification Action Handler
 * Imported by Workbox SW in production and registered directly in dev mode.
 */

// Reminder sent by the server. Always show something: Safari withdraws permission after a silent push.
self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch (_err) {
    // Show the generic reminder below
  }
  event.waitUntil(
    self.registration.showNotification(message.title || 'Svayu', {
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      body: 'You have a reminder. Open Svayu to see it.',
      ...message.options,
    })
  );
});

// The browser replaced this device's push address, so tell the server the new one.
self.addEventListener('pushsubscriptionchange', (event) => {
  const old = event.oldSubscription;
  if (!old) return; // The app renews the subscription when it next opens
  event.waitUntil(
    (async () => {
      const subscription =
        event.newSubscription ||
        (await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: old.options.applicationServerKey,
        }));
      await fetch('/api/push/renew', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: subscription.toJSON(), previousEndpoint: old.endpoint }),
      });
    })()
  );
});

// Records Taken, Snooze or Skip from a server reminder, with or without an open window.
async function savePushAction(notification, action) {
  const data = notification.data;
  let saved = false;
  try {
    const res = await fetch('/api/push/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: data.actionToken, action }),
    });
    saved = res.ok;
  } catch (_err) {
    // Offline
  }
  if (!saved) {
    // Put the reminder back so the dose is not silently left unrecorded
    await self.registration.showNotification(notification.title, {
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      body: data.saveFailedText,
      tag: notification.tag,
      requireInteraction: true,
      actions: notification.actions,
      data,
    });
    return;
  }
  const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clientList) {
    client.postMessage({ type: 'SVAYU_REMINDER_SAVED', data });
  }
}

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const action = event.action || 'open';
  const data = notification.data || {};
  notification.close();

  if (data.actionToken && action !== 'open') {
    event.waitUntil(savePushAction(notification, action));
    return;
  }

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
