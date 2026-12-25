import { insertSummary } from './store.js';
import { validateMemoryText } from './facts.js';

export function summarizeConversation(messages, { maxChars = 2400, sessionId = 'default' } = {}) {
  const lines = (messages || []).filter((message) => message && message.role !== 'system' && typeof message.content === 'string' && message.content.trim())
    .map((message) => `${message.role || 'message'}: ${message.content.trim()}`);
  const kept = [];
  let chars = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]; const cost = line.length + (kept.length ? 1 : 0);
    if (chars + cost <= maxChars) { kept.unshift(line); chars += cost; continue; }
    if (!kept.length && maxChars > 0) kept.unshift(line.slice(-maxChars));
    break;
  }
  const text = kept.join('\n');
  return { text, tokens: Math.ceil(text.length / 4), sessionId };
}

export function saveSummary(summary, db) {
  if (!summary?.text?.trim()) return null;
  try { validateMemoryText(summary.text); } catch { return null; }
  return insertSummary({ sessionId: summary.sessionId || 'default', text: summary.text, tokens: summary.tokens ?? Math.ceil(summary.text.length / 4), createdAt: new Date().toISOString() }, db);
}
