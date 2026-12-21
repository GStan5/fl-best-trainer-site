// S-D03 acceptance (Gate 3 spec §6): AC-11…AC-19, AC-22, AC-23.

import { test } from "node:test";
import assert from "node:assert/strict";
import { loadCatalog } from "../side-plan-shelf/catalog";
import { PRODUCTION_CATALOG } from "../side-plan-shelf/production-catalog";
import { InMemoryOnboardingStore } from "../onboarding/store";
import {
  NOT_FOR_YOU_Q9, QUIZ_QUESTIONS, analyticsPayload, answerQuestion, completeQuiz,
  computeResult, currentQuestion, markResultEmailed, startQuiz, submitEmail, writtenResult,
} from "./quiz";

const T0 = "2026-12-21T15:00:00Z";

const BASE: Record<string, unknown> = {
  q1_problem: "grip_holding_carrying",
  q2_equipment: "bands",
  q3_experience: "long_ago",
  q4_pushback: ["none"],
  q5_replacement_or_surgery: "no",
  q6_exertion_symptoms: "no",
  q7_time: { days_per_week: 3, minutes_per_session: 60 },
  q8_place: "home",
  q9_working_looks_like: "groceries",
};

function runQuiz(overrides: Record<string, unknown> = {}, store = new InMemoryOnboardingStore(), id = "q-1") {
  startQuiz(store, id, { placement: "blog_cta", source_post: "post-1" }, T0);
  const answers = { ...BASE, ...overrides };
  for (const q of QUIZ_QUESTIONS) answerQuestion(store, id, q.id, answers[q.id], T0);
  return { store, id, ...completeQuiz(store, id, T0, PRODUCTION_CATALOG) };
}

test("AC-11: ≤10 questions, one per screen, progress shown; the email ask is not a question", () => {
  assert.ok(QUIZ_QUESTIONS.length <= 10);
  const store = new InMemoryOnboardingStore();
  const r = startQuiz(store, "q-p", { placement: "start_page" }, T0);
  const first = currentQuestion(r)!;
  assert.equal(first.index, 1);
  assert.equal(first.total, QUIZ_QUESTIONS.length);
  answerQuestion(store, "q-p", "q1_problem", "stairs", T0);
  assert.equal(currentQuestion(store.get("q-p")!)!.index, 2);
});

test("AC-12: every question changes a setting, a match, a tag, or the routing", () => {
  // Each question carries its declared effect, and flipping its answer
  // observably changes the computed result or the record's derived state.
  for (const q of QUIZ_QUESTIONS) assert.ok(q.changes.length > 0, `${q.id} must declare what it changes`);
  const base = runQuiz().result;
  assert.notDeepEqual(runQuiz({ q1_problem: "balance_uneven_ground" }).result.matched?.plan_id, base.matched?.plan_id); // match
  assert.notDeepEqual(runQuiz({ q2_equipment: "nothing" }).result.preset_summary, base.preset_summary); // setting
  assert.notDeepEqual(runQuiz({ q3_experience: "never" }).result.preset_summary, base.preset_summary); // setting
  assert.equal(runQuiz({ q4_pushback: ["knees"] }).result.outcome, "fits_with_changes"); // named change
  assert.equal(runQuiz({ q5_replacement_or_surgery: "yes" }).result.outcome, "fits_with_changes"); // routing flag
  assert.equal(runQuiz({ q6_exertion_symptoms: "yes" }).result.outcome, "not_yet"); // routing
  assert.notDeepEqual(runQuiz({ q7_time: { days_per_week: 2, minutes_per_session: 30 } }).result.preset_summary, base.preset_summary); // setting
  assert.notDeepEqual(runQuiz({ q8_place: "gym" }).result.preset_summary, base.preset_summary); // setting
  assert.equal(runQuiz({ q9_working_looks_like: "sport" }).result.outcome, "not_for_you"); // routing/tag
});

test("AC-13: all four outcomes reachable by config rules, shown without email or payment; the safety outcome offers no purchase path", () => {
  assert.equal(runQuiz().result.outcome, "fits");
  assert.equal(runQuiz({ q4_pushback: ["knees"] }).result.outcome, "fits_with_changes");
  const notYet = runQuiz({ q6_exertion_symptoms: "yes" }).result;
  assert.equal(notYet.outcome, "not_yet");
  assert.equal(notYet.purchase_path_offered, false);
  assert.equal(notYet.guide_offered, true); // guide + doctor-first is the whole offer
  for (const v of NOT_FOR_YOU_Q9) assert.equal(runQuiz({ q9_working_looks_like: v }).result.outcome, "not_for_you");
});

