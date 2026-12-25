const text = (value) => value == null ? '' : String(value).trim();

export function parseJobCard(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Job card must be an object.');
  const company = text(input.company ?? input.company_name);
  const title = text(input.title ?? input.job_title);
  if (!company) throw new Error('Job card is missing company.');
  if (!title) throw new Error('Job card is missing title.');
  const rawMode = text(input.mode).toLowerCase();
  const mode = /remote|work from home|wfh/.test(rawMode) ? 'remote'
    : /hybrid/.test(rawMode) ? 'hybrid'
      : /site|office|onsite/.test(rawMode) ? 'on-site' : '';
  const array = (value) => Array.isArray(value) ? value.map(text).filter(Boolean) : value ? [text(value)] : [];
  return {
    company, title, url: text(input.url ?? input.job_url), apply_url: text(input.apply_url ?? input.url ?? input.job_url),
    apply_email: text(input.apply_email), contact: text(input.contact), location: text(input.location), mode,
    salary: text(input.salary), batch: input.batch ?? null, experience: text(input.experience),
    skills: array(input.skills).map((skill) => skill.toLowerCase()),
    responsibilities: array(input.responsibilities), requirements: array(input.requirements), notes: text(input.notes),
  };
}
