// Workout Plan Skeleton — types (design: workout-plan-skeleton-design-DRAFT.md §3, §15.1)
// Preview build only. No database: member state is in-memory mock data behind
// the same shapes the design's tables define (a seam — see mock.ts).

export type WeightMode = "weighted" | "bodyweight" | "timed" | "distance";
export type SelectionClass = "anchor" | "main" | "accessory" | "unlock_only" | "test";
export type DayKey = "push" | "pull" | "legs" | "session";
export type Tier = "free" | "core" | "top" | "founding";
export type EntitlementSource = "purchase" | "trial" | "membership" | "free_side_plan_g77" | "guide";
export type EntitlementStatus = "active" | "lapsed" | "expired" | "refunded" | "revoked";
export type SupportLevel = "none" | "within_reach" | "hands_on";
export type ScreeningStatus = "not_started" | "passed" | "clearance_required" | "cleared";

export interface DoseRange {
  sets: number;
  reps_min?: number; reps_max?: number;
  seconds_min?: number; seconds_max?: number;
  steps_min?: number; steps_max?: number;
}

export interface InClassContent {
  explanation?: string;
  cues?: string;
  tips?: string;
  focuses?: string;
}

export interface Exercise {
  id: string;
  name: string | null; // null only while status is below "built" in real data
  simple_explanation: string;
  weight_mode: WeightMode;
  status: "designed" | "built" | "preview-proven" | "operating" | "proven";
  priority: number; // 1–10, authored (DECIDED scale, §15.2)
  selection_class: SelectionClass;
  rotation_group: string | null;
  day_fit: DayKey[] | "full_body"[];
  session_position: "opener" | "main" | "accessory" | "finisher";
  primary_muscle_group: string;
  secondary_muscle_groups: string[]; // data only — never displayed (§15.1, DECIDED)
  movement_pattern: string;
  equipment_required: string[];
  no_equipment_fallback_id: string | null;
  /** Per-profile fallbacks (S-A4 schema extension, G1 completion plan §4.1):
   *  keyed by equipment-profile id (equipment-profiles.ts) because the right
   *  substitute depends on what the member HAS — a bands-only member and a
   *  no-equipment member need different exercises. The single
   *  no_equipment_fallback_id above predates the profiles and remains as the
   *  legacy fallback when no per-profile row names one. Absent key = no
   *  fallback authored for that profile (a recorded GAP in fallbacks.test.ts,
   *  never a silent invention). */
  fallback_by_profile: Record<string, string>;
  level_min: number;
  level_max: number;
  easier_variant_id: string | null;
  harder_variant_id: string | null;
  unilateral: boolean;
  support_required: SupportLevel;
  joint_stress: Record<string, "low" | "moderate" | "high">;
  contraindication_tags: string[];
  problems_helped: string[];
  // Authored with the Bell pass (stan-spec-exercise-scoring §5.2) — judgement
  // as data, never algorithm special cases. null = not authored yet: the
  // component that reads the field scores 0 and records not_available.
  goals_helped: string[] | null; // read by goal_fit (§5.1.2)
  age_bands_suited: string[] | null; // read by age_fit (§5.1.8); [] = authored as suited to all bands
  effectiveness_rating: number | null; // 1–5 — the audit trail behind priority; the algorithm NEVER reads it (§5.2)
  skill_demand: "low" | "moderate" | "high" | null; // read only by the cold-start guard (§5.3 step 5)
  dose_default: DoseRange;
  rest_default_seconds: number;
  rest_safe_range_seconds: [number, number];
  seconds_per_unit_estimate: number; // unused for timed mode (§3.4)
  fatigue_cost: "low" | "moderate" | "high";
  tags: string[];
  boundary_wording: string | null;
  in_class: InClassContent | null; // premium layer 3 — null = renders nothing (fail closed)
  demo_media_ref: string | null; // Gavin material seam — never invented
  safe_variant_id: string | null;
  unlock_source_plan_id: string | null;
}

