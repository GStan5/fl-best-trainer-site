// S-C8 launch-required subset — the founding wall's consent
// machinery (the C-08 design of record owns the record; the wall
// RENDER is owed post-launch and is not built here).
//
// The rules the design states:
// - A founder's name is listed only with consent. The record is
//   captured at founding settlement as an explicit opt-in —
//   default off: no answer at settlement means NO record, and no
//   record means never listed.
// - The member can change it at any time (grant / refuse /
//   revoke), effective on the next render.
// - A name listing is not a testimonial (it states membership,
//   not results), so the consent record governs — no results, no
//   numbers, no quotes ever ride the wall.
// - The wall's empty state is honest: with no consented names it
//   renders its empty line, never a seeded name.

import type { Registry, WallConsentRecord } from "./types";

function consents(r: Registry): Record<string, WallConsentRecord> {
  // Registries persisted before this field existed load without
  // it; the record set starts empty rather than crashing.
  r.wall_consents ??= {};
  return r.wall_consents;
}

/** Capture (or re-capture) a member's wall consent. Every capture
 *  replaces the record whole — the latest answer is the record. */
export function captureWallConsent(
  r: Registry, personId: string,
  consent: WallConsentRecord["consent"],
  at: string,
  source: WallConsentRecord["source"],
  displayName: string | null = null,
): WallConsentRecord {
  const record: WallConsentRecord = {
    person_id: personId, consent, captured_at: at, source,
    display_name: displayName?.trim() ? displayName.trim() : null,
  };
  consents(r)[personId] = record;
  return record;
}

export function wallConsentFor(r: Registry, personId: string): WallConsentRecord | null {
  return consents(r)[personId] ?? null;
}

/** What the wall may render: granted consents with a name, oldest
 *  capture first. Refused, revoked, and unrecorded founders are
 *  absent — absence is the default state of the wall. */
export function consentedWallEntries(r: Registry): { person_id: string; display_name: string }[] {
  return Object.values(consents(r))
    .filter((c) => c.consent === "granted" && c.display_name)
    .sort((a, b) => (a.captured_at < b.captured_at ? -1 : 1))
    .map((c) => ({ person_id: c.person_id, display_name: c.display_name as string }));
}
