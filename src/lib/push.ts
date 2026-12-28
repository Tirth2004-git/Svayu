import { apiFetch, getAuthToken } from './api';
import { ensureReminderServiceWorker } from './notifications';

const STATE_KEY = 'svayu_push_state_v1'; // 'on' | 'signed_out'
const ENDPOINT_KEY = 'svayu_push_endpoint_v1';

export type PushStatus = 'on' | 'off' | 'blocked' | 'not_configured' | 'needs_install' | 'unsupported';

export function isAppleMobile(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    // iPadOS reports itself as a Mac
    (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
  );
}

function pushSupport(): 'ok' | 'needs_install' | 'unsupported' {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'ok';
  // iPhone and iPad expose push only to a web app opened from the Home Screen
  return isAppleMobile() ? 'needs_install' : 'unsupported';
}

function urlBase64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

function usesKey(subscription: PushSubscription, key: Uint8Array): boolean {
  const current = subscription.options.applicationServerKey;
  if (!current) return true;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((b, i) => b === key[i]);
}

async function getRegistration(): Promise<ServiceWorkerRegistration> {
  if (!(await ensureReminderServiceWorker())) throw new Error('This browser could not start background reminders.');
  return navigator.serviceWorker.ready;
}

async function saveSubscription(signedIn: boolean): Promise<void> {
  const config = await apiFetch<{ configured: boolean; publicKey?: string }>('/api/push/config');
  if (!config.configured || !config.publicKey) {
    throw new Error('Closed-app reminders are not set up on the server yet.');
  }
  const key = urlBase64ToBytes(config.publicKey);
  const { pushManager } = await getRegistration();
  let subscription = await pushManager.getSubscription();
  if (subscription && !usesKey(subscription, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const previousEndpoint = localStorage.getItem(ENDPOINT_KEY) || undefined;
  // The app opens signed out, so until sign-in it may only refresh the device it already registered.
  await apiFetch(signedIn || !previousEndpoint ? '/api/push/subscribe' : '/api/push/renew', {
    method: 'POST',
    body: JSON.stringify({ subscription: subscription.toJSON(), previousEndpoint }),
  });
  localStorage.setItem(ENDPOINT_KEY, subscription.endpoint);
  localStorage.setItem(STATE_KEY, 'on');
}

export async function getPushStatus(): Promise<PushStatus> {
  const support = pushSupport();
  if (support !== 'ok') return support;
  const config = await apiFetch<{ configured: boolean }>('/api/push/config');
  if (!config.configured) return 'not_configured';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted' || localStorage.getItem(STATE_KEY) !== 'on') return 'off';
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ? 'on' : 'off';
}

/** Call from a tap: browsers only show the permission prompt in response to one. */
export async function enablePush(): Promise<void> {
  const support = pushSupport();
  if (support === 'needs_install') throw new Error('Add Svayu to your Home Screen and open it from there first.');
  if (support === 'unsupported') throw new Error('This browser does not support closed-app reminders.');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are not allowed for Svayu.');
  await saveSubscription(true);
}

export async function disablePush(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  const endpoint = subscription?.endpoint || localStorage.getItem(ENDPOINT_KEY);
  // The browser is unsubscribed first, so reminders stop even if the server cannot be reached.
  await subscription?.unsubscribe();
  localStorage.removeItem(STATE_KEY);
  localStorage.removeItem(ENDPOINT_KEY);
  if (endpoint) await apiFetch('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint }) });
}

/** Renews this device's subscription when the app opens, because browsers replace or drop them over time. */
export async function syncPush(): Promise<void> {
  const state = localStorage.getItem(STATE_KEY);
  const signedIn = Boolean(getAuthToken());
  if (!state || (state === 'signed_out' && !signedIn)) return;
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
  await saveSubscription(signedIn);
}

/** Stops one person's medicine names appearing after they sign out. Signing in turns reminders on again. */
export async function pausePushOnSignOut(): Promise<void> {
  const endpoint = localStorage.getItem(ENDPOINT_KEY);
  if (localStorage.getItem(STATE_KEY) !== 'on' || !endpoint) return;
  localStorage.setItem(STATE_KEY, 'signed_out');
  await apiFetch('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint }) });
}

export async function sendTestPush(): Promise<number> {
  const res = await apiFetch<{ delaySeconds: number }>('/api/push/test', {
    method: 'POST',
    body: JSON.stringify({ endpoint: localStorage.getItem(ENDPOINT_KEY) || '' }),
  });
  return res.delaySeconds;
}
