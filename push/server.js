import { expandDue, readRepeats } from './recurrence.js';
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { generateVAPIDKeys, sendNotification } from 'web-push';

const origin = process.env.APP_ORIGIN || 'https://lordofblackwood.github.io';
const dataDir = process.env.DATA_DIR || '/data';
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(join(dataDir, 'habits.sqlite'));
db.exec(`PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, endpoint TEXT UNIQUE, sub TEXT NOT NULL, touched INTEGER);
  CREATE TABLE IF NOT EXISTS jobs (device TEXT, habit TEXT, at INTEGER, PRIMARY KEY(device,habit,at));
  CREATE TABLE IF NOT EXISTS repeats (device TEXT, habit TEXT, start INTEGER, zone TEXT, date TEXT, next INTEGER, PRIMARY KEY(device,habit));
  CREATE TABLE IF NOT EXISTS sent (device TEXT, habit TEXT, date TEXT, at INTEGER, PRIMARY KEY(device,habit,date));
  CREATE INDEX IF NOT EXISTS next_repeat ON repeats(next);
  CREATE INDEX IF NOT EXISTS due ON jobs(at);`);
let keys = db.prepare("SELECT value FROM config WHERE key='vapid'").get();
if (!keys) {
  db.prepare("INSERT INTO config VALUES ('vapid', ?)").run(JSON.stringify(generateVAPIDKeys()));
  keys = db.prepare("SELECT value FROM config WHERE key='vapid'").get();
}
const { publicKey, privateKey } = JSON.parse(keys.value);
const day = 86400000;
const hash = value => createHash('sha256').update(value).digest('hex');
const bad = (status = 400) => { throw Object.assign(new Error(), { status }); };
function remove(id) {
  db.prepare('DELETE FROM sent WHERE device=?').run(id);
  db.prepare('DELETE FROM repeats WHERE device=?').run(id);
  db.prepare('DELETE FROM jobs WHERE device=?').run(id);
  db.prepare('DELETE FROM devices WHERE id=?').run(id);
}
function validSubscription(sub) {
  try {
    const u = new URL(sub.endpoint);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && sub.endpoint.length < 4096 &&
      /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(u.hostname) &&
      /^[\w-]{87}$/.test(sub.keys.p256dh) && /^[\w-]{22}$/.test(sub.keys.auth);
  } catch { return false; }
}
async function body(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 400000) bad(413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks)); } catch { bad(); }
}
http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.headers.origin && req.headers.origin !== origin) bad(403);
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
    if (req.url === '/key' && req.method === 'GET') { res.end(publicKey); return; }
    if (req.url !== '/schedule' || !['PUT','DELETE'].includes(req.method)) bad(404);
    const token = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if (!token) bad(401);
    const id = hash(token);
    if (req.method === 'DELETE') { remove(id); res.writeHead(204).end(); return; }
    const { subscription, jobs, repeats, timeZone } = await body(req);
    const now = Date.now();
    if (!validSubscription(subscription) || !Array.isArray(jobs) || jobs.length > 2800 ||
        jobs.some(j => !j || !/^[a-f0-9]{64}$/.test(j.habit) || !Number.isSafeInteger(j.at) || j.at > now + 30 * day)) bad();
    let rules;
    try { rules = readRepeats(repeats, timeZone, now); } catch { bad(); }
    const owner = db.prepare('SELECT id FROM devices WHERE endpoint=?').get(subscription.endpoint);
    if (owner && owner.id !== id) bad(403);
    if (!db.prepare('SELECT 1 FROM devices WHERE id=?').get(id) && db.prepare('SELECT COUNT(*) AS n FROM devices').get().n >= 50) bad(429);
    db.exec('BEGIN');
    try {
      db.prepare('INSERT INTO devices VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET endpoint=excluded.endpoint,sub=excluded.sub,touched=excluded.touched')
        .run(id, subscription.endpoint, JSON.stringify({ endpoint: subscription.endpoint, keys: subscription.keys }), now);
      const wanted = new Set(jobs.map(job => job.habit + ':' + job.at));
      const drop = db.prepare('DELETE FROM jobs WHERE device=? AND habit=? AND at=?');
      for (const old of db.prepare('SELECT habit,at FROM jobs WHERE device=?').all(id)) {
        if (!wanted.has(old.habit + ':' + old.at)) drop.run(id, old.habit, old.at);
      }
      db.prepare('DELETE FROM repeats WHERE device=?').run(id);
      const repeat = db.prepare('INSERT INTO repeats VALUES(?,?,?,?,?,?)');
      for (const rule of rules) repeat.run(id, rule.habit, rule.start, timeZone, rule.from, rule.first);
      const insert = db.prepare('INSERT OR IGNORE INTO jobs VALUES(?,?,?)');
      for (const job of jobs) if (job.at > now) insert.run(id,job.habit,job.at);
      db.exec('COMMIT');
    } catch (err) { db.exec('ROLLBACK'); throw err; }
    res.writeHead(204).end();
  } catch (err) { res.writeHead(err.status || 500).end(); }
 }).listen(Number(process.env.PORT || 3000), function () {
  console.log('Habit push listening on port ' + this.address().port);
});

async function deliver() {
  try {
    const now = Date.now();
    db.prepare('DELETE FROM jobs WHERE at < ?').run(now - 5 * 60000);
    db.prepare('DELETE FROM sent WHERE at < ?').run(now - 3 * day);
    expandDue(db, now);
    for (const row of db.prepare('SELECT id FROM devices WHERE touched < ? AND NOT EXISTS (SELECT 1 FROM repeats WHERE device=id)').all(now - 31 * day)) remove(row.id);
    const due = db.prepare('SELECT device,habit,at FROM jobs WHERE at <= ? ORDER BY at LIMIT 100').all(now);
    for (const job of due) {
      const device = db.prepare('SELECT sub FROM devices JOIN jobs ON id=device WHERE id=? AND habit=? AND at=?').get(job.device,job.habit,job.at);
      if (!device) continue;
      const rule = db.prepare('SELECT zone FROM repeats WHERE device=? AND habit=?').get(job.device,job.habit);
      const date = rule && new Intl.DateTimeFormat('en-CA', {timeZone:rule.zone}).format(job.at + 15 * 60000);
      if (date && db.prepare('SELECT 1 FROM sent WHERE device=? AND habit=? AND date=?').get(job.device,job.habit,date)) {
        db.prepare('DELETE FROM jobs WHERE device=? AND habit=? AND at=?').run(job.device,job.habit,job.at);
        continue;
      }
      try {
        await sendNotification(JSON.parse(device.sub), JSON.stringify({ habit: job.habit, at: job.at }), {
          TTL: Math.max(1, Math.floor((job.at + 300000 - Date.now()) / 1000)), timeout: 8000,
          vapidDetails: { subject: origin + '/habit-divisions/', publicKey, privateKey }
        });
        if (date) db.prepare('INSERT OR IGNORE INTO sent VALUES(?,?,?,?)').run(job.device,job.habit,date,job.at);
      } catch (err) {
        if ([404,410].includes(err.statusCode)) remove(job.device);
        if (!err.statusCode || err.statusCode === 429 || err.statusCode >= 500) continue;
      }
      db.prepare('DELETE FROM jobs WHERE device=? AND habit=? AND at=?').run(job.device,job.habit,job.at);
    }
  } finally { setTimeout(deliver, 15000); }
}
deliver();
