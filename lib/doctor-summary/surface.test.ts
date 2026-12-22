// S-A12 surface: the summary exists exactly for the two doctor
// paths, names the member's own plan, and the restriction
// vocabulary refuses what it cannot honour.

import assert from "node:assert/strict";
import test from "node:test";
import { emptyRecord, type AnswerRecord } from "../onboarding/types";
import { doctorSummaryForRecord, validRestrictions } from "./surface";

const AT = "2026-12-21T15:00:00.000Z";

function recordWith(clearance: "clear" | "clear_doctor_recommended" | "gate_stopped"): AnswerRecord {
  const r = emptyRecord("rec-1", AT);
  r.parq = {
    answers: {}, waiver_accepted_at: AT, taken_at: AT, clearance,
    expires_at: "2027-12-21T15:00:00.000Z", triage_reconciled: false, follow_up: null,
  };
  return r;
}

test("an all-NO screen has no doctor summary — no surface can offer one", () => {
  assert.equal(doctorSummaryForRecord(recordWith("clear")), null);
  assert.equal(doctorSummaryForRecord(emptyRecord("rec-2", AT)), null);
});

test("the gate path gets the Flagship sheet, rendered for download", () => {
  const s = doctorSummaryForRecord(recordWith("gate_stopped"));
  assert.ok(s);
  assert.equal(s.path, "gate");
  assert.match(s.text, /Flagship/);
  assert.equal(s.legal_status, "draft_needs_lawyer");
});

test("the recommendation path gets its sheet as the follow_up path", () => {
  const s = doctorSummaryForRecord(recordWith("clear_doctor_recommended"));
  assert.ok(s);
  assert.equal(s.path, "follow_up");
});

test("a member holding a side plan gets that plan's sheet, not Flagship's", () => {
  const r = recordWith("gate_stopped");
  r.side_plan_choice = {
    plan_id: "side-plan-grip", source: "package_free_choice",
    granted_at: AT, match_shown_plan_id: null,
  };
  const s = doctorSummaryForRecord(r);
  assert.ok(s);
  assert.match(s.plan_name, /Grip/);
});

test("restrictions validate against the flag vocabulary — unknown limits are refused, never dropped silently", () => {
  assert.deepEqual(validRestrictions(undefined), []);
  assert.deepEqual(validRestrictions(["bone_joint", "chest_pain", "bone_joint"]), ["bone_joint", "chest_pain"]);
  assert.throws(() => validRestrictions(["no_such_flag"]), /not a restriction this program can record/);
  assert.throws(() => validRestrictions("bone_joint"), /must be a list/);
});
