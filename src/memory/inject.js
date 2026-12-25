import { searchFacts } from './facts.js';
import { getDatabase } from './store.js';

const words = (text) => new Set(String(text ?? '').toLowerCase().match(/[a-z0-9]+/g) || []);
function rankSummaries(question, summaries) {
  const q = words(question);
  return summaries.map((summary) => {
    const s = words(summary.text);
    const overlap = q.size ? [...q].filter((word) => s.has(word)).length / q.size : 0;
    const ageDays = Math.max(0, (Date.now() - Date.parse(summary.createdAt)) / 86_400_000);
    return { ...summary, score: overlap * 8 + 1 / (1 + ageDays / 30) };
  }).sort((a, b) => b.score - a.score || Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function buildContext(question, { db = getDatabase(), maxChars = 1500, factLimit = 8, summaryLimit = 3 } = {}) {
  const facts = searchFacts(question, factLimit, db);
  const summaries = rankSummaries(question, db.prepare('SELECT id, sessionId, text, tokens, createdAt FROM summaries').all()).slice(0, summaryLimit);
  if (!facts.length && !summaries.length) return '';
  const header = '## Remembered\n';
  let output = header.trimEnd();
  let remaining = Math.max(0, maxChars - output.length - 1);
  const summaryBudget = summaries.length ? Math.min(600, Math.floor(remaining * 0.4)) : 0;
  let factsBudget = remaining - summaryBudget;
  if (facts.length && factsBudget > 0) {
    const heading = '\nFacts:';
    if (factsBudget >= heading.length) { output += heading; factsBudget -= heading.length; }
    for (const fact of facts) {
      if (factsBudget <= 4) break;
      const line = `\n- ${fact.key}: ${fact.value}`;
      const clipped = line.length <= factsBudget ? line : `${line.slice(0, Math.max(0, factsBudget - 1))}…`;
      output += clipped; factsBudget -= clipped.length;
      if (clipped !== line) break;
    }
  }
  remaining = Math.max(0, maxChars - output.length);
  let summaryRemaining = Math.min(remaining, summaries.length ? Math.max(summaryBudget, Math.floor(remaining * 0.45)) : 0);
  if (summaries.length && summaryRemaining > 0) {
    const heading = '\nRelevant conversation summaries:';
    if (summaryRemaining >= heading.length) { output += heading; summaryRemaining -= heading.length; }
    for (const summary of summaries) {
      if (summaryRemaining <= 4) break;
      const line = `\n- ${summary.text}`;
      const clipped = line.length <= summaryRemaining ? line : `${line.slice(0, Math.max(0, summaryRemaining - 1))}…`;
      output += clipped; summaryRemaining -= clipped.length;
      if (clipped !== line) break;
    }
  }
  return output.length <= maxChars ? output : output.slice(0, maxChars);
}
