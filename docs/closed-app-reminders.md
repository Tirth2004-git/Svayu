# Medicine reminders when the app is closed

The server checks every 15 seconds for due medicines and sends a Web Push message to each device where the
patient turned reminders on (Smart Reminders > Notification Settings).

## Settings the server needs

1. Run `npm install`, then `npm run push:keys`. It prints a public and a private key.
2. Add these to the server's environment or `.env` file. Never commit the private key.

| Setting | Value |
| --- | --- |
| `VAPID_PUBLIC_KEY` | The public key |
| `VAPID_PRIVATE_KEY` | The private key |
| `VAPID_SUBJECT` | `mailto:` plus a support email address, or an `https://` address for the app |

Keep the same keys for good. If they change, each device must open Svayu again before it gets reminders.

## Hosting

- The app must be served over HTTPS.
- One copy of the server must run all the time. Hosting that sleeps when nobody visits sends nothing while asleep.
- The server must be able to reach `fcm.googleapis.com`, `*.push.apple.com`,
  `*.push.services.mozilla.com` and `*.notify.windows.com`.

## What does not work

- iPhone and iPad need iOS 16.4 or later, with Svayu added to the Home Screen and opened from there. Apple shows
  no Taken, Snooze or Skip buttons, so a tap opens the app instead.
- Chrome shows at most two buttons on a notification, so Skip has to be chosen inside the app there.
- Custom sounds and the spoken reminder play only while the app is open.
- On a computer, the browser must still be running, even with no window open.
- An Android app that was force-stopped, or a phone with strict battery saving, may not get reminders.
- A phone that is off or offline gets a due reminder only if it reconnects before the missed-dose time (30 minutes
  by default). A missed-dose alert is kept for up to 2 more hours.
- Meal, water and family-member reminders still need the app to be open.
