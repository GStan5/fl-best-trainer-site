// The 30/60-Minute Variation (workout-30-60-variation-design-DRAFT.md).
//
// One authored day, two forms. The author authors three kinds of seats —
// the spine (warm-up block, every main-class entry, the anchors, and
// variation_protected entries such as the abs block), core accessories,
// and extended accessories — and the member's duration_setting picks the
// form: 60 renders every seat, 30 renders the spine plus the core
// accessories. Inside either form, if the day still computes over the
// member's minutes, the scoring spec's normal-order trim removes whole
// accessories until it fits. No form, trim, or switch ever changes the
// sets, reps, or rest of an exercise that renders (design §1/§3).
//
// This module owns: the seat-kind rule (§2), the authoring validation
// (§5), and the enable preview's warning behaviour (§9). The render's
// form selection and trim live in engine.ts (§15.3 step 7), reading the
// seat kinds from here. The rest preference is a different axis entirely
// (§4): it composes with the toggle only through the §3.4 time model,
// and shorter rests never add exercises back.
//
// Every budget is a config row (config.ts) — the two variation budgets
// are PROPOSED defaults, DEFAULT-PENDING-GAVIN (design §11 item 2). No
// budget literal lives in this file or in the engine.

import { CONFIG } from "./config";
import { EXERCISE_BY_ID } from "./data";
import { entryTimeSeconds, renderDay, resolveUnlock } from "./engine";
import type {
  DayKey, DoseRange, Exercise, MemberState, Template, TemplateEntry,
  UnlockChoice, UnlockExerciseSpec,
} from "./types";

// ——— §2: the three kinds of seats ———

export type SeatKind = "spine" | "core" | "extended";

/** Which kind of seat an entry is, from authored data alone (§2.1/§2.4):
 *  spine when the entry is variation_protected, or its exercise is
 *  anchor/main class, or its exercise sits in the opener position (the
 *  warm-up block). Every other entry is an accessory seat, core unless
 *  authored extended. `exercise` may be null for a slot entry before its
 *  occupant is known — a slot's kind then rests on the entry's own data
 *  (its role, its protection flag), which is all a form selection needs:
 *  slot occupants are accessories by construction. For an unlock-occupied
 *  seat, callers pass the ENTRY's data with exercise null — the seat's
 *  authored kind governs, never the guest exercise's own classes. */
export function seatKindOf(entry: TemplateEntry, exercise: Exercise | null): SeatKind {
  if (entry.variation_protected === true) return "spine";
  if (exercise) {
    if (exercise.selection_class === "anchor" || exercise.selection_class === "main") return "spine";
    if (exercise.session_position === "opener") return "spine";
  }
  return entry.variation_role ?? "core";
}

export function isSpineEntry(entry: TemplateEntry, exercise: Exercise | null): boolean {
  return seatKindOf(entry, exercise) === "spine";
}

// ——— §5: authoring validation — both lengths provable before a pin ———

/** The §3.4 model's authoring reading of one entry's rest: rest preference
 *  1.0 (the member axis does not exist at authoring time), clamped to the
 *  exercise's authored safe range — the same clamp the render applies. */
function authoringRestSeconds(exercise: Exercise, entryRestSeconds: number): number {
  const [min, max] = exercise.rest_safe_range_seconds;
  return Math.min(max, Math.max(min, entryRestSeconds));
}

/** One entry's seconds under the authoring reading (rest 1.0, range-max
 *  doses — entryTimeSeconds already reads the range maximum). A slot entry
 *  is read at its pool's LONGEST member: the conservative reading, the
 *  only one under which the never-longer claim is provable for a seat
 *  whose occupant rotates. Null when the entry cannot be read at all
 *  (unknown exercise, empty pool) — validation reports it as an error. */
export function authoringEntrySeconds(
  entry: TemplateEntry,
  exerciseById: Record<string, Exercise> = EXERCISE_BY_ID,
): number | null {
  if (entry.entry_kind === "fixed") {
    const exercise = entry.exercise_id ? exerciseById[entry.exercise_id] : undefined;
    if (!exercise) return null;
    return entryTimeSeconds(exercise, entry.dose, authoringRestSeconds(exercise, entry.rest_seconds));
  }
  const pool = Object.values(exerciseById).filter((e) =>
    e.selection_class === "accessory" &&
    e.rotation_group === entry.rotation_group &&
    e.movement_pattern === entry.movement_pattern);
  if (pool.length === 0) return null;
  return Math.max(...pool.map((e) => entryTimeSeconds(e, entry.dose, authoringRestSeconds(e, entry.rest_seconds))));
}

export interface VariationAuthoringReport {
  /** False for non-Flagship templates: side-plan sessions have no 30/60
   *  form (§8), so the budgets do not apply to them. */
  applicable: boolean;
  ok: boolean;
  errors: string[];
  /** The binding (largest) per-day figures across the template's days. */
  spine_seconds: number;
  full_seconds: number;
}

