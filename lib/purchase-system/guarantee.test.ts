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
import { grantSidePlanUnlock, redeemGrant } from "./referral";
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
const flatRetest = (at: number) => ({
  submittedAt: iso(at), variables: VARS, baseline: [6, 20, 30], retest: [6, 20, 30],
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
  const ev = evidence({ retest: { submittedAt: iso(T0 + 42 * DAY), variables: VARS, baseline: [6, 20, 30], retest: [6, 21, 30] } });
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

test("claim inside 30 days of the result works even long after purchase; day 31 the guarantee has closed", () => {
  const { r, p, purchase } = buyer("list");
  const book = createGuaranteeBook();
  const ev = evidence({ retest: flatRetest(T0 + 200 * DAY) }); // a very late retest
  assert.equal(evaluateGuarantee(book, p, purchase.purchase_id, ev, T0 + 229 * DAY).status, "eligible");
  assert.equal(evaluateGuarantee(book, p, purchase.purchase_id, ev, T0 + 231 * DAY).status, "claim_window_lapsed");
  assert.throws(() => claimGuarantee(r, book, p.person_id, purchase.purchase_id, ev, T0 + 231 * DAY), /not available/);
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
  assert.ok(!p.referral.owned_plan_ids.includes("balance"));
  assert.match(claim.effects.join(" "), /stays payable/);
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
