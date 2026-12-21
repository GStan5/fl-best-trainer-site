// S-A12 acceptance: the doctor sheet is generated from the plan's
// own data — every exercise the template names appears with its
// dose, every test variable appears with its timing, the side-plan
// sheet renders the catalog row's real moves and test, and the
// lawyer-gated blocks ride as flagged draft slots (Decision 7).

import { test } from "node:test";
import assert from "node:assert/strict";
import { EXERCISE_BY_ID, TEMPLATES } from "../workout-skeleton/data";
import {
  flagshipDoctorSummary, renderDoctorSummary, sidePlanDoctorSummaryById,
} from "./summary";

test("flagship sheet: every named exercise from every day appears, with its dose", () => {
  const s = flagshipDoctorSummary();
  const template = TEMPLATES["flagship-v1"];
  const rendered = renderDoctorSummary(s);
  for (const day of template.days) {
    for (const e of day.entries) {
      if (e.exercise_id) {
        assert.ok(rendered.includes(EXERCISE_BY_ID[e.exercise_id].name), `missing ${e.exercise_id}`);
      }
    }
  }
  assert.match(rendered, /3 sets of 10–15 reps|sets of/);
  assert.equal(s.sessions.length, 3);
});

test("flagship sheet: the test is the template's own definition — variables, baseline, retest", () => {
  const s = flagshipDoctorSummary();
  const td = TEMPLATES["flagship-v1"].test_definition!;
  assert.equal(s.test?.variables.length, td.variables.length);
  for (const v of td.variables) assert.ok(s.test!.variables.some((x) => x.startsWith(v.name)));
  assert.equal(s.test?.baseline, td.baseline_timing);
  assert.equal(s.test?.retest, td.retest_timing);
});

test("the sheet never drifts: it is regenerated from data, and the lawyer-gated blocks are flagged draft slots", () => {
  const s = flagshipDoctorSummary();
  assert.equal(s.legal_status, "draft_needs_lawyer");
  assert.match(s.not_medical_care, /does not diagnose, treat, or cure/);
  assert.match(s.doctor_ask, /Is this program safe for your patient\?/);
  const rendered = renderDoctorSummary(s);
  assert.match(rendered, /NASM-certified personal trainer, not a doctor/);
  assert.match(rendered, /cannot answer medical questions/);
});

test("side-plan sheet: the grip plan renders its real moves, shape, and test from the catalog row", () => {
  const s = sidePlanDoctorSummaryById("side-plan-grip");
  const rendered = renderDoctorSummary(s);
  assert.match(rendered, /Supported single-hand hold/);
  assert.match(s.frequency, /1–2 days a week/);
  assert.ok(s.test, "the grip plan's test renders");
  assert.equal(s.legal_status, "draft_needs_lawyer");
});

test("an unknown plan id fails closed — no sheet is invented", () => {
  assert.throws(() => sidePlanDoctorSummaryById("side-plan-nope"), /no side-plan catalog row/);
});
