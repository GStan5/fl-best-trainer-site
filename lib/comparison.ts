// The comparison page data (C1 — plan §2.12, DECIDED 2026-11-30;
// implementation plan Part 2 row 28).
//
// NOT LAUNCH-READY: lawyer review before launch is OWED (plan
// §2.12 rule (d)). This page must not go live before a lawyer
// reviews it. That is a launch gate, not a build step — the page
// builds and renders on preview, and it says so on the page itself.
//
// Legal rules (binding, plan §2.12 — general information, NOT
// legal advice):
//   (a) Truthful, with the proof held — every claim carries its
//       date + source in the data below, and the proof (dated price
//       screenshots, the competitor's public pages, the research
//       report) is held before the page runs. No claim without its
//       proof held. A number copied from the research without its
//       date does not run.
//   (b) Like with like — our premium tier is compared against
//       their comparable tier, stated plainly on every row — never
//       our top tier against their base tier without saying so.
//   (c) Re-verified at build — claims are re-verified against each
//       competitor's CURRENT offering before launch. The research
//       (2026-11-30) goes stale; the page's claims are dated.
//   (d) Lawyer review before launch (owed — see above).
// Competitor names are in PLAIN TEXT ONLY — never their logos.
//
// Data sources:
//   Our side — the grid config (lib/ladder.ts GRID_CONFIG) and the
//   decided tier prices (lib/flagship.ts TOP_TIER_CYCLE_CENTS /
//   FOUNDER_RATE_CENTS). No our-side price is a literal in this
//   file or in the page.
//   Their side — the research report
//   workspace/research_notes/online-training-tracking-reward-systems-20261130-1337/report.md
//   (2026-11-30), cross-checked against the value-stack comparison
//   doc (membership-value-stack-comparison-DRAFT.md, 2026-11-30).
//   Every competitor number carries the date it was checked.
//
// Prices are per 4-WEEK CYCLE, not a calendar month. The membership
// bills every 4 weeks, 13 cycles a year. A monthly price converts
// to a per-cycle price by × 12/13. A yearly price converts by ÷ 13.

import { GRID_CONFIG } from "./ladder.ts";
import {
  TOP_TIER_CYCLE_CENTS,
  FOUNDER_RATE_CENTS,
} from "./flagship.ts";

/** The four mechanics the page compares (plan §2.12). */
export type MechanicId =
  | "tracking"
  | "earn-free-weeks"
  | "test-retest"
  | "every-plan-has-a-test";

export interface Mechanic {
  id: MechanicId;
  /** Short column label. */
  label: string;
  /** The plain-words question the column answers. */
  question: string;
}

export const MECHANICS: Mechanic[] = [
  {
    id: "tracking",
    label: "Tracking",
    question: "Does the software track your workouts, weight, measurements, and progress over time?",
  },
  {
    id: "earn-free-weeks",
    label: "Earn free weeks",
    question: "Do you earn free membership for training consistently — earned, never bought, never a lottery?",
  },
  {
    id: "test-retest",
    label: "Test–retest",
    question: "Is there a baseline test and a retest, so you see your own numbers improve?",
  },
  {
    id: "every-plan-has-a-test",
    label: "Every plan has a test",
    question: "Does every plan ship with a measurable test — not just one programme?",
  },
];

/**
 * One dated claim. `value` is the short cell ("yes" / "no" /
 * "partial" / "not-stated"); `note` is the one-line why, in plain
 * words. `asOf` + `source` are REQUIRED on every claim — a claim
 * without its date and source does not run (plan §2.12 rule (c)).
 */
export interface DatedClaim {
  value: "yes" | "no" | "partial" | "not-stated";
  note: string;
  /** Date the claim was checked, YYYY-MM-DD. */
  asOf: string;
  /** Human-readable source, e.g. "members.growyoungfitness.com, checked Nov 2026". */
  source: string;
  sourceUrl?: string;
}

export type CompetitorClaims = Record<MechanicId, DatedClaim>;

