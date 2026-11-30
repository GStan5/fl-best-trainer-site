// The Flagship package (Build 10a, plan §2.10 / offer-grid-design.md
// §2.3, §6.2 — G24, the front-end that funds acquisition).
//
// PURE logic: no database, no env, no fetch. Every function here is
// testable without a database (see lib/flagship.test.ts). The data
// layer (checkout — does not exist yet) calls these with the buyer's
// state and writes what they return. The writes themselves are
// BLOCKED (lib/flagship-migration.sql — defined only, not applied):
// grant writes, membership rows, and credit grants are database
// changes, and database changes wait on Gavin's explicit approval
// (his 2026-11-29 standing safety rule — never touch the database
// or in-person data).
//
// Design rules carried in code (sources in comments):
// - Prices (DECIDED, plan §2.10): package list $1,200 one time or
//   3x$400; completer $763 membership path / $651 standalone path
//   ($1,200 - $400 completion bonus - $37 / $149 credit — Q60, the
//   $149 counts, DECIDED 2026-11-28); program-only $900 list / 3x$300,
//   completer $463 / $351 (Q68); first block $147 (Q69), credited
//   ONCE toward the package ($616 / $504) or program-only ($316 /
//   $204) on the COMPLETER prices, never on top of the bonus.
// - Completer prices are one-time only (Q67, DECIDED — Gavin: "One
//   time only"). List installments are exact (3x$400 = $1,200;
//   3x$300 = $900). The block is $147 one time, no installments.
// - Q52 lock: finisher prices ($763/$463 membership; $651/$351
//   standalone) and upgrades ($616/$316; $504/$204) are LOCKED for
//   4 weeks from the LATER of (block purchase) or (Starter
//   completion). After the lock they lapse to list ($1,200/$900) —
//   the $400 bonus + the $37/$149 credit lapse with the completer
//   offer. What the buyer already paid still credits: the $147 block
//   is never re-bought, a program-only buyer still credits their
//   $463/$351. The founder grant is NOT governed by the window —
//   a Starter completer who buys the package gets the grant whenever
//   they buy (the window governs price only).
// - Q70(a) upgrade: program-only -> package for the $300 difference,
//   4 weeks from the program-only purchase (DECIDED). After the
//   window: $737 completer membership ($1,200 - $463) / $849
//   standalone ($1,200 - $351) / $300 list (unchanged — no completer
//   price to lapse). The program is NEVER re-bought.
// - Q70(b): non-finishers CAN buy the $147 block; their upgrades are
//   list-minus-$147 (package $1,053, program-only $753, NO window).
//   A non-finisher who buys the block and THEN completes Starter gets
//   the completer prices for their Starter path (membership $616/$316;
//   standalone $504/$204), locked 4 weeks from COMPLETION; after that
//   window $1,053/$753.
// - Ownership is buy-once/own-forever (access never lapses). The
//   program is used THROUGH the membership's tracker/tools, but you
//   do NOT have to pay monthly to use the plan. No 1-to-1 anywhere
//   in the package copy; no promise of future updates (updates reach
//   owners as a bonus, never promised).
// - The free-year vs free-plan choice is by PREFERENCE, never
//   presented as equal: free year $2,548 (13 x $196) vs one $147 plan.
//   The plan branch is GATED on a DISTINCT $147 plan existing (Q47 /
//   B10c) — the block does NOT satisfy it (it IS the Flagship).
// - Video credits (Q61, BOUNDED): 4 credits, Video Fix format only,
//   one exercise per video, ~10 minutes, 3 sets x 3 angles (side,
//   front, other side) per set; 6-month expiry from issue (universal
//   rule, DECIDED 2026-11-29 — supersedes the 12-month expiry);
//   max 1 redemption/week per buyer; counts in the form-check 5/week
//   cap, same queue. Redemption is GATED on the form-check queue
//   existing (PARKED — no queue yet, so no credit can be redeemed).
//   Fulfillment is by a hired certified professional personal
//   trainer, NOT Gavin — copy says "by a certified professional
//   personal trainer", NEVER "Gavin" and never "I".
// - Guarantee (Q62, DECIDED — Gavin, tapped "First block"): finish
//   the first 4-week block, retest Day 42, refund the price paid if
//   the numbers don't improve, conditional on doing the work +
//   retesting. Covers package, program-only, AND the $147 block.

