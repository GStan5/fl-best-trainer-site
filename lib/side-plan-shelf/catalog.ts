// The catalog loader (§5.1): the catalog row IS the plan. This module
// validates catalog JSON against the catalog schema and normalizes each
// row into the typed ShelfPlanRow the engines read.
//
// Two shapes enter, one shape leaves:
//  - the synced catalog's own fields (identity, applicability, maturity,
//    boundary wording, shape, test{variables + variable_directions +
//    protocol values}, finish_rule{…}, guarantee{…}, open_items[]), and
//  - the §5.1.1 extension fields, carried in the same JSON as data when a
//    row has them (moves[], alternation_template, test.improvement_
//    conditions / composite_rule / ceiling_thresholds / test_exempt_start,
//    guarantee_gate, eligibility, problem_taxonomy_ids, content_version).
// A row without extension fields is a valid row with empty machinery.
//
// The catalog's prose encodings normalize by CONVENTION, never by plan:
//  - variable types are read from the variable id's suffix (_seconds →
//    seconds, _inches → inches_signed, _level/_stage/_step → ordinal,
//    _rating/_effort → rating, everything else → count);
//  - a direction of "guarded-lower" (§4.2) becomes lower_better plus the
//    guard the finalized drafts state: a *_support_level variable pairs
//    with its task's *_control_rating (partner_no_worse); any other
//    guarded variable carries the composite all-others-at-least-baseline
//    rule. Explicit extension data (improvement_conditions/composite_
//    rule) always wins over the convention.
//  - shape.toggle_session_counting prose ("counts — …" / "never — …")
//    reads by its first word; absent prose is "unconfirmed", and the
//    engine fails closed on unconfirmed (toggled work does not count
//    until data says it counts, §5.4.6).

import type {
  AlternationTemplate, Direction, MoveDef, OpenItem, ShelfCatalog, ShelfPlanRow, TestDef,
  TestVariableDef, VariableType,
} from "./types";

export type { ShelfCatalog };

export class CatalogValidationError extends Error {}

const APPLICABILITY = [
  "launch-required", "post-launch", "parked-until-trigger", "blocked-by-rule",
  "own-plan-decided-2026-12-18",
];
const MATURITY = ["designed", "built", "preview-proven", "operating", "proven"];
const OPEN_ITEM_TYPES = ["gavin_material", "gavin_decision", "legal_review", "build"];

/** Row-level fields the schema + §5.1.1 extension know. Anything else on
 *  a row fails validation (criterion 1). Prose sub-objects (test, shape,
 *  finish_rule, guarantee) carry the catalog's own keys and are checked
 *  for their required fields, not for extra prose keys. */
const ROW_FIELDS = new Set([
  "id", "working_name", "name", "content_ref", "content_version", "evidence_date",
  "applicability", "maturity", "boundary_wording", "problem", "problem_taxonomy_ids",
  "eligibility", "shape", "moves", "session_template", "log_fields", "test",
  "finish_rule", "guarantee", "guarantee_gate", "open_items", "alternation_template",
  // A-09 conform (G1 completion plan): the full catalog carries the row's
  // ceiling rule as ceiling_threshold{rule, values, status, source}; the
  // values normalize into the test's ceiling_thresholds.
  "ceiling_threshold",
]);

type Raw = Record<string, unknown>;

const isObj = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function fail(msg: string): never {
  throw new CatalogValidationError(msg);
}

function typeFor(variableId: string): VariableType {
  if (variableId.endsWith("_seconds") || variableId.endsWith("_time")) return "seconds";
  if (variableId.endsWith("_inches")) return "inches_signed";
  if (variableId.endsWith("_level") || variableId.endsWith("_stage") || variableId.endsWith("_step")) return "ordinal_level";
  if (variableId.endsWith("_rating") || variableId.endsWith("_effort")) return "rating";
  return "count";
}

function resolutionFor(type: VariableType, test: Raw): number {
  if (type === "inches_signed") return num(test["measurement_resolution_inches"]) ?? 0.5;
  return 1;
}

