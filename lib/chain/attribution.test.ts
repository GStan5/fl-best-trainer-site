// S-G2 acceptance: attribution carried from capture to
// settlement; the magnet view ranks by lead→buyer rate;
// unattributed stays visibly unattributed, never allocated.

import { test } from "node:test";
import assert from "node:assert/strict";
import { attributionFor, magnetView, recordLead, recordSettlement, recordTouch } from "./attribution";

const T0 = new Date("2026-12-21T15:00:00Z").getTime();

test("first touch wins and survives to settlement; the magnet view ranks by lead→buyer rate", () => {
  recordTouch("v-quiz", { source: "quiz", placement: "blog_cta", avatar_tag: "starting_point", post: "post-1" }, T0);
  recordTouch("v-quiz", { source: "guide", placement: null, avatar_tag: null, post: null }, T0 + 1000); // later touch must not overwrite
  recordLead("v-quiz");
  const settled = recordSettlement("v-quiz");
  assert.equal(settled.source, "quiz");
  assert.equal(settled.placement, "blog_cta");
  assert.equal(attributionFor("v-quiz")?.post, "post-1");

  recordTouch("v-guide", { source: "guide", placement: null, avatar_tag: null, post: null }, T0);
  recordLead("v-guide");
  recordLead("v-guide-2"); // a lead with no touch counts as unattributed, honestly

  const view = magnetView();
  const quiz = view.find((m) => m.magnet === "quiz")!;
  assert.equal(quiz.leads, 1);
  assert.equal(quiz.buyers, 1);
  assert.equal(quiz.lead_to_buyer_rate, 1);
  const un = view.find((m) => m.magnet === "unattributed")!;
  assert.equal(un.leads, 1);
  assert.equal(un.buyers, 0);
});

test("a settlement with no touch at all lands in the unattributed column, in the open", () => {
  const settled = recordSettlement("v-nobody");
  assert.equal(settled.source, "unattributed");
  const un = magnetView().find((m) => m.magnet === "unattributed")!;
  assert.ok(un.buyers >= 1);
});