// ---------------------------------------------------------------------------
// Config values (design values, not code magic — change them here)
// ---------------------------------------------------------------------------

/** Package list price, cents (Q60). */
export const FLAGSHIP_LIST_CENTS = 120000;
/** Package list installments: 3 x $400 = $1,200 exact. */
export const FLAGSHIP_LIST_INSTALLMENTS = 3;
export const FLAGSHIP_LIST_INSTALLMENT_CENTS = 40000;
/** Completion bonus earned by finishing the 6-week Starter (Q60). */
export const FLAGSHIP_COMPLETION_BONUS_CENTS = 40000;
/** The $37 you already paid — membership path (Q60, Q65). */
export const STARTER_MEMBERSHIP_CREDIT_CENTS = 3700;
/** The $149 you already paid — standalone path (Q60, DECIDED). */
export const STARTER_STANDALONE_CREDIT_CENTS = 14900;
/** Program-only list price, cents (Q68). */
export const PROGRAM_ONLY_LIST_CENTS = 90000;
/** Program-only list installments: 3 x $300 = $900 exact. */
export const PROGRAM_ONLY_INSTALLMENTS = 3;
export const PROGRAM_ONLY_INSTALLMENT_CENTS = 30000;
/** First block price, cents (Q69). */
export const FIRST_BLOCK_CENTS = 14700;
/** Program-only -> package upgrade, in window (Q70(a)). */
export const PROGRAM_ONLY_UPGRADE_CENTS = 30000;
/** Q52 lock / Q70(a) window length: 4 weeks. */
export const FLAGSHIP_WINDOW_DAYS = 28;
/** Starter completion = 18 full session logs (plan §2.10; B5c
 *  STARTER_SESSION_COUNT is the same value — the two must agree
 *  when the branches land together. */
export const FLAGSHIP_COMPLETION_SESSIONS = 18;
/** Video credits with the package (Q61). */
export const VIDEO_CREDITS_PER_PACKAGE = 4;
/** Universal 6-month expiry (DECIDED 2026-11-29). */
export const VIDEO_CREDIT_EXPIRY_MONTHS = 6;
/** Max 1 redemption per week per buyer (Q61 pacing). */
export const VIDEO_CREDIT_MAX_PER_WEEK = 1;
/** Form-check queue cap the credits count in (Q61). */
export const FORM_CHECK_WEEKLY_CAP = 5;
/** Free year of premium with the package: 13 cycles (Q60). */
export const FREE_YEAR_CYCLES = 13;
/** Top-tier cycle price the free year is valued at (repriced
 *  2026-11-29: $196/cycle). */
export const TOP_TIER_CYCLE_CENTS = 19600;
/** Founder rate while active (repriced 2026-11-29 from $69). */
export const FOUNDER_RATE_CENTS = 9200;
/** One video credit's counted value: a Video Fix is $99. */
export const VIDEO_CREDIT_VALUE_CENTS = 9900;
/** The $147 plan branch value (Q47 — the free-plan choice). */
export const FREE_PLAN_VALUE_CENTS = 14700;

/** The counted package stack (plan §2.10, repriced 2026-11-29):
 *  program at its own list $900 + 4 video credits $396 + free year
 *  $2,548 = $3,844. The founder lock's first-year savings are NOT
 *  counted (Grand Slam precedent). */
export const PACKAGE_STACK_CENTS = 384400;

// ---------------------------------------------------------------------------
// Day math (YYYY-MM-DD strings, UTC — same convention as B5c
// lib/tracker.ts. These helpers are duplicated here because the
// tracker module is not in this tree yet (B5c is its own preview
// branch); when the branches land together they should be shared,
// not copied — recorded, not hidden.)
// ---------------------------------------------------------------------------

