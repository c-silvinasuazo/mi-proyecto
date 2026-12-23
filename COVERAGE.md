# Coverage map

Every check QA validated (regression suite, flow cases, #bug-sla reviews and recent fixes) and where it lives in automation. Source: the Test Cases and Regression Suite page in Notion.

Status: ✅ automated · 🟡 placeholder (`test.fixme`, to record) · 👤 stays manual (reason)

## Automated now (read-only, production and eph)

| Check | File | Status |
| --- | --- | --- |
| REG-008 / TC-F3-01: login with email and username | readonly/reg-008-login | ✅ |
| ENG-2250 / TC-F3-03: failed login keeps the "+" | readonly/eng-2250-failed-login-keeps-plus | ✅ |
| REG-007 / ENG-2180: purchase form escapes sub_code | readonly/reg-007-hidden-field-escaped | ✅ |
| Proposed REG-018 / ENG-2293: no login token in the handoff page | readonly/eng-2293-handoff-token | ✅ (fails until the fix ships) |
| TC-F7-02: CFP closed before opening and after closing; open form offers Apply | cfp-readonly/tc-f7-02-cfp-dates | ✅ |
| ENG-450: CFP info page fits an iPhone screen | cfp-readonly/eng-450-cfp-info-fits-iphone | ✅ |
| TC-F7-01 (organizer): the CFP portal opens from the editor and lists the QA form | cfp-readonly/cfp-organizer | ✅ (to confirm on first run) |
| TC-F7-06: on Free Trial, Download all asks to upgrade | cfp-readonly/cfp-organizer | ✅ (to confirm on first run) |
| TC-F7-02 (eph): a CFP form is closed before it opens and after it closes (forms created and archived by the test) | eph/f7-cfp | ✅ |
| PR #309 (ENG-2091, partial): logging in from a CFP form with a Sched-linked account sends you to Sched's login with a link back to the form | eph/f7-cfp | ✅ (marked with openBug until the PR ships; on the PR's eph, pr-309, it already passes) |
| ENG-2091: a Sched-linked applicant lands back on the form, signed in to the CFP | eph/f7-cfp | 🟡 (the fix moves to a follow-up ticket, not created yet) |
| REG-215 / TC-F7-01 (part): an application with a co-speaker reaches the organizer | eph/f7-cfp | ✅ (opt-in: EPH_ALLOW_CFP_APPLICATIONS=1, since it leaves an applicant account and an application on eph) |
| REG-108 / TC-F7-05 / ENG-1565: Sync with Sched with only Sync Applicants brings in the speaker and no session; a full sync keeps the title and formatted description and attaches the speaker (the session's date is the sync time, ENG-2072; re-sync of an existing session not covered) | eph/f7-cfp | ✅ (opt-in: EPH_ALLOW_CFP_APPLICATIONS=1, since it leaves an applicant account and applications on eph; the synced sessions and speaker are deleted) |
| REG-214: two proposals from one applicant sync with that speaker attached to both, and the speaker once | eph/f7-cfp | ✅ (opt-in: EPH_ALLOW_CFP_APPLICATIONS=1, since it leaves an applicant account and applications on eph; the synced sessions and speaker are deleted) |
| REG-216 / ENG-157, ENG-158, ENG-159: Messages: recipients found by speaker name, the list scrolls by dragging its scrollbar and stays open, Cancel clears the recipients (nothing is sent) | eph/f7-cfp | ✅ (opt-in: EPH_ALLOW_CFP_APPLICATIONS=1, since it leaves an applicant account and applications on eph) |
| REG-213 / TC-F7-03 (ENG-30, part): two reviewers join a reviewer group by its link and rate an application 2 and 4 stars; the organizer's Applications list shows 3 stars from 2 ratings and the application lists both reviews (the file field, ENG-237, needs uploads, which fail on eph) | eph/f7-cfp | ✅ (opt-in: EPH_ALLOW_CFP_APPLICATIONS=1, since it leaves applicant and reviewer accounts, an application and a reviewer group on eph; the CFP can't delete reviewer groups) |
| REG-208 / TC-F9-01: a multi-day session keeps its dates after save, reopen and a description-only edit (eph, writes) | eph/f9-sessions | ✅ |
| REG-209 / TC-F9-02: description formatting persists in the editor and on the public page (apps, print and PDF stay manual) | eph/f9-sessions | ✅ |
| ENG-2244: a long description pasted with heavy markup is not cut off and renders cleanly | eph/f9-sessions | ✅ |
| REG-127: turning chat on and off saves without a parsererror | eph/f9-sessions | ✅ (expected to fail on eph: the chat toggle answers "parsererror" there, blocker #6 in ENG-2832; marked with ephGap) |
| REG-107: event and attendee schedule PDFs contain data | eph/f9-sessions | ✅ (on eph the PDF downloads are skipped while PDFs aren't generated, blocker #2 in ENG-2832; the printable pages are still checked) |
| REG-210: session image saves; a PDF downloads as .pdf | eph/f9-sessions | ✅ (skips on eph while uploads fail with "Could not upload the file", blocker #1 in ENG-2832) |
| ENG-87: a session type or subtype with a comma is refused and nothing is saved | eph/f9-sessions | ✅ (fixed by PR #1946, in production since 2026-12-11) |
| REG-103: schedule, session page, date filter and search; the date filter doesn't redirect | eph/public-site | ✅ |
| REG-102: an attendee adds and removes a session in My Schedule; its print view isn't blank | eph/public-site | ✅ |
| REG-105 / TC-F9-05: a frozen session has no remove button for the attendee; unfreezing unlocks it | eph/f9-sessions | ✅ (tagged @slow: the unfreeze can take up to 8 minutes to reach attendees) |
| ENG-2762 (part of REG-105): a page opened before the freeze can't remove the frozen session | eph/f9-sessions | ✅ (fixed 2026-11-13: the removal now gets "frozen" and the session stays; before the fix it was removed, 6 of 6 runs on eph) |
| REG-220: the embed loads, scrolls and stays centered | eph/public-site | ✅ (Chrome; Safari with the eph-safari project, needs `npx playwright install webkit`) |
| ENG-1568: /print/all shows descriptions | eph/public-site | ✅ |
| REG-129 / TC-F2-06 (part): chatbot and banners don't cover editor menus or buttons | eph/public-site | ✅ (TC-F2-06's plan check isn't automated) |
| TC-F8-05: /checkin records a session check-in (Check-In App, saved after reload) | eph/f8-checkin | ✅ |
| REG-113 / TC-F8-03 (ENG-194, ENG-770, ENG-544, ENG-545, ENG-546): with Self Check-in on, the session QR export has only the selected published sessions, 3 per page | eph/f8-checkin | ✅ (on eph the "Export all (PDF)" step is skipped while PDFs aren't generated, blocker #2 in ENG-2832; the selection and the 3-per-page paging are checked) |
| Android check-in (/checkin at Pixel 7 size; Sched Count is iOS only): an attendee without an admin or check-in role can't log in (SC-03 on Android) | eph/checkin-android | ✅ (the app goes back to its login form with no message, unlike Sched Count's "No events assigned yet": ENG-2785) |
| Android check-in: Name Search checks an attendee in; saved after reopening the app; the editor lists it (SC-05 / SC-10 on Android) | eph/checkin-android | ✅ |
| ENG-2784: Android check-in: Name Search finds an attendee by first and last name | eph/checkin-android | ✅ (open bug, marked with openBug: a search with a space finds nobody, because the app encodes the space twice) |
| APP-07 (web): Menu -> Search finds a session by name on an iPhone | eph-iphone/event-site-iphone | ✅ (WebKit, iPhone 15 size; also checks the schedule fits the screen) |
| APP-09 (web): a session page shows its description on an iPhone | eph-iphone/event-site-iphone | ✅ |
| APP-08 (web): add a session to My Schedule and remove it on an iPhone | eph-iphone/event-site-iphone | ✅ |
| APP-10 (web): the attendee list isn't blank on an iPhone | eph-iphone/event-site-iphone | ✅ |
| APP-01: the Sched app opens on a fresh install to the events list, no login wall | mobile/sched-app (Maestro) | ✅ iOS (Sched Dev 2.16.2 simulator) and Android (1.63.1) |
| APP-02: the app's search finds the QA event (QA ENG-2240 copy) and it opens to its schedule and tabs | mobile/sched-app (Maestro) | ✅ iOS and Android |
| APP-07: the event's search finds a session by one word and hides the others | mobile/sched-app (Maestro) | ✅ iOS and Android |
| APP-09: a session opens to its title, time, speaker and description | mobile/sched-app (Maestro) | ✅ iOS and Android |
| APP-10: the attendee list isn't blank (Directory -> Attendees on iOS, Info -> Attendees on Android) | mobile/sched-app (Maestro) | ✅ iOS and Android (Android has no Directory tab; ENG-2591 aligns the tabs). Needs a public attendee on the QA event: the QA account since 2026-12-01 (mobile/README.md). Passed on iOS (Sched Dev 2.16.4) and Android (1.63.1) on 2026-12-01. |
| APP-13 / REG-126 / TC-F6-03 (app half): an event without registration (the QA event) opens straight to its schedule | mobile/sched-app (Maestro) | ✅ iOS and Android |
| APP-16 / REG-123: no "Download the Sched app" banner on the schedule, a session or an attendee's profile | mobile/sched-app (Maestro) | ✅ iOS and Android. Needs a public attendee on the QA event: the QA account since 2026-12-01 (mobile/README.md). Passed on iOS (Sched Dev 2.16.4) and Android (1.63.1) on 2026-12-01. |
| APP-15 / REG-122: in dark mode the schedule, a session and the attendee list show their content | mobile/sched-app-dark (Maestro) | ✅ iOS and Android, with screenshots for the visual check (Android 1.63.1 turns dark and reads well; Sched Dev 2.16.2 on iOS stays light, so dark mode isn't really exercised there). Needs a public attendee on the QA event: the QA account since 2026-12-01 (mobile/README.md). Passed on iOS (Sched Dev 2.16.4) and Android (1.63.1) on 2026-12-01. |
| REG-225 (ENG-2172): the event's speaker list in the app keeps the web's order (featured first, then by last name) | mobile/sched-app (Maestro) | ✅ iOS and Android |
| APP-08: a logged-in attendee adds a session to My Schedule, sees it there and removes it | mobile/sched-app-logged-in (Maestro) | ✅ iOS (Sched Dev 2.16.4; the app must be logged in, the flow never clears it) |
| SC-01: Sched Count opens and stays open | mobile/sched-count (Maestro) | ✅ iOS, Sched Count-β 1.8.3 simulator build (the icon and launch screen stay a visual check) |
| SC-02: logged in as the organizer, Sched Count lists the events where the account is Admin or Check-In Manager | mobile/sched-count (Maestro) | ✅ iOS (the login itself is done by hand once) |
| SC-04 (ENG-754): opening the QA event leads to its scanner; the attendee search finds an attendee to check in | mobile/sched-count (Maestro) | ✅ iOS |
| ENG-2884 / TC-F4-12: Schedmin saves and clears the VAT rate and merchant tax IDs, other taxes untouched | eph/eng-2884-vat | ✅ (payments event, master eph) |
| ENG-2884 / TC-F4-21: Schedmin rejects a rate ID without txr_ and a tax ID without txi_, and says why | eph/eng-2884-vat | ✅ |
| ENG-2884 / TC-F4-13: with only the rate ID there's no VAT notice and no VAT; with both IDs the order is taxed | eph/eng-2884-vat | ✅ |
| ENG-2884 / TC-F4-14: the cart says "VAT will be added" on CHF and "Tax will be added" on NZD (where the rate also applies) | eph/eng-2884-vat | ✅ (switches the currency and puts it back) |
| ENG-2884 / TC-F4-15: Stripe shows the VAT as its own line; total = net + VAT within a cent | eph/eng-2884-vat | ✅ (the Stripe page, without paying; the 4242 payment and receipt checked by hand) |
| ENG-2884 / TC-F4-16: a passed-on fee is taxed; with the fee absorbed there's no fee line and only tickets are taxed | eph/eng-2884-vat | ✅ |
| ENG-2884 / TC-F4-17: CAD, GBP, AUD and USD events ignore the new IDs (no notice, no tax) | eph/eng-2884-vat | ✅ |
| REG-204 / SCH-16 / TC-F4-04: price, fee and currency match in the editor, ticket picker, cart and Stripe | eph/f4-payments | ✅ |
| REG-004: a future sales start is saved, shows "Not On Sale" and isn't offered | eph/f4-payments | ✅ |
| REG-202 / TC-F4-03 (ENG-266): editing a coupon's end date keeps its ticket; the code takes 20% off that ticket only | eph/f4-payments | ✅ (applying a code reprices the tickets and empties the cart) |
| REG-005 (ENG-1005, ENG-1420): a four-line ticket message shows in full, not covering the pay button | eph/f4-payments | ✅ |
| REG-006 / TC-F4-06 (ENG-1059): a guest who pays by invoice gets the order confirmation and shows under Guest Buyers with the ticket (paying the invoice in Stripe stays manual) | eph/f4-payments | ✅ (EPH_PURCHASES_COMPLETE=1) |
| REG-205 / REG-006, attendee side (ENG-232, ENG-291, ENG-2983): a logged-in attendee registers and pays by invoice with one click on "Pay by Invoice"; their profile names the ticket and they show under Registrants, invoice unpaid | eph/f4-payments | ✅ (EPH_PURCHASES_COMPLETE=1; paying by card is manual) |
| REG-017 / TC-F4-08 (ENG-2281): a guest checkout left on the Stripe page, with an email that already has a ticket, gives that browser "Incomplete Order" and no access to the ticket, also with ?guest_restored=1 | eph/f4-payments | ✅ (EPH_PURCHASES_COMPLETE=1) |
| REG-203 (ENG-1297, part): a deleted ticket is no longer offered | eph/f4-payments | ✅ |
| TC-F4-05 (ENG-2989): unpaid invoice orders don't reserve stock by design, so a Quantity 1 ticket can be bought again by invoice | eph/f4-payments | ✅ (EPH_PURCHASES_COMPLETE=1) |
| REG-203 / TC-F4-05: the sold-out limit applies to paid orders: once a card order took the only unit, the picker marks the ticket "Sold out!" and a buyer whose page is from before the sale is refused, by invoice and by card | eph/f4-payments | ✅ (EPH_PURCHASES_COMPLETE=1; the ticket "QA Sold Out by Card" was bought once by hand) |
| REG-101 / TC-F6-01 (ENG-1779): a logged-out visitor is offered Sign Up and Log In; required and conditional questions work; registering completes | eph/f6-registration | ✅ (registration event; the file question and signing up stay manual) |
| REG-206: the custom answers, the conditional one included, show in the registrant's Registration tab | eph/f6-registration | ✅ (the Registrants export stays manual: exports are empty on eph) |
| REG-207 / ENG-2169: a completed registrant isn't listed under Incomplete Registrations | eph/f6-registration | ✅ |
| REG-125 / TC-F6-04: a 2-seat session with no sign-ups isn't full; the third attendee is waitlisted | eph/f6-registration | ✅ (capacity event, on Ultra) |
| TC-F6-05: when an attendee leaves a full session, the first waitlisted attendee moves in | eph/f6-registration | ✅ (the email stays manual) |
| REG-104: a secret session isn't in the public schedule for a non-enrolled attendee or a visitor; the admin sees SECRET | eph/f9-sessions | ✅ (capacity event, on Ultra; reminders stay manual) |
| REG-211 / TC-F9-04 (ENG-536): Enroll by People Tag enrolls the tagged attendee in a secret session | eph/f9-sessions | ✅ (speaker PDF stays manual) |
| REG-014 / TC-F2-03 (ENG-2022, ENG-271, ENG-2240): a copy of the payments event isn't switched to Eventbrite, keeps the registration form with Sched registration on and shows current Settings | eph/f2-events | ✅ (opt-in: EPH_ALLOW_EVENT_CREATION=1, each run creates an event. 2026-11-27, after Marko's ENG-2022 fix: registration stays on in the copy; copies from 11-25 had it off) |
| REG-124 / ENG-1214: with PD Hours set up, a session with credit shows its "1.50 PD" badge on its page and in the schedule | eph/feedback-profiles | ✅ (PD event; setup without "Failed to create prerequisite", ENG-2068, checked when it was set up 2026-11-25; org rollup ENG-2058 is "Coming soon") |
| ENG-1543: a 90-minute session earns 1.50 credit hours, a TBA session none, and an ineligible one shows no PD badge | eph/feedback-profiles | ✅ (PD event) |
| ENG-183: Android check-in: undoing an event check-in in Name Search is saved | eph/checkin-android | ✅ (open bug, marked with openBug: the circle unticks but no request is sent; the attendee stays checked in, also on qaengreminders in production) |
| Android check-in: undoing a session check-in is saved (SC-06 on Android) | eph/checkin-android | ✅ |
| TC-F3-02: /password-reset and /password-reset/ show the reset form (main site; email, link and new password stay manual: captcha, no email on eph) | eph/f3-login | ✅ |
| TC-F3-08: editor -> Dashboard -> back without logging in again; logout ends both | eph/f3-login | ✅ (on eph the logout lands on qa.eph.sched.co, which loops; noted in the report) |
| TC-F2-04: a taken or reserved URL disables Create in the Dashboard's Create New Event | eph/f2-events | ✅ |
| TC-F10-01: a time zone change saves and shows on the public site; sessions keep their clock time (name and dates stay manual) | eph/f10-control-panel | ✅ |
| TC-F10-02: "Add" and "Add + Send Invite" add the attendee (the invite email stays manual) | eph/f10-control-panel | ✅ |
| TC-F10-06: Reports -> XLS Attendees has every attendee and the expected columns | eph/f10-control-panel | ✅ (skips on eph while exports come back empty, blocker #3 in ENG-2832) |
| REG-112: the CFP portal opens from the editor | eph/f10-control-panel | ✅ |
| REG-120: a sponsor photo's crop Accept works and the photo saves and loads | eph/f9-sessions | ✅ (on eph the photo-loading step is skipped: photos point to production's avatars host, blocker #5 in ENG-2832; Accept and the save are checked) |
| REG-222: two attendees keep their own photos (updating one stays manual) | eph/feedback-profiles | ✅ (skips on eph: photos point to production's avatars host, so they can't be compared there; blocker #5 in ENG-2832) |
| ENG-2217: with only one Speaker Tools option on, a speaker attached to a session gets the matching tool and fields | eph/feedback-profiles | ✅ (closed 2026-11-13 with the names switched; passes on eph 2026-11-13. Before the fix, on eph 2026-11-12, "Edit session description" gave Edit Session (title, video stream, button link, photo) and "Edit session details" gave Edit Description. Gives demofriendsspeaker a name first: with none, Attach People breaks for every session) |
| ENG-2588: before the attendee sends event feedback, its form opens empty and doesn't say it was received | eph/feedback-profiles | ✅ (on the live event, EPH_LIVE_URL: feedback only opens while the event runs) |
| ENG-2592: the Provide Feedback button in the event site's header is horizontal | eph/feedback-profiles | ✅ (live event) |
| ENG-2641: session self check-in is still open 5 minutes after the end, closed 20 minutes after, and not open before the start | eph/feedback-profiles | ✅ (live event, self check-in on; sessions placed around the current time in the event's time zone) |
| REG-118 (ENG-2083): a session feedback sent from Tokyo is stored with the event's time zone (clock and UTC offset) | eph/feedback-profiles | ✅ (live event; reads the feedback the editor loads, since the editor doesn't list it on screen on eph. The form's header shows the session time in the viewer's time zone: ENG-2909) |

## Blocked by eph until February (ENG-2832)

On 2026-12-01 Marko answered in ENG-2832 that he has no capacity for the eph gaps until February at least. The
checks below are written (or partly written) but can't pass on eph until their gap is fixed: they skip, or skip the
blocked step, with the gap's number in the report. They aren't missing automation; count them as blocked by
infrastructure in the coverage report. The smaller gaps (#6, #12, #18) go to the daily, to see if someone else
can take them.

| Gap in ENG-2832 | What fails on eph | Checks blocked (whole check, or only the step named) |
| --- | --- | --- |
| #1 | File uploads ("Could not upload the file") | REG-210 (image and PDF), REG-117, REG-109 (CFP file) |
| #2 | PDFs aren't generated | PDF steps of REG-107 and REG-113 / TC-F8-03 |
| #3 | Spreadsheet exports come back empty | TC-F10-06, REG-221 |
| #4 | Import jobs stay "Queued" | REG-106, TC-F10-04 |
| #5 | Profile photos point to production's avatars host | REG-222, REG-120's photo step |
| #6 | The chat toggle answers "parsererror" (likely no Sendbird key on eph) | REG-127, and testing ENG-2589 on eph |
| #12 | Captcha on /signup | REG-012 / TC-F1-01, REG-013 / TC-F1-02, TC-F1-04/05, TC-F2-01 |
| #14 + #18 | Test events can't be deleted, and the QA admin hit the 5-free-events limit | TC-F2-08 (opt-in), REG-014 |
| #17 | Stripe test payments didn't complete the order: closed by the Stripe webhook mock (ENG-2975, merged 2026-12-21; checked on the QA eph the same day) | none: the cases run with EPH_PURCHASES_COMPLETE=1 |

## Skipped on eph until their precondition is met

Each of these runs a quick check first and skips with the reason in the report. Once the precondition is met the test
fails with "steps not recorded yet", so it gets written against the real screens instead of passing silently.

| Check | File | Skips while |
| --- | --- | --- |
| REG-012 / TC-F1-01, REG-013 / TC-F1-02, TC-F1-04/05 | eph/f1-signup | /signup has a captcha on eph |
| TC-F2-08 (written in full; ran once on eph 2026-11-10: the event was created and its editor opened) | eph/f2-events | EPH_ALLOW_EVENT_CREATION isn't set (each run creates an event that can't be deleted); the /signup half (TC-F2-01) stays manual: captcha |
| REG-117 | eph/f8-checkin | file uploads fail on eph |
| ENG-241 | eph/f8-checkin | always: visual check (special characters drawn as boxes), stays manual; badge templates don't load on eph either |
| REG-106 (written in full) | eph/f9-sessions | the import queue isn't processing |
| TC-F10-04 (written in full) | eph/f10-control-panel | the import queue isn't processing |
| REG-221 | eph/feedback-profiles | spreadsheet exports come back empty on eph (blocker #3 in ENG-2832); runs on the live event |
| REG-223 | eph/feedback-profiles | sponsor levels are 8 fixed slots that can only be renamed, also on Ultra (checked 2026-11-25): how a level was created and deleted in production (2026-11-03) is to confirm |
| REG-001 / TC-F4-01 | eph/f4-payments | 👤 fixme: the card payment goes through Stripe Checkout (invisible hCaptcha) and the order email isn't readable on eph; checked by hand on the QA eph 2026-12-21 |
| REG-002/003 / TC-F4-02, TC-F4-09 | eph/f4-payments | 👤 fixme: Manage Tickets comes only as a link in the order email, and there is no email on eph |
| TC-F4-07 (declined card) | eph/f4-payments | fixme: paying goes through Stripe Checkout, which loads an invisible hCaptcha |
| ENG-2884 / TC-F4-18 (steps not recorded yet) | eph/eng-2884-vat | a second event with Stripe and another rate (EPH_PAYMENTS2_URL) |
| ENG-2884 / TC-F4-19 | eph/eng-2884-vat | 👤 fixme: the order is read in the Stripe Dashboard of the event's connected account, which needs its Stripe login |
| ENG-2884 / TC-F4-24 | eph/eng-2884-vat | 👤 fixme. Manual for now: checked on the public invoice (no Stripe login), Dec 22; can be automated. |
| ENG-2884 / TC-F4-20, 23 | eph/eng-2884-vat | fixme. 20: CA/UK/AU/US rates in the event's Stripe account (needs its login); 23: expected result not defined (exploratory, M11) |
| ENG-2884 / TC-F4-22 (M10: new PHP with the old payment binary) | eph/eng-2884-vat | always: needs eph deployed with the old binary, stays manual |

## Placeholders by target

| Target | File | Checks |
| --- | --- | --- |
| eph CFP (needs EPH_ALLOW_CFP_APPLICATIONS=1) | eph/f7-cfp | REG-212 / TC-F7-06 (also a paid plan), REG-109; TC-F7-04 / REG-111 is a security case, checked by review |

Open bugs kept as checks (expected to fail until fixed): ENG-241, ENG-2091, ENG-2293, ENG-183, ENG-2784.

## Stays manual

| Check | Reason |
| --- | --- |
| REG-009, REG-010, TC-F1-09, TC-F3-04/05 (Google and Microsoft SSO) | Third-party login; doesn't work on eph |
| ENG-2267 (the CFP form title is left-aligned on iOS) | Only shows in real iOS Safari: Playwright's WebKit at iPhone size centers the title, as Android does (checked on eph, 2026-11-16) |
| REG-011, REG-015, REG-121, REG-217, REG-218, REG-219, ENG-2228, ENG-2253, APP-03 to APP-06, APP-11, APP-12, APP-14, APP-17, APP-18 | Native apps (Sched); phase 1 (APP-01, 02, 07, 09, 10), APP-13, APP-15, APP-16, REG-225 and APP-08 (iOS, logged in) run with Maestro above; APP-11 needs a session that has started; the rest is phase 2 or stays manual (mobile/README.md) |
| REG-114, REG-115, REG-116, SC-03, SC-05 to SC-12 | Sched Count app and camera (SC-01, 02 and 04 run with Maestro above; SC-03 needs a second account's login; the rest checks attendees in or uses the camera, see mobile/README.md; the Android equivalents on the web Check-In App are automated above) |
| REG-119 | Push needs an event with its own app |
| REG-201, REG-110, ENG-1328 email part, reminders (TC-F9-04) | Email delivery |
| REG-016 | Covered by the existing screenshot tests in eph |
| ENG-1087, ENG-2220 to ENG-2224 | Security findings: verify fixes only |
| ENG-2633 | Anti-abuse limit; needs an account at the limit |
| REG-128, REG-224, F5 cases | Billing not testable yet |
