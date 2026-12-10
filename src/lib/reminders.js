import { addDays, weekStart, weeklySummary } from './model.js';

export const LEAD_MINUTES = 15;
export const DAYS_AHEAD = 28;

// Anchor windows at observed minutes, including windows spanning midnight.
// Keep the established window on a tie. Only stronger evidence moves it.
export function usualStart(samples) {
  if (samples.length < 3) return null;
  let best = null, bestCount = 0;
  const counts = new Map();
  for (const [index, minute] of samples.entries()) {
    if (!counts.has(minute)) {
      counts.set(minute, samples.slice(0, index).filter(m => (m - minute + 1440) % 1440 < 30).length);
    }
    for (const [start, count] of counts) {
      if ((minute - start + 1440) % 1440 < 30) counts.set(start, count + 1);
    }
    bestCount = counts.get(best) ?? 0;
    for (const [start, count] of counts) {
      if (count > bestCount) { best = start; bestCount = count; }
    }
  }
  return bestCount >= 2 ? best : null;
}

export function upcoming(state, today, now = Date.now()) {
  const reminders = [];
  const dates = Object.keys(state.checkinMinutes ?? {}).sort().slice(-90);
  const current = weeklySummary(state, today);
  for (const { habit, complete } of current.habits) {
    if (habit.archivedOn) continue;
    const samples = dates.map(date => state.checkinMinutes[date][habit.id]).filter(Number.isInteger);
    const start = usualStart(samples);
    if (start === null) continue;
    for (let offset = 0; offset < DAYS_AHEAD; offset++) {
      const date = addDays(today, offset);
      if (state.entries[date]?.[habit.id] || (complete && weekStart(date) === current.weekStart)) continue;
      const [year, month, day] = date.split('-').map(Number);
      const at = new Date(year, month - 1, day, 0, start).getTime() - LEAD_MINUTES * 60000;
      if (at > now) reminders.push({ id: habit.id, name: habit.name, at, start, offset });
    }
  }
  return reminders;
}
