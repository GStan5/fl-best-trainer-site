// Unit tests for the entries-ledger season rules (lib/overhaul/
// entries.ts) — L-04 premium perks, L-05 the seasonal reset, L-06 the
// free-entry law, built on the standing L-01..L-03 ledger. Pure data
// checks — no DB, no network. Run with: npm test (node --test).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applySeasonRollover,
  balanceInSeason,
  balanceOf,
  canEnterGiveaway,
  countedWorkouts,
  entriesEarned,
  entryExpiry,
  giftEntries,
  giveawayEntryCost,
  hasPremiumPerks,
  type EntryLot,
} from "./entries.ts";
import { overhaulConfig } from "./config.ts";

const lot = (plan: EntryLot["plan"], season: string, entries: number): EntryLot => ({
  plan,
  season,
  entries,
});

test("config: the three rules live as data under their inventory keys (L-04/L-05/L-06)", () => {
  assert.equal(overhaulConfig.entries.reset, "seasonal"); // L-05: entries.reset = seasonal
  assert.deepEqual(
    { ...overhaulConfig.entries.premiumPerks },
    {
      plans: ["premium"],
      neverExpire: true,
      canGift: true,
      charityWindowWorkoutMultiplier: 2,
    }
  ); // L-04: entries.premium_perks
  assert.equal(overhaulConfig.entries.freeEntry, "always"); // L-06: entries.free_entry = always
  assert.equal(overhaulConfig.entries.giveawayEntryCost, 0);
  assert.equal(overhaulConfig.entries.giveawayEntryFree, true);
});

test("L-04: the perks are premium's only — the earner's premium RATE (L-03) is not the perks", () => {
  assert.equal(hasPremiumPerks("premium"), true);
  assert.equal(hasPremiumPerks("earner"), false);
  assert.equal(hasPremiumPerks("member"), false);
  assert.equal(hasPremiumPerks("free"), false);
});

test("L-05: at a season rollover, free and member entries reset and premium entries carry whole", () => {
  const lots = [
    lot("free", "2026-fall", 2),
    lot("member", "2026-fall", 9),
    lot("premium", "2026-fall", 15),
    lot("premium", "2026-summer", 5), // older premium lots carry too
    lot("earner", "2026-fall", 10), // earners hold no perks: they reset like member entries
  ];
  const rolled = applySeasonRollover(lots);
  assert.equal(balanceOf(rolled), 20);
  assert.deepEqual(rolled, [
    lot("premium", "2026-fall", 15),
    lot("premium", "2026-summer", 5),
  ]);
  // The input ledger is not mutated by a rollover.
  assert.equal(balanceOf(lots), 41);
});

test("L-05/L-04: the balance standing in a season counts current-season lots plus premium lots of any season", () => {
  const lots = [
    lot("member", "2026-fall", 9),
    lot("member", "2027-spring", 3),
    lot("premium", "2026-fall", 15),
    lot("free", "2027-spring", 1),
  ];
  assert.equal(balanceInSeason(lots, "2027-spring"), 3 + 15 + 1);
  assert.equal(balanceInSeason(lots, "2026-fall"), 9 + 15);
  assert.equal(balanceInSeason([], "2027-spring"), 0);
});

test("L-04/L-05: premium entries never expire; free and member entries end with their season — one mechanism", () => {
  assert.equal(entryExpiry("premium"), "never");
  assert.equal(entryExpiry("member"), "season-end");
  assert.equal(entryExpiry("free"), "season-end");
  assert.equal(entryExpiry("earner"), "season-end");
});

