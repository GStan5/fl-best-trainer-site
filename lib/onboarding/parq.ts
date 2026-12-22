// The PAR-Q+ screen of record + its lifecycle (D-07). Pure functions over
// the record: evaluation, expiry, and the doctor-first gate. The quiz and
// the guide only TRIAGE; this screen alone clears or stops (§1.2).

import { ONBOARDING_CONFIG, PARQ_QUESTIONS } from "./config";
import type { AnswerRecord, ClearanceState } from "./types";

export function evaluateParq(answers: Record<string, boolean>): ClearanceState {
  for (const q of PARQ_QUESTIONS) {
    if (answers[q.id] === true && q.gate) return "gate_stopped";
  }
  for (const q of PARQ_QUESTIONS) {
    if (answers[q.id] === true && q.recommendation) return "clear_doctor_recommended";
  }
  return "clear";
}

/** The screening-flag vocabulary (S-D07 remainder ii): each PAR-Q+
 *  question raises the flag named here when answered YES. A doctor's
 *  restriction set names these same flags, and an exercise's
 *  contraindication_tags use them — one vocabulary from the screen
 *  to the engine's eligibility(). */
export const PARQ_FLAG_BY_QUESTION: Record<string, string> = {
  parq1_heart_condition: "heart_condition",
  parq2_chest_pain: "chest_pain",
  parq3_dizziness: "dizziness_balance",
  parq4_chronic_condition: "chronic_condition",
  parq5_medication: "medication",
  parq6_bone_joint: "bone_joint",
  parq7_supervised_only: "supervised_only",
};

/** The flags this screen raised: one per YES answer. */
export function screeningFlagsFor(answers: Record<string, boolean>): string[] {
  return PARQ_QUESTIONS
    .filter((q) => answers[q.id] === true && PARQ_FLAG_BY_QUESTION[q.id])
    .map((q) => PARQ_FLAG_BY_QUESTION[q.id]);
}

/** The non-symptom YES categories (the recommendation set) — the
 *  follow-up state's categories (S-D07 remainder i). */
export function recommendationCategoriesFor(answers: Record<string, boolean>): string[] {
  return PARQ_QUESTIONS
    .filter((q) => q.recommendation && answers[q.id] === true)
    .map((q) => q.id);
}

/** The screening pair the workout engine reads (S-D07 remainder ii),
 *  derived from the record — never stored, so it cannot drift from
 *  the screen or the recorded clearance:
 *  - gate path: nothing is cleared until clearance is recorded;
 *    recording it clears every raised flag EXCEPT the recorded
 *    restriction set (those stay uncleared and bind in eligibility).
 *  - recommendation path: training proceeds (the online rule), so
 *    raised flags stand cleared by the screen's outcome — until a
 *    cleared-with-limits disposition records a restriction set;
 *    those flags then bind exactly as on the gate path.
 *  - no screen / all-NO: no flags. */
export function screeningFor(record: AnswerRecord): { flags: string[]; cleared_flags: string[] } {
  if (!record.parq) return { flags: [], cleared_flags: [] };
  const flags = screeningFlagsFor(record.parq.answers);
  const restrictions = new Set(record.clearance_restrictions ?? []);
  if (record.parq.clearance === "gate_stopped") {
    return record.clearance_recorded_at
      ? { flags, cleared_flags: flags.filter((f) => !restrictions.has(f)) }
      : { flags, cleared_flags: [] };
  }
  if (record.parq.clearance === "clear_doctor_recommended") {
    const fu = record.parq.follow_up;
    if (fu?.state === "disposed" && fu.disposition === "cleared_with_limits") {
      return { flags, cleared_flags: flags.filter((f) => !restrictions.has(f)) };
    }
    return { flags, cleared_flags: [...flags] };
  }
  return { flags, cleared_flags: [...flags] };
}

export function addMonthsISO(atISO: string, months: number): string {
  const d = new Date(atISO);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString();
}

/** D-07 lifecycle states: none → valid → expired; gate_stopped is its own
 *  state until clearance is recorded (then the screen governs again). */
export type ScreenStatus = "none" | "valid" | "expired" | "gate_stopped";

export function screenStatus(record: AnswerRecord, nowISO: string): ScreenStatus {
  if (!record.parq) return "none";
  if (record.parq.clearance === "gate_stopped" && !record.clearance_recorded_at) return "gate_stopped";
  if (nowISO >= record.parq.expires_at) return "expired";
  return "valid";
}

/** Training steps stay locked while the gate stands (AC-4). */
export function trainingLocked(record: AnswerRecord, nowISO: string): boolean {
  const s = screenStatus(record, nowISO);
  return s === "gate_stopped" || s === "none" || s === "expired";
}