export function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function dayString(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setUTCDate(d.getUTCDate() + n);
  return dayString(d);
}

export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 + n, d));
  return dayString(date);
}

export function daysBetween(a: string, b: string): number {
  return Math.round(
    (parseDay(b).getTime() - parseDay(a).getTime()) / 86400000
  );
}

// ---------------------------------------------------------------------------
// Buyer state (what the buyer owns + when — the inputs every price
// below is computed from; nothing here reads a database)
// ---------------------------------------------------------------------------

/** Which Starter the buyer took: the $37 first month of premium
 *  (membership path, Q65) or the $149 plan on its own (standalone
 *  path). Null when they did not complete Starter. */
export type StarterPath = "membership" | "standalone";

export interface FlagshipBuyer {
  /** Completed the 6-week Starter (18 full session logs — the
   *  tracker is the proof; see isStarterCompleter). */
  completedStarter: boolean;
  starterPath: StarterPath | null;
  /** YYYY-MM-DD of the 18th full session log, or null. */
  completionDate: string | null;
  ownsBlock: boolean;
  /** YYYY-MM-DD the block was purchased, or null. */
  blockPurchasedAt: string | null;
  ownsProgramOnly: boolean;
  /** YYYY-MM-DD the program-only was purchased, or null. */
  programOnlyPurchasedAt: string | null;
  ownsPackage: boolean;
}

/** A buyer who owns nothing yet (the list-price case). */
export function emptyFlagshipBuyer(): FlagshipBuyer {
  return {
    completedStarter: false,
    starterPath: null,
    completionDate: null,
    ownsBlock: false,
    blockPurchasedAt: null,
    ownsProgramOnly: false,
    programOnlyPurchasedAt: null,
    ownsPackage: false,
  };
}

// ---------------------------------------------------------------------------
// Completion proof (the tracker is the proof — plan §2.10)
// ---------------------------------------------------------------------------

/**
 * Starter completion from the tracker's full-session days (B5c
 * fullSessionDates: distinct days with a full session logged, at
 * most 1 completion-credit per calendar day, sorted ascending).
 * Completion = the 18th full session log. Returns the completion
 * date (the 18th day) or null when not complete.
 */
export function starterCompletionDate(
  fullSessionDates: string[]
): string | null {
  if (fullSessionDates.length < FLAGSHIP_COMPLETION_SESSIONS) return null;
  return fullSessionDates[FLAGSHIP_COMPLETION_SESSIONS - 1];
}

export function isStarterCompleter(fullSessionDates: string[]): boolean {
  return starterCompletionDate(fullSessionDates) !== null;
}

// ---------------------------------------------------------------------------
// Q52 lock (the 4-week window on the finisher prices)
// ---------------------------------------------------------------------------

export interface LockStatus {
  /** Is a completer price locked right now? */
  locked: boolean;
  /** The day the lock runs from (the LATER of block purchase or
   *  Starter completion — the unified rule). Null when no lock. */
  lockStartDay: string | null;
  /** The day the lock ends (lock start + 28 days). Null when none. */
  lockEndsDay: string | null;
}

/**
 * The Q52 lock: 4 weeks from the LATER of (block purchase) or
 * (Starter completion). A completer who never buys the block has 4
 * weeks from completion (Day 42 -> Day 70). No lock exists for a
 * buyer who neither completed Starter nor bought the block — there
 * is no completer price to lock.
 */
export function lockStatusFor(
  buyer: FlagshipBuyer,
  nowDay: string
): LockStatus {
  const starts: string[] = [];
  if (buyer.completionDate) starts.push(buyer.completionDate);
  if (buyer.blockPurchasedAt) starts.push(buyer.blockPurchasedAt);
  if (starts.length === 0) {
    return { locked: false, lockStartDay: null, lockEndsDay: null };
  }
  const lockStartDay = starts.sort()[starts.length - 1];
  const lockEndsDay = addDays(lockStartDay, FLAGSHIP_WINDOW_DAYS);
  return {
    locked: daysBetween(nowDay, lockEndsDay) > 0,
    lockStartDay,
    lockEndsDay,
  };
}

