// S-A4 wiring prep (G1 completion plan, Stage 0 item 3) — the no-BLOCKED
// scaffold, written against the plan's §4.1 DRAFT fallback table.
//
// The table below IS the §4.1 draft, transcribed. It is marked DRAFT FOR
// CORRECTION: Gavin's correction sitting amends the table, and this test
// forces the catalog wiring (data.ts fallback_by_profile / safe_variant_id)
// and the table to move together — a cell changed in one place and not the
// other fails here, by design. Nothing in this file invents an exercise:
// GAP cells are recorded as gaps, and the two carry cells whose candidate
// exists but cannot resolve yet are pinned OPEN with their reason.
//
// Full S-A4 (Stage 2) completes on the corrected table: every spine cell
// named, no GAPs, and the render-level carry dose case added once the
// day_fit question below is settled.

import { test } from "node:test";
import assert from "node:assert/strict";
import { EXERCISE_BY_ID, FLAGSHIP_TEMPLATE } from "./data";
import { eligibility, renderDay } from "./engine";
import { applyEquipmentProfile } from "./equipment-profiles";
import { CORE_MEMBER, TODAY } from "./mock";
import type { Template } from "./types";

// Cell states: "native" (the exercise itself works under the profile),
// an exercise id (the named fallback / safe variant), "GAP" (no honest
// substitute exists in the catalog — §4.1 records it, nobody invents one),
// "OPEN-DAYFIT" (a candidate is named, but it cannot resolve on Flagship
// days today — see the carry rows).
type Cell = "native" | "GAP" | "OPEN-DAYFIT" | string;

const DRAFT_TABLE: Record<string, { bands: Cell; dumbbells: Cell; none: Cell; safe: Cell }> = {
  "dumbbell-floor-press":    { bands: "band-chest-press", dumbbells: "native", none: "chair-push-up", safe: "wall-push-up" },
  "seated-db-shoulder-press":{ bands: "GAP", dumbbells: "native", none: "GAP", safe: "GAP" },
  "face-pull":               { bands: "native", dumbbells: "GAP", none: "GAP", safe: "GAP" },
  "one-arm-db-row":          { bands: "band-row", dumbbells: "native", none: "GAP", safe: "GAP" },
  "db-romanian-deadlift":    { bands: "GAP", dumbbells: "native", none: "GAP", safe: "GAP" },
  // The carry's candidate for bands / none / safe is the Supported
  // Single-Hand Hold — nearest in the catalog, named in §4.1 — but its
  // authored day_fit is the grip plan's "session", so it cannot resolve
  // on a Flagship day until Gavin's sitting settles that (extend the
  // hold's day_fit, or name a different movement). Pinned OPEN-DAYFIT.
  "farmer-carry":            { bands: "OPEN-DAYFIT", dumbbells: "native", none: "OPEN-DAYFIT", safe: "supported-single-hand-hold" },
};

const PROFILE_ID: Record<"bands" | "dumbbells" | "none", string> = {
  bands: "bands-only", dumbbells: "dumbbells-only", none: "none",
};

test("the draft table's named cells are wired in the catalog exactly, and every named target exists", () => {
  for (const [exerciseId, row] of Object.entries(DRAFT_TABLE)) {
    const exercise = EXERCISE_BY_ID[exerciseId];
    assert.ok(exercise, `${exerciseId} must exist in the catalog`);
    for (const key of ["bands", "dumbbells", "none"] as const) {
      const cell = row[key];
      const wired = exercise.fallback_by_profile[PROFILE_ID[key]];
      if (cell === "native" || cell === "GAP") {
        assert.equal(wired, undefined, `${exerciseId}/${key}: draft says ${cell}, catalog must wire no fallback`);
      } else if (cell === "OPEN-DAYFIT") {
        assert.equal(wired, "supported-single-hand-hold", `${exerciseId}/${key}: the named candidate must be the wired one`);
      } else {
        assert.equal(wired, cell, `${exerciseId}/${key}: catalog wiring must match the draft table`);
        assert.ok(EXERCISE_BY_ID[cell], `${exerciseId}/${key}: named fallback ${cell} must exist in the catalog`);
      }
    }
    if (row.safe !== "native" && row.safe !== "GAP") {
      assert.equal(exercise.safe_variant_id, row.safe, `${exerciseId}/safe: catalog wiring must match the draft table`);
      assert.ok(EXERCISE_BY_ID[row.safe], `${exerciseId}/safe: named variant ${row.safe} must exist in the catalog`);
    } else {
      assert.equal(exercise.safe_variant_id, null, `${exerciseId}/safe: draft says ${row.safe}, catalog must wire none`);
    }
  }
});

