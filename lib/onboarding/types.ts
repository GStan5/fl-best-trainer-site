// The ONE answer record (Gate 3 spec §1.1): the quiz creates it as a
// lead record, onboarding extends the same record, and nothing is ever
// re-asked. Health answers live only on this record, on our own systems
// — never in analytics or third-party payloads (§1.2, AC-19).

import type { OnboardingVariant } from "./config";

export type ClearanceState = "clear" | "clear_doctor_recommended" | "gate_stopped";
export type RecordStage = "lead" | "member";

export interface QuizAnswers {
  q1_problem?: string;
  q2_equipment?: string;
  q3_experience?: string;
  q4_pushback?: string[];
  q5_replacement_or_surgery?: boolean;
  q6_exertion_symptoms?: boolean;
  q7_time?: { days_per_week: number; minutes_per_session: number };
  q8_place?: string;
  q9_working_looks_like?: string;
  email?: string;
}

export interface ParqRecord {
  answers: Record<string, boolean>;
  waiver_accepted_at: string | null;
  taken_at: string;
  clearance: ClearanceState;
  /** D-07 lifecycle: the screen stays valid until this date. */
  expires_at: string;
  /** True when a quiz/guide triage flag disagreed with the screen and
   *  the screen governed (§1.2 reconciliation, AC-3). */
  triage_reconciled: boolean;
}

export interface AnswerRecord {
  record_id: string;
  person_id: string | null;
  account_id: string | null;
  email: string | null;
  stage: RecordStage;
  created_at: string;
  updated_at: string;

  quiz: QuizAnswers | null;
  quiz_outcome: string | null;

  /** D-04 guide screening / quiz triage flags (NOT the screen of record):
   *  they raise the doctor recommendation inside A2 and reconcile
   *  against PAR-Q+; PAR-Q+ always governs. */
  triage: { replacement_or_surgery: boolean; exertion_symptoms: boolean; source: string } | null;

  parq: ParqRecord | null;
  /** Recorded when clearance is provided after a gate stop (doctor-first
   *  path); onboarding then resumes at A3 (spec §2.3). */
  clearance_recorded_at: string | null;

  variant: OnboardingVariant | null;
  trigger: string | null;
  steps_completed: Record<string, string>; // step id → ISO timestamp
  steps_skipped: string[];

  baseline: { date: string | null; deferred_to_day1: boolean; test_id: string } | null;
  stated_problems: string[];
  side_plan_choice: {
    plan_id: string;
    source: "package_free_choice" | "side_plan_purchase";
    granted_at: string;
    match_shown_plan_id: string | null;
  } | null;
  free_plan_banked: boolean;

  equipment: { option_id: string; equipment: string[]; place: string } | null;
  level_seed: number | null;

  first_week: {
    generated_at: string;
    duration_minutes: number;
    days: { day_key: string; entries: { exercise_id: string; dose: unknown }[]; blocked: string | null }[];
    side_plan_schedule: string | null;
  } | null;

  /** B-07: referral capture inside onboarding (who sent you), written at
   *  A1; the purchase system owns referral settlement. */
  referral: { source: string; captured_at: string } | null;

  /** Per-step drop-off / measurement events (§2.3, §3.5): the scoreboard
   *  reads these; they carry step ids and timestamps only — never health
   *  answers (AC-19). */
  events: { kind: string; step: string | null; at: string }[];
}

export function emptyRecord(recordId: string, at: string): AnswerRecord {
  return {
    record_id: recordId, person_id: null, account_id: null, email: null,
    stage: "lead", created_at: at, updated_at: at,
    quiz: null, quiz_outcome: null, triage: null, parq: null,
    clearance_recorded_at: null, variant: null, trigger: null,
    steps_completed: {}, steps_skipped: [],
    baseline: null, stated_problems: [], side_plan_choice: null,
    free_plan_banked: false, equipment: null, level_seed: null,
    first_week: null, referral: null, events: [],
  };
}
