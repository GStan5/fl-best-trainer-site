// The Value Ladder — ONE config table, the single source of truth for
// what the newsletter system sells, in what order, and for how much.
//
// ONLINE PROGRAMS ONLY (Gavin 2026-11-23): the point of this system
// is to sell online programs, GGR-style. In-person happening is fine
// but is NEVER what the weekly deal pitches — classes and in-home do
// not appear anywhere in this table. The old table steered the best
// buyers to in-home training and the 10-class pack; that was
// backwards and is gone.
//
// NO HARDCODING (Principle 25, re-affirmed 2026-11-23 — the rule
// covers all of Gavin's systems, not just the game): adding a plan
// past Monthly is ONE ROW here — no code change anywhere. The weekly
// deal resolver, the post-purchase nudge check, and the sequence
// buyer checks all read this file. Nothing else in the newsletter
// code names a rung, a price, or a deal.
//
// A rung is pitched to the reader exactly one rung below it, so each
// rung's deal line is written for that reader ("You finished
// Starter..." on the Self-Study rung, and so on). The top rung has no
// next rung — a buyer who owns everything gets the referral ask
// instead of a pitch, and so does a buyer of a product we don't
// recognise (an unknown product must never cause a pitch DOWN the
// ladder — no pitch at all is the safe side).
//
// GRID (Build 1, 2026-11-29 — offer-grid-design.md §2/§4.6, §5.3
// step 1): this file IS the grid config. The program rows below are
// the grid's program axis, unchanged in shape — the grid wraps the
// ladder, it does not replace it. Each grid row carries the Money
// Models role, the states it serves, and the need it answers, so a
// new offer is one row, never a code change. The kit, gift, and help
// rows arrive with their builds (kit: named by Gavin, Q14–15; gift:
// Build 11; help page: Build 6) — they are NOT in B1, and no row is
// invented for them here. The resolver is gridOptionsFor: it returns
// the ranked options (primary + up to 2 secondaries) for a reader;
// the weekly uses the primary only, so nothing the reader sees
// changes in B1.

export const SITE = "https://www.flbesttrainer.com";

export interface LadderRung {
  /** Rank on the ladder, ascending. 0 = the free guide (owns nothing yet). */
  rank: number;
  /** Product slug in purchase_emails that counts as owning this rung. null = the free guide (no purchase). */
  product: string | null;
  /** Extra slugs that count as the same rung (the monthly tiers). */
  productAliases?: string[];
  name: string;
  /** Price as shown in a deal button, e.g. "$37", "$97/mo". */
  priceLabel: string;
  /**
   * Price in cents for the revenue math (analytics, 2026-11-24).
   * One-time price for Starter / Self-Study / Flagship; for Monthly
   * it is the first month's payment — a monthly buyer pays this once
   * inside the first 30 days. The Flagship rung is waitlist-only
   * today (no Stripe product), so no flagship rows exist yet; the
   * figure is the real one-time price for when it opens.
   */
  priceCents: number;
  /**
   * Per-alias prices in cents, for rungs with productAliases whose
   * tiers cost differently (Monthly 147 / 197). A product not listed
   * here falls back to priceCents.
   */
  aliasPriceCents?: Record<string, number>;
  /** Where the deal button goes. */
  url: string;
  /** Button label for the weekly deal pitching THIS rung. Absent on the guide rung — it is the base, never a pitch. */
  dealLabel?: string;
  /** One-line why for the weekly deal pitching THIS rung. Written for the reader exactly one rung below. */
  dealLine?: string;
}

