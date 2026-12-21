// S-E6 acceptance (the plan's DoD cases): the week-3 step emits
// for a neither-engaged trial user and links to the floor-state
// surface; the retest-due step emits at the due-date trigger and
// links to the retest surface; the settled-but-never-onboarded
// buyer is reached by the settlement step; the screen-expiry
// warning emits inside the last 30 days and never after expiry;
// the safety hold strips training content from held members'
// steps.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createAccount, createRegistry } from "../purchase-system/spine";
import type { Person } from "../purchase-system/types";
import {
  onSettlement, retestDueReach, screenExpiryWarning, trialWeek3Reach,
} from "./lifecycle";

const T0 = new Date("2027-01-04T09:00:00Z").getTime();
const DAY = 24 * 3600_000;

function person(email: string): Person {
  const r = createRegistry();
  return createAccount(r, `acct-${email}`, email, T0);
}

test("settlement fires regardless of onboarding — the never-onboarded buyer is reached", () => {
  const p = person("settled@example.com"); // no onboarding anywhere on this record
  const s = onSettlement(p, T0);
  assert.equal(s.kind, "settlement_welcome");
  assert.equal(s.to, "settled@example.com");
  assert.ok(s.cta_link.includes("member-account"));
});

test("trial week-3 reach: only the neither-engaged, only from week 3, linking to the floor-state surface", () => {
  const p = person("trial@example.com");
  p.trial = { started_at: new Date(T0).toISOString(), completes_at: new Date(T0 + 28 * DAY).toISOString(), completed_at: null };
  assert.equal(trialWeek3Reach(p, { has_baseline: false, has_proof_tap: false }, T0 + 10 * DAY), null, "too early");
  assert.equal(trialWeek3Reach(p, { has_baseline: true, has_proof_tap: false }, T0 + 15 * DAY), null, "engaged users are not reached");
  const s = trialWeek3Reach(p, { has_baseline: false, has_proof_tap: false }, T0 + 15 * DAY);
  assert.ok(s);
  assert.match(s.cta_link, /#keep-your-plan$/);
});

test("retest-due: emits at the due date with the retest-surface link; silent before it and once recorded", () => {
  const p = person("due@example.com");
  const due = new Date(T0 + 42 * DAY).toISOString();
  assert.equal(retestDueReach(p, { due_at: due, retest_recorded: false }, T0 + 41 * DAY), null);
  const s = retestDueReach(p, { due_at: due, retest_recorded: false }, T0 + 42 * DAY);
  assert.ok(s);
  assert.match(s.cta_link, /#retest$/);
  assert.equal(retestDueReach(p, { due_at: due, retest_recorded: true }, T0 + 43 * DAY), null);
});

test("screen-expiry warning: inside the last 30 days only, never after expiry", () => {
  const p = person("screen@example.com");
  const expiry = new Date(T0 + 90 * DAY).toISOString();
  assert.equal(screenExpiryWarning(p, { screen_expires_at: expiry }, T0 + 59 * DAY), null, "too early");
  assert.ok(screenExpiryWarning(p, { screen_expires_at: expiry }, T0 + 61 * DAY), "inside the window");
  assert.equal(screenExpiryWarning(p, { screen_expires_at: expiry }, T0 + 91 * DAY), null, "after expiry is a lockout, not a warning");
});

test("the safety hold: a held member's settlement step carries no training content", () => {
  const p = person("held@example.com") as Person & { onboarding_state?: string };
  p.onboarding_state = "incomplete-by-safety";
  const s = onSettlement(p, T0);
  assert.equal(s.training_content, false);
  assert.match(s.body, /holding your training content until your clearance is recorded/);
});
