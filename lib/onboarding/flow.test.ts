// S-D02 acceptance (Gate 3 spec §6): AC-1…AC-10, AC-24, AC-25, plus the
// D-family items that live in this build (D-04 guide triage, D-06 Starter
// screening via T11, D-07 screen lifecycle, B-07 referral capture).

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PRODUCTION_CATALOG } from "../side-plan-shelf/production-catalog";
import { ONBOARDING_CONFIG, TRIGGERS, VARIANT_STEPS } from "./config";
import {
  a4Choices, captureReferral, completeA1, completeA2, completeA3, completeA4, completeA5,
  completeA6, completeA6Side, completionStatus, createRecord, recordClearance, recordFollowUpDisposition, recordTriage,
  redeemBankedChoice, resumeStep, startOnboarding,
} from "./flow";
import { screenStatus, trainingLocked } from "./parq";
import { FileOnboardingStore, InMemoryOnboardingStore } from "./store";

const T0 = "2026-12-21T15:00:00Z";
const ALL_NO = {
  parq1_heart_condition: false, parq2_chest_pain: false, parq3_dizziness: false,
  parq4_chronic_condition: false, parq5_medication: false, parq6_bone_joint: false,
  parq7_supervised_only: false,
};

function started(door: string, store = new InMemoryOnboardingStore(), id = "rec-1") {
  createRecord(store, id, T0);
  startOnboarding(store, id, { door, person_id: "p-1", account_id: "a-1", email: "buyer@example.com" }, T0);
  completeA1(store, id, T0);
  return { store, id };
}

function cleared(store: InMemoryOnboardingStore, id: string) {
  return completeA2(store, id, { answers: { ...ALL_NO }, waiver_accepted: true }, T0).record;
}

test("AC-1: each trigger starts its specced variant; a package door always includes A4, program-only never does", () => {
  for (const row of TRIGGERS) {
    const store = new InMemoryOnboardingStore();
    createRecord(store, "r", T0);
    const rec = startOnboarding(store, "r", { door: row.door, person_id: "p", account_id: "a", email: "e@x.com" }, T0);
    assert.equal(rec.variant, row.variant, row.trigger);
    const steps = VARIANT_STEPS[row.variant];
    if (row.door.includes("package") || row.door === "package_list" || row.door === "package_window" || row.door === "package_promo" || row.door === "package_completer") {
      assert.ok(steps.includes("A4"), `${row.trigger} package door must include A4`);
    }
    if (row.door.startsWith("program_only")) assert.ok(!steps.includes("A4"), `${row.trigger} must not include A4`);
  }
});

test("AC-3 + D-07: A2 records all seven answers + waiver + timestamp + expiry; the lifecycle derives", () => {
  const { store, id } = started("package_window");
  const { record, outcome } = completeA2(store, id, { answers: { ...ALL_NO }, waiver_accepted: true }, T0);
  assert.equal(outcome.clearance, "clear");
  assert.equal(Object.keys(record.parq!.answers).length, 7);
  assert.equal(record.parq!.waiver_accepted_at, T0);
  assert.equal(record.parq!.expires_at, "2027-12-21T15:00:00.000Z"); // 12-month validity (D-07 config)
  assert.equal(screenStatus(record, "2027-06-01T00:00:00Z"), "valid");
  assert.equal(screenStatus(record, "2028-01-01T00:00:00Z"), "expired");
  assert.equal(trainingLocked(record, "2028-01-01T00:00:00Z"), true);
});

test("AC-4: the symptom gate stops the flow, locks training, preserves the purchase; clearance resumes at A3", () => {
  const { store, id } = started("package_list");
  const { record, outcome } = completeA2(store, id, { answers: { ...ALL_NO, parq2_chest_pain: true }, waiver_accepted: true }, T0);
  assert.equal(outcome.gate_stopped, true);
  assert.equal(record.parq!.clearance, "gate_stopped");
  assert.deepEqual(completionStatus(record, T0), { state: "incomplete_by_safety", missing: ["A2"] });
  assert.throws(() => completeA6(store, id, T0), /locked/);
  const resumed = recordClearance(store, id, "2026-12-28T15:00:00Z");
  assert.equal(resumed.steps_completed["A2"], "2026-12-28T15:00:00Z");
  assert.equal(completionStatus(resumed, T0).state, "in_progress");
  assert.equal(resumeStep(resumed), "A3");
});

