// The onboarding flow engine (Gate 3 spec §2): one record, per-record
// steps — a step with a valid stored answer is never re-asked, across
// purchases, devices, and the trial→purchase transition (AC-2). Every
// step auto-saves on completion (§2.6); there is no Save button and no
// step loses a previous step's answers.

import { canSell, shelfState } from "../side-plan-shelf/engine";
import type { ShelfCatalog, ShelfPlanRow } from "../side-plan-shelf/types";
import { FLAGSHIP_TEMPLATE, TEMPLATES } from "../workout-skeleton/data";
import { renderDay } from "../workout-skeleton/engine";
import type { MemberState } from "../workout-skeleton/types";
import {
  EQUIPMENT_OPTIONS, LEVEL_SEED, ONBOARDING_CONFIG, TRIGGERS, VARIANT_STEPS,
} from "./config";
import { addMonthsISO, evaluateParq, recommendationCategoriesFor, screeningFor, trainingLocked } from "./parq";
import { problemById } from "./problems";
import type { OnboardingStore } from "./store";
import { emptyRecord, type AnswerRecord } from "./types";

function touch(store: OnboardingStore, r: AnswerRecord, kind: string, step: string | null, at: string): AnswerRecord {
  r.updated_at = at;
  r.events.push({ kind, step, at });
  store.put(r);
  return r;
}

function mustGet(store: OnboardingStore, recordId: string): AnswerRecord {
  const r = store.get(recordId);
  if (!r) throw new Error(`onboarding: no record ${recordId}`);
  return r;
}

export function createRecord(store: OnboardingStore, recordId: string, at: string): AnswerRecord {
  const r = emptyRecord(recordId, at);
  store.put(r);
  return r;
}

/** D-04: the guide's own screening writes the two triage flags onto the
 *  same record (the quiz writes the same shape from Q5/Q6). Triage only —
 *  it never clears anyone (§1.2). */
export function recordTriage(
  store: OnboardingStore, recordId: string,
  triage: { replacement_or_surgery: boolean; exertion_symptoms: boolean; source: string },
  at: string,
): AnswerRecord {
  const r = mustGet(store, recordId);
  r.triage = triage;
  return touch(store, r, "triage_recorded", null, at);
}

/** Start (or extend) onboarding for a door. Per-record rule: an existing
 *  variant's completed steps stand; a new door adds only its missing
 *  steps (T5 adds A4 alone — §2.4). */
export function startOnboarding(
  store: OnboardingStore, recordId: string,
  input: { door: string; person_id: string; account_id: string; email: string },
  at: string,
): AnswerRecord {
  const row = TRIGGERS.find((t) => t.door === input.door);
  if (!row) throw new Error(`onboarding: unknown door ${input.door}`);
  const r = mustGet(store, recordId);
  r.person_id = input.person_id;
  r.account_id = input.account_id;
  r.email = input.email;
  r.stage = "member";
  // A fuller variant replaces a lighter one; a completed step is never
  // unwound. full_with_side_plan ⊃ full ⊃ light in step coverage.
  const coverage = (v: string | null) => (v ? VARIANT_STEPS[v as keyof typeof VARIANT_STEPS].length : 0);
  if (coverage(row.variant) >= coverage(r.variant)) {
    r.variant = row.variant;
    r.trigger = row.trigger;
  }
  return touch(store, r, "onboarding_started", null, at);
}

/** A1 — account setup/confirmation: access verified, entitlement view
 *  rendered from the purchase record (the surface reads the purchase
 *  system; this step records that access was confirmed). */
export function completeA1(store: OnboardingStore, recordId: string, at: string): AnswerRecord {
  const r = mustGet(store, recordId);
  if (!r.account_id) throw new Error("onboarding: A1 requires an account (startOnboarding first)");
  r.steps_completed["A1"] = at;
  return touch(store, r, "step_completed", "A1", at);
}

/** B-07 — referral capture inside onboarding: who sent you, asked at A1
 *  where the thought is live; stored on the record for attribution. */
export function captureReferral(store: OnboardingStore, recordId: string, source: string, at: string): AnswerRecord {
  const r = mustGet(store, recordId);
  r.referral = { source, captured_at: at };
  return touch(store, r, "referral_captured", "A1", at);
}

