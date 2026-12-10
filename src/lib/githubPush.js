// This dedicated repo contains only the sender. The phone token never enters a secret or backup.
export const senderRepo = 'lordofblackwood/habits-push-sender';
const base = 'https://api.github.com/repos/' + senderRepo + '/actions/secrets';
const pairingKey = 'habit-divisions:actions-pairing';
const savedHash = 'habit-divisions:actions-synced';
export const pairing = () => JSON.parse(localStorage.getItem(pairingKey) || 'null');

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
async function api(token, path, method = 'GET', body) {
  const res = await fetch(base + path, { method, body, redirect: 'error', cache: 'no-store',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(15000) });
  if (method === 'DELETE' && res.status === 404) return;
  if (!res.ok) throw new Error([401,403,404].includes(res.status)
    ? 'Check the sender token, its expiration and its Secrets read/write permission.'
    : 'GitHub could not update this device. Try again when connected.');
  return res;
}

export async function preparePairing(value) {
  const token = value.trim();
  if (!token.startsWith('github_pat_')) throw new Error('Enter a fine-grained token for the sender repository.');
  const current = pairing();
  const { secrets } = await (await api(token, '?per_page=100')).json();
  if (current) {
    localStorage.setItem(pairingKey, JSON.stringify({ ...current, token }));
    localStorage.removeItem(savedHash);
    return current.vapid.publicKey;
  }
  const slot = [1,2,3,4].map(n => 'HABITS_DEVICE_' + n).find(name => !secrets.some(s => s.name === name));
  if (!slot) throw new Error('All four device slots are in use. Turn off reminders on an old device first.');
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign','verify']);
  const publicKey = base64url(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey)));
  const privateKey = (await crypto.subtle.exportKey('jwk', keys.privateKey)).d;
  localStorage.setItem(pairingKey, JSON.stringify({ token, slot, vapid: { publicKey, privateKey } }));
  return publicKey;
}

export async function uploadDevice(schedule) {
  const device = pairing();
  if (!device) throw new Error('Pair this device with the GitHub sender first.');
  const raw = new TextEncoder().encode(JSON.stringify({ ...schedule, vapid: device.vapid }));
  if (raw.length > 47000) throw new Error('This reminder schedule exceeds GitHub’s device secret size limit.');
  const hash = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)));
  if (localStorage.getItem(savedHash) === hash) return;
  const { key, key_id } = await (await api(device.token, '/public-key')).json();
  const { default: sodium } = await import('libsodium-wrappers');
  await sodium.ready;
  const b64 = sodium.base64_variants.ORIGINAL;
  const sealed = sodium.crypto_box_seal(raw, sodium.from_base64(key, b64));
  await api(device.token, '/' + device.slot, 'PUT', JSON.stringify({ key_id, encrypted_value: sodium.to_base64(sealed, b64) }));
  localStorage.setItem(savedHash, hash);
}

export async function removePairing() {
  const device = pairing();
  if (device) await api(device.token, '/' + device.slot, 'DELETE');
  localStorage.removeItem(pairingKey);
  localStorage.removeItem(savedHash);
}
