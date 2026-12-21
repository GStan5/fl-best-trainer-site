// Tests for the equipment-profile preview slice.
// Run with the other skeleton tests:
//   npx tsc lib/workout-skeleton/*.ts --module commonjs --target es2020 \
//     --esModuleInterop --skipLibCheck --outDir /tmp/ws-delivery-build
//   node --test /tmp/ws-delivery-build/equipment-profiles.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EQUIPMENT_PROFILES, applyEquipmentProfile, getEquipmentProfile,
  noEquipmentFallbackNote, profileIdForEquipment,
} from "./equipment-profiles";
import { CONFIG } from "./config";
import { eligibility, renderDay } from "./engine";
import { EXERCISE_BY_ID, EXERCISES, FLAGSHIP_TEMPLATE } from "./data";
import { CORE_MEMBER, TODAY } from "./mock";
import type { Exercise, MemberState } from "./types";

const clone = (m: MemberState, patch: Partial<MemberState>): MemberState => ({ ...m, ...patch });

test("profiles: exactly the four decided profiles, with exact labels and equipment", () => {
  assert.deepEqual(
    EQUIPMENT_PROFILES.map((p) => [p.id, p.label, p.equipment]),
    [
      ["home", "Home — dumbbells and bands", ["dumbbell", "band"]],
      ["bands-only", "Bands only", ["band"]],
      ["dumbbells-only", "Dumbbells only", ["dumbbell"]],
      ["none", "No equipment — hotel / outside / empty room", []],
    ],
  );
  assert.equal(new Set(EQUIPMENT_PROFILES.map((p) => p.id)).size, EQUIPMENT_PROFILES.length);
  assert.ok(EQUIPMENT_PROFILES.length <= CONFIG.equipment_profiles_max);
});

test("profiles: equipment ids use only the catalog's existing vocabulary", () => {
  const catalogVocab = new Set(EXERCISES.flatMap((e) => e.equipment_required));
  assert.deepEqual([...catalogVocab].sort(), ["band", "dumbbell"]);
  for (const p of EQUIPMENT_PROFILES) {
    for (const eq of p.equipment) assert.ok(catalogVocab.has(eq), `${p.id} uses unknown equipment id ${eq}`);
  }
});

test("getEquipmentProfile / profileIdForEquipment: lookups are exact and order-insensitive", () => {
  assert.equal(getEquipmentProfile("home")?.label, "Home — dumbbells and bands");
  assert.equal(getEquipmentProfile("no-such-profile"), undefined);
  assert.equal(profileIdForEquipment(["dumbbell", "band"]), "home");
  assert.equal(profileIdForEquipment(["band", "dumbbell"]), "home");
  assert.equal(profileIdForEquipment(["band"]), "bands-only");
  assert.equal(profileIdForEquipment(["dumbbell"]), "dumbbells-only");
  assert.equal(profileIdForEquipment([]), "none");
  assert.equal(profileIdForEquipment(["kettlebell"]), null);
});

test("applyEquipmentProfile: sets equipment on a new member, mutates nothing, preserves the rest", () => {
  const before = JSON.parse(JSON.stringify(CORE_MEMBER)) as MemberState;
  const switched = applyEquipmentProfile(CORE_MEMBER, "none");
  assert.notEqual(switched, CORE_MEMBER);
  assert.deepEqual(switched.profile.equipment, []);
  assert.deepEqual(CORE_MEMBER, before, "the original member is untouched");
  // Everything the page keys off elsewhere carries over unchanged.
  assert.equal(switched.sessions, CORE_MEMBER.sessions);
  assert.equal(switched.unlock_choices, CORE_MEMBER.unlock_choices);
  assert.equal(switched.programs, CORE_MEMBER.programs);
  assert.equal(switched.flagship_duration_setting, CORE_MEMBER.flagship_duration_setting);
  assert.deepEqual(applyEquipmentProfile(CORE_MEMBER, "bands-only").profile.equipment, ["band"]);
  assert.equal(applyEquipmentProfile(CORE_MEMBER, "no-such-profile"), CORE_MEMBER);
});

test("engine re-render: switching profile re-resolves the day through the existing engine", () => {
  const home = renderDay(applyEquipmentProfile(CORE_MEMBER, "home"), FLAGSHIP_TEMPLATE, "push", TODAY);
  assert.equal(home.blocked, null);
  assert.ok(home.entries.some((e) => e.exercise.id === "dumbbell-floor-press"));
  // No equipment: the floor press now resolves to its §4.1 fallback
  // (chair-push-up), but the shoulder press still has no named substitute
  // (a recorded GAP), so the fail-closed spine rule still blocks the day —
  // the profile switch invents no substitute of its own.
  const none = renderDay(applyEquipmentProfile(CORE_MEMBER, "none"), FLAGSHIP_TEMPLATE, "push", TODAY);
  assert.ok(none.blocked !== null);
  assert.equal(none.entries.length, 0);
  // Bands only: check eligibility directly — the band anchor (face pull)
  // passes as itself, and the dumbbell press resolves through its
  // per-profile fallback to the band chest press (S-A4 wiring).
  const bandsOnly = applyEquipmentProfile(CORE_MEMBER, "bands-only");
  assert.equal(eligibility(bandsOnly, EXERCISE_BY_ID["face-pull"], "push", TODAY).ok, true);
  const press = eligibility(bandsOnly, EXERCISE_BY_ID["dumbbell-floor-press"], "push", TODAY);
  assert.equal(press.ok, true);
  assert.equal(press.resolved.id, "band-chest-press");
});

test("fallback marking is driven by the engine's resolved reason, not an equipment check", () => {
  assert.equal(
    noEquipmentFallbackNote("no-equipment version"),
    "No-equipment version — because of your equipment choice",
  );
  for (const other of ["in your program", "filled in from the same group", "substituted variant, for your safety", ""]) {
    assert.equal(noEquipmentFallbackNote(other), null, `no badge for reason ${JSON.stringify(other)}`);
  }
  // The engine itself resolves that reason: a (test-fixture) exercise that
  // requires a dumbbell and names an existing bodyweight fallback resolves
  // to the fallback, with the fallback reason, for a no-equipment member.
  const fixture: Exercise = {
    ...EXERCISE_BY_ID["chair-push-up"],
    id: "fixture-needs-dumbbell",
    equipment_required: ["dumbbell"],
    no_equipment_fallback_id: "wall-push-up",
    easier_variant_id: null,
  };
  const resolved = eligibility(applyEquipmentProfile(CORE_MEMBER, "none"), fixture, "push", TODAY);
  assert.equal(resolved.ok, true);
  assert.equal(resolved.resolved.id, "wall-push-up");
  assert.equal(resolved.reason, "no-equipment version");
  assert.ok(noEquipmentFallbackNote(resolved.reason) !== null);
  // And with the equipment present, the same exercise resolves as itself.
  const atHome = eligibility(applyEquipmentProfile(CORE_MEMBER, "home"), fixture, "push", TODAY);
  assert.equal(atHome.resolved.id, "fixture-needs-dumbbell");
  assert.equal(noEquipmentFallbackNote(atHome.reason), null);
});

test("profile switch preserves logged history (the seam for per-day set state)", () => {
  const withHistory = clone(CORE_MEMBER, { sessions: CORE_MEMBER.sessions });
  const switched = applyEquipmentProfile(withHistory, "dumbbells-only");
  assert.deepEqual(switched.sessions, withHistory.sessions);
  void withHistory;
});