function normalizeTest(rawTest: unknown, rawFinish: unknown, rawRow: Raw, planId: string, rowCeilingValues?: Record<string, number> | null): TestDef {
  if (!isObj(rawTest)) fail(`row ${planId}: test must be an object`);
  const test = rawTest;
  const finish = isObj(rawFinish) ? rawFinish : {};
  const varIds = test["variables"];
  if (!Array.isArray(varIds) || varIds.length === 0 || !varIds.every((v) => typeof v === "string")) {
    fail(`row ${planId}: test.variables must be a non-empty list of variable ids`);
  }
  const directions = isObj(test["variable_directions"]) ? test["variable_directions"] : {};
  const explicitConditions = isObj(test["improvement_conditions"]) ? test["improvement_conditions"] : {};
  const compositeFor = typeof test["composite_rule_for"] === "string" ? test["composite_rule_for"] : null;
  const capSeconds = num(test["cap_seconds"]);
  const ceilingCapSeconds = num(test["ceiling_cap_seconds"]);

  const variables: TestVariableDef[] = (varIds as string[]).map((variableId) => {
    const rawDir = directions[variableId];
    if (rawDir !== "higher" && rawDir !== "lower" && rawDir !== "guarded-lower") {
      fail(`row ${planId}: variable ${variableId} has no valid direction in variable_directions`);
    }
    const type = typeFor(variableId);
    let condition: TestVariableDef["improvement_condition"] = null;
    const explicit = explicitConditions[variableId];
    if (isObj(explicit) && typeof explicit["kind"] === "string") {
      condition = explicit as TestVariableDef["improvement_condition"];
    } else if (compositeFor === variableId) {
      condition = { kind: "all_others_at_least_baseline" };
    } else if (rawDir === "guarded-lower") {
      if (variableId.endsWith("_support_level")) {
        const partner = variableId.replace(/_support_level$/, "_control_rating");
        if ((varIds as string[]).includes(partner)) condition = { kind: "partner_no_worse", partner };
      } else {
        condition = { kind: "all_others_at_least_baseline" };
      }
    }
    return {
      variable_id: variableId,
      type,
      direction: (rawDir === "higher" ? "higher_better" : "lower_better") as Direction,
      resolution: resolutionFor(type, test),
      cap: type === "seconds" ? capSeconds : null,
      ceiling_cap: type === "seconds" ? ceilingCapSeconds : null,
      guarantee_carrying: true,
      improvement_condition: condition,
      minimum_delta: null, // §5.2.4: shipped empty for every plan
    };
  });

  const ceilingHandling: TestDef["ceiling_handling"] =
    typeof test["ceiling_handling"] === "string"
      ? (test["ceiling_handling"] as TestDef["ceiling_handling"])
      : finish["ceiling_baseline"]
        ? "no_room_state"
        : test["ceiling_guard"]
          ? "rebaseline"
          : "none";

  return {
    name: str(test["name"]) ?? "",
    variables,
    attempts: str(test["attempts"]) ?? str(test["attempts_per_hand"]) ?? null,
    conditions_locked: str(test["conditions_locked"]),
    ceiling_handling: ceilingHandling,
    ceiling_thresholds: isObj(test["ceiling_thresholds"])
      ? (test["ceiling_thresholds"] as Record<string, number>)
      : (rowCeilingValues ?? null),
    test_exempt_start: Boolean(test["test_exempt_start"] ?? finish["test_exempt_start"]),
    not_right_plan_on_baseline_failure: Boolean(
      test["not_right_plan_on_baseline_failure"] ?? test["floor_handling"],
    ),
    tracking_only_present: Boolean(test["tracking_only"]),
  };
}

