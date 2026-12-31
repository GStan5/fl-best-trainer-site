// THE ENTRIES LEDGER — season rules, premium perks, and the free-entry
// law for the ONE entry system (L-01). Pure logic: no DB, no network,
// no React. Every value reads from overhaulConfig (Principle 25); the
// unit tests in entries.test.ts pin the behaviour.
//
// Built ON the standing ledger (L-01..L-03, VERIFIED): the rates and
// the free weekly cap live in tracker.ts / config and are not repeated
// here. This file adds only what L-04/L-05/L-06 rule:
//
//   L-05 — free and member entries reset each season; premium entries
//          do not (config: entries.reset = "seasonal").
//   L-04 — premium perks inside the same system: entries never expire,
//          entries can be gifted, workouts count double in charity
//          windows (config: entries.premiumPerks).
//   L-06 — giveaway entry is FREE for everyone, always; a paid-only
//          entry can be an illegal lottery (config: entries.freeEntry).
//
// LEDGER MECHANICS ONLY: nothing here displays a reward option (L-17's
// route rule — an option shows only when its route is live), builds a
// tier reward list, moves money, or sends anything.

import { overhaulConfig } from "./config.ts";
import { entriesPerWorkout, type Plan } from "./tracker.ts";

/* ------------------------------------------------------------------ */
/* Entry lots — a balance is lots, each earned in one season           */
/* ------------------------------------------------------------------ */

export interface EntryLot {
  /** The plan the entries were earned under. A lot keeps its earning
   *  plan: the season rules judge a lot by the plan that earned it. */
  plan: Plan;
  /** The season the entries were earned in (a season label, e.g.
   *  "2027-spring"). Seasons are labels, not dates — the caller names
   *  the current one. */
  season: string;
  /** Whole entries in this lot. Never negative. */
  entries: number;
}

/** Total entries across a set of lots. */
export function balanceOf(lots: EntryLot[]): number {
  return lots.reduce((sum, lot) => sum + Math.max(0, lot.entries), 0);
}

/* ------------------------------------------------------------------ */
/* L-04 — who holds the premium perks                                  */
/* ------------------------------------------------------------------ */

/**
 * The premium perks belong to the plans named in config
 * (entries.premiumPerks.plans — premium only). Earners ride at the
 * premium RATE (L-03) but the rate is not the perks: no source gives
 * earners the perks, so they do not hold them here.
 */
export function hasPremiumPerks(plan: Plan): boolean {
  return overhaulConfig.entries.premiumPerks.plans.includes(plan);
}

/* ------------------------------------------------------------------ */
/* L-05 + L-04 — the season reset and expiry                           */
/* ------------------------------------------------------------------ */

/**
 * L-05: at a season rollover, free and member entries reset — they do
 * not carry into the new season. Premium entries do not reset (L-04:
 * they never expire), so premium lots carry whole. A lot earned in
 * the season that just ended and a lot earned three seasons ago are
 * judged the same way: by the plan that earned them.
 *
 * The reset mode is config (entries.reset = "seasonal"); any other
 * mode carries everything, so the behaviour changes with the data,
 * never with this code.
 */
export function applySeasonRollover(lots: EntryLot[]): EntryLot[] {
  if (overhaulConfig.entries.reset !== "seasonal") return [...lots];
  return lots.filter(
    (lot) => lot.entries > 0 && hasPremiumPerks(lot.plan)
  );
}

/**
 * The balance that stands in a given season: lots earned in an older
 * season count only when their plan is exempt from the reset. Lots
 * earned in the current season always count. (Equivalent to rolling
 * the ledger forward season by season with applySeasonRollover; this
 * is the read-side form the surfaces use.)
 */
export function balanceInSeason(lots: EntryLot[], season: string): number {
  return balanceOf(
    lots.filter((lot) => lot.season === season || hasPremiumPerks(lot.plan))
  );
}

/**
 * L-04/L-05, the expiry rule as one word per plan: premium entries
 * "never" expire; free and member entries end with their season
 * ("season-end") — the reset IS their expiry, one mechanism, not two.
 */
export function entryExpiry(plan: Plan): "never" | "season-end" {
  return hasPremiumPerks(plan) && overhaulConfig.entries.premiumPerks.neverExpire
    ? "never"
    : "season-end";
}

/* ------------------------------------------------------------------ */
/* L-04 — gifting                                                      */
/* ------------------------------------------------------------------ */

export interface GiftResult {
  ok: boolean;
  /** Why the gift was refused, when it was. Plain words for the log. */
  reason: string | null;
  /** The sender's lots after the gift (unchanged when refused). */
  senderLots: EntryLot[];
  /** The lot the friend receives, when the gift went through: the
   *  gifted entries, in the season they are gifted in, still premium
   *  lots — a gift never changes what the entries are (L-01: the same
   *  one system), so gifted premium entries keep the no-reset nature
   *  they were earned with. */
  giftedLot: EntryLot | null;
}

