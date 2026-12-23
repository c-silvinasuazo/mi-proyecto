import { expect, Page } from '@playwright/test';

// The event site's ticket picker ("Reserve Tickets") and the Stripe Checkout page it sends the buyer to. The tests read
// the Stripe page and stop there, without paying: it already shows every line and the tax, and an unpaid session
// expires on its own. Orders that must complete are paid by invoice, which needs no card (see payByInvoice).
export class TicketCheckout {
  constructor(readonly page: Page) {}

  // Opens the picker. On eph the payment webhook isn't set up, so the buyer's last order stays "in progress" and the
  // picker first shows "Incomplete Order": going back to the event and opening it again shows the tickets. Right after
  // an unpaid checkout the event page itself opens on that modal, which first waits a while for the payment before it
  // offers "Back to event". A click on Reserve Tickets before the page's scripts are ready does nothing, so a picker that
  // doesn't open is tried again too.
  async open() {
    await this.page.goto('/');
    const reserve = this.page.getByRole('button', { name: 'Reserve Tickets' }).first();
    const back = this.page.getByRole('button', { name: 'Back to event' });
    const pending = this.page.locator('#pending-fulfillment-modal');
    // For a logged-in attendee who hasn't registered yet the picker opens by itself, and then covers Reserve Tickets.
    const shownAlready = this.page.locator('.sc-lightbox:visible .ticket').first();
    await this.page.waitForLoadState('load');
    for (let attempt = 0; attempt < 3; attempt++) {
      if (await shownAlready.isVisible()) return;
      if (await pending.isVisible()) await pending.getByRole('button', { name: 'Back to event' }).click({ timeout: 60_000 });
      else if (await back.isVisible()) await back.click();
      await reserve.click({ timeout: 10_000 }).catch(() => {});
      const shown = await Promise.race([
        this.page.locator('.ticket').first().waitFor({ timeout: 10_000 }).then(() => 'tickets'),
        back.waitFor({ timeout: 10_000 }).then(() => 'incomplete'),
      ]).catch(() => 'nothing');
      if (shown === 'tickets') return;
    }
    throw new Error('The ticket picker did not open, or kept showing "Incomplete Order"');
  }

  async add(ticket: string, quantity = 1) {
    const row = this.page.locator('.ticket').filter({ has: this.page.locator('.ticket__title', { hasText: ticket }) });
    for (let i = 0; i < quantity; i++) await row.locator('.increment-button').click();
    await expect(this.page.locator('.sc-summary__ticket', { hasText: ticket })).toBeVisible();
  }

  // The note under the cart's total ("VAT will be added to the total at checkout.", or nothing).
  get note() {
    return this.page.locator('.sc-summary__note');
  }

  // The checkout window (picker, guest step, registration and invoice forms).
  get box() {
    return this.page.locator('.sc-lightbox:visible').first();
  }

  // The button that sends the buyer to Stripe: "Place Order", or "Pay Now" when the event also offers Pay by Invoice.
  get payButton() {
    return this.box.getByRole('button', { name: /^(Place Order|Pay Now)$/ });
  }

  // From the picker of a logged-out visitor: Next, then "Buying for Others" -> Continue as Guest with a name and email.
  async continueAsGuest(name: string, email: string) {
    await this.box.getByRole('button', { name: 'Next', exact: true }).click();
    await this.box.getByRole('button', { name: 'Continue as Guest' }).click();
    await this.box.locator('input[name=guest-name]:visible').fill(name);
    await this.box.locator('input[name=guest-email]:visible').fill(email);
  }

