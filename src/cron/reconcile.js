import { parseSchedule } from './spec.js';
export function reconcile(jobs, now = new Date()) {
  const toFire = []; const missed = [];
  for (const job of jobs) {
    if (!job.enabled) continue;
    const anchor = job.lastRun || job.createdAt;
    const next = parseSchedule(job.schedule, job.tz || 'UTC').nextRun(anchor);
    if (next <= new Date(now)) {
      const entry = { ...job, nextRun: next.toISOString(), missed: true };
      toFire.push(entry); missed.push(entry);
    }
  }
  return { toFire, missed };
}
