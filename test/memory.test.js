import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const tempDir = await mkdtemp(join(tmpdir(), 'qtpi-memory-'));
process.env.QTPI_MEMORY_DB = join(tempDir, 'memory.db');
const cli = fileURLToPath(new URL('../bin/qtpi.js', import.meta.url));
const [store, facts, inject, summarize] = await Promise.all([
  import('../src/memory/store.js'), import('../src/memory/facts.js'), import('../src/memory/inject.js'), import('../src/memory/summarize.js'),
]);
store.setDatabase(store.open(process.env.QTPI_MEMORY_DB), process.env.QTPI_MEMORY_DB);

test('remember and recall round-trip; same key overwrites without duplicates', () => {
  facts.rememberFact('gpa', '8.0');
  assert.equal(facts.getFact('gpa').value, '8.0');
  facts.rememberFact('gpa', '8.4', { source: 'user', confidence: 0.9 });
  assert.equal(facts.getFact('gpa').value, '8.4');
  assert.equal(facts.searchFacts('gpa').filter((fact) => fact.key === 'gpa').length, 1);
});

test('TTL-expired facts are excluded from recall and injected context', () => {
  facts.rememberFact('temporary preference', 'use dark mode', { ttl: 0 });
  assert.equal(facts.getFact('temporary preference', { now: Date.now() + 1000 }), null);
  assert.doesNotMatch(inject.buildContext('dark mode'), /temporary preference/);
});

test('secret-looking values are rejected', () => {
  assert.throws(() => facts.rememberFact('token', 'sk-abc123secret'), /Secret-looking/);
  assert.throws(() => facts.rememberFact('token', 'ghp_abc123'), /Secret-looking/);
  assert.throws(() => facts.rememberFact('note', 'password=hunter2'), /Secret-looking/);
});

test('secret-looking content is not persisted in summaries', () => {
  const saved = summarize.saveSummary({ sessionId: 'secret-session', text: 'The token is sk-secretvalue123.' });
  assert.equal(saved, null);
  assert.equal(store.listSummaries().some((summary) => summary.sessionId === 'secret-session'), false);
});

test('remembered context is wrapped and capped at 1500 characters', () => {
  for (let index = 0; index < 20; index++) facts.rememberFact(`preference ${index}`, `Use a concise answer ${index} ${'detail '.repeat(80)}`);
  const context = inject.buildContext('preference answer');
  assert.match(context, /^## Remembered/);
  assert.ok(context.length <= 1500);
});

test('conversation summaries retain recent turns and can be injected', () => {
  const summary = summarize.summarizeConversation([
    { role: 'user', content: 'old turn '.repeat(40) },
    { role: 'assistant', content: 'old response '.repeat(30) },
    { role: 'user', content: 'Remember our QTPi deployment choice.' },
    { role: 'assistant', content: 'We selected the blue green deployment plan.' },
  ], { sessionId: 'session-a', maxChars: 90 });
  assert.ok(summary.text.length <= 90);
  assert.match(summary.text, /blue green deployment plan/);
  assert.doesNotMatch(summary.text, /old turn/);
  summarize.saveSummary(summary);
  const context = inject.buildContext('What deployment choice did we make?');
  assert.match(context, /## Remembered/);
  assert.match(context, /blue green deployment plan/);
});

test('memory CLI remember and recall round-trip', () => {
  const env = { ...process.env, QTPI_MEMORY_DB: join(tempDir, 'cli-memory.db') };
  const remembered = spawnSync(process.execPath, [cli, 'memory', 'remember', 'gpa', '8.0'], { encoding: 'utf8', env });
  assert.equal(remembered.status, 0, remembered.stderr);
  const recalled = spawnSync(process.execPath, [cli, 'memory', 'recall', 'gpa'], { encoding: 'utf8', env });
  assert.equal(recalled.status, 0, recalled.stderr);
  assert.match(recalled.stdout, /gpa: 8\.0/);
});

after(async () => {
  store.close();
  await rm(tempDir, { recursive: true, force: true });
});
