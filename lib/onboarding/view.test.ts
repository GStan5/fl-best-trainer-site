// The get-started page's view builder: the surface renders the
// engine's state, so the view must track the record step by step.

import { test } from "node:test";
import assert from "node:assert/strict";
import { PRODUCTION_CATALOG } from "../side-plan-shelf/production-catalog";
import { PARQ_QUESTIONS } from "./config";
import {
  completeA1, completeA2, completeA3, completeA4, completeA5, completeA6, createRecord, startOnboarding,
} from "./flow";
import { InMemoryOnboardingStore } from "./store";
import { a4ChoicesForProblem, buildOnboardingView } from "./view";

const T0 = "2026-12-21T15:00:00.000Z";
const ALL_NO = Object.fromEntries(PARQ_QUESTIONS.map((q) => [q.id, false]));

function started() {
  const store = new InMemoryOnboardingStore();
  createRecord(store, "rec-1", T0);
  startOnboarding(store, "rec-1", { door: "package_window", person_id: "p-1", account_id: "a-1", email: "buyer@example.com" }, T0);
  return store;
}

test("view: a fresh package record starts at A1 with the full step list", () => {
  const v = buildOnboardingView(started().get("rec-1")!, PRODUCTION_CATALOG, T0);
  assert.equal(v.variant, "full_with_side_plan");
  assert.deepEqual(v.steps, ["A1", "A2", "A3", "A4", "A5", "A6"]);
  assert.equal(v.status, "in_progress");
  assert.equal(v.resume_step, "A1");
  assert.equal(v.screen_status, "none");
  assert.equal(v.first_week, null);
});

test("view: the resume point walks the steps and A4 shows the quiz match first", () => {
  const store = started();
  completeA1(store, "rec-1", T0);
  completeA2(store, "rec-1", { answers: { ...ALL_NO }, waiver_accepted: true }, T0);
  let v = buildOnboardingView(store.get("rec-1")!, PRODUCTION_CATALOG, T0);
  assert.equal(v.resume_step, "A3");
  assert.equal(v.screen_status, "valid");
  completeA3(store, "rec-1", { date: null, defer: true }, T0);
  v = buildOnboardingView(store.get("rec-1")!, PRODUCTION_CATALOG, T0);
  assert.equal(v.resume_step, "A4");
  assert.equal(v.baseline?.deferred_to_day1, true);
  const choices = a4ChoicesForProblem(store.get("rec-1")!, PRODUCTION_CATALOG, "grip_holding_carrying");
  assert.equal(choices[0]?.plan_id, "side-plan-grip");
  assert.equal(choices[0]?.is_match, true);
  completeA4(store, "rec-1", { plan_id: "side-plan-grip", problem_id: "grip_holding_carrying" }, T0, PRODUCTION_CATALOG);
  completeA5(store, "rec-1", { option_id: "bands" }, T0);
  completeA6(store, "rec-1", T0);
  v = buildOnboardingView(store.get("rec-1")!, PRODUCTION_CATALOG, T0);
  assert.equal(v.status, "complete");
  assert.equal(v.resume_step, null);
  assert.equal(v.side_plan_choice?.plan_id, "side-plan-grip");
  assert.match(v.equipment_shown_back ?? "", /bands/);
  assert.equal(v.first_week?.days.length, 3);
});

test("view: a gate-stopped screen reads incomplete-by-safety, and PAR-Q+ answers never reach the view", () => {
  const store = started();
  completeA1(store, "rec-1", T0);
  completeA2(store, "rec-1", { answers: { ...ALL_NO, parq3_dizziness: true }, waiver_accepted: true }, T0);
  const v = buildOnboardingView(store.get("rec-1")!, PRODUCTION_CATALOG, T0);
  assert.equal(v.status, "incomplete_by_safety");
  assert.equal(v.screen_status, "gate_stopped");
  assert.equal(v.clearance, "gate_stopped");
  assert.ok(!JSON.stringify(v).includes("parq3_dizziness"), "health answers must not ride the view");
});
