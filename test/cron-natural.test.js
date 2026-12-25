import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseSchedule, validateScheduleAtAdd, UnsupportedScheduleError } from '../src/cron/spec.js';

const tz = 'Asia/Kolkata';
const now = new Date('2026-12-25T06:00:00.000Z'); // 11:30 local
const cliHome = await mkdtemp(join(tmpdir(), 'qtpi-cron-natural-'));
const cli = fileURLToPath(new URL('../bin/qtpi.js', import.meta.url));
const cliEnv = { ...process.env, QTPI_HOME: cliHome };

test('parses a natural language one-off today', () => {
  const spec = parseSchedule('just ping me at 12:10 pm today', tz, now);
  assert.equal(spec.type, 'once');
  assert.equal(spec.at, '2026-12-25T06:40:00.000Z');
  assert.equal(spec.nextRun(now).toISOString(), spec.at);
});

test('parses tomorrow and common time formats', () => {
  assert.equal(parseSchedule('tomorrow at 9am', tz, now).at, '2026-12-26T03:30:00.000Z');
  assert.equal(parseSchedule('today at 12:30 pm', tz, now).at, '2026-12-25T07:00:00.000Z');
  assert.equal(parseSchedule('at 17:45', tz, now).type, 'daily');
  assert.equal(parseSchedule('at 9', tz, now).at, '09:00');
});

test('parses daily schedules and defaults a bare time to daily', () => {
  assert.deepEqual([parseSchedule('every day at 9am', tz, now).type, parseSchedule('every day at 9am', tz, now).at], ['daily', '09:00']);
  assert.deepEqual([parseSchedule('daily at 9:00', tz, now).type, parseSchedule('daily at 9:00', tz, now).at], ['daily', '09:00']);
  assert.deepEqual([parseSchedule('at 9am', tz, now).type, parseSchedule('at 9am', tz, now).at], ['daily', '09:00']);
  assert.equal(parseSchedule('every day', tz, now).type, 'daily');
});

test('parses intervals and relative one-off reminders', () => {
  assert.equal(parseSchedule('every 30 minutes', tz, now).intervalMinutes, 30);
  assert.equal(parseSchedule('every 2 hours', tz, now).intervalMinutes, 120);
  assert.equal(parseSchedule('every hour', tz, now).intervalMinutes, 60);
  assert.equal(parseSchedule('every 90m', tz, now).intervalMinutes, 90);
  assert.equal(parseSchedule('in 20 minutes', tz, now).at, '2026-12-25T06:20:00.000Z');
});

test('parses weekly day and weekday schedules', () => {
  const monday = parseSchedule('every monday at 9am', tz, now);
  assert.deepEqual([monday.type, monday.day, monday.at], ['weekly', 'monday', '09:00']);
  const plural = parseSchedule('on mondays at 9', tz, now);
  assert.deepEqual([plural.type, plural.day, plural.at], ['weekly', 'monday', '09:00']);
  const weekdays = parseSchedule('every weekday at 9', tz, now);
  assert.deepEqual([weekdays.type, weekdays.day, weekdays.at], ['weekly', 'weekday', '09:00']);
  assert.deepEqual([parseSchedule('weekly on friday at 6pm', tz, now).day, parseSchedule('weekly on friday at 6pm', tz, now).at], ['friday', '18:00']);
});

test('keeps cron expressions and rejects unsupported phrases', () => {
  const spec = parseSchedule('0 9 * * *', tz, now);
  assert.equal(spec.type, 'cron');
  assert.throws(() => parseSchedule('monthly', tz, now), UnsupportedScheduleError);
});

test('rejects one-off times that already passed today', () => {
  assert.throws(() => validateScheduleAtAdd(parseSchedule('today at 9am', tz, now), now), /That time has already passed today/);
});

test('daily next run remains at 09:00 local across a DST change', () => {
  const spec = parseSchedule('daily at 9:00', 'America/New_York', new Date('2024-03-09T14:00:00Z'));
  assert.equal(spec.nextRun(new Date('2024-03-09T14:00:00Z')).toISOString(), '2024-03-10T13:00:00.000Z');
});

test('legacy recurring syntax still parses', () => {
  assert.equal(parseSchedule('every 30m', 'UTC', now).intervalMinutes, 30);
  assert.deepEqual([parseSchedule('daily at 9:00', 'UTC', now).type, parseSchedule('daily at 9:00', 'UTC', now).at], ['daily', '09:00']);
  assert.equal(parseSchedule('0 9 * * *', 'UTC', now).type, 'cron');
});

test('cron add accepts natural language and list shows type plus nextRun', () => {
  const added = spawnSync(process.execPath, [cli, 'cron', 'add', '--spec', 'tomorrow at 9am', '--cmd', 'watchlist check'], { encoding: 'utf8', env: cliEnv });
  assert.equal(added.status, 0, added.stderr);
  const job = JSON.parse(added.stdout);
  assert.equal(job.type, 'once');
  assert.ok(job.nextRun);
  assert.equal(job.cmd, 'watchlist check');
  const listed = spawnSync(process.execPath, [cli, 'cron', 'list'], { encoding: 'utf8', env: cliEnv });
  assert.equal(listed.status, 0, listed.stderr);
  assert.match(listed.stdout, /"type": "once"/);
  assert.match(listed.stdout, /"nextRun":/);
  const removed = spawnSync(process.execPath, [cli, 'cron', 'remove', job.id], { encoding: 'utf8', env: cliEnv });
  assert.equal(removed.status, 0, removed.stderr);
});

after(async () => rm(cliHome, { recursive: true, force: true }));
