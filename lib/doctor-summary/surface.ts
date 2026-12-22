// S-A12 surface (1R.10) — the caller the generator never had.
// The doctor summary exists for the two A2 paths that involve a
// doctor: the gate path (gate_stopped — the member takes the sheet
// to their doctor before training) and the recommendation path
// (clear_doctor_recommended — the follow-up state's sheet). For an
// all-NO screen there is no doctor step and this returns null, so
// no surface can offer a download the screen never called for.
//
// The limits-return half rides the record functions S-D07 built
// (recordClearance / recordFollowUpDisposition); this module owns
// the summary choice (the member's side plan when they hold one,
// else Flagship) and the restriction-vocabulary validation both
// API routes share.

import type { AnswerRecord } from "../onboarding/types";
import { PARQ_FLAG_BY_QUESTION } from "../onboarding/parq";
import {
  flagshipDoctorSummary, renderDoctorSummary, sidePlanDoctorSummaryById,
  type DoctorSummary,
} from "./summary";

export interface RecordDoctorSummary {
  plan_name: string;
  /** The rendered sheet — what the download saves and prints. */
  text: string;
  legal_status: DoctorSummary["legal_status"];
  /** Which A2 path this sheet serves. */
  path: "gate" | "follow_up";
}

export function doctorSummaryForRecord(record: AnswerRecord): RecordDoctorSummary | null {
  const clearance = record.parq?.clearance;
  if (clearance !== "gate_stopped" && clearance !== "clear_doctor_recommended") return null;
  const summary = record.side_plan_choice
    ? sidePlanDoctorSummaryById(record.side_plan_choice.plan_id)
    : flagshipDoctorSummary();
  return {
    plan_name: summary.plan_name,
    text: renderDoctorSummary(summary),
    legal_status: summary.legal_status,
    path: clearance === "gate_stopped" ? "gate" : "follow_up",
  };
}

/** The restriction vocabulary a doctor's limits may name — the
 *  screening flags (parq.ts). Anything else is refused in the open
 *  rather than silently dropped: a limit the system cannot honour
 *  must never look recorded. */
export const RESTRICTION_VOCABULARY: string[] = Object.values(PARQ_FLAG_BY_QUESTION);

export function validRestrictions(input: unknown): string[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) throw new Error("doctor-summary: restrictions must be a list");
  const out: string[] = [];
  for (const item of input) {
    const flag = String(item);
    if (!RESTRICTION_VOCABULARY.includes(flag)) {
      throw new Error(`doctor-summary: "${flag}" is not a restriction this program can record`);
    }
    if (!out.includes(flag)) out.push(flag);
  }
  return out;
}
