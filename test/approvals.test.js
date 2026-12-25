import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temp = await mkdtemp(join(tmpdir(), 'qtpi-approvals-'));
process.env.QTPI_APPROVALS_FILE = join(temp, 'approvals.json');
const approvals = await import('../src/core/approvals.js');
const { createRegistry, registerTool, executeTool } = await import('../src/tools/ToolRegistry.js');

test('dangerous tool is denied unless explicitly approved', async () => {
  const result = await approvals.authorizeTool('execute', { code: 'console.log(1)' }, { approvalHandler: async () => 'rejected' });
  assert.deepEqual(result, { approved: false, reason: 'Denied by user.' });
});

test('--yes approves dangerous tools for the current session', async () => {
  const result = await approvals.authorizeTool('execute', {}, { yes: true });
  assert.equal(result.approved, true);
  assert.match(result.reason, /session/);
});

test('allow-list persists and can be removed', async () => {
  approvals.addAllowedTool('execute');
  assert.deepEqual(approvals.listAllowedTools(), ['execute']);
  assert.equal((await approvals.authorizeTool('execute')).approved, true);
  assert.equal(approvals.removeAllowedTool('execute'), true);
  assert.deepEqual(approvals.listAllowedTools(), []);
});

test('dispatcher does not call a denied handler and returns approved false', async () => {
  const registry = createRegistry(); let ran = false;
  registerTool(registry, 'execute', { description: 'dangerous', parameters: { type: 'object', properties: {} } }, () => { ran = true; return 'ran'; });
  const raw = await executeTool(registry, 'execute', {}, { approvalHandler: async () => 'rejected' });
  assert.equal(ran, false);
  assert.deepEqual(JSON.parse(raw), { approved: false, reason: 'Denied by user.' });
});

test('dispatcher executes only after approval', async () => {
  const registry = createRegistry();
  registerTool(registry, 'execute', { description: 'dangerous', parameters: { type: 'object', properties: {} } }, () => 'ran');
  assert.equal(await executeTool(registry, 'execute', {}, { approvalHandler: async () => 'approved' }), 'ran');
});

after(async () => rm(temp, { recursive: true, force: true }));
