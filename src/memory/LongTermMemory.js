import { registerTool } from '../tools/ToolRegistry.js';
import { rememberFact, searchFacts } from './facts.js';
import { buildContext } from './inject.js';
import { saveSummary } from './summarize.js';

export function createLongTermMemory() {
  function remember(category, content) {
    const text = String(content ?? '').trim();
    const key = `${category}:${text.slice(0, 120)}`;
    return rememberFact(key, text, { source: 'agent', confidence: 0.8 });
  }
  function recall(query = '') {
    return buildContext(query);
  }
  function saveSessionSummary(summary, sessionId = 'agent-session') {
    const text = typeof summary === 'string' ? summary : summary?.text;
    if (!text?.trim()) return null;
    return saveSummary({ sessionId, text, tokens: Math.ceil(text.length / 4) });
  }
  function registerMemoryTools(registry) {
    registerTool(registry, 'save_memory', {
      description: 'Save a non-secret fact about the project, user preference, or decision for future sessions.',
      parameters: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: ['projectFacts', 'userPreferences', 'decisions'] },
          content: { type: 'string' },
        },
        required: ['category', 'content'],
      },
    }, async ({ category, content }) => {
      remember(category, content);
      return `Saved to memory: "${content}"`;
    });
    registerTool(registry, 'recall_memories', {
      description: 'Search persistent facts and conversation summaries for relevant context.',
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    }, async ({ query }) => recall(query) || 'No relevant memories stored.');
  }
  return { remember, recall, saveSessionSummary, registerMemoryTools, buildContext };
}