export interface A2Outcome {
  clearance: import("./types").ClearanceState;
  doctor_recommendation_raised: boolean;
  gate_stopped: boolean;
}

/** A2 — the PAR-Q+ screen of record: all seven answers + waiver +
 *  timestamp; quiz/guide triage reconciles TO the screen (AC-3). */
export function completeA2(
  store: OnboardingStore, recordId: string,
  input: { answers: Record<string, boolean>; waiver_accepted: boolean },
  at: string,
): { record: AnswerRecord; outcome: A2Outcome } {
  const r = mustGet(store, recordId);
  if (!input.waiver_accepted) throw new Error("onboarding: A2 requires the one-tap waiver acceptance");
  const clearance = evaluateParq(input.answers);
  // Reconciliation: triage said symptoms (Q6/guide) but the screen's gate
  // answers are all no (or the reverse) — the screen governs, and the
  // disagreement is recorded, never silently merged.
  let reconciled = false;
  if (r.triage) {
    const screenGate = clearance === "gate_stopped";
    if (r.triage.exertion_symptoms !== screenGate) reconciled = true;
  }
  r.parq = {
    answers: { ...input.answers },
    waiver_accepted_at: at,
    taken_at: at,
    clearance,
    expires_at: addMonthsISO(at, ONBOARDING_CONFIG.screen_valid_months),
    triage_reconciled: reconciled,
    // S-D07 remainder (i): a non-symptom YES opens the follow-up
    // state on the record — tracked to a disposition, not flattened
    // into the outcome label. A re-screen replaces it wholesale.
    follow_up: clearance === "clear_doctor_recommended"
      ? {
          state: "open",
          categories: recommendationCategoriesFor(input.answers),
          disposition: null, restrictions: [], opened_at: at, disposed_at: null,
        }
      : null,
  };
  r.clearance_restrictions = [];
  if (clearance !== "gate_stopped") r.steps_completed["A2"] = at;
  const outcome: A2Outcome = {
    clearance,
    // Raised by a recommendation YES on the screen, or by the triage
    // surgery/replacement flag the spec says to surface prominently.
    doctor_recommendation_raised: clearance === "clear_doctor_recommended" || r.triage?.replacement_or_surgery === true,
    gate_stopped: clearance === "gate_stopped",
  };
  touch(store, r, clearance === "gate_stopped" ? "screen_gate_stopped" : "step_completed", "A2", at);
  return { record: r, outcome };
}

/** The doctor-first path ends here: clearance recorded, the gate lifts,
 *  onboarding resumes at A3 (§2.3). The purchase was never cancelled.
 *  S-D07 remainder (ii): the clearance may carry a restriction set
 *  (screening-flag vocabulary) — those flags stay uncleared, so a
 *  recorded limit reaches eligibility(); no set = cleared clean. */
export function recordClearance(
  store: OnboardingStore, recordId: string, at: string, restrictions: string[] = [],
): AnswerRecord {
  const r = mustGet(store, recordId);
  if (!r.parq || r.parq.clearance !== "gate_stopped") throw new Error("onboarding: no gate to clear");
  r.clearance_recorded_at = at;
  r.clearance_restrictions = [...restrictions];
  r.steps_completed["A2"] = at;
  return touch(store, r, "clearance_recorded", "A2", at);
}

/** S-D07 remainder (i): record the follow-up's disposition. The
 *  cleared_with_limits disposition is the A-12 return path — its
 *  restriction set lands on the record and binds in eligibility()
 *  from here on. A disposed follow-up cannot be re-disposed; a new
 *  screen opens a new follow-up. */
export function recordFollowUpDisposition(
  store: OnboardingStore, recordId: string,
  input: { disposition: "cleared_with_limits" | "member_confirmed_discussion"; restrictions?: string[] },
  at: string,
): AnswerRecord {
  const r = mustGet(store, recordId);
  const fu = r.parq?.follow_up;
  if (!r.parq || !fu) throw new Error("onboarding: no follow-up is open on this record");
  if (fu.state === "disposed") throw new Error("onboarding: this follow-up already has its disposition");
  const restrictions = input.disposition === "cleared_with_limits" ? [...(input.restrictions ?? [])] : [];
  fu.state = "disposed";
  fu.disposition = input.disposition;
  fu.restrictions = restrictions;
  fu.disposed_at = at;
  r.clearance_restrictions = restrictions;
  return touch(store, r, "follow_up_disposed", "A2", at);
}