/** The two §5 checks, per day: the spine (incl. protected entries) must
 *  compute to ≤ variation_spine_max_seconds, and the full day to ≤
 *  variation_full_max_seconds, both at rest 1.0 / range-max doses. A
 *  version that fails may not pin (§15.1's enforcement, extended). The
 *  budgets are inputs — config rows by default — so a budget change is a
 *  data edit, never a code change. Deliberately NOT required: that
 *  spine + core fit the short form. Core seats are eligible for it, not
 *  guaranteed a seat in it; the render's fit step handles the rest. */
export function validateVariationAuthoring(
  template: Template,
  exerciseById: Record<string, Exercise> = EXERCISE_BY_ID,
  budgets: { spine_max_seconds?: number; full_max_seconds?: number } = {},
): VariationAuthoringReport {
  const spineMax = budgets.spine_max_seconds ?? CONFIG.variation_spine_max_seconds;
  const fullMax = budgets.full_max_seconds ?? CONFIG.variation_full_max_seconds;
  if (template.kind !== "flagship") {
    return { applicable: false, ok: true, errors: [], spine_seconds: 0, full_seconds: 0 };
  }
  const errors: string[] = [];
  let spineWorst = 0;
  let fullWorst = 0;
  for (const day of template.days) {
    let spine = 0;
    let full = 0;
    for (const entry of day.entries) {
      const exercise = entry.entry_kind === "fixed" && entry.exercise_id
        ? exerciseById[entry.exercise_id] ?? null
        : null;
      if (entry.entry_kind === "fixed" && !exercise) {
        errors.push(`${day.day_key} entry ${entry.ref}: exercise ${entry.exercise_id} is not in the library — the day cannot be costed`);
        continue;
      }
      // variation_role is accessory-only data (§2.4): on a spine entry it
      // is an authoring contradiction — the role would never be read.
      if (entry.variation_role != null && seatKindOf(entry, exercise) === "spine") {
        errors.push(`${day.day_key} entry ${entry.ref}: variation_role is accessory-only data, but this entry is spine — the role would never be read`);
      }
      const seconds = authoringEntrySeconds(entry, exerciseById);
      if (seconds === null) {
        errors.push(`${day.day_key} entry ${entry.ref}: no pool exercise can fill this slot — the day cannot be costed`);
        continue;
      }
      full += seconds;
      if (seatKindOf(entry, exercise) === "spine") spine += seconds;
    }
    if (spine > spineMax) {
      errors.push(`${day.day_key}: the spine computes to ${spine}s, over variation_spine_max_seconds (${spineMax}s) — this day has no honest 30-minute form; rebalance the spine before it can pin`);
    }
    if (full > fullMax) {
      errors.push(`${day.day_key}: the full day computes to ${full}s, over variation_full_max_seconds (${fullMax}s) — the 60-minute form would trim on every render; rebalance the day before it can pin`);
    }
    spineWorst = Math.max(spineWorst, spine);
    fullWorst = Math.max(fullWorst, full);
  }
  return { applicable: true, ok: errors.length === 0, errors, spine_seconds: spineWorst, full_seconds: fullWorst };
}

// ——— §9: the enable-preview warning — exact behaviour ———

/** A dose in customer words, for the preview's swap line: "3 × 8–12 reps",
 *  "3 × 20 seconds", "3 × 40 steps". Range doses read as ranges; the
 *  render's arithmetic is a separate matter (§3.4 reads the maximum). */
export function formatDose(dose: DoseRange, exercise: Exercise): string {
  const span = (min?: number, max?: number) =>
    min !== undefined && max !== undefined && min !== max ? `${min}–${max}` : `${max ?? min ?? 0}`;
  if (exercise.weight_mode === "timed") return `${dose.sets} × ${span(dose.seconds_min, dose.seconds_max)} seconds`;
  if (exercise.weight_mode === "distance") return `${dose.sets} × ${span(dose.steps_min, dose.steps_max)} steps`;
  return `${dose.sets} × ${span(dose.reps_min, dose.reps_max)} reps`;
}

/** The §9.2 warning line, verbatim (DRAFT copy — Gavin approves final
 *  wording at content time; the first line is skeleton §5.3's existing
 *  preview line carried unchanged, the second its decided 60-setting
 *  variant). The line names the member's CURRENT setting, because the
 *  warning is computed from that setting's render (§9.1). */
export function previewWarningLine(setting: 30 | 60): string {
  return setting === 30
    ? "On a 30-minute day this swap is trimmed — it shows on 60-minute days."
    : "On a 60-minute day at your current rest setting this swap is trimmed — it shows when the day has room for it.";
}

/** The §9.3 day-view companion line (DRAFT copy, same approval): shown on
 *  any render where an enabled swap's seat was trimmed, in the form's own
 *  terms — the line names the setting that trimmed it. */
export function trimmedSwapDayLine(exerciseName: string, setting: 30 | 60): string {
  return setting === 30
    ? `${exerciseName} is trimmed on 30-minute days — it's back on your 60-minute days`
    : `${exerciseName} is trimmed on 60-minute days — it's back when the day has room for it`;
}

