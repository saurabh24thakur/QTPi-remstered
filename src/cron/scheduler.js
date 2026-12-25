import { list } from './store.js';
import { reconcile } from './reconcile.js';
import { runJob } from './runner.js';

export function createCronScheduler({ intervalMs = 30_000, now = () => new Date(), logger = console } = {}) {
  let timer = null; let gateway = null; let busy = new Set(); let booted = false;
  async function fire(job, missed = false) {
    if (busy.has(job.id)) return null;
    if (missed && job.onMissed === 'skip') {
      const { appendRun } = await import('./log.js');
      const { update, get } = await import('./store.js');
      const firedAt = now().toISOString();
      await appendRun({ jobId: job.id, firedAt, status: 'missed', missed: true, error: null, durationMs: 0 });
      const latest = await get(job.id);
      await update(job.id, { lastRun: firedAt, lastStatus: 'missed', lastError: null, misses: (latest?.misses || 0) + 1 });
      return { status: 'missed' };
    }
    busy.add(job.id);
    try {
      const channel = job.channel ? gateway?.channels?.get(job.channel) : null;
      return await runJob(job, channel, { missed });
    } finally { busy.delete(job.id); }
  }
  async function tick() {
    const jobs = await list(); const { toFire } = reconcile(jobs, now());
    await Promise.all(toFire.map((job) => fire(job, job.missed)));
  }
  async function start(gatewayInstance) {
    gateway = gatewayInstance;
    if (timer) return;
    if (!booted) {
      const jobs = await list(); const result = reconcile(jobs, now(), { boot: true });
      if (result.expired.length) {
        const { update } = await import('./store.js');
        for (const job of result.expired) await update(job.id, { onceDone: true, enabled: false, nextRun: null });
      }
      for (const job of result.missed) await fire(job, true);
      booted = true;
    }
    timer = setInterval(() => tick().catch((error) => logger.error(`Cron tick failed: ${error.message}`)), intervalMs);
    timer.unref?.();
  }
  function stop() { if (timer) clearInterval(timer); timer = null; }
  return { start, stop, tick, status: () => ({ running: Boolean(timer), busy: [...busy] }) };
}
