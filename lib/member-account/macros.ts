// S-A13b (G1 plan Stage 3) — the per-meal macro log, per the
// A13a spec: the meal is the unit; entry is photo + confirmation
// in one short action; the photo pre-fills NOTHING (it is the
// member's record of the meal, never presented as a reading of
// it); no per-day roll-up is ever the record; the log is NOT a
// guarantee input and NOT a banking input — nothing outside this
// module reads it for any decision.

export interface MealEntry {
  meal_id: string;
  person_id: string;
  eaten_at: string; // ISO
  label: string;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  kcal: number;
  photo_ref: string | null;
  source: "photo_confirmed" | "manual";
  confirmed_at: string;
  /** Seconds the member took from starting the entry to the
   *  confirm tap — the A13a bound's raw material (median ≤ 60s
   *  across a walk's logs). */
  entry_seconds: number | null;
}

export interface MealDraft {
  label: string;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  kcal: number;
  photo_ref: string | null;
  entry_seconds?: number | null;
}

const entries = new Map<string, MealEntry[]>();

export function logMeal(personId: string, draft: MealDraft, now: number): MealEntry {
  for (const k of ["protein_g", "carbs_g", "fat_g", "kcal"] as const) {
    if (!Number.isFinite(draft[k]) || draft[k] < 0) {
      throw new Error(`meal numbers must be non-negative (got ${k}=${draft[k]})`);
    }
  }
  const entry: MealEntry = {
    meal_id: `meal-${personId}-${now}`,
    person_id: personId,
    eaten_at: new Date(now).toISOString(),
    label: draft.label,
    protein_g: draft.protein_g,
    carbs_g: draft.carbs_g,
    fat_g: draft.fat_g,
    kcal: draft.kcal,
    photo_ref: draft.photo_ref,
    // A photo attached means the flow was photo + confirmation;
    // the numbers are always the member's confirmed numbers.
    source: draft.photo_ref ? "photo_confirmed" : "manual",
    confirmed_at: new Date(now).toISOString(),
    entry_seconds: draft.entry_seconds ?? null,
  };
  const list = entries.get(personId) ?? [];
  list.push(entry);
  entries.set(personId, list);
  return entry;
}

/** The record as kept: the member's meals, newest first. There is
 *  deliberately no per-day aggregate here — a day view lists the
 *  day's meals, it never replaces them. */
export function mealsFor(personId: string): MealEntry[] {
  return [...(entries.get(personId) ?? [])].reverse();
}

export function mealsOnDay(personId: string, dayISO: string): MealEntry[] {
  return mealsFor(personId).filter((m) => m.eaten_at.slice(0, 10) === dayISO);
}

/** The A13a bound's evidence: the median entry time across the
 *  timed logs, and whether it meets the 60-second bound. */
export function entryTimeEvidence(personId: string): { timed_logs: number; median_seconds: number | null; within_bound: boolean | null } {
  const timed = (entries.get(personId) ?? []).map((m) => m.entry_seconds).filter((s): s is number => s !== null).sort((a, b) => a - b);
  if (timed.length === 0) return { timed_logs: 0, median_seconds: null, within_bound: null };
  const mid = Math.floor(timed.length / 2);
  const median = timed.length % 2 ? timed[mid] : (timed[mid - 1] + timed[mid]) / 2;
  return { timed_logs: timed.length, median_seconds: median, within_bound: median <= 60 };
}
