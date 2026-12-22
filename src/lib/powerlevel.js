// Read-only subset of gamify-gym/public/shared/sync.mjs. Only dates leave this module.
const ENDPOINT = 'https://powerlevel-sync.micak27.chatgpt.site/api/history/';
const SOURCES = ['accessory', 'bulgarian', 'bodyweight', 'amrap', 'smolov'];
const utf8 = new TextEncoder();
const decode = value => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));

export function connectionCode(value) {
  const code = value.trim();
  // The 32-byte key has 43 unpadded base64url characters, including two zero pad bits.
  if (!/^pl1_[\w-]{42}[AEIMQUYcgkosw048]$/.test(code)) {
    throw new Error('Copy the complete connection code from Powerlevel’s Sync tab.');
  }
  return code;
}

function collectDays(snapshot, source, days) {
  if (snapshot?.schema !== 1 || snapshot.source !== source || !Array.isArray(snapshot.events)) {
    throw new Error('Unrecognized tracker history.');
  }
  for (const event of snapshot.events) {
    if (event?.source !== source || event.countsDay !== true || typeof event.date !== 'string' ||
        typeof event.exercise !== 'string' || !event.exercise || event.outcome === 'skipped') continue;
    if (source === 'accessory') {
      if (event.exercise.toLowerCase() === 'running') {
        if (event.outcome === 'success' && event.success === true &&
            Number.isFinite(event.sets) && event.sets > 0 && Number.isFinite(event.reps) && event.reps > 0) {
          days.running.add(event.date);
        }
        continue; // A run alone never earns Gym.
      }
      if (!['success', 'failure'].includes(event.outcome)) continue;
    } else if (source === 'bodyweight') {
      if (!Array.isArray(event.actualReps) || !event.actualReps.some(n => Number.isInteger(n) && n > 0)) continue;
    } else if (!['completed', 'failed'].includes(event.outcome)) continue;
    days.gym.add(event.date);
  }
}

export async function readTrainingDays(value, fetcher = fetch) {
  const code = connectionCode(value);
  const key = await crypto.subtle.importKey('raw', decode(code.slice(4)), 'AES-GCM', false, ['decrypt']);
  const digest = await crypto.subtle.digest('SHA-256', utf8.encode('powerlevel-auth:' + code));
  const auth = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const days = { gym: new Set(), running: new Set() };
  const available = [], failed = [];
  // Each tracker publishes independently. A new connection can have only one tracker.
  await Promise.all(SOURCES.map(async source => {
    try {
      const response = await fetcher(ENDPOINT + source, {
        method: 'GET', headers: { Authorization: 'Bearer ' + auth },
        cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000),
      });
      if (response.status === 404) return;
      if (!response.ok) throw new Error('Tracker unavailable.');
      const body = await response.json();
      if (body?.version !== 1 || typeof body.iv !== 'string' || typeof body.ciphertext !== 'string') {
        throw new Error('Invalid history.');
      }
      const data = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: decode(body.iv), additionalData: utf8.encode(source) },
        key, decode(body.ciphertext),
      );
      collectDays(JSON.parse(new TextDecoder().decode(data)), source, days);
      available.push(source);
    } catch {
      failed.push(source);
    }
  }));
  return { days, available, failed };
}
