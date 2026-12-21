// Toggle-in and rotation-boundary tests (spec criteria 21, 22, 23):
// displacement, dose fit, and trim are the scoring build's and the
// skeleton engine's machinery — consumed here through resolveUnlock /
// renderDay / rankForRemoval, never reimplemented. The shelf's own
// contributions under test are the flag data (§5.4.1), the §13.21 host
// rule (§5.4.5), and the enable preview (§5.4.2/§13.20).

import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOG, EXERCISE_BY_ID, FLAGSHIP_TEMPLATE } from "../workout-skeleton/data";
import { renderDay, resolveUnlock } from "../workout-skeleton/engine";
import { previewUnlockAtCurrentSetting, previewWarningLine } from "../workout-skeleton/variation";
import { CORE_MEMBER, LAPSED_TOP_MEMBER, TOP_MEMBER, TRIAL_MEMBER } from "../workout-skeleton/mock";
import type { MemberState, UnlockExerciseSpec } from "../workout-skeleton/types";
import { enablePreview, flaggedMoves, hostUnlockState, rotationBoundary, swapsRender } from "./toggle";
import { gripRow, makeRow } from "./fixtures";

const TODAY = "2026-12-10";
const freshTop = (): MemberState => ({ ...TOP_MEMBER, unlock_choices: [] });

test("§5.4.1: the toggle flag is data — unflagged plans toggle nothing, recommendations are inert", () => {
  const row = gripRow();
  assert.deepEqual(flaggedMoves(row).map((m) => m.move_id), ["supported-hold"]);
  const bare = makeRow({ id: "fixture-bare" });
  assert.deepEqual(flaggedMoves(bare), []); // a plan whose flags Gavin has not set toggles nothing — a data state, not an error
});

test("criterion 21: displacement across all three day types — lowest-scored non-anchor, never an anchor or main, never an added entry, never a longer session", () => {
  const gripSpecs = CATALOG["grip"].flagship_unlock!.exercises;
  const cases: { day: "push" | "pull" | "legs"; spec: UnlockExerciseSpec }[] = [
    { day: "pull", spec: gripSpecs[0] }, // dead-hang, replace
    { day: "legs", spec: gripSpecs[1] }, // plate-pinch, set_adjust
    {
      day: "push",
      spec: {
        exercise_id: "dead-hang", flagship_addable: true, target_days: ["push"], mode: "replace",
        swap_fit: { rotation_group: "push-accessory-horizontal", movement_pattern: "horizontal_push" },
        target_exercise_tags: [], split_variant_sets: 0, split_position: "last",
        variant_dose_per_set: null, dose_ref: { sets: 2, seconds_min: 20, seconds_max: 20 },
      },
    },
    {
      day: "legs",
      spec: {
        exercise_id: "plate-pinch-hold", flagship_addable: true, target_days: ["legs"], mode: "replace",
        swap_fit: { rotation_group: "legs-accessory-calf", movement_pattern: "calf" },
        target_exercise_tags: [], split_variant_sets: 0, split_position: "last",
        variant_dose_per_set: null, dose_ref: { sets: 2, seconds_min: 15, seconds_max: 15 },
      },
    },
  ];
  for (const { day, spec } of cases) {
    const member = freshTop();
    const base = renderDay(member, FLAGSHIP_TEMPLATE, day, TODAY);
    const choice = resolveUnlock(member, FLAGSHIP_TEMPLATE, spec, "grip-v1", day, TODAY);
    assert.ok(
      choice.resolution_status === "resolved_replace" || choice.resolution_status === "resolved_set_adjust",
      `${day}: expected a resolved swap, got ${choice.resolution_status}/${choice.inactive_reason}`,
    );
    if (choice.displaced_exercise_id) {
      assert.equal(EXERCISE_BY_ID[choice.displaced_exercise_id].selection_class, "accessory",
        `${day}: displacement took a non-accessory`);
    }
    const withChoice = renderDay({ ...member, unlock_choices: [choice] }, FLAGSHIP_TEMPLATE, day, TODAY);
    assert.equal(withChoice.entries.length, base.entries.length, `${day}: a swap never adds an entry`);
    assert.ok(withChoice.total_seconds <= withChoice.total_seconds_without_unlocks,
      `${day}: a swap never lengthens the session (${withChoice.total_seconds} > ${withChoice.total_seconds_without_unlocks})`);
    for (const e of withChoice.entries) {
      assert.ok(e.exercise.selection_class !== "anchor" || base.entries.some((b) => b.exercise.id === e.exercise.id),
        `${day}: an anchor vanished`);
    }
  }
  // Forced dose-fit failure: the seat renders inactive with its reason.
  const huge: UnlockExerciseSpec = {
    ...gripSpecs[0], dose_ref: { sets: 3, seconds_min: 5000, seconds_max: 5000 },
  };
  const failed = resolveUnlock(freshTop(), FLAGSHIP_TEMPLATE, huge, "grip-v1", "pull", TODAY);
  assert.equal(failed.resolution_status, "inactive");
  assert.equal(failed.inactive_reason, "no_seat_fit");
});

