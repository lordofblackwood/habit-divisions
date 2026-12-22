import test from 'node:test';
import assert from 'node:assert/strict';
import {
  archiveHabit, createInitialState, divisionSummary, fillTrainingDays, normalizeState,
  restoreHabit, saveHabit, toggleEntry, weeklySummary,
} from './model.js';

const monday = '2026-01-05';
const tuesday = '2026-01-06';
const nextWeek = '2026-01-12';
const both = { gym: new Set([monday]), running: new Set([monday]) };

test('Powerlevel fills missing days, preserving manual check-ins and reminder times', () => {
  const now = new Date(2026, 0, 5, 8, 15);
  const manual = toggleEntry(toggleEntry(createInitialState(monday), 'gym', monday, now), 'writing', monday, now);
  const result = fillTrainingDays(manual, both, monday);
  assert.deepEqual(manual.entries[monday], { gym: true, writing: true });
  assert.deepEqual(result.entries[monday], { gym: true, writing: true, running: true });
  assert.deepEqual(result.checkinMinutes, { [monday]: { gym: 495, writing: 495 } });
  assert.equal(fillTrainingDays(result, both, monday), result);
  assert.equal(fillTrainingDays(result, {}, monday), result);
});

test('a missed week backfills like manual check-ins, including division credit', () => {
  const state = createInitialState(nextWeek);
  const auto = fillTrainingDays(state, both, nextWeek);
  const manual = toggleEntry(toggleEntry(state, 'gym', monday), 'running', monday);
  assert.equal(weeklySummary(auto, monday).completed, 2);
  assert.ok(divisionSummary(auto, nextWeek).score > divisionSummary(state, nextWeek).score);
  assert.deepEqual(divisionSummary(auto, nextWeek), divisionSummary(manual, nextWeek));
  assert.deepEqual(normalizeState(auto, nextWeek), auto);
});

test('undo survives backup, reload and a pending sync, separately for each habit', () => {
  const original = fillTrainingDays(createInitialState(monday), both, monday);
  const undone = toggleEntry(original, 'gym', monday);
  const restored = normalizeState(JSON.parse(JSON.stringify(undone)), monday);
  assert.deepEqual(restored.entries, { [monday]: { running: true } });
  assert.equal(fillTrainingDays(restored, both, monday), restored);
  const none = toggleEntry(restored, 'running', monday);
  const rechecked = toggleEntry(none, 'gym', monday);
  assert.deepEqual(fillTrainingDays(rechecked, both, monday).entries, { [monday]: { gym: true } });
  assert.deepEqual(toggleEntry(rechecked, 'running', monday), original);
  const manualUndo = toggleEntry(toggleEntry(createInitialState(monday), 'gym', monday), 'gym', monday);
  assert.deepEqual(fillTrainingDays(manualUndo, both, monday).entries, restored.entries);
});

test('only valid active training days count, even after renaming, archiving or restoring', () => {
  let state = saveHabit(createInitialState(monday), { id: 'gym', name: 'Strength' }, monday);
  state = restoreHabit(archiveHabit(state, 'gym', tuesday), 'gym', nextWeek);
  const days = {
    gym: new Set([monday, tuesday, '2026-01-10', nextWeek, '2026-01-13', '2025-02-29', null]),
    running: new Set([tuesday]), writing: new Set([monday]), agpeya: new Set([tuesday]),
  };
  assert.deepEqual(fillTrainingDays(state, days, nextWeek).entries, {
    [monday]: { gym: true }, [tuesday]: { running: true }, [nextWeek]: { gym: true },
  });
  const custom = { ...state, habits: [{ ...state.habits[0], origin: 'custom' }] };
  assert.equal(fillTrainingDays(custom, days, nextWeek), custom);
});

test('malformed skip metadata cannot erase check-ins or suppress other habits', () => {
  const state = toggleEntry(createInitialState(monday), 'gym', monday);
  const trainingSkips = {
    [monday]: { gym: true, running: 'true', writing: true },
    [tuesday]: { running: true }, '2025-02-29': { gym: true }, '2025-02-28': null,
  };
  assert.deepEqual(normalizeState({ ...state, trainingSkips }, monday), state);
});
