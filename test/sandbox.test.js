import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { executeSandboxed, OUTPUT_CAP } from '../src/tools/sandbox.js';

test('sandbox executes JavaScript in a child process', async () => {
  const result = await executeSandboxed("console.log('hello sandbox')");
  assert.equal(result.exit, 0);
  assert.match(result.stdout, /hello sandbox/);
});

test('sandbox timeout kills the child', async () => {
  const result = await executeSandboxed('await new Promise(() => {})', { timeoutMs: 80 });
  assert.equal(result.exit, 124);
  assert.equal(result.timedOut, true);
});

test('sandbox output is capped at 64KB', async () => {
  const result = await executeSandboxed("console.log('x'.repeat(100000))");
  assert.equal(result.exit, 0);
  assert.equal(result.truncated, true);
  assert.ok(Buffer.byteLength(result.stdout) <= OUTPUT_CAP);
});

test('sandbox blocks network by default', async () => {
  const result = await executeSandboxed("await fetch('http://127.0.0.1:1')");
  assert.notEqual(result.exit, 0);
  assert.match(result.stderr, /Network and child-process access are disabled/);
});

test('allowNetwork explicitly permits network requests', async (t) => {
  const server = createServer((_request, response) => { response.end('network allowed'); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const result = await executeSandboxed(`console.log(await (await fetch('http://127.0.0.1:${port}')).text())`, { allowNetwork: true });
  assert.equal(result.exit, 0, result.stderr);
  assert.match(result.stdout, /network allowed/);
});

test('sandbox child environment does not expose API keys', async () => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-secret-that-must-not-leak';
  try {
    const result = await executeSandboxed("console.log(process.env.GEMINI_API_KEY ?? 'undefined')");
    assert.equal(result.exit, 0);
    assert.match(result.stdout, /undefined/);
    assert.doesNotMatch(result.stdout, /test-secret/);
  } finally {
    if (previous === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous;
  }
});
