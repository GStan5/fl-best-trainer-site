// 4-Week Membership tiers — the data behind the /monthly tiers page
// (G23 / B8, implementation plan Part 1 rows 1/1a, 18).
// Pure data + pure functions, no DB. Run with: npm test (node --test).
//
// PROPOSED, NOT DECIDED: the per-cycle delivery definition below
// (PROPOSED_CYCLE_DELIVERY) is Alex's proposed definition for G23,
// built to recommendation on Gavin's order to build all of Alex's
// proposed upgrades (2026-11-30). Gavin has not decided it. It is
// flagged PROPOSED in code, on the page, and in the ledger — never
// presented as decided. The prices, the retesting cadence, the tenure
// earn, and the tier inclusions are DECIDED and cited; the delivery
// definition is the one open piece.
//
// The focus UI takes its program defs as INPUT (props/data) — it does
// NOT import lib/tracking-programs.ts (built by another specialist on
// another branch). FOCUS_PROGRAMS below is test data in the shape the
// real defs will arrive in; the tests / retest cadence are grounded in
// tracking-programs-design-DRAFT.md §§3–6.

export interface FocusProgramDef {
  slug: "grip" | "balance" | "walking" | "flexibility";
  name: string;
  /** The test: what the member measures. */
  test: string;
  /** The protocol, in plain words. */
  protocol: string;
  /** The unit the test is scored in. */
  unit: string;
}

/**
 * Test data for the four focus programs (shape: the real defs from
 * lib/tracking-programs.ts when that branch lands). Tests + protocols
 * from tracking-programs-design-DRAFT.md: grip §3 (hand dynamometer,
 * best of three per hand, kg), balance §4 (single-leg stance, best of
 * three per leg, seconds), walking §5 (2-minute step-in-place test,
 * steps), flexibility §6 (chair sit-and-reach, inches).
 */
export const FOCUS_PROGRAMS: FocusProgramDef[] = [
  {
    slug: "grip",
    name: "Grip strength",
    test: "Hand-grip squeeze",
    protocol:
      "Seated, elbow at 90°, squeeze a hand dynamometer as hard as you can — best of three per hand.",
    unit: "kg",
  },
  {
    slug: "balance",
    name: "Balance",
    test: "Single-leg stand",
    protocol:
      "Stand next to a counter you can grab, lift one foot, time how long you stand — best of three per leg.",
    unit: "seconds",
  },
  {
    slug: "walking",
    name: "Walking",
    test: "2-minute step test",
    protocol:
      "March in place for 2 minutes, knees to mid-thigh height, and count the steps.",
    unit: "steps",
  },
  {
    slug: "flexibility",
    name: "Flexibility",
    test: "Chair sit-and-reach",
    protocol:
      "Sit on the front edge of a sturdy chair, reach toward your toes, hold 2 seconds — distance in inches.",
    unit: "inches",
  },
];

/** What a member gets every cycle — Alex's PROPOSED definition for G23. */
export interface CycleDelivery {
  /** PROPOSED — never presented as decided. */
  status: "PROPOSED";
  items: string[];
}

export const PROPOSED_CYCLE_DELIVERY: CycleDelivery = {
  status: "PROPOSED",
  items: [
    "The program — Flagship + Balance & Bone, always current",
    "The Steady Letter, weekly",
    "The numbers — tracker, retest every 3 cycles",
    "The community",
    "One new thing each cycle — a focus (balance, grip, walking, flexibility) with a test at the start and a retest at the end, so every cycle you see you got better at something",
  ],
};

// ---------------------------------------------------------------------------
// Prices (DECIDED). All in cents per 4-week cycle unless named annual.
// Sources: monthly-tiers-design.md lines 16–22 + plan §2.10; top $196 /
// founding $92 repriced 2026-11-29 (Gavin tapped "Raise top + founding
// ($196/$92)"); annuals DECIDED 2026-11-28, Q13 (15% off 12 months).
// ---------------------------------------------------------------------------

export const CORE_CYCLE_CENTS = 9700;
export const TOP_CYCLE_CENTS = 19600;
export const FOUNDER_CYCLE_CENTS = 9200;
export const CORE_ANNUAL_CENTS = 107200;
export const TOP_ANNUAL_CENTS = 216600;
export const FOUNDER_ANNUAL_CENTS = 101700;

/** Retesting anchors every 3 cycles (12 weeks) — DECIDED (tiers Q10). */
export const RETEST_EVERY_CYCLES = 3;

/** Founding cohort cap — DECIDED 2026-11-28: 20 to start, adjustable. */
export const FOUNDING_CAP = 20;

/**
 * Effective price per cycle for a tenure earner: Train 12, Get 4 Free
 * means pay 3 cycles, get 4 — price × 3/4.
 */
export function earnerEffectiveCents(listCents: number): number {
  return Math.round((listCents * 3) / 4);
}

// ---------------------------------------------------------------------------
// Honest comparison (membership-value-stack-comparison-DRAFT.md §2.3):
// Grow Young Fitness Personal Training is $97/mo = $89.54 per 4-week
// cycle (× 12/13). The founding list price $92 is $2.46 MORE than
// $89.54 at list — the earner price $69 is the one that beats it.
// Do not repeat the old wrong wording ("$92 is less than $89.54").
// ---------------------------------------------------------------------------

