import { test, expect, BrowserContextOptions, Page } from '@playwright/test';
import * as zlib from 'zlib';
import { editorJson, logInToEph, retryRequest, runId } from '../helpers';

// Attendee helpers shared by the eph specs that add people. The eph fixtures (fixtures.ts) remove them after each test.

const added: string[] = [];

// Adds an attendee and returns their name, id and email. It sends the request Attendees -> Add New -> Add sends
// (what=savePerson), so tests that only need an attendee don't go through the form; TC-F10-02 checks the form's
// buttons with addAttendeeFromEditor.
export async function addAttendee(page: Page) {
  const name = `QA add ${runId()}${added.length}`;
  const email = `${name.replace(/\W+/g, '-').toLowerCase()}@example.com`;
  const response = await retryRequest(() => page.request.post('/editor/people?role=attendees', {
    form: { what: 'savePerson', 'data[name]': name, 'data[url]': 'http://usesavedvalue', 'data[email]': email, 'data[from]': 'control panel user add form' },
  }));
  const result = await editorJson(response, `Adding the attendee "${name}"`);
  expect(result.status, `Adding the attendee "${name}" failed: ${JSON.stringify(result).slice(0, 200)}`).toBe('OK');
  const id = String(result.results.id);
  added.push(id);
  return { name, id, email };
}

// Adds an attendee from Attendees -> Add New with "Add" or "Add + Send Invite" and returns their name, id and email.
export async function addAttendeeFromEditor(page: Page, button: 'Add' | 'Add + Send Invite') {
  const name = `QA ${button === 'Add' ? 'add' : 'invite'} ${runId()}${added.length}`;
  const email = `${name.replace(/\W+/g, '-').toLowerCase()}@example.com`;
  await page.goto('/editor/attendees');
  await page.getByRole('button', { name: 'Add New' }).click();
  await page.locator('input[name="attendees-name"]').fill(name);
  await page.locator('input[name="attendees-email"]').fill(email);
  await page.getByRole('button', { name: button, exact: true }).click();
  // The add finishes in the background; reload the list until the attendee shows up.
  const row = page.getByRole('row').filter({ hasText: name });
  await expect.poll(async () => {
    await page.goto('/editor/attendees');
    return row.count();
  }, { message: `"${button}" did not add the attendee`, timeout: 30_000 }).toBe(1);
  const id = (await row.locator('input.row_checkbox').getAttribute('value'))!;
  added.push(id);
  return { name, id, email };
}

// Removes the attendees the running test added, the way the editor's Remove button does.
export async function removeAddedAttendees(page: Page) {
  for (const id of added.splice(0)) {
    const response = await retryRequest(() => page.request.post('/editor/attendees', { form: { what: 'deleteConfirmed', 'data[confirm]': 'Y', 'data[id]': id } }));
    expect(response.ok(), `Could not remove attendee ${id}`).toBeTruthy();
  }
}

const addedSpeakers: string[] = [];

// The event's speakers named exactly `name`. They are removed after the test (removeAddedSpeakers), since they come
// from something the test did (a CFP sync).
export async function speakersNamed(page: Page, name: string) {
  const response = await retryRequest(() => page.request.post('/editor/schedule?compact=y', { form: { what: 'actionGetRoleMembers' } }));
  const speakers = Object.values((await editorJson(response, 'Listing the speakers')).results?.speakers ?? {}) as { id: string; name: string | null }[];
  const named = speakers.filter((speaker) => speaker.name === name);
  for (const { id } of named) if (!addedSpeakers.includes(id)) addedSpeakers.push(id);
  return named;
}

// Removes the speakers the running test brought in, the way Speakers -> Bulk Actions -> Remove does.
export async function removeAddedSpeakers(page: Page) {
  for (const id of addedSpeakers.splice(0)) {
    const response = await retryRequest(() => page.request.post('/editor/speakers', { form: { what: 'deleteMulti', 'data[]': id } }));
    expect(response.ok(), `Could not remove speaker ${id}`).toBeTruthy();
  }
}

// Returns the display name of a speaker account, giving it one first if it has none. On demofriends the seed speaker
// (demofriendsspeaker) had no name, and a nameless speaker breaks the session form's Attach People list for every
// session ("Cannot read properties of null (reading 'toLowerCase')" while the editor sorts people by name).
export async function ensureSpeakerName(page: Page, username: string) {
  const response = await page.request.post('/editor/schedule?compact=y', { form: { what: 'actionGetRoleMembers' } });
  const speakers = Object.values((await response.json()).results?.speakers ?? {}) as { id: string; username: string; name: string | null }[];
  const speaker = speakers.find((person) => person.username === username);
  expect(speaker, `${username} is not a speaker on this event`).toBeTruthy();
  if (speaker!.name) return speaker!.name;
  const name = 'Demo Speaker';
  await page.goto(`/editor/speakers?id=${speaker!.id}#person-edit-tab`);
  const tab = page.locator('#person-edit-tab');
  await tab.locator('input[name="name"]').fill(name);
  const saved = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/editor/speakers'));
  await tab.getByRole('button', { name: 'Save Profile' }).click();
  expect((await (await saved).json()).status, `Could not name the speaker ${username}`).toBe('OK');
  test.info().annotations.push({ type: 'eph data', description: `${username} had no name; set it to "${name}"` });
  return name;
}

// A solid-color PNG, so a test can upload images that differ from each other. 400x400 by default: the editor's photo
// crop rejects tiny images ("Wrong resize size given." for an 8x8 one on eph, 2026-11-16).
export function solidPng(red: number, green: number, blue: number, size = 400) {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => [red, green, blue]).flat())]);
  const pixels = zlib.deflateSync(Buffer.concat(Array.from({ length: size }, () => row)));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', pixels), chunk('IEND', Buffer.alloc(0))]);
}

