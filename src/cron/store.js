import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const CRON_DIR = process.env.QTPI_HOME ? join(process.env.QTPI_HOME, 'cron') : join(homedir(), '.qtpi', 'cron');
export const JOBS_FILE = join(CRON_DIR, 'jobs.json');
export const RUNS_FILE = join(CRON_DIR, 'runs.jsonl');
async function ensureDir() { await mkdir(CRON_DIR, { recursive: true }); }
async function readJobs() {
  try { const data = JSON.parse(await readFile(JOBS_FILE, 'utf8')); return Array.isArray(data) ? data : []; }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
async function writeJobs(jobs) {
  await ensureDir();
  const temp = join(CRON_DIR, `jobs.${process.pid}.${randomUUID()}.tmp`);
  await writeFile(temp, `${JSON.stringify(jobs, null, 2)}\n`, 'utf8');
  await rename(temp, JOBS_FILE);
}
export async function list() { return readJobs(); }
export async function get(id) { return (await readJobs()).find((job) => job.id === id) ?? null; }
export async function upsert(input) {
  const jobs = await readJobs();
  const now = new Date().toISOString();
  const index = jobs.findIndex((job) => job.id === input.id);
  const job = { ...input, id: input.id || randomUUID().slice(0, 12), schedule: input.schedule, cmd: input.cmd, tz: input.tz || 'UTC', channel: input.channel || '', channelTarget: input.channelTarget || '', enabled: input.enabled ?? true, lastRun: input.lastRun ?? null, lastStatus: input.lastStatus ?? null, lastError: input.lastError ?? null, runs: input.runs ?? 0, misses: input.misses ?? 0, createdAt: input.createdAt || now, onMissed: input.onMissed || 'run' };
  if (index >= 0) jobs[index] = { ...jobs[index], ...job, id: jobs[index].id, createdAt: jobs[index].createdAt };
  else jobs.push(job);
  await writeJobs(jobs);
  return job;
}
export async function remove(id) {
  const jobs = await readJobs(); const next = jobs.filter((job) => job.id !== id);
  if (next.length === jobs.length) return false;
  await writeJobs(next); return true;
}
export async function setEnabled(id, enabled) {
  const jobs = await readJobs(); const job = jobs.find((entry) => entry.id === id);
  if (!job) return null;
  job.enabled = Boolean(enabled); await writeJobs(jobs); return job;
}
export async function update(id, changes) {
  const jobs = await readJobs(); const job = jobs.find((entry) => entry.id === id);
  if (!job) return null;
  Object.assign(job, changes); await writeJobs(jobs); return job;
}
