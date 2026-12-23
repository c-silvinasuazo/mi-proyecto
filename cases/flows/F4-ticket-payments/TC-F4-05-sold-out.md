---
id: TC-F4-05
title: Sold out
flow: F4 — Ticket payments
type: Edge
env: dev2
bugs: [ENG-589, ENG-2989]
last_run: passed
automation: ✅ automated — `tests/eph/f4-payments.spec.ts` (needs EPH_PURCHASES_COMPLETE=1 and the "QA Sold Out by Card" ticket, bought once by card by hand)
---

# TC-F4-05 — Sold out

## Steps

1. Buy a Quantity 1 ticket by invoice and leave the invoice unpaid, then buy it again by invoice as another buyer.
2. Buy the only unit of a Quantity 1 ticket by card, then try to buy it as another buyer, by invoice and by card.

## Expected result

1. Both invoice orders complete: unpaid invoice orders don't reserve stock by design (ENG-2989, closed as intended on 2026-12-22).
2. The picker marks the ticket "Sold out!" (it may take a while), and a buyer whose page is from before the sale is refused with "Ticket has sold out. Please select a different one.": the sold-out limit applies to paid orders.

## Automation

✅ automated — `tests/eph/f4-payments.spec.ts` (needs EPH_PURCHASES_COMPLETE=1 and the "QA Sold Out by Card" ticket, bought once by card by hand)

## Last run

✅ 2026-10-13 (4.4). Needed a reload to show "Sold out!"

---

Source: [Test Cases and Regression Suite — QA](https://app.notion.com/p/schedhub/Test-Cases-and-Regression-Suite-QA-3f9aa2cdf66a8188ab57cd6ac103451e) (Notion), exported 2026-11-09.
