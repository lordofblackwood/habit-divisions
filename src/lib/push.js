import { pairing, preparePairing, removePairing, uploadDevice } from './githubPush.js';
import { upcoming, DAYS_AHEAD, LEAD_MINUTES } from './reminders.js';
import { todayKey, addDays } from './model.js';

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
export async function enablePush(senderToken) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Allow notifications in device settings to enable reminders.');
  const reg = await navigator.serviceWorker.ready;
  const githubKey = pushOrigin ? null : await preparePairing(senderToken);
  let subscription = await reg.pushManager.getSubscription();
  if (githubKey && subscription) {
    const raw = subscription.options.applicationServerKey;
    const current = raw && btoa(String.fromCharCode(...new Uint8Array(raw))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    if (current !== githubKey) { await subscription.unsubscribe(); subscription = null; }
  }
  if (!subscription) {
    const key = githubKey || await (await request('/key')).text();
    subscription = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  }
  if (!enabled()) localStorage.setItem(deviceKey, hex(crypto.getRandomValues(new Uint8Array(32))));
}
export function disablePush() {
  return serialize(async () => {
    const token = localStorage.getItem(deviceKey);
    if (!token) return;
    if (pushOrigin) await request('/schedule', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
    else await removePairing();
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
    const today = todayKey();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const from = addDays(today, DAYS_AHEAD);
    // Keep today's due items in the desired set while the sender is delivering.
    const items = upcoming(raw ? JSON.parse(raw) : fallback, today, -Infinity);
    const display = {};
    const ids = new Map();
    const jobs = [];
    const rules = new Map();
    const repeats = [];
    for (const item of items) {
      if (!ids.has(item.id)) {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token + ':' + item.id));
        const habit = hex(new Uint8Array(digest));
        ids.set(item.id, habit);
        rules.set(habit, { habit, start: item.start, days: 0 });
        repeats.push({ habit, start: item.start, from });
        const [year, month, day] = from.split('-').map(Number);
        display[habit] = { name: item.name, times: [], repeatFrom: new Date(year, month - 1, day, 0, item.start).getTime() - LEAD_MINUTES * 60000 };
      }
      const habit = ids.get(item.id);
      rules.get(habit).days |= 1 << item.offset;
      display[habit].times.push(item.at);
      jobs.push({ habit, at: item.at });
    }
    const cache = await caches.open(namesCache);
    const formatted = JSON.stringify(display);
    const previous = await cache.match(namesURL);
    if (!previous || (await previous.text()) !== formatted) await cache.put(namesURL, new Response(formatted));
    const reg = await navigator.serviceWorker.ready;
    const subscription = await reg.pushManager.getSubscription();
    if (!subscription) throw new Error('This device’s push subscription expired. Turn reminders off and enable them again.');
    if (!pushOrigin) {
      if (!pairing()) throw new Error('Turn reminders off and pair this device again.');
      await uploadDevice({ subscription, timeZone, today, rules: [...rules.values()] });
      return;
    }
    const body = JSON.stringify({ subscription, jobs, repeats, timeZone });
    if (body === signature) return;
    await request('/schedule', { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body });
    signature = body;
  });
}
