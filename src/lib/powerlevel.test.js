import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { connectionCode, readTrainingDays } from './powerlevel.js';
import { createInitialState, fillTrainingDays } from './model.js';

const key = randomBytes(32);
const code = 'pl1_' + key.toString('base64url');
const auth = 'Bearer ' + createHash('sha256').update('powerlevel-auth:' + code).digest('hex');
const run = { exercise: 'running', outcome: 'success', success: true, sets: 2, reps: 5, countsDay: true };
const lift = { exercise: 'benchPress', outcome: 'completed', countsDay: true };
const day = '2026-01-07';

// Generate independent, source-bound envelopes with the same format as the Powerlevel relay.
function encrypted(source, events, overrides = {}) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(source));
  const snapshot = { schema: 1, source, events: events.map(e => ({ source, date: day, ...e })), ...overrides };
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(snapshot)), cipher.final(), cipher.getAuthTag()]);
  return Response.json({ version: 1, iv: iv.toString('base64url'), ciphertext: ciphertext.toString('base64url') });
}

const missing = () => new Response(null, { status: 404 });
const sourceOf = url => url.split('/').at(-1);

test('Powerlevel accepts canonical codes only and never sends a mistyped code', async () => {
  assert.equal(connectionCode('  ' + code + '\n'), code);
  let calls = 0;
  for (const bad of ['', code.slice(0, -1), code.slice(0, -1) + 'B', code + '=', code.slice(4)]) {
    await assert.rejects(readTrainingDays(bad, () => { calls++; }), /connection code/);
  }
  assert.equal(calls, 0);
});

test('read-only sync separates run days, lifting days and mixed days across all trackers', async () => {
  const requests = [];
  const { days, failed, available } = await readTrainingDays(code, async (url, options) => {
    requests.push([url, options]);
    const source = sourceOf(url);
    if (source === 'accessory') return encrypted(source, [
      run, run, { ...run, date: '2026-01-08', exercise: 'Running' },
      { ...run, date: '2026-01-08', exercise: 'curl' },
      { ...run, date: '2026-01-09', outcome: 'failure', success: false },
      { ...run, date: '2026-01-10', outcome: 'skipped', countsDay: false },
      { ...run, date: '2026-01-11', reps: 0 },
      { ...run, date: '2026-01-12', exercise: 'press', outcome: 'failure', success: false },
      { ...run, date: '2026-01-13', exercise: 'curl', outcome: 'skipped' },
      { ...run, date: '2026-01-14', source: 'amrap' },
    ]);
    if (source === 'bulgarian') return encrypted(source, [{ ...lift, date: '2026-01-08' }, { ...lift, date: '2026-01-16', outcome: 'failed' }]);
    if (source === 'bodyweight') return encrypted(source, [
      { exercise: 'push-up', countsDay: true, date: '2026-01-10', actualReps: [0, 4] },
      { exercise: 'push-up', countsDay: false, actualReps: [0] },
    ]);
    if (source === 'amrap') return encrypted(source, [{ ...lift, date: '2026-01-13', id: 'amrap:benchPress:2026-01-12' }]);
    return encrypted(source, [{ ...lift, date: '2026-01-14' }, { ...lift, outcome: 'skipped', countsDay: false }]);
  });
  assert.equal(requests.length, 5);
  for (const [url, options] of requests) {
    assert.ok(url.startsWith('https://powerlevel-sync.micak27.chatgpt.site/api/history/'));
    assert.equal(options.method, 'GET');
    assert.equal(options.cache, 'no-store');
    assert.deepEqual(options.headers, { Authorization: auth });
    assert.equal(options.body, undefined);
    assert.ok(!JSON.stringify([url, options]).includes(code));
  }
  assert.deepEqual(failed, []);
  assert.deepEqual(available.sort(), ['accessory', 'amrap', 'bodyweight', 'bulgarian', 'smolov']);
  assert.deepEqual([...days.running].sort(), [day, '2026-01-08']);
  assert.deepEqual([...days.gym].sort(), ['2026-01-08', '2026-01-10', '2026-01-12', '2026-01-13', '2026-01-14', '2026-01-16']);
});

test('bad, missing and offline sources never block valid dates or erase prior credit', async () => {
  const result = await readTrainingDays(code, async url => {
    switch (sourceOf(url)) {
      case 'accessory': return encrypted('accessory', [run]);
      case 'bulgarian': return encrypted('smolov', [lift]);
      case 'bodyweight': return encrypted('bodyweight', [], { source: 'accessory' });
      case 'amrap': throw new Error('offline');
      default: return missing();
    }
  });
  assert.deepEqual(result.failed.sort(), ['amrap', 'bodyweight', 'bulgarian']);
  assert.deepEqual(result.available, ['accessory']);
  const state = fillTrainingDays(createInitialState(day), result.days, day);
  assert.deepEqual(state.entries, { [day]: { running: true } });
  const offline = await readTrainingDays(code, async () => new Response(null, { status: 503 }));
  assert.equal(offline.failed.length, 5);
  assert.equal(fillTrainingDays(state, offline.days, day), state);
  const none = await readTrainingDays(code, missing);
  assert.deepEqual(none.available, []);
  assert.deepEqual(none.failed, []);
});
