import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { generateAnswers } from './answers.js';
import { generateEmail } from './email.js';
import defaultProfile from './profile.json' with { type: 'json' };
import { appendTrackerRow, DATA_DIR, ensureDataDir } from './store.js';

export const profile = defaultProfile;
export function jobId(job) { return createHash('sha256').update(job.url || `${job.company}|${job.title}`).digest('hex').slice(0, 12); }
function resumeVariant(job) {
  const text = [...(job.skills ?? []), ...(job.requirements ?? []), ...(job.responsibilities ?? []), job.title].join(' ').toLowerCase();
  return /ai|agent|llm|machine learning/.test(text) ? 'ai' : /backend|api|database|payments/.test(text) ? 'backend' : 'fullstack';
}
export async function preparePackage(job, candidate = profile) {
  await ensureDataDir();
  const id = job.id || jobId(job);
  const pkg = { jobId: id, company: job.company, title: job.title, apply_url: job.apply_url || job.url || '', apply_email: job.apply_email || '', resumeVariant: resumeVariant(job), email: generateEmail(job, candidate), answers: generateAnswers(job, candidate), createdAt: new Date().toISOString() };
  const dir = join(DATA_DIR, 'packages');
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${id}.json`);
  await writeFile(file, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
  await appendTrackerRow({ company_name: job.company, job_title: job.title, job_url: job.url || job.apply_url, resume_best_fit: pkg.resumeVariant, date_applied: '', status: 'prepared', notes: `Package: ${file}` });
  return { pkg, file };
}