export const LADDER: LadderRung[] = [
  {
    rank: 0,
    product: null,
    name: "Free guide",
    priceLabel: "$0",
    priceCents: 0,
    url: `${SITE}/start`,
    // No dealLabel / dealLine: the guide is the base of the ladder,
    // never something the weekly pitches.
  },
  {
    rank: 1,
    product: "starter-plan",
    name: "Starter",
    priceLabel: "$37",
    priceCents: 3700,
    url: `${SITE}/starter`,
    dealLabel: "Start the Starter plan — $37",
    dealLine:
      "The Starter plan is $37, one time, less than one session with me ($160). Four weeks, 12 sessions. Finish all 12, retest on Day 28, and if your numbers didn't improve, email me for a full $37 refund.",
  },
  {
    rank: 2,
    product: "self-study",
    name: "Self-Study",
    priceLabel: "$197",
    priceCents: 19700,
    url: `${SITE}/self-study`,
    dealLabel: "Get the Self-Study plan — $197",
    dealLine:
      "You finished Starter. Self-Study is the full 6 weeks — the same sessions, on your own schedule, $197 once.",
  },
  {
    rank: 3,
    product: "flagship",
    name: "Flagship",
    priceLabel: "$497",
    priceCents: 49700,
    url: `${SITE}/flagship`,
    // WAITLIST, not a purchase (verified 2026-11-23 in
    // pages/flagship.tsx): the founding cohort is not yet enrolling,
    // the Enroll buttons are a waitlist form, and there is no Stripe
    // product for flagship. Gavin (2026-11-23) has NOT decided how
    // to build the program system yet — for now people can only sign
    // up to reserve spots, probably run in groups with limited spots.
    // The price is real ($497 one time, 3x$185 on the page as the
    // offer description) — so the deal names the price and the action
    // is joining the waitlist, never a buy that doesn't exist. And
    // joining the waitlist costs nothing today: reserve only, pay
    // nothing until the cohort opens (Gavin's words, confirmed
    // 2026-11-23 ~15:15). When the cohort opens, this label becomes
    // a buy label; the rung, price, and link stay the same.
    dealLabel: "Join the Flagship waitlist — $497",
    dealLine: "Reserve your spot for FREE today.",
  },
  {
    rank: 4,
    product: "monthly-97",
    productAliases: ["monthly-147", "monthly-197"],
    name: "Monthly",
    priceLabel: "$97/mo",
    priceCents: 9700,
    aliasPriceCents: { "monthly-147": 14700, "monthly-197": 19700 },
    url: `${SITE}/monthly`,
    dealLabel: "Keep going with Monthly — $97/mo",
    dealLine:
      "The 6 weeks got you strong. Membership keeps you strong — the program, the Steady Letter weekly, your numbers retested every 3 cycles, the community, and one new focus every cycle. $97 per 4-week cycle.",
    // Fix 1 (2026-11-30): the old line promised "a new training block
    // every month, weekly group Q&A, and a coach in your corner" — all
    // three superseded (no per-cycle block; no Q&A; no 1-to-1). The
    // per-cycle delivery is the PROPOSED G23 definition, not decided.
  },
];

// The top slot: a buyer who owns everything, or owns a product we
// don't recognise, gets the referral ask instead of a pitch. The line
// is the approved post-purchase email 4 copy (Gavin 2026-11-23
// ~14:32), reused word for word — no new copy invented here.
export interface WeeklyDeal {
  key: "starter-plan" | "self-study" | "flagship" | "monthly-97" | "referral";
  label: string;
  url: string;
  line: string;
}

export const REFERRAL_ASK: WeeklyDeal = {
  key: "referral",
  label: "Send them the free guide",
  url: `${SITE}/start`,
  line: "Do you know someone over 50 who is getting weaker and more afraid of moving? A parent, a neighbor, someone at church? Send them the free guide. It is the same 7 days you started with, and it costs them nothing.",
};

const TOP_RANK = LADDER[LADDER.length - 1].rank;

/** The rung a product slug counts as owning, or null for an unrecognised product. */
export function rungForProduct(product: string): LadderRung | null {
  return (
    LADDER.find(
      (r) =>
        r.product === product || (r.productAliases ?? []).includes(product)
    ) ?? null
  );
}

/**
 * Revenue value of one purchase of a product, in cents (analytics,
 * 2026-11-24). Reads the ladder config — no price is a literal here.
 * An unrecognised product is worth 0: unknown revenue must never
 * inflate the number.
 */
export function priceCentsForProduct(product: string): number {
  const rung = rungForProduct(product);
  if (!rung) return 0;
  return rung.aliasPriceCents?.[product] ?? rung.priceCents;
}

/**
 * Rank of a product on the ladder. An unrecognised product ranks
 * ABOVE the top rung — it must never cause a pitch down the ladder,
 * and the safe side of "we don't know what they own" is no pitch at
 * all (the referral ask).
 */
export function ladderRank(product: string): number {
  const rung = rungForProduct(product);
  return rung ? rung.rank : TOP_RANK + 1;
}

