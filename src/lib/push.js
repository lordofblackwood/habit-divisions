import { upcoming } from './reminders.js';
import { todayKey } from './model.js';

export const pushOrigin = (import.meta.env.VITE_HABITS_PUSH_URL || '').replace(/\/$/, '');
const deviceKey = 'habit-divisions:push-device';
const namesCache = 'habit-divisions-reminder-display-v1';
const namesURL = new URL('reminder-display.json', document.baseURI).href;
const hex = bytes => Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
export const enabled = () => Boolean(localStorage.getItem(deviceKey));
let signature = '';
let chain = Promise.resolve();
function serialize(fn) {
  chain = chain.catch(() => {}).then(() => navigator.locks
    ? navigator.locks.request(deviceKey, fn) : fn());
  return chain;
}
async function request(path, options) {
  const response = await fetch(pushOrigin + path, { ...options, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('The reminder service could not save your schedule.');
  return response;
}
export async function enablePush() {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Allow notifications in device settings to enable reminders.');
  const reg = await navigator.serviceWorker.ready;
  let subscription = await reg.pushManager.getSubscription();
  if (!subscription) {
    const key = await (await request('/key')).text();
    subscription = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  }
  if (!enabled()) localStorage.setItem(deviceKey, hex(crypto.getRandomValues(new Uint8Array(32))));
}
export function disablePush() {
  return serialize(async () => {
    const token = localStorage.getItem(deviceKey);
    if (!token) return;
    await request('/schedule', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
    localStorage.removeItem(deviceKey);
    signature = '';
    await caches.delete(namesCache);
    const reg = await navigator.serviceWorker.ready;
    await (await reg.pushManager.getSubscription())?.unsubscribe();
  });
}
export function syncPush(fallback) {
  return serialize(async () => {
    const token = localStorage.getItem(deviceKey);
    if (!token) return;
    const raw = localStorage.getItem('habit-divisions:v1');
    const items = upcoming(raw ? JSON.parse(raw) : fallback, todayKey());
    const display = {};
    const ids = new Map();
    const jobs = [];
    for (const item of items) {
      if (!ids.has(item.id)) {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token + ':' + item.id));
        ids.set(item.id, hex(new Uint8Array(digest)));
      }
      const habit = ids.get(item.id);
      (display[habit] ??= { name: item.name, times: [] }).times.push(item.at);
      jobs.push({ habit, at: item.at });
    }
    const cache = await caches.open(namesCache);
    await cache.put(namesURL, new Response(JSON.stringify(display)));
    const reg = await navigator.serviceWorker.ready;
    const subscription = await reg.pushManager.getSubscription();
    if (!subscription) throw new Error('This device’s push subscription expired. Turn reminders off and enable them again.');
    const body = JSON.stringify({ subscription, jobs });
    if (body === signature) return;
    await request('/schedule', { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body });
    signature = body;
  });
}
