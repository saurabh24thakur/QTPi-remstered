import { appendFile, readFile } from 'node:fs/promises';
import { RUNS_FILE, CRON_DIR } from './store.js';
import { mkdir } from 'node:fs/promises';
export async function appendRun(entry) {
  await mkdir(CRON_DIR, { recursive: true });
  await appendFile(RUNS_FILE, `${JSON.stringify(entry)}\n`, 'utf8');
  return entry;
}
export async function readRuns({ jobId, status, limit = 20 } = {}) {
  const count = Math.max(0, Number(limit) || 0);
  if (count === 0) return [];
  let raw;
  try { raw = await readFile(RUNS_FILE, 'utf8'); } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  return raw.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line)).filter((entry) => (!jobId || entry.jobId === jobId) && (!status || entry.status === status)).slice(-count);
}
export function formatRuns(entries) {
  if (!entries.length) return 'No cron runs found.';
  return entries.map((entry) => `${entry.firedAt} ${entry.status}${entry.missed ? ' [missed]' : ''} job=${entry.jobId} ${entry.durationMs}ms${entry.error ? ` — ${entry.error}` : ''}`).join('\n');
}