// ---------------------------------------------------------------------------
// Prices (every price in the design, as pure functions of the buyer)
// ---------------------------------------------------------------------------

/** Why this price — the rule that produced it (never hidden). */
export type PriceBasis =
  | "list"
  | "completer-in-lock"
  | "completer-block-in-lock"
  | "list-minus-block"
  | "program-only-upgrade-in-window"
  | "program-only-upgrade-after-window"
  | "list-minus-program-only";

export interface FlagshipPrice {
  /** Price in cents, or null when the buyer already owns it (never
   *  pitch what they own — the owned-state rule). */
  cents: number | null;
  basis: PriceBasis | "already-owned";
}

function completerPrice(
  buyer: FlagshipBuyer,
  listCents: number
): number {
  const bonusAndCredit =
    FLAGSHIP_COMPLETION_BONUS_CENTS +
    (buyer.starterPath === "standalone"
      ? STARTER_STANDALONE_CREDIT_CENTS
      : STARTER_MEMBERSHIP_CREDIT_CENTS);
  return listCents - bonusAndCredit;
}

/**
 * The package price for this buyer (Q60/Q69/Q70(a)/Q70(b)/Q52).
 * A program-only owner buys the package through the upgrade path
 * (Q70(a)) — never the direct price. A block owner never re-buys
 * the block: the $147 still credits after the lock lapses.
 */
export function packagePriceFor(
  buyer: FlagshipBuyer,
  nowDay: string
): FlagshipPrice {
  if (buyer.ownsPackage) return { cents: null, basis: "already-owned" };
  if (buyer.ownsProgramOnly) {
    const upgrade = programOnlyUpgradeFor(buyer, nowDay);
    return {
      cents: upgrade.cents,
      basis: upgrade.inWindow
        ? "program-only-upgrade-in-window"
        : "program-only-upgrade-after-window",
    };
  }
  const lock = lockStatusFor(buyer, nowDay);
  if (buyer.completedStarter && lock.locked) {
    if (buyer.ownsBlock) {
      return {
        cents: completerPrice(buyer, FLAGSHIP_LIST_CENTS) - FIRST_BLOCK_CENTS,
        basis: "completer-block-in-lock",
      };
    }
    return {
      cents: completerPrice(buyer, FLAGSHIP_LIST_CENTS),
      basis: "completer-in-lock",
    };
  }
  if (buyer.ownsBlock) {
    return {
      cents: FLAGSHIP_LIST_CENTS - FIRST_BLOCK_CENTS,
      basis: "list-minus-block",
    };
  }
  return { cents: FLAGSHIP_LIST_CENTS, basis: "list" };
}

/**
 * The program-only price for this buyer (Q68/Q69/Q70(b)/Q52).
 * Same lock and block-credit rules as the package, on the $900 list.
 */
export function programOnlyPriceFor(
  buyer: FlagshipBuyer,
  nowDay: string
): FlagshipPrice {
  if (buyer.ownsProgramOnly) return { cents: null, basis: "already-owned" };
  const lock = lockStatusFor(buyer, nowDay);
  if (buyer.completedStarter && lock.locked) {
    if (buyer.ownsBlock) {
      return {
        cents:
          completerPrice(buyer, PROGRAM_ONLY_LIST_CENTS) - FIRST_BLOCK_CENTS,
        basis: "completer-block-in-lock",
      };
    }
    return {
      cents: completerPrice(buyer, PROGRAM_ONLY_LIST_CENTS),
      basis: "completer-in-lock",
    };
  }
  if (buyer.ownsBlock) {
    return {
      cents: PROGRAM_ONLY_LIST_CENTS - FIRST_BLOCK_CENTS,
      basis: "list-minus-block",
    };
  }
  return { cents: PROGRAM_ONLY_LIST_CENTS, basis: "list" };
}

