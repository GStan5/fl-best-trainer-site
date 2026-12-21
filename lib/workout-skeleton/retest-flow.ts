// Retest flow — pure display logic for the buyer-facing test/retest section.
// Preview only: no storage, no network, no claims are processed here.
//
// The verdict rule itself is NOT re-implemented in this module: the overall
// verdict comes from the engine's retestVerdict (engine.ts). This module only
// prepares the member's own numbers for display — rounding and cap handling
// per the template's test_definition, and a per-variable better/same/lower
// row — and hands the normalised numbers to that verdict.
//
// Input policy (chosen, and covered by retest-flow.test.ts):
//   CLAMP-WITH-FLAG on the cap. A value above a variable's cap is clamped to
//   the cap and the row is flagged `clamped`, so the page can say plainly
//   that the number was capped — the member's entry is never silently
//   rewritten and never rejected for being too good.
//   REJECT (throw) on structural problems: a value list whose length does
//   not match the definition, a non-finite number, or a negative number.
//   Those are not test results at all, and a wrong-length list must never
//   be lined up against the wrong variables.
//   ROUND per the definition: a variable whose rounding reads "whole …"
//   is rounded to a whole number (every variable in the current templates).

import { retestVerdict } from "./engine";
import type { Template, TestVariable } from "./types";

export type TestDefinition = NonNullable<Template["test_definition"]>;

/** "better" = this variable improved, "same" = unchanged, "lower" = it did
 *  not improve and is not unchanged (for a higher-is-better variable, the
 *  number went down; for a lower-is-better variable, it went up). */
export type RetestOutcome = "better" | "same" | "lower";

export interface RetestRow {
  name: string;
  unit: string;
  baseline: number; // normalised (rounded, cap-clamped)
  retest: number; // normalised (rounded, cap-clamped)
  improved: boolean;
  outcome: RetestOutcome;
  clamped: boolean; // either entry was clamped to the variable's cap
}

export interface RetestFlowResult {
  rows: RetestRow[];
  anyImprovement: boolean;
  guaranteePays: boolean;
  clamped: boolean; // any row was clamped
}

/** Round one value the way the variable's definition says, then clamp it to
 *  the variable's cap (flagging when the clamp bites). */
function normaliseValue(variable: TestVariable, raw: number): { value: number; clamped: boolean } {
  if (!Number.isFinite(raw)) {
    throw new Error(`retest value for "${variable.name}" is not a finite number`);
  }
  if (raw < 0) {
    throw new Error(`retest value for "${variable.name}" is negative`);
  }
  const rounded = variable.rounding.startsWith("whole") ? Math.round(raw) : raw;
  if (variable.cap !== null && rounded > variable.cap) {
    return { value: variable.cap, clamped: true };
  }
  return { value: rounded, clamped: false };
}

/** Normalise a full set of entries against the definition: length must match
 *  exactly, every value finite and non-negative; whole-number rounding and
 *  cap clamping are applied per variable, with the clamp reported. */
export function normaliseTestValues(
  definition: TestDefinition,
  values: number[],
): { values: number[]; clamped: boolean[] } {
  if (values.length !== definition.variables.length) {
    throw new Error(
      `expected ${definition.variables.length} test values, got ${values.length}`,
    );
  }
  const out: number[] = [];
  const clamped: boolean[] = [];
  definition.variables.forEach((variable, i) => {
    const n = normaliseValue(variable, values[i]);
    out.push(n.value);
    clamped.push(n.clamped);
  });
  return { values: out, clamped };
}

/** Did this one variable improve? Mirrors the engine's per-variable rule
 *  (including guarded_lower counting only down to its floor) so a row can be
 *  labelled; the OVERALL verdict below still comes from retestVerdict. */
function variableImproved(variable: TestVariable, baseline: number, retest: number): boolean {
  if (variable.direction === "higher_better") return retest > baseline;
  if (variable.direction === "lower_better") return retest < baseline;
  // guarded_lower: improvement counts only down to the floor
  if (variable.floor !== null) return Math.max(retest, variable.floor) < baseline;
  return false;
}

function variableOutcome(variable: TestVariable, baseline: number, retest: number): RetestOutcome {
  if (variableImproved(variable, baseline, retest)) return "better";
  // Equality is judged on the same effective value the improvement rule
  // reads (a guarded_lower retest below its floor counts at the floor).
  const effectiveRetest =
    variable.direction === "guarded_lower" && variable.floor !== null
      ? Math.max(retest, variable.floor)
      : retest;
  return effectiveRetest === baseline ? "same" : "lower";
}

/** Build the display rows and the verdict for one baseline/retest pair.
 *  Throws on structurally invalid input (see the policy at the top). */
export function buildRetestResult(
  definition: TestDefinition,
  baseline: number[],
  retest: number[],
): RetestFlowResult {
  const b = normaliseTestValues(definition, baseline);
  const r = normaliseTestValues(definition, retest);
  const rows: RetestRow[] = definition.variables.map((variable, i) => ({
    name: variable.name,
    unit: variable.unit,
    baseline: b.values[i],
    retest: r.values[i],
    improved: variableImproved(variable, b.values[i], r.values[i]),
    outcome: variableOutcome(variable, b.values[i], r.values[i]),
    clamped: b.clamped[i] || r.clamped[i],
  }));
  const verdict = retestVerdict(definition.variables, b.values, r.values);
  return {
    rows,
    anyImprovement: verdict.anyImprovement,
    guaranteePays: verdict.guaranteePays,
    clamped: rows.some((row) => row.clamped),
  };
}