// Sets the profile photo of an attendee who has none yet, from the editor (photo area, crop step's Accept, Save
// Profile). The photo area is a Dropzone.js zone (it lives in #edit-person-photo); clicking it doesn't open a file
// chooser here, so the test fills Dropzone's hidden file input.
export async function setAttendeePhoto(page: Page, id: string, png: Buffer) {
  await page.goto(`/editor/attendees?id=${id}#person-edit-tab`);
  await expect(page.locator('#edit-person-photo .avatar-dropzone')).toBeVisible({ timeout: 15_000 });
  // Dropzone keeps its instance on the element as .dropzone once it's set up, and replaces its input after each upload.
  const marker = `attendee-photo-${id}-${Date.now()}`;
  await expect.poll(() => page.evaluate((marker) => {
    const ready = [...document.querySelectorAll('#edit-person-photo .avatar-dropzone')].find((el) => (el as any).dropzone && (el as HTMLElement).offsetParent);
    if (ready) (ready as any).dropzone.hiddenFileInput.setAttribute('data-qa', marker);
    return !!ready;
  }, marker), { message: 'The photo area never became ready (does the attendee already have a photo?)', timeout: 20_000 }).toBe(true);
  await page.locator(`input[data-qa="${marker}"]`).setInputFiles({ name: `qa-${id}.png`, mimeType: 'image/png', buffer: png });
  const accept = page.getByRole('button', { name: 'Accept' });
  await accept.click();
  await expect(accept).toBeHidden();
  const saved = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/editor/attendees'));
  await page.locator('#person-edit-tab').getByRole('button', { name: 'Save Profile' }).click();
  await saved;
}

// The bytes of an attendee's current profile photo, as the editor shows it (profile photos live on the avatars host,
// under the person's id).
export async function attendeePhoto(page: Page, id: string) {
  await page.goto(`/editor/attendees?id=${id}#person-edit-tab`);
  const img = page.locator(`#person-edit-tab img[src*="/${id}/avatar"]`).first();
  await expect(img, `Attendee ${id} has no profile photo`).toBeVisible();
  const src = (await img.getAttribute('src'))!;
  return { src, bytes: await expectImageLoads(page, src) };
}

// Fetches an image the editor points to and fails unless it really loads. On eph, profile photos point to the
// production avatars host with the eph person's id (blocker #5 in ENG-2832): it answers 403, or, when a production
// person happens to have the same id, someone else's photo, so a load there proves nothing. In that case the check is
// skipped with a note and this returns null; callers that need the bytes skip the rest of the test.
export async function expectImageLoads(page: Page, src: string) {
  const url = new URL(src, page.url());
  if (url.hostname === 'avatars.sched.co' && new URL(page.url()).hostname.endsWith('.eph.sched.co')) {
    test.info().annotations.push({ type: 'skipped step', description: `The photo loading: eph points photos to production's avatars host (blocker #5 in ENG-2832): ${src}` });
    return null;
  }
  const response = await page.request.get(url.toString());
  test.info().annotations.push({ type: 'image', description: `${response.status()} ${src}` });
  expect(response.ok() && /^image\//.test(response.headers()['content-type'] ?? ''), `The photo doesn't load: HTTP ${response.status()} ${response.headers()['content-type']} from ${src}`).toBe(true);
  return response.body();
}

// Logs one of the optional accounts (EPH_ATTENDEE, EPH_SPEAKER) in to the event at baseURL in a browser of its own, and
// joins the event if the account hasn't yet (an account has to join before it can build a schedule). Returns the page.
// Options go to its browser (a timezoneId, say).
export async function joinedAs(newPage: (options?: BrowserContextOptions) => Promise<Page>, baseURL: string, prefix: 'EPH_ATTENDEE' | 'EPH_SPEAKER', options: BrowserContextOptions = {}) {
  const page = await newPage({ ...options, baseURL, storageState: { cookies: [], origins: [] } });
  await logInToEph(page, prefix, baseURL);
  // The Join Event prompt shows on the event site, not on the page the login lands on.
  await page.goto('/');
  const join = page.getByRole('button', { name: 'Join Event' }).or(page.getByRole('link', { name: 'Join Event' }));
  if (await join.count()) {
    await join.first().click();
    await expect(join, `${prefix}_USERNAME could not join the event`).toHaveCount(0);
  }
  return page;
}

// Adds or removes one of the event's People Tags (Settings -> People Tags) on an attendee, the request Attendees ->
// Bulk Actions -> Tag sends (what=tagMulti). Returns the tag's id.
export async function setPeopleTag(page: Page, userId: string, tag: string, on: boolean) {
  await page.goto('/editor/attendees');
  const options = await page.locator('#assign-multi-tags').evaluate((select) => Object.values((select as any).selectize.options) as { text: string; value: string }[]);
  const id = options.find((option) => option.text === tag)?.value;
  expect(id, `The event has no People Tag "${tag}" (Settings -> People Tags)`).toBeTruthy();
  const response = await retryRequest(() => page.request.post('/editor/attendees', { form: { what: 'tagMulti', 'data[userIds]': userId, [on ? 'data[assign][]' : 'data[deAssign][]']: id! } }));
  expect(response.ok(), `Could not ${on ? 'add' : 'remove'} the People Tag "${tag}"`).toBe(true);
  return id!;
}

// The id of the event's attendee with this username, from Attendees.
export async function attendeeId(page: Page, username: string) {
  await page.goto('/editor/attendees');
  return page.getByRole('row').filter({ hasText: username }).locator('input.row_checkbox').getAttribute('value');
}
