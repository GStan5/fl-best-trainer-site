// Phase 3 rule tests — referral system (ADOPTED 2026-12-10, winback
// design Part B): purchases count, never shares/accounts; side plan per
// buying friend; the $10 thank-you vests only on the friend's first buy.

import { test } from "node:test";
import assert from "node:assert/strict";
import { PURCHASE_CONFIG as C, SIDE_PLAN_SHELF } from "./config";
import { createAccount, createRegistry, downloadGuide } from "./spine";
import { checkout, refundPurchase, resolvePrice } from "./resolver";
import {
  accountStatement, attributeAccountCreation, onFlagshipPurchase,
  onPurchaseRefunded, recordReferralTouch, redeemGrant, referrerByCode,
} from "./referral";
import type { Person, Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

function member(r: Registry, email = "member@example.com") {
  return createAccount(r, `acct-${email}`, email, T0);
}
function friendViaLink(r: Registry, referrer: Person, email = "friend@example.com") {
  recordReferralTouch(r, referrer.referral.code, email, T0);
  const f = createAccount(r, `acct-${email}`, email, T0 + DAY);
  attributeAccountCreation(r, f, referrer.referral.code, T0 + DAY);
  return f;
}

test("first touch is recorded once; a second member's link never overwrites it", () => {
  const r = createRegistry();
  const m1 = member(r, "m1@example.com");
  const m2 = member(r, "m2@example.com");
  recordReferralTouch(r, m1.referral.code, "visitor@example.com", T0);
  recordReferralTouch(r, m2.referral.code, "visitor@example.com", T0 + DAY);
  assert.equal(r.referral_touches.filter((t) => t.visitor_key === "visitor@example.com").length, 1);
  assert.equal(r.referral_touches[0].referrer_person_id, m1.person_id);
});

test("account creation through the link shows BOTH sides a pending $10 — and a fake account earns exactly $0", () => {
  const r = createRegistry();
  const m = member(r);
  const f = friendViaLink(r, m);
  assert.equal(f.referred_by_person_id, m.person_id);
  for (const side of [m, f]) {
    const pending = side.credits.filter((c) => c.type === "referral" && c.status === "pending");
    assert.equal(pending.length, 1);
    assert.equal(pending[0].amount, 10);
    const st = accountStatement(side);
    assert.equal(st.vested_balance_by_type.referral ?? 0, 0); // nothing real yet
    assert.equal(st.pending_total, 10);
  }
});

test("guide downloads and trials never count — only the friend's first Flagship purchase does", () => {
  const r = createRegistry();
  const m = member(r);
  const f = friendViaLink(r, m);
  downloadGuide(r, "friend@example.com", T0 + 2 * DAY); // already a person; no purchase
  assert.equal(m.referral.referred_buyers, 0);
  const out = checkout(r, f.person_id, "package", "card-f", T0 + 2 * DAY);
  const res = onFlagshipPurchase(r, f, out.purchase, "grip", T0 + 2 * DAY);
  assert.equal(res.counted, true);
  assert.equal(m.referral.referred_buyers, 1);
});

test("the counted purchase grants ONE free side plan (referrer's unowned choice) and vests both $10 credits", () => {
  const r = createRegistry();
  const m = member(r);
  const f = friendViaLink(r, m);
  const out = checkout(r, f.person_id, "package", "card-f", T0 + 2 * DAY);
  const res = onFlagshipPurchase(r, f, out.purchase, "balance", T0 + 2 * DAY);
  // SUPERSEDED (reconciliation slice, 2026-12-18): grants store the
  // CATALOG id — "balance" is translated at the boundary.
  assert.equal(res.grant?.plan_id, "side-plan-balance");
  assert.equal(res.grant?.banked, false);
  assert.ok(m.referral.owned_plan_ids.includes("side-plan-balance"));
  assert.equal(res.vested_credits, 2);
  assert.equal(accountStatement(m).vested_balance_by_type.referral, 10);
  assert.equal(accountStatement(f).vested_balance_by_type.referral, 10);
  assert.equal(accountStatement(m).pending_total, 0);
});

test("the referred friend pays the IDENTICAL price a direct visitor pays (pair P8 — referral never enters the price path)", () => {
  const r = createRegistry();
  const m = member(r);
  const f = friendViaLink(r, m);
  const direct = createAccount(r, "acct-direct", "direct@example.com", T0 + DAY);
  assert.equal(
    resolvePrice(f, "package", T0 + 2 * DAY).price,
    resolvePrice(direct, "package", T0 + 2 * DAY).price,
  );
});

test("self-referral is impossible; a second Flagship purchase by the same friend counts nothing", () => {
  const r = createRegistry();
  const m = member(r);
  assert.equal(attributeAccountCreation(r, m, m.referral.code, T0).attributed, false);
  const f = friendViaLink(r, m);
  const first = checkout(r, f.person_id, "package", "card-f", T0 + 2 * DAY);
  onFlagshipPurchase(r, f, first.purchase, null, T0 + 2 * DAY);
  const second = checkout(r, f.person_id, "program_only", "card-f", T0 + 3 * DAY);
  const res2 = onFlagshipPurchase(r, f, second.purchase, null, T0 + 3 * DAY);
  assert.equal(res2.counted, false);
  assert.equal(m.referral.referred_buyers, 1);
});

test("unowned-only: a duplicate is never granted; owning the whole shelf BANKS the unlock", () => {
  const r = createRegistry();
  const m = member(r);
  // SUPERSEDED (reconciliation slice): the owned list carries catalog
  // ids; the one unowned AVAILABLE plan is side-plan-calves (the
  // parked rows and the blocked energy-mood row can never be granted).
  m.referral.owned_plan_ids = SIDE_PLAN_SHELF.map((s) => s.id).filter((id) => id !== "side-plan-calves");
  const f = friendViaLink(r, m);
  const out = checkout(r, f.person_id, "package", "card-f", T0 + 2 * DAY);
  const res = onFlagshipPurchase(r, f, out.purchase, "grip", T0 + 2 * DAY); // asks for owned "grip"
  assert.equal(res.grant?.plan_id, "side-plan-calves"); // gets the one unowned available plan instead
  // Now the shelf is exhausted — the next buying friend banks the unlock.
  const f2 = friendViaLink(r, m, "friend2@example.com");
  const out2 = checkout(r, f2.person_id, "package", "card-f2", T0 + 3 * DAY);
  const res2 = onFlagshipPurchase(r, f2, out2.purchase, null, T0 + 3 * DAY);
  assert.equal(res2.grant?.banked, true);
  assert.equal(res2.grant?.plan_id, null);
  assert.match(accountStatement(m).referral_summary, /banked/);
});

test("full refund BEFORE the reward is used steps everything back; after redemption, nothing is clawed back", () => {
  const r = createRegistry();
  const m = member(r);
  const f = friendViaLink(r, m);
  const out = checkout(r, f.person_id, "package", "card-f", T0 + 2 * DAY);
  const res = onFlagshipPurchase(r, f, out.purchase, "grip", T0 + 2 * DAY);
  refundPurchase(r, f.person_id, out.purchase.purchase_id, T0 + 5 * DAY);
  const back = onPurchaseRefunded(r, f, out.purchase, T0 + 5 * DAY);
  assert.equal(back.steppedBack, true);
  assert.equal(m.referral.referred_buyers, 0);
  assert.equal(res.grant?.status, "revoked");
  assert.equal(accountStatement(m).vested_balance_by_type.referral ?? 0, 0);

  // Second friend: reward redeemed first, THEN refunded — delivered is delivered.
  const f2 = friendViaLink(r, m, "friend2@example.com");
  const out2 = checkout(r, f2.person_id, "package", "card-f2", T0 + 6 * DAY);
  const res2 = onFlagshipPurchase(r, f2, out2.purchase, "grip", T0 + 6 * DAY);
  redeemGrant(r, m.person_id, res2.grant!.grant_id, T0 + 7 * DAY);
  refundPurchase(r, f2.person_id, out2.purchase.purchase_id, T0 + 8 * DAY);
  const back2 = onPurchaseRefunded(r, f2, out2.purchase, T0 + 8 * DAY);
  assert.equal(back2.steppedBack, false);
  assert.equal(m.referral.referred_buyers, 1);
  assert.equal(accountStatement(m).vested_balance_by_type.referral, 10);
});

test("the referral code resolves to the member; unknown codes resolve to nobody", () => {
  const r = createRegistry();
  const m = member(r);
  assert.equal(referrerByCode(r, m.referral.code)?.person_id, m.person_id);
  assert.equal(referrerByCode(r, "ref-nope"), null);
  void C;
});