/** The 30/60 variation's authored seat distinction (variation design §2.4):
 *  on ACCESSORY entries only. `core` renders in both forms; `extended`
 *  renders in the 60 form only — it is not trimmed from the 30 form, it is
 *  not in the 30 form. Absent/null = core (authoring that predates the
 *  variation carries no extended seats). Spine entries (anchor/main class,
 *  opener position, variation_protected) never read this field. */
export type VariationRole = "core" | "extended";

export interface TemplateEntry {
  ref: string; // stable entry ref (the design's template_entry_ref)
  entry_kind: "fixed" | "slot";
  exercise_id: string | null; // required when fixed
  rotation_group: string | null; // slot only
  movement_pattern: string | null; // slot only
  dose: DoseRange; // for a slot, the dose the filled exercise inherits (§3.1)
  rest_seconds: number;
  variation_role?: VariationRole | null; // accessory entries only (variation design §2.4)
  variation_protected?: boolean; // authored protection — spine for trim (variation design §2.3, the abs block's home); PROPOSED default true for a day's abs block, DEFAULT-PENDING-GAVIN (§11 item 1)
}

export interface TestVariable {
  name: string;
  unit: string;
  direction: "higher_better" | "lower_better" | "guarded_lower";
  cap: number | null;
  floor: number | null; // required when direction = guarded_lower
  attempts: string;
  rounding: string;
  /** The stated conditions the test is performed under, rendered
   *  WITH the test wherever it appears (the standing
   *  test-conditions rule, plan A-05: every variable in every
   *  shipped test carries authored conditions, or an explicit
   *  recorded ruling of none — no shipped variable takes the
   *  ruling). The Balance template's locked-conditions pattern is
   *  the model. */
  conditions: string;
}

export interface Template {
  id: string;
  kind: "flagship" | "starter" | "guide" | "side_plan" | "membership_block";
  catalog_ref: string | null;
  version: number;
  block_weeks: number;
  days: { day_key: DayKey; entries: TemplateEntry[] }[];
  test_definition: { variables: TestVariable[]; baseline_timing: string; retest_timing: string } | null;
  boundary_wording: string | null; // the plan's boundary line, shown on the spot (§6.5)
}

export interface UnlockExerciseSpec {
  exercise_id: string;
  flagship_addable: boolean; // per-exercise, set by Gavin individually (DECIDED §5.2) — never automatic
  target_days: DayKey[];
  mode: "replace" | "set_adjust";
  swap_fit: { rotation_group: string; movement_pattern: string } | null; // replace mode
  target_exercise_tags: string[]; // set_adjust mode
  split_variant_sets: number; // set_adjust mode
  split_position: "last" | "first"; // closed enum (§5.2)
  variant_dose_per_set: { reps?: number; seconds?: number; steps?: number } | null; // set_adjust mode
  dose_ref: DoseRange; // replace mode: full dose must fit the seat (§5.3)
}

export interface CatalogRow {
  id: string;
  name: string;
  premium_class: boolean; // Gavin's per-plan call (§5.2)
  flagship_unlock: { exercises: UnlockExerciseSpec[] } | null;
  schedules: string[]; // canonical hyphenated spellings (§3.2)
  frequency_days_per_week: [number, number]; // DECIDED: side plans 1–2 (§13 item 12)
  session_minutes: [number, number]; // DECIDED: 5–15
  boundary_wording: string;
}

export interface Entitlement {
  plan_ref: string; // always a Template id (§3.2)
  source: EntitlementSource;
  owned_forever: boolean;
  status: EntitlementStatus;
  price_paid: number | null;
}

export interface Subscription {
  tier: Tier;
  status: "active" | "lapsed" | "cancelled";
}

export interface MemberProfile {
  level: number;
  reported_problems: string[];
  flagged_joints: string[];
  support_level: SupportLevel;
  equipment: string[];
  timezone: string;
  // Scoring seams (stan-spec-exercise-scoring §3.3): collected at onboarding,
  // never displayed. date_of_birth null = not wired yet → age_fit records
  // not_available. goals holds closed-taxonomy ids (config GOALS_TAXONOMY);
  // the taxonomy itself is the owner's call (§11 item 2) and ships empty.
  date_of_birth: string | null;
  goals: string[];
}

