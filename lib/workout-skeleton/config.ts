// Named config — every tunable the skeleton uses (§3.4). No tunable lives in
// code or prose; values change here, as data, without touching the engine.

export const CONFIG = {
  rest_timer_increment_seconds: 15, // §6.3
  equipment_profiles_max: 10, // §3.2
  // DECIDED bounds (Gavin, 2026-12-09) as the control's three steps (§4.3)
  rest_preference_shorter: 0.75,
  rest_preference_as_written: 1.0,
  rest_preference_longer: 1.5,
  // Scoring (§15.3 step 4) — PROPOSED defaults, tuned as data
  problem_boost: 3,
  progression_boost: 1,
  joint_stress_penalty_high: -4,
  progression_window_days: 28,
  // Scoring algorithm (stan-spec-exercise-scoring §4) — every key below is a
  // PROPOSED default, DEFAULT-PENDING-GAVIN (spec §11 items 1, 4, 5, 6): the
  // values are starting points for the owner's tap, never decided values.
  // The keys and their meanings are what the spec fixes; the numbers tune here.
  goal_boost: 2, // §11 item 1 — PROPOSED
  settings_boost_exact: 1, // §11 item 1 — PROPOSED
  modification_stepdown_penalty: -2, // §11 item 1 — PROPOSED
  modification_window_days: 28, // §11 item 4 — PROPOSED (own key, not tied to progression_window_days)
  age_mismatch_penalty: -2, // §11 item 1 — PROPOSED
  time_pressure_penalty: -2, // §11 item 1 — PROPOSED
  time_entry_cap_share: 0.25, // §11 item 5 — PROPOSED
  reevaluation_interval_default_weeks: 3, // §11 item 6 — PROPOSED (inside the DECIDED 2–4 bounds)
  reevaluation_interval_min_weeks: 2, // DECIDED bounds (§13.16 as changed 2026-12-18)
  reevaluation_interval_max_weeks: 4, // DECIDED bounds (§13.16 as changed 2026-12-18)
  session_autoclose_hours: 24, // §6.4
  // Rotation (§15.4) — rule DECIDED; the two defaults below are PROPOSED (§13 item 16)
  rotation_min: 1,
  rotation_max: 2,
  rotation_min_exposures: 3,
  rotation_cooldown_weeks: 2,
  clearance_pending_remedy_days: 30, // §3.2
  pause_max_days: 28, // §3.2
  analytics_min_group_size: 10, // §9 gap 14
  swap_persistence_window_days: 28, // §5.5
  // Dose-fit floor (§5.3, added Round 13) — PROPOSED default
  swap_min_fit_ratio: 0.5,
  // 30/60 variation authoring budgets (workout-30-60-variation-design §2.5/§5)
  // — PROPOSED defaults, DEFAULT-PENDING-GAVIN (design §11 item 2): a day's
  // spine (at rest 1.0, range-max doses) may not exceed the 30-minute
  // setting, and the full day may not exceed the 60-minute setting, or the
  // template version cannot pin. The trim target itself is NOT a config
  // value: it is the member's duration_setting × 60, derived at render.
  variation_spine_max_seconds: 1800,
  variation_full_max_seconds: 3600,
} as const;

export type SkeletonConfig = typeof CONFIG;

// Age bands (stan-spec-exercise-scoring §4) — PROPOSED band set,
// DEFAULT-PENDING-GAVIN (§11 item 3). Band boundaries live here as data rows,
// never as literals in scoring code. A member below the first band's floor is
// in no band and age_fit records not_available.
export const AGE_BANDS = [
  { id: "under_50", min_age: 0, max_age: 49 },
  { id: "50_64", min_age: 50, max_age: 64 },
  { id: "65_79", min_age: 65, max_age: 79 },
  { id: "80_plus", min_age: 80, max_age: null as number | null },
] as const;

// The goals taxonomy (stan-spec-exercise-scoring §5.1.2, §10, §11 item 2):
// the closed list of member goals, in customer words — config CONTENT owned
// by the owner, governed exactly like the §13.17 problem taxonomy.
// EMPTY BY DEFAULT, deliberately: no entry is invented here. Until the
// taxonomy lands, goal_fit records not_available and contributes 0.
export const GOALS_TAXONOMY: string[] = [];