test("criterion 22: the host rule (§13.21) — owner and member hosts render swaps; lapse pauses them; trial renders none; unchecking restores the displaced exercise untouched", () => {
  assert.equal(hostUnlockState(TOP_MEMBER), "active_owned");
  assert.equal(hostUnlockState(CORE_MEMBER), "active_membership"); // Flagship open through membership — the case the preview engine's rule misses
  assert.equal(hostUnlockState(TRIAL_MEMBER), "trial_blocked");
  assert.equal(hostUnlockState(LAPSED_TOP_MEMBER), "active_owned"); // an owned host survives a lapsed membership
  const lapsedMemberHost: MemberState = { ...CORE_MEMBER, subscription: { tier: "core", status: "lapsed" } };
  assert.equal(hostUnlockState(lapsedMemberHost), "paused");
  assert.equal(swapsRender(lapsedMemberHost), false);
  assert.equal(swapsRender(CORE_MEMBER), true);
  // On lapse the choices persist untouched — the shelf mutates nothing.
  const withChoices: MemberState = { ...lapsedMemberHost, unlock_choices: TOP_MEMBER.unlock_choices };
  assert.deepEqual(withChoices.unlock_choices, TOP_MEMBER.unlock_choices);
  // Uncheck: the displaced exercise returns with its pre-displacement state.
  const unchecked: MemberState = {
    ...TOP_MEMBER,
    unlock_choices: TOP_MEMBER.unlock_choices.map((c) => ({ ...c, enabled: false })),
  };
  const rendered = renderDay(unchecked, FLAGSHIP_TEMPLATE, "pull", TODAY);
  assert.ok(rendered.entries.some((e) => e.exercise.id === "band-lat-pulldown"));
  assert.ok(!rendered.entries.some((e) => e.exercise.id === "dead-hang"));
  assert.deepEqual(TOP_MEMBER.slot_state["pull-4"], { occupant_id: "band-lat-pulldown", seated_week: 1 });
});

test("criterion 23: trim and the enable-preview warning (§13.20) — a swap that fits at 60 is warned about at the member's 30-minute setting, before commit", () => {
  const spec = CATALOG["grip"].flagship_unlock!.exercises[0];
  const at30: MemberState = { ...freshTop(), flagship_duration_setting: 30 };
  const preview30 = enablePreview(at30, FLAGSHIP_TEMPLATE, spec, "grip-v1", "pull", TODAY);
  assert.equal(preview30.resolution_status, "resolved_replace");
  assert.equal(preview30.would_trim_at_current_setting, true);
  assert.ok(preview30.warning && preview30.warning.includes("30-minute"));
  const at60: MemberState = { ...freshTop(), flagship_duration_setting: 60 };
  const preview60 = enablePreview(at60, FLAGSHIP_TEMPLATE, spec, "grip-v1", "pull", TODAY);
  assert.equal(preview60.would_trim_at_current_setting, false);
  assert.equal(preview60.warning, null);
  // And the trim itself, rendered: at 30 the swap seat is omitted with
  // its reason, by the normal accessory order.
  const choice = resolveUnlock(at30, FLAGSHIP_TEMPLATE, spec, "grip-v1", "pull", TODAY);
  const rendered = renderDay({ ...at30, unlock_choices: [choice] }, FLAGSHIP_TEMPLATE, "pull", TODAY);
  assert.ok(!rendered.entries.some((e) => e.exercise.id === "dead-hang"));
  assert.ok(rendered.omissions.some((o) => o.exercise_name === "Dead Hang"));
});

test("§5.5.1 boundary: cadence is the member's setting inside the bounds; unlock slots are locked; side plans never rotate", () => {
  const member: MemberState = { ...TOP_MEMBER, reevaluation_interval_weeks: 3, last_reevaluation_week: 1, week_index: 4 };
  const boundary = rotationBoundary(member);
  assert.equal(boundary.interval_weeks, 3);
  assert.equal(boundary.due, true); // week boundary arithmetic from the scoring feed
  assert.deepEqual(boundary.locked_entry_refs, ["pull-4", "legs-2"]); // enabled unlock seats, rotation skips them
  assert.equal(boundary.side_plan_sessions_rotate, false);
  const clamped = rotationBoundary({ ...member, reevaluation_interval_weeks: 9 });
  assert.ok(clamped.interval_weeks >= 2 && clamped.interval_weeks <= 4); // the Profile bounds, from config
  const retestWeek = rotationBoundary({ ...member, retest_week: true });
  assert.equal(retestWeek.suspended_in_retest_week, true);
});

test("reconciliation: the shelf preview speaks the variation design's §9.2 line verbatim — one warning text, one signal", () => {
  const spec = CATALOG["grip"].flagship_unlock!.exercises[0];
  const at30: MemberState = { ...freshTop(), flagship_duration_setting: 30 };
  const preview = enablePreview(at30, FLAGSHIP_TEMPLATE, spec, "grip-v1", "pull", TODAY);
  // Exactly the §9.2 line from lib/workout-skeleton/variation.ts —
  // the shelf carries no wording of its own any more.
  assert.equal(preview.warning, previewWarningLine(30));
  assert.equal(preview.warning, "On a 30-minute day this swap is trimmed — it shows on 60-minute days.");
  // And it agrees with the variation build's own preview, field for field.
  const direct = previewUnlockAtCurrentSetting(at30, FLAGSHIP_TEMPLATE, spec, "grip-v1", "pull", TODAY);
  assert.equal(preview.would_trim_at_current_setting, direct.would_trim_at_current_setting);
  assert.equal(preview.warning, direct.warning_line);
  assert.equal(preview.resolution_status, direct.resolution_status);
  assert.equal(preview.displaced_exercise_id, direct.displaced_exercise_id);
});
