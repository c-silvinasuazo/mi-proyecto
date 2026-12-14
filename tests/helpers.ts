import { existsSync, statSync } from 'node:fs';
import { APIResponse, Browser, Page, Response, expect, test } from '@playwright/test';

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. Copy .env.example to .env and fill it in.`);
  return value;
}

// Credentials for the project being run: eph uses its own accounts (production accounts don't exist there).
export function creds(projectName: string) {
  const prefix = projectName === 'eph' ? 'EPH_' : 'SCHED_';
  return {
    email: requireEnv(`${prefix}EMAIL`),
    username: process.env[`${prefix}USERNAME`],
    password: requireEnv(`${prefix}PASSWORD`),
  };
}

// eph sometimes drops a request under load (a 503, or "socket hang up"; blocker #8 in ENG-2832). Requests that set up or
// clean up a test's data go through this, which tries twice more, a few seconds apart. The checks themselves never
// retry.
export async function retryRequest(send: () => Promise<APIResponse>) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await send();
      if (response.status() < 500 || attempt === 3) return response;
    } catch (error) {
      if (attempt === 3) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 3_000 * attempt));
  }
}

// Reads the JSON an editor request answers. The editor sometimes prints a PHP notice before it, so this starts at the
// JSON; a server error fails with the status and the start of the page instead of a JSON parse error.
export async function editorJson(response: APIResponse, what: string) {
  const text = await response.text();
  const start = text.search(/\{\s*"/);
  if (!response.ok() || start < 0) throw new Error(`${what}: HTTP ${response.status()} ${text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)}`);
  return JSON.parse(text.slice(start));
}

// Unique suffix for the names of the data a test creates, so runs don't collide (the eph fixtures delete that data
// after each test).
export function runId(): string {
  return new Date().toISOString().replace(/\D/g, '').slice(2, 14);
}

// Logs in to the eph event's editor and saves the session to .auth/eph.json, which every eph test loads. eph has
// its own database: use the docker-cd test admin (see README), not a production account. The payments event
// (EPH_PAYMENTS_URL), the capacity event (EPH_CAPACITY_URL), the registration event (EPH_REGISTRATION_URL) and the
// PD event (EPH_PD_URL) are other events, each with its own session in .auth/.
export async function logInToEphEditor(page: Page, base = requireEnv('EPH_BASE_URL')) {
  await logInToEph(page, 'EPH', base);
  await page.context().storageState({ path: ephSessionFile(base) });
}

export function ephSessionFile(base: string) {
  const host = new URL(base).host;
  const same = (url?: string) => !!url && new URL(url).host === host;
  if (same(process.env.EPH_PAYMENTS_URL)) return '.auth/eph-payments.json';
  if (same(process.env.EPH_CAPACITY_URL)) return '.auth/eph-capacity.json';
  if (same(process.env.EPH_REGISTRATION_URL)) return '.auth/eph-registration.json';
  if (same(process.env.EPH_PD_URL)) return '.auth/eph-pd.json';
  if (same(process.env.EPH_LIVE_URL)) return '.auth/eph-live.json';
  return '.auth/eph.json';
}

// Logs in to the eph event with the admin (EPH) or one of the optional accounts (EPH_SPEAKER, EPH_ATTENDEE). The
// event's /login only asks for the event password; /editor/login takes any account, and non-admins land on the
// public site.
export async function logInToEph(page: Page, prefix: 'EPH' | 'EPH_SPEAKER' | 'EPH_ATTENDEE', base = requireEnv('EPH_BASE_URL')) {
  const url = `${base.replace(/\/$/, '')}/editor/login`;
  const response = await page.goto(url);
  // When eph is down every page answers 503 and the login form never shows: say so instead of a locator timeout.
  if (response && response.status() >= 500) throw new Error(`eph is down: ${url} answered HTTP ${response.status()}`);
  const form = page.locator('form').filter({ has: page.locator('input[type="password"]') }).first();
  await form.getByRole('textbox').first().fill(requireEnv(`${prefix}_USERNAME`));
  await form.locator('input[type="password"]').fill(requireEnv(`${prefix}_PASSWORD`));
  await form.getByRole('button', { name: /^log in$/i }).click();
  await expect(page, `eph login failed for ${prefix}_USERNAME (still on /editor/login)`).not.toHaveURL(/\/editor\/login/, { timeout: 20_000 });
}

// Logs in on the main Sched login page with an email or a username.
// The labels aren't linked to their inputs: the first textbox in the main area is
// "Username or Email address" and the second one is "Password".
// Cloudflare's bot check answers 403 with `cf-mitigated: challenge` and a "Just a moment..." page. The checks never try
// to get past it: they stop with what happened (URL, status, Ray ID), which is what infrastructure needs for an exception.
export function failOnCloudflareChallenge(response: Response | null, where: string) {
  if (response?.headers()['cf-mitigated'] !== 'challenge') return;
  throw new Error(
    `Cloudflare's bot check blocked ${where}: ${response.url()} answered ${response.status()} with cf-mitigated: challenge ` +
      `(Ray ID ${response.headers()['cf-ray'] ?? 'unknown'}). Not bypassed; the run needs a Cloudflare exception.`,
  );
}

export const prodBaseUrl = () => process.env.SCHED_BASE_URL || 'https://sched.com';

// True when a saved session file is at most a week old and still logged in: logged in, /login sends you on; logged out,
// it stays on the login form.
export async function savedProdSessionWorks(browser: Browser, state: string, base: string) {
  if (!existsSync(state) || Date.now() - statSync(state).mtimeMs > 7 * 24 * 60 * 60 * 1000) return false;
  const context = await browser.newContext({ storageState: state });
  try {
    const page = await context.newPage();
    failOnCloudflareChallenge(await page.goto(`${base}/login`), 'the saved-session check');
    return !/\/login/.test(page.url());
  } finally {
    await context.close();
  }
}

export async function login(page: Page, identifier: string, password: string) {
  failOnCloudflareChallenge(await page.goto('/login'), 'the login page');
  const main = page.getByRole('main');
  await main.getByRole('textbox').nth(0).fill(identifier);
  await main.getByRole('textbox').nth(1).fill(password);
  await main.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
}

// Skips a group unless its opt-in variable is set (dev2 writes to the production database;
// the CFP group writes to the production CFP), so these never run by accident.
export function requireTarget(variable: string) {
  test.skip(!process.env[variable], `Set ${variable} in .env to run this group.`);
}
