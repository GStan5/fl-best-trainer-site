// Equipment profiles — preview slice (Flagship delivery preview).
// Data/config only: the profile definitions live here as named rows, never
// scattered through JSX (Principle 25: no hardcoding in the page).
// The equipment ids are exactly the catalog's existing vocabulary — the
// catalog (data.ts) only ever requires "dumbbell" and "band"; every other
// exercise is bodyweight (equipment_required: []). No new ids are invented.
//
// A profile is just a named equipment list. Applying one sets
// member.profile.equipment and the EXISTING engine (engine.ts renderDay /
// eligibility) re-resolves the day — this module changes no engine behaviour.

import { CONFIG } from "./config";
import type { MemberState } from "./types";

export interface EquipmentProfile {
  id: string;
  /** Member-facing label, exactly as shown in the picker. */
  label: string;
  /** Equipment ids from the catalog vocabulary, in authored order. */
  equipment: string[];
}

export const EQUIPMENT_PROFILES: EquipmentProfile[] = [
  { id: "home", label: "Home — dumbbells and bands", equipment: ["dumbbell", "band"] },
  { id: "bands-only", label: "Bands only", equipment: ["band"] },
  { id: "dumbbells-only", label: "Dumbbells only", equipment: ["dumbbell"] },
  { id: "none", label: "No equipment — hotel / outside / empty room", equipment: [] },
];

export function getEquipmentProfile(id: string): EquipmentProfile | undefined {
  return EQUIPMENT_PROFILES.find((p) => p.id === id);
}

/** The profile whose equipment list matches (order-insensitive), or null
 *  when the member's equipment is not one of the named profiles. */
export function profileIdForEquipment(equipment: string[]): string | null {
  const sorted = [...equipment].sort();
  const match = EQUIPMENT_PROFILES.find((p) => {
    const candidate = [...p.equipment].sort();
    return candidate.length === sorted.length && candidate.every((v, i) => v === sorted[i]);
  });
  return match?.id ?? null;
}

/** Return a NEW member with the profile's equipment applied. The input is
 *  not mutated, and nothing else changes — sessions, pain events, programs,
 *  unlock choices and every other field carry over by reference, so page
 *  state keyed elsewhere (e.g. logged sets per day) is untouched. An
 *  unknown profile id returns the member unchanged. */
export function applyEquipmentProfile(member: MemberState, profileId: string): MemberState {
  const profile = getEquipmentProfile(profileId);
  if (!profile) return member;
  return {
    ...member,
    profile: { ...member.profile, equipment: [...profile.equipment] },
  };
}

/** Plain member language for an entry the engine resolved through its
 *  no-equipment fallback. Driven ONLY by the engine's resolved reason
 *  (eligibility / RenderedEntry.reason === "no-equipment version") — never
 *  by a parallel check of equipment lists in the page. Returns null for
 *  every other reason, so non-fallback entries show no badge. */
export function noEquipmentFallbackNote(reason: string): string | null {
  return reason === "no-equipment version"
    ? "No-equipment version — because of your equipment choice"
    : null;
}

// Guard the config bound at module shape level (used by tests): the
// preview ships far below CONFIG.equipment_profiles_max.
export const EQUIPMENT_PROFILE_COUNT_WITHIN_MAX = EQUIPMENT_PROFILES.length <= CONFIG.equipment_profiles_max;
