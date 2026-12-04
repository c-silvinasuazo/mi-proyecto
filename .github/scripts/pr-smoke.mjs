// Helpers for the PR smoke workflow (.github/workflows/pr-smoke.yml). Node 22, no dependencies.
//   node .github/scripts/pr-smoke.mjs url <PR number, PR URL or eph URL>  prints the eph event URL
//   node .github/scripts/pr-smoke.mjs wait <eph URL> [minutes]            waits until the eph answers 200 (default 20 min)
//   node .github/scripts/pr-smoke.mjs eph-down <eph URL> <results.json>   exits 0 when the run failed because eph answered 503
//   node .github/scripts/pr-smoke.mjs summary <results.json> <report URL> prints the Markdown summary
// Never prints credentials: they only reach Playwright, through the environment.
import { readFileSync } from 'node:fs';

const [command, ...args] = process.argv.slice(2);

// A PR number ("1863"), a GitHub PR URL (".../pull/1863") or an eph URL ("https://demofriends.pr-1863.eph.sched.co/...").
function ephUrl(input) {
  const value = (input ?? '').trim();
  const eph = value.match(/^https:\/\/[a-z0-9-]+\.pr-\d+\.eph\.sched\.co/);
  if (eph) return eph[0];
  const pr = value.match(/^(?:https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/)?(\d+)\/?$/);
  if (pr) return `https://demofriends.pr-${pr[1]}.eph.sched.co`;
  throw new Error(`Not a PR number, PR URL or PR eph URL: "${value}"`);
}

async function status(url) {
  try {
    return (await fetch(`${url}/editor/login`, { redirect: 'manual', signal: AbortSignal.timeout(30_000) })).status;
  } catch (error) {
    return `no answer (${error.cause?.code ?? error.name})`;
  }
}

// A new eph answers 503 (or nothing) for a few minutes while its containers start.
async function wait(url, minutes = 20) {
  const deadline = Date.now() + minutes * 60_000;
  for (;;) {
    const answer = await status(url);
    console.log(`${new Date().toISOString()} ${url}/editor/login: ${answer}`);
    if (answer === 200) return;
    if (Date.now() > deadline) throw new Error(`${url} didn't answer 200 within ${minutes} minutes (last: ${answer})`);
    await new Promise((resolve) => setTimeout(resolve, 20_000));
  }
}

// Every test result in the JSON report of the eph-pr-smoke project (the eph-setup logins aren't smoke checks).
function results(file) {
  const report = JSON.parse(readFileSync(file, 'utf8'));
  const tests = [];
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) tests.push({ title: spec.title, file: spec.file, project: test.projectName, status: test.status, results: test.results });
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of report.suites ?? []) walk(suite);
  return { setupFailed: tests.some((t) => t.project === 'eph-setup' && t.status === 'unexpected'), checks: tests.filter((t) => t.project === 'eph-pr-smoke'), duration: report.stats?.duration ?? 0 };
}

async function ephDown(url, file) {
  let failed = true;
  let mentions503 = false;
  try {
    const { setupFailed, checks } = results(file);
    failed = setupFailed || checks.some((t) => t.status === 'unexpected');
    // logInToEph says "eph is down: <url> answered HTTP 503"; areas' page checks name the status too.
    mentions503 = /HTTP 503|Received: 503/.test(readFileSync(file, 'utf8'));
  } catch {
    // No report: Playwright didn't get as far as writing it.
  }
  const now = await status(url);
  console.log(`failed: ${failed}, a failure mentions HTTP 503: ${mentions503}, eph answers now: ${now}`);
  return failed && (mentions503 || now === 503);
}

function summary(file, reportUrl) {
  const { setupFailed, checks, duration } = results(file);
  const count = (s) => checks.filter((t) => t.status === s).length;
  const failed = checks.filter((t) => t.status === 'unexpected');
  const lines = [
    `### PR smoke check: ${failed.length || setupFailed ? 'failures' : 'passed'} (informational, never blocks the PR)`,
    '',
    `Target: ${process.env.EPH_BASE_URL ?? '?'}`,
    '',
    `| Passed | Failed | Flaky (passed on retry) | Skipped | Time |`,
    `| --- | --- | --- | --- | --- |`,
    `| ${count('expected')} | ${failed.length} | ${count('flaky')} | ${count('skipped')} | ${Math.round(duration / 60_000)} min |`,
    '',
  ];
  if (setupFailed) lines.push('The eph login (eph-setup) failed, so the checks didn\'t run: is the eph up, and are the docker-cd test accounts there?', '');
  if (failed.length) lines.push('Failed:', ...failed.map((t) => `- ${t.title} (\`${t.file}\`)`), '');
  if (process.env.RETRIED_AFTER_503) lines.push('The first run hit HTTP 503 from eph; these are the results of the second run.', '');
  lines.push(`Report (Playwright HTML, traces of failures): ${reportUrl || 'not uploaded'}`);
  return lines.join('\n');
}

if (command === 'url') console.log(ephUrl(args[0]));
else if (command === 'wait') await wait(args[0], Number(args[1] ?? 20));
else if (command === 'eph-down') process.exit((await ephDown(args[0], args[1])) ? 0 : 1);
else if (command === 'summary') console.log(summary(args[0], args[1]));
else throw new Error(`Unknown command: ${command}`);