/**
 * The first block: $147 for anyone who does not own it (Q69/Q70(b)
 * — the block is a $147 catalog product, not only for completers).
 * Null when owned — never pitch what they own.
 */
export function blockPriceFor(buyer: FlagshipBuyer): FlagshipPrice {
  if (buyer.ownsBlock) return { cents: null, basis: "already-owned" };
  return { cents: FIRST_BLOCK_CENTS, basis: "list" };
}

// ---------------------------------------------------------------------------
// Q70(a) — program-only -> package upgrade
// ---------------------------------------------------------------------------

export interface ProgramOnlyUpgrade {
  cents: number;
  inWindow: boolean;
  /** The day the 4-week window ends. Null when no purchase. */
  windowEndsDay: string | null;
}

/**
 * The Q70(a) upgrade: $300 within 4 weeks of the program-only
 * purchase. After the window: $1,200 minus what they paid —
 * $737 completer membership / $849 standalone / $300 list
 * (unchanged — no completer price to lapse).
 */
export function programOnlyUpgradeFor(
  buyer: FlagshipBuyer,
  nowDay: string
): ProgramOnlyUpgrade {
  const windowEndsDay = buyer.programOnlyPurchasedAt
    ? addDays(buyer.programOnlyPurchasedAt, FLAGSHIP_WINDOW_DAYS)
    : null;
  const inWindow =
    windowEndsDay !== null && daysBetween(nowDay, windowEndsDay) > 0;
  if (inWindow) {
    return { cents: PROGRAM_ONLY_UPGRADE_CENTS, inWindow, windowEndsDay };
  }
  if (!buyer.completedStarter) {
    return { cents: PROGRAM_ONLY_UPGRADE_CENTS, inWindow: false, windowEndsDay };
  }
  const paid = completerPrice(buyer, PROGRAM_ONLY_LIST_CENTS);
  return {
    cents: FLAGSHIP_LIST_CENTS - paid,
    inWindow: false,
    windowEndsDay,
  };
}

// ---------------------------------------------------------------------------
// The choice set (B10b reads this — the completer choice set, side by
// side, package first as the obvious choice)
// ---------------------------------------------------------------------------

export interface ChoiceSetOption {
  key: "package" | "program-only" | "block";
  name: string;
  /** Buyer-specific price in cents (null = already owned, omitted). */
  priceCents: number | null;
  basis: PriceBasis | "already-owned";
  /** The package is flagged as the obvious choice (plan §2.10). */
  isObviousChoice: boolean;
}

/**
 * The Flagship choice set for this buyer, package first. Owned
 * options are returned with price null (never pitched) so the
 * screen can omit them. The $249 plans and 4-Week Membership core
 * are NOT here — they are separate grid rows (S1 / B8), not
 * Flagship prices.
 */
export function flagshipChoiceSetFor(
  buyer: FlagshipBuyer,
  nowDay: string
): ChoiceSetOption[] {
  const pkg = packagePriceFor(buyer, nowDay);
  const programOnly = programOnlyPriceFor(buyer, nowDay);
  const block = blockPriceFor(buyer);
  return [
    {
      key: "package",
      name: "Flagship package",
      priceCents: pkg.cents,
      basis: pkg.basis,
      isObviousChoice: true,
    },
    {
      key: "program-only",
      name: "Flagship program-only",
      priceCents: programOnly.cents,
      basis: programOnly.basis,
      isObviousChoice: false,
    },
    {
      key: "block",
      name: "Flagship first block",
      priceCents: block.cents,
      basis: block.basis,
      isObviousChoice: false,
    },
  ];
}

// ---------------------------------------------------------------------------
// The $400-off path (Q73, DECIDED — beside the non-finisher pricing)
// ---------------------------------------------------------------------------

/** Approved copy (plan §2.10, Q73) — the only words this path uses. */
export const FOUR_HUNDRED_OFF_PATH_LINE =
  "Finish the Starter, earn $400 off the Flagship";

