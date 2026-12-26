import { spawn } from 'node:child_process';

const OUTPUT_CAP = 64 * 1024;
const networkGuard = `
import net from 'node:net';
import tls from 'node:tls';
import http from 'node:http';
import https from 'node:https';
import dgram from 'node:dgram';
import dns from 'node:dns';
import dnsPromises from 'node:dns/promises';
import http2 from 'node:http2';
import { syncBuiltinESMExports as syncNetworkBuiltins } from 'node:module';
const blocked = () => { throw new Error('Network and child-process access are disabled in this sandbox.'); };
net.connect = net.createConnection = blocked;
net.Socket.prototype.connect = blocked;
tls.connect = blocked;
http.request = http.get = https.request = https.get = blocked;
dgram.createSocket = blocked;
for (const key of ['lookup','resolve','resolve4','resolve6','resolveAny','resolveCname','resolveMx','resolveNaptr','resolveNs','resolvePtr','resolveSoa','resolveSrv','resolveTxt','reverse']) dns[key] = blocked;
for (const key of ['lookup','resolve','resolve4','resolve6','resolveAny','resolveCname','resolveMx','resolveNaptr','resolveNs','resolvePtr','resolveSoa','resolveSrv','resolveTxt','reverse']) dnsPromises[key] = blocked;
http2.connect = blocked;
globalThis.fetch = globalThis.WebSocket = blocked;
syncNetworkBuiltins();
`;
const isolationGuard = `
import childProcess from 'node:child_process';
import workerThreads from 'node:worker_threads';
import { syncBuiltinESMExports } from 'node:module';
const blockedChild = () => { throw new Error('Child processes and workers are disabled in this sandbox.'); };
for (const key of ['spawn','spawnSync','exec','execSync','execFile','execFileSync','fork']) childProcess[key] = blockedChild;
workerThreads.Worker = class { constructor() { blockedChild(); } };
syncBuiltinESMExports();
`;

function childEnvironment() {
  const env = {};
  for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'ComSpec', 'PATHEXT', 'LANG', 'LC_ALL']) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  return env;
}
function appendCapped(current, chunk, capState) {
  const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
  const remaining = Math.max(0, OUTPUT_CAP - capState.bytes);
  if (!remaining) { capState.truncated = true; return current; }
  const part = buffer.subarray(0, remaining);
  capState.bytes += part.length;
  if (part.length < buffer.length) capState.truncated = true;
  return current + part.toString('utf8');
}

export async function executeSandboxed(code, options = {}) {
  try {
    const { timeoutMs = 10_000, memoryMb, allowNetwork = false } = options || {};
    if (typeof code !== 'string') throw new TypeError('Sandbox code must be a string.');
    const timeout = Math.max(1, Math.min(300_000, Number(timeoutMs) || 10_000));
    const args = [];
    if (memoryMb !== undefined) {
      const memory = Math.max(16, Math.min(4096, Number(memoryMb)));
      if (!Number.isFinite(memory)) throw new TypeError('memoryMb must be a finite number.');
      args.push(`--max-old-space-size=${Math.floor(memory)}`);
    }
    // Node's permission model denies filesystem access unless explicitly allowed.
    // Keep this sandbox file-free by default; callers do not receive any fs grants.
    args.push('--permission', '--input-type=module', '-e', `${isolationGuard}${allowNetwork ? '' : networkGuard}\n${code}`);
    return await new Promise((resolve) => {
      let stdout = ''; let stderr = ''; let timedOut = false; let settled = false;
      const capState = { bytes: 0, truncated: false };
      let child;
      try {
        child = spawn(process.execPath, args, { env: childEnvironment(), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      } catch (error) {
        resolve({ stdout: '', stderr: error.message, exit: 1 }); return;
      }
      const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeout);
      child.stdout.on('data', (chunk) => { stdout = appendCapped(stdout, chunk, capState); });
      child.stderr.on('data', (chunk) => { stderr = appendCapped(stderr, chunk, capState); });
      child.once('error', (error) => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        resolve({ stdout, stderr: `${stderr}${error.message}`, exit: 1, ...(capState.truncated ? { truncated: true } : {}) });
      });
      child.once('close', (code, signal) => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        resolve({ stdout, stderr, exit: timedOut ? 124 : (code ?? 1), ...(timedOut ? { timedOut: true } : {}), ...(signal ? { signal } : {}), ...(capState.truncated ? { truncated: true } : {}) });
      });
    });
  } catch (error) {
    return { stdout: '', stderr: error?.message || String(error), exit: 1 };
  }
}

export { OUTPUT_CAP };
