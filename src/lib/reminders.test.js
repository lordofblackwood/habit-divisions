import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, normalizeState, toggleEntry, archiveHabit } from './model.js';
import { usualStart, upcoming } from './reminders.js';

test('most frequent half hour starts at the first observed check-in, including across midnight', () => {
  assert.equal(usualStart([1085,1090,1100,750]),1085);
  assert.equal(usualStart([1438,5,10]),1438);
  assert.equal(usualStart([60,780,1080]),null);
  assert.equal(usualStart([10,12]),null);
});
test('only same-day completions contribute times, and unchecking removes the observation', () => {
  let state = createInitialState('2026-01-05');
  const now = new Date(2026,0,7,18,5);
  state = toggleEntry(state,'gym','2026-01-06',now);
  state = toggleEntry(state,'gym','2026-01-07',now);
  assert.deepEqual(state.checkinMinutes,{'2026-01-07':{gym:1085}});
  assert.deepEqual(normalizeState(state),state);
  assert.deepEqual(toggleEntry(state,'gym','2026-01-07',now).checkinMinutes,{});
});
test('lead crosses midnight and skips checked days, met targets and archived habits', () => {
  let state = createInitialState('2026-01-05');
  for (const [day,min] of [[5,5],[6,8],[7,12]])
    state = toggleEntry(state,'gym','2026-01-0'+day,new Date(2026,0,day,0,min));
  const now = new Date(2026,0,7,12).getTime();
  const first = s => upcoming(s,'2026-01-07',now)[0]?.at;
  assert.equal(first(state),new Date(2026,0,7,23,50).getTime());
  state=toggleEntry(state,'gym','2026-01-08',new Date(2026,0,8,0,10));
  assert.equal(first(state),new Date(2026,0,11,23,50).getTime());
  assert.equal(first(archiveHabit(state,'gym','2026-01-08')),undefined);
});

test('new check-ins move the established window only when the competing cluster wins', () => {
  const initial = [1085, 1090, 1100];
  assert.equal(usualStart([...initial,600,605,608]),1085);
  assert.equal(usualStart([...initial,600,605,608,610]),600);
});
