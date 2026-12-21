// S-C10 acceptance: the segment is members only; a held
// member's edition carries no training content (the hold, by
// name, on this surface); the test edition renders to
// Gavin/Grim addresses only.

import { test } from "node:test";
import assert from "node:assert/strict";
import { letterSegment, renderEdition, testEdition, type LetterMember } from "./steady-letter";

const members: LetterMember[] = [
  { person_id: "p1", email: "member@example.com", membership_state: "active", onboarding_state: "complete", cycle_index: 2 },
  { person_id: "p2", email: "held@example.com", membership_state: "active", onboarding_state: "incomplete-by-safety", cycle_index: 1 },
  { person_id: "p3", email: "lapsed@example.com", membership_state: "lapsed", onboarding_state: "complete", cycle_index: 4 },
  { person_id: "p4", email: "reader@example.com", membership_state: "none", onboarding_state: "complete", cycle_index: 0 },
];

const input = {
  week_label: "Week of Feb 23",
  letter_body: "A short letter about why the second week feels harder than the first, and why that is the plan working.",
  training_block: "This week in your plan: the push day adds one set.",
};

test("the segment is members only — lapsed and non-members are out", () => {
  assert.deepEqual(letterSegment(members).map((m) => m.email), ["member@example.com", "held@example.com"]);
});

test("a cleared member's edition carries the training block; a held member's never does", () => {
  const cleared = renderEdition(members[0], input);
  assert.equal(cleared.training_content_included, true);
  assert.match(cleared.body, /adds one set/);
  const held = renderEdition(members[1], input);
  assert.equal(held.training_content_included, false);
  assert.ok(!held.body.includes("adds one set"), "no training content reaches a held member in the Letter");
  assert.match(held.body, /second week feels harder/, "the letter itself still reaches them");
});

test("the test edition renders to Gavin/Grim only", () => {
  const editions = testEdition(members, input);
  assert.deepEqual(editions.map((e) => e.to), ["gavin@flbesttrainer.com", "grim@flbesttrainer.com"]);
});
