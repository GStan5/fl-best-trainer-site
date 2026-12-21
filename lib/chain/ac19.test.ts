// S-G5 acceptance (with the first-touch build af242f7 now on
// the trunk): AC-19's fence proven against the built chain —
// the quiz's analytics payload carries NO health answer: not
// the Q5/Q6 field names, not their values, not any PAR-Q+
// content. The fence is structural (the payload is built from
// four named non-health fields), and this test scans the
// serialized payload for the health vocabulary so a future
// field addition trips it in the open.

import { test } from "node:test";
import assert from "node:assert/strict";
import { InMemoryOnboardingStore } from "../onboarding/store";
import { QUIZ_QUESTIONS, analyticsPayload, answerQuestion, completeQuiz, startQuiz } from "../quiz/quiz";
import { PRODUCTION_CATALOG } from "../side-plan-shelf/production-catalog";

const T0 = "2026-12-21T15:00:00Z";

const ANSWERS: Record<string, unknown> = {
  q1_problem: "grip_holding_carrying",
  q2_equipment: "bands",
  q3_experience: "long_ago",
  q4_pushback: ["knees"],
  q5_replacement_or_surgery: "yes", // health answer
  q6_exertion_symptoms: "yes", // health answer — the record is FULL of health data
  q7_time: { days_per_week: 3, minutes_per_session: 60 },
  q8_place: "home",
  q9_working_looks_like: "groceries",
};

test("AC-19: the analytics payload from a health-laden record contains no health answer", () => {
  const store = new InMemoryOnboardingStore();
  startQuiz(store, "ac19-1", { placement: "blog_cta" }, T0);
  for (const q of QUIZ_QUESTIONS) answerQuestion(store, "ac19-1", q.id, ANSWERS[q.id], T0);
  completeQuiz(store, "ac19-1", T0, PRODUCTION_CATALOG);
  const record = store.get("ac19-1")!;
  const payload = analyticsPayload(record);
  assert.deepEqual(Object.keys(payload).sort(), ["avatar_tag", "completed", "outcome", "questions_answered"]);
  const serialized = JSON.stringify(payload).toLowerCase();
  for (const token of [
    "q5", "q6", "replacement", "surgery", "symptom", "exertion", "chest", "dizziness",
    "blood_pressure", "bone_joint", "supervised", "parq", "par-q", "health",
  ]) {
    assert.ok(!serialized.includes(token), `analytics payload leaked the health token "${token}" (AC-19)`);
  }
});
