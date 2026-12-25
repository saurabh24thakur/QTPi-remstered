const words = (value) => String(value ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const containsTokens = (haystack, needle) => {
  const h = words(haystack); const n = words(needle);
  if (!n.length) return false;
  for (let i = 0; i <= h.length - n.length; i++) if (n.every((token, j) => h[i + j] === token)) return true;
  return false;
};

export function scoreFit(job, profile) {
  const reasons = [];
  const batch = Number(profile.batch) === Number(job.batch) || !job.batch || containsTokens(job.batch, 'fresher') || containsTokens(job.experience, 'fresher');
  let points = batch ? 30 : 0;
  reasons.push(`${batch ? 30 : 0}/30 batch and experience alignment`);
  const modeFit = job.mode !== 'on-site' || profile.nocAvailable === true;
  points += modeFit ? 20 : 0;
  reasons.push(modeFit ? '20/20 mode/NOC alignment' : '0/20 mode/NOC alignment: on-site role requires NOC availability');
  const description = [...(job.skills ?? []), ...(job.requirements ?? []), ...(job.responsibilities ?? []), job.title, job.notes].join(' ');
  const jobSkills = job.skills?.length ? job.skills : (profile.skills ?? []).filter((skill) => containsTokens(description, skill));
  const matched = jobSkills.filter((skill) => (profile.skills ?? []).some((candidateSkill) => containsTokens(skill, candidateSkill) || containsTokens(candidateSkill, skill)));
  const skillPoints = jobSkills.length ? Math.round(30 * matched.length / jobSkills.length) : 0;
  points += skillPoints;
  reasons.push(`${skillPoints}/30 skills matched (${matched.join(', ') || 'none'})`);
  const years = Number((String(job.experience ?? '').match(/(\d+)\s*(?:\+\s*)?(?:years?|yrs?)/i) ?? [])[1] ?? 0);
  const experiencePoints = years === 0 ? 20 : Math.max(0, 20 - years * 6);
  points += experiencePoints;
  reasons.push(`${experiencePoints}/20 experience alignment (${years ? `${years} years requested` : 'fresher/unspecified'})`);
  const score = Math.max(0, Math.min(100, points));
  return { score, verdict: score >= 75 ? 'strong' : score >= 50 ? 'reach' : 'long-shot', reasons };
}
