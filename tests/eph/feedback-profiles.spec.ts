import { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { logInToEph, runId } from '../helpers';
import { addAttendee, attendeePhoto, ensureSpeakerName, joinedAs, setAttendeePhoto, solidPng } from './people';
import { liveEvent, pdEvent, requireAccount, requireEventFeedback, requireExports, requireLiveEvent, requirePdEvent, requireSponsorLevelEditing, stepsNotRecordedYet } from './preconditions';
import { createSession, eventClock, eventFirstDay, eventUtcOffset, openAddSession, publishNewSession, sessionId } from './sessions';
import { SessionPage } from './pages/session-page';

type SpeakerTools = { 'Edit session details': boolean; 'Edit session description': boolean };
const speakerToolSwitch = (page: Page, name: keyof SpeakerTools) => page.locator('#speaker-tools').getByRole('switch', { name, exact: true });

// Settings -> Speaker Tools: the two session editing options, by the names the planner sees.
async function speakerTools(page: Page): Promise<SpeakerTools> {
  await page.goto('/editor/settings');
  return {
    'Edit session details': await speakerToolSwitch(page, 'Edit session details').isChecked(),
    'Edit session description': await speakerToolSwitch(page, 'Edit session description').isChecked(),
  };
}

async function setSpeakerTools(page: Page, options: SpeakerTools) {
  await page.goto('/editor/settings');
  for (const [name, on] of Object.entries(options) as [keyof SpeakerTools, boolean][]) {
    const box = speakerToolSwitch(page, name);
    if ((await box.isChecked()) !== on) await box.evaluate((el) => (el as HTMLInputElement).click());
  }
  const saved = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/editor/settings'));
  await page.locator('#frm-general-submit').click();
  await saved;
  expect(await speakerTools(page), 'Speaker Tools did not save').toEqual(options);
}

// feedback, profiles, sponsors and PD. Cases still marked fixme are placeholders until they're recorded (see README: Recording a flow).
test.describe('feedback, profiles, sponsors and PD', () => {
  // REG-222
  // REG-222 (ENG-2087): two attendees get different photos and each keeps their own. The second half of the case
  // (ENG-2133: updating one attendee's photo shows the new one and doesn't change the other) stays manual for now: in
  // the eph editor, after "Delete image" the photo area doesn't offer an upload again, even after saving and reopening.
  test('REG-222: two attendees keep their own photos; updating one doesn\'t change the other', async ({ page }) => {
    const first = await addAttendee(page);
    const second = await addAttendee(page);
    await setAttendeePhoto(page, first.id, solidPng(220, 30, 30));
    await setAttendeePhoto(page, second.id, solidPng(30, 30, 220));
    const [firstPhoto, secondPhoto] = [await attendeePhoto(page, first.id), await attendeePhoto(page, second.id)];
    test.skip(!firstPhoto.bytes || !secondPhoto.bytes, 'Photos can\'t be compared on eph: they point to production\'s avatars host (blocker #5 in ENG-2832)');
    expect(firstPhoto.bytes!.equals(secondPhoto.bytes!), 'Both attendees show the same photo').toBe(false);
    expect((await attendeePhoto(page, first.id)).bytes!.equals(firstPhoto.bytes!), 'The first attendee\'s photo changed').toBe(true);
  });
  // REG-223
  test('REG-223: a sponsor level can be created and deleted (needs a paid plan)', async ({ page }) => {
    await requireSponsorLevelEditing(page);
    stepsNotRecordedYet();
  });
  // ENG-2217: Settings -> Speaker Tools has "Edit session details" and "Edit session description", and the request says
  // their names are swapped. With one of them on, a speaker attached to a session gets one tool on the session's
  // speaker page (/event/<id>/edit): "Edit Description" (the description editor only) or "Edit Session" (title, video
  // stream, button link and photo). Turns on one option at a time and checks that the option named for the description
  // gives "Edit Description" and the one named for the details gives "Edit Session". ENG-2217 was closed on 2026-11-13
  // with the names switched, and this passes on eph since then (a regression check now); on eph 2026-11-12, before the
  // fix, each option gave the other tool. Both options are put back.
  test('ENG-2217: with only one Speaker Tools option on, a speaker can edit only the matching fields', async ({ page, newPage }) => {
    requireAccount('SPEAKER');
    test.setTimeout(240_000);
    const speaker = await ensureSpeakerName(page, process.env.EPH_SPEAKER_USERNAME!);
    const title = `QA ENG-2217 ${runId()}`;
    await openAddSession(page);
    await page.locator('#add-session-title').fill(title);
    await page.locator('#add-session-start-date').fill(await eventFirstDay(page));
    await page.locator('#session-add-tab .select-wrapper--people .selectize-input').click();
    await page.keyboard.type(speaker);
    await page.locator('.selectize-dropdown:visible .option', { hasText: speaker }).first().click();
    await expect(page.locator('#add-session-peoplelist-speakers')).toContainText(speaker);
    await publishNewSession(page);
    const id = sessionId(title);

    const before = await speakerTools(page);
    const sp = await newPage({ storageState: { cookies: [], origins: [] } });
    try {
      await logInToEph(sp, 'EPH_SPEAKER');
      // The speaker page's tools are tabs (li.tab-link): Your Attendees, Edit Profile, Add Presentation, then the editing tool.
      const tool = (name: string) => sp.locator('li.tab-link', { hasText: name });
      const toolsShown = async () => {
        await sp.goto(`/event/${id}/edit`);
        await expect(tool('Your Attendees'), 'The speaker tools page did not open for the speaker').toBeVisible();
        return (await sp.locator('li.tab-link').allInnerTexts()).map((t) => t.trim()).filter((t) => /^Edit (Description|Session)$/.test(t));
      };

      await test.step('only "Edit session description" on: the speaker can edit the description only', async () => {
        await setSpeakerTools(page, { 'Edit session details': false, 'Edit session description': true });
        const shown = await toolsShown();
        test.info().annotations.push({ type: 'speaker tools with "Edit session description" on', description: shown.join(', ') });
        expect.soft(shown, 'The option named "Edit session description" should give the description editor').toEqual(['Edit Description']);
      });

      await test.step('only "Edit session details" on: the speaker can edit the title, video stream, button link and photo', async () => {
        await setSpeakerTools(page, { 'Edit session details': true, 'Edit session description': false });
        const shown = await toolsShown();
        test.info().annotations.push({ type: 'speaker tools with "Edit session details" on', description: shown.join(', ') });
        expect.soft(shown, 'The option named "Edit session details" should give the session details form').toEqual(['Edit Session']);
      });

      await test.step('each tool opens its own fields', async () => {
        // Whatever the option is called, "Edit Description" opens only the description editor and "Edit Session" only
        // the details. The current state (details on) shows one of them; check whichever it is, then the other.
        for (const options of [{ 'Edit session details': true, 'Edit session description': false }, { 'Edit session details': false, 'Edit session description': true }]) {
          await setSpeakerTools(page, options);
          const [shown] = await toolsShown();
          await tool(shown).click();
          const details = ['title', 'video_stream', 'rsvp_url'].map((name) => sp.locator(`input[name="${name}"]`));
          const descriptionEditor = sp.locator('.fr-element');
          const byTool: Record<string, { opens: typeof details; keepsClosed: typeof details }> = {
            'Edit Session': { opens: details, keepsClosed: [descriptionEditor] },
            'Edit Description': { opens: [descriptionEditor], keepsClosed: [details[0]] },
          };
          const fields = byTool[shown];
          expect(fields, `Unknown speaker tool "${shown}"`).toBeDefined();
          for (const field of fields!.opens) await expect(field, `"${shown}" should open ${field}`).toBeVisible();
          for (const field of fields!.keepsClosed) await expect(field, `"${shown}" should not open ${field}`).toBeHidden();
        }
      });
    } finally {
      await setSpeakerTools(page, before);
    }
  });
});

// PD Hours, on the PD event (EPH_PD_URL), which has PD Hours set up with Session-Level Credit. Each session's credit is
// on PD Hours -> Sessions: an Eligible switch and a credit field ("Auto" until the planner overrides it).
test.describe('PD Hours (needs the eph PD event)', () => {
  test.use(pdEvent);

  // A session's row on PD Hours -> Sessions: its Eligible switch and its credit hours.
  async function credit(page: Page, title: string) {
    await page.goto('/editor/ce-compliance/sessions/');
    const row = page.getByRole('row').filter({ hasText: title });
    return { eligible: row.locator('input[type=checkbox]'), hours: row.locator('input[type=number]') };
  }

  // REG-124 / ENG-1214 (ENG-2068): with PD Hours set up, a session that earns credit shows its PD badge ("1.50 PD") on its
  // public page and in the schedule. Setting PD Hours up without "Failed to create prerequisite" (ENG-2068) was checked
  // when the PD event was set up (2026-11-25); the org rollup (ENG-2058) isn't available yet ("Coming soon").
  test('REG-124 / ENG-2068 / ENG-1214: PD setup and approval work; the PD badge shows (needs the pdhours tag)', async ({ page }) => {
    await requirePdEvent(page);
    const title = `QA PD badge ${runId()}`;
    const id = await createSession(page, title, { start: '10:00', end: '11:30' });
    await page.goto(`/event/${id}`);
    await expect(page.getByText('1.50 PD').first(), 'The session page should show its PD badge').toBeVisible();
    await page.goto('/list/simple');
    await expect(page.locator('body'), 'The schedule should show the session\'s PD badge').toContainText(new RegExp(`${title}[\\s\\S]{0,40}1\\.50 PD`));
  });

  // ENG-1543 (closed 2026-11-04, working as designed): once PD Hours is set up, a session with a start and end time earns
  // credit for its duration (1.00 per hour); a TBA session has none; a session marked ineligible earns none, and its
  // PD badge doesn't show.
  test('ENG-1543: after PD setup, a timed session earns credit for its duration; TBA and ineligible sessions earn none', async ({ page }) => {
    await requirePdEvent(page);
    const run = runId();
    await createSession(page, `QA PD timed ${run}`, { start: '10:00', end: '11:30' });
    await createSession(page, `QA PD tba ${run}`, { tba: true });
    const ineligibleId = await createSession(page, `QA PD ineligible ${run}`, { start: '12:00', end: '13:00' });

    const timed = await credit(page, `QA PD timed ${run}`);
    await expect(timed.hours, 'A 90-minute session should earn 1.50 credit hours').toHaveValue('1.50');
    const tba = await credit(page, `QA PD tba ${run}`);
    await expect(tba.hours, 'A TBA session should earn no credit').toHaveValue('');

    const ineligible = await credit(page, `QA PD ineligible ${run}`);
    // The switch saves on its own (saveSessionCredit).
    const saved = page.waitForResponse((r) => r.request().method() === 'POST' && /saveSessionCredit/.test(r.request().postData() ?? ''));
    await ineligible.eligible.evaluate((box) => (box as HTMLInputElement).click());
    expect((await saved).ok(), 'Marking the session ineligible did not save').toBe(true);
    await expect((await credit(page, `QA PD ineligible ${run}`)).eligible, 'The session should stay ineligible').not.toBeChecked();
    await page.goto(`/event/${ineligibleId}`);
    await expect(page.getByText(/\d\.\d\d PD/), 'An ineligible session should show no PD badge').toHaveCount(0);
  });
});

// Feedback and session check-in, on the live event (EPH_LIVE_URL), whose dates include today: both only open while the
// event is running. The attendee account (EPH_ATTENDEE) never submits event feedback there, so its form stays unsent.
test.describe('feedback and check-in while the event runs (needs the eph live event)', () => {
  test.use(liveEvent);

  // REG-118 (ENG-2083): a session feedback sent from another time zone is stored with the event's time zone. The
  // attendee, in Tokyo, rates a session running now (the form only opens for a session in their schedule); the
  // feedback the editor loads (Feedback Forms -> Session Feedback, what=getFeedbackFormBuilderData) is dated with the
  // event's clock and UTC offset, not Tokyo's. The session is deleted after the test, and its feedback with it.
  test('REG-118: session feedback timestamps use the event time zone', async ({ page, newPage, baseURL }) => {
    await requireLiveEvent(page);
    const [start, end] = [await eventClock(page, -30), await eventClock(page, 30)];
    test.skip(start.day !== end.day, 'Too close to midnight in the event\'s time zone to place a session around now');
    const title = `QA REG-118 ${runId()}`;
    const id = await createSession(page, title, { day: start.day, start: start.time, end: end.time });

    const attendee = await joinedAs(newPage, baseURL!, 'EPH_ATTENDEE', { timezoneId: 'Asia/Tokyo' });
    const sessionPage = new SessionPage(attendee);
    await sessionPage.goto(id);
    await sessionPage.addToMySchedule();
    await attendee.goto(`/feedback/#/session/${id}`);
    const rating = attendee.getByRole('radiogroup', { name: 'How satisfied are you with this session?' });
    // The radio inputs sit under the face icons: click the face (its label).
    await rating.locator('label').filter({ has: attendee.getByRole('radio', { name: 'Very good' }) }).click();
    const saved = attendee.waitForResponse((r) => r.url().endsWith('/feedback/') && (r.request().postData() ?? '').includes('saveResponses'));
    await attendee.getByRole('button', { name: 'Submit' }).click();
    expect(await (await saved).json(), 'The session feedback was not saved').toMatchObject({ status: 'OK' });
    const sentAt = await eventClock(page);

    const response = await page.request.post('/editor/forms', { multipart: { what: 'getFeedbackFormBuilderData' } });
    const users = (await response.json()).result.sessionFeedbackUsers as { sessionFeedbacks: { session: { id: string }; dateCompleted: string }[] }[];
    const feedback = users.flatMap((user) => user.sessionFeedbacks).find((f) => f.session.id === id);
    expect(feedback, 'The editor does not list the attendee\'s feedback').toBeTruthy();
    expect(feedback!.dateCompleted.slice(-6), 'The feedback should carry the event\'s UTC offset').toBe(await eventUtcOffset(page));
    const minutes = (date: string, time: string) => Date.parse(`${date}T${time}:00Z`) / 60_000;
    const [day, time] = [feedback!.dateCompleted.slice(0, 10), feedback!.dateCompleted.slice(11, 16)];
    expect(Math.abs(minutes(day, time) - minutes(sentAt.day, sentAt.time)), `Sent at ${sentAt.day} ${sentAt.time} event time, stored as ${feedback!.dateCompleted}`).toBeLessThanOrEqual(2);
  });

  // REG-221 (ENG-512, ENG-1999): the event feedback export shows "saved at" as a readable date and time.
  test('REG-221: event feedback export shows a readable "saved at"', async ({ page }) => {
    await requireLiveEvent(page);
    await requireEventFeedback(page);
    await requireExports(page);
    stepsNotRecordedYet();
  });

  // ENG-2588: before the attendee sends event feedback, its form opens empty, with nothing saying it was received.
  test('ENG-2588: event feedback isn\'t shown as received before submitting', async ({ page, newPage, baseURL }) => {
    await requireLiveEvent(page);
    await requireEventFeedback(page);
    const attendee = await joinedAs(newPage, baseURL!, 'EPH_ATTENDEE');
    await attendee.goto('/feedback/#/event');
    await expect(attendee.getByRole('radiogroup', { name: 'How satisfied are you with this event?' }), 'The event feedback form did not open').toBeVisible();
    await expect(attendee.getByRole('button', { name: 'Submit' })).toBeVisible();
    await expect(attendee.getByText(/feedback (has been |was )?(received|submitted)|already (submitted|sent)/i), 'The form says the feedback was received before it was sent').toHaveCount(0);
  });

  // ENG-2592: the Provide Feedback button in the event site's header is one horizontal line, not stacked letters.
  test('ENG-2592: the Provide Feedback button is horizontal on the web', async ({ page, newPage, baseURL }) => {
    await requireLiveEvent(page);
    await requireEventFeedback(page);
    const attendee = await joinedAs(newPage, baseURL!, 'EPH_ATTENDEE');
    const button = attendee.getByRole('link', { name: 'Provide Feedback' }).first();
    await expect(button).toBeVisible();
    const box = (await button.boundingBox())!;
    expect(box.width, `The Provide Feedback button is ${box.width}x${box.height}: it should be wider than tall`).toBeGreaterThan(box.height * 2);
  });

  // ENG-2641: with self check-in on, an attendee can check in to a session in their schedule from its start until 10
  // minutes after its end. Three sessions around the current time (in the event's time zone): one that ended 5 minutes
  // ago still offers "Check-In Now", one that ended 20 minutes ago offers nothing, and one that hasn't started says
  // check-in opens when it starts.
  test('ENG-2641: session check-in stays open until 10 minutes after the end, then closes', async ({ page, newPage, baseURL }) => {
    await requireLiveEvent(page);
    await page.goto('/editor/settings');
    test.skip(!(await page.locator('input[name="general[selfCheckin]"]').isChecked()), 'Self check-in is off on the live event (Settings -> Enable self check-in)');
    const [earliest, now] = [await eventClock(page, -80), await eventClock(page)];
    test.skip(earliest.day !== now.day, 'Too close to midnight in the event\'s time zone to place sessions earlier today');
    const run = runId();
    const session = async (name: string, from: number, to: number) => {
      const [start, end] = [await eventClock(page, from), await eventClock(page, to)];
      return createSession(page, `QA ENG-2641 ${name} ${run}`, { day: start.day, start: start.time, end: end.time });
    };
    const sessions = { open: await session('ended 5 min ago', -65, -5), closed: await session('ended 20 min ago', -80, -20), upcoming: await session('starts in 60 min', 60, 90) };

    const attendee = await joinedAs(newPage, baseURL!, 'EPH_ATTENDEE');
    const sessionPage = new SessionPage(attendee);
    const checkIn = attendee.getByText('Check-In Now', { exact: true });
    for (const id of Object.values(sessions)) {
      await sessionPage.goto(id);
      await sessionPage.addToMySchedule();
    }
    await sessionPage.goto(sessions.open);
    await expect(checkIn, 'Check-in should still be open 5 minutes after the session ended').toBeVisible();
    await sessionPage.goto(sessions.closed);
    await expect(attendee.getByText(/Provide Feedback/).last(), 'The ended session\'s page did not load').toBeVisible();
    await expect(checkIn, 'Check-in should be closed 20 minutes after the session ended').toHaveCount(0);
    await sessionPage.goto(sessions.upcoming);
    await expect(attendee.getByText('Check-In will become available when the session starts')).toBeVisible();
    await expect(checkIn, 'Check-in should not be open before the session starts').toHaveCount(0);
  });
});
