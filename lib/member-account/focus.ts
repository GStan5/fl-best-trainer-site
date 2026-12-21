// S-A15 build (G1 plan Stage 3) — one focus per cycle, per the
// A15 design pass: the focus pool is the side-plan shelf's
// problem set (the production catalog rows — the same authored
// content, tests, and boundary wording as the $249 shelf,
// delivered inside membership one at a time). The member picks
// from the focuses they have not completed; the system proposes
// the focus matching their stated problem first; a focus the
// member OWNS as a side plan is never proposed (no double-sell).
// A finished focus is recorded (finishes accumulate — the tenure
// story); an unfinished focus may repeat. NO guarantee claim
// rides the focus — the guarantee belongs to the purchased plan;
// the focus's retest is progress proof, not a claim surface, so
// this module exposes no claim path at all.
//
// The focus's test conditions are inherited from the shelf
// row's own test definition (via its skeleton template) — never
// re-authored loosely (the standing test-conditions rule).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadCatalog } from "../side-plan-shelf/catalog";
import type { ShelfCatalog, ShelfPlanRow } from "../side-plan-shelf/types";
import { TEMPLATES } from "../workout-skeleton/data";

export interface FocusOption {
  plan_id: string;
  name: string;
  problem: string;
  boundary_wording: string;
  shape: ShelfPlanRow["shape"];
  test_conditions: string[];
  proposed: boolean;
}

export interface FocusRecord {
  person_id: string;
  cycle_index: number;
  plan_id: string;
  started_at: string;
  baseline_recorded_at: string | null;
  retest_recorded_at: string | null;
  completed: boolean;
}

let cached: ShelfCatalog | null = null;
export function focusCatalog(): ShelfCatalog {
  if (!cached) {
    const path = join(__dirname, "..", "side-plan-shelf", "catalog.json");
    cached = loadCatalog(JSON.parse(readFileSync(path, "utf8")));
  }
  return cached;
}

function testConditionsFor(row: ShelfPlanRow): string[] {
  const template = Object.values(TEMPLATES).find((t) => t.catalog_ref === row.id.replace(/^side-plan-/, ""));
  return template?.test_definition?.variables.map((v) => v.conditions ?? "") ?? [];
}

/** The cycle's choices: every pool row the member has not
 *  completed and does not own, with the stated-problem match
 *  proposed first. Owned plans are excluded entirely — never
 *  proposed, never listed as a focus (no double-sell). */
export function focusOptions(input: {
  stated_problems: string[];
  owned_plan_ids: string[];
  completed_focus_ids: string[];
}): FocusOption[] {
  const catalog = focusCatalog();
  const owned = new Set(input.owned_plan_ids);
  const done = new Set(input.completed_focus_ids);
  const options: FocusOption[] = [];
  for (const row of catalog.rows) {
    if (owned.has(row.id) || done.has(row.id)) continue;
    const proposed = row.problem_taxonomy_ids.some((t) => input.stated_problems.includes(t))
      || input.stated_problems.includes(row.problem);
    options.push({
      plan_id: row.id,
      name: row.name ?? row.working_name,
      problem: row.problem,
      boundary_wording: row.boundary_wording,
      shape: row.shape,
      test_conditions: testConditionsFor(row),
      proposed,
    });
  }
  // The proposed (stated-problem) match leads; the rest keep
  // catalog order — choice stays the member's (breadth: the
  // pool holds 3+ open problems at every stage).
  return options.sort((a, b) => Number(b.proposed) - Number(a.proposed));
}

const records = new Map<string, FocusRecord[]>();

export function startFocus(personId: string, cycleIndex: number, planId: string, now: number): FocusRecord {
  const list = records.get(personId) ?? [];
  if (list.some((f) => f.cycle_index === cycleIndex && !f.completed)) {
    throw new Error("this cycle already has a focus — one focus per cycle");
  }
  const record: FocusRecord = {
    person_id: personId, cycle_index: cycleIndex, plan_id: planId,
    started_at: new Date(now).toISOString(),
    baseline_recorded_at: null, retest_recorded_at: null, completed: false,
  };
  list.push(record);
  records.set(personId, list);
  return record;
}

export function recordFocusBaseline(personId: string, cycleIndex: number, now: number): FocusRecord {
  const record = focusFor(personId, cycleIndex);
  record.baseline_recorded_at = new Date(now).toISOString();
  return record;
}

/** The cycle-end retest: progress proof only. Completing it
 *  finishes the focus (the finish accumulates on the record);
 *  there is deliberately no claim, credit, or payout here. */
export function recordFocusRetest(personId: string, cycleIndex: number, now: number): FocusRecord {
  const record = focusFor(personId, cycleIndex);
  if (!record.baseline_recorded_at) throw new Error("a focus retest needs its baseline first");
  record.retest_recorded_at = new Date(now).toISOString();
  record.completed = true;
  return record;
}

export function focusFor(personId: string, cycleIndex: number): FocusRecord {
  const record = (records.get(personId) ?? []).find((f) => f.cycle_index === cycleIndex);
  if (!record) throw new Error(`no focus started for cycle ${cycleIndex}`);
  return record;
}

export function completedFocusIds(personId: string): string[] {
  return (records.get(personId) ?? []).filter((f) => f.completed).map((f) => f.plan_id);
}