test("AC-3: a quiz/PAR-Q+ disagreement resolves to PAR-Q+ and is recorded (D-04 triage reconciles)", () => {
  const { store, id } = started("package_list");
  recordTriage(store, id, { replacement_or_surgery: false, exertion_symptoms: true, source: "guide" }, T0);
  const { record, outcome } = completeA2(store, id, { answers: { ...ALL_NO }, waiver_accepted: true }, T0);
  assert.equal(outcome.clearance, "clear"); // the screen governs, not the triage flag
  assert.equal(record.parq!.triage_reconciled, true);
  // And the raised-recommendation path: triage surgery flag surfaces the
  // doctor recommendation prominently even on an all-no screen.
  const s2 = started("package_list", new InMemoryOnboardingStore(), "rec-2");
  recordTriage(s2.store, s2.id, { replacement_or_surgery: true, exertion_symptoms: false, source: "quiz" }, T0);
  const o2 = completeA2(s2.store, s2.id, { answers: { ...ALL_NO }, waiver_accepted: true }, T0).outcome;
  assert.equal(o2.doctor_recommendation_raised, true);
});

test("AC-5 + DF-5: A3 books inside the 3-day window or defers to Day 1; an out-of-window pick is refused", () => {
  const { store, id } = started("package_window");
  cleared(store, id);
  const booked = completeA3(store, id, { date: "2026-12-23" }, T0);
  assert.deepEqual(booked.baseline, { date: "2026-12-23", deferred_to_day1: false, test_id: "flagship-v1-baseline" });
  const s2 = started("package_window", new InMemoryOnboardingStore(), "rec-2");
  cleared(s2.store, s2.id);
  assert.throws(() => completeA3(s2.store, s2.id, { date: "2027-01-15" }, T0), /within 3 days/);
  const deferred = completeA3(s2.store, s2.id, { date: null, defer: true }, T0);
  assert.equal(deferred.baseline!.deferred_to_day1, true);
});

test("AC-6/AC-7 + DF-6: A4 grants only sellable plans, match first; a skip banks the choice, redeemable any time", () => {
  const { store, id } = started("package_window");
  cleared(store, id);
  // Stated problem at A4 (no quiz record): grip → its plan is the match.
  const choices = a4Choices(store.get(id)!, PRODUCTION_CATALOG);
  assert.ok(choices.length >= 8);
  const rec = completeA4(store, id, { problem_id: "grip_holding_carrying", plan_id: "side-plan-grip" }, T0, PRODUCTION_CATALOG);
  assert.equal(rec.side_plan_choice?.plan_id, "side-plan-grip");
  assert.equal(rec.side_plan_choice?.match_shown_plan_id, "side-plan-grip");
  assert.equal(rec.side_plan_choice?.source, "package_free_choice");
  // Fail-closed: a parked plan cannot be granted.
  const s2 = started("package_window", new InMemoryOnboardingStore(), "rec-2");
  cleared(s2.store, s2.id);
  assert.throws(() => completeA4(s2.store, s2.id, { plan_id: "side-plan-floor-get-up" }, T0, PRODUCTION_CATALOG), /not sellable/);
  // Skip → banked (DF-6), still completable, redeemable later.
  const banked = completeA4(s2.store, s2.id, { skip: true }, T0, PRODUCTION_CATALOG);
  assert.equal(banked.free_plan_banked, true);
  assert.ok("A4" in banked.steps_completed);
  const redeemed = redeemBankedChoice(s2.store, s2.id, "side-plan-balance", "2027-06-01T00:00:00Z", PRODUCTION_CATALOG);
  assert.equal(redeemed.side_plan_choice?.plan_id, "side-plan-balance");
  assert.equal(redeemed.free_plan_banked, false);
});

