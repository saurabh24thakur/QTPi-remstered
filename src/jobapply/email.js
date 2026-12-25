export function generateEmail(job, profile) {
  const jd = [...(job.skills ?? []), ...(job.requirements ?? []), ...(job.responsibilities ?? []), job.title].join(' ').toLowerCase();
  const ai = /\b(ai|agent|llm|machine learning)\b/.test(jd);
  const payments = /\b(payment|payments|backend|api|database)\b/.test(jd);
  const selected = ai ? ['QTPi', 'MockMate'] : payments ? ['VigilPay'] : ['VigilPay', 'QTPi'];
  const projects = selected.filter((name) => profile.projects?.[name]).map((name) => `${name}${profile.projects[name] ? ` (${profile.projects[name]})` : ''}`);
  const firstName = profile.name?.split(/\s+/)[0] || 'there';
  const body = `Dear ${job.contact || 'Hiring Team'},\n\nI am writing to apply for the ${job.title} role at ${job.company}. I am a ${profile.degree || 'candidate'} graduating in ${profile.batch}, with experience relevant to this opportunity.\n\n${projects.length ? `Selected projects: ${projects.join('; ')}.\n\n` : ''}My relevant skills include ${(profile.skills ?? []).join(', ')}. I would welcome the opportunity to discuss how I can contribute to your team.\n\nRegards,\n${profile.name}\n${profile.email || ''}\n${profile.phone || ''}\n${profile.location || ''}`;
  return { to: job.apply_email || '', subject: `${job.title} - Application - ${profile.name} (${profile.degree || 'B.Tech CSE'})`, body, greetingName: firstName };
}
