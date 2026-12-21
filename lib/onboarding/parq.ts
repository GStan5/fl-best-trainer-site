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
