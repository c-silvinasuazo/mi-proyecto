import { test, expect } from './fixtures';
import type { APIResponse, Locator, Page } from '@playwright/test';
import { runId } from '../helpers';
import { requireEventCreationAllowed } from './preconditions';

// Opens the Dashboard's Create New Event dialog. Without an organization the dialog asks for a new one's name; once
// the admin has one, it's a dropdown instead.
async function openCreateEventDialog(page: Page, dashboard: string, orgName: string) {
  await page.goto(`${dashboard}/my-events`);
  await page.getByRole('button', { name: 'Create New Event' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create New Event' });
  const newOrg = dialog.getByRole('textbox', { name: 'Organization name' });
  if (await newOrg.isVisible()) await newOrg.fill(orgName);
  return dialog;
}

// The URL is checked as it's typed (after a short pause), so type it rather than paste it.
async function typeEventUrl(dialog: Locator, value: string) {
  const box = dialog.getByRole('textbox', { name: 'Event URL' });
  await box.clear();
  await box.pressSequentially(value, { delay: 30 });
  await box.blur();
}

// The main site's API as the Dashboard calls it: the session's token goes as Authorization. A POST (duplicating
// copies the whole event) takes longer than a click's time.
async function dashboardApi(page: Page, main: string) {
  const token = JSON.parse(decodeURIComponent((await page.context().cookies(main)).find((c) => c.name === 'token')!.value));
  const headers = { authorization: token };
  return (path: string, data?: object): Promise<APIResponse> =>
    data ? page.request.post(`${main}/api/${path}`, { headers, data, timeout: 90_000 }) : page.request.get(`${main}/api/${path}`, { headers });
}

// The id of the admin's organization that owns the event `confid`, or undefined.
async function organizationOwning(api: Awaited<ReturnType<typeof dashboardApi>>, confid: string) {
  const orgs = (await (await api('org/list')).json()).organizations as { id: string }[];
  for (const org of orgs) {
    const confs = JSON.stringify(await (await api(`org/conf?orgid=${org.id}&format=json`)).json());
    if (confs.includes(`"${confid}"`)) return org.id;
  }
  return undefined;
}

// F2 events. Cases still marked fixme are placeholders until they're recorded (see README: Recording a flow).
test.describe('F2 events', () => {
  // TC-F2-08 (ENG-446): Dashboard -> My Events -> Create New Event (organization, name, URL) -> Create opens the new
  // event's editor, logged in, with no redirect to Contact Us. Opt-in: each run creates an event on eph that can't be
  // deleted. The /signup half of the title (TC-F2-01) stays manual: /signup has a captcha on eph.
  test('TC-F2-01 / TC-F2-08: creates an event from /signup and from the Dashboard; its editor opens', async ({ page, baseURL }) => {
    requireEventCreationAllowed();
    const dashboard = new URL(baseURL!).origin.replace(/\/\/[^.]+\./, '//dashboard.');
    const url = `qaf2${runId()}`;
    const dialog = await openCreateEventDialog(page, dashboard, `QA F2 Org ${url}`);
    await dialog.getByRole('textbox', { name: 'Event name' }).fill(`QA F2 event ${url}`);
    await typeEventUrl(dialog, url);
    const create = dialog.getByRole('button', { name: 'Create New Event' });
    await expect(create).toBeEnabled({ timeout: 15_000 });
    await create.click();
    // The new event's subdomain is built from what was typed (on eph it came out as "qaf2event<url>"), so check that it
    // contains the unique part and that its editor opened.
    await expect(page, 'Creating the event did not open its editor').toHaveURL(new RegExp(`//[^/]*${url}[^/]*\\.[^/]+/editor`), { timeout: 60_000 });
    await expect(page, 'Creating the event redirected to Contact Us').not.toHaveURL(/contact/i);
    await expect(page, 'The new event asked to log in').not.toHaveURL(/login/);
  });

  // TC-F2-04: in the Dashboard's Create New Event, a taken URL (an existing event) and a reserved one ("admin") show a
  // warning and keep Create disabled; a free URL enables it. Nothing is created.
  test('TC-F2-04: a taken or reserved URL disables "Create event"', async ({ page, baseURL }) => {
    const dashboard = new URL(baseURL!).origin.replace(/\/\/[^.]+\./, '//dashboard.');
    const dialog = await openCreateEventDialog(page, dashboard, `QA F2 Org ${runId()}`);
    const create = dialog.getByRole('button', { name: 'Create New Event' });
    await typeEventUrl(dialog, `qaf2free${runId()}`);
    await expect(create, 'A free URL should enable Create').toBeEnabled({ timeout: 15_000 });

    const existing = new URL(baseURL!).hostname.split('.')[0];
    for (const taken of [existing, 'admin']) {
      await typeEventUrl(dialog, taken);
      await expect(dialog.getByRole('status').or(dialog.getByText(/not available|already taken/i)).first(), `No warning for the URL "${taken}"`).toContainText(/not available|taken/i);
      await expect(create, `Create is enabled for the URL "${taken}"`).toBeDisabled();
    }
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  });

  // REG-014 / TC-F2-03 (ENG-2022, ENG-271, ENG-2240): duplicating the payments event (which sells with Sched Ticketing,
  // the case ENG-2022 was reported for) with every option checked gives a copy that isn't switched to Eventbrite, keeps
  // the registration form with Sched registration still on, and shows the current Settings sections. It sends the request the Dashboard's Duplicate
  // Event dialog sends. Each run creates an event on eph that can't be deleted, so it's opt-in (see TC-F2-01).
  test('REG-014 / ENG-271: duplicating keeps registration off Eventbrite and shows current Settings labels', async ({ page, baseURL }) => {
    requireEventCreationAllowed();
    test.skip(!process.env.EPH_PAYMENTS_URL, 'Duplicates the payments event (EPH_PAYMENTS_URL), which uses Sched Ticketing');
    const source = new URL(process.env.EPH_PAYMENTS_URL!).hostname.split('.')[0];
    const main = new URL(baseURL!).origin.replace(/\/\/[^.]+\./, '//');
    await page.goto('/editor');
    const api = await dashboardApi(page, main);
    const orgid = await organizationOwning(api, source);
    expect(orgid, `No organization of the admin owns ${source}`).toBeTruthy();
    const options = ['sessions', 'venues', 'moderators', 'custom pages', 'admins', 'speakers', 'artists', 'sponsors', 'exhibitors', 'registration form', 'session feedback form', 'event feedback form', 'badges', 'appearance', 'content', 'speaker tools', 'attendance', 'privacy'];
    const confid = `qadup${runId()}`;
    const created = await api('org/create-conf', { orgid, deptid: orgid, name: `QA duplicate ${runId()}`, confid, source_conf: { confid: source, options } });
    expect(created.status(), `Duplicating ${source} failed: ${(await created.text()).slice(0, 200)}`).toBe(201);

    const copy = `https://${confid}.${new URL(main).host}`;
    await page.goto(`${copy}/editor`);
    expect(await page.content(), 'The copy should not be switched to Eventbrite registration (ENG-2022)').toContain('"privacy_eventbrite":"false"');
    await page.goto(`${copy}/editor/registration`);
    await expect(page.getByRole('button', { name: 'Customize Form' }), 'The copy should keep the registration form (ENG-2240)').toBeVisible();
    // Copies made before Marko's ENG-2022 fix (eph, 2026-11-25) had "Enable Sched Registration" off.
    await expect(page.locator('#enable-registration'), 'The copy should keep Sched registration on (ENG-2022)').toBeChecked();
    await page.goto(`${copy}/editor/settings`);
    for (const section of ['Session Visibility', 'Waitlist Settings']) {
      await expect(page.getByText(section).first(), `The copy's Settings should show "${section}" (ENG-271)`).toBeVisible();
    }
  });
});
