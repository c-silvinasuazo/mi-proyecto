---
id: REG-203
title: Deleted tickets are hidden; "sold out" only when true
level: Extended
area: Tickets
bugs: [ENG-589, ENG-1297, ENG-2989]
last_run: passed
automation: ✅ automated — `tests/eph/f4-payments.spec.ts` (needs EPH_PURCHASES_COMPLETE=1 and the "QA Sold Out by Card" ticket, bought once by card by hand)
---

# REG-203 — Deleted tickets are hidden; "sold out" only when true

## What to verify

Deleted tickets are hidden; "sold out" only when true

The sold-out limit applies to paid orders: once a card order takes the only unit, the picker marks the ticket "Sold out!" (it may take a while) and a buyer whose page is from before the sale is refused with "Ticket has sold out. Please select a different one.". Unpaid invoice orders don't reserve stock by design (ENG-2989).

Prevents the return of: ENG-1297 (ENG-589 open)

## Automation

✅ automated — `tests/eph/f4-payments.spec.ts` (needs EPH_PURCHASES_COMPLETE=1 and the "QA Sold Out by Card" ticket, bought once by card by hand)

## Last run

✅ 2026-10-13 (needed a reload)

---

Source: [Test Cases and Regression Suite — QA](https://app.notion.com/p/schedhub/Test-Cases-and-Regression-Suite-QA-3f9aa2cdf66a8188ab57cd6ac103451e) (Notion), exported 2026-11-09.