function normalizeRow(rawRow: unknown): ShelfPlanRow {
  if (!isObj(rawRow)) fail("catalog row must be an object");
  const row = rawRow;
  for (const key of Object.keys(row)) {
    if (!ROW_FIELDS.has(key)) fail(`row ${String(row["id"] ?? "?")}: unknown field "${key}"`);
  }
  const id = str(row["id"]);
  if (!id) fail("catalog row: missing required field id");
  for (const required of ["working_name", "content_ref", "boundary_wording", "problem", "shape", "test", "finish_rule", "guarantee", "open_items"]) {
    if (!(required in row)) fail(`row ${id}: missing required field ${required}`);
  }
  if (!("name" in row)) fail(`row ${id}: missing required field name (null until named)`);
  const applicability = str(row["applicability"]);
  if (!applicability || !APPLICABILITY.includes(applicability)) {
    fail(`row ${id}: applicability "${String(row["applicability"])}" is not a schema value`);
  }
  const maturity = str(row["maturity"]);
  if (!maturity || !MATURITY.includes(maturity)) {
    fail(`row ${id}: maturity "${String(row["maturity"])}" is not a schema value`);
  }
  const shape = isObj(row["shape"]) ? row["shape"] : {};
  const finish = isObj(row["finish_rule"]) ? row["finish_rule"] : {};
  for (const required of ["counted_weeks", "max_calendar_weeks", "pause_max_weeks", "claim_window_days", "retest_deadline_days"]) {
    if (num(finish[required]) === null) fail(`row ${id}: finish_rule.${required} must be a number`);
  }
  if (!isObj(row["guarantee"]) || typeof row["guarantee"]["rule"] !== "string") {
    fail(`row ${id}: guarantee.rule is required`);
  }
  if (!Array.isArray(row["open_items"])) fail(`row ${id}: open_items must be a list`);
  const openItems: OpenItem[] = (row["open_items"] as unknown[]).map((rawItem, i) => {
    if (!isObj(rawItem)) fail(`row ${id}: open_items[${i}] must be an object`);
    for (const key of Object.keys(rawItem)) {
      if (!["item", "type", "blocks_sale"].includes(key)) fail(`row ${id}: open_items[${i}] unknown field "${key}"`);
    }
    if (typeof rawItem["item"] !== "string") fail(`row ${id}: open_items[${i}].item is required`);
    if (typeof rawItem["type"] !== "string" || !OPEN_ITEM_TYPES.includes(rawItem["type"])) {
      fail(`row ${id}: open_items[${i}].type is not a schema value`);
    }
    if (typeof rawItem["blocks_sale"] !== "boolean") fail(`row ${id}: open_items[${i}].blocks_sale must be a boolean`);
    return { item: rawItem["item"], type: rawItem["type"] as OpenItem["type"], blocks_sale: rawItem["blocks_sale"] };
  });

  const tscRaw = shape["toggle_session_counting"];
  const toggleSessionCounting: ShelfPlanRow["toggle_session_counting"] =
    tscRaw === "counts" || tscRaw === "never"
      ? tscRaw
      : typeof tscRaw === "string" && tscRaw.toLowerCase().startsWith("counts")
        ? "counts"
        : typeof tscRaw === "string" && tscRaw.toLowerCase().startsWith("never")
          ? "never"
          : "unconfirmed";

  const moves: MoveDef[] = Array.isArray(row["moves"])
    ? (row["moves"] as unknown[]).map((rawMove) => {
        const m = isObj(rawMove) ? rawMove : {};
        const toggle = isObj(m["toggle"]) ? m["toggle"] : {};
        // A-09 conform: the catalog authors a ladder as {easier, harder}
        // prose; the normalized shape is the ordered step list.
        const ladderRaw = m["ladder"];
        const ladder: string[] = Array.isArray(ladderRaw)
          ? (ladderRaw as string[])
          : isObj(ladderRaw)
            ? [str(ladderRaw["easier"]), str(ladderRaw["harder"])].filter((x): x is string => x !== null)
            : [];
        return {
          move_id: str(m["move_id"]) ?? "",
          name: str(m["name"]) ?? "",
          role: str(m["role"]),
          ladder,
          toggle: {
            flagship_addable: toggle["flagship_addable"] === true, // §5.4.1: defaults false, never inferred
            recommendation: str(toggle["recommendation"]),
          },
          alternation_membership: str(m["alternation_membership"]),
        };
      })
    : [];

  // A-09 conform: the catalog's alternation rows speak {id, focus} and a
  // row may explicitly claim NO alternation ({claimed: false, …}) — that
  // is a null template, never a nameless one. Normalized shape is the
  // §5.1.1 {variant_id, label} the engines read.
  const alternationRaw = isObj(row["alternation_template"]) ? row["alternation_template"] : null;
  const alternation: AlternationTemplate | null =
    alternationRaw === null || alternationRaw["claimed"] === false
      ? null
      : {
          name: str(alternationRaw["name"]) ?? "",
          variants: (Array.isArray(alternationRaw["variants"]) ? alternationRaw["variants"] : []).map((rawV) => {
            const v = isObj(rawV) ? rawV : {};
            return {
              variant_id: str(v["variant_id"]) ?? str(v["id"]) ?? "",
              label: str(v["label"]) ?? str(v["focus"]) ?? "",
            };
          }),
          test_linkage: (str(alternationRaw["test_linkage"]) ?? "training_only") as AlternationTemplate["test_linkage"],
        };

  // A-09 conform: eligibility arrives as {statement, entry_requirements,
  // not_right_plan_when, source}; the normalized row carries the statement.
  const eligibilityRaw = row["eligibility"];
  const eligibility = typeof eligibilityRaw === "string"
    ? eligibilityRaw
    : isObj(eligibilityRaw)
      ? str(eligibilityRaw["statement"])
      : null;

  const ceilingRaw = isObj(row["ceiling_threshold"]) ? row["ceiling_threshold"] : null;
  const ceilingValues = ceilingRaw && isObj(ceilingRaw["values"])
    ? Object.fromEntries(Object.entries(ceilingRaw["values"]).filter(([, v]) => typeof v === "number")) as Record<string, number>
    : null;

  const guaranteeGate = str(finish["guarantee_gate"]) ?? str(row["guarantee_gate"]);
  const test = normalizeTest(row["test"], row["finish_rule"], row, id, ceilingValues);

  return {
    id,
    working_name: str(row["working_name"]) ?? id,
    name: str(row["name"]),
    content_ref: str(row["content_ref"]) ?? "",
    content_version: num(row["content_version"]) ?? 1,
    evidence_date: str(row["evidence_date"]),
    applicability,
    maturity,
    boundary_wording: str(row["boundary_wording"]) ?? "",
    problem: str(row["problem"]) ?? "",
    problem_taxonomy_ids: Array.isArray(row["problem_taxonomy_ids"]) ? (row["problem_taxonomy_ids"] as string[]) : [],
    eligibility,
    shape: {
      on_ramp_weeks: num(shape["on_ramp_weeks"]) ?? num(finish["counted_weeks"]) ?? 8,
      days_per_week: Array.isArray(shape["days_per_week"]) ? (shape["days_per_week"] as number[]) : [1, 2],
      session_minutes: Array.isArray(shape["session_minutes"]) && shape["session_minutes"].length === 2
        ? [shape["session_minutes"][0] as number, shape["session_minutes"][1] as number]
        : null,
      schedules: Array.isArray(shape["schedules"]) ? (shape["schedules"] as string[]) : [],
    },
    moves,
    log_fields: Array.isArray(row["log_fields"]) ? (row["log_fields"] as string[]) : [],
    test,
    finish_rule: {
      counted_weeks: num(finish["counted_weeks"])!,
      max_calendar_weeks: num(finish["max_calendar_weeks"])!,
      pause_max_weeks: num(finish["pause_max_weeks"])!,
      claim_window_days: num(finish["claim_window_days"])!,
      retest_deadline_days: num(finish["retest_deadline_days"])!,
    },
    guarantee_state: guaranteeGate ? "parked" : "active",
    test_exempt_start: Boolean(finish["test_exempt_start"]) || test.test_exempt_start,
    ceiling_baseline: Boolean(finish["ceiling_baseline"]),
    toggle_session_counting: toggleSessionCounting,
    alternation_template: alternation,
    open_items: openItems,
  };
}

/** Validate + normalize a whole catalog document ({ catalog: [...] } or a
 *  bare row list). Throws CatalogValidationError on the first defect —
 *  validation fails closed (criterion 1). */
export function loadCatalog(doc: unknown): ShelfCatalog {
  const list = isObj(doc) ? doc["catalog"] : doc;
  if (!Array.isArray(list)) fail("catalog document must carry a catalog list");
  const rows = list.map(normalizeRow);
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.id)) fail(`duplicate catalog row id ${row.id}`);
    seen.add(row.id);
  }
  return { rows, byId: new Map(rows.map((r) => [r.id, r])) };
}