test("the GAP set is exactly §4.1's — a filled or new gap fails here until the table above is amended", () => {
  const gaps: string[] = [];
  for (const [exerciseId, row] of Object.entries(DRAFT_TABLE)) {
    for (const key of ["bands", "dumbbells", "none", "safe"] as const) {
      if (row[key] === "GAP") gaps.push(`${exerciseId}/${key}`);
    }
  }
  assert.deepEqual(gaps.sort(), [
    "db-romanian-deadlift/bands", "db-romanian-deadlift/none", "db-romanian-deadlift/safe",
    "face-pull/dumbbells", "face-pull/none", "face-pull/safe",
    "one-arm-db-row/none", "one-arm-db-row/safe",
    "seated-db-shoulder-press/bands", "seated-db-shoulder-press/none", "seated-db-shoulder-press/safe",
  ]);
});

test("home profile (dumbbells + bands): every Flagship day renders with no BLOCKED spine", () => {
  const member = applyEquipmentProfile(CORE_MEMBER, "home");
  for (const dayKey of ["push", "pull", "legs"] as const) {
    const result = renderDay(member, FLAGSHIP_TEMPLATE, dayKey, TODAY);
    assert.equal(result.blocked, null, `${dayKey} day must not block for the home profile`);
    assert.ok(result.entries.length > 0, `${dayKey} day must render entries`);
  }
});

test("named, resolvable fallbacks resolve through eligibility to the named exercise", () => {
  const cases: Array<[string, "bands" | "none", string, "push" | "pull"]> = [
    ["dumbbell-floor-press", "bands", "band-chest-press", "push"],
    ["dumbbell-floor-press", "none", "chair-push-up", "push"],
    ["one-arm-db-row", "bands", "band-row", "pull"],
  ];
  for (const [exerciseId, profile, expected, dayKey] of cases) {
    const member = applyEquipmentProfile(CORE_MEMBER, PROFILE_ID[profile]);
    const res = eligibility(member, EXERCISE_BY_ID[exerciseId], dayKey, TODAY);
    assert.equal(res.ok, true, `${exerciseId} under ${profile} must resolve`);
    assert.equal(res.resolved.id, expected, `${exerciseId} under ${profile} must resolve to ${expected}`);
  }
});

test("dose rule: a substitution renders the substitute's OWN dose_default, never the original's", () => {
  // One-entry templates isolate the dose rule from the GAP-blocked spine
  // entries that share the full push day.
  const pushOne: Template = {
    ...FLAGSHIP_TEMPLATE,
    days: [{ day_key: "push", entries: FLAGSHIP_TEMPLATE.days[0].entries.filter((e) => e.ref === "push-1") }],
  };
  // (b) Floor Press → Chair Push-Up (no equipment): the push-up's own
  // 2×10–15 renders, not the floor press's 3×8–12.
  const noneRender = renderDay(applyEquipmentProfile(CORE_MEMBER, "none"), pushOne, "push", TODAY);
  assert.equal(noneRender.blocked, null);
  assert.equal(noneRender.entries[0].exercise.id, "chair-push-up");
  assert.deepEqual(noneRender.entries[0].dose, EXERCISE_BY_ID["chair-push-up"].dose_default);
  assert.notDeepEqual(noneRender.entries[0].dose, EXERCISE_BY_ID["dumbbell-floor-press"].dose_default);
  // Bands-only: Floor Press → Band Chest Press, again the substitute's own dose.
  const bandRender = renderDay(applyEquipmentProfile(CORE_MEMBER, "bands-only"), pushOne, "push", TODAY);
  assert.equal(bandRender.blocked, null);
  assert.equal(bandRender.entries[0].exercise.id, "band-chest-press");
  assert.deepEqual(bandRender.entries[0].dose, EXERCISE_BY_ID["band-chest-press"].dose_default);
  // (a) The carry case is pinned at the value level until the day_fit
  // question settles: the hold's own dose — the one the rendered
  // substitution must carry — is the timed 3 × 20–20 seconds.
  assert.deepEqual(EXERCISE_BY_ID["supported-single-hand-hold"].dose_default, { sets: 3, seconds_min: 20, seconds_max: 20 });
});

test("open cells pinned: the carry's named candidate cannot resolve on a Flagship day today (day_fit), and GAP spine cells block by name", () => {
  const carry = EXERCISE_BY_ID["farmer-carry"];
  for (const profile of ["none", "bands-only"] as const) {
    const res = eligibility(applyEquipmentProfile(CORE_MEMBER, profile), carry, "push", TODAY);
    assert.equal(res.ok, false, `farmer-carry under ${profile} is an OPEN cell — if this now resolves, amend the draft table and add the render-level dose case`);
  }
  // A GAP spine cell blocks the day and names the exercise — the honest
  // failure the correction sitting removes by naming real substitutes.
  const nonePush = renderDay(applyEquipmentProfile(CORE_MEMBER, "none"), FLAGSHIP_TEMPLATE, "push", TODAY);
  assert.match(nonePush.blocked ?? "", /Seated Dumbbell Shoulder Press/);
  const dbPush = renderDay(applyEquipmentProfile(CORE_MEMBER, "dumbbells-only"), FLAGSHIP_TEMPLATE, "push", TODAY);
  assert.match(dbPush.blocked ?? "", /Face Pull/);
});