test("AC-7: a matched-but-parked plan shows as in-the-works and cannot be picked; the blocked row never appears", () => {
  const { store, id } = started("package_window");
  const rec = store.get(id)!;
  rec.stated_problems = ["floor_get_up"];
  store.put(rec);
  const choices = a4Choices(store.get(id)!, PRODUCTION_CATALOG);
  const floor = choices.find((c) => c.plan_id === "side-plan-floor-get-up");
  assert.equal(floor?.state, "in_the_works");
  assert.equal(floor?.is_match, true);
  assert.ok(!choices.some((c) => c.plan_id === "side-plan-energy-mood"));
});

test("AC-2/AC-8/AC-9: the full walk completes; A5 reads the quiz answer instead of re-asking; A6 renders the stored record's week", () => {
  const store = new InMemoryOnboardingStore();
  createRecord(store, "rec-q", T0);
  const lead = store.get("rec-q")!;
  lead.quiz = { q1_problem: "grip_holding_carrying", q2_equipment: "bands", q3_experience: "long_ago", q7_time: { days_per_week: 3, minutes_per_session: 30 } };
  store.put(lead);
  startOnboarding(store, "rec-q", { door: "package_window", person_id: "p-9", account_id: "a-9", email: "q@x.com" }, T0);
  completeA1(store, "rec-q", T0);
  cleared(store, "rec-q");
  completeA3(store, "rec-q", { date: null, defer: true }, T0);
  completeA4(store, "rec-q", { plan_id: "side-plan-grip" }, T0, PRODUCTION_CATALOG);
  const a5 = completeA5(store, "rec-q", null, T0); // null input: the quiz answer is used, not re-asked
  assert.equal(a5.equipment?.option_id, "bands");
  assert.equal(a5.level_seed, 2);
  const done = completeA6(store, "rec-q", T0);
  assert.equal(done.first_week?.duration_minutes, 30); // Q7's 30-minute default carried through
  assert.equal(done.first_week?.days.length, 3);
  // Equipment-first, honestly: a bands-only member's push day currently
  // blocks on the shoulder press — a recorded GAP in the §4.1 draft table
  // (fallbacks.test.ts pins the set) — and the week records that block by
  // name rather than inventing a substitute. Gavin's A4 correction
  // sitting closes it.
  const push = done.first_week!.days.find((d) => d.day_key === "push")!;
  assert.match(push.blocked ?? "", /Seated Dumbbell Shoulder Press/);
  assert.equal(completionStatus(done, T0).state, "complete");

  // The same walk with a home setup renders the full native week.
  const store2 = new InMemoryOnboardingStore();
  createRecord(store2, "rec-h", T0);
  const lead2 = store2.get("rec-h")!;
  lead2.quiz = { q1_problem: "grip_holding_carrying", q2_equipment: "home_setup", q3_experience: "never", q7_time: { days_per_week: 3, minutes_per_session: 60 } };
  store2.put(lead2);
  startOnboarding(store2, "rec-h", { door: "package_window", person_id: "p-10", account_id: "a-10", email: "h@x.com" }, T0);
  completeA1(store2, "rec-h", T0);
  cleared(store2, "rec-h");
  completeA3(store2, "rec-h", { date: null, defer: true }, T0);
  completeA4(store2, "rec-h", { plan_id: "side-plan-grip" }, T0, PRODUCTION_CATALOG);
  completeA5(store2, "rec-h", null, T0);
  const done2 = completeA6(store2, "rec-h", T0);
  const push2 = done2.first_week!.days.find((d) => d.day_key === "push")!;
  assert.equal(push2.blocked, null);
  assert.ok(push2.entries.some((e) => e.exercise_id === "dumbbell-floor-press"));
  assert.equal(done2.first_week?.duration_minutes, 60);
});

