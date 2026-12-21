// The Side-Plan Shelf System (stan-spec-side-plan-shelf-DRAFT.md).
//
// The one architectural rule (§5.1): a side plan is DATA, never code. Every
// plan — moves, ladders, test, machinery values, toggle flags, alternation
// template — is a row in the Profile's side-plan catalog. The engines in
// this module read rows. Nothing in the engine files names a plan, a plan
// id, or a plan-specific number; the source scan in the test suite proves
// it (spec criterion 2's standing guard).
//
// Money crosses ONE interface (§5.3): the shelf judges and emits events;
// the purchase system's credit ledger pays. The shelf keeps no balances.

export type VariableType = "seconds" | "count" | "inches_signed" | "ordinal_level" | "rating";
export type Direction = "higher_better" | "lower_better";

/** A §5.2.4 predicate over the comparison record, expressed as data.
 *  The engine evaluates predicates; it never knows which plan it judges. */
export type ImprovementPredicate =
  /** This variable counts as improved only if the named partner variable
   *  is no worse than baseline (Transfers' support rule, §5.2.4). */
  | { kind: "partner_no_worse"; partner: string }
  /** This variable counts as improved only if every OTHER guarantee-
   *  carrying variable is at least baseline (Floor Get-Up's composite
   *  rule for its seconds variable, §5.2.4). */
  | { kind: "all_others_at_least_baseline" };

export interface TestVariableDef {
  variable_id: string;
  type: VariableType;
  direction: Direction;
  /** Measurement resolution (whole seconds, 0.5 inches, 1 rep…). Values
   *  are quantized to it before comparison; equal is not improvement. */
  resolution: number;
  cap: number | null;
  /** The raised cap recorded for the retest when the ceiling guard fires
   *  (Balance's 90s). Null where the plan has none. */
  ceiling_cap: number | null;
  guarantee_carrying: boolean;
  improvement_condition: ImprovementPredicate | null;
  /** §5.2.4: shipped empty for every plan. A ruling, if it ever comes,
   *  lands here as data; an empty field is exactly the decided rule. */
  minimum_delta: number | null;
}

export type CeilingHandling = "rebaseline" | "no_room_state" | "none";

export interface TestDef {
  name: string;
  variables: TestVariableDef[];
  attempts: string | null; // protocol prose from the row (one attempt / best-of-two…)
  conditions_locked: string | null; // prose naming the setup values locked at baseline
  ceiling_handling: CeilingHandling;
  /** Per-variable ceiling thresholds for the no_room_state shape
   *  (data; null = the variable's cap is its threshold). */
  ceiling_thresholds: Record<string, number> | null;
  test_exempt_start: boolean;
  /** Failing the baseline floor (ladder top / eligibility limit) yields
   *  the not-right-plan state, never a zero baseline (§5.2.1). */
  not_right_plan_on_baseline_failure: boolean;
  tracking_only_present: boolean; // the row records tracking-only numbers (§5.2.1)
}

export interface MoveDef {
  move_id: string;
  name: string;
  role: string | null;
  ladder: string[]; // easier → harder steps, in the row's words
  toggle: { flagship_addable: boolean; recommendation: string | null };
  alternation_membership: string | null; // variant id this move belongs to, if any
}

export interface AlternationTemplate {
  name: string;
  variants: { variant_id: string; label: string }[]; // ordered (A, B)
  test_linkage: "variants_are_test_variables" | "training_only";
}

export interface FinishRule {
  counted_weeks: number;
  max_calendar_weeks: number;
  pause_max_weeks: number;
  claim_window_days: number;
  retest_deadline_days: number;
}

export interface OpenItem {
  item: string;
  type: "gavin_material" | "gavin_decision" | "legal_review" | "build";
  blocks_sale: boolean;
}

/** The normalized catalog row — the plan (§5.1.1). Produced by the loader
 *  in catalog.ts from the catalog JSON (the synced goal-files catalog, or
 *  any row set in the same shape). Extension fields (moves, alternation
 *  template, predicates, thresholds) ride the same JSON as data; a row
 *  without them is a valid row with empty machinery, never a code path. */