/**
 * L-04: premium entries can be gifted to a friend/teammate. Only a
 * plan holding the perks can gift, only whole entries, only up to the
 * sender's standing balance in the current season, and never to
 * herself (a gift to the same person is no gift). Lots are spent
 * oldest-season first, so what she keeps is her newest entries.
 * Pure bookkeeping: no money moves, nothing is sent.
 */
export function giftEntries(input: {
  senderPlan: Plan;
  senderLots: EntryLot[];
  amount: number;
  currentSeason: string;
  samePerson: boolean;
}): GiftResult {
  const refused = (reason: string): GiftResult => ({
    ok: false,
    reason,
    senderLots: input.senderLots,
    giftedLot: null,
  });

  if (!hasPremiumPerks(input.senderPlan) || !overhaulConfig.entries.premiumPerks.canGift) {
    return refused("Only premium entries can be gifted.");
  }
  if (input.samePerson) return refused("Entries cannot be gifted to the same person.");
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    return refused("A gift is a whole number of entries, at least 1.");
  }
  // What she can gift is what stands for her in this season — for a
  // premium sender that is every lot she holds (none ever reset).
  if (input.amount > balanceInSeason(input.senderLots, input.currentSeason)) {
    return refused("A gift cannot be more than the balance.");
  }

  let remaining = input.amount;
  const senderLots: EntryLot[] = [];
  for (const lot of input.senderLots) {
    if (remaining === 0 || lot.entries <= 0) {
      if (lot.entries > 0) senderLots.push(lot);
      continue;
    }
    const taken = Math.min(lot.entries, remaining);
    remaining -= taken;
    if (lot.entries - taken > 0) {
      senderLots.push({ ...lot, entries: lot.entries - taken });
    }
  }

  return {
    ok: true,
    reason: null,
    senderLots,
    giftedLot: {
      plan: input.senderPlan,
      season: input.currentSeason,
      entries: input.amount,
    },
  };
}

/* ------------------------------------------------------------------ */
/* L-04 — workouts count double in charity windows                     */
/* ------------------------------------------------------------------ */

/**
 * How many workouts a set of finished workouts COUNTS as, for entries.
 * Inside a charity window, a premium member's workouts count double
 * (config multiplier) — the same finished workout earns at the premium
 * rate twice over. Outside a window, and for every other plan in any
 * window, a workout counts once. The charity window itself (when one
 * runs, what it funds) is the charity system's, not the ledger's —
 * the caller passes whether a window is open.
 */
export function countedWorkouts(
  plan: Plan,
  finishedWorkouts: number,
  charityWindowOpen: boolean
): number {
  const done = Math.max(0, Math.floor(finishedWorkouts));
  if (charityWindowOpen && hasPremiumPerks(plan)) {
    return done * overhaulConfig.entries.premiumPerks.charityWindowWorkoutMultiplier;
  }
  return done;
}

/**
 * Entries earned from a set of finished workouts in one week: the
 * counted workouts (charity doubling applied) at the plan's rate
 * (L-02/L-03, via tracker.ts), with the free plan's weekly cap applied
 * to the counted total (L-02: free is capped — the cap is on entries
 * earned in a week, and doubling never applies to the free plan, so
 * the cap's meaning does not move).
 */
export function entriesEarned(input: {
  plan: Plan;
  finishedWorkouts: number;
  charityWindowOpen: boolean;
}): number {
  const counted = countedWorkouts(
    input.plan,
    input.finishedWorkouts,
    input.charityWindowOpen
  );
  const earned = counted * entriesPerWorkout(input.plan);
  if (input.plan === "free") {
    return Math.min(earned, overhaulConfig.entries.freeWeeklyCap);
  }
  return earned;
}

/* ------------------------------------------------------------------ */
/* L-06 — giveaway entry is FREE for everyone, always                  */
/* ------------------------------------------------------------------ */

/**
 * The cost of entering a giveaway, in money or in entries: 0, for
 * every plan, always (config: entries.freeEntry = "always",
 * entries.giveawayEntryCost = 0). A paid-only entry can be an illegal
 * lottery — prize + chance + pay-to-enter — so there is no plan, no
 * balance, and no season in which entering costs anything.
 */
export function giveawayEntryCost(): number {
  return overhaulConfig.entries.giveawayEntryCost;
}

/**
 * Anyone can enter a giveaway: every plan, at any balance — even a
 * balance of 0. Members simply earn entries faster (L-02); entering
 * itself is never bought.
 */
export function canEnterGiveaway(plan: Plan, balance: number): boolean {
  void plan;
  void balance;
  return (
    overhaulConfig.entries.freeEntry === "always" &&
    overhaulConfig.entries.giveawayEntryFree &&
    giveawayEntryCost() === 0
  );
}