export interface Screening {
  status: ScreeningStatus;
  flags: string[];
  cleared_flags: string[];
}

export interface SetLog {
  exercise_id: string;
  template_entry_ref: string;
  weight: number | null; // null = blank = 0 / bodyweight (§6.2)
  reps?: number;
  seconds?: number;
  steps?: number;
  skipped: boolean;
  source: "template" | "unlock";
  // The design's §3.3 field (stan-spec-exercise-scoring §3.3/§5.1.6): set on
  // the sets of the exercise the member was swapped TO by a §9 gap 16
  // mid-session swap, naming the exercise they were swapped FROM. Absent/null
  // = no swap produced this set. This is the modification-event record the
  // scoring algorithm reads; until any event exists it records not_available.
  swapped_from_exercise_id?: string | null;
}

export interface SessionLog {
  date: string; // ISO date in the member's timezone
  day_key: DayKey;
  completion_state: "complete" | "partial" | "abandoned";
  boundary_stop: boolean;
  trial: boolean;
  sets: SetLog[];
}

export interface UnlockChoice {
  side_plan_id: string; // the side plan's Template id (§3.2)
  exercise_id: string;
  target_day: DayKey;
  enabled: boolean;
  mode: "replace" | "set_adjust";
  // Stored enable-time resolution (§3.2/§5.3) — the render never re-picks.
  target_entry_ref: string | null;
  displaced_exercise_id: string | null;
  resolution_status: "resolved_replace" | "resolved_set_adjust" | "badge_only" | "inactive";
  inactive_reason: "no_seat_free" | "no_seat_fit" | "no_target" | "target_too_few_sets" | "rollover_unresolved" | null;
  enabled_at: string;
  // Scoring evidence (stan-spec-exercise-scoring §5.6): the component record
  // for every candidate ranked at enable time, so the displacement can be
  // re-derived exactly as it was decided — plus the printed one-sentence
  // reason. Optional: resolutions stored before the scoring build carry none.
  candidate_records?: DisplacementCandidateRecord[];
  displacement_reason?: string | null;
}

/** One scored component (stan-spec-exercise-scoring §5.1/§5.6): the signed
 *  contribution, or not_available when the component's data seam is unbuilt —
 *  never a silent zero (§3.3). */
export type ScoreComponentValue = number | "not_available";

/** The stored component record (§5.6): every §5.1 component under its own
 *  name. joint_cost is stored as its signed contribution (the config penalty
 *  when it fires, else 0), so total is the plain sum of the rows. */
export interface ScoreBreakdown {
  priority: number;
  goal_fit: ScoreComponentValue;
  challenge_fit: ScoreComponentValue;
  progress_fit: ScoreComponentValue;
  settings_fit: ScoreComponentValue;
  modification_fit: ScoreComponentValue;
  time_fit: ScoreComponentValue;
  age_fit: ScoreComponentValue;
  joint_cost: ScoreComponentValue;
  total: number;
}

/** One candidate as ranked at a scoring moment (§5.6): its exercise, its
 *  stored components, and whether it was the one displaced. */
export interface DisplacementCandidateRecord {
  exercise_id: string;
  entry_ref: string | null;
  components: ScoreBreakdown;
  displaced: boolean;
}

/** One member_programs row's settings (§3.2): each program instance carries
 *  its OWN rest_preference — a member's Flagship preference and side-plan
 *  preference are independent (§4.3). */
export interface ProgramSettings {
  rest_preference: number; // bounded multiplier (§4.3); 1.0 unless active top tier
}

export interface PainEvent {
  exercise_id: string;
  date: string;
  kind: "sharp/boundary" | "sore/tired";
}

/** A pain event recorded against the whole day rather than one
 *  exercise (S-A6c): unnamed sharp pain, dizziness, or a failed
 *  form check reported in the weekly self-check. The engine's
 *  suppression reads this id as every exercise for that date — the
 *  day is suppressed, not one movement. */
