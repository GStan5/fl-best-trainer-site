// S-G3 page seam: record → TriageState translation, and the render
// gate's verdicts on the states the page can actually meet.

import { test } from "node:test";
import assert from "node:assert/strict";
import { InMemoryOnboardingStore } from "../onboarding/store";
import { PARQ_QUESTIONS } from "../onboarding/config";
import { completeA2, createRecord, startOnboarding } from "../onboarding/flow";
import { QUIZ_QUESTIONS, answerQuestion, completeQuiz, startQuiz } from "../quiz/quiz";
import { PRODUCTION_CATALOG } from "../side-plan-shelf/production-catalog";
import { findYourNumberRender } from "./find-your-number";
import { buildTriageState, triageSessionToken } from "./fyn-state";

const T0 = "2026-12-21T15:00:00.000Z";
const NOW = Date.parse("2026-12-21T16:00:00.000Z");
const ALL_NO = Object.fromEntries(PARQ_QUESTIONS.map((q) => [q.id, false]));

function quizRecord(q6: string) {
  const store = new InMemoryOnboardingStore();
  startQuiz(store, "q-1", { placement: "blog_cta" }, T0);
  const answers: Record<string, unknown> = {
    q1_problem: "grip_holding_carrying", q2_equipment: "bands", q3_experience: "never",
    q4_pushback: ["none"], q5_replacement_or_surgery: "no", q6_exertion_symptoms: q6,
    q7_time: { days_per_week: 3, minutes_per_session: 60 }, q8_place: "home",
    q9_working_looks_like: "groceries",
  };
  for (const q of QUIZ_QUESTIONS) answerQuestion(store, "q-1", q.id, answers[q.id], T0);
  completeQuiz(store, "q-1", T0, PRODUCTION_CATALOG);
  return store.get("q-1")!;
}

test("no record → untriaged state, and the gate renders the triage path", () => {
  const s = buildTriageState(null, T0);
  assert.deepEqual(s, { q6_positive: null, q5_positive: false, session_id: null, in_account_screen: null });
  assert.equal(findYourNumberRender(s, "any", NOW).kind, "triage");
});

test("fresh Q6-negative quiz record → the test renders for its own session only", () => {
  const r = quizRecord("no");
  const s = buildTriageState(r, T0);
  assert.equal(s.q6_positive, false);
  assert.equal(s.session_id, triageSessionToken(r));
  assert.equal(findYourNumberRender(s, s.session_id!, NOW).kind, "test");
  // A different (later) session sees stale triage — Q6 is re-asked.
  assert.deepEqual(findYourNumberRender(s, "someone-elses-session", NOW), { kind: "triage", reason: "stale_triage" });
});

test("Q6-positive quiz record → doctor-first, never the test", () => {
  const s = buildTriageState(quizRecord("yes"), T0);
  assert.equal(s.q6_positive, true);
  assert.deepEqual(findYourNumberRender(s, s.session_id!, NOW), { kind: "doctor_first", reason: "q6_positive" });
});

test("a valid in-account screen renders the test without any quiz session", () => {
  const store = new InMemoryOnboardingStore();
  createRecord(store, "m-1", T0);
  startOnboarding(store, "m-1", { door: "trial_start", person_id: "p-1", account_id: "a-1", email: "m@example.com" }, T0);
  completeA2(store, "m-1", { answers: { ...ALL_NO }, waiver_accepted: true }, T0);
  const s = buildTriageState(store.get("m-1")!, T0);
  assert.ok(s.in_account_screen);
  assert.equal(findYourNumberRender(s, "no-quiz-session", NOW).kind, "test");
});

test("a gate-stopped screen never renders the test — it routes to re-screen", () => {
  const store = new InMemoryOnboardingStore();
  createRecord(store, "m-2", T0);
  startOnboarding(store, "m-2", { door: "trial_start", person_id: "p-2", account_id: "a-2", email: "g@example.com" }, T0);
  completeA2(store, "m-2", { answers: { ...ALL_NO, parq2_chest_pain: true }, waiver_accepted: true }, T0);
  const s = buildTriageState(store.get("m-2")!, T0);
  assert.equal(findYourNumberRender(s, "any", NOW).kind, "rescreen_first");
});