function onboardingStart(r: AnswerRecord): string {
  return r.events.find((e) => e.kind === "onboarding_started")?.at ?? r.created_at;
}

/** A3 — baseline scheduling (DF-5): pick a day inside the window, or
 *  defer to Day 1 of the first week. */
export function completeA3(
  store: OnboardingStore, recordId: string,
  input: { date: string | null; defer?: boolean; test_id?: string },
  at: string,
): AnswerRecord {
  const r = mustGet(store, recordId);
  const step = r.variant === "side_plan" ? "A3_side" : "A3";
  const testId = input.test_id ?? "flagship-v1-baseline";
  if (input.defer || !input.date) {
    r.baseline = { date: null, deferred_to_day1: true, test_id: testId };
  } else {
    const start = new Date(onboardingStart(r)).getTime();
    const pick = new Date(`${input.date}T00:00:00Z`).getTime();
    const max = start + ONBOARDING_CONFIG.baseline_pick_window_days * 86400000;
    if (pick < start || pick > max) {
      throw new Error(`onboarding: baseline day must fall within ${ONBOARDING_CONFIG.baseline_pick_window_days} days of purchase (DF-5), or defer to Day 1`);
    }
    r.baseline = { date: input.date, deferred_to_day1: false, test_id: testId };
  }
  r.steps_completed[step] = at;
  return touch(store, r, "step_completed", step, at);
}

export interface A4Choice {
  plan_id: string;
  name_shown: string;
  state: "pickable" | "in_the_works";
  is_match: boolean;
}

/** A4's pick list, computed from the §5 data (AC-7): the stated problem's
 *  match first, the full sellable shelf below; a matched-but-unshipped
 *  plan shows as "in the works" (parked state) and cannot be picked; the
 *  blocked row never appears. */
export function a4Choices(r: AnswerRecord, catalog: ShelfCatalog): A4Choice[] {
  const stated = r.stated_problems[0] ?? r.quiz?.q1_problem ?? null;
  const matchRow = stated ? problemById(ONBOARDING_CONFIG.problems, stated) : null;
  const choices: A4Choice[] = [];
  const seen = new Set<string>();
  if (matchRow?.matched_plan_id && !matchRow.blocked_by_rule) {
    const shelfRow = catalog.byId.get(matchRow.matched_plan_id);
    if (shelfRow) {
      const state = shelfState(shelfRow);
      if (state === "available") choices.push({ plan_id: shelfRow.id, name_shown: matchRow.plan_name_shown ?? shelfRow.name ?? shelfRow.working_name, state: "pickable", is_match: true });
      else if (state === "parked") choices.push({ plan_id: shelfRow.id, name_shown: matchRow.plan_name_shown ?? shelfRow.name ?? shelfRow.working_name, state: "in_the_works", is_match: true });
      seen.add(shelfRow.id);
    }
  }
  for (const row of catalog.rows) {
    if (seen.has(row.id) || shelfState(row) !== "available") continue;
    choices.push({ plan_id: row.id, name_shown: row.name ?? row.working_name, state: "pickable", is_match: false });
  }
  return choices;
}

/** A4 — the free side-plan choice (package doors). Fail-closed: only a
 *  sellable shelf row can be granted (AC-6). A skip banks the choice —
 *  pickable any time, never expiring (DF-6). */
