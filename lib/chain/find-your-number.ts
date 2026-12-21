// S-G3 (G1 plan Stage 4) — the find-your-number test surface
// and its RENDER GATE (Bell B-2/B-1/N5-2/B6-2): this is a
// physical performance test (the skeleton's three-ability
// family) offered to the public, so the render is the door:
//   - a FRESH Q6-negative quiz record (this session — a prior
//     session's record is stale triage and Q6 is re-asked at
//     render), OR a valid (unexpired) in-account screen of
//     record, is required to render the test;
//   - a Q6-positive visitor gets the doctor-first path and
//     never the test — not the invitation, not the render;
//   - on an EXPIRED screen, the re-screen (D-07, landing back
//     on the test) precedes the render;
//   - a direct, untriaged arrival renders the triage path,
//     never the test.
// The test renders with its stated conditions per variable
// (A-05's rule), the carry's load stated on the page, and — for
// a Q5-positive / Q6-negative session — the doctor
// recommendation repeated on the test page itself (clearance
// stays a recommendation outside the symptom set; the
// recommendation travels to where the exertion happens).

import { FLAGSHIP_TEMPLATE } from "../workout-skeleton/data";

export interface TriageState {
  q6_positive: boolean | null; // null = never triaged
  q5_positive: boolean;
  session_id: string | null; // the session the triage belongs to
  in_account_screen: { valid_until: string } | null;
}

export type FindYourNumberRender =
  | {
      kind: "test";
      variables: { name: string; unit: string; conditions: string }[];
      carry_load: string;
      doctor_recommendation: string | null;
    }
  | { kind: "triage"; reason: "untriaged" | "stale_triage" }
  | { kind: "doctor_first"; reason: "q6_positive" }
  | { kind: "rescreen_first"; reason: "screen_expired" };

const CARRY_LOAD = "The carry uses a weight you can hold securely in each hand — household standard: two full grocery bags or two water jugs, roughly 10–15 lb per hand. Use less if your grip is the limit; the test measures the walk, not the load.";

export function findYourNumberRender(state: TriageState, currentSessionId: string, now: number): FindYourNumberRender {
  // The in-account screen path: valid screen renders; expired
  // screen re-screens first (D-07), landing back on the test.
  if (state.in_account_screen) {
    if (now <= Date.parse(state.in_account_screen.valid_until)) {
      return testRender(state.q5_positive);
    }
    return { kind: "rescreen_first", reason: "screen_expired" };
  }
  // The quiz path: triage must exist, be this session's, and be
  // Q6-negative.
  if (state.q6_positive === null || state.session_id === null) {
    return { kind: "triage", reason: "untriaged" };
  }
  if (state.session_id !== currentSessionId) {
    return { kind: "triage", reason: "stale_triage" }; // Q6 is re-asked at render
  }
  if (state.q6_positive) {
    return { kind: "doctor_first", reason: "q6_positive" };
  }
  return testRender(state.q5_positive);
}

function testRender(q5Positive: boolean): FindYourNumberRender {
  const variables = (FLAGSHIP_TEMPLATE.test_definition?.variables ?? []).map((v) => ({
    name: v.name, unit: v.unit, conditions: v.conditions ?? "",
  }));
  return {
    kind: "test",
    variables,
    carry_load: CARRY_LOAD,
    doctor_recommendation: q5Positive
      ? "You told us about a joint replacement or recent surgery. A doctor's go-ahead is recommended before testing — not required, but recommended. If anything hurts sharply, stop."
      : null,
  };
}

/** A completer's result lands on their record and pre-fills
 *  onboarding's baseline scheduling (D-02 A3): the same three
 *  numbers, never re-measured from zero. */
export function recordTestResult(input: {
  person_id: string;
  values: Record<string, number>;
  now: number;
}): { person_id: string; values: Record<string, number>; recorded_at: string; prefills_onboarding_baseline: true } {
  return {
    person_id: input.person_id,
    values: input.values,
    recorded_at: new Date(input.now).toISOString(),
    prefills_onboarding_baseline: true,
  };
}
