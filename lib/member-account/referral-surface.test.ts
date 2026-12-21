// S-B7 acceptance walk: click → friend landing (referrer context +
// the $10 WITH its two conditions in the same view) → account
// creation through the link → the pending $10 shows to both sides
// before any purchase.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createAccount, createRegistry } from "../purchase-system/spine";
import { createFriendAccount, friendLanding, memberReferralSurface } from "./referral-surface";

const T0 = new Date("2026-12-21T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

test("the walk: landing shows the sender and the $10 with both conditions; creation makes the pending thank-you real on both sides", () => {
  const r = createRegistry();
  const referrer = createAccount(r, "acct-ref", "referrer@example.com", T0);
  const code = referrer.referral.code;
  assert.ok(code, "a member has a standing referral code");

  // Before the click: no pending thank-you exists anywhere.
  assert.equal(memberReferralSurface(r, referrer).pending_thank_yous, 0);

  const landing = friendLanding(r, code, "visitor-1", T0 + DAY);
  assert.ok(landing);
  assert.equal(landing.amount, 10);
  assert.equal(landing.conditions.length, 2);
  assert.match(landing.conditions[0], /created when you make your account through/);
  assert.match(landing.conditions[0], /does not exist before that moment/);
  assert.match(landing.conditions[1], /only when your first Flagship purchase is complete/);
  // The click alone created nothing pending — condition (a) is kept.
  assert.equal(memberReferralSurface(r, referrer).pending_thank_yous, 0);

  const friend = createFriendAccount(r, code, "acct-friend", "friend@example.com", T0 + DAY);
  const refSurface = memberReferralSurface(r, referrer);
  assert.equal(refSurface.pending_thank_yous, 1, "the referrer sees one pending thank-you");
  const friendSurface = memberReferralSurface(r, friend);
  assert.equal(friendSurface.pending_thank_yous, 1, "the friend sees the same pending thank-you");
  assert.equal(refSurface.vested_thank_yous, 0);
});

test("an unknown code fails closed — no sender is invented", () => {
  const r = createRegistry();
  assert.equal(friendLanding(r, "no-such-code", "visitor-9", T0), null);
});
