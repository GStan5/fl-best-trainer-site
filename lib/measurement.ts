// Stan measurement denominators (2026-12-03, preview).
//
// One config home for guide-funnel measurement: named denominators,
// allowlists, and the unknown/gated rules. Pure functions only — the
// API routes own storage, this file owns meaning.
//
// Denominators (named, never implied):
//   visitors  = /start page views recorded by the first-party beacon
//               (events: page = /start, event = view)
//   opt_ins   = guide signups recorded in leads (source = guide)
//   downloads = guide download clicks recorded on-page
//               (events: event = guide_download). Downloads from an
//               email link are not counted here; email data is gated
//               and stays blank until that gate clears.
//
// Honesty rules:
//   - Unknown attribution is null (rendered blank), never a faked
//     source, angle, or zero.
//   - A count is null when its data is unavailable or gated. A real
//     measured zero stays 0 — the two are never conflated.
//   - Gated channels (search console, partner, email) report blank
//     until their gate clears, even if a stray tagged row exists.

export const MEASUREMENT_EVENTS = [
  "view",
  "checkout_success",
  "guide_download",
] as const;
export type MeasurementEvent = (typeof MEASUREMENT_EVENTS)[number];

export const DOWNLOAD_SURFACES = ["start_success", "guide_popup"] as const;
export type DownloadSurface = (typeof DOWNLOAD_SURFACES)[number];

export const MEASUREMENT_SOURCES = [
  "blog",
  "search",
  "partner",
  "email",
  "referral",
  "share",
] as const;
export type MeasurementSource = (typeof MEASUREMENT_SOURCES)[number];

// Channels whose data is gated behind a separate approval/verification
// step. Their rows always report null counts (blank) in the summary.
export const GATED_CHANNELS = [
  { channel: "search_console", label: "Search Console" },
  { channel: "partner", label: "Partner" },
  { channel: "email", label: "Email" },
] as const;

const GATED_SOURCE_SET = new Set<string>(["partner", "email"]);

export const DENOMINATOR_DEFINITIONS = {
  visitors:
    "/start page views recorded by the first-party beacon (events page=/start, event=view)",
  opt_ins: "guide signups recorded in leads (source=guide)",
  downloads:
    "guide download clicks recorded on-page (events event=guide_download); email-link downloads are gated and blank",
} as const;

// utm_source -> measurement source. Anything off this map (and no
// blog postId) is unknown: null, never guessed.
const UTM_SOURCE_TO_MEASUREMENT_SOURCE: Record<string, MeasurementSource> = {
  blog: "blog",
  search: "search",
  google: "search",
  partner: "partner",
  email: "email",
  referral: "referral",
  share: "share",
};

export interface AttributionInput {
  postId?: string | null;
  hasPostId?: boolean;
  utm_source?: string | null;
}

/**
 * Derive the measurement source from attribution. An explicit
 * allowlisted utm_source beats the blog-post fallback. Unknown
 * attribution returns null.
 */
