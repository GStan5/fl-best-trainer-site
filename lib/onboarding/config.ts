// Onboarding + quiz Profile config (Gate 3 spec): every question, rule,
// trigger, and default is data here — the flows read rows, never literals
// (Principle 25; spec AC-24). DEFAULT-PENDING-GAVIN values carry the DF
// numbers from the spec §7; Gavin accepted DF-1…DF-8 as specced on
// 2026-12-21 (Decision 1), so the defaults below are the ruled build.

import type { ProblemRow } from "./problems";
import { PROBLEM_LIST } from "./problems";

// ——— PAR-Q+ (the screen of record; spec §2.2 A2) ———

export interface ParqQuestion {
  id: string;
  text: string;
  /** A YES to a gate question stops the flow (doctor-first path). */
  gate: boolean;
  /** A YES to a recommendation question continues with the doctor
   *  recommendation raised (clear_doctor_recommended). */
  recommendation: boolean;
}

/** The seven PAR-Q+ questions (2021 form), in order. Gate mapping is the
 *  adopted medical package: chest pain, dizziness/fainting, and
 *  medically-supervised-only stop the flow; every other YES raises the
 *  doctor-clearance recommendation without gating. */
export const PARQ_QUESTIONS: ParqQuestion[] = [
  { id: "parq1_heart_condition", text: "Has your doctor ever said you have a heart condition or high blood pressure?", gate: false, recommendation: true },
  { id: "parq2_chest_pain", text: "Do you feel pain in your chest at rest, during your daily activities, or when you do physical activity?", gate: true, recommendation: false },
  { id: "parq3_dizziness", text: "Do you lose your balance because of dizziness, or have you lost consciousness in the last 12 months?", gate: true, recommendation: false },
  { id: "parq4_chronic_condition", text: "Have you ever been diagnosed with another chronic medical condition (other than heart disease or high blood pressure)?", gate: false, recommendation: true },
  { id: "parq5_medication", text: "Are you currently taking prescribed medications for a chronic medical condition?", gate: false, recommendation: true },
  { id: "parq6_bone_joint", text: "Do you currently have — or have you had in the past 12 months — a bone, joint, or soft tissue problem that could be made worse by becoming more physically active?", gate: false, recommendation: true },
  { id: "parq7_supervised_only", text: "Has your doctor ever said you should only do medically supervised physical activity?", gate: true, recommendation: false },
];

// ——— Triggers (spec §2.1): door → onboarding variant ———

export type OnboardingVariant = "full_with_side_plan" | "full" | "side_plan" | "light" | "trial" | "starter";

export interface TriggerRow {
  trigger: string;
  door: string;
  variant: OnboardingVariant;
}

/** T1–T10 are the spec's table. T11 is the D-06 build addition (Starter
 *  buyers get the same screening inside this build) — the spec amendment
 *  recording T11 is owed to the spec's owner; the row ships because D-06
 *  decided the behaviour, and this comment is its paper trail. */
export const TRIGGERS: TriggerRow[] = [
  { trigger: "T1", door: "package_list", variant: "full_with_side_plan" },
  { trigger: "T2", door: "program_only_list", variant: "full" },
  { trigger: "T3", door: "package_window", variant: "full_with_side_plan" },
  { trigger: "T4", door: "program_only_window", variant: "full" },
  { trigger: "T5", door: "trial_finisher_window_package", variant: "full_with_side_plan" },
  { trigger: "T6_package", door: "package_completer", variant: "full_with_side_plan" },
  { trigger: "T6_program", door: "program_only_completer", variant: "full" },
  { trigger: "T7", door: "package_promo", variant: "full_with_side_plan" },
  { trigger: "T8", door: "side_plan_purchase", variant: "side_plan" },
  { trigger: "T9", door: "membership_start", variant: "light" },
  { trigger: "T10", door: "trial_start", variant: "trial" },
  { trigger: "T11", door: "starter_purchase", variant: "starter" },
];

/** The steps each variant runs, in order (spec §2.2/§2.4/§2.5). */
export const VARIANT_STEPS: Record<OnboardingVariant, string[]> = {
  full_with_side_plan: ["A1", "A2", "A3", "A4", "A5", "A6"],
  full: ["A1", "A2", "A3", "A5", "A6"],
  side_plan: ["A1", "A2", "A3_side", "A6_side"],
  light: ["A1", "A2", "A5"],
  trial: ["A1", "A2", "A3", "A5", "A6"],
  starter: ["A1", "A2", "A3", "A6"],
};

/** Steps that may be skipped (spec §2.6): A3 (baseline defers to Day 1)
 *  and A4 (choice banks). A1 and A2 can never be skipped. */
export const SKIPPABLE_STEPS = ["A3", "A4"];

// ——— Equipment profile (spec A5) ———

export interface EquipmentOption {
  id: string;
  label: string;
  /** Skeleton equipment ids the choice writes (equipment-profiles.ts). */
  equipment: string[];
  /** The plain-words answer shown back to the member. */
  shown_back: string;
}

export const EQUIPMENT_OPTIONS: EquipmentOption[] = [
  { id: "nothing", label: "Nothing yet", equipment: [], shown_back: "Your program starts with bodyweight and a chair. Nothing to buy." },
  { id: "bands", label: "Bands", equipment: ["band"], shown_back: "Your program is set up for your bands." },
  { id: "dumbbells", label: "A few dumbbells", equipment: ["dumbbell"], shown_back: "Your program is set up for your dumbbells." },
  { id: "home_setup", label: "A home setup (dumbbells and bands)", equipment: ["dumbbell", "band"], shown_back: "Your program is set up for your home setup." },
  { id: "gym", label: "Gym access", equipment: ["dumbbell", "band"], shown_back: "Your program is set up for the gym." },
];

export const TRAINING_PLACES = ["home", "hotel", "outside", "gym"] as const;

/** Quiz Q3 experience → skeleton level seed (adaptation step 2). */
export const LEVEL_SEED: Record<string, number> = { never: 1, long_ago: 2, train_now: 3 };

// ——— The DF defaults, as ruled 2026-12-21 ———

export const ONBOARDING_CONFIG = {
  /** DF-5: the buyer picks a baseline day inside this many days. */
  baseline_pick_window_days: 3,
  /** DF-6: a skipped A4 choice banks, pickable any time, never expiring. */
  free_plan_banked_never_expires: true,
  /** D-07 screen lifecycle: a recorded screen stays valid this long. */
  screen_valid_months: 12,
  /** DF-2: the /flagship "not sure? take the check" link — config flag,
   *  default OFF (the adopted hero flow is unchanged until Gavin rules). */
  flagship_quiz_link_enabled: false,
  /** The quiz is lead magnet #4 (spec §3.1). */
  quiz_magnet_registry_id: 4,
  problems: PROBLEM_LIST as ProblemRow[],
};
