import { BrowserContextOptions, Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { paymentsEvent, requireCompletedPurchases, requireGuestInvoiceCheckout, requireTicketPayments, requireTicketSoldOutByCard, SOLD_OUT_TICKET } from './preconditions';
import { TicketCheckout } from './pages/ticket-checkout';
import { logInToEph, requireEnv, runId } from '../helpers';

// F4 ticket payments, on eph's payments event (EPH_PAYMENTS_URL, with Stripe connected in test mode). Each case skips
// with what the event is missing, then fails with "steps not recorded yet" so it gets recorded (see README: Recording
// a flow). Payments are always tested on eph, never on dev2 or production.
test.use(paymentsEvent);

// The payments event's tickets (see tests/eph/preconditions.ts, paymentsEvent).
const FULL_PASS = 'QA Full Pass';
const DAY_PASS = 'QA Day Pass';

// The coupon editor (Registration -> Coupons). The ticket list is a selectize dropdown: the tickets are picked from it,
// and read back from the native select it keeps in sync.
class Coupons {
  constructor(readonly page: Page) {}

  row(name: string) {
    return this.page.locator('#ticketlist tr').filter({ has: this.page.locator('td.couponname', { hasText: name }) });
  }

  // The edit panel's form, opened from the coupon's row.
  async edit(name: string) {
    await this.page.goto('/editor/registration/coupons');
    await this.row(name).locator('td.couponname a').click();
    return this.page.locator('form:visible').filter({ has: this.page.locator('[name=what][value=updateCoupon], [name=what][value=putCoupon]') }).last();
  }

  // The tickets the coupon applies to, as its edit panel lists them.
  async tickets(name: string) {
    const form = await this.edit(name);
    await expect(form.locator('[name=name]'), 'The coupon\'s edit panel did not load').toHaveValue(name);
    return form.locator('[name=ticketIDs]').evaluate((select) => [...(select as HTMLSelectElement).selectedOptions].map((option) => option.textContent!.trim()));
  }

  // Saves the open form and waits for the editor's answer.
  async save(form: ReturnType<Page['locator']>) {
    const saved = this.page.waitForResponse((r) => r.request().method() === 'POST' && /what=(put|update)Coupon/.test(r.request().postData() ?? ''));
    await form.locator('button[type=submit]:visible').first().click();
    expect((await saved).ok(), 'The coupon did not save').toBe(true);
  }

  async create(name: string, code: string, percent: number, tickets: string[]) {
    await this.page.goto('/editor/registration/coupons');
    await this.page.locator('button:visible', { hasText: /Add (New|Coupon)/ }).first().click();
    const form = this.page.locator('form#couponadd');
    await form.locator('[name=name]').fill(name);
    await form.locator('[name=code]').fill(code);
    await form.locator('[name=amount]').fill(String(percent));
    for (const ticket of tickets) {
      await form.locator('.selectize-control.multi .selectize-input').click();
      await this.page.locator('.selectize-dropdown:visible .option', { hasText: ticket }).click();
    }
    await this.save(form);
  }

  // Deletes the coupon, the way its Delete Coupon menu item does.
  async remove(name: string) {
    await this.page.goto('/editor/registration/coupons');
    const id = await this.row(name).locator('td.couponname a').getAttribute('rev').catch(() => null);
    if (id) await this.page.request.post('/editor/registration/coupons?dashpost=y', { form: { what: 'delete', data: id } });
  }
}

// Sets a ticket's description (its message on the ticket picker) in the editor's ticket panel.
async function setDescription(page: Page, ticket: string, text: string) {
  await page.goto('/editor/registration/tickets');
  await page.locator('#ticketlist td.ticketname a', { hasText: ticket }).click();
  await page.locator('textarea[name=description]:visible').first().fill(text);
  const saved = page.waitForResponse((r) => r.request().method() === 'POST' && (r.request().postData() ?? '').startsWith('what=putTicket'));
  await page.getByRole('button', { name: 'Save Ticket' }).locator('visible=true').first().click();
  expect((await saved).ok(), 'The ticket did not save').toBe(true);
}

// Sets a ticket's sales start, days from today at 9:00 (or none), in the editor's ticket panel, and returns the
// ticket's status in the ticket list ("On Sale", "Not On Sale").
async function setSalesStart(page: Page, ticket: string, daysFromToday: number | null) {
  await page.goto('/editor/registration/tickets');
  await page.locator('#ticketlist td.ticketname a', { hasText: ticket }).click();
  const date = page.locator('[name=salesStartDate]:visible').first();
  const time = page.locator('[name=salesStartTime]:visible').first();
  // A jQuery UI datepicker: setting the date through it keeps its format (yy-mm-dd).
  await date.evaluate((input, days) => (window as any).jQuery(input).datepicker('setDate', days), daysFromToday);
  await time.fill(daysFromToday === null ? '' : '9:00am');
  const saved = page.waitForResponse((r) => r.request().method() === 'POST' && (r.request().postData() ?? '').startsWith('what=putTicket'));
  await page.getByRole('button', { name: 'Save Ticket' }).locator('visible=true').first().click();
  await saved;
  await page.goto('/editor/registration/tickets');
  return page.locator('#ticketlist tr').filter({ has: page.locator('td.ticketname', { hasText: ticket }) }).locator('td.ticketstatus .label').innerText();
}

// An amount as the pages write it ("CHF 100.00", "100,00 CHF", "€1,234.56"): its currency code, if written, and the
// number. The decimal separator is whichever of "." or "," comes before the last two digits.
function money(text: string): { code?: string; amount: number } {
  const number = text.match(/\d[\d.,]*\d/)?.[0] ?? '';
  const decimal = /[.,]\d{2}$/.test(number) ? number.at(-3) : undefined;
  const digits = number.replace(decimal === ',' ? /\./g : /,/g, '').replace(',', '.');
  return { code: text.match(/\b[A-Z]{3}\b/)?.[0], amount: Number(digits) };
}

// Purchases that must complete are paid by invoice (no card) and complete on eph through the Stripe mock (ENG-2975).
// Each guest gets a new email, so runs don't share buyers; guest orders stay on the eph event (Guest Buyers).
const LOGGED_OUT = { cookies: [], origins: [] };
const guestEmail = (tag: string) => `qa-f4-${tag}-${runId()}@nomail.sched.co`;
type NewPage = (options?: BrowserContextOptions) => Promise<Page>;

// A guest buys one ticket by invoice in a window of its own. Returns the confirmation's text.
async function guestBuysByInvoice(newPage: NewPage, baseURL: string, ticket: string, email: string) {
  const checkout = new TicketCheckout(await newPage({ baseURL, storageState: LOGGED_OUT }));
  await checkout.open();
  await checkout.add(ticket);
  await checkout.continueAsGuest('QA Invoice Guest', email);
  return checkout.payByInvoice();
}

// The attendee account's row in Registrants, and their id (null when they aren't registered).
async function registrantId(editor: Page) {
  await editor.goto('/editor/attendees/registrants');
  const link = editor.locator('#container-list tr', { hasText: requireEnv('EPH_ATTENDEE_USERNAME') }).locator('td.attendee-person h2 a');
  return (await link.count()) ? link.getAttribute('id') : null;
}

// Removes the attendee account from the payments event, the way the editor's Remove button does: their registration
// and tickets go with it, so the next run buys and registers again.
async function removeAttendee(editor: Page) {
  const id = await registrantId(editor);
  if (id) expect((await editor.request.post('/editor/attendees', { form: { what: 'deleteConfirmed', 'data[confirm]': 'Y', 'data[id]': id } })).ok(), 'Could not remove the attendee').toBe(true);
}

// A ticket's row in the editor's ticket list.
const ticketRow = (page: Page, name: string) => page.locator('#ticketlist tr').filter({ has: page.locator('td.ticketname', { hasText: name }) });

// Adds a ticket in the editor. The list shows a new ticket only after a while, so this waits for it instead of saving
// again, which would make a duplicate.
async function addTicket(page: Page, name: string, quantity: number, price: number) {
  await page.goto('/editor/registration/tickets');
  await page.locator('button:visible', { hasText: 'Add New' }).first().click();
  const form = page.locator('form#ticketedit:visible').last();
  await form.locator('[name=name]:visible').fill(name);
  await form.locator('[name=totalAvailableQuantity]:visible').fill(String(quantity));
  await form.locator('[name=price]:visible').fill(String(price));
  const saved = page.waitForResponse((r) => r.request().method() === 'POST' && (r.request().postData() ?? '').startsWith('what=putTicket'));
  await form.locator('#add-save').click();
  expect((await saved).ok(), 'The ticket did not save').toBe(true);
  await expect.poll(async () => { await page.goto('/editor/registration/tickets'); return ticketRow(page, name).count(); },
    { message: 'The new ticket did not show in the ticket list', timeout: 120_000, intervals: [5_000] }).toBeGreaterThan(0);
}

// Deletes every ticket with this name, the way its Delete Ticket menu item does, and waits until the list drops it.
async function deleteTicket(page: Page, name: string) {
  await page.goto('/editor/registration/tickets');
  for (const id of await ticketRow(page, name).locator('td.ticketname a').evaluateAll((links) => links.map((a) => a.getAttribute('rev')!))) {
    expect((await page.request.post('/editor/registration/tickets?dashpost=y', { form: { what: 'delete', data: id } })).ok(), 'Could not delete the ticket').toBe(true);
  }
  await expect.poll(async () => { await page.goto('/editor/registration/tickets'); return ticketRow(page, name).count(); },
    { message: 'The deleted ticket is still in the ticket list', timeout: 120_000, intervals: [5_000] }).toBe(0);
}

test.describe('F4 ticket payments (needs the eph payments event)', () => {
  // REG-001 / TC-F4-01 (ENG-273): paying with a card goes through Stripe Checkout, which loads an invisible hCaptcha.
  // eslint-disable-next-line playwright/expect-expect -- listed so the report shows the case and why it's manual
  test('REG-001 / TC-F4-01: buying a paid ticket completes; email names the ticket', async ({ page }) => {
    await requireTicketPayments(page);
    test.fixme(true, 'Manual: the card payment goes through Stripe Checkout (invisible hCaptcha) and the order email isn\'t readable on eph. Checked by hand on the QA eph on 2026-12-21 with the Stripe mock (ENG-2975)');
  });

  // REG-002 / REG-003 / TC-F4-02 (ENG-244, ENG-101): Manage Tickets only comes as a link in the order email.
  // eslint-disable-next-line playwright/expect-expect -- listed so the report shows the case and why it's manual
  test('REG-002 / REG-003 / TC-F4-02: Manage Tickets opens; a guest can transfer a ticket', async ({ page }) => {
    await requireTicketPayments(page);
    test.fixme(true, 'Manual: a guest reaches Manage Tickets only through the order email\'s link, and there is no email on eph');
  });

  // REG-017 / TC-F4-08 (ENG-2281): a guest buys by invoice, so their email has a ticket. Then another logged-out
  // browser starts a guest checkout with the same email and leaves on the Stripe page without paying. Back on the event
  // that browser gets "Incomplete Order", and no ticket or way to manage one; ?guest_restored=1 doesn't grant it either.
  test('REG-017 / TC-F4-08 / ENG-2281: guest checkout gives no access to an email\'s tickets before payment', async ({ page, newPage, baseURL }) => {
    test.slow();
    await requireTicketPayments(page);
    requireCompletedPurchases();
    await requireGuestInvoiceCheckout(page);
    const email = guestEmail('owner');
    await guestBuysByInvoice(newPage, baseURL!, DAY_PASS, email);

    const other = await newPage({ baseURL, storageState: LOGGED_OUT });
    const checkout = new TicketCheckout(other);
    await checkout.open();
    await checkout.add(DAY_PASS);
    await checkout.continueAsGuest('QA Other Guest', email);
    await checkout.payButton.click();
    await other.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000 });

    await other.goto('/');
    await expect(other.getByText('Incomplete Order'), 'The unpaid order should show as incomplete').toBeVisible({ timeout: 120_000 });
    await other.getByRole('button', { name: 'Back to event' }).first().click();
    for (const url of ['/', '/?guest_restored=1']) {
      await other.goto(url);
      await expect(other.getByText(/You have (one|\d+) tickets?/), `${url}: the browser should not see that email's tickets`).toHaveCount(0);
      await expect(other.getByText('Manage Tickets'), `${url}: the browser should not be offered Manage Tickets`).toHaveCount(0);
    }
  });

  // TC-F4-09 (ENG-2281): the link is in the order email.
  // eslint-disable-next-line playwright/expect-expect -- listed so the report shows the case and why it's manual
  test('TC-F4-09: Manage Tickets link type depends on the buyer\'s email (token or login)', async ({ page }) => {
    await requireTicketPayments(page);
    test.fixme(true, 'Manual: the Manage Tickets link is in the order email, and there is no email on eph');
  });

  // REG-004 (ENG-100): a sales start in the future is saved, the ticket shows "Not On Sale" in the editor and isn't
  // offered on the public site; with no start date it's on sale again. Sold out (TC-F4-05) has its own cases below.
  test('REG-004: ticket sales dates are saved and respected', async ({ page }) => {
    // Three ticket saves and three ticket list reloads: about 80 seconds on the QA eph.
    test.slow();
    await requireTicketPayments(page);
    const checkout = new TicketCheckout(page);
    try {
      expect(await setSalesStart(page, DAY_PASS, 1), 'A ticket whose sales start tomorrow should be "Not On Sale"').toBe('Not On Sale');
      await page.goto('/editor/registration/tickets');
      await page.locator('#ticketlist td.ticketname a', { hasText: DAY_PASS }).click();
      await expect(page.locator('[name=salesStartDate]:visible').first(), 'The sales start date should be saved').not.toHaveValue('');
      await checkout.open();
      await expect(page.locator('.ticket__title', { hasText: FULL_PASS }), 'The ticket on sale should still be offered').toBeVisible();
      await expect(page.locator('.ticket__title', { hasText: DAY_PASS }), 'A ticket not on sale yet should not be offered').toHaveCount(0);
    } finally {
      expect(await setSalesStart(page, DAY_PASS, null), 'With no sales start the ticket should be on sale again').toBe('On Sale');
    }
  });

  // REG-005 (ENG-1005, ENG-1420): a four-line ticket message (the editor allows 255 characters) shows in full under
  // Reserve Tickets: not cut off, and not covering the pay button (Place Order, or Pay Now with Pay by Invoice on). The ticket's message is empty again after.
  test('REG-005: long ticket messages show in full', async ({ page }) => {
    await requireTicketPayments(page);
    const message = [
      'Line one of the QA ticket message.',
      'Line two, a bit longer, to see the text wrap inside the ticket card.',
      'Line three: sessions, workshops and the evening party are included.',
      'Line four ends here: END-OF-MESSAGE',
    ].join('\n');
    try {
      await setDescription(page, DAY_PASS, message);
      const checkout = new TicketCheckout(page);
      await checkout.open();
      // The picker shows the lines as one paragraph.
      const shown = page.locator('.ticket').filter({ has: page.locator('.ticket__title', { hasText: DAY_PASS }) }).getByText(/^Line one[\s\S]*END-OF-MESSAGE$/);
      await expect(shown, 'The whole message should show on the ticket').toBeVisible();
      expect(await shown.evaluate((e) => e.scrollHeight <= e.clientHeight + 1), 'The message should not be cut off').toBe(true);
      const [text, button] = [await shown.boundingBox(), await checkout.payButton.boundingBox()];
      expect(text!.y + text!.height <= button!.y || text!.y >= button!.y + button!.height, 'The message should not cover the pay button').toBe(true);
    } finally {
      await setDescription(page, DAY_PASS, '');
    }
  });

  // REG-006 / TC-F4-06 (ENG-1059): a guest who pays by invoice sees the order confirmation and shows under Guest Buyers
  // with the ticket (Registrants only lists people who filled in the registration form: Gabriel Mago). Paying the
  // invoice in Stripe stays manual. The attendee side of REG-006 is in the REG-205 case below.
  test('REG-006 / TC-F4-06: an invoice buyer shows under Guest Buyers with the ticket', async ({ page, newPage, baseURL }) => {
    test.slow();
    await requireTicketPayments(page);
    requireCompletedPurchases();
    await requireGuestInvoiceCheckout(page);
    const email = guestEmail('invoice');
    expect(await guestBuysByInvoice(newPage, baseURL!, DAY_PASS, email), 'The confirmation should name the buyer\'s email').toContain(email);

    await page.goto('/editor/guests');
    const row = page.locator('tr', { has: page.locator('.attendee-email', { hasText: email }) });
    await expect(row, 'The invoice buyer should show under Guest Buyers').toHaveCount(1);
    await expect(row.locator('.attendee-tickets-generic'), 'with the ticket they bought').toContainText(DAY_PASS);
    await expect(row.locator('td.attendee-ticket-count'), 'and one ticket').toHaveText('1');
  });

  // REG-202 / TC-F4-03 (ENG-266): a 20% coupon for the Full Pass only keeps that ticket after its end date is edited,
  // and in the ticket picker it takes 20% off the Full Pass and nothing off the Day Pass. Paying with it stays manual.
  test('REG-202 / TC-F4-03: editing a coupon keeps its tickets; discount is right', async ({ page }) => {
    test.slow();
    await requireTicketPayments(page);
    const coupons = new Coupons(page);
    const name = `QA coupon ${runId()}`;
    const code = `QA${runId()}`;
    try {
      await coupons.create(name, code, 20, [FULL_PASS]);
      expect(await coupons.tickets(name), 'The new coupon should apply to the Full Pass only').toEqual([FULL_PASS]);

      const form = await coupons.edit(name);
      // A jQuery UI datepicker (yy-mm-dd): a month from today.
      await form.locator('[name=couponEndDate]').evaluate((input) => (window as any).jQuery(input).datepicker('setDate', '+1m'));
      await form.locator('[name=couponEndTime]').fill('9:00pm');
      await coupons.save(form);
      const edited = await coupons.edit(name);
      await expect(edited.locator('[name=couponEndDate]'), 'The new end date should be saved').not.toHaveValue('');
      expect(await coupons.tickets(name), 'Editing the coupon should keep its ticket (ENG-266)').toEqual([FULL_PASS]);
      await page.goto('/editor/registration/tickets');
      const price = money(await page.locator('#ticketlist tr').filter({ has: page.locator('td.ticketname', { hasText: FULL_PASS }) }).locator('td.ticketprice h2').innerText());

      // In the ticket picker the code reprices the tickets it applies to (and empties the cart, so it goes in first).
      const checkout = new TicketCheckout(page);
      await checkout.open();
      const listed = (ticket: string) => page.locator('.ticket').filter({ has: page.locator('.ticket__title', { hasText: ticket }) });
      const before = { full: money(await listed(FULL_PASS).locator('.ticket__price').first().innerText()).amount, day: money(await listed(DAY_PASS).locator('.ticket__price').first().innerText()).amount };
      await page.getByPlaceholder('ENTER CODE').fill(code);
      await page.getByRole('button', { name: 'Apply' }).click();
      await expect(page.getByText(`${code} applied.`), 'The picker should confirm the code').toBeVisible();
      const fullFee = money(await listed(FULL_PASS).locator('.ticket__fee').innerText()).amount;
      // The repriced ticket shows the new price first, then the old one struck through.
      const fullAfter = money(await listed(FULL_PASS).locator('.ticket__price').first().innerText()).amount;
      expect(fullAfter - fullFee, 'The Full Pass should cost 20% less before the fee').toBeCloseTo(price.amount * 0.8, 2);
      expect(fullAfter, 'The Full Pass price with fee should go down').toBeLessThan(before.full);
      await expect(listed(DAY_PASS).locator('.ticket__price').first(), 'The Day Pass is not in the coupon: its price stays').toHaveText(new RegExp(before.day.toFixed(2).replace('.', '[.,]')));

      await checkout.add(FULL_PASS);
      await checkout.add(DAY_PASS);
      const cart = page.locator('.sc-summary');
      const total = money(await cart.locator('.sc-summary__total-price').innerText()).amount;
      expect(total, 'The cart total should be the discounted Full Pass plus the Day Pass').toBeCloseTo(fullAfter + before.day, 2);
    } finally {
      await coupons.remove(name);
    }
  });

  // REG-204 / SCH-16 / TC-F4-04: the ticket's price, fee and currency are the same in the editor's ticket list, the
  // ticket picker, the cart and the Stripe payment page. The order email stays manual (no email on eph).
  test('REG-204 / SCH-16 / TC-F4-04: price and currency match in the editor, checkout and Stripe', async ({ page }) => {
    await requireTicketPayments(page);
    await page.goto('/editor/registration/payments');
    const code = (await page.locator('select[name="fee[currency]"]').inputValue()).toUpperCase();

    await page.goto('/editor/registration/tickets');
    const prices = page.locator('#ticketlist tr').filter({ has: page.locator('td.ticketname', { hasText: FULL_PASS }) }).locator('td.ticketprice');
    const price = money(await prices.locator('h2').innerText());
    const withFee = money(await prices.locator('span').innerText());
    expect(price.code, 'The editor should show the ticket in the event\'s currency').toBe(code);
    expect(withFee.code, 'The editor\'s "Price + Fee" should be in the event\'s currency').toBe(code);
    const fee = Math.round((withFee.amount - price.amount) * 100) / 100;

    const checkout = new TicketCheckout(page);
    await checkout.open();
    const ticket = page.locator('.ticket').filter({ has: page.locator('.ticket__title', { hasText: FULL_PASS }) });
    const listed = money(await ticket.locator('.ticket__price').innerText());
    expect(listed, 'The ticket picker should show the editor\'s "Price + Fee"').toEqual(withFee);
    expect(money(await ticket.locator('.ticket__fee').innerText()), 'The ticket picker should show the same fee').toEqual({ code, amount: fee });

    await checkout.add(FULL_PASS);
    const cart = page.locator('.sc-summary');
    expect(money(await cart.locator('.sc-summary__ticket-price').innerText()), 'The cart should show the editor\'s price').toEqual(price);
    expect(money(await cart.locator('.sc-summary__fees-price').innerText()), 'The cart should show the same fee').toEqual({ code, amount: fee });
    expect(money(await cart.locator('.sc-summary__total-price').innerText()), 'The cart total should be price plus fee').toEqual(withFee);

    const stripe = await checkout.stripeSummary();
    expect(stripe[FULL_PASS], 'Stripe should charge the editor\'s price for the ticket').toBe(price.amount);
    expect(stripe.Fee, 'Stripe should charge the same fee').toBe(fee);
    await expect(page.getByText(`${code} ${price.amount.toFixed(2)}`).first(), `Stripe should charge in ${code}`).toBeVisible();
  });

  // REG-205 / REG-006 (ENG-232, ENG-291, ENG-1059): the attendee account logs in, registers and pays by invoice. Their
  // profile on the event then says they have the ticket, and they show under Registrants with the invoice still unpaid.
  // Before and after, the attendee is removed from the event, which takes their registration and tickets with it.
  test('REG-205 / REG-006: an attendee who buys by invoice is a registrant and sees the ticket in their profile', async ({ page, newPage, baseURL }) => {
    test.slow();
    await requireTicketPayments(page);
    requireCompletedPurchases();
    await requireGuestInvoiceCheckout(page);
    // Found on the QA eph on 2026-12-21: for a logged-in attendee the picker's steps list the registration form twice
    // (TICKET_PICKER, REGISTRATION_FORM, REGISTRATION_FORM, INVOICE_INFO_FORM), so the first "Pay by Invoice" only
    // moves to the second copy of the form and seems to do nothing. Remove this line once it's fixed.
    test.fixme(true, 'Pay by Invoice needs two clicks on the registration form: the steps repeat the form (2026-12-21)');
    await removeAttendee(page);
    try {
      const attendee = await newPage({ baseURL, storageState: LOGGED_OUT });
      await logInToEph(attendee, 'EPH_ATTENDEE', baseURL);
      const checkout = new TicketCheckout(attendee);
      await checkout.open();
      await checkout.add(DAY_PASS);
      await checkout.box.getByRole('button', { name: 'Next', exact: true }).click();
      await expect(checkout.box.getByText('Registration information'), 'The registration form should open').toBeVisible();
      await checkout.box.getByRole('textbox', { name: /^First Name/ }).fill('QA');
      await checkout.box.getByRole('textbox', { name: /^Last Name/ }).fill('Invoice Attendee');
      await checkout.payByInvoice();

      await attendee.goto(`/${requireEnv('EPH_ATTENDEE_USERNAME')}`);
      await expect(attendee.getByText(/You have one ticket/), 'The profile should say the attendee has the ticket (REG-205)').toBeVisible();
      await expect(attendee.getByText(DAY_PASS).first(), 'and name it').toBeVisible();
      expect(await registrantId(page), 'An attendee with an unpaid invoice should be under Registrants (REG-006)').not.toBeNull();
    } finally {
      await removeAttendee(page);
    }
  });

  // REG-203 (ENG-1297): a new ticket is offered in the picker, and once it's deleted it no longer is.
  test('REG-203: deleted tickets are hidden', async ({ page }) => {
    test.slow();
    await requireTicketPayments(page);
    const name = `QA Deleted ${runId()}`;
    const listed = page.locator('.ticket').filter({ has: page.locator('.ticket__title', { hasText: name }) });
    const checkout = new TicketCheckout(page);
    try {
      await addTicket(page, name, 1, 5);
      await checkout.open();
      await expect(listed, 'The new ticket should be offered').toBeVisible();
      await expect(listed.locator('.quantity-input'), 'A ticket with units left should not be sold out').toHaveAttribute('data-ticket-sold-out', '');

      await deleteTicket(page, name);
      await checkout.open();
      await expect(listed, 'A deleted ticket should not be offered').toHaveCount(0);
    } finally {
      await deleteTicket(page, name);
    }
  });

  // TC-F4-05 (ENG-2989, closed as intended on 2026-12-22): unpaid invoice orders don't reserve stock by design, so a
  // ticket with Quantity 1 can be bought again by invoice while the first invoice is unpaid.
  test('TC-F4-05: an unpaid invoice order does not reserve the ticket', async ({ page, newPage, baseURL }) => {
    test.slow();
    await requireTicketPayments(page);
    requireCompletedPurchases();
    await requireGuestInvoiceCheckout(page);
    const name = `QA Limited ${runId()}`;
    try {
      await addTicket(page, name, 1, 5);
      for (const tag of ['unpaid1', 'unpaid2']) {
        const email = guestEmail(tag);
        expect(await guestBuysByInvoice(newPage, baseURL!, name, email), 'Both invoice orders should complete').toContain(email);
      }
      await page.goto('/editor/registration/tickets');
      await expect(ticketRow(page, name).locator('td.ticketstatus .label'), 'With only unpaid invoices the ticket should stay on sale').toHaveText('On Sale');
    } finally {
      await deleteTicket(page, name);
    }
  });

  // REG-203 / TC-F4-05: the sold-out limit applies to paid orders. The only unit of SOLD_OUT_TICKET was bought by card:
  // the picker marks it "Sold out!", and a buyer whose page is from before the sale is refused on placing the order, by
  // invoice and by card. The page may take a while to show the mark (seen on 2026-12-22), so that buyer is a real case.
  test('REG-203 / TC-F4-05: a ticket sold out by a card order is refused, by invoice and by card', async ({ page, newPage, baseURL }) => {
    test.slow();
    await requireTicketPayments(page);
    requireCompletedPurchases();
    await requireGuestInvoiceCheckout(page);
    await requireTicketSoldOutByCard(page);
    const picker = new TicketCheckout(page);
    await picker.open();
    const listed = (ticket: string) => page.locator('.ticket').filter({ has: page.locator('.ticket__title', { hasText: ticket }) });
    await expect(listed(SOLD_OUT_TICKET).locator('.ticket__title'), 'The picker should mark the ticket').toContainText('Sold out!');
    await expect(listed(SOLD_OUT_TICKET).locator('.increment-button'), 'A sold-out ticket can\'t be added').toBeDisabled();
    await expect(listed(DAY_PASS).locator('.ticket__title'), 'A ticket with units left should not be marked').not.toContainText('Sold out!');

    const orders = {
      invoice: (checkout: TicketCheckout) => checkout.sendInvoice(),
      card: (checkout: TicketCheckout) => checkout.payButton.click(),
    };
    for (const [method, placeOrder] of Object.entries(orders)) {
      const checkout = new TicketCheckout(await newPage({ baseURL, storageState: LOGGED_OUT }));
      await checkout.loadFromBeforeSoldOut();
      await checkout.open();
      await checkout.add(SOLD_OUT_TICKET);
      await checkout.continueAsGuest('QA Sold Out Guest', guestEmail(`soldout-${method}`));
      await placeOrder(checkout);
      await expect(checkout.soldOutMessage, `Buying a sold-out ticket by ${method} should be refused`).toBeVisible({ timeout: 60_000 });
    }
  });

  // TC-F4-07
  // eslint-disable-next-line playwright/expect-expect -- listed so the report shows the case and why it's manual
  test('TC-F4-07: a declined test card shows a clear error and creates no order', async ({ page }) => {
    await requireTicketPayments(page);
    test.fixme(true, 'Paying goes through Stripe Checkout, which loads an invisible hCaptcha: still manual');
  });
});
