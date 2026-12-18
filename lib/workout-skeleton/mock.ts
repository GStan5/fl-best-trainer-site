// Synthetic members for the preview (§10's fastest reversible test, extended).
// SEAM: in production these shapes are the design's member tables (§3.2) read
// from the database; the preview keeps them in memory — no database changes.

import type { MemberState, SessionLog, SetLog } from "./types";

const set = (exercise_id: string, template_entry_ref: string, vals: Partial<SetLog>): SetLog => ({
  exercise_id, template_entry_ref, weight: null, skipped: false, source: "template", ...vals,
});
const pushSession = (date: string, facePullWeight: number): SessionLog => ({
  date, day_key: "push", completion_state: "complete", boundary_stop: false, trial: false,
  sets: [
    set("chair-push-up", "push-4", { reps: 12 }), set("chair-push-up", "push-4", { reps: 11 }), set("chair-push-up", "push-4", { reps: 10 }),
    set("face-pull", "push-3", { weight: facePullWeight, reps: 15 }), set("face-pull", "push-3", { weight: facePullWeight, reps: 15 }), set("face-pull", "push-3", { weight: facePullWeight, reps: 15 }),
  ],
});

const baseProfile = {
  level: 2, reported_problems: [] as string[], flagged_joints: [] as string[],
  support_level: "within_reach" as const, equipment: ["dumbbell", "band"], timezone: "America/New_York",
  // Scoring seams (spec §3.3): unwired for the synthetic members — age_fit
  // records not_available and goal_fit waits on the owner's taxonomy.
  date_of_birth: null as string | null, goals: [] as string[],
};

export const TODAY = "2026-12-10";

export const TOP_MEMBER: MemberState = {
  id: "synthetic-top", label: "Top member — owns Flagship + Grip, unlocks on",
  profile: { ...baseProfile },
  screening: { status: "passed", flags: [], cleared_flags: [] },
  subscription: { tier: "top", status: "active" },
  entitlements: [
    { plan_ref: "flagship-v1", source: "purchase", owned_forever: true, status: "active", price_paid: 1200 },
    { plan_ref: "grip-v1", source: "purchase", owned_forever: true, status: "active", price_paid: 249 },
  ],
  flagship_duration_setting: 60,
  programs: { "flagship-v1": { rest_preference: 1.0 }, "grip-v1": { rest_preference: 1.0 }, "balance-v1": { rest_preference: 1.0 } },
  unlock_choices: [
    { side_plan_id: "grip-v1", exercise_id: "dead-hang", target_day: "pull", enabled: true, mode: "replace",
      target_entry_ref: "pull-4", displaced_exercise_id: "band-lat-pulldown",
      resolution_status: "resolved_replace", inactive_reason: null, enabled_at: "2026-12-08" },
    { side_plan_id: "grip-v1", exercise_id: "plate-pinch-hold", target_day: "legs", enabled: true, mode: "set_adjust",
      target_entry_ref: "legs-2", displaced_exercise_id: null,
      resolution_status: "resolved_set_adjust", inactive_reason: null, enabled_at: "2026-12-08" },
  ],
  sessions: [pushSession("2026-11-19", 15), pushSession("2026-11-26", 20), pushSession("2026-12-03", 20), pushSession("2026-12-06", 20)],
  pain_events: [],
  week_index: 4,
  slot_state: {
    "push-4": { occupant_id: "chair-push-up", seated_week: 1 },
    "pull-4": { occupant_id: "band-lat-pulldown", seated_week: 1 },
    "legs-4": { occupant_id: "standing-calf-raise", seated_week: 2 },
  },
  rotated_out: {},
};

export const CORE_MEMBER: MemberState = {
  id: "synthetic-core", label: "Core member — Flagship through membership, week 1",
  profile: { ...baseProfile },
  screening: { status: "passed", flags: [], cleared_flags: [] },
  subscription: { tier: "core", status: "active" },
  entitlements: [
    { plan_ref: "flagship-v1", source: "membership", owned_forever: false, status: "active", price_paid: null },
  ],
  flagship_duration_setting: 60,
  programs: { "flagship-v1": { rest_preference: 1.0 }, "grip-v1": { rest_preference: 1.0 }, "balance-v1": { rest_preference: 1.0 } },
  unlock_choices: [], sessions: [], pain_events: [],
  week_index: 1,
  slot_state: {
    "push-4": { occupant_id: "chair-push-up", seated_week: 1 },
    "pull-4": { occupant_id: "band-lat-pulldown", seated_week: 1 },
    "legs-4": { occupant_id: "standing-calf-raise", seated_week: 1 },
  },
  rotated_out: {},
};

export const TRIAL_MEMBER: MemberState = {
  id: "synthetic-trial", label: "Trial member — week 2 of the free Flagship trial",
  profile: { ...baseProfile },
  screening: { status: "passed", flags: [], cleared_flags: [] },
  subscription: null,
  entitlements: [
    { plan_ref: "flagship-v1", source: "trial", owned_forever: false, status: "active", price_paid: null },
  ],
  flagship_duration_setting: 60,
  programs: { "flagship-v1": { rest_preference: 1.0 }, "grip-v1": { rest_preference: 1.0 }, "balance-v1": { rest_preference: 1.0 } },
  unlock_choices: [],
  sessions: [{ ...pushSession("2026-12-06", 15), trial: true }],
  pain_events: [],
  week_index: 2,
  slot_state: {
    "push-4": { occupant_id: "chair-push-up", seated_week: 1 },
    "pull-4": { occupant_id: "band-lat-pulldown", seated_week: 1 },
    "legs-4": { occupant_id: "standing-calf-raise", seated_week: 1 },
  },
  rotated_out: {},
};

export const LAPSED_TOP_MEMBER: MemberState = {
  ...TOP_MEMBER,
  id: "synthetic-lapsed", label: "Lapsed Top member — owns Flagship, premium layers paused",
  subscription: { tier: "top", status: "lapsed" },
  unlock_choices: [], sessions: TOP_MEMBER.sessions, week_index: 4,
};

export const UNSCREENED_MEMBER: MemberState = {
  ...CORE_MEMBER,
  id: "synthetic-unscreened", label: "New owner — screening not done yet (gate demo)",
  screening: { status: "not_started", flags: [], cleared_flags: [] },
  entitlements: [
    { plan_ref: "flagship-v1", source: "purchase", owned_forever: true, status: "active", price_paid: 1200 },
  ],
  subscription: null,
};

export const MEMBERS: MemberState[] = [TOP_MEMBER, CORE_MEMBER, TRIAL_MEMBER, LAPSED_TOP_MEMBER, UNSCREENED_MEMBER];
