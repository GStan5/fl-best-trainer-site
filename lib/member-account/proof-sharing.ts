// S-A11a + S-A11b (G1 plan Stage 3) — proof sharing.
// A11a (launch-required): consent is captured AT retest
// submission — the only moment it can be collected — as a
// first-name-or-anonymous choice (or no consent at all).
// A11b: the display surface. Two records gate every render
// (§3.4 rules 4+5): a CONSENT record (the member's opt-in) AND a
// DISPLAY record (what is shown, where, the consent/source
// basis, the date verified — updated on every proof change).
// No result renders anywhere without both. When no consented
// proof exists, the surface's empty slot renders as an empty
// slot — never a placeholder testimonial, never invented proof.

export type ConsentChoice = "first_name" | "anonymous" | "none";

export interface ConsentRecord {
  person_id: string;
  retest_ref: string;
  choice: Exclude<ConsentChoice, "none">;
  first_name: string | null; // set only when choice = first_name
  captured_at: string;
}

export interface DisplayRecord {
  display_id: string;
  person_id: string;
  retest_ref: string;
  what_shown: string;
  where: string;
  basis: string; // the consent/source basis for this display
  verified_at: string;
}

export interface ProofDisplay {
  display_id: string;
  attribution: string; // first name, or "A member"
  lines: string[];
}

const consents = new Map<string, ConsentRecord>();
const displays = new Map<string, DisplayRecord>();

/** A11a — capture at the moment of retest submission. "none"
 *  records nothing displayable: no consent record is kept for a
 *  refusal beyond the absence itself. */
export function captureRetestConsent(input: {
  person_id: string;
  retest_ref: string;
  choice: ConsentChoice;
  first_name?: string | null;
  now: number;
}): ConsentRecord | null {
  if (input.choice === "none") return null;
  if (input.choice === "first_name" && !input.first_name) {
    throw new Error("a first-name consent needs the first name the member chose to show");
  }
  const record: ConsentRecord = {
    person_id: input.person_id,
    retest_ref: input.retest_ref,
    choice: input.choice,
    first_name: input.choice === "first_name" ? input.first_name! : null,
    captured_at: new Date(input.now).toISOString(),
  };
  consents.set(`${input.person_id}:${input.retest_ref}`, record);
  return record;
}

export function consentFor(personId: string, retestRef: string): ConsentRecord | null {
  return consents.get(`${personId}:${retestRef}`) ?? null;
}

/** A11b — register a display: every rendered testimonial gets
 *  its display record first (what, where, basis, verified date).
 *  Refused in the open without a consent record to rest on. */
export function registerDisplay(input: {
  person_id: string;
  retest_ref: string;
  what_shown: string;
  where: string;
  now: number;
}): DisplayRecord {
  const consent = consentFor(input.person_id, input.retest_ref);
  if (!consent) {
    throw new Error("no display without a consent record — consent capture (A11a) comes first");
  }
  const record: DisplayRecord = {
    display_id: `display-${input.person_id}-${input.retest_ref}-${input.where}`,
    person_id: input.person_id,
    retest_ref: input.retest_ref,
    what_shown: input.what_shown,
    where: input.where,
    basis: `member consent captured ${consent.captured_at} (choice: ${consent.choice})`,
    verified_at: new Date(input.now).toISOString(),
  };
  displays.set(record.display_id, record);
  return record;
}

/** What a surface may render for a display: the member's own
 *  numbers, attributed exactly as consented. Without a display
 *  record this returns null — the surface renders its empty
 *  slot instead. */
export function renderDisplay(displayId: string, proofLines: string[]): ProofDisplay | null {
  const record = displays.get(displayId);
  if (!record) return null;
  const consent = consentFor(record.person_id, record.retest_ref);
  if (!consent) return null;
  return {
    display_id: displayId,
    attribution: consent.choice === "first_name" ? consent.first_name! : "A member",
    lines: proofLines,
  };
}

/** The empty-slot behaviour, as a value surfaces can render:
 *  when no consented proof exists for a slot, the slot is EMPTY
 *  — labelled as a slot awaiting real proof, never filled with
 *  invented or borrowed proof. */
export function emptySlot(where: string): { where: string; state: "empty"; lines: string[] } {
  return { where, state: "empty", lines: [] };
}

export function displaysFor(personId: string): DisplayRecord[] {
  return [...displays.values()].filter((d) => d.person_id === personId);
}