/** Highest rank owned. No products = the guide rung (rank 0). */
export function highestOwnedRank(products: string[]): number {
  let best = 0;
  for (const p of products) best = Math.max(best, ladderRank(p));
  return best;
}

/**
 * The next rung after the buyer's highest owned rung — the deal they
 * get. Null when there is no next rung: they own the top rung, or
 * they own something unrecognised. Either way the answer is the
 * referral ask, never a pitch.
 */
export function nextRungAfterProducts(
  products: string[]
): LadderRung | null {
  const owned = highestOwnedRank(products);
  return LADDER.find((r) => r.rank === owned + 1) ?? null;
}

/** The weekly deal for a buyer: the next rung up, or the referral ask at the top. Pure function, unit-testable without a DB. */
export function weeklyDealForProducts(products: string[]): WeeklyDeal {
  const next = nextRungAfterProducts(products);
  if (!next || !next.dealLabel || !next.dealLine || !next.product) {
    return REFERRAL_ASK;
  }
  return {
    key: next.product as WeeklyDeal["key"],
    label: next.dealLabel,
    url: next.url,
    line: next.dealLine,
  };
}

// ---------------------------------------------------------------------------
// The grid (Build 1, 2026-11-29 — offer-grid-design.md §2, §4.6).
// ---------------------------------------------------------------------------
//
// One config module holds every offer row. A row is the offer's
// facts (name, price, link, Money Models role, the states it serves,
// the need it answers) — the words stay in the approved copy, and
// the grid config never holds copy that Gavin has not approved.
//
// GRID_VERSION: the config version (plan §3.2 — the monthly review's
// kill/keep comparison is by version). The `grid_version` column on
// `email_sends` and the stamp in the send path are NOT part of B1:
// they need a database change, and database changes are blocked
// awaiting Gavin (his 2026-11-29 standing safety rule — never touch
// the database or in-person data). When the column exists, the send
// path stamps this version on every send row; until then the version
// lives here only, and nothing reads it from the database.

/** Config version, stamped on sends once the email_sends column exists (BLOCKED — see above).
 *  v2 (Build 10a, 2026-11-30): the Flagship package rows below joined
 *  the config. */
export const GRID_VERSION = "2";

/** Money Models role of a grid row (grid doc §6). */
export type GridRole =
  | "attraction"
  | "upsell"
  | "downsell"
  | "continuity"
  | "gift"
  | "referral"
  | "retention";

/** Client states (grid doc §2.1, axis 1). */
export type GridState = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** Needs (grid doc §2.1, axis 2). */
export type GridNeed =
  | "start"
  | "safety"
  | "proof"
  | "next-step"
  | "gear"
  | "stuck"
  | "share";

/**
 * One grid row: an offer's facts. Program rows are the LADDER rows
 * above, unchanged — a grid row wraps a rung, it does not replace
 * it. Zero-price rows (the referral ask) have no product slug and
 * no price.
 */
export interface GridRow {
  /** Key for the row, used by the resolver's answers. */
  key: string;
  name: string;
  priceLabel: string;
  url: string;
  role: GridRole;
  /** States this row serves (grid doc §2.1). */
  states: GridState[];
  /** The need this row answers (grid doc §2.1). */
  needs: GridNeed[];
  /** The ladder rung this row wraps, if any. Null = a non-program row. */
  rung: LadderRung | null;
  /** Deal label + line, when the row has approved deal copy. Absent on rows that are never pitched (the guide). */
  dealLabel?: string;
  dealLine?: string;
}

/**
 * The grid config: one row per offer. Program rows are built from
 * LADDER (same rank, product, price, link, deal copy — unchanged),
 * so the grid and the ladder can never drift apart. The referral
 * ask is the zero-price row (grid doc §2.2 — the top cell for a
 * buyer who owns everything, and for an unrecognised product).
 * NOT in B1: the kit row (Gavin names it, Q14–15), the gift row
 * (Build 11), the help-page row (Build 6) — each arrives with its
 * build, as one row, never a code change.
 *
 * Flagship rows (Build 10a, 2026-11-30 — plan §2.10, grid doc §2.3):
 * the package, the program-only, and the first block are grid rows,
 * NOT ladder rungs. The block is a slice of the Flagship rung (Q69)
 * and the program-only is a variant of the same rung (Q68) — adding
 * them as rungs would change the weekly deal, and the weekly deal
 * stays exactly today's deal until the program opens (the Flagship
 * rung above is still the $497 waitlist rung). These rows have no
 * deal copy: the grid config never holds copy Gavin has not
 * approved, and no weekly-deal copy exists for the package (the
 * audit's one-sentence pitch is not approved deal copy). The
 * chooser (B4) and the completion choice screen (B10b) read these
 * rows directly; the weekly never pitches them. Buyer-specific
 * prices (completer $763/$463, block upgrades $616/$316, the Q52
 * lock, the Q70(a) upgrade) live in lib/flagship.ts — the row
 * carries the list price, the functions carry the buyer's price.
 * Working name "The Finisher's Flagship" is PROPOSED (plan Q51 —
 * Gavin names it); the row name stays "Flagship package" until then.
 */
