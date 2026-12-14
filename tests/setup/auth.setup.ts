import { test as setup, expect } from '@playwright/test';
import { creds, failOnCloudflareChallenge, prodBaseUrl, savedProdSessionWorks } from '../helpers';

const STATE = '.auth/prod.json';

// Reuses the saved production session (up to a week old) when it still works, so a run normally doesn't log in at
// all: fewer logins in a row means less chance of Cloudflare's bot check, which blocked the 2026-12-11 run at /login.
setup('log in to production once', async ({ browser }) => {
  const base = prodBaseUrl();
  setup.skip(await savedProdSessionWorks(browser, STATE, base), 'The saved production session still works: no login needed');
  const context = await browser.newContext();
  const page = await context.newPage();
  const c = creds('prod');
  failOnCloudflareChallenge(await page.goto(`${base}/login`), 'the login page');
  const main = page.getByRole('main');
  await main.getByRole('textbox').nth(0).fill(c.email);
  await main.getByRole('textbox').nth(1).fill(c.password);
  await main.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page, 'Sched login failed (still on /login)').not.toHaveURL(/\/login/, { timeout: 20_000 });
  await context.storageState({ path: STATE });
  await context.close();
});