test("AC-2 (T5): a trial finisher's purchase adds ONLY the missing steps — screen, baseline, equipment stand", () => {
  const store = new InMemoryOnboardingStore();
  createRecord(store, "rec-t", T0);
  startOnboarding(store, "rec-t", { door: "trial_start", person_id: "p-t", account_id: "a-t", email: "t@x.com" }, T0);
  completeA1(store, "rec-t", T0);
  cleared(store, "rec-t");
  completeA3(store, "rec-t", { date: "2026-12-22" }, T0);
  completeA5(store, "rec-t", { option_id: "dumbbells", place: "home" }, T0);
  completeA6(store, "rec-t", T0);
  assert.equal(completionStatus(store.get("rec-t")!, T0).state, "complete");
  // The purchase lands (T5): variant grows to full_with_side_plan; only A4 is missing.
  startOnboarding(store, "rec-t", { door: "trial_finisher_window_package", person_id: "p-t", account_id: "a-t", email: "t@x.com" }, "2027-01-20T15:00:00Z");
  const after = store.get("rec-t")!;
  assert.equal(after.variant, "full_with_side_plan");
  assert.deepEqual(completionStatus(after, T0).missing, ["A4"]);
  assert.equal(after.parq!.taken_at, T0); // the screen was NOT re-taken
  assert.equal(after.baseline!.date, "2026-12-22"); // the baseline stands
});

test("AC-10: interrupt and resume from a different store instance lands on the first incomplete step, answers intact", () => {
  const root = mkdtempSync(join(tmpdir(), "onboarding-"));
  const storeA = new FileOnboardingStore(root);
  createRecord(storeA, "rec-r", T0);
  startOnboarding(storeA, "rec-r", { door: "package_list", person_id: "p-r", account_id: "a-r", email: "r@x.com" }, T0);
  completeA1(storeA, "rec-r", T0);
  completeA2(storeA, "rec-r", { answers: { ...ALL_NO }, waiver_accepted: true }, T0);
  // A "different device": a fresh store over the same files.
  const storeB = new FileOnboardingStore(root);
  const resumed = storeB.get("rec-r")!;
  assert.equal(resumeStep(resumed), "A3");
  assert.equal(resumed.parq!.clearance, "clear");
  assert.equal(resumed.steps_completed["A1"], T0);
});

test("T8 side-plan variant: account → screen → the plan's own baseline → its week on its schedule; no Flagship steps", () => {
  const store = new InMemoryOnboardingStore();
  createRecord(store, "rec-s", T0);
  const rec = startOnboarding(store, "rec-s", { door: "side_plan_purchase", person_id: "p-s", account_id: "a-s", email: "s@x.com" }, T0);
  assert.deepEqual(VARIANT_STEPS[rec.variant!], ["A1", "A2", "A3_side", "A6_side"]);
  completeA1(store, "rec-s", T0);
  cleared(store, "rec-s");
  completeA3(store, "rec-s", { date: "2026-12-22", test_id: "side-plan-grip-baseline" }, T0);
  const done = completeA6Side(store, "rec-s", { plan_id: "side-plan-grip", schedule: "off-day" }, T0, PRODUCTION_CATALOG);
  assert.equal(done.first_week?.side_plan_schedule, "off-day");
  assert.ok(done.first_week!.days[0].entries.some((e) => e.exercise_id === "supported-single-hand-hold"));
  assert.equal(completionStatus(done, T0).state, "complete");
  assert.throws(() => completeA6Side(store, "rec-s", { plan_id: "side-plan-grip", schedule: "daily" }, T0, PRODUCTION_CATALOG), /not one of/);
});

test("T9 light + T11 starter (D-06): membership runs A1/A2/A5 only; a Starter purchase gets the same screen inside this build", () => {
  const { store, id } = started("membership_start");
  assert.deepEqual(VARIANT_STEPS[store.get(id)!.variant!], ["A1", "A2", "A5"]);
  const s2 = started("starter_purchase", new InMemoryOnboardingStore(), "rec-11");
  assert.equal(s2.store.get(s2.id)!.trigger, "T11");
  const { outcome } = completeA2(s2.store, s2.id, { answers: { ...ALL_NO, parq6_bone_joint: true }, waiver_accepted: true }, T0);
  assert.equal(outcome.clearance, "clear_doctor_recommended"); // the same screen, the same rules
});

test("B-07: referral capture writes onto the record at A1", () => {
  const { store, id } = started("package_list");
  const rec = captureReferral(store, id, "friend:maya", T0);
  assert.deepEqual(rec.referral, { source: "friend:maya", captured_at: T0 });
});

