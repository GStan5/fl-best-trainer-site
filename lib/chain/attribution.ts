// S-G2 (G1 plan Stage 4) — magnet + chain measurement: the
// attribution carried from capture through account creation to
// settlement, surfaced in the scoreboard's magnet view. One
// registry, the same numbers per magnet, ranked by lead→buyer
// rate. Attribution is first-touch and honest: a buyer with no
// recorded touch stays VISIBLY unattributed — never allocated
// to a magnet after the fact.

export interface Attribution {
  source: "quiz" | "guide" | "unattributed";
  placement: string | null; // for quiz: which of the five placements
  avatar_tag: string | null;
  post: string | null; // for blog placements: which post carried the CTA
  captured_at: string;
  // S-NG0 (PLAN-006 §11.1): per-guide attribution. All optional so
  // pre-NG records stay valid; null/absent = not a niche-guide touch.
  guide_id?: string | null;
  variation_ids?: string[]; // the variation piece IDs shown (§10.3)
  share_origin?: "page" | "email-3c" | null; // share-sourced arrivals only, first-party only (§10.4)
}

export interface MagnetNumbers {
  magnet: string;
  visitors: number;
  leads: number;
  buyers: number;
  lead_to_buyer_rate: number | null; // null until there are leads
}

const touches = new Map<string, Attribution>(); // visitor/person key → first touch
const leadCounts = new Map<string, { visitors: number; leads: number; buyers: number }>();

function bump(magnet: string, field: "visitors" | "leads" | "buyers") {
  const row = leadCounts.get(magnet) ?? { visitors: 0, leads: 0, buyers: 0 };
  row[field] += 1;
  leadCounts.set(magnet, row);
}

/** First touch wins — recorded at capture (guide signup or quiz
 *  start), never overwritten by a later touch. */
export function recordTouch(key: string, attribution: Omit<Attribution, "captured_at">, now: number): Attribution {
  const existing = touches.get(key);
  if (existing) return existing;
  const record: Attribution = { ...attribution, captured_at: new Date(now).toISOString() };
  touches.set(key, record);
  bump(attribution.source === "unattributed" ? "unattributed" : attribution.source, "visitors");
  if (attribution.guide_id) bumpGuide(attribution.guide_id, "visitors");
  return record;
}

export function recordLead(key: string): void {
  const touch = touches.get(key);
  bump(touch?.source ?? "unattributed", "leads");
  if (touch?.guide_id) bumpGuide(touch.guide_id, "leads");
}

/** Settlement: the buyer is counted against their first-touch
 *  magnet. No touch → the unattributed column, in the open. */
export function recordSettlement(key: string): Attribution {
  const touch = touches.get(key) ?? {
    source: "unattributed" as const, placement: null, avatar_tag: null, post: null,
    captured_at: new Date(0).toISOString(),
  };
  bump(touch.source, "buyers");
  if (touch.guide_id) bumpGuide(touch.guide_id, "buyers");
  return touch;
}

export function attributionFor(key: string): Attribution | null {
  return touches.get(key) ?? null;
}

// --- S-NG0 persistent store (§11.1) --------------------------------
// The in-memory map above is a preview artefact; the design's store
// is persistent. persistAttribution/restoreAttribution move the full
// state (touches + counts) to and from a JSON file the caller names
// (the site's data directory in deployment; a temp file in tests).
// Restore replaces in-memory state wholesale — a record that
// survives a restart/reload read is proven not to be the map alone.
import fs from "node:fs";

export function persistAttribution(filePath: string): void {
  const data = {
    touches: [...touches.entries()],
    leadCounts: [...leadCounts.entries()],
    guideCounts: [...guideCounts.entries()],
  };
  fs.writeFileSync(filePath, JSON.stringify(data));
}

export function restoreAttribution(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  touches.clear();
  leadCounts.clear();
  guideCounts.clear();
  for (const [k, v] of data.touches ?? []) touches.set(k, v);
  for (const [k, v] of data.leadCounts ?? []) leadCounts.set(k, v);
  for (const [k, v] of data.guideCounts ?? []) guideCounts.set(k, v);
  return true;
}

/** Test seam: clear all in-memory state (proves the restore above
 *  is what brings records back, not residue). */
export function __clearAttributionForTest(): void {
  touches.clear();
  leadCounts.clear();
  guideCounts.clear();
}

// --- Per-guide aggregation (§11.1: magnetView extended) ------------
const guideCounts = new Map<string, { visitors: number; leads: number; buyers: number }>();

function bumpGuide(guideId: string, field: "visitors" | "leads" | "buyers") {
  const row = guideCounts.get(guideId) ?? { visitors: 0, leads: 0, buyers: 0 };
  row[field] += 1;
  guideCounts.set(guideId, row);
}

export function recordGuideTouch(key: string, guideId: string): void {
  void key;
  bumpGuide(guideId, "visitors");
}
export function recordGuideLead(guideId: string): void {
  bumpGuide(guideId, "leads");
}
export function recordGuideSettlement(guideId: string): void {
  bumpGuide(guideId, "buyers");
}

export interface GuideNumbers {
  guide_id: string;
  visitors: number;
  leads: number;
  buyers: number;
  lead_to_buyer_rate: number | null;
}

export function guideView(): GuideNumbers[] {
  const rows: GuideNumbers[] = [];
  for (const [guide_id, counts] of guideCounts) {
    rows.push({
      guide_id,
      ...counts,
      lead_to_buyer_rate: counts.leads > 0 ? counts.buyers / counts.leads : null,
    });
  }
  return rows.sort((a, b) => (b.lead_to_buyer_rate ?? -1) - (a.lead_to_buyer_rate ?? -1));
}

/** The scoreboard's magnet view: every magnet with the same
 *  four numbers, ranked by lead→buyer rate (unranked — null
 *  rate — last, never silently ordered). */
export function magnetView(): MagnetNumbers[] {
  const rows: MagnetNumbers[] = [];
  for (const [magnet, counts] of leadCounts) {
    rows.push({
      magnet,
      visitors: counts.visitors,
      leads: counts.leads,
      buyers: counts.buyers,
      lead_to_buyer_rate: counts.leads > 0 ? counts.buyers / counts.leads : null,
    });
  }
  return rows.sort((a, b) => (b.lead_to_buyer_rate ?? -1) - (a.lead_to_buyer_rate ?? -1));
}
