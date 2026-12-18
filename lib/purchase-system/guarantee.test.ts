// Phase 2 rule tests — Flagship cash guarantee (ADOPTED terms, guarantee
// review §8). Completion/verdict come from the workout engine's own
// classifySession / sessionSatisfied / retestVerdict.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createAccount, createRegistry } from "./spine";
import { checkout } from "./resolver";
import {
  claimGuarantee, createGuaranteeBook, evaluateGuarantee, guaranteeReview,
  satisfiedSessions, type TrainingEvidence,
} from "./guarantee";
import { attributeAccountCreation, grantSidePlanUnlock, onFlagshipPurchase, redeemGrant } from "./referral";
import { iso } from "./spine";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

const full = (n: number) => Array.from({ length: n }, () => ({ prescribedSets: 9, loggedSets: 9, boundaryStop: false }));
const VARS = [
  { direction: "higher_better" as const, floor: null },
  { direction: "higher_better" as const, floor: null },
  { direction: "higher_better" as const, floor: null },
];

function buyer(price: "window" | "list") {
  const r = createRegistry();
  const p = createAccount(r, "acct-1", "buyer@example.com", T0);
  // "list" buys at T0+45d (Jan 24, 2027) — deliberately OUTSIDE the January
  // promo window, where a never-bought person would correctly pay $999.
  const now = price === "window" ? T0 + DAY : T0 + 45 * DAY;
  const out = checkout(r, p.person_id, "package", "card-1", now);
  return { r, p, purchase: out.purchase };
}

const evidence = (over: Partial<TrainingEvidence> = {}): TrainingEvidence => ({
  baselineRecorded: true,
  blockSessions: full(12),
  retest: null,
  ...over,
});
const flatRetest = (at: number, isFirstRetest = true) => ({
  submittedAt: iso(at), isFirstRetest, variables: VARS, baseline: [6, 20, 30], retest: [6, 20, 30],
});

// ——— The hoop ———

test("satisfiedSessions uses the engine classification: boundary-stopped partials count, empty sessions don't", () => {
  const ev = evidence({
    blockSessions: [
      ...full(11),
      { prescribedSets: 9, loggedSets: 4, boundaryStop: true }, // stopped on pain, logged some — counts (§6.4)
    ],
  });
  assert.equal(satisfiedSessions(ev), 12);
  const ev2 = evidence({
    blockSessions: [...full(11), { prescribedSets: 9, loggedSets: 0, boundaryStop: true }],
  });
  assert.equal(satisfiedSessions(ev2), 11); // nothing logged — abandoned, doesn't count
});

test("no baseline or fewer than 12 satisfied sessions → in_block; hoop met without retest → awaiting_retest", () => {
  const { r, p, purchase } = buyer("window");
  const book = createGuaranteeBook();
  assert.equal(evaluateGuarantee(book, p, purchase.purchase_id, evidence({ baselineRecorded: false }), T0 + 40 * DAY).status, "in_block");
  assert.equal(evaluateGuarantee(book, p, purchase.purchase_id, evidence({ blockSessions: full(11) }), T0 + 40 * DAY).status, "in_block");
  assert.equal(evaluateGuarantee(book, p, purchase.purchase_id, evidence(), T0 + 40 * DAY).status, "awaiting_retest");
  void r;
});

// ——— The verdict ———

test("any one variable improving = progress — no claim, and claiming throws", () => {
  const { r, p, purchase } = buyer("window");
  const book = createGuaranteeBook();
  const ev = evidence({ retest: { submittedAt: iso(T0 + 42 * DAY), isFirstRetest: true, variables: VARS, baseline: [6, 20, 30], retest: [6, 21, 30] } });
  assert.equal(evaluateGuarantee(book, p, purchase.purchase_id, ev, T0 + 43 * DAY).status, "progress_made");
  assert.throws(() => claimGuarantee(r, book, p.person_id, purchase.purchase_id, ev, T0 + 43 * DAY), /not available/);
});

test("nothing improved → eligible; the one tap settles a full CASH refund of the amount paid ($763 in-window)", () => {
  const { r, p, purchase } = buyer("window");
  const book = createGuaranteeBook();
  const ev = evidence({ retest: flatRetest(T0 + 42 * DAY) });
  const before = evaluateGuarantee(book, p, purchase.purchase_id, ev, T0 + 43 * DAY);
  assert.equal(before.status, "eligible");
  const claim = claimGuarantee(r, book, p.person_id, purchase.purchase_id, ev, T0 + 43 * DAY);
  assert.equal(claim.status, "settled");
  assert.equal(claim.refund_amount, 763); // the amount actually paid for the version held
  assert.ok(purchase.ownership_ended_at); // the purchase is returned
  assert.match(claim.effects.join(" "), /logs and numbers stay yours/);
  assert.match(claim.effects.join(" "), /Membership, if any, is untouched/);
});

test("a list buyer is refunded $1,200 — never more than paid", () => {
  const { r, p, purchase } = buyer("list");
  const book = createGuaranteeBook();
  const ev = evidence({ retest: flatRetest(T0 + 72 * DAY) });
  const claim = claimGuarantee(r, book, p.person_id, purchase.purchase_id, ev, T0 + 73 * DAY);
  assert.equal(claim.refund_amount, 1200);
});

// ——— The 30-day claim window runs from the retest RESULT ———

