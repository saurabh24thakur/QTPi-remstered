import { parseJobCard } from './jobCard.js';
import { scoreFit } from './fit.js';
import { profile, jobId, preparePackage } from './prepare.js';
import { cardFromUrl, DEFAULT_SOURCES } from './sources.js';
import { loadJobs, saveJobs } from './store.js';

export function slugJobId(job) {
  return `${job.company}-${job.title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export async function intake(card) {
  const normalized = parseJobCard(card);
  const id = jobId(normalized);
  const jobs = await loadJobs();
  const existing = jobs.find((item) => item.id === id || (normalized.url && item.url === normalized.url));
  if (existing) return { entry: existing, existing: true, fit: existing.fit };
  const fit = scoreFit(normalized, profile);
  const entry = { ...normalized, id, fit, approved: false, createdAt: new Date().toISOString() };
  jobs.push(entry);
  await saveJobs(jobs);
  return { entry, existing: false, fit };
}
export async function scan({ json, url } = {}) {
  if (json) return intake(typeof json === 'string' ? JSON.parse(json) : json);
  if (url) return intake(cardFromUrl(url));
  return { sources: DEFAULT_SOURCES };
}
export async function queue() {
  const all = await loadJobs();
  const sorted = [...all].sort((a, b) => (b.fit?.score ?? 0) - (a.fit?.score ?? 0) || a.company.localeCompare(b.company));
  return { strong: sorted.filter((job) => job.approved && job.fit?.verdict === 'strong'), all: sorted };
}
export async function approve(id) {
  const jobs = await loadJobs();
  const entry = jobs.find((job) => job.id === id);
  if (!entry) throw new Error(`Unknown job id: ${id}`);
  entry.approved = true;
  await saveJobs(jobs);
  return entry;
}
export async function prep(id) {
  const jobs = await loadJobs();
  const job = jobs.find((entry) => entry.id === id || slugJobId(entry) === id);
  if (!job) throw new Error(`Unknown job id: ${id}`);
  if (!job.approved) throw new Error('Approve this job before preparing an application package.');
  return preparePackage(job);
}