export interface UnlockPreviewResult {
  resolution_status: UnlockChoice["resolution_status"];
  displaced_exercise_id: string | null;
  /** The §5.3 swap line, with the dose named in the same line (DRAFT
   *  copy). Null when the swap does not resolve. */
  swap_line: string | null;
  /** The swap renders on today's day at the member's current setting. */
  applies_today: boolean;
  /** §9.1: the dry-run render at the member's CURRENT duration setting
   *  trims (or form-excludes) the seat this swap would occupy. */
  would_trim_at_current_setting: boolean;
  /** The §9.2 warning line when would_trim_at_current_setting, else null. */
  warning_line: string | null;
  /** The warning informs the tap; it never gates it (§9.1). Enabling is
   *  always permitted from a preview — this field exists so a surface
   *  can assert that rather than re-derive it. */
  blocks_enabling: false;
}

/** The skeleton-side enable preview (§5.3/§9): resolve the swap at enable
 *  time (the render never re-picks), then dry-run the day WITH the choice
 *  in place at the member's current duration setting. "Trimmed" is read
 *  from the render's own trimmed_swaps record — never inferred from the
 *  swap's mere absence, which has other honest causes (a dose-fit
 *  revalidation, a pain suppression) that are not the trim and must not
 *  wear the trim's warning. */
export function previewUnlockAtCurrentSetting(
  member: MemberState, flagship: Template, spec: UnlockExerciseSpec,
  sidePlanId: string, dayKey: DayKey, todayISO: string,
): UnlockPreviewResult {
  const choice = resolveUnlock(member, flagship, spec, sidePlanId, dayKey, todayISO);
  const base: UnlockPreviewResult = {
    resolution_status: choice.resolution_status,
    displaced_exercise_id: choice.displaced_exercise_id,
    swap_line: null, applies_today: false,
    would_trim_at_current_setting: false, warning_line: null,
    blocks_enabling: false,
  };
  if (choice.resolution_status !== "resolved_replace" && choice.resolution_status !== "resolved_set_adjust") {
    return base;
  }
  const unlockExercise = EXERCISE_BY_ID[spec.exercise_id];
  const day = flagship.days.find((d) => d.day_key === dayKey);
  const targetEntry = day?.entries.find((e) => e.ref === choice.target_entry_ref) ?? null;
  const targetExercise = targetEntry?.entry_kind === "fixed" && targetEntry.exercise_id
    ? EXERCISE_BY_ID[targetEntry.exercise_id]
    : null;
  // The §5.3 swap line stays the §5.3 line, unchanged, with the dose named
  // in the same line (§9.2). The set-adjust line is the same shape over
  // its own mechanic (draft copy, same approval).
  let swapLine: string | null = null;
  if (choice.mode === "replace" && choice.displaced_exercise_id) {
    const displaced = EXERCISE_BY_ID[choice.displaced_exercise_id];
    swapLine = `Replaces ${displaced?.name ?? choice.displaced_exercise_id} on your ${dayKey} day — ${formatDose(spec.dose_ref, unlockExercise)} — about the same length as your usual workout`;
  } else if (choice.mode === "set_adjust" && targetExercise) {
    swapLine = `Adds ${unlockExercise?.name ?? spec.exercise_id} to ${targetExercise.name ?? targetExercise.id} on your ${dayKey} day — about the same length as your usual workout`;
  }

  const withChoice: MemberState = {
    ...member,
    unlock_choices: [
      ...member.unlock_choices.filter((c) => !(c.side_plan_id === sidePlanId && c.exercise_id === spec.exercise_id && c.target_day === dayKey)),
      choice,
    ],
  };
  const rendered = renderDay(withChoice, flagship, dayKey, todayISO);
  const setting = member.flagship_duration_setting;
  let applies = false;
  let wouldTrim = false;
  if (choice.mode === "replace") {
    applies = rendered.entries.some((e) => e.source === "unlock" && e.exercise.id === spec.exercise_id);
    wouldTrim = !applies && rendered.trimmed_swaps.some((t) => t.exercise_id === spec.exercise_id);
  } else {
    const targetRow = rendered.entries.find((e) => e.entry_ref === choice.target_entry_ref);
    applies = !!targetRow && targetRow.variant_sets !== null;
    if (!applies && !targetRow && targetEntry) {
      // The target seat is absent from this render: trimmed out of it, or
      // never in this form (an extended seat on a 30-minute day, §7).
      // Either way the member's current setting hides the swap today —
      // the warning's exact job (§9.1).
      wouldTrim = rendered.omissions.some((o) => o.entry_ref === choice.target_entry_ref) ||
        (setting === 30 && seatKindOf(targetEntry, targetExercise) === "extended");
    }
  }
  return {
    ...base,
    swap_line: swapLine,
    applies_today: applies,
    would_trim_at_current_setting: wouldTrim,
    warning_line: wouldTrim ? previewWarningLine(setting) : null,
  };
}