  // Serves the event page as it was before its tickets sold out: the page's HTML carries each ticket's sold-out flag,
  // which disables its + button. Nothing else changes, and the server still decides on the order.
  async loadFromBeforeSoldOut() {
    await this.page.route((url) => url.pathname === '/', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replaceAll('data-ticket-sold-out="1"', 'data-ticket-sold-out=""') });
    });
  }

  // What the checkout answers when the order asks for more units than are left.
  get soldOutMessage() {
    return this.box.getByText('Ticket has sold out. Please select a different one.', { exact: true });
  }

  // Pay by Invoice from the current step, fills the invoice form (a Swiss company; name and email come from the
  // previous step or the profile) and sends it.
  async sendInvoice() {
    await this.box.getByRole('button', { name: 'Pay by Invoice' }).click();
    // From the registration form the answers are saved first, which takes a while on eph.
    await expect(this.box.getByText('Invoice information'), 'The invoice form did not open').toBeVisible({ timeout: 60_000 });
    const field = (name: string) => this.box.locator(`[name=__invoiceInfo__${name}]:visible`);
    // An empty purchase order number makes the page ask for confirmation, so one is always given.
    await field('po_number').fill('QA-PO-1');
    await field('company').fill('QA Invoice Co');
    await field('vat_number').fill('CHE-116.281.710 MWST');
    await field('address_country').fill('Switzerland');
    await field('address_line1').fill('Bahnhofstrasse 1');
    await field('address_city').fill('Zurich');
    await field('address_zip').fill('8001');
    await this.box.getByRole('button', { name: 'Send Invoice' }).click();
  }

  // Sends the invoice and waits for the order: it completes on eph through the Stripe mock (ENG-2975) after "Verifying
  // the purchase with Stripe...". Returns the window's text once it's done.
  async payByInvoice() {
    await this.sendInvoice();
    const done = this.page.locator('.sc-lightbox:visible', { hasText: /Thank you for your order|was successful/ }).first();
    await expect(done, 'The invoice order did not complete (Stripe mock, ENG-2975)').toBeVisible({ timeout: 120_000 });
    return done.innerText();
  }

  // Places the order and reads the Stripe Checkout summary: each label's amount in the event's currency (Subtotal,
  // Fee, the tax line such as "VAT (8.1%)", Total due, and the tickets). With no tax Stripe shows no Subtotal or
  // Total due lines, only the big total. The page is in English because the test browser is.
  async stripeSummary(): Promise<Record<string, number>> {
    await this.payButton.click();
    await this.page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000 });
    await this.page.getByText('Sched service fee').or(this.page.locator('text=/^QA (Full|Day) Pass$/')).first().waitFor({ timeout: 30_000 });
    // The summary's lines come in one by one; the footer comes after them.
    await this.page.getByText('Powered by').first().waitFor();
    await this.useEventCurrency();
    const lines = (await this.page.locator('body').innerText()).split('\n').map((line) => line.trim()).filter(Boolean);
    const amounts: Record<string, number> = {};
    for (let i = 0; i < lines.length; i++) {
      const amount = lines[i].match(/^(?:CHF\s?|€|£|NZ\$|A\$|CA\$|\$)([\d,]+\.\d{2})$/);
      if (!amount) continue;
      // The fee has a subtitle ("Sched service fee") between its label and amount.
      const label = lines[i - 1] === 'Sched service fee' ? lines[i - 2] : lines[i - 1];
      if (!(label in amounts)) amounts[label] = Number(amount[1].replace(/,/g, ''));
    }
    return amounts;
  }

  // Stripe may offer to pay in the buyer's own currency ("Choose currency", from the IP's country) and picks it by
  // default: GitHub's runners are in the US, so the summary came in US dollars. The picker has two options, the buyer's
  // currency (checked) and the event's; this picks the event's and waits until its total shows on the page.
  private async useEventCurrency() {
    const picker = this.page.getByText('Choose currency');
    if (!(await picker.waitFor({ timeout: 5_000 }).then(() => true, () => false))) return;
    for (const frame of this.page.frames()) {
      const radios = frame.getByRole('radio');
      if ((await radios.count()) < 2) continue;
      // Each option shows its total ("$133.07", "CHF 111.22") in the same order as the radios. The radio inputs are
      // hidden, so the visible total is what takes the click.
      const totals = frame.locator('text=/^\\D{0,4}[\\d,]+\\.\\d{2}$/');
      const options = await radios.all();
      const symbol = async (i: number) => (await totals.nth(i).innerText()).trim().replace(/[\d,.]+$/, '');
      for (let i = 0; i < options.length; i++) {
        if (await options[i].isChecked()) continue;
        const wanted = await symbol(i);
        const shown = await symbol(i === 0 ? 1 : 0);
        await totals.nth(i).click();
        // Without tax there is no "Total due" line, so wait for the summary's lines to switch currency instead: some
        // amount in the event's currency and none left in the buyer's.
        const starts = (prefix: string) => new RegExp(`^${prefix.replace(/[$.]/g, '\\$&')}\\s?\\d`);
        await expect
          .poll(async () => {
            const lines = (await this.page.locator('body').innerText()).split('\n').map((line) => line.trim());
            return lines.some((line) => starts(wanted).test(line)) && !lines.some((line) => starts(shown).test(line));
          }, { message: `Stripe's summary did not switch to ${wanted}`, timeout: 15_000 })
          .toBe(true);
        return;
      }
    }
    throw new Error('Stripe showed "Choose currency" but no other currency could be picked');
  }
}

// The tax line of a Stripe summary ("VAT (8.1%)") and its percentage, or undefined when the order isn't taxed.
export function taxLine(summary: Record<string, number>): { label: string; percent: number } | undefined {
  for (const label of Object.keys(summary)) {
    const percent = label.match(/\((\d+(?:\.\d+)?)%\)$/);
    if (percent) return { label, percent: Number(percent[1]) };
  }
  return undefined;
}

// The payments setting "Event planner absorbs the ticket processing fee". Returns the value it had.
export async function setFeeAbsorbed(page: Page, absorbed: boolean): Promise<boolean> {
  await page.goto('/editor/registration/payments');
  const box = page.locator('input[name="fee[absorb_fee]"]');
  const before = await box.isChecked();
  if (before !== absorbed) {
    await box.evaluate((el) => (el as HTMLInputElement).click());
    const saved = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/editor/registration/payments'));
    await page.locator('#feesettings button[type="submit"]').click();
    await saved;
    await page.goto('/editor/registration/payments');
    await expect(box, 'The fee setting did not save').toBeChecked({ checked: absorbed });
  }
  return before;
}

// The payments setting "Ticket fee currency" (the event's currency), as a code such as "chf". Returns the code it had.
// The field is a selectize dropdown: the native select only holds the chosen option, so the new one is picked from
// the dropdown's list ("Swiss Franc (CHF)").
export async function setCurrency(page: Page, code: string): Promise<string> {
  await page.goto('/editor/registration/payments');
  const select = page.locator('select[name="fee[currency]"]');
  const before = await select.inputValue();
  if (before !== code) {
    await select.locator('xpath=following-sibling::div[contains(@class,"selectize-control")]').locator('.selectize-input').click();
    await page.locator('.selectize-dropdown:visible .option', { hasText: `(${code.toUpperCase()})` }).click();
    const saved = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/editor/registration/payments'));
    await page.locator('#feesettings button[name="savefee"]').click();
    await saved;
    await page.goto('/editor/registration/payments');
    await expect(select, 'The currency did not save').toHaveValue(code);
  }
  return before;
}