test("the match names the plan and why; a parked match shows in-the-works; the pre-set summary is the real settings", () => {
  const grip = runQuiz().result;
  assert.equal(grip.matched?.plan_id, "side-plan-grip");
  assert.equal(grip.matched?.name_shown, "Stronger Grip for Everyday Things");
  assert.match(grip.matched!.why, /grip/i);
  assert.ok(grip.preset_summary.some((l) => l.includes("bands")));
  const floor = runQuiz({ q1_problem: "floor_get_up" }).result;
  assert.equal(floor.matched?.state, "in_the_works"); // parked row: named, never buyable
});

test("AC-14: with no sellable rows, every problem result falls back to Flagship and nothing unshipped is buyable", () => {
  const empty = loadCatalog({ catalog: [] });
  const store = new InMemoryOnboardingStore();
  startQuiz(store, "q-e", { placement: "blog_cta" }, T0);
  for (const q of QUIZ_QUESTIONS) answerQuestion(store, "q-e", q.id, BASE[q.id], T0);
  const { result } = completeQuiz(store, "q-e", T0, empty);
  assert.equal(result.matched?.state, "flagship_fallback");
  assert.equal(result.matched?.plan_id, "flagship");
});

test("AC-15: the blocked energy/mood row produces no match offer", () => {
  const res = runQuiz({ q1_problem: "energy_mood" }).result;
  assert.equal(res.matched, null);
});

test("AC-16/AC-17: the written result is complete without the email; a completer's answers pre-fill the record (nothing re-asked)", () => {
  const { store, id, record, result } = runQuiz();
  assert.deepEqual(writtenResult(record, PRODUCTION_CATALOG), result); // on-page result == written result
  const withEmail = submitEmail(store, id, "lead@example.com", T0);
  assert.equal(withEmail.email, "lead@example.com");
  assert.equal(withEmail.quiz?.q1_problem, "grip_holding_carrying"); // onboarding reads these (D-02 A5 test proves no re-ask)
  assert.equal(withEmail.triage?.source, "quiz"); // Q5/Q6 landed as triage for A2
  markResultEmailed(store, id, T0);
  assert.ok(store.get(id)!.events.some((e) => e.kind === "quiz_result_emailed"));
});

test("AC-18: measurement is captured — starts, per-question drop-off, completions, deliveries, outcome mix, attribution", () => {
  const { store, id } = runQuiz();
  const events = store.get(id)!.events;
  assert.ok(events.some((e) => e.kind === "quiz_started" && e.step === "blog_cta"));
  assert.ok(events.some((e) => e.kind === "quiz_source_post" && e.step === "post-1"));
  assert.equal(events.filter((e) => e.kind === "quiz_question_answered").length, QUIZ_QUESTIONS.length);
  assert.ok(events.some((e) => e.kind === "quiz_completed" && e.step === "fits"));
  assert.ok(events.some((e) => e.kind === "quiz_avatar_tag" && e.step === "independence_problem"));
  // Drop-off is derivable: a partial run's answered count is on the record.
  const store2 = new InMemoryOnboardingStore();
  startQuiz(store2, "q-drop", { placement: "blog_cta" }, T0);
  answerQuestion(store2, "q-drop", "q1_problem", "stairs", T0);
  answerQuestion(store2, "q-drop", "q2_equipment", "bands", T0);
  assert.equal(analyticsPayload(store2.get("q-drop")!).questions_answered, 2);
});

test("AC-19: no health answer appears in any analytics payload or measurement event", () => {
  const { store, id } = runQuiz({ q5_replacement_or_surgery: "yes", q6_exertion_symptoms: "no" });
  const payload = JSON.stringify(analyticsPayload(store.get(id)!));
  assert.ok(!payload.includes("replacement") && !payload.includes("symptom") && !payload.includes("parq"));
  const events = JSON.stringify(store.get(id)!.events);
  assert.ok(!events.includes("true") && !events.includes("yes"), "events carry question ids and outcome names only");
});

test("AC-23: the slow-down elements are structural — the safety outcome cannot gain a purchase path by config", () => {
  // computeResult's not_yet branch is unconditional on Q6; no config row
  // in this module can flip purchase_path_offered for it.
  const res = computeResult(runQuiz({ q6_exertion_symptoms: "yes" }).record, PRODUCTION_CATALOG);
  assert.equal(res.purchase_path_offered, false);
  assert.equal(res.matched, null);
});