export function completeA4(
  store: OnboardingStore, recordId: string,
  input: { plan_id?: string; problem_id?: string; skip?: boolean },
  at: string, catalog: ShelfCatalog,
): AnswerRecord {
  const r = mustGet(store, recordId);
  if (input.problem_id) {
    if (!problemById(ONBOARDING_CONFIG.problems, input.problem_id)) {
      throw new Error(`onboarding: unknown problem ${input.problem_id} (AC-24: problems are config rows)`);
    }
    if (!r.stated_problems.includes(input.problem_id)) r.stated_problems.push(input.problem_id);
  }
  if (input.skip) {
    r.free_plan_banked = true;
    if (!r.steps_skipped.includes("A4")) r.steps_skipped.push("A4");
    r.steps_completed["A4"] = at; // banked counts as complete (§2.3)
    return touch(store, r, "step_skipped_banked", "A4", at);
  }
  if (!input.plan_id) throw new Error("onboarding: A4 requires a plan_id or skip");
  const shelfRow: ShelfPlanRow | undefined = catalog.byId.get(input.plan_id);
  if (!shelfRow || !canSell(shelfRow)) {
    throw new Error(`onboarding: plan ${input.plan_id} is not sellable — a free choice can only grant a sellable plan (fail-closed)`);
  }
  const matchRow = (r.stated_problems[0] ? problemById(ONBOARDING_CONFIG.problems, r.stated_problems[0]) : null)
    ?? (r.quiz?.q1_problem ? problemById(ONBOARDING_CONFIG.problems, r.quiz.q1_problem) : null);
  r.side_plan_choice = {
    plan_id: input.plan_id,
    source: "package_free_choice",
    granted_at: at,
    match_shown_plan_id: matchRow?.matched_plan_id ?? null,
  };
  r.free_plan_banked = false;
  r.steps_completed["A4"] = at;
  return touch(store, r, "step_completed", "A4", at);
}

/** Picking the banked free plan later, from the account home (DF-6):
 *  same fail-closed grant, any time, no expiry. */
export function redeemBankedChoice(
  store: OnboardingStore, recordId: string, planId: string, at: string, catalog: ShelfCatalog,
): AnswerRecord {
  const r = mustGet(store, recordId);
  if (!r.free_plan_banked) throw new Error("onboarding: no banked free side-plan choice on this record");
  return completeA4(store, recordId, { plan_id: planId }, at, catalog);
}

/** A5 — equipment profile. An answer already on the record (from the
 *  quiz) is used, never re-asked (AC-2/AC-17); an explicit answer wins. */
export function completeA5(
  store: OnboardingStore, recordId: string,
  input: { option_id?: string; place?: string } | null,
  at: string,
): AnswerRecord {
  const r = mustGet(store, recordId);
  const optionId = input?.option_id ?? r.quiz?.q2_equipment ?? null;
  if (!optionId) throw new Error("onboarding: A5 needs an equipment answer (none on the record)");
  const option = EQUIPMENT_OPTIONS.find((o) => o.id === optionId);
  if (!option) throw new Error(`onboarding: unknown equipment option ${optionId}`);
  r.equipment = { option_id: option.id, equipment: [...option.equipment], place: input?.place ?? r.quiz?.q8_place ?? "home" };
  if (r.level_seed === null && r.quiz?.q3_experience) r.level_seed = LEVEL_SEED[r.quiz.q3_experience] ?? null;
  if (r.level_seed === null) r.level_seed = 1;
  r.steps_completed["A5"] = at;
  return touch(store, r, "step_completed", "A5", at);
}

function memberStateFor(r: AnswerRecord, atISO: string): MemberState {
  const clearance = r.parq?.clearance;
  const minutes = r.quiz?.q7_time?.minutes_per_session;
  return {
    id: r.account_id ?? r.record_id,
    label: "onboarding first week",
    profile: {
      level: r.level_seed ?? 1,
      reported_problems: [...r.stated_problems],
      flagged_joints: [...(r.quiz?.q4_pushback ?? [])],
      support_level: "within_reach",
      equipment: [...(r.equipment?.equipment ?? [])],
      timezone: "America/New_York",
      date_of_birth: null,
      goals: [],
    },
    screening: {
      status: clearance === "clear_doctor_recommended" ? "cleared" : "passed",
      // S-D07 remainder (ii): real flags through — the screen's
      // raised flags and what clearance has cleared, derived from
      // the record (screeningFor), never hard-coded empty again.
      ...screeningFor(r),
    },
    subscription: null,
    entitlements: [{
      plan_ref: "flagship-v1",
      source: r.variant === "trial" ? "trial" : "purchase",
      owned_forever: r.variant !== "trial",
      status: "active", price_paid: null,
    }],
    flagship_duration_setting: minutes === undefined ? 60 : minutes >= 45 ? 60 : 30,
    programs: { "flagship-v1": { rest_preference: 1.0 } },
    unlock_choices: [], sessions: [], pain_events: [],
    week_index: 1, slot_state: {}, rotated_out: {},
  } as MemberState;
}