export interface FourHundredOffPath {
  /** Show the path only to a buyer who has NOT completed Starter. */
  show: boolean;
  /** The bonus is the $400; the $37/$149 credit is a SEPARATE line
   *  at checkout — the copy must not say "$437 off". */
  bonusCents: number;
  starterMembershipPriceCents: number;
  starterStandalonePriceCents: number;
}

export function fourHundredOffPathFor(buyer: FlagshipBuyer): FourHundredOffPath {
  return {
    show: !buyer.completedStarter,
    bonusCents: FLAGSHIP_COMPLETION_BONUS_CENTS,
    starterMembershipPriceCents: STARTER_MEMBERSHIP_CREDIT_CENTS,
    starterStandalonePriceCents: STARTER_STANDALONE_CREDIT_CENTS,
  };
}

// ---------------------------------------------------------------------------
// Grant source `flagship-package` (Q48/Q60/Q68 — the founder rate)
// ---------------------------------------------------------------------------

/** The grant source written in Stripe subscription metadata. */
export const FLAGSHIP_PACKAGE_GRANT_SOURCE = "flagship-package";

export interface FlagshipGrant {
  email: string;
  source: typeof FLAGSHIP_PACKAGE_GRANT_SOURCE;
  /** The purchase that wrote the grant: a completer package buy, or
   *  a completer program-only -> package upgrade (the upgrade IS the
   *  package purchase, in two steps). */
  grantedOn: "package-purchase" | "program-only-upgrade";
  grantedAt: string;
  /** The grant does NOT count toward the 20 cohort spots (Q48 —
   *  same as Grand Slam: unlimited, never stated publicly). */
  countsTowardCohortCap: false;
}

/**
 * The `flagship-package` grant for a purchase — or null when no
 * grant writes. Written ONLY on completer PACKAGE purchases: a
 * program-only purchase writes NO grant (even with the $400
 * completion bonus — the bonus is a price, the grant is the founder
 * rate, package-only), a block purchase writes none, a list-price
 * checkout writes none. The founder grant is NOT governed by the
 * Q52 window — a Starter completer who buys the package gets the
 * grant whenever they buy (the window governs price only).
 * Returns the record to write — the write itself is BLOCKED
 * (lib/flagship-migration.sql).
 */