test("a late FIRST retest still opens the claim clock from its RESULT; day 31 after the result the guarantee has closed", () => {
  const { r, p, purchase } = buyer("list");
  const book = createGuaranteeBook();
  // The first retest, taken very late: eligibility keys to the FIRST
  // retest whenever it is taken — the 30 days run from its result, not
  // from Day 42 and not from the purchase.
  const ev = evidence({ retest: flatRetest(T0 + 200 * DAY) });
  assert.equal(evaluateGuarantee(book, p, purchase.purchase_id, ev, T0 + 229 * DAY).status, "eligible");
  assert.equal(evaluateGuarantee(book, p, purchase.purchase_id, ev, T0 + 231 * DAY).status, "claim_window_lapsed");
  assert.throws(() => claimGuarantee(r, book, p.person_id, purchase.purchase_id, ev, T0 + 231 * DAY), /not available/);
});

test("a LATER retest never creates a claim — first retest only (§8), however flat the numbers", () => {
  const { r, p, purchase } = buyer("window");
  const book = createGuaranteeBook();
  const ev = evidence({ retest: flatRetest(T0 + 200 * DAY, false) }); // not the first retest
  assert.equal(evaluateGuarantee(book, p, purchase.purchase_id, ev, T0 + 201 * DAY).status, "not_first_retest");
  assert.throws(() => claimGuarantee(r, book, p.person_id, purchase.purchase_id, ev, T0 + 201 * DAY), /not available/);
});

// ——— Claim effects on bundled grants ———

test("claiming ends unredeemed bundled grants and revokes a redeemed free side plan; the claim stays payable", () => {
  const { r, p, purchase } = buyer("window");
  const book = createGuaranteeBook();
  const unredeemed = grantSidePlanUnlock(r, p, purchase.purchase_id, "grip", T0 + 2 * DAY);
  const redeemed = grantSidePlanUnlock(r, p, purchase.purchase_id, "balance", T0 + 2 * DAY);
  redeemGrant(r, p.person_id, redeemed.grant_id, T0 + 3 * DAY);
  const ev = evidence({ retest: flatRetest(T0 + 42 * DAY) });
  const claim = claimGuarantee(r, book, p.person_id, purchase.purchase_id, ev, T0 + 43 * DAY);
  assert.equal(claim.status, "settled");
  assert.equal(unredeemed.status, "revoked");
  assert.equal(redeemed.status, "revoked");
  // Catalog id (reconciliation slice, 2026-12-18): the step-back must
  // remove "side-plan-balance" — the old short-id assertion could no
  // longer fail, so it is superseded to keep the test's force.
  assert.ok(!p.referral.owned_plan_ids.includes("side-plan-balance"));
  assert.match(claim.effects.join(" "), /stays payable/);
});

// ——— Phase 2 × Phase 3: a guarantee claim is a full refund (G97 step-back) ———

function referredBuyer() {
  const r = createRegistry();
  const member = createAccount(r, "acct-member", "member@example.com", T0);
  const friend = createAccount(r, "acct-friend", "friend@example.com", T0);
  attributeAccountCreation(r, friend, member.referral.code, T0);
  const out = checkout(r, friend.person_id, "package", "card-friend", T0 + DAY);
  const counted = onFlagshipPurchase(r, friend, out.purchase, "grip", T0 + DAY);
  assert.ok(counted.counted);
  return { r, member, friend, purchase: out.purchase, grant: counted.grant! };
}

test("a settled guarantee claim steps the referral back: counter, unused unlock, and both vested $10s (G97)", () => {
  const { r, member, friend, purchase, grant } = referredBuyer();
  assert.equal(member.referral.referred_buyers, 1);
  assert.equal(grant.status, "granted");
  const book = createGuaranteeBook();
  const ev = evidence({ retest: flatRetest(T0 + 42 * DAY) });
  const claim = claimGuarantee(r, book, friend.person_id, purchase.purchase_id, ev, T0 + 43 * DAY);
  assert.equal(claim.status, "settled");
  assert.ok(purchase.refunded_at); // the claim marks the purchase refunded
  assert.equal(member.referral.referred_buyers, 0); // counter steps back
  assert.equal(grant.status, "revoked"); // unused unlock revoked
  assert.ok(!member.referral.owned_plan_ids.includes("side-plan-grip")); // catalog id (reconciliation slice)
  for (const side of [member, friend]) {
    const ref = side.credits.filter((c) => c.type === "referral");
    assert.ok(ref.length > 0 && ref.every((c) => c.status === "revoked"), "both vested thank-yous revoked");
  }
  assert.match(claim.effects.join(" "), /steps back/);
});

test("…but a DELIVERED referral reward is never clawed back by a guarantee claim", () => {
  const { r, member, friend, purchase, grant } = referredBuyer();
  redeemGrant(r, member.person_id, grant.grant_id, T0 + 5 * DAY); // delivered before the claim
  const book = createGuaranteeBook();
  const ev = evidence({ retest: flatRetest(T0 + 42 * DAY) });
  const claim = claimGuarantee(r, book, friend.person_id, purchase.purchase_id, ev, T0 + 43 * DAY);
  assert.equal(claim.status, "settled"); // the claim itself still pays in full
  assert.equal(member.referral.referred_buyers, 1); // counter does not step back
  assert.equal(grant.status, "redeemed"); // delivered reward stands
  assert.ok(member.credits.some((c) => c.type === "referral" && c.status === "vested"));
});

// ——— Monthly review split ———

test("guaranteeReview reports claims by status and settled dollars", () => {
  const { r, p, purchase } = buyer("window");
  const book = createGuaranteeBook();
  const ev = evidence({ retest: flatRetest(T0 + 42 * DAY) });
  claimGuarantee(r, book, p.person_id, purchase.purchase_id, ev, T0 + 43 * DAY);
  const review = guaranteeReview(book);
  assert.equal(review.byStatus.settled, 1);
  assert.equal(review.dollarsRefunded, 763);
});