test("L-04: a premium member can gift entries; the gift is a premium lot in the current season", () => {
  const result = giftEntries({
    senderPlan: "premium",
    senderLots: [lot("premium", "2026-summer", 5), lot("premium", "2026-fall", 15)],
    amount: 7,
    currentSeason: "2026-fall",
    samePerson: false,
  });
  assert.equal(result.ok, true);
  assert.equal(result.reason, null);
  // Spent oldest-season first: the summer lot goes, 2 come off the fall lot.
  assert.deepEqual(result.senderLots, [lot("premium", "2026-fall", 13)]);
  assert.deepEqual(result.giftedLot, lot("premium", "2026-fall", 7));
  // A gifted premium lot keeps the no-reset nature: it survives a rollover.
  assert.equal(balanceOf(applySeasonRollover([result.giftedLot!])), 7);
});

test("L-04: gifting is refused for non-premium plans, self-gifts, bad amounts, and amounts over the balance", () => {
  const base = {
    senderLots: [lot("member", "2026-fall", 9)],
    amount: 3,
    currentSeason: "2026-fall",
    samePerson: false,
  };
  assert.equal(giftEntries({ ...base, senderPlan: "member" }).ok, false);
  assert.equal(giftEntries({ ...base, senderPlan: "free" }).ok, false);
  assert.equal(giftEntries({ ...base, senderPlan: "earner" }).ok, false);

  const premium = {
    senderPlan: "premium" as const,
    senderLots: [lot("premium", "2026-fall", 10)],
    currentSeason: "2026-fall",
    samePerson: false,
  };
  assert.equal(giftEntries({ ...premium, amount: 3, samePerson: true }).ok, false);
  assert.equal(giftEntries({ ...premium, amount: 0 }).ok, false);
  assert.equal(giftEntries({ ...premium, amount: -2 }).ok, false);
  assert.equal(giftEntries({ ...premium, amount: 2.5 }).ok, false);
  assert.equal(giftEntries({ ...premium, amount: 11 }).ok, false);
  // A refused gift changes nothing.
  const refused = giftEntries({ ...premium, amount: 11 });
  assert.deepEqual(refused.senderLots, premium.senderLots);
  assert.equal(refused.giftedLot, null);
});

test("L-04: in a charity window a premium workout counts double; every other workout counts once", () => {
  assert.equal(countedWorkouts("premium", 3, true), 6);
  assert.equal(countedWorkouts("premium", 3, false), 3);
  assert.equal(countedWorkouts("member", 3, true), 3);
  assert.equal(countedWorkouts("free", 3, true), 3);
  assert.equal(countedWorkouts("earner", 3, true), 3);
  assert.equal(countedWorkouts("premium", 0, true), 0);
});

test("L-04 on L-02/L-03: entries earned apply the rate to the counted workouts; the free weekly cap still binds", () => {
  // Premium: 3 finished workouts in a charity window count as 6, at 5 each.
  assert.equal(
    entriesEarned({ plan: "premium", finishedWorkouts: 3, charityWindowOpen: true }),
    30
  );
  // Premium outside a window: 3 at 5 each.
  assert.equal(
    entriesEarned({ plan: "premium", finishedWorkouts: 3, charityWindowOpen: false }),
    15
  );
  // Member in a window: no doubling, 3 at 3 each.
  assert.equal(
    entriesEarned({ plan: "member", finishedWorkouts: 3, charityWindowOpen: true }),
    9
  );
  // Earner rides at the premium rate but does not double.
  assert.equal(
    entriesEarned({ plan: "earner", finishedWorkouts: 3, charityWindowOpen: true }),
    15
  );
  // Free: capped at the config weekly cap even with more workouts logged.
  assert.equal(
    entriesEarned({ plan: "free", finishedWorkouts: 9, charityWindowOpen: true }),
    overhaulConfig.entries.freeWeeklyCap
  );
});

test("L-06: giveaway entry costs 0 and anyone can enter, at any balance — even 0", () => {
  assert.equal(giveawayEntryCost(), 0);
  for (const plan of ["free", "member", "premium", "earner"] as const) {
    assert.equal(canEnterGiveaway(plan, 0), true);
    assert.equal(canEnterGiveaway(plan, 25), true);
  }
});
