import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendRun } from './log.js';
import * as store from './store.js';
import { parseSchedule } from './spec.js';

function splitArgs(command) {
  const args = []; const pattern = /"([^"\\]*(?:\\.[^"\\]*)*)"|'([^']*)'|(\S+)/g; let match;
  while ((match = pattern.exec(command))) args.push(match[1] ?? match[2] ?? match[3]);
  return args;
}
function launch(job) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  if (/^echo\s/i.test(job.cmd)) {
    const message = job.cmd.replace(/^echo\s+/i, '');
    return spawn(process.execPath, ['-e', `console.log(${JSON.stringify(message)})`], { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  }
  const args = splitArgs(job.cmd);
  if (!args.length) throw new Error('Cron command is empty.');
  const bin = resolve(repoRoot, 'bin/qtpi.js');
  return spawn(process.execPath, [bin, ...args], { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
}
export async function runJob(job, channel, { missed = false, persist = true } = {}) {
  const firedAt = new Date().toISOString(); const started = Date.now();
  // Persist the claim before spawning so a restart cannot repeat this window.
  if (persist) await store.update(job.id, { lastRun: firedAt, lastStatus: null, lastError: null });
  let status = 'ok'; let error = null; let stdout = ''; let stderr = '';
  try {
    const child = launch(job);
    child.stdout?.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString(); });
    const code = await new Promise((resolveExit, reject) => {
      child.once('error', reject); child.once('close', resolveExit);
    });
    if (code !== 0) { status = 'failed'; error = (stderr.trim() || `Command exited with code ${code}`).slice(0, 4000); }
  } catch (cause) { status = 'failed'; error = cause.message; }
  const durationMs = Date.now() - started;
  if (persist) {
    const latest = await store.get(job.id);
    const changes = { lastStatus: status, lastError: error, runs: (latest?.runs || 0) + 1, misses: (latest?.misses || 0) + (missed ? 1 : 0) };
    if ((latest || job).type === 'once') Object.assign(changes, { onceDone: true, enabled: false, nextRun: null });
    else {
      try { changes.nextRun = parseSchedule((latest || job).schedule, (latest || job).tz || 'UTC').nextRun(firedAt).toISOString(); } catch { /* Keep the last persisted nextRun if a legacy spec cannot be parsed. */ }
    }
    await store.update(job.id, changes);
  }
  const entry = { jobId: job.id, firedAt, status, missed, error, durationMs };
  await appendRun(entry);
  const output = `${status === 'ok' ? 'Cron job succeeded' : 'Cron job failed'}: ${job.cmd}${stdout.trim() ? `\n${stdout.trim()}` : ''}${error ? `\n${error}` : ''}`;
  if (channel?.send && job.channelTarget) {
    try { await channel.send(job.channelTarget, output); } catch (cause) { console.error(`Cron delivery failed: ${cause.message}`); }
  } else console.log(output);
  return { status, error, durationMs, entry };
}