test("AC-24/AC-25: the problem list is config — a test row changes validation with zero code change; one problem maps to one plan", () => {
  const ids = ONBOARDING_CONFIG.problems.map((p) => p.problem_id);
  assert.equal(new Set(ids).size, ids.length);
  const planIds = ONBOARDING_CONFIG.problems.filter((p) => p.matched_plan_id).map((p) => p.matched_plan_id);
  assert.equal(new Set(planIds).size, planIds.length, "no two problems share a plan, no problem maps twice");
  // A synthetic row appended to the config is accepted by A4's validation.
  ONBOARDING_CONFIG.problems.push({
    problem_id: "test_problem_x", quiz_option: "A test problem.", statement: "test",
    matched_plan_id: null, plan_name_shown: null, fallback: "flagship", blocked_by_rule: false,
  });
  try {
    const { store, id } = started("package_window");
    cleared(store, id);
    const rec = completeA4(store, id, { problem_id: "test_problem_x", skip: true }, T0, PRODUCTION_CATALOG);
    assert.ok(rec.stated_problems.includes("test_problem_x"));
  } finally {
    ONBOARDING_CONFIG.problems.pop();
  }
  // And an unregistered problem is refused.
  const s2 = started("package_window", new InMemoryOnboardingStore(), "rec-x");
  cleared(s2.store, s2.id);
  assert.throws(() => completeA4(s2.store, s2.id, { problem_id: "not_a_problem", skip: true }, T0, PRODUCTION_CATALOG), /unknown problem/);
});

// ——— S-D07 remainders (i) + (ii): follow-up disposition, and
// restrictions reaching the screening the engine reads ———

test("S-D07(i): a non-symptom YES opens a follow-up state with its categories, tracked to a disposition", () => {
  const store = new InMemoryOnboardingStore();
  const { id } = started("package_window", store);
  const { record, outcome } = completeA2(store, id, {
    answers: { ...ALL_NO, parq6_bone_joint: true, parq1_heart_condition: true }, waiver_accepted: true,
  }, T0);
  assert.equal(outcome.clearance, "clear_doctor_recommended");
  const fu = record.parq!.follow_up!;
  assert.equal(fu.state, "open");
  assert.deepEqual(fu.categories, ["parq1_heart_condition", "parq6_bone_joint"]);
  assert.equal(fu.disposition, null);

  const disposed = recordFollowUpDisposition(store, id, {
    disposition: "cleared_with_limits", restrictions: ["bone_joint"],
  }, "2027-01-05T10:00:00Z");
  assert.equal(disposed.parq!.follow_up!.state, "disposed");
  assert.equal(disposed.parq!.follow_up!.disposition, "cleared_with_limits");
  assert.deepEqual(disposed.parq!.follow_up!.restrictions, ["bone_joint"]);
  assert.deepEqual(disposed.clearance_restrictions, ["bone_joint"]);
  assert.throws(
    () => recordFollowUpDisposition(store, id, { disposition: "member_confirmed_discussion" }, "2027-01-06T10:00:00Z"),
    /already has its disposition/,
  );
});

test("S-D07(i): an all-NO screen opens no follow-up; a gate stop opens none either", () => {
  const store = new InMemoryOnboardingStore();
  const a = started("package_window", store, "rec-a");
  assert.equal(completeA2(store, a.id, { answers: { ...ALL_NO }, waiver_accepted: true }, T0).record.parq!.follow_up, null);
  const b = started("package_window", store, "rec-b");
  assert.equal(completeA2(store, b.id, { answers: { ...ALL_NO, parq2_chest_pain: true }, waiver_accepted: true }, T0).record.parq!.follow_up, null);
});

test("S-D07(ii): recordClearance carries its restriction set onto the record", () => {
  const store = new InMemoryOnboardingStore();
  const { id } = started("package_window", store);
  completeA2(store, id, { answers: { ...ALL_NO, parq2_chest_pain: true }, waiver_accepted: true }, T0);
  const cleared = recordClearance(store, id, "2026-12-28T15:00:00Z", ["chest_pain"]);
  assert.deepEqual(cleared.clearance_restrictions, ["chest_pain"]);
});