export const GROW_YOUNG_PERSONAL_PER_CYCLE_CENTS = 8954;

/** Founding list ($92) minus Grow Young ($89.54), in cents: +246. */
export function foundingListVsGrowYoungCents(): number {
  return FOUNDER_CYCLE_CENTS - GROW_YOUNG_PERSONAL_PER_CYCLE_CENTS;
}

/** Founding earner ($69) minus Grow Young ($89.54), in cents: −2054. */
export function foundingEarnerVsGrowYoungCents(): number {
  return (
    earnerEffectiveCents(FOUNDER_CYCLE_CENTS) -
    GROW_YOUNG_PERSONAL_PER_CYCLE_CENTS
  );
}

// ---------------------------------------------------------------------------
// Tiers (DECIDED inclusions — monthly-tiers-design.md §§Tier 1–3).
// ---------------------------------------------------------------------------

export type TierKey = "free" | "core" | "top";

export interface MembershipTier {
  key: TierKey;
  name: string;
  priceCentsPerCycle: number;
  annualCents: number | null;
  tagline: string;
  inclusions: string[];
  /** What this tier does NOT include — stated plainly, not hidden. */
  withholds: string[];
  checkoutProduct: string | null;
  recommended?: boolean;
}

export const MEMBERSHIP_TIERS: MembershipTier[] = [
  {
    key: "free",
    name: "Keep Showing Up",
    priceCentsPerCycle: 0,
    annualCents: null,
    tagline: "The way in — free forever.",
    inclusions: [
      "The member community — join, read, post",
      "One filmed workout per cycle, a taste of the training",
      "The per-cycle “what we're training” email",
    ],
    withholds: [
      "No training block, no Steady Letter, no form-demo library",
      "No retesting, no numbers tracked",
      "No tenure bonuses, no founding price",
    ],
    checkoutProduct: null,
  },
  {
    key: "core",
    name: "Keep Building",
    priceCentsPerCycle: CORE_CYCLE_CENTS,
    annualCents: CORE_ANNUAL_CENTS,
    tagline: "The current 4-Week Membership — $97 buys the training, the letter, the numbers, and the people.",
    inclusions: [
      // Row 18 (DECIDED, first half): the core page shows what the $97
      // buys. No price cut, no added inclusion nobody asked for.
      "The program — Flagship + Balance & Bone, always current (per-cycle delivery PROPOSED, see above)",
      "The Steady Letter, weekly — new training, filmed form demos with self-check lists, and the common mistakes to watch for",
      "Retesting every 3 cycles — your numbers, tracked over time",
      "The member community",
      "The filmed form-demo library — every move shown step by step, with a self-check list",
      "Your plan adapts to the equipment you have — pick what you own and the plan updates",
      "Workout journal + weight log + measurement log + macro log, and the this-week view",
      "Upgrade path to the top tier whenever you want it — never miss a block again",
    ],
    withholds: [
      "No archive — only the current cycle's block; a block you miss is gone unless you upgrade",
      "No early access — new blocks arrive at the cycle, not a week early",
      "No analytics views — trends, personal records, and retest history are top-tier only",
      "No tenure earn — Train 12, Get 4 Free is a top-tier benefit",
    ],
    checkoutProduct: "monthly-97",
  },
  {
    key: "top",
    name: "Never Miss a Block",
    priceCentsPerCycle: TOP_CYCLE_CENTS,
    annualCents: TOP_ANNUAL_CENTS,
    tagline: "Everything in Keep Building — plus never lose a block, and every 12 weeks you train, 4 weeks free.",
    inclusions: [
      "Everything in Keep Building",
      "A third track every cycle — Balance & Bone, a dedicated balance-and-bone-density block",
      "The full archive — every past training block, open while you hold the tier; the archive grows every cycle",
      "New blocks a week early",
      "Full “Your Numbers” tracker — journal, weight, measurements, macros, and all analytics views",
      "Train 12, Get 4 Free — every 12 complete weeks of working out earns 4 free weeks of membership (top-tier + Flagship owners only)",
      "Partner perks — free things from partner businesses, as deals are signed (no deal signed yet, so $0 counted)",
    ],
    withholds: [
      "No 1-to-1 anywhere — no calls, no messages, no replies",
      "Form-check reviews are a separate offer and stay separate",
    ],
    checkoutProduct: "monthly-196",
    recommended: true,
  },
];

/** Founding is the top tier at the founder price — top tier only (DECIDED). */
export const FOUNDING_TIER = {
  name: "Founding — Never Miss a Block",
  priceCentsPerCycle: FOUNDER_CYCLE_CENTS,
  annualCents: FOUNDER_ANNUAL_CENTS,
  checkoutProduct: "monthly-92",
  /** The lock holds while active; lost on cancel/lapse. */
  lockNote:
    "$92 per cycle while active — the founding price lock. First 20 members only; the offer ends when the 20 spots fill or 30 days after launch, whichever comes first.",
  clubNote:
    "Founders also join the Founder Club: early access to new programs, a founder-only bonus block, first invite to new cohorts, and the founding wall (name listed only with your consent).",
};