export interface ShelfPlanRow {
  id: string;
  working_name: string;
  name: string | null; // customer-facing; null until Gavin names it — no engine reads it for logic
  content_ref: string;
  content_version: number;
  evidence_date: string | null;
  applicability: string;
  maturity: string;
  boundary_wording: string;
  problem: string;
  problem_taxonomy_ids: string[];
  eligibility: string | null;
  shape: {
    on_ramp_weeks: number;
    days_per_week: number[];
    session_minutes: [number, number] | null;
    schedules: string[];
  };
  moves: MoveDef[];
  log_fields: string[];
  test: TestDef;
  finish_rule: FinishRule;
  guarantee_state: "active" | "parked"; // §5.2.6/§5.7 — gated independently of shelf state
  test_exempt_start: boolean;
  ceiling_baseline: boolean; // the row offers the ceiling-baseline state (§5.2.5)
  toggle_session_counting: "counts" | "never" | "unconfirmed";
  alternation_template: AlternationTemplate | null;
  open_items: OpenItem[];
}

export type ShelfState = "blocked" | "parked" | "available";

/** A loaded catalog: rows plus the id index every surface reads. */
export interface ShelfCatalog {
  rows: ShelfPlanRow[];
  byId: Map<string, ShelfPlanRow>;
}

// ——— Member-plan records (§5.2.2, §5.6) ———

export type InstanceState =
  | "owned_not_started"
  | "training"
  | "not_right_plan"
  | "finished"
  | "window_expired";

export type TestState =
  | "setup_pending"
  | "baselined"
  | "rebaseline_required"
  | "ceiling_baseline"
  | "exempt"
  | "not_right_plan"
  | "retest_due"
  | "retested"
  | "verdict_recorded";

export interface ComparisonEntry {
  variable_id: string;
  baseline: number;
  retest: number;
  direction: Direction;
  improved: boolean;
  /** Why the raw comparison did or did not count (predicate outcomes). */
  note: string | null;
}

export interface TestRecord {
  state: TestState;
  baseline_date: string | null;
  locked_conditions: Record<string, string | number>;
  baseline_values: Record<string, number> | null;
  retest_values: Record<string, number> | null;
  retest_date: string | null;
  comparison: ComparisonEntry[] | null;
  comparison_state: "ran" | "cannot_run" | null;
  verdict: "progress" | "no_improvement" | null;
  rule_citation: string | null; // the comparison rule the verdict ran under (§5.2.4)
  postponements: { date: string; kind: "symptom" | "void" }[];
  extension_used: boolean;
  last_baseline_attempt_date: string | null;
  effective_caps: Record<string, number | null>; // per-variable caps in force (raised cap lands here)
}

export interface PlanInstance {
  instance_id: string;
  business_id: string;
  person_id: string;
  account_id: string;
  plan_id: string;
  row_version: number; // pinned at baseline (§5.1.3); pre-baseline instances pin at creation
  source_purchase_ref: string;
  price_paid: number;
  purchased_at: string; // ISO date
  state: InstanceState;
  frequency_per_week: number | null; // locked at baseline (§4.1)
  day1: string | null;
  test: TestRecord;
  pause: { start: string; end: string; days: number } | null;
  finish_date: string | null;
  finish_fired: boolean;
  claim: { opens_at: string; closes_at: string; claimed_at: string | null } | null;
  alternation_next_index: number;
  created_at: string;
}

export interface SessionRecord {
  instance_id: string;
  date: string; // ISO date
  via: "standalone" | "toggled";
  fully_logged: boolean;
  fields_present: string[];
  variant_id: string | null; // the alternation variant this session ran, if any
  focus: string | null; // actual focus when the pattern was interrupted (§5.5.2)
  counted: boolean; // derived at write time from the row's counting rule
}

export interface AwardRecord {
  person_id: string;
  plan_id: string;
  awarded_at: string;
  expires_at: string; // standing 6-month expiry, from config (§5.6.3)
  state: "earned";
}

// ——— The §5.3 event interface ———

export type ShelfEventType =
  | "plan_finished"
  | "guarantee_claimable"
  | "guarantee_claimed"
  | "promo_completed";

export interface ShelfEvent {
  event_id: string;
  type: ShelfEventType;
  business_id: string;
  person_id: string;
  account_id: string;
  plan_id: string;
  instance_id: string;
  source_purchase_ref: string;
  amount_basis: number; // price actually paid, read from the purchase record — never list, never plan data
  at: string; // ISO date
  evidence: Record<string, unknown>; // the record the event rests on (verdict, finish, claim…)
}

export interface PlanUpdateEvent {
  event_id: string;
  plan_id: string;
  content_version: number;
  audience_person_ids: string[]; // computed from ownership records at send time (§5.6.5)
  at: string;
}
