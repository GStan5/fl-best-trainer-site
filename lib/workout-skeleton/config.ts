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
} as const;

export type SkeletonConfig = typeof CONFIG;
