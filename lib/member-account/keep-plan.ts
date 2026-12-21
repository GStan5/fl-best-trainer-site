// S-B12 (G1 plan Stage 3) — "Keep Your Plan": the trial
// conversion surface, fed by the trial's own record. It shows
// problem → personal proof → what ownership keeps, and ends in
// the window-package purchase inside the lock (no restart, no
// re-asked answers — the purchase rides the wired doors).
//
// Appearance timing is PINNED, not bounded (plan, Round-3/4):
// the surface first appears after the baseline is recorded OR
// the first proof tap lands, whichever comes first; a trial user
// who has done neither by the START OF WEEK 3 meets it then, in
// the floor state — the least-engaged user is reached by the
// surface whose job is preparing trial users to buy before
// expiry. The week-3 email that brings them to it is S-E6's
// trigger, keyed to the same trial clock.
//
// Proof states are honest, per the design of record: with proof
// taps, the member's own taps are the proof; with none, the card
// says so and falls back to what IS recorded (their stated
// problem + baseline numbers); the floor variant — baseline
// deferred too (DF-5) — renders the stated problem alone. The
// proof slot never carries generic copy or invented progress.

import type { Person } from "../purchase-system/types";
import type { OnboardingRecord } from "../onboarding/types";
import type { BaselineRecord } from "./retest";
import type { SelfCheck } from "./selfcheck";

export interface KeepPlanView {
  visible: boolean;
  appeared_via: "baseline" | "first_proof_tap" | "week_3_fallback" | null;
  state: "with_proof" | "no_proof_yet" | "floor" | null;
  problem_line: string | null;
  proof_lines: string[];
  keeps_lines: string[];
  buy: { door: "flagship_package"; label: string } | null;
}

const WEEK_MS = 7 * 24 * 3600_000;

const KEEPS = [
  "Your plan keeps going — same week, same exercises, no restart.",
  "Your numbers stay yours and keep building on the ones already recorded.",
  "The price you locked at trial start is the price you pay.",
];

export function keepPlanView(input: {
  person: Person;
  onboarding: OnboardingRecord | null;
  baseline: BaselineRecord | null;
  checks: SelfCheck[];
  now: number;
}): KeepPlanView {
  const hidden: KeepPlanView = {
    visible: false, appeared_via: null, state: null,
    problem_line: null, proof_lines: [], keeps_lines: [], buy: null,
  };
  const trial = input.person.trial;
  if (!trial || trial.completed_at) return hidden;
  const startedAt = Date.parse(trial.started_at);
  if (Number.isNaN(startedAt) || input.now < startedAt) return hidden;

  const proofTaps = input.checks.filter((c) => c.log_progress);
  const hasBaseline = input.baseline !== null;
  const week3Start = startedAt + 2 * WEEK_MS;

  let appeared_via: KeepPlanView["appeared_via"] = null;
  if (hasBaseline && (proofTaps.length === 0 || Date.parse(input.baseline!.recorded_at) <= Date.parse(proofTaps[0].week_start))) {
    appeared_via = "baseline";
  } else if (proofTaps.length > 0) {
    appeared_via = "first_proof_tap";
  } else if (input.now >= week3Start) {
    appeared_via = "week_3_fallback";
  }
  if (!appeared_via) return hidden;

  const problemIds = input.onboarding?.answers.problems ?? [];
  const problem_line = problemIds.length > 0
    ? `You came in for: ${problemIds.join(", ").replaceAll("_", " ")}.`
    : null;

  let state: KeepPlanView["state"];
  const proof_lines: string[] = [];
  if (proofTaps.length > 0) {
    state = "with_proof";
    proof_lines.push(
      `You have felt it working ${proofTaps.length} time${proofTaps.length === 1 ? "" : "s"} — most recently in the week of ${proofTaps.at(-1)!.week_start}.`,
    );
    if (hasBaseline) proof_lines.push("Your baseline numbers are recorded — the retest at the end of the block measures against them.");
  } else if (hasBaseline) {
    state = "no_proof_yet";
    proof_lines.push("No proof taps yet — that slot stays empty until you feel one. Nothing here is invented.");
    proof_lines.push(
      `Your baseline, recorded ${input.baseline!.recorded_at.slice(0, 10)}: ` +
      input.baseline!.values.map((v) => `${v.variable_id.replaceAll("_", " ")} ${v.value}`).join(" · ") + ".",
    );
  } else {
    state = "floor";
    proof_lines.push("No proof taps and no baseline yet — when either lands, it shows here in your own numbers.");
  }

  return {
    visible: true,
    appeared_via,
    state,
    problem_line,
    proof_lines,
    keeps_lines: KEEPS,
    buy: { door: "flagship_package", label: "Keep your plan — buy at your locked price" },
  };
}
