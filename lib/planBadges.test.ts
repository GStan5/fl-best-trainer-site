// Unit tests for the plan-page badges + guarantee copy
// (plan §2.10 / §2.11, DECIDED 2026-11-30).
// Pure functions, no DB. Run with: npm test (node --test).
// Node's built-in test runner + type stripping — no framework.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  badgesForPlan,
  guaranteeCopyForPlan,
  type PlanId,
} from "./planBadges.ts";

function kinds(planId: PlanId): string[] {
  return badgesForPlan(planId).map((b) => b.kind);
}

test("badge sets match the decided per-plan table (plan §2.11)", () => {
  // Free guide: NO badge yet — its test is OWED.
  assert.deepEqual(kinds("guide"), []);
  assert.deepEqual(kinds("starter"), ["test", "guarantee"]);
  assert.deepEqual(kinds("flagship"), ["test", "guarantee"]);
  assert.deepEqual(kinds("side-plan"), ["test", "earn-back", "guarantee"]);
  // Membership: TEST + EARN-BACK, NO guarantee badge — no decided shape.
  assert.deepEqual(kinds("membership"), ["test", "earn-back"]);
});

test("a badge never appears where its rule does not apply", () => {
  // No earn-back on Starter or Flagship.
  assert.equal(kinds("starter").includes("earn-back"), false);
  assert.equal(kinds("flagship").includes("earn-back"), false);
  // No guarantee badge on the membership or the guide.
  assert.equal(kinds("membership").includes("guarantee"), false);
  assert.equal(kinds("guide").includes("guarantee"), false);
  // No test badge on the guide until its test is defined.
  assert.equal(kinds("guide").includes("test"), false);
});

test("side-plan earn-back states the premium terms, never a promise to every buyer", () => {
  const earnBack = badgesForPlan("side-plan").find((b) => b.kind === "earn-back");
  assert.ok(earnBack);
  assert.match(earnBack.detail, /\$149/);
  assert.match(earnBack.detail, /money back when you finish/);
  assert.match(earnBack.detail, /\$249/);
  assert.match(earnBack.detail, /no money-back/);
});

test("membership earn-back is the tenure earn, not a plan refund", () => {
  const earnBack = badgesForPlan("membership").find((b) => b.kind === "earn-back");
  assert.ok(earnBack);
  assert.match(earnBack.detail, /4 free weeks/);
  assert.match(earnBack.detail, /12 complete weeks/);
  assert.match(earnBack.detail, /Top-tier/);
});

test("guarantee copy — Starter shape (plan §2.10)", () => {
  const copy = guaranteeCopyForPlan("starter");
  assert.ok(copy);
  assert.match(copy, /18 sessions/);
  assert.match(copy, /Day 42/);
  assert.match(copy, /\$37/);
  assert.match(copy, /\$149/);
  assert.match(copy, /price you paid/);
  assert.doesNotMatch(copy, /Day 28/);
  assert.doesNotMatch(copy, /12 sessions/);
});

test("guarantee copy — Flagship first-block shape (Q62, plan §2.10)", () => {
  const copy = guaranteeCopyForPlan("flagship");
  assert.ok(copy);
  assert.match(copy, /first 4-week block/);
  assert.match(copy, /Day 42/);
  assert.match(copy, /\$147/);
  assert.match(copy, /follows the version/);
  assert.doesNotMatch(copy, /18 sessions/);
  assert.doesNotMatch(copy, /self-check/);
});

test("guarantee copy — $249 side-plan shape (Q71, plan §2.10)", () => {
  const copy = guaranteeCopyForPlan("side-plan");
  assert.ok(copy);
  assert.match(copy, /first 8 weeks/);
  assert.match(copy, /retest at the end/);
  assert.match(copy, /\$249/);
});

test("guarantee copy — none for the guide or the membership", () => {
  // Guide: free, nothing paid to refund. Membership: no decided
  // guarantee shape (OWED) — do not invent one.
  assert.equal(guaranteeCopyForPlan("guide"), null);
  assert.equal(guaranteeCopyForPlan("membership"), null);
});