export const GRID_CONFIG: GridRow[] = [
  ...LADDER.map((rung): GridRow => {
    const role: GridRole =
      rung.rank === 0
        ? "attraction"
        : rung.rank === LADDER.length - 1
          ? "continuity"
          : "upsell";
    return {
      key: rung.product ?? "guide",
      name: rung.name,
      priceLabel: rung.priceLabel,
      url: rung.url,
      role,
      states: [0, 1, 2, 3, 4, 5, 6, 7, 8],
      needs: rung.rank === 0 ? ["start"] : ["next-step"],
      rung,
      dealLabel: rung.dealLabel,
      dealLine: rung.dealLine,
    };
  }),
  {
    key: "referral",
    name: "Referral ask",
    priceLabel: "$0",
    url: REFERRAL_ASK.url,
    role: "referral",
    states: [0, 1, 2, 3, 4, 5, 6, 7, 8],
    needs: ["share"],
    rung: null,
    dealLabel: REFERRAL_ASK.label,
    dealLine: REFERRAL_ASK.line,
  },
  // Flagship package rows (Build 10a — plan §2.10, grid doc §2.3).
  // State 4 is the Starter-buyer family; the "Starter completer"
  // (grid doc state 4b — 18 full sessions logged) is state 4 plus
  // the tracker proof, not a new axis value (see lib/flagship.ts
  // isStarterCompleter). The block is offered to anyone (Q70(b)),
  // but the grid offers it to the Starter buyer — a stranger's
  // first step is Starter, not the block.
  {
    key: "flagship-package",
    name: "Flagship package",
    priceLabel: "$1,200",
    url: `${SITE}/flagship`,
    role: "upsell",
    states: [4],
    needs: ["next-step"],
    rung: null,
  },
  {
    key: "flagship-program-only",
    name: "Flagship program-only",
    priceLabel: "$900",
    url: `${SITE}/flagship`,
    role: "downsell",
    states: [4],
    needs: ["next-step"],
    rung: null,
  },
  {
    key: "flagship-block",
    name: "Flagship first block",
    priceLabel: "$147",
    url: `${SITE}/flagship`,
    role: "downsell",
    states: [4],
    needs: ["next-step"],
    rung: null,
  },
];

/**
 * The client state for a reader, derived from what they own (grid
 * doc §3.1 input 1 — the state is what they already own). The
 * weekly goes to subscribers, so a reader who owns nothing is state
 * 3 (email subscriber), not state 0/1. Self-Study (rank 2) has no
 * grid state of its own — it is a Starter-family buy, so it reads
 * as state 4 (Starter buyer). An unrecognised product reads as
 * state 7 (owns everything) — the safe side is the referral ask,
 * never a pitch down.
 */
export function stateForProducts(products: string[]): GridState {
  const owned = highestOwnedRank(products);
  if (owned >= TOP_RANK) return 7;
  if (owned === 3) return 6;
  if (owned >= 1) return 4;
  return 3;
}

/** Ranked grid options for a reader: the primary + up to 2 secondaries. */
export interface GridOptions {
  primary: WeeklyDeal;
  secondaries: WeeklyDeal[];
}

