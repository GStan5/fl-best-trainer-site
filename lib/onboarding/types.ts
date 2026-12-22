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

/** The follow-up state a non-symptom YES opens (S-D07 remainder i):
 *  the PAR-Q+'s own follow-up pathway, tracked on the record to a
 *  recorded disposition instead of flattening into a download offer.
 *  Dispositions: cleared_with_limits (the A-12 doctor-summary return
 *  path — a restriction set is recorded with it) or
 *  member_confirmed_discussion (the member confirms they discussed
 *  it with their doctor; no limits recorded). */
export interface ParqFollowUp {
  state: "open" | "disposed";
  /** The recommendation-set question ids answered YES. */
  categories: string[];
  disposition: "cleared_with_limits" | "member_confirmed_discussion" | null;
  /** The restriction set recorded with a cleared_with_limits
   *  disposition (screening-flag vocabulary; mirrors the record's
   *  clearance_restrictions). Empty otherwise. */
  restrictions: string[];
  opened_at: string;
  disposed_at: string | null;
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
  /** S-D07 remainder (i): the follow-up state for a non-symptom YES
   *  (clearance === "clear_doctor_recommended"); null otherwise.
   *  (Records written before this field existed read as null; the
   *  screening derivation treats a missing follow-up on a
   *  recommendation outcome as proceeds-with-no-limits, the
   *  behaviour those records were written under.) */
  follow_up?: ParqFollowUp | null;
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
  /** S-D07 remainder (ii): the restriction set recorded WITH a
   *  clearance — by recordClearance on the gate path, or by a
   *  cleared_with_limits follow-up disposition on the recommendation
   *  path. Screening-flag vocabulary (parq.ts): a named flag stays
   *  uncleared, so exercises contraindicated for it stay blocked in
   *  eligibility(). Empty = cleared without limits. (Optional for
   *  records written before the field existed.) */
  clearance_restrictions?: string[];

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