export function deriveMeasurementSource(
  attribution: AttributionInput
): MeasurementSource | null {
  const utmSource = attribution.utm_source?.trim().toLowerCase();
  if (utmSource && UTM_SOURCE_TO_MEASUREMENT_SOURCE[utmSource]) {
    return UTM_SOURCE_TO_MEASUREMENT_SOURCE[utmSource];
  }
  if (attribution.postId?.trim() || attribution.hasPostId) {
    return "blog";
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

export function normalizeMeasurementEvent(
  raw: unknown
): MeasurementEvent | null {
  return normalizeAllowlisted(raw, MEASUREMENT_EVENTS);
}

export function normalizeDownloadSurface(
  raw: unknown
): DownloadSurface | null {
  return normalizeAllowlisted(raw, DOWNLOAD_SURFACES);
}

export function normalizeMeasurementSource(
  raw: unknown
): MeasurementSource | null {
  return normalizeAllowlisted(raw, MEASUREMENT_SOURCES);
}

/** Rate with an honest blank: null when either side is unknown or
 *  the denominator is a measured zero (no rate exists yet). */
export function denominatorRate(
  numerator: number | null,
  denominator: number | null
): number | null {
  if (numerator === null || denominator === null || denominator === 0) {
    return null;
  }
  return numerator / denominator;
}

export interface DenominatorCounts {
  visitors: number | null;
  opt_ins: number | null;
  downloads: number | null;
}

export interface DenominatorRow extends DenominatorCounts {
  opt_in_rate: number | null;
  download_rate: number | null;
}

export function buildDenominatorRow(
  counts: DenominatorCounts
): DenominatorRow {
  return {
    visitors: counts.visitors,
    opt_ins: counts.opt_ins,
    downloads: counts.downloads,
    opt_in_rate: denominatorRate(counts.opt_ins, counts.visitors),
    download_rate: denominatorRate(counts.downloads, counts.opt_ins),
  };
}

export interface GroupedCount {
  key: string | null;
  n: number;
}

export interface SourceDenominatorRow extends DenominatorRow {
  source: MeasurementSource | null;
  status: "measured" | "gated";
}

export interface AngleDenominatorRow extends DenominatorRow {
  angle_tag: string | null;
}

function countsByKey(rows: GroupedCount[] | null): Map<string | null, number> | null {
  if (rows === null) return null;
  const map = new Map<string | null, number>();
  for (const row of rows) {
    map.set(row.key, (map.get(row.key) ?? 0) + row.n);
  }
  return map;
}

function pick(
  map: Map<string | null, number> | null,
  key: string | null
): number | null {
  // Whole metric unavailable -> null. Metric measured but this group
  // absent -> a real measured 0 for that group.
  if (map === null) return null;
  return map.get(key) ?? 0;
}

function unionKeys(
  maps: Array<Map<string | null, number> | null>
): Array<string | null> {
  const keys = new Set<string | null>();
  for (const map of maps) {
    if (!map) continue;
    for (const key of map.keys()) keys.add(key);
  }
  // Named groups first (alphabetical), unknown (null) last.
  return Array.from(keys).sort((a, b) => {
    if (a === null) return 1;
    if (b === null) return -1;
    return a.localeCompare(b);
  });
}

/**
 * Merge per-source grouped counts into denominator rows. Partner and
 * email rows are gated: counts forced to null (blank) until their
 * gate clears, whatever tagged rows exist underneath.
 */
export function buildSourceRows(input: {
  visitors: GroupedCount[] | null;
  opt_ins: GroupedCount[] | null;
  downloads: GroupedCount[] | null;
}): SourceDenominatorRow[] {
  const visitors = countsByKey(input.visitors);
  const optIns = countsByKey(input.opt_ins);
  const downloads = countsByKey(input.downloads);
  return unionKeys([visitors, optIns, downloads]).map((key) => {
    const source = normalizeMeasurementSource(key);
    if (source !== null && GATED_SOURCE_SET.has(source)) {
      return {
        source,
        status: "gated" as const,
        ...buildDenominatorRow({
          visitors: null,
          opt_ins: null,
          downloads: null,
        }),
      };
    }
    return {
      source,
      status: "measured" as const,
      ...buildDenominatorRow({
        visitors: pick(visitors, key),
        opt_ins: pick(optIns, key),
        downloads: pick(downloads, key),
      }),
    };
  });
}

export function buildAngleRows(input: {
  visitors: GroupedCount[] | null;
  opt_ins: GroupedCount[] | null;
  downloads: GroupedCount[] | null;
}): AngleDenominatorRow[] {
  const visitors = countsByKey(input.visitors);
  const optIns = countsByKey(input.opt_ins);
  const downloads = countsByKey(input.downloads);
  return unionKeys([visitors, optIns, downloads]).map((key) => ({
    angle_tag: key,
    ...buildDenominatorRow({
      visitors: pick(visitors, key),
      opt_ins: pick(optIns, key),
      downloads: pick(downloads, key),
    }),
  }));
}

export interface MeasurementSummary {
  definitions: typeof DENOMINATOR_DEFINITIONS;
  totals: DenominatorRow;
  by_source: SourceDenominatorRow[];
  by_angle: AngleDenominatorRow[];
  gated: Array<{
    channel: string;
    label: string;
    status: "gated";
    visitors: null;
    opt_ins: null;
    downloads: null;
  }>;
}

export function buildMeasurementSummary(input: {
  totals: DenominatorCounts;
  bySource: {
    visitors: GroupedCount[] | null;
    opt_ins: GroupedCount[] | null;
    downloads: GroupedCount[] | null;
  };
  byAngle: {
    visitors: GroupedCount[] | null;
    opt_ins: GroupedCount[] | null;
    downloads: GroupedCount[] | null;
  };
}): MeasurementSummary {
  return {
    definitions: DENOMINATOR_DEFINITIONS,
    totals: buildDenominatorRow(input.totals),
    by_source: buildSourceRows(input.bySource),
    by_angle: buildAngleRows(input.byAngle),
    gated: GATED_CHANNELS.map((g) => ({
      channel: g.channel,
      label: g.label,
      status: "gated" as const,
      visitors: null,
      opt_ins: null,
      downloads: null,
    })),
  };
}
