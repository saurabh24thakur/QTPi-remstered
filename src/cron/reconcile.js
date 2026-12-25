import { parseSchedule } from './spec.js';
export function reconcile(jobs, now = new Date(), { boot = false } = {}) {
  const toFire = []; const missed = []; const expired = [];
  for (const job of jobs) {
    if (!job.enabled) continue;
    if (job.type === 'once') {
      if (job.onceDone || job.lastRun) continue;
      const next = new Date(job.at);
      if (!Number.isFinite(next.getTime())) continue;
      if (boot && next < new Date(now)) expired.push(job);
      else if (next <= new Date(now)) toFire.push({ ...job, nextRun: next.toISOString(), missed: false });
      continue;
    }
    const schedule = parseSchedule(job.schedule, job.tz || 'UTC');
    const anchor = job.lastRun || job.createdAt;
    const next = schedule.nextRun(anchor);
    if (next <= new Date(now)) {
      const entry = { ...job, nextRun: next.toISOString(), missed: true };
      toFire.push(entry); missed.push(entry);
    }
  }
  return { toFire, missed, expired };
}