/** A competitor's price, as published and converted to per-cycle. */
export interface CompetitorPrice {
  /** The published price, as the competitor states it. */
  published: string;
  /** Per-4-week-cycle price in cents. Null when the research found no published price — never invented. */
  perCycleCents: number | null;
  /** The per-cycle price as shown, e.g. "$89.54" or "Not published". */
  perCycleLabel: string;
  asOf: string;
  source: string;
  sourceUrl?: string;
}

/**
 * One competitor row. The name is PLAIN TEXT ONLY — never a logo.
 * `likeWithLike` states plainly what is compared with what, so a
 * reader never mistakes our top tier for their base tier (or the
 * reverse). Every row carries it.
 */
export interface Competitor {
  /** Plain-text name. Never a logo. */
  name: string;
  /** The competitor tier this row is about. */
  tierCompared: string;
  /** The like-with-like statement for this row (plan §2.12 rule (b)). */
  likeWithLike: string;
  price: CompetitorPrice;
  claims: CompetitorClaims;
}

/** Short cell labels for claim values. */
export function claimLabel(value: DatedClaim["value"]): string {
  switch (value) {
    case "yes":
      return "Yes";
    case "no":
      return "No";
    case "partial":
      return "Partly";
    case "not-stated":
      return "Not stated";
  }
}

