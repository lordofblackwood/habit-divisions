import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { expandDue, readRepeats } from './recurrence.js';

test('the closed-app queue extends past its first month, handles DST, and skips a missed backlog', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE jobs (device, habit, at, PRIMARY KEY(device, habit, at)); CREATE TABLE repeats (device, habit, start, zone, date, next)');
  const zone = 'America/New_York', from = '2026-03-07', habit = 'a'.repeat(64);
  const [rule] = readRepeats([{habit,start:1085,from}],zone,Date.parse('2026-02-07T18:00:00Z'));
  db.prepare('INSERT INTO repeats VALUES(?,?,?,?,?,?)').run('test',habit,rule.start,zone,from,rule.first);
  for (const date of ['2026-03-07','2026-03-08','2026-05-10']) expandDue(db,Date.parse(date+'T20:00:00Z'));
  const times = db.prepare('SELECT at FROM jobs ORDER BY at').all().map(row=>new Date(row.at).toISOString());
  assert.deepEqual(times,['2026-03-07T22:50:00.000Z','2026-03-08T21:50:00.000Z','2026-05-10T21:50:00.000Z']);
  db.close();
});
