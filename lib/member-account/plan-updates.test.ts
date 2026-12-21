// S-E5 acceptance (the plan's DoD): a test catalog update
// produces the right audience and one email per recipient; a
// non-owner receives nothing; an incomplete-by-safety owner
// receives the notice but NO training content; subjects are
// promise-checked.

import { test } from "node:test";
import assert from "node:assert/strict";
import { planUpdateEmails, subjectPromiseViolation, type OwnershipRecord } from "./plan-updates";

const owners: OwnershipRecord[] = [
  { person_id: "p1", email: "owner@example.com", owned_plan_ids: ["side-plan-grip"], membership_state: "active", onboarding_state: "complete" },
  { person_id: "p2", email: "guide@example.com", owned_plan_ids: ["guide"], membership_state: "none", onboarding_state: "complete" },
  { person_id: "p3", email: "held@example.com", owned_plan_ids: ["side-plan-grip"], membership_state: "active", onboarding_state: "incomplete-by-safety" },
  { person_id: "p4", email: "lapsed@example.com", owned_plan_ids: ["side-plan-grip"], membership_state: "lapsed", onboarding_state: "complete" },
  { person_id: "p5", email: "stranger@example.com", owned_plan_ids: ["side-plan-balance"], membership_state: "active", onboarding_state: "complete" },
];

test("the grip update reaches exactly its owners — the guide downloader and the balance owner receive nothing", () => {
  const emails = planUpdateEmails(
    { plan_id: "side-plan-grip", plan_name: "Stronger Grip plan", summary: "the week-3 session was clarified.", training_content: "Week 3, session 2: hold the squeeze for a slow count of three." },
    owners,
  );
  assert.deepEqual(emails.map((e) => e.to).sort(), ["held@example.com", "lapsed@example.com", "owner@example.com"]);
  const lapsed = emails.find((e) => e.to === "lapsed@example.com")!;
  assert.equal(lapsed.winback, true, "lapsed members get the update plus the winback flag");
  const active = emails.find((e) => e.to === "owner@example.com")!;
  assert.match(active.body, /slow count of three/, "a cleared owner receives the training content");
  assert.ok(active.cta_link.includes("member-account"), "every send links to the account");
});

test("the safety hold: the held owner gets the notice and NO training content, and the subject promises none", () => {
  const emails = planUpdateEmails(
    { plan_id: "side-plan-grip", plan_name: "Stronger Grip plan", summary: "the week-3 session was clarified.", training_content: "Week 3, session 2: hold the squeeze for a slow count of three." },
    owners,
  );
  const held = emails.find((e) => e.to === "held@example.com")!;
  assert.equal(held.kind, "plan_update_notice_held");
  assert.ok(!held.body.includes("slow count of three"), "no training content reaches a held member");
  assert.match(held.body, /as soon as your clearance is recorded/);
  assert.equal(subjectPromiseViolation(held.subject, false), null);
});

test("the guide update emails every downloader (a download counts as owning the guide plan)", () => {
  const emails = planUpdateEmails(
    { plan_id: "guide", plan_name: "Free 7-Day Guide", summary: "day 4 was reworded for clarity.", training_content: null },
    owners,
  );
  assert.deepEqual(emails.map((e) => e.to), ["guide@example.com"]);
});

test("the promise check itself: a training-promising subject on a content-free email is a violation", () => {
  assert.match(subjectPromiseViolation("Your new workout is inside", false) ?? "", /promises training content/);
  assert.equal(subjectPromiseViolation("Your new workout is inside", true), null);
  assert.equal(subjectPromiseViolation("Your plan was updated", false), null);
});