/** "$97" for whole dollars, "$89.54" otherwise. */
export function dollars(cents: number): string {
  const value = cents / 100;
  return Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`;
}

// ---------------------------------------------------------------------------
// Our side — read from config, never hardcoded in the page.
// ---------------------------------------------------------------------------
//
// Core price: the Monthly grid row (GRID_CONFIG key "monthly-97").
// Top + founding prices: the decided tier prices in lib/flagship.ts.
// NOTE on a stale alias: the Monthly row's productAliases still say
// monthly-147 / monthly-197 (pre-reprice — the decided top price is
// $196/cycle; see lib/flagship.ts, "the slug is OWED until the
// Phase 1 cleanup re-checks the aliases"). The page does NOT read
// the alias — it reads TOP_TIER_CYCLE_CENTS — so the stale alias
// cannot put a wrong price on this page. Fixing the alias itself is
// the Phase 1 cleanup's job, not this build's.

export interface OurTier {
  key: "core" | "top" | "founding";
  name: string;
  /** Price per 4-week cycle, cents — from config. */
  pricePerCycleCents: number;
  /** Effective price per cycle for a tenure earner (Train 12, Get 4
   *  Free: pay 3 cycles, get 4 — × 3/4). Null where the tier cannot
   *  earn it (core). Computed, never a literal. */
  earnerPricePerCycleCents: number | null;
  /** The four mechanics, as decided rules — each cites its decision. */
  claims: Record<MechanicId, { value: DatedClaim["value"]; note: string; source: string }>;
}

/** The monthly grid row — the core tier's price lives here. */
function monthlyGridRow() {
  const row = GRID_CONFIG.find((r) => r.key === "monthly-97");
  if (!row || !row.rung) throw new Error("comparison: GRID_CONFIG has no monthly-97 row");
  return row.rung;
}

/** Our tiers, prices read from config. DISPLAY RULE (Gavin,
 *  2026-12-21): founding is offer-only — the DEFAULT "public"
 *  scope returns core and top only, under their ruled customer
 *  names (Decision 5, revised 2026-12-21: Keep Showing Up =
 *  core · Never Miss a Block = top · Founding Member = founding;
 *  "Keep Building" retired). The "offer" scope adds
 *  the founding row for the offer/invite context only. */
export function ourTiers(scope: "public" | "offer" = "public"): OurTier[] {
  const coreCents = monthlyGridRow().priceCents;
  const topCents = TOP_TIER_CYCLE_CENTS;
  const foundingCents = FOUNDER_RATE_CENTS;
  // Train 12, Get 4 Free: pay 3 cycles, get 4 → effective × 3/4.
  const earner = (cents: number) => Math.round((cents * 3) / 4);
  const tiers: OurTier[] = [
    {
      key: "core",
      name: "Keep Showing Up (core)",
      pricePerCycleCents: coreCents,
      earnerPricePerCycleCents: null,
      claims: {
        tracking: {
          value: "partial",
          note: "Journal inputs + this-week view — you log sessions, weight, measurements, macros. The analytics views are top tier.",
          source: "Tracker scope DECIDED 2026-11-28 (tiers Q25)",
        },
        "earn-free-weeks": {
          value: "no",
          note: "Train 12, Get 4 Free is a top-tier benefit. Core members see the programme with an upgrade prompt.",
          source: "Tenure narrowing DECIDED 2026-11-29 (top-tier only)",
        },
        "test-retest": {
          value: "yes",
          note: "Retest anchors every 3 cycles (12 weeks), on your own rhythm.",
          source: "Tiers Q10 DECIDED 2026-11-28",
        },
        "every-plan-has-a-test": {
          value: "yes",
          note: "Every plan ships with a measurable test — Starter Day 1 vs Day 42, Flagship Day 1 vs Day 42, side plans retest at 8 weeks.",
          source: "Guarantee + retest shapes DECIDED 2026-11-28",
        },
      },
    },
    {
      key: "top",
      name: "Never Miss a Block (top)",
      pricePerCycleCents: topCents,
      earnerPricePerCycleCents: earner(topCents),
      claims: {
        tracking: {
          value: "yes",
          note: "The full “Your Numbers” tracker — journal, weight, measurements, macros, and every analytics view: strength trend, weight trend, retest history, personal records, milestones.",
          source: "Tracker scope DECIDED 2026-11-28 (tiers Q25/Q35); B5c built",
        },
        "earn-free-weeks": {
          value: "yes",
          note: "Train 12, Get 4 Free — every 12 complete weeks of Flagship training earns 4 free weeks, repeating. Automatic, no claim, no form.",
          source: "Tenure programme DECIDED 2026-11-30",
        },
        "test-retest": {
          value: "yes",
          note: "Retest anchors every 3 cycles (12 weeks), on your own rhythm.",
          source: "Tiers Q10 DECIDED 2026-11-28",
        },
        "every-plan-has-a-test": {
          value: "yes",
          note: "Every plan ships with a measurable test — Starter Day 1 vs Day 42, Flagship Day 1 vs Day 42, side plans retest at 8 weeks.",
          source: "Guarantee + retest shapes DECIDED 2026-11-28",
        },
      },
    },
    {
      key: "founding",
      name: "Founding Member (founding)",
      pricePerCycleCents: foundingCents,
      earnerPricePerCycleCents: earner(foundingCents),
      claims: {
        tracking: {
          value: "yes",
          note: "Everything in the top tier — the full “Your Numbers” tracker.",
          source: "Founder Club DECIDED 2026-11-28 (tiers Q15–Q17)",
        },
        "earn-free-weeks": {
          value: "yes",
          note: "Everything in the top tier — Train 12, Get 4 Free, same as top.",
          source: "Tenure programme DECIDED 2026-11-30; founding repriced 2026-11-29",
        },
        "test-retest": {
          value: "yes",
          note: "Retest anchors every 3 cycles (12 weeks), on your own rhythm.",
          source: "Tiers Q10 DECIDED 2026-11-28",
        },
        "every-plan-has-a-test": {
          value: "yes",
          note: "Every plan ships with a measurable test — Starter Day 1 vs Day 42, Flagship Day 1 vs Day 42, side plans retest at 8 weeks.",
          source: "Guarantee + retest shapes DECIDED 2026-11-28",
        },
      },
    },
  ];
  // The display rule, enforced at the data seam: public pricing
  // never carries the founding row at all.
  return scope === "offer" ? tiers : tiers.filter((t) => t.key !== "founding");
}

/** Our premium tier — the row the like-with-like rule compares. */
export function ourPremiumTier(): OurTier {
  return ourTiers().find((t) => t.key === "top")!;
}

// ---------------------------------------------------------------------------
// Their side — dated research data (research report 2026-11-30).
// Every number carries the date it was checked. Nothing here is
// invented; where the research found no price or no feature, the
// cell says so instead of guessing.
// ---------------------------------------------------------------------------

export const COMPETITORS: Competitor[] = [
  {
    name: "Grow Young Fitness — Personal Training",
    tierCompared: "Personal Training tier ($97/mo, regular $200/mo)",
    likeWithLike:
      "Like with like: their personal-training tier vs our premium tier (Never Miss a Block) — same job, same audience (50+, home-based, personalised guidance).",
    price: {
      published: "$97/mo (regular $200/mo)",
      perCycleCents: 8954,
      perCycleLabel: "$89.54",
      asOf: "2026-11-30",
      source: "members.growyoungfitness.com, checked Nov 2026",
      sourceUrl: "https://members.growyoungfitness.com",
    },
    claims: {
      tracking: {
        value: "yes",
        note: "Personalised guidance, accountability, tracking.",
        asOf: "2026-11-30",
        source: "members.growyoungfitness.com, checked Nov 2026",
        sourceUrl: "https://members.growyoungfitness.com",
      },
      "earn-free-weeks": {
        value: "no",
        note: "No free weeks. The monthly challenge makes you eligible to win prizes — a lottery, not an earned reward.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Grow Young Fitness)",
        sourceUrl: "https://www.fsresidential.com/east/lifestyle-at-home/grow-young-fitness/",
      },
      "test-retest": {
        value: "no",
        note: "No retesting stated.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Grow Young Fitness)",
        sourceUrl: "https://apps.apple.com/us/app/grow-young-fitness/id6466878352",
      },
      "every-plan-has-a-test": {
        value: "no",
        note: "No baseline–retest on any plan found.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Grow Young Fitness)",
        sourceUrl: "https://apps.apple.com/us/app/grow-young-fitness/id6466878352",
      },
    },
  },
  {
    name: "Grow Young Fitness — Founders' Club",
    tierCompared: "Founders' Club tier ($37/mo monthly)",
    likeWithLike:
      "Like with like: their video-library tier vs our core tier — library vs library. This is NOT our premium tier; the premium comparison is the Personal Training row above.",
    price: {
      published: "$37/mo monthly ($29/mo quarterly, $24.75/mo yearly)",
      perCycleCents: 3415,
      perCycleLabel: "$34.15",
      asOf: "2026-11-30",
      source: "growyoungfitness.com, checked Nov 2026",
      sourceUrl: "https://growyoungfitness.com",
    },
    claims: {
      tracking: {
        value: "no",
        note: "300+ chair workouts to watch. Calendar only — no tracker, no logging.",
        asOf: "2026-11-30",
        source: "growyoungfitness.com, checked Nov 2026",
        sourceUrl: "https://growyoungfitness.com",
      },
      "earn-free-weeks": {
        value: "no",
        note: "No earned free weeks.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Grow Young Fitness)",
        sourceUrl: "https://growyoungfitness.com",
      },
      "test-retest": {
        value: "no",
        note: "No baseline test, no retest.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Grow Young Fitness)",
        sourceUrl: "https://growyoungfitness.com",
      },
      "every-plan-has-a-test": {
        value: "no",
        note: "A video library, not a plan with a test.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Grow Young Fitness)",
        sourceUrl: "https://growyoungfitness.com",
      },
    },
  },
  {
    name: "Future",
    tierCompared: "1-on-1 online coaching ($199/mo month-to-month; $149/mo prepaid 12 months)",
    likeWithLike:
      "Like with like: their 1-on-1 coaching tier vs our premium tier — a human coach against our system. Their price buys coaching alone; ours buys the guidance, the tracking, the community, the retesting, and the free weeks.",
    price: {
      published: "$199/mo month-to-month ($50 first month); $149/mo prepaid 12 months",
      perCycleCents: 18369,
      perCycleLabel: "$183.69",
      asOf: "2026-10-31",
      source: "future.co via trainera.fit, Oct 2026; sensai.fit, Sep 27, 2026",
      sourceUrl: "https://future.co",
    },
    claims: {
      tracking: {
        value: "yes",
        note: "A dedicated coach + Apple Watch data; Coach OS progress tracking.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Future)",
        sourceUrl: "https://future.co",
      },
      "earn-free-weeks": {
        value: "no",
        note: "No earn or reward ladder, no free weeks.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Future)",
        sourceUrl: "https://future.co",
      },
      "test-retest": {
        value: "no",
        note: "No baseline–retest programme stated.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Future)",
        sourceUrl: "https://future.co",
      },
      "every-plan-has-a-test": {
        value: "no",
        note: "No test on any plan found.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Future)",
        sourceUrl: "https://future.co",
      },
    },
  },
  {
    name: "Arnold's Pump Club",
    tierCompared: "Only tier — $150/year app (was $100 in a 2026 birthday sale)",
    likeWithLike:
      "Like with like: their only tier vs our premium tier — the closest earned-reward precedent anywhere. The reward is cash back, not free weeks, and it is funded as a deliberate loss by the founder.",
    price: {
      published: "$150/year (was $100 in a 2026 birthday sale)",
      perCycleCents: 1154,
      perCycleLabel: "$11.54",
      asOf: "2026-11-30",
      source: "arnoldspumpclub.com, verified live 2026-11-30",
      sourceUrl: "https://arnoldspumpclub.com/blogs/newsletter/it-s-my-birthday-let-s-turn-the-fitness-industry-upside-down",
    },
    claims: {
      tracking: {
        value: "partial",
        note: "Programmes to follow; no public detailed tracker described.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Arnold's Pump Club)",
        sourceUrl: "https://arnoldspumpclub.com/blogs/newsletter/it-s-my-birthday-let-s-turn-the-fitness-industry-upside-down",
      },
      "earn-free-weeks": {
        value: "partial",
        note: "“Earn It Back”: $50 back after your first programme, $50 after your fourth in the year — a free year for 4 programmes. Cash back, NOT free weeks. Finishers renew 76% vs 27% for non-finishers — the company's own claim, no method published.",
        asOf: "2026-11-30",
        source: "arnoldspumpclub.com, verified live 2026-11-30",
        sourceUrl: "https://arnoldspumpclub.com/blogs/newsletter/first-12-workouts-quit-fitness-habit",
      },
      "test-retest": {
        value: "no",
        note: "Programme completion, not a test — no baseline and retest.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Arnold's Pump Club)",
        sourceUrl: "https://arnoldspumpclub.com/blogs/newsletter/it-s-my-birthday-let-s-turn-the-fitness-industry-upside-down",
      },
      "every-plan-has-a-test": {
        value: "no",
        note: "No test on any plan found.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Arnold's Pump Club)",
        sourceUrl: "https://arnoldspumpclub.com/blogs/newsletter/it-s-my-birthday-let-s-turn-the-fitness-industry-upside-down",
      },
    },
  },
  {
    name: "Ladder",
    tierCompared: "Team membership — $29.99/month",
    likeWithLike:
      "Like with like: their team membership vs our premium tier — a tracking comparison. No earned free time, no test–retest, no 50+ focus on their side.",
    price: {
      published: "$29.99/month",
      perCycleCents: 2768,
      perCycleLabel: "$27.68",
      asOf: "2026-11-30",
      source: "BusinessWire, Dec 6, 2023 — verified live 2026-11-30",
      sourceUrl: "https://www.businesswire.com/news/home/20231206299897/en/Ladder-Raises-%2412-Million-Series-A-to-Demystify-Strength-Training-and-Accelerate-Growth",
    },
    claims: {
      tracking: {
        value: "yes",
        note: "The Ladder Journal logs reps and weights, pre-fills next session, shows progress over time and PRs.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Ladder)",
        sourceUrl: "https://www.joinladder.com/help-center/workout-streaks",
      },
      "earn-free-weeks": {
        value: "no",
        note: "Badges and streaks only — a streak needs 3+ workouts in a calendar week. No free time earned.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Ladder)",
        sourceUrl: "https://www.joinladder.com/help-center/workout-streaks",
      },
      "test-retest": {
        value: "no",
        note: "No baseline–retest programme.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Ladder)",
        sourceUrl: "https://www.businesswire.com/news/home/20231206299897/en/Ladder-Raises-%2412-Million-Series-A-to-Demystify-Strength-Training-and-Accelerate-Growth",
      },
      "every-plan-has-a-test": {
        value: "no",
        note: "No test on any plan found.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Ladder)",
        sourceUrl: "https://www.businesswire.com/news/home/20231206299897/en/Ladder-Raises-%2412-Million-Series-A-to-Demystify-Strength-Training-and-Accelerate-Growth",
      },
    },
  },
  {
    name: "Peloton — Club Peloton",
    tierCompared: "Club Peloton loyalty layer on the App One membership ($12.99/mo web)",
    likeWithLike:
      "Like with like: Club Peloton is a loyalty layer on a paid membership, not a tier — mechanics only, compared with our premium tier. Points buy status and badges, not free membership.",
    price: {
      published: "$12.99/mo web ($15.99 via App Store)",
      perCycleCents: 1199,
      perCycleLabel: "$11.99",
      asOf: "2026-11-25",
      source: "keenverdict.com, Nov 25, 2026 (vendor page); fruitpunch.ai, Nov 2026 (App Store $15.99)",
      sourceUrl: "https://www.onepeloton.com/en-GB/blog/what-is-club-peloton",
    },
    claims: {
      tracking: {
        value: "yes",
        note: "Workouts, streaks, and milestones tracked in the app.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Peloton)",
        sourceUrl: "https://www.onepeloton.com/en-GB/blog/what-is-club-peloton",
      },
      "earn-free-weeks": {
        value: "no",
        note: "Points + levels Bronze to Legend, badges and “surprises” — a points currency. Points buy status, not free membership.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Peloton)",
        sourceUrl: "https://support.onepeloton.com/s/article/Peloton-Account-Club-Peloton?language=en_US",
      },
      "test-retest": {
        value: "no",
        note: "No baseline–retest programme.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Peloton)",
        sourceUrl: "https://www.onepeloton.com/en-GB/blog/what-is-club-peloton",
      },
      "every-plan-has-a-test": {
        value: "no",
        note: "No test on any plan found.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Peloton)",
        sourceUrl: "https://www.onepeloton.com/en-GB/blog/what-is-club-peloton",
      },
    },
  },
  {
    name: "F45 — Fit Rewards + Challenge",
    tierCompared: "In-person studio membership + the 45-day Challenge programme",
    likeWithLike:
      "Like with like: an in-person studio membership — mechanics only, NOT price like-with-like. Our membership is at-home, zero-contact; theirs is in a studio. The Challenge is the closest “every plan ships with a test” precedent found, but it is one programme, not every plan.",
    price: {
      published: "No published price in the research",
      perCycleCents: null,
      perCycleLabel: "Not published",
      asOf: "2026-11-30",
      source: "Research report 2026-11-30 §A (F45) — no price found",
      sourceUrl: "https://f45training.com/f45-fit-rewards/",
    },
    claims: {
      tracking: {
        value: "yes",
        note: "App Track — weight, waist, and InBody body-composition scans.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (F45); f45training.com, verified live",
        sourceUrl: "https://f45training.com/f45-fit-rewards/",
      },
      "earn-free-weeks": {
        value: "no",
        note: "Points only — redeem for partner offers, giveaways, and raffles. A raffle is a lottery, not an earned reward.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (F45); f45training.com, verified live",
        sourceUrl: "https://f45training.com/f45-fit-rewards/",
      },
      "test-retest": {
        value: "partial",
        note: "Challenge only: InBody scans at the start and finish of a 45-day programme. Body composition only — not grip, balance, walking, or flexibility.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (F45)",
        sourceUrl: "https://f45training.com/om/f45-challenge/",
      },
      "every-plan-has-a-test": {
        value: "partial",
        note: "The Challenge only — not every plan, and periodic, not standard.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (F45)",
        sourceUrl: "https://f45training.com/om/f45-challenge/",
      },
    },
  },
  {
    name: "Tonal",
    tierCompared: "Wall-mounted system — $2,995 hardware + ~$49–60/month subscription",
    likeWithLike:
      "Like with like: hardware + subscription — NOT price like-with-like. The comparison here is the assessment only: their strength assessment vs our test–retest.",
    price: {
      published: "$2,995 hardware + ~$49–60/month",
      perCycleCents: null,
      perCycleLabel: "$45.23–$55.38/cycle + $2,995 hardware",
      asOf: "2026-11-30",
      source: "Research report 2026-11-30 §A (Tonal)",
      sourceUrl: "https://tonal.com/blogs/all/product-news-progress-over-time",
    },
    claims: {
      tracking: {
        value: "yes",
        note: "Volume lifted, Strength Score, 1-rep-max / Power / Volume PRs, weekly targets.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Tonal)",
        sourceUrl: "https://tonal.com/blogs/all/tonal-app-track-your-progress-and-reach-your-goals/",
      },
      "earn-free-weeks": {
        value: "no",
        note: "No earned rewards, no free weeks.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Tonal)",
        sourceUrl: "https://tonal.com/blogs/all/product-news-progress-over-time",
      },
      "test-retest": {
        value: "partial",
        note: "A brief strength assessment sets starting weights — strength only, and it sets the load rather than proving progress.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Tonal)",
        sourceUrl: "https://tonal.com/blogs/all/product-news-progress-over-time",
      },
      "every-plan-has-a-test": {
        value: "no",
        note: "No test on every plan — the assessment is a setup step, not a proof per plan.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (Tonal)",
        sourceUrl: "https://tonal.com/blogs/all/product-news-progress-over-time",
      },
    },
  },
  {
    name: "ElderFIT — Senior Fitness Test",
    tierCompared: "Senior Fitness Test — a standalone test tool (Fullerton battery)",
    likeWithLike:
      "Like with like: a test tool, not a training membership — mechanics only. The closest test–retest precedent for older adults found, but it is the test without the training business around it.",
    price: {
      published: "No price published in the research",
      perCycleCents: null,
      perCycleLabel: "Not published",
      asOf: "2026-11-30",
      source: "Research report 2026-11-30 §A (ElderFIT) — no price found",
      sourceUrl: "https://www.elderfit.app/content/news/elderfit-launches-senior-fitness-test/",
    },
    claims: {
      tracking: {
        value: "no",
        note: "No training tracker described — it is a test, not a training programme.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (ElderFIT)",
        sourceUrl: "https://www.elderfit.app/content/news/elderfit-launches-senior-fitness-test/",
      },
      "earn-free-weeks": {
        value: "no",
        note: "No earned rewards.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (ElderFIT)",
        sourceUrl: "https://www.elderfit.app/content/news/elderfit-launches-senior-fitness-test/",
      },
      "test-retest": {
        value: "yes",
        note: "The test itself: a Fullerton-based Senior Fitness Test — baseline, age-based benchmarks, and repeating the test tracks change over time.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (ElderFIT)",
        sourceUrl: "https://www.elderfit.app/content/news/elderfit-launches-senior-fitness-test/",
      },
      "every-plan-has-a-test": {
        value: "no",
        note: "The test is a standalone tool — it is not a training plan, so no plan ships with it.",
        asOf: "2026-11-30",
        source: "Research report 2026-11-30 §A (ElderFIT)",
        sourceUrl: "https://www.elderfit.app/content/news/elderfit-launches-senior-fitness-test/",
      },
    },
  },
];

// ---------------------------------------------------------------------------
// The founding-price correction (value-stack doc §3.2, CORRECTED
// 2026-11-30): the founding list price ($92/cycle) is $2.46 MORE
// than Grow Young Personal Training ($89.54/cycle) at list — the
// earlier wording that said $92 was "less than" $89.54 was wrong.
// The price that beats Grow Young is the founding EARNER price
// ($69/cycle effective). This page states both, plainly, and never
// repeats the old wording.
// ---------------------------------------------------------------------------

/** Grow Young Personal Training, per cycle, cents — the closest competitor's price. */
export function growYoungPtPerCycleCents(): number {
  const row = COMPETITORS.find((c) => c.name.startsWith("Grow Young Fitness — Personal"));
  if (!row || row.price.perCycleCents === null) {
    throw new Error("comparison: Grow Young Personal Training price missing");
  }
  return row.price.perCycleCents;
}

/** Founding list minus Grow Young PT, cents — positive means we cost more at list. */
export function foundingListVsGrowYoungCents(): number {
  return FOUNDER_RATE_CENTS - growYoungPtPerCycleCents();
}

/** Founding earner effective price minus Grow Young PT, cents — negative means we cost less. */
export function foundingEarnerVsGrowYoungCents(): number {
  const earner = Math.round((FOUNDER_RATE_CENTS * 3) / 4);
  return earner - growYoungPtPerCycleCents();
}
