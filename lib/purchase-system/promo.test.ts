// Phase 4 rule tests — quarterly promo + 30-day price protection
// (ADOPTED 2026-12-10, winback design Part A).

import { test } from "node:test";
import assert from "node:assert/strict";
import { PROMO_CALENDAR } from "./config";
import {
  completeStarter, createAccount, createRegistry, downloadGuide, startStarter, startTrial,
} from "./spine";
import { checkout, resolvePrice } from "./resolver";
import {
  activePromoWindow, issuePriceProtection, priceProtectionReport, promoEligibility,
} from "./promo";

const DAY = 24 * 3600_000;
const MAY = new Date(PROMO_CALENDAR[0].opens_at).getTime(); // 2027-05-03 — first 2027 window (no January window in 2027)
const SEP = new Date(PROMO_CALENDAR[1].opens_at).getTime(); // 2027-09-06
const BEFORE = new Date("2026-12-10T15:00:00Z").getTime();

function lapsedPerson(email = "lapsed@example.com") {
  const r = createRegistry();
  const p = createAccount(r, `acct-${email}`, email, BEFORE);
  return { r, p };
}

test("the 2027 calendar is May/Sep/Nov, 7 days each, no January window — and activePromoWindow finds them", () => {
  assert.equal(PROMO_CALENDAR.length, 3);
  assert.deepEqual(PROMO_CALENDAR.map((w) => w.id), ["promo-2027-05", "promo-2027-09", "promo-2027-11"]);
  for (const w of PROMO_CALENDAR) {
    assert.equal(new Date(w.closes_at).getTime() - new Date(w.opens_at).getTime(), 7 * DAY);
  }
  assert.equal(activePromoWindow(MAY + DAY)?.id, "promo-2027-05");
  assert.equal(activePromoWindow(MAY + 8 * DAY), null);
  assert.equal(activePromoWindow(BEFORE), null);
  // S-B9 (G1 completion plan): the 2027 master plan supersedes the old pattern —
  // no window opens anywhere in January 2027.
  assert.equal(activePromoWindow(new Date("2027-01-06T00:00:00Z").getTime()), null);
});

test("a lapsed, never-bought person is promo-eligible and resolves to $999 during the window — list outside it", () => {
  const { p } = lapsedPerson();
  assert.equal(promoEligibility(p, MAY + DAY).eligible, true);
  const res = resolvePrice(p, "package", MAY + DAY);
  assert.equal(res.price, 999);
  assert.equal(res.state, "promo");
  assert.equal(resolvePrice(p, "package", MAY - DAY).price, 1200);
});

test("the five-part test: each disqualifier fails eligibility on its own", () => {
  // 1. already purchased
  {
    const { r, p } = lapsedPerson("bought@example.com");
    checkout(r, p.person_id, "package", "card-1", BEFORE + DAY);
    assert.equal(promoEligibility(p, MAY + DAY).eligible, false);
  }
  // 2. window still open (holds a better price — the promo is not for them)
  {
    const r = createRegistry();
    const p = downloadGuide(r, "fresh@example.com", MAY - 3 * DAY);
    createAccount(r, "acct-fresh", "fresh@example.com", MAY - 3 * DAY);
    assert.equal(promoEligibility(p, MAY + DAY).eligible, false);
    assert.equal(resolvePrice(p, "package", MAY + DAY).price, 763); // their window price, not the promo
  }
  // 4. Starter completer (holds $651 with no clock — promo never quoted;
  // corrected 2026-12-18, S1: completer is $651, not the $763 lock price)
  {
    const { r, p } = lapsedPerson("comp@example.com");
    startStarter(r, p, BEFORE + DAY);
    completeStarter(r, p, BEFORE + 50 * DAY);
    assert.equal(promoEligibility(p, MAY + DAY).eligible, false);
    assert.equal(resolvePrice(p, "package", MAY + DAY).price, 651);
  }
  // 5. mid-trial
  {
    const { r, p } = lapsedPerson("trial@example.com");
    startTrial(r, p, MAY - 2 * DAY);
    assert.equal(promoEligibility(p, MAY + DAY).eligible, false);
  }
});

test("the promo never beats an entitlement: a completer inside a promo window still sees $651, not $999", () => {
  const { r, p } = lapsedPerson();
  startStarter(r, p, BEFORE + DAY);
  completeStarter(r, p, BEFORE + 50 * DAY);
  const res = resolvePrice(p, "package", MAY + DAY);
  assert.equal(res.price, 651);
  assert.equal(res.state, "completer");
});

test("a promo purchase is a purchase: it ends eligibility forever after", () => {
  const { r, p } = lapsedPerson();
  const out = checkout(r, p.person_id, "package", "card-1", MAY + DAY);
  assert.equal(out.purchase.amount_paid, 999);
  assert.equal(out.purchase.door, "promo");
  assert.equal(promoEligibility(p, SEP + DAY).eligible, false);
});

// ——— Price protection ———

test("a list buyer 10 days before the window opens is owed $201; the report counts it before the window", () => {
  const r = createRegistry();
  const p = createAccount(r, "acct-pp", "pp@example.com", BEFORE);
  checkout(r, p.person_id, "package", "card-pp", SEP - 10 * DAY); // list (window long lapsed)
  const report = priceProtectionReport(r, PROMO_CALENDAR[1]);
  assert.deepEqual(report, { count: 1, dollars: 201 });
  const issued = issuePriceProtection(r, PROMO_CALENDAR[1], SEP);
  assert.equal(issued.length, 1);
  const credit = p.credits.find((c) => c.type === "price_protection");
  assert.equal(credit?.amount, 201);
  assert.equal(credit?.status, "vested"); // credit, never cash (G71)
  // Idempotent: a second issue finds nobody new.
  assert.equal(issuePriceProtection(r, PROMO_CALENDAR[1], SEP).length, 0);
});

test("no protection for: buyers 31+ days out, window-price buyers, program-only buyers", () => {
  const r = createRegistry();
  const early = createAccount(r, "acct-e", "early@example.com", BEFORE);
  checkout(r, early.person_id, "package", "card-e", SEP - 31 * DAY);
  const win = createAccount(r, "acct-w", "win@example.com", SEP - 40 * DAY);
  checkout(r, win.person_id, "package", "card-w", SEP - 39 * DAY); // inside his own window → $763
  const po = createAccount(r, "acct-po", "po@example.com", BEFORE);
  checkout(r, po.person_id, "program_only", "card-po", SEP - 5 * DAY);
  assert.deepEqual(priceProtectionReport(r, PROMO_CALENDAR[1]), { count: 0, dollars: 0 });
});
