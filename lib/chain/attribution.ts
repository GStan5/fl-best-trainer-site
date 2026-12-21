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
  return record;
}

export function recordLead(key: string): void {
  const touch = touches.get(key);
  bump(touch?.source ?? "unattributed", "leads");
}

/** Settlement: the buyer is counted against their first-touch
 *  magnet. No touch → the unattributed column, in the open. */
export function recordSettlement(key: string): Attribution {
  const touch = touches.get(key) ?? {
    source: "unattributed" as const, placement: null, avatar_tag: null, post: null,
    captured_at: new Date(0).toISOString(),
  };
  bump(touch.source, "buyers");
  return touch;
}

export function attributionFor(key: string): Attribution | null {
  return touches.get(key) ?? null;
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