export function grantForPurchase(input: {
  email: string;
  purchase: "package" | "program-only" | "block" | "program-only-upgrade";
  completedStarter: boolean;
  grantedAt: string;
}): FlagshipGrant | null {
  if (!input.completedStarter) return null;
  if (input.purchase === "package") {
    return {
      email: input.email,
      source: FLAGSHIP_PACKAGE_GRANT_SOURCE,
      grantedOn: "package-purchase",
      grantedAt: input.grantedAt,
      countsTowardCohortCap: false,
    };
  }
  if (input.purchase === "program-only-upgrade") {
    return {
      email: input.email,
      source: FLAGSHIP_PACKAGE_GRANT_SOURCE,
      grantedOn: "program-only-upgrade",
      grantedAt: input.grantedAt,
      countsTowardCohortCap: false,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Free year vs free plan (the choice — by PREFERENCE, never equal)
// ---------------------------------------------------------------------------

export interface FreeYearGrant {
  email: string;
  source: typeof FLAGSHIP_PACKAGE_GRANT_SOURCE;
  tier: "top";
  cycles: number;
  startsAt: string;
  endsAt: string;
  /** Mid-first-month: the free year absorbs the first month's
   *  remaining time — 13 free cycles from purchase, not
   *  13-plus-the-remainder; the $37 already paid is not refunded. */
  absorbsFirstMonth: boolean;
  /** Free years do NOT stack (Grand Slam precedent): a buyer holding
   *  a Grand Slam free year who buys the package gets 13 cycles free
   *  at top tier, not 26. */
  stacks: false;
  /** The top-tier product slug the membership row is written with.
   *  Passed in, never invented here: the monthly product aliases in
   *  code still say 147/197 (pre-reprice — the decided top price is
   *  $196/cycle), so the slug is OWED until the Phase 1 cleanup
   *  re-checks the aliases against the decided $196 price. */
  product: string;
  /** Counted value of the free year: 13 x $196 = $2,548. */
  valueCents: number;
}

/**
 * The free year with the package (NOT program-only, NOT block —
 * package-only benefit). 13 cycles from the package purchase. If
 * the buyer holds core, the free year is top-tier (an upgrade for
 * the year). After the year, membership bills at the founder rate
 * ($92/cycle) while active. Returns the record to write — the write
 * itself is BLOCKED (lib/flagship-migration.sql).
 */
export function freeYearGrantForPurchase(input: {
  email: string;
  purchaseDate: string;
  holdsCore: boolean;
  holdsFirstMonth: boolean;
  topTierProduct: string;
}): FreeYearGrant {
  return {
    email: input.email,
    source: FLAGSHIP_PACKAGE_GRANT_SOURCE,
    tier: "top",
    cycles: FREE_YEAR_CYCLES,
    startsAt: input.purchaseDate,
    endsAt: addDays(input.purchaseDate, FREE_YEAR_CYCLES * FLAGSHIP_WINDOW_DAYS),
    absorbsFirstMonth: input.holdsFirstMonth,
    stacks: false,
    product: input.topTierProduct,
    valueCents: FREE_YEAR_CYCLES * TOP_TIER_CYCLE_CENTS,
  };
}

export interface PackageChoice {
  freeYear: FreeYearGrant;
  /** The free-plan branch: one OTHER $147 plan. GATED on a DISTINCT
   *  $147 plan existing (Q47 / B10c) — the block does NOT satisfy
   *  it (it IS the Flagship). Until then the choice screen shows
   *  the free year and the plan branch is not offered — a branch
   *  that promises a product that does not exist is a T-14 failure,
   *  so it is gated, not faked. */
  freePlanAvailable: boolean;
  freePlanGatedReason: string | null;
  /** The values, side by side, never hidden: free year $2,548 vs
   *  one plan $147. The choice is by preference, not by value. */
  freeYearValueCents: number;
  freePlanValueCents: number;
}

export function packageChoiceFor(input: {
  email: string;
  purchaseDate: string;
  holdsCore: boolean;
  holdsFirstMonth: boolean;
  topTierProduct: string;
  /** DISTINCT $147 plans in the catalog (not the block). Empty
   *  today — no distinct $147 plan exists (Q47 OPEN). */
  distinct147Plans: string[];
}): PackageChoice {
  const freeYear = freeYearGrantForPurchase(input);
  const freePlanAvailable = input.distinct147Plans.length > 0;
  return {
    freeYear,
    freePlanAvailable,
    freePlanGatedReason: freePlanAvailable
      ? null
      : "No DISTINCT $147 plan exists yet (Q47 / B10c) — the first block does not satisfy the branch",
    freeYearValueCents: FREE_YEAR_CYCLES * TOP_TIER_CYCLE_CENTS,
    freePlanValueCents: FREE_PLAN_VALUE_CENTS,
  };
}

// ---------------------------------------------------------------------------
// Video credits (Q61, BOUNDED — the grant interface only; redemption
// rides the form-check queue, W1/F1's build)
// ---------------------------------------------------------------------------

/** Approved reviewer copy (standing rule, plan §2.10): the review
 *  is "by a certified professional personal trainer" — NEVER
 *  "Gavin" and never "I". */
export const VIDEO_REVIEWER_COPY = "by a certified professional personal trainer";

/** The submission spec, one credit = one exercise (Q61). */
export const VIDEO_CREDIT_SUBMISSION_SPEC = {
  exercisesPerVideo: 1,
  maxMinutes: 10,
  setsPerExercise: 3,
  anglesPerSet: ["side", "front", "other side"],
} as const;

export interface VideoCreditGrant {
  email: string;
  source: "flagship-package-video-credit";
  creditNo: number;
  grantedAt: string;
  /** 6-month expiry from issue (universal rule, DECIDED 2026-11-29). */
  expiresAt: string;
}

/**
 * The 4 video credits with a package purchase. Returns the grant
 * records — the write itself is BLOCKED (lib/flagship-migration.sql).
 * No credit is granted with program-only or the block (package-only
 * benefit).
 */
export function videoCreditGrantsForPurchase(input: {
  email: string;
  purchase: "package" | "program-only" | "block";
  grantedAt: string;
}): VideoCreditGrant[] {
  if (input.purchase !== "package") return [];
  const grantedDay = input.grantedAt.slice(0, 10);
  const expiresAt = `${addMonths(grantedDay, VIDEO_CREDIT_EXPIRY_MONTHS)}T00:00:00.000Z`;
  return Array.from({ length: VIDEO_CREDITS_PER_PACKAGE }, (_, i) => ({
    email: input.email,
    source: "flagship-package-video-credit" as const,
    creditNo: i + 1,
    grantedAt: input.grantedAt,
    expiresAt,
  }));
}

export interface VideoCreditRedemption {
  allowed: boolean;
  reason: string | null;
}

/**
 * May this credit be redeemed right now? The redemption flow
 * (account -> submit video -> queue -> video back) is a B10b
 * deliverable, gated on the form-check queue existing — until the
 * queue exists, no credit can be redeemed (PARKED). Max 1
 * redemption per week per buyer; redemptions count in the 5/week
 * form-check cap (a redeemed credit is a Video Fix-tier review in
 * that queue; the premium max-2 sub-cap is untouched).
 */
export function canRedeemVideoCredit(input: {
  credit: VideoCreditGrant;
  nowDay: string;
  /** Does the form-check queue exist yet? False today (PARKED). */
  queueExists: boolean;
  /** Redemptions by this buyer in the current week. */
  redemptionsThisWeek: number;
  /** Reviews already in the form-check queue this week. */
  queueUsedThisWeek: number;
}): VideoCreditRedemption {
  if (!input.queueExists) {
    return {
      allowed: false,
      reason: "Form-check queue does not exist yet (PARKED) — no credit can be redeemed until it exists",
    };
  }
  if (daysBetween(input.nowDay, input.credit.expiresAt.slice(0, 10)) <= 0) {
    return { allowed: false, reason: "Credit expired (6 months from issue)" };
  }
  if (input.redemptionsThisWeek >= VIDEO_CREDIT_MAX_PER_WEEK) {
    return {
      allowed: false,
      reason: "Max 1 redemption per week per buyer (Q61 pacing)",
    };
  }
  if (input.queueUsedThisWeek >= FORM_CHECK_WEEKLY_CAP) {
    return {
      allowed: false,
      reason: "Form-check queue is full this week (5/week cap)",
    };
  }
  return { allowed: true, reason: null };
}

// ---------------------------------------------------------------------------
// Guarantee (Q62, DECIDED — the first-block guarantee)
// ---------------------------------------------------------------------------

/**
 * The retest day for the guarantee: Day 42 from the purchase,
 * regardless of completion date (plan §2.10).
 */
export function guaranteeRetestDay(purchaseDay: string): string {
  return addDays(purchaseDay, 42);
}

/**
 * The first-block guarantee refund, in cents (0 when not eligible).
 * Finish the first 4-week block, retest Day 42, and if the numbers
 * don't improve, the price paid comes back — conditional on doing
 * the work + retesting. Covers the package ($763/$651/$1,200),
 * program-only ($463/$351/$900), AND the $147 block — the refund is
 * the price paid, whichever version they hold.
 */
export function firstBlockGuaranteeRefund(input: {
  pricePaidCents: number;
  blockFinished: boolean;
  retested: boolean;
  improved: boolean;
}): number {
  if (!input.blockFinished) return 0;
  if (!input.retested) return 0;
  if (input.improved) return 0;
  return input.pricePaidCents;
}
