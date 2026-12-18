// Toggle-in and the rotation boundary (§5.4/§5.5): what the shelf owns
// in the unlock mechanic — the flags, the host rule, the enable preview —
// plus the boundary it consumes from the scoring build. Displacement and
// ranking are the scoring build's (rankForRemoval / buildRemovalCandidate
// / resolveUnlock / renderDay are consumed, never reimplemented); dose
// fit is the engine's doseFits, consumed the same way.

import { FLAGSHIP_TEMPLATE } from "../workout-skeleton/data";
import { renderDay, resolveUnlock } from "../workout-skeleton/engine";
import { reevaluationDue, reevaluationIntervalWeeks } from "../workout-skeleton/scoring";
import type { MemberState, Template, UnlockExerciseSpec } from "../workout-skeleton/types";
import type { MoveDef, ShelfPlanRow } from "./types";

/** §5.4.1: the flag is data, per exercise-in-plan. It defaults false, is
 *  set by Gavin per exercise, and is never inferred. The recommendation
 *  text is visible to whoever sets the flag and inert to every engine. */
export function flaggedMoves(row: ShelfPlanRow): MoveDef[] {
  return row.moves.filter((m) => m.toggle.flagship_addable);
}

export type HostUnlockState =
  | "active_owned" // Flagship owned — unlocks run (§13.21)
  | "active_membership" // Flagship open through an active membership (§13.21)
  | "paused" // membership lapsed: choices persist, swaps stop rendering
  | "trial_blocked" // no unlocks during the trial (§13.13)
  | "none";

/** The host rule (§13.21, RESOLVED 2026-12-18 — a host rule, not an
 *  exception): unlocks render whenever the host is active for the
 *  person — Flagship owned, OR Flagship open through an active
 *  membership. This corrects the preview engine's unlockHostEligible,
 *  which implements the owned-host case only; the shelf's rule is the
 *  resolved one, and the correction is named here so the two are never
 *  confused. On lapse the state is "paused": choices persist untouched,
 *  swaps stop rendering, and the owned side plan keeps training
 *  standalone forever — nothing about a lapse touches the plan
 *  instance, its clock, or its test records (§5.4.5). */
export function hostUnlockState(member: MemberState): HostUnlockState {
  const flagship = member.entitlements.find(
    (e) => e.plan_ref === FLAGSHIP_TEMPLATE.id && e.status === "active",
  );
  if (flagship?.owned_forever) return "active_owned";
  if (flagship?.source === "trial") return "trial_blocked";
  if (flagship && member.subscription?.status === "active") return "active_membership";
  if (member.subscription?.status === "lapsed") return "paused";
  return "none";
}

/** Whether swaps render for this member today, per the host rule. */
export function swapsRender(member: MemberState): boolean {
  const state = hostUnlockState(member);
  return state === "active_owned" || state === "active_membership";
}

export interface EnablePreview {
  resolution_status: string;
  displaced_exercise_id: string | null;
  /** §13.20/§5.4.2: when the member's CURRENT duration setting would
   *  trim this swap, the preview says so before commit. The warning is
   *  computed by rendering the day at the member's own setting with the
   *  resolved choice in place — never suppressed, never post-hoc. */
  would_trim_at_current_setting: boolean;
  warning: string | null;
}

/** The enable preview (§5.4.2): resolve the swap at enable time through
 *  the skeleton's own resolution (which ranks displacement through the
 *  scoring build), then render the day at the member's current duration
 *  setting to learn whether the swap survives it. */
export function enablePreview(
  member: MemberState, flagship: Template, spec: UnlockExerciseSpec,
  sidePlanId: string, dayKey: "push" | "pull" | "legs", todayISO: string,
): EnablePreview {
  const choice = resolveUnlock(member, flagship, spec, sidePlanId, dayKey, todayISO);
  if (choice.resolution_status !== "resolved_replace" && choice.resolution_status !== "resolved_set_adjust") {
    return { resolution_status: choice.resolution_status, displaced_exercise_id: choice.displaced_exercise_id, would_trim_at_current_setting: false, warning: null };
  }
  const withChoice: MemberState = {
    ...member,
    unlock_choices: [...member.unlock_choices.filter((c) => !(c.side_plan_id === sidePlanId && c.exercise_id === spec.exercise_id)), choice],
  };
  const rendered = renderDay(withChoice, flagship, dayKey, todayISO);
  const present = rendered.entries.some((e) => e.exercise.id === spec.exercise_id);
  const wouldTrim = !present;
  return {
    resolution_status: choice.resolution_status,
    displaced_exercise_id: choice.displaced_exercise_id,
    would_trim_at_current_setting: wouldTrim,
    warning: wouldTrim
      ? `Heads up: at your ${member.flagship_duration_setting}-minute setting this swap is trimmed out to fit the day — it shows on longer days. (§13.20 warning)`
      : null,
  };
}

// ——— The rotation boundary (§5.5.1) ———

export interface RotationBoundary {
  /** The member's re-evaluation interval: their own setting inside the
   *  Profile bounds (the scoring build's feed, consumed). */
  interval_weeks: number;
  due: boolean;
  /** Rotation is suspended in a retest week (§15.4). */
  suspended_in_retest_week: boolean;
  /** Structurally exempt, whatever the cadence: anchors and main-class
   *  entries — named here as classes, enforced by the render pipeline. */
  exempt_selection_classes: string[];
  /** Unlock-occupied slots while the swap is enabled (§5.4.2/§13.6(a)):
   *  rotation skips them until the member unchecks. */
  locked_entry_refs: string[];
  /** §13.18: no rotation inside side plans, full stop. */
  side_plan_sessions_rotate: false;
}

/** The shelf's read of the rotation boundary: cadence and due-ness come
 *  from the scoring build's re-evaluation feed; the exemptions are the
 *  boundary the two builds share. Re-evaluation computes at the week
 *  boundary, never mid-week — the feed's week_index arithmetic is the
 *  mechanism, consumed as-is. */
export function rotationBoundary(member: MemberState): RotationBoundary {
  return {
    interval_weeks: reevaluationIntervalWeeks(member),
    due: reevaluationDue(member),
    suspended_in_retest_week: member.retest_week === true,
    exempt_selection_classes: ["anchor", "main"],
    locked_entry_refs: member.unlock_choices
      .filter((c) => c.enabled && c.target_entry_ref)
      .map((c) => c.target_entry_ref as string),
    side_plan_sessions_rotate: false,
  };
}
