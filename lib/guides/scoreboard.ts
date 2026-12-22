// S-NG7 (PLAN-006 §11.3, §14.9) — per-guide scoreboard rows on the
// chain scoreboard pattern. An inactive guide shows as INACTIVE,
// never as zero performance; a read over unmatured leads is labelled
// IMMATURE (§5.3) and cannot rank or unlock anything. "Completions"
// are completion signals — the system cannot observe training
// (§11.2), and every row names them that way.

import { guideView } from "../chain/attribution";
import { GUIDES, type GuideEntry } from "./registry";

export interface GuideScoreboardRow {
  guide_id: string;
  public_title: string | null;
  guide_status: GuideEntry["guide_status"];
  display_state: "live" | "inactive" | "blocked" | "drafted" | "registry-only" | "retired";
  leads: number | null; // null for inactive/blocked — never a fake zero
  completion_signals: number | null;
  buyers: number | null;
  lead_to_buyer_rate: number | null;
  maturity: "mature" | "immature" | "not-applicable";
}

function displayState(g: GuideEntry): GuideScoreboardRow["display_state"] {
  switch (g.guide_status) {
    case "live":
    case "built-inactive":
      return g.guide_status === "live" ? "live" : "inactive";
    case "drafted":
      return "drafted";
    case "registry-only":
      return "registry-only";
    case "retired":
      return "retired";
    default:
      return "blocked";
  }
}

/** §5.3 maturation: a lead matures 38 days after its own signup
 *  (queued enrolments anchor to dequeue). The caller supplies the
 *  matured-lead count per guide from the stored records; a guide
 *  whose matured count is under the §5.3 bar of 100 reads immature. */
export function guideScoreboardRows(maturedLeadsByGuide: Record<string, number> = {}): GuideScoreboardRow[] {
  const numbers = new Map(guideView().map((r) => [r.guide_id, r]));
  return GUIDES.map((g) => {
    const state = displayState(g);
    const measurable = state === "live" || state === "inactive";
    const n = numbers.get(g.guide_id);
    const matured = maturedLeadsByGuide[g.guide_id] ?? 0;
    return {
      guide_id: g.guide_id,
      public_title: g.public_title,
      guide_status: g.guide_status,
      display_state: state,
      leads: measurable ? (n?.leads ?? 0) : null,
      completion_signals: measurable ? 0 : null, // wired from artefact-open events (§10.4) at activation
      buyers: measurable ? (n?.buyers ?? 0) : null,
      lead_to_buyer_rate: measurable ? (n?.lead_to_buyer_rate ?? null) : null,
      maturity: !measurable ? "not-applicable" : matured >= 100 ? "mature" : "immature",
    };
  });
}

/** §11.3's share funnel, built by derivation — never by an invented
 *  event. The two "block reached her" legs are per-origin exposures
 *  and are NEVER summed into a unique-reader denominator. */
export interface ShareFunnelLegs {
  guide_id: string;
  recheck_submitters: number; // recheck_submit count (digital submitters only)
  email_3c_leg: { name: "Step 3c sent"; count: number }; // from step3c_fired_at records
  page_leg: { name: "share block shown"; count: number }; // the eligible recheck_submit count
  share_sourced_signups: number; // share-sourced landing_view → guide_signup (§11.3's share metric)
}

export function shareFunnelLegs(
  guideId: string,
  counts: { recheckSubmitters: number; step3cSent: number; shareSourcedSignups: number },
): ShareFunnelLegs {
  return {
    guide_id: guideId,
    recheck_submitters: counts.recheckSubmitters,
    email_3c_leg: { name: "Step 3c sent", count: counts.step3cSent },
    page_leg: { name: "share block shown", count: counts.recheckSubmitters },
    share_sourced_signups: counts.shareSourcedSignups,
  };
}
