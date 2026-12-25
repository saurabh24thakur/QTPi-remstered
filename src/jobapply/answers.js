const AGENT_TOOLS = 'OpenAI API, Anthropic API (Claude), Google Gemini API, LangGraph, OpenRouter, Hugging Face (Inference API + LoRA), Groq, Vercel AI SDK, Qdrant, Playwright';
const REPOSITORIES = 'https://github.com/saurabh24thakur/QTPi-remstered and https://github.com/saurabh24thakur/The_Chaos_Engine';
export function generateAnswers(job, profile) {
  const jd = [...(job.skills ?? []), ...(job.requirements ?? []), ...(job.responsibilities ?? []), job.title, job.notes].join(' ').toLowerCase();
  if (/\b(?:agents?|agentic|llm agents?|tool calls?)\b/.test(jd)) return [
    { q: 'Have you built AI agents?', a: 'Yes' },
    { q: 'Name AI tools used', a: AGENT_TOOLS },
    { q: 'Repository', a: REPOSITORIES },
  ];
  const projects = Object.entries(profile.projects ?? {}).filter(([, url]) => url).map(([name, url]) => `${name}: ${url}`);
  return [
    { q: 'Relevant projects', a: projects.join('; ') || 'Available upon request' },
    { q: 'Relevant skills', a: (profile.skills ?? []).join(', ') },
  ];
}
