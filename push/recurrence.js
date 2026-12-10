import { Temporal } from '@js-temporal/polyfill';

const DAY = 86400000;
const LEAD_MINUTES = 15;

// Match the client's local Date constructor across clock gaps and folds.
function due(date, start, zone) {
  const local = date.toPlainDateTime({ hour: Math.floor(start / 60), minute: start % 60 });
  return local.toZonedDateTime(zone).epochMilliseconds - LEAD_MINUTES * 60000;
}

export function readRepeats(repeats = [], zone, now) {
  if (!Array.isArray(repeats) || repeats.length > 100) throw new Error('Invalid recurring schedules');
  const ids = new Set();
  return repeats.map(rule => {
    if (!rule || !/^[a-f0-9]{64}$/.test(rule.habit) || ids.has(rule.habit) ||
        !Number.isInteger(rule.start) || rule.start < 0 || rule.start >= 1440 ||
        typeof zone !== 'string' || zone.length > 100 || !/^\d{4}-\d{2}-\d{2}$/.test(rule.from)) throw new Error('Invalid recurring schedule');
    ids.add(rule.habit);
    const first = due(Temporal.PlainDate.from(rule.from), rule.start, zone);
    if (first < now + 26 * DAY || first > now + 30 * DAY) throw new Error('Invalid start date');
    return { ...rule, first };
  });
}

export function expandDue(db, now) {
  const rules = db.prepare('SELECT * FROM repeats WHERE next <= ?').all(now + DAY);
  const advance = db.prepare('UPDATE repeats SET date=?, next=? WHERE device=? AND habit=?');
  const insert = db.prepare('INSERT OR IGNORE INTO jobs VALUES(?,?,?)');
  for (const rule of rules) {
    let date = Temporal.PlainDate.from(rule.date);
    // After downtime, skip missed reminders without walking through the backlog.
    const yesterday = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(rule.zone).toPlainDate().subtract({ days: 1 });
    if (Temporal.PlainDate.compare(date, yesterday) < 0) date = yesterday;
    let at = due(date, rule.start, rule.zone);
    while (at <= now + DAY) {
      if (at >= now - 300000) insert.run(rule.device, rule.habit, at);
      date = date.add({ days: 1 });
      at = due(date, rule.start, rule.zone);
    }
    advance.run(date.toString(), at, rule.device, rule.habit);
  }
}
