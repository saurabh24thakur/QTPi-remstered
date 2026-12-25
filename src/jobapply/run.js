export async function runApplication(pkg, { dry = false } = {}) {
  if (!process.env.BROWSERBASE_API_KEY) return { ok: false, message: 'Phase 3 browser automation is unavailable: set BROWSERBASE_API_KEY and provider credentials to enable Stagehand.' };
  try { await import('@browserbasehq/stagehand'); }
  catch { return { ok: false, message: 'Phase 3 browser automation is unavailable: install @browserbasehq/stagehand and configure provider credentials.' }; }
  // No submit action exists in this runner. A browser session should be reviewed
  // by a person at any OTP/2FA prompt and again before the portal submit button.
  return { ok: false, message: `${dry ? 'Dry run' : 'Run'} is safely gated: Stagehand session wiring is not configured yet for ${pkg.apply_url}. No portal fields were submitted.` };
}
