import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const DATA_DIR = process.env.QTPI_HOME || join(homedir(), '.qtpi');
export const JOBS_FILE = join(DATA_DIR, 'jobs.json');
export const TRACKER_FILE = join(DATA_DIR, 'application_tracker.csv');
const TRACKER_COLUMNS = ['company_name', 'job_title', 'job_url', 'resume_best_fit', 'date_applied', 'status', 'notes'];
export async function ensureDataDir() { await mkdir(DATA_DIR, { recursive: true }); }
export async function loadJobs() {
  try { const value = JSON.parse(await readFile(JOBS_FILE, 'utf8')); return Array.isArray(value) ? value : []; }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
export async function saveJobs(jobs) { await ensureDataDir(); await writeFile(JOBS_FILE, `${JSON.stringify(jobs, null, 2)}\n`, 'utf8'); }
export function csvEscape(value) { const text = String(value ?? ''); return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; }
export async function appendTrackerRow(row) {
  await ensureDataDir();
  let exists = true;
  try { await readFile(TRACKER_FILE); } catch (error) { if (error.code === 'ENOENT') exists = false; else throw error; }
  const line = TRACKER_COLUMNS.map((key) => csvEscape(row[key])).join(',') + '\n';
  if (!exists) await writeFile(TRACKER_FILE, `${TRACKER_COLUMNS.join(',')}\n${line}`, 'utf8');
  else await appendFile(TRACKER_FILE, line, 'utf8');
  return TRACKER_FILE;
}
export { TRACKER_COLUMNS };
