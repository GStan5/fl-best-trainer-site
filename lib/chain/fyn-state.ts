// S-G3 page seam — builds the TriageState the find-your-number
// render gate (find-your-number.ts) reads, from the ONE answer
// record (Gate 3 spec §1.1). The page never assembles triage
// itself; this builder is the only place record → gate state is
// translated, so the freshness and screen rules live in one spot.
//
// Freshness (G-03 / Round-5 Bell N5-2): the session token is the
// timestamp of the record's latest triage event (quiz completion,
// or a Q6 re-ask recorded at this surface). The page holds the
// token from ITS session and passes it back as the current
// session id; a token from an earlier session never matches, so
// stale triage re-asks Q6 at render — exactly the gate's rule.

import { screenStatus } from "../onboarding/parq";
import type { AnswerRecord } from "../onboarding/types";
import type { TriageState } from "./find-your-number";

/** The token identifying the session that produced the record's
 *  current triage: the latest quiz-completion or triage event. */
export function triageSessionToken(record: AnswerRecord): string | null {
  let token: string | null = null;
  for (const e of record.events) {
    if (e.kind === "quiz_completed" || e.kind === "triage_recorded") token = e.at;
  }
  return token;
}

export function buildTriageState(record: AnswerRecord | null, nowISO: string): TriageState {
  if (!record) {
    return { q6_positive: null, q5_positive: false, session_id: null, in_account_screen: null };
  }
  let inAccount: TriageState["in_account_screen"] = null;
  if (record.parq) {
    const s = screenStatus(record, nowISO);
    if (s === "valid" || s === "expired") {
      inAccount = { valid_until: record.parq.expires_at };
    } else if (s === "gate_stopped") {
      // A gate-stopped screen is not a pass: hand the gate an
      // already-expired screen so the render routes to the
      // re-screen path, where A2 + the clearance recording live.
      inAccount = { valid_until: record.parq.taken_at };
    }
  }
  return {
    q6_positive: record.triage?.exertion_symptoms ?? record.quiz?.q6_exertion_symptoms ?? null,
    q5_positive: record.triage?.replacement_or_surgery ?? record.quiz?.q5_replacement_or_surgery ?? false,
    session_id: triageSessionToken(record),
    in_account_screen: inAccount,
  };
}