export const DAY_LEVEL_PAIN_EXERCISE_ID = "day-level";

/** The page-level session model (§6.3): one entry per prescribed set, written
 *  on every Done. In production this is the session_logs/set_logs write; the
 *  preview holds the same model in page state (the declared seam, §3.2). */
export interface SessionSetState {
  weight: string;
  amount: string;
  accepted: boolean; // the grayed amount was deliberately accepted (rule 2b)
  done: boolean;
  doneWeight: number | null;
  doneAmount: number | null;
  skipped: boolean; // explicitly skipped by the member (§6.4)
}

export interface MemberState {
  id: string;
  label: string;
  profile: MemberProfile;
  screening: Screening;
  subscription: Subscription | null;
  entitlements: Entitlement[];
  flagship_duration_setting: 30 | 60; // G78: exactly two values, default 60 (DECIDED)
  programs: Record<string, ProgramSettings>; // member_programs rows, keyed by template id (§3.2)
  unlock_choices: UnlockChoice[];
  sessions: SessionLog[]; // history (set_logs grouped by session)
  pain_events: PainEvent[];
  week_index: number; // which block week the preview renders (rotation is week-boundary, §15.4)
  // Re-evaluation feed (stan-spec-exercise-scoring §5.5): the member's own
  // re-evaluation interval setting (the §13.16 client toggle), bounded by the
  // config min/max rows; absent = the config default. last_reevaluation_week
  // is the week of the member's last re-evaluation; absent = the program's
  // first week (the initial seating is the starting point).
  reevaluation_interval_weeks?: number;
  last_reevaluation_week?: number;
  retest_week?: boolean; // §15.4: rotation is SUSPENDED in retest weeks — the seated exercises stay put so the retest measures the same work
  // Rotation state — in production this is DERIVED from render_logs + set_logs
  // (§3.4/§15.4), never hand-kept; the mock carries the derived values directly.
  slot_state: Record<string, { occupant_id: string; seated_week: number }>;
  rotated_out: Record<string, number>; // exercise_id -> week it rotated out (cooldown source)
}

export interface RenderedEntry {
  entry_ref: string;
  exercise: Exercise;
  dose: DoseRange;
  rest_seconds: number; // rendered rest (§4.3 computation)
  entry_seconds: number; // §3.4 time model
  reason: string; // one sentence (§15.3 step 8)
  source: "template" | "unlock";
  source_plan_name: string | null; // badge for unlock rows
  effective_score: number; // the §5.1 total (kept in step with score_components.total)
  score_components: ScoreBreakdown; // components stored separately (§3.4 design; spec §5.6)
  variant_sets: { position: "last" | "first"; count: number; dose_per_set: { reps?: number; seconds?: number; steps?: number } } | null; // set_adjust
  displaced_exercise_id: string | null;
}

export interface RenderResult {
  day_key: DayKey;
  entries: RenderedEntry[];
  omissions: { entry_ref: string; exercise_name: string; reason: string }[];
  total_seconds: number;
  total_seconds_without_unlocks: number; // §5.3 before/after display
  blocked: string | null; // fail-closed spine block (§15.3 step 2) — plain reason, with remedy path
  spine_exceeds_setting: boolean; // §4.4: spine alone is longer than the chosen length — say so honestly
  new_this_week: { exercise_name: string; reason: string }[];
  daily_inactive: { exercise_id: string; reason: string }[];
  screening_blocked: boolean;
  /** The 30/60 form this render used (variation design §6 step 1). Null for
   *  every non-Flagship render: side-plan sessions never read the duration
   *  setting (§8's general rule), and a screening-blocked render has no form. */
  duration_form: 30 | 60 | null;
  /** Swap-occupied seats the trim removed on THIS render, each with its
   *  day-view companion line (variation design §9.3, draft copy). Structured
   *  data, not just the omission note, so a surface (or the enable preview)
   *  can tell "trimmed" apart from every other reason a swap is absent. */
  trimmed_swaps: { exercise_id: string; exercise_name: string; line: string }[];
}
