// The get-started page's view of the ONE answer record (Gate 3
// spec §2): everything the onboarding surface renders is derived
// here from the record + config — steps, resume point, safety
// state, the A4 pick list — so the page holds no flow logic and
// can never drift from the engine's state. PAR-Q+ ANSWERS are
// never included: the surface needs the clearance state, not the
// health answers (§1.2).

import type { ShelfCatalog } from "../side-plan-shelf/types";
import { EQUIPMENT_OPTIONS, VARIANT_STEPS } from "./config";
import { a4Choices, completionStatus, resumeStep, type A4Choice } from "./flow";
import { screenStatus, type ScreenStatus } from "./parq";
import type { AnswerRecord } from "./types";

export interface OnboardingView {
  record_id: string;
  email: string | null;
  stage: string;
  variant: string | null;
  trigger: string | null;
  steps: string[];
  steps_completed: Record<string, string>;
  steps_skipped: string[];
  status: "not_started" | "in_progress" | "incomplete_by_safety" | "complete";
  resume_step: string | null;
  screen_status: ScreenStatus;
  clearance: string | null;
  doctor_recommendation_raised: boolean;
  /** S-D07(i)/S-A12: the follow-up state, for the surfaces that
   *  carry the doctor summary + disposition (never the answers). */
  follow_up: {
    state: "open" | "disposed";
    disposition: string | null;
    restrictions: string[];
  } | null;
  triage_replacement_or_surgery: boolean;
  baseline: { date: string | null; deferred_to_day1: boolean; test_id: string } | null;
  stated_problems: string[];
  quiz_problem: string | null;
  a4_choices: A4Choice[];
  side_plan_choice: { plan_id: string; granted_at: string } | null;
  free_plan_banked: boolean;
  equipment_shown_back: string | null;
  quiz_prefill: { equipment_option: string | null; place: string | null };
  first_week: {
    duration_minutes: number;
    days: { day_key: string; entries: number; blocked: string | null }[];
    side_plan_schedule: string | null;
  } | null;
}

export function buildOnboardingView(record: AnswerRecord, catalog: ShelfCatalog, nowISO: string): OnboardingView {
  const steps = record.variant ? [...VARIANT_STEPS[record.variant]] : [];
  const status = completionStatus(record, nowISO);
  const equipmentOption = record.equipment
    ? EQUIPMENT_OPTIONS.find((o) => o.id === record.equipment!.option_id) ?? null
    : null;
  return {
    record_id: record.record_id,
    email: record.email,
    stage: record.stage,
    variant: record.variant,
    trigger: record.trigger,
    steps,
    steps_completed: { ...record.steps_completed },
    steps_skipped: [...record.steps_skipped],
    status: status.state,
    resume_step: resumeStep(record),
    screen_status: screenStatus(record, nowISO),
    clearance: record.parq?.clearance ?? null,
    doctor_recommendation_raised:
      record.parq?.clearance === "clear_doctor_recommended" || record.triage?.replacement_or_surgery === true,
    follow_up: record.parq?.follow_up
      ? {
          state: record.parq.follow_up.state,
          disposition: record.parq.follow_up.disposition,
          restrictions: [...record.parq.follow_up.restrictions],
        }
      : null,
    triage_replacement_or_surgery: record.triage?.replacement_or_surgery === true,
    baseline: record.baseline ? { ...record.baseline } : null,
    stated_problems: [...record.stated_problems],
    quiz_problem: record.quiz?.q1_problem ?? null,
    a4_choices: a4Choices(record, catalog),
    side_plan_choice: record.side_plan_choice
      ? { plan_id: record.side_plan_choice.plan_id, granted_at: record.side_plan_choice.granted_at }
      : null,
    free_plan_banked: record.free_plan_banked,
    equipment_shown_back: equipmentOption?.shown_back ?? null,
    quiz_prefill: {
      equipment_option: record.quiz?.q2_equipment ?? null,
      place: record.quiz?.q8_place ?? null,
    },
    first_week: record.first_week
      ? {
          duration_minutes: record.first_week.duration_minutes,
          days: record.first_week.days.map((d) => ({ day_key: d.day_key, entries: d.entries.length, blocked: d.blocked })),
          side_plan_schedule: record.first_week.side_plan_schedule,
        }
      : null,
  };
}

/** A4's pick list as it would look if the buyer named this problem
 *  (the page's problem-picker preview): computed against a copy —
 *  the record itself is untouched until the pick is submitted. */
export function a4ChoicesForProblem(record: AnswerRecord, catalog: ShelfCatalog, problemId: string): A4Choice[] {
  const copy: AnswerRecord = {
    ...record,
    stated_problems: record.stated_problems.includes(problemId)
      ? record.stated_problems
      : [problemId, ...record.stated_problems],
  };
  return a4Choices(copy, catalog);
}
