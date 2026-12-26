import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DANGEROUS_TOOLS = new Set([
  'execute', 'deploy', 'rm', 'drop', 'shell', 'webhook',
  'write_file', 'edit_file', 'delete_file', 'run_command', 'git_commit',
]);
export const APPROVALS_FILE = process.env.QTPI_APPROVALS_FILE || path.join(os.homedir(), '.qtpi', 'approvals.json');

export function isDangerousTool(name) { return DANGEROUS_TOOLS.has(String(name)); }
export function listAllowedTools(file = APPROVALS_FILE) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? [...new Set(parsed.filter((value) => typeof value === 'string'))].sort() : [];
  } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
export function addAllowedTool(name, file = APPROVALS_FILE) {
  const tool = String(name || '').trim();
  if (!tool) throw new Error('Tool name is required.');
  const entries = new Set(listAllowedTools(file)); entries.add(tool);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify([...entries].sort(), null, 2)}\n`, 'utf8');
  fs.renameSync(temporary, file);
  return [...entries].sort();
}
export function removeAllowedTool(name, file = APPROVALS_FILE) {
  const entries = new Set(listAllowedTools(file)); const removed = entries.delete(String(name));
  if (removed) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify([...entries].sort(), null, 2)}\n`, 'utf8');
    fs.renameSync(temporary, file);
  }
  return removed;
}

export async function authorizeTool(toolName, args = {}, { yes = false, approvalHandler, ask, workingDir } = {}) {
  if (!isDangerousTool(toolName)) return { approved: true, reason: 'Tool does not require approval.' };
  if (yes) return { approved: true, reason: 'Dangerous tools trusted for this session.' };
  try {
    if (listAllowedTools().includes(toolName)) return { approved: true, reason: 'Tool is permanently allow-listed.' };
  } catch (error) {
    return { approved: false, reason: `Could not read approval allow-list: ${error.message}` };
  }
  try {
    const choice = approvalHandler
      ? await approvalHandler(toolName, args)
      : ask ? await ask(toolName, args, workingDir) : 'rejected';
    if (choice === 'approved' || choice === 'approve' || choice === true) return { approved: true, reason: 'Approved by user.' };
    return { approved: false, reason: 'Denied by user.' };
  } catch (error) {
    return { approved: false, reason: `Approval failed: ${error.message}` };
  }
}
