// What-Who-When angle tags (2026-12-03).
//
// One config home for the /start headline's identity, so the values
// are never hardcoded scattered across the page and the API. The
// /start page shows a single headline today ("Stay Strong, Steady,
// and Independent After 50") — there is no variant test yet; these
// tags simply record which headline/angle a lead saw and which
// Core Four cell they arrived through, so a future test has a clean
// baseline. No copy changes ride with this.
//
//   What  = angle_tag           (the promise angle)
//   Who   = core_four_cell      (cold/warm x 1-to-1/1-to-many)
//   When  = headline_variant_id (which version of the headline)

export const START_ANGLE_TAGS = {
  headline_variant_id: "start-h1-v1",
  angle_tag: "dream_future_self",
} as const;

// Allowlists the guide-signup API validates against. Anything off
// these lists stores as null — junk never pollutes the numbers, and
// a bad tag never blocks a signup (same shape as postId/source).
export const ALLOWED_HEADLINE_VARIANTS = [
  START_ANGLE_TAGS.headline_variant_id,
] as const;

export const ALLOWED_ANGLE_TAGS = [START_ANGLE_TAGS.angle_tag] as const;

export const CORE_FOUR_CELLS = [
  "cold_1_to_many",
  "cold_1_to_1",
  "warm_1_to_many",
  "warm_1_to_1",
] as const;

export type CoreFourCell = (typeof CORE_FOUR_CELLS)[number];

// utm_source -> Core Four cell. An explicit channel beats the
// postId fallback below: partner outreach is cold 1-to-1 even
// though it groups with the other cold sources, email is warm
// 1-to-many, and a referral/share is warm 1-to-1.
const UTM_SOURCE_TO_CORE_FOUR_CELL: Record<string, CoreFourCell> = {
  partner: "cold_1_to_1",
  search: "cold_1_to_many",
  google: "cold_1_to_many",
  blog: "cold_1_to_many",
  email: "warm_1_to_many",
  referral: "warm_1_to_1",
  share: "warm_1_to_1",
};

/**
 * Derive the Core Four cell from signup attribution.
 * A blog postId (reader arrived from a post) is cold 1-to-many
 * unless an explicit utm_source says otherwise. Unknown
 * attribution returns null — never fake a cell.
 */
export function deriveCoreFourCell(attribution: {
  postId?: string | null;
  utm_source?: string | null;
}): CoreFourCell | null {
  const utmSource = attribution.utm_source?.trim().toLowerCase();
  if (utmSource && UTM_SOURCE_TO_CORE_FOUR_CELL[utmSource]) {
    return UTM_SOURCE_TO_CORE_FOUR_CELL[utmSource];
  }
  if (attribution.postId?.trim()) {
    return "cold_1_to_many";
  }
  return null;
}

function normalizeAllowlisted<T extends string>(
  raw: unknown,
  allowed: readonly T[]
): T | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  return (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

export function normalizeHeadlineVariant(raw: unknown): string | null {
  return normalizeAllowlisted(raw, ALLOWED_HEADLINE_VARIANTS);
}

export function normalizeAngleTag(raw: unknown): string | null {
  return normalizeAllowlisted(raw, ALLOWED_ANGLE_TAGS);
}

export function normalizeCoreFourCell(raw: unknown): CoreFourCell | null {
  return normalizeAllowlisted(raw, CORE_FOUR_CELLS);
}
