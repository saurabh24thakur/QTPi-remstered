import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseJobCard } from '../src/jobapply/jobCard.js';
import { scoreFit } from '../src/jobapply/fit.js';
import { generateAnswers } from '../src/jobapply/answers.js';
import { generateEmail } from '../src/jobapply/email.js';

test('parses and normalizes a valid job card', () => {
  const job = parseJobCard({ company: 'Acme', title: 'Engineer', mode: 'Work from home', skills: ['Node.JS', 'React'] });
  assert.equal(job.mode, 'remote');
  assert.deepEqual(job.skills, ['node.js', 'react']);
});

test('rejects cards missing company or title', () => {
  assert.throws(() => parseJobCard({ title: 'Engineer' }), /company/);
  assert.throws(() => parseJobCard({ company: 'Acme' }), /title/);
});

test('remote fresher role scores strong when candidate skills match', () => {
  const profile = { batch: 2028, nocAvailable: false, skills: ['JavaScript', 'React'] };
  const job = parseJobCard({ company: 'Acme', title: 'Frontend Intern', mode: 'remote', batch: 2028, experience: 'Fresher', skills: ['javascript', 'react'] });
  assert.equal(scoreFit(job, profile).verdict, 'strong');
});

test('on-site role without NOC and with three years experience loses fit', () => {
  const profile = { batch: 2028, nocAvailable: false, skills: ['Python'] };
  const job = parseJobCard({ company: 'Acme', title: 'Python Developer', mode: 'on-site', batch: 2028, experience: '3 years', skills: ['Python'] });
  assert.ok(['reach', 'long-shot'].includes(scoreFit(job, profile).verdict));
  assert.match(scoreFit(job, profile).reasons.join(' '), /NOC/);
});

test('skill matching uses whole tokens (java does not match javascript)', () => {
  const result = scoreFit({ batch: 2028, mode: 'remote', skills: ['javascript'], requirements: [], responsibilities: [], experience: '' }, { batch: 2028, nocAvailable: true, skills: ['java'] });
  assert.match(result.reasons.join(' '), /none/);
});

test('agent job returns the prescribed AI answers', () => {
  const answers = generateAnswers({ title: 'AI Agent Engineer', skills: [], requirements: [], responsibilities: ['Build AI agents'] }, { skills: [], projects: {} });
  assert.equal(answers[0].a, 'Yes');
  assert.match(answers[1].a, /Anthropic API \(Claude\)/);
  assert.match(answers[2].a, /QTPi-remstered/);
});

test('package writer stores email, answers and a resume variant outside the repository', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'qtpi-jobapply-'));
  const previousDataDir = process.env.QTPI_HOME;
  process.env.QTPI_HOME = join(dir, '.qtpi');
  try {
    const { preparePackage } = await import(`../src/jobapply/prepare.js?test=${Date.now()}`);
    const { pkg, file } = await preparePackage({ id: 'test123', company: 'Acme', title: 'AI Agent Developer', url: 'https://example.com/job', apply_url: 'https://example.com/apply', skills: ['agents'] }, { name: 'Saurabh Singh', degree: 'B.Tech CSE', batch: 2028, skills: ['JavaScript'], projects: { QTPi: 'https://github.com/saurabh24thakur/QTPi-remstered', MockMate: '' }, email: 's@example.com', phone: '123', location: 'India' });
    assert.equal(pkg.resumeVariant, 'ai');
    assert.equal(pkg.email.to, '');
    assert.equal(pkg.answers[0].a, 'Yes');
    assert.match(await readFile(file, 'utf8'), /AI Agent Developer/);
    assert.ok(file.startsWith(join(dir, '.qtpi')));
  } finally {
    if (previousDataDir === undefined) delete process.env.QTPI_HOME; else process.env.QTPI_HOME = previousDataDir;
    await rm(dir, { recursive: true, force: true });
  }
});

test('email subject is deterministic and body ends with contact block', () => {
  const email = generateEmail({ company: 'Acme', title: 'Developer', skills: [] }, { name: 'Saurabh Singh', degree: 'B.Tech CSE', skills: [], projects: {}, email: 'a@b.com', phone: '123', location: 'India' });
  assert.equal(email.subject, 'Developer - Application - Saurabh Singh (B.Tech CSE)');
  assert.ok(email.body.endsWith('Saurabh Singh\na@b.com\n123\nIndia'));
});