/**
 * The grid resolver (Build 1 — grid doc §5.1). Pure function,
 * unit-testable without a DB, like the old resolver.
 *
 * The primary is EXACTLY today's weekly deal
 * (weeklyDealForProducts) — the next rung up, or the referral ask
 * at the top. The weekly uses the primary only, so nothing the
 * reader sees changes in B1.
 *
 * The secondaries are the safety net (grid doc §3.2): the Share
 * cell for the reader's state (grid doc §2.3) — the referral ask
 * for a buyer (states 4–7). They never contradict the primary:
 * never the same offer, never something owned, never two rungs up.
 * Only rows that exist in the config with approved deal copy can
 * be a secondary — which in B1 is the referral ask only. The kit,
 * gift, and help rows will add secondaries when they land; until
 * then a reader who owns nothing has no secondary, and that is
 * correct (the guide is the base they already own, not a pitch).
 *
 * `state` is the reader's grid state (§2.1). When omitted it is
 * derived from what they own (stateForProducts).
 */
export function gridOptionsFor(
  products: string[],
  state?: GridState
): GridOptions {
  const primary = weeklyDealForProducts(products);
  const readerState = state ?? stateForProducts(products);
  const secondaries: WeeklyDeal[] = [];
  if (primary.key !== "referral" && readerState >= 4 && readerState <= 7) {
    // Share cell (§2.3): states 4–7 get the referral ask beside the
    // primary. The primary is a program rung here, so the referral
    // ask is never a duplicate and never something owned.
    secondaries.push(REFERRAL_ASK);
  }
  return { primary, secondaries: secondaries.slice(0, 2) };
}

// ---------------------------------------------------------------------------
// Send gate (Gavin 2026-11-23) — who may receive marketing email at all.
// ---------------------------------------------------------------------------
//
// While the gate is ON, ONLY the allowlist receives marketing email:
// the sequence, the weekly, post-purchase, winback, and live sends
// from the test route. Everyone else is skipped and logged
// (status `skipped-not-allowlisted`), never sent — dry runs report
// the skip the same way. A gated skip is TERMINAL for that email:
// the gate period is a blackout, not a deferral — the skipped step
// advances to finished, it does not sit due waiting for the gate to
// lift. When the gate lifts, new enrollments flow normally.
//
// The gate is ON by default and ONLY Gavin lifts it (flip
// NEWSLETTER_SEND_GATE_ON to false). Nobody else — not a launch
// step, not a test, not a "the list looks clean now" judgement call.
//
// The guide email itself is NOT gated: it is transactional (the PDF
// someone asked for). While the gate is ON, guide-signup also does
// NOT enroll new signups into the sequence — they land on the list
// at step 0 with no sequence and no next_send_at (like the flagship
// lead today), so nobody silently queues up for the day the gate
// lifts. Enrollment becomes a deliberate step when Gavin lifts it.
//
// The allowlist is Gavin's address and Grim's — one spelling each.
// The system treats the two casings of Gavin's address as ONE
// address (emails are normalized — trim + lowercase — at every entry
// point, lib/newsletter.ts normalizeEmail, and the DB enforces
// case-insensitive uniqueness), so the allowlist holds the lowercase
// form only. Matching is still case-insensitive as a belt-and-braces.
export const NEWSLETTER_SEND_GATE_ON = true;

export const NEWSLETTER_ALLOWLIST = [
  "gavinstanifer@live.com",
  "grim1051990@gmail.com",
] as const;

/** Case-insensitive allowlist check. */
export function isAllowlisted(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return (NEWSLETTER_ALLOWLIST as readonly string[]).some(
    (allowed) => allowed.toLowerCase() === normalized
  );
}

/** The one check every marketing send path calls: may this address receive marketing email right now? */
export function marketingSendAllowed(email: string): boolean {
  return !NEWSLETTER_SEND_GATE_ON || isAllowlisted(email);
}

// ---------------------------------------------------------------------------
// Timing + thresholds the system acts on (Job 2 — no hardcoding).
// These are the numbers the ENGINE uses; the email bodies' own numbers
// (approved copy, prices inside sentences, the guarantee) stay exactly
// as approved and are NOT config — see the sweep note in the design
// doc. Provider facts stay literal too: the 100KB Gmail clipping
// guardrail in buildMarketingEmail is Gmail's limit, not a tunable.
// ---------------------------------------------------------------------------

/** Sunset policy (research B6, winback B9): days of silence (no opens or clicks) before a subscriber is enrolled in the winback sequence. */
export const SUNSET_SILENT_DAYS = 90;

/** Admin stats: the "joined recently" window ("joined7d" on the admin screen). */
export const ADMIN_JOINED_WINDOW_DAYS = 7;
