// S-D5a (G1 plan Stage 5) — the safety/legal surfaces, built
// with placeholder-free structure: every surface the adopted
// medical safety package names carries a SLOT for counsel's
// text, and the slot is the build. Counsel's exact text is
// Decision 7's (engage counsel — Gavin's gate); S-D5b drops it
// in as content. Until then every slot's text is NULL — nothing
// customer-facing ships with invented legal text, and the
// launch checklist (§6 line 6) cannot pass while any slot is
// empty. The free guide's standard disclaimer is a separate,
// already-ruled item (Gavin, 2026-12-21: a standard disclaimer
// suffices for the FREE guide; lawyer review gates the PAID
// launch's waiver) — it is not one of these slots.

export interface LegalSlot {
  id: string;
  surface: string;
  kind: "disclaimer_line" | "full_page" | "waiver" | "parq_surface";
  /** Counsel's text. Null until S-D5b — never invented here. */
  text: string | null;
}

export const LEGAL_SLOTS: LegalSlot[] = [
  { id: "disclaimer-line-plan-pages", surface: "Every plan page", kind: "disclaimer_line", text: null },
  { id: "disclaimer-line-checkout", surface: "Checkout", kind: "disclaimer_line", text: null },
  { id: "disclaimer-line-first-workout", surface: "Before the first workout", kind: "disclaimer_line", text: null },
  { id: "disclaimer-page", surface: "/disclaimer", kind: "full_page", text: null },
  { id: "waiver-checkout", surface: "Checkout — one-tap waiver", kind: "waiver", text: null },
  { id: "parq-notice", surface: "PAR-Q+ surfaces (guide, onboarding, Starter, plan first workouts)", kind: "parq_surface", text: null },
];

/** §6 line 6's gate, as data: the legal line passes only when
 *  every slot carries counsel's text. */
export function legalChecklistState(): { pass: boolean; empty_slots: string[] } {
  const empty = LEGAL_SLOTS.filter((s) => s.text === null).map((s) => s.id);
  return { pass: empty.length === 0, empty_slots: empty };
}

export function slotById(id: string): LegalSlot {
  const slot = LEGAL_SLOTS.find((s) => s.id === id);
  if (!slot) throw new Error(`unknown legal slot ${id}`);
  return slot;
}
