// Client hub — config. Every tunable lives here (no hardcoded values in
// components). Spec: classes design §7 config discipline + §11.1 (location
// comes from the location record, never hardcoded in a page).

import type { CtaVariant, MuscleGroupId } from "./types";

/** The location record the day panel reads (§11.1/§11.7 — owed as a real
 *  config record in production; here it is the demo's single record). */
export const LOCATION_RECORD = {
  id: "longboat-key-bayfront",
  placeName: "Bayfront Park Recreation Center",
  town: "Longboat Key, FL",
  latitude: 27.3953,
  longitude: -82.6986,
  timezone: "America/New_York",
} as const;

/** Facts of record for the classes (classes design, header): the learn-more
 *  sheet reads these; in production, prices are read from the packages table. */
export const CLASS_FACTS = {
  cap: 5,
  singlePrice: 55,
  tenPackPrice: 400,
  tenPackOnlineFee: 20, // online total $420 — fee on the 10-pack only
  scheduleText: "Tuesday & Thursday 6:30 + 7:30 AM, Saturday 7:00 + 8:00 AM",
  cancelHours: 12,
} as const;

/**
 * WORKING VALUES — recovery-glow thresholds (routine input §13.3).
 * The real thresholds are rest/recovery rules owed by the routine model
 * (Bell's domain); they are NOT final and must never be presented as such.
 * Hours since a muscle group was last trained:
 *   < redUntilHours    → red    (just trained)
 *   < yellowUntilHours → yellow (resting)
 *   < greenUntilHours  → green  (still resting — green is NOT the go signal)
 *   otherwise          → none   (no glow = ready to train again, §13.1)
 */
export const GLOW_THRESHOLDS_WORKING_VALUES = {
  redUntilHours: 24,
  yellowUntilHours: 48,
  greenUntilHours: 72,
} as const;
export const GLOW_THRESHOLDS_LABEL =
  "Working values — the routine model's rest/recovery rules will set the real thresholds.";

/** Simplified user-facing muscle groups (routine input §11.3 — Gavin's list;
 *  chest, triceps, hamstrings, abs are the DRAFT COMPLETION of his "etc."). */
export const MUSCLE_GROUPS: { id: MuscleGroupId; label: string; side: "front" | "back" | "both" }[] = [
  { id: "shoulders", label: "Shoulders", side: "both" },
  { id: "chest", label: "Chest", side: "front" },
  { id: "triceps", label: "Triceps", side: "back" },
  { id: "biceps", label: "Biceps", side: "front" },
  { id: "forearms", label: "Forearms", side: "both" },
  { id: "grip", label: "Grip strength", side: "both" },
  { id: "upper-back", label: "Upper back", side: "back" },
  { id: "middle-back", label: "Middle back", side: "back" },
  { id: "lower-back", label: "Lower back", side: "back" },
  { id: "abs", label: "Abs", side: "front" },
  { id: "quads", label: "Quads", side: "front" },
  { id: "hamstrings", label: "Hamstrings", side: "back" },
  { id: "glutes", label: "Glutes", side: "back" },
  { id: "calves", label: "Calves", side: "both" },
];

/** CTA slot variants (§11.3). Each is a tracked piece (STAN-PP-49 pattern):
 *  shown / clicked / completed counted per piece; winners shown more. */
export const CTA_VARIANTS: CtaVariant[] = [
  { pieceId: "CTA-REV-01", action: "review", label: "Enjoying your classes? Leave us a Google review", sub: "It takes a minute — and it helps neighbours find us." },
  { pieceId: "CTA-SHARE-01", action: "share-progress", label: "Share your progress", sub: "Your numbers, your card — post it anywhere." },
  { pieceId: "CTA-REF-01", action: "refer", label: "Bring a friend to class", sub: "Save them a seat from your partner list." },
  { pieceId: "CTA-SEASON-01", action: "seasonal", label: "New Year, strong start", sub: "January sets are filling — your usual spot is yours to keep." },
];

/** Winner-weighting (§11.3): weight = 1 + completions × this factor, so a
 *  variant that gets completed earns proportionally more showings while
 *  every variant keeps a floor of 1 (never fully rotated out on day one). */
export const CTA_WINNER_WEIGHT_PER_COMPLETION = 2;
