export const DEFAULT_SOURCES = [
  { name: 'Internshala', url: 'https://internshala.com/internships/' },
  { name: 'Manual JSON card', intake: 'qtpi apply scan --json <card>' },
  { name: 'Manual URL', intake: 'qtpi apply scan --url <url>' },
];

export function cardFromUrl(url) {
  let parsed;
  try { parsed = new URL(url); } catch { throw new Error('Provide a valid job URL.'); }
  return { company: parsed.hostname.replace(/^www\./, ''), title: 'Job posting (review required)', url: parsed.href, apply_url: parsed.href, notes: 'URL intake: confirm company, title, requirements, and fit before approval.' };
}
