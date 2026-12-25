import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const testHome = await mkdtemp(join(tmpdir(), 'qtpi-cron-'));
process.env.QTPI_HOME = testHome;
const [{ parseSchedule }, reconcileModule, store, runner, log] = await Promise.all([
  import('../src/cron/spec.js'), import('../src/cron/reconcile.js'), import('../src/cron/store.js'), import('../src/cron/runner.js'), import('../src/cron/log.js'),
]);
const { reconcile } = reconcileModule;

test('daily schedule finds the next wall-clock occurrence', () => {
  assert.equal(parseSchedule('daily at 9:00', 'UTC').nextRun('2024-01-01T08:00:00Z').toISOString(), '2024-01-01T09:00:00.000Z');
});

test('interval and cron expression schedules calculate next occurrence', () => {
  assert.equal(parseSchedule('every 30m').nextRun('2024-01-01T10:03:00Z').toISOString(), '2024-01-01T10:33:00.000Z');
  assert.equal(parseSchedule('0 9 * * *', 'UTC').nextRun('2024-01-01T08:00:00Z').toISOString(), '2024-01-01T09:00:00.000Z');
});

test('daily local schedule follows timezone through DST without drift', () => {
  const next = parseSchedule('daily at 9:00', 'America/New_York').nextRun('2024-03-09T14:00:00Z');
  assert.equal(next.toISOString(), '2024-03-10T13:00:00.000Z');
});

test('reconcile identifies one missed window and no catch-up burst', () => {
  const now = new Date('2024-01-02T10:00:00Z');
  const jobs = [
    { id: 'fresh', schedule: 'daily at 9:00', tz: 'UTC', enabled: true, lastRun: null, createdAt: '2024-01-01T08:00:00Z' },
    { id: 'stale', schedule: 'daily at 9:00', tz: 'UTC', enabled: true, lastRun: '2024-01-01T09:00:00Z', createdAt: '2024-01-01T08:00:00Z' },
    { id: 'current', schedule: 'daily at 9:00', tz: 'UTC', enabled: true, lastRun: '2024-01-02T09:01:00Z', createdAt: '2024-01-01T08:00:00Z' },
  ];
  const result = reconcile(jobs, now);
  assert.deepEqual(result.missed.map((job) => job.id), ['fresh', 'stale']);
  assert.equal(result.toFire.length, 2);
});

test('store CRUD preserves and escapes string values in atomic JSON writes', async () => {
  const job = await store.upsert({ schedule: 'every 30m', cmd: 'echo "quoted"', tz: 'UTC' });
  assert.ok(job.id);
  assert.equal((await store.get(job.id)).cmd, 'echo "quoted"');
  assert.equal((await store.list()).length, 1);
  assert.match(await readFile(store.JOBS_FILE, 'utf8'), /\\"quoted\\"/);
  assert.ok(await store.setEnabled(job.id, false));
  assert.equal((await store.get(job.id)).enabled, false);
  assert.equal(await store.remove(job.id), true);
  assert.equal(await store.get(job.id), null);
});

test('manual run appends a successful run log entry', async () => {
  const cli = fileURLToPath(new URL('../bin/qtpi.js', import.meta.url));
  const env = { ...process.env, QTPI_HOME: testHome };
  const added = spawnSync(process.execPath, [cli, 'cron', 'add', '--spec', 'every 30m', '--cmd', 'echo hi'], { encoding: 'utf8', env });
  assert.equal(added.status, 0, added.stderr);
  const job = JSON.parse(added.stdout);
  const result = spawnSync(process.execPath, [cli, 'cron', 'run', job.id], { encoding: 'utf8', env });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Cron job succeeded: echo hi/);
  const entries = await log.readRuns({ jobId: job.id });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].status, 'ok');
  assert.equal(entries[0].missed, false);
  await store.remove(job.id);
});

test.after(async () => {
  await rm(testHome, { recursive: true, force: true });
});