/** A6 — the first week, generated from the stored record (§2.2): the
 *  skeleton renders the three days equipment-first; the baseline sits as
 *  its first session when deferred (AC-5); a chosen side plan is slotted
 *  per its catalog schedule. Locked while the screen gate stands (AC-4). */
export function completeA6(store: OnboardingStore, recordId: string, at: string): AnswerRecord {
  const r = mustGet(store, recordId);
  if (trainingLocked(r, at)) throw new Error("onboarding: training is locked until the screen clears (AC-4)");
  const member = memberStateFor(r, at);
  const today = at.slice(0, 10);
  const days = (["push", "pull", "legs"] as const).map((dayKey) => {
    const rendered = renderDay(member, FLAGSHIP_TEMPLATE, dayKey, today);
    return {
      day_key: dayKey,
      entries: rendered.entries.map((e) => ({ exercise_id: e.exercise.id, dose: e.dose })),
      blocked: rendered.blocked,
    };
  });
  r.first_week = {
    generated_at: at,
    duration_minutes: member.flagship_duration_setting,
    days,
    side_plan_schedule: null,
  };
  r.steps_completed["A6"] = at;
  return touch(store, r, "step_completed", "A6", at);
}

/** The side-plan variant's closing step: the purchased plan's own first
 *  week — its skeleton template session when one exists, on the schedule
 *  the member picked from the plan's own shape. */
export function completeA6Side(
  store: OnboardingStore, recordId: string,
  input: { plan_id: string; schedule: string },
  at: string, catalog: ShelfCatalog,
): AnswerRecord {
  const r = mustGet(store, recordId);
  if (trainingLocked(r, at)) throw new Error("onboarding: training is locked until the screen clears (AC-4)");
  const row = catalog.byId.get(input.plan_id);
  if (!row) throw new Error(`onboarding: unknown plan ${input.plan_id}`);
  if (!row.shape.schedules.includes(input.schedule)) {
    throw new Error(`onboarding: schedule ${input.schedule} is not one of ${input.plan_id}'s schedules`);
  }
  const template = Object.values(TEMPLATES).find((t) => t.catalog_ref === input.plan_id.replace("side-plan-", ""));
  let days: { day_key: string; entries: { exercise_id: string; dose: unknown }[]; blocked: string | null }[] = [];
  if (template) {
    const member = memberStateFor(r, at);
    days = template.days.map((d) => {
      const rendered = renderDay(member, template, d.day_key, at.slice(0, 10));
      return { day_key: d.day_key, entries: rendered.entries.map((e) => ({ exercise_id: e.exercise.id, dose: e.dose })), blocked: rendered.blocked };
    });
  }
  r.first_week = { generated_at: at, duration_minutes: 0, days, side_plan_schedule: input.schedule };
  r.steps_completed["A6_side"] = at;
  return touch(store, r, "step_completed", "A6_side", at);
}

/** §2.3 completion: complete, incomplete-by-safety, or in progress with
 *  the missing steps named. */
export function completionStatus(r: AnswerRecord, nowISO: string): {
  state: "not_started" | "in_progress" | "incomplete_by_safety" | "complete";
  missing: string[];
} {
  if (!r.variant) return { state: "not_started", missing: [] };
  if (r.parq?.clearance === "gate_stopped" && !r.clearance_recorded_at) {
    return { state: "incomplete_by_safety", missing: ["A2"] };
  }
  const steps = VARIANT_STEPS[r.variant];
  const missing = steps.filter((s) => !(s in r.steps_completed));
  return { state: missing.length === 0 ? "complete" : "in_progress", missing };
}

/** Resume (§2.6): the first incomplete step — where a resumed session
 *  lands, from any device. */
export function resumeStep(r: AnswerRecord): string | null {
  const { state, missing } = completionStatus(r, new Date().toISOString());
  if (state === "complete" || state === "not_started") return null;
  return missing[0] ?? null;
}
