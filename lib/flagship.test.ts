// Unit tests for the Flagship package (Build 10a, 2026-11-30).
// Pure functions, no DB. Run with: npm test  (node --test).
// Every price below is a decided price or verified arithmetic from
// plan §2.10 — nothing here is invented, and every total that must
// equal a direct purchase is asserted as equal.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FLAGSHIP_LIST_CENTS,
  FLAGSHIP_COMPLETION_BONUS_CENTS,
  STARTER_MEMBERSHIP_CREDIT_CENTS,
  STARTER_STANDALONE_CREDIT_CENTS,
  PROGRAM_ONLY_LIST_CENTS,
  FIRST_BLOCK_CENTS,
  PROGRAM_ONLY_UPGRADE_CENTS,
  FLAGSHIP_WINDOW_DAYS,
  VIDEO_CREDITS_PER_PACKAGE,
  VIDEO_CREDIT_EXPIRY_MONTHS,
  VIDEO_CREDIT_MAX_PER_WEEK,
  FORM_CHECK_WEEKLY_CAP,
  FREE_YEAR_CYCLES,
  TOP_TIER_CYCLE_CENTS,
  VIDEO_CREDIT_VALUE_CENTS,
  PACKAGE_STACK_CENTS,
  FLAGSHIP_PACKAGE_GRANT_SOURCE,
  VIDEO_REVIEWER_COPY,
  VIDEO_CREDIT_SUBMISSION_SPEC,
  FOUR_HUNDRED_OFF_PATH_LINE,
  starterCompletionDate,
  isStarterCompleter,
  lockStatusFor,
  packagePriceFor,
  programOnlyPriceFor,
  blockPriceFor,
  programOnlyUpgradeFor,
  flagshipChoiceSetFor,
  fourHundredOffPathFor,
  grantForPurchase,
  freeYearGrantForPurchase,
  packageChoiceFor,
  videoCreditGrantsForPurchase,
  canRedeemVideoCredit,
  guaranteeRetestDay,
  firstBlockGuaranteeRefund,
  type FlagshipBuyer,
} from "./flagship.ts";

const NOW = "2026-06-01";
// Completion 2026-05-20: the lock runs to 2026-06-17, so NOW is in it.
const COMPLETION = "2026-05-20";
// Completion 2026-04-01: the lock ended 2026-04-29, so NOW is past it.
const OLD_COMPLETION = "2026-04-01";

function buyer(patch: Partial<FlagshipBuyer>): FlagshipBuyer {
  return {
    completedStarter: false,
    starterPath: null,
    completionDate: null,
    ownsBlock: false,
    blockPurchasedAt: null,
    ownsProgramOnly: false,
    programOnlyPurchasedAt: null,
    ownsPackage: false,
    ...patch,
  };
}

const completer = (path: "membership" | "standalone", completion: string) =>
  buyer({
    completedStarter: true,
    starterPath: path,
    completionDate: completion,
  });

// ---------------------------------------------------------------------------
// The price table (plan §2.10 — every row)
// ---------------------------------------------------------------------------

test("list buyer: package $1,200, program-only $900, block $147", () => {
  const b = buyer({});
  assert.deepEqual(packagePriceFor(b, NOW), { cents: 120000, basis: "list" });
  assert.deepEqual(programOnlyPriceFor(b, NOW), { cents: 90000, basis: "list" });
  assert.deepEqual(blockPriceFor(b), { cents: 14700, basis: "list" });
});

test("completer in lock, membership path: $763 / $463", () => {
  const b = completer("membership", COMPLETION);
  assert.deepEqual(packagePriceFor(b, NOW), {
    cents: 76300,
    basis: "completer-in-lock",
  });
  assert.deepEqual(programOnlyPriceFor(b, NOW), {
    cents: 46300,
    basis: "completer-in-lock",
  });
  // The math: $1,200 - $400 bonus - $37 credit; $900 - $400 - $37.
  assert.equal(
    FLAGSHIP_LIST_CENTS -
      FLAGSHIP_COMPLETION_BONUS_CENTS -
      STARTER_MEMBERSHIP_CREDIT_CENTS,
    76300
  );
  assert.equal(
    PROGRAM_ONLY_LIST_CENTS -
      FLAGSHIP_COMPLETION_BONUS_CENTS -
      STARTER_MEMBERSHIP_CREDIT_CENTS,
    46300
  );
});

test("completer in lock, standalone path: $651 / $351 (the $149 counts)", () => {
  const b = completer("standalone", COMPLETION);
  assert.deepEqual(packagePriceFor(b, NOW), {
    cents: 65100,
    basis: "completer-in-lock",
  });
  assert.deepEqual(programOnlyPriceFor(b, NOW), {
    cents: 35100,
    basis: "completer-in-lock",
  });
  // Coherence: every path to the package totals $800, to program-only $500.
  assert.equal(14900 + 65100, 80000);
  assert.equal(14900 + 35100, 50000);
  assert.equal(3700 + 76300, 80000);
  assert.equal(3700 + 46300, 50000);
});

test("completer in lock who owns the block: $616 / $316, $504 / $204", () => {
  const inLock = completer("membership", COMPLETION);
  inLock.ownsBlock = true;
  inLock.blockPurchasedAt = "2026-05-25";
  assert.deepEqual(packagePriceFor(inLock, NOW), {
    cents: 61600,
    basis: "completer-block-in-lock",
  });
  assert.deepEqual(programOnlyPriceFor(inLock, NOW), {
    cents: 31600,
    basis: "completer-block-in-lock",
  });
  const standalone = completer("standalone", COMPLETION);
  standalone.ownsBlock = true;
  standalone.blockPurchasedAt = "2026-05-25";
  assert.deepEqual(packagePriceFor(standalone, NOW), {
    cents: 50400,
    basis: "completer-block-in-lock",
  });
  assert.deepEqual(programOnlyPriceFor(standalone, NOW), {
    cents: 20400,
    basis: "completer-block-in-lock",
  });
  // A block buyer who upgrades pays the SAME total as a direct buyer.
  assert.equal(14700 + 61600, 76300);
  assert.equal(14700 + 31600, 46300);
  assert.equal(14700 + 50400, 65100);
  assert.equal(14700 + 20400, 35100);
});

test("completer, lock expired: list prices (bonus + credit lapsed)", () => {
  const b = completer("membership", OLD_COMPLETION);
  assert.deepEqual(packagePriceFor(b, NOW), { cents: 120000, basis: "list" });
  assert.deepEqual(programOnlyPriceFor(b, NOW), { cents: 90000, basis: "list" });
});

test("completer, lock expired, owns the block: list minus $147", () => {
  const b = completer("membership", OLD_COMPLETION);
  b.ownsBlock = true;
  b.blockPurchasedAt = "2026-04-10";
  // The $147 block is never re-bought, even after the lock lapses.
  assert.deepEqual(packagePriceFor(b, NOW), {
    cents: 105300,
    basis: "list-minus-block",
  });
  assert.deepEqual(programOnlyPriceFor(b, NOW), {
    cents: 75300,
    basis: "list-minus-block",
  });
  assert.equal(14700 + 105300, 120000);
  assert.equal(14700 + 75300, 90000);
});

test("non-finisher who owns the block: $1,053 / $753, no window", () => {
  const b = buyer({ ownsBlock: true, blockPurchasedAt: "2026-05-01" });
  assert.deepEqual(packagePriceFor(b, NOW), {
    cents: 105300,
    basis: "list-minus-block",
  });
  assert.deepEqual(programOnlyPriceFor(b, NOW), {
    cents: 75300,
    basis: "list-minus-block",
  });
  // No window: the same price a month later.
  assert.deepEqual(packagePriceFor(b, "2026-07-01"), {
    cents: 105300,
    basis: "list-minus-block",
  });
});

test("already owns it: null (never pitch what they own)", () => {
  const pkg = buyer({ ownsPackage: true });
  assert.deepEqual(packagePriceFor(pkg, NOW), {
    cents: null,
    basis: "already-owned",
  });
  const po = buyer({ ownsProgramOnly: true, programOnlyPurchasedAt: "2026-05-20" });
  assert.deepEqual(programOnlyPriceFor(po, NOW), {
    cents: null,
    basis: "already-owned",
  });
  const blk = buyer({ ownsBlock: true, blockPurchasedAt: "2026-05-20" });
  assert.deepEqual(blockPriceFor(blk), { cents: null, basis: "already-owned" });
});

// ---------------------------------------------------------------------------
// Q70(a) — program-only -> package upgrade
// ---------------------------------------------------------------------------

test("Q70(a) in window: $300, completer or list", () => {
  const c = completer("membership", COMPLETION);
  c.ownsProgramOnly = true;
  c.programOnlyPurchasedAt = "2026-05-20";
  assert.deepEqual(programOnlyUpgradeFor(c, NOW), {
    cents: 30000,
    inWindow: true,
    windowEndsDay: "2026-06-17",
  });
  assert.deepEqual(packagePriceFor(c, NOW), {
    cents: 30000,
    basis: "program-only-upgrade-in-window",
  });
  // In-window total equals the direct package completer price.
  assert.equal(46300 + 30000, 76300);
  const list = buyer({
    ownsProgramOnly: true,
    programOnlyPurchasedAt: "2026-05-20",
  });
  assert.deepEqual(packagePriceFor(list, NOW), {
    cents: 30000,
    basis: "program-only-upgrade-in-window",
  });
  assert.equal(90000 + 30000, 120000);
});

test("Q70(a) after window: $737 membership / $849 standalone / $300 list", () => {
  const c = completer("membership", COMPLETION);
  c.ownsProgramOnly = true;
  c.programOnlyPurchasedAt = "2026-04-01"; // window ended 2026-04-29
  assert.deepEqual(programOnlyUpgradeFor(c, NOW), {
    cents: 73700,
    inWindow: false,
    windowEndsDay: "2026-04-29",
  });
  assert.deepEqual(packagePriceFor(c, NOW), {
    cents: 73700,
    basis: "program-only-upgrade-after-window",
  });
  // After-window total equals the list package — bonus + credit lapsed.
  assert.equal(46300 + 73700, 120000);
  const s = completer("standalone", COMPLETION);
  s.ownsProgramOnly = true;
  s.programOnlyPurchasedAt = "2026-04-01";
  assert.equal(programOnlyUpgradeFor(s, NOW).cents, 84900);
  assert.equal(35100 + 84900, 120000);
  const list = buyer({
    ownsProgramOnly: true,
    programOnlyPurchasedAt: "2026-04-01",
  });
  // List buyer: $300 either way — no completer price to lapse.
  assert.equal(programOnlyUpgradeFor(list, NOW).cents, 30000);
  assert.equal(90000 + 30000, 120000);
});

// ---------------------------------------------------------------------------
// Q52 lock
// ---------------------------------------------------------------------------

test("Q52 lock: 4 weeks from the LATER of completion or block purchase", () => {
  // Completion only: 4 weeks from completion.
  const c = lockStatusFor(completer("membership", "2026-01-01"), "2026-01-28");
  assert.deepEqual(c, {
    locked: true,
    lockStartDay: "2026-01-01",
    lockEndsDay: "2026-01-29",
  });
  // On the end day itself the lock has lapsed (it covers the 28 days after).
  assert.equal(
    lockStatusFor(completer("membership", "2026-01-01"), "2026-01-29").locked,
    false
  );
  // Block bought after completion: the lock runs from the block purchase.
  const b = completer("membership", "2026-01-01");
  b.ownsBlock = true;
  b.blockPurchasedAt = "2026-01-10";
  assert.deepEqual(lockStatusFor(b, "2026-02-01"), {
    locked: true,
    lockStartDay: "2026-01-10",
    lockEndsDay: "2026-02-07",
  });
  // Neither completion nor block: no lock.
  assert.deepEqual(lockStatusFor(buyer({}), NOW), {
    locked: false,
    lockStartDay: null,
    lockEndsDay: null,
  });
  assert.equal(FLAGSHIP_WINDOW_DAYS, 28);
});

// ---------------------------------------------------------------------------
// Completion proof (the tracker is the proof)
// ---------------------------------------------------------------------------

test("completion = the 18th full session log", () => {
  const days = (n: number) =>
    Array.from({ length: n }, (_, i) => `2026-05-${String(i + 1).padStart(2, "0")}`);
  assert.equal(starterCompletionDate(days(17)), null);
  assert.equal(isStarterCompleter(days(17)), false);
  assert.equal(starterCompletionDate(days(18)), "2026-05-18");
  assert.equal(isStarterCompleter(days(18)), true);
  // A 19th session does not move completion — it stays the 18th day.
  assert.equal(starterCompletionDate(days(19)), "2026-05-18");
});

// ---------------------------------------------------------------------------
// The choice set
// ---------------------------------------------------------------------------

test("choice set: package first, obvious choice, buyer-specific prices", () => {
  const set = flagshipChoiceSetFor(completer("membership", COMPLETION), NOW);
  assert.deepEqual(set, [
    {
      key: "package",
      name: "Flagship package",
      priceCents: 76300,
      basis: "completer-in-lock",
      isObviousChoice: true,
    },
    {
      key: "program-only",
      name: "Flagship program-only",
      priceCents: 46300,
      basis: "completer-in-lock",
      isObviousChoice: false,
    },
    {
      key: "block",
      name: "Flagship first block",
      priceCents: 14700,
      basis: "list",
      isObviousChoice: false,
    },
  ]);
  // A program-only owner sees the upgrade price for the package.
  const po = completer("membership", COMPLETION);
  po.ownsProgramOnly = true;
  po.programOnlyPurchasedAt = "2026-05-20";
  const setPo = flagshipChoiceSetFor(po, NOW);
  assert.equal(setPo[0].priceCents, 30000);
  assert.equal(setPo[1].priceCents, null);
});

test("the $400-off path shows only to non-completers", () => {
  const path = fourHundredOffPathFor(buyer({}));
  assert.equal(path.show, true);
  assert.equal(path.bonusCents, 40000);
  assert.equal(path.starterMembershipPriceCents, 3700);
  assert.equal(path.starterStandalonePriceCents, 14900);
  assert.equal(
    FOUR_HUNDRED_OFF_PATH_LINE,
    "Finish the Starter, earn $400 off the Flagship"
  );
  assert.equal(fourHundredOffPathFor(completer("membership", COMPLETION)).show, false);
});

// ---------------------------------------------------------------------------
// Grant source `flagship-package`
// ---------------------------------------------------------------------------

test("grant writes ONLY on completer PACKAGE purchases", () => {
  const base = { email: "a@example.com", grantedAt: "2026-06-01T00:00:00.000Z" };
  const pkg = grantForPurchase({ ...base, purchase: "package", completedStarter: true });
  assert.deepEqual(pkg, {
    email: "a@example.com",
    source: "flagship-package",
    grantedOn: "package-purchase",
    grantedAt: "2026-06-01T00:00:00.000Z",
    countsTowardCohortCap: false,
  });
  assert.equal(FLAGSHIP_PACKAGE_GRANT_SOURCE, "flagship-package");
  // The upgrade IS the package purchase, in two steps.
  assert.notEqual(
    grantForPurchase({ ...base, purchase: "program-only-upgrade", completedStarter: true }),
    null
  );
  // Program-only and block purchases write NO grant — even with the bonus.
  assert.equal(
    grantForPurchase({ ...base, purchase: "program-only", completedStarter: true }),
    null
  );
  assert.equal(
    grantForPurchase({ ...base, purchase: "block", completedStarter: true }),
    null
  );
  // A list-price package checkout writes none.
  assert.equal(
    grantForPurchase({ ...base, purchase: "package", completedStarter: false }),
    null
  );
});

// ---------------------------------------------------------------------------
// Free year vs free plan
// ---------------------------------------------------------------------------

test("free year: 13 cycles top-tier from purchase, $2,548, never stacks", () => {
  const grant = freeYearGrantForPurchase({
    email: "a@example.com",
    purchaseDate: "2026-06-01",
    holdsCore: true,
    holdsFirstMonth: false,
    topTierProduct: "monthly-197",
  });
  assert.equal(grant.cycles, 13);
  assert.equal(grant.tier, "top");
  assert.equal(grant.startsAt, "2026-06-01");
  assert.equal(grant.endsAt, "2027-05-31");
  assert.equal(grant.stacks, false);
  assert.equal(grant.valueCents, 254800);
  assert.equal(grant.valueCents, 13 * TOP_TIER_CYCLE_CENTS);
  assert.equal(grant.absorbsFirstMonth, false);
  // Mid-first-month: the year absorbs the remainder, no stacking.
  const mid = freeYearGrantForPurchase({
    email: "a@example.com",
    purchaseDate: "2026-06-01",
    holdsCore: false,
    holdsFirstMonth: true,
    topTierProduct: "monthly-197",
  });
  assert.equal(mid.absorbsFirstMonth, true);
  assert.equal(mid.cycles, 13);
  assert.equal(FREE_YEAR_CYCLES, 13);
});

test("free-plan branch is GATED until a DISTINCT $147 plan exists", () => {
  const choice = packageChoiceFor({
    email: "a@example.com",
    purchaseDate: "2026-06-01",
    holdsCore: false,
    holdsFirstMonth: false,
    topTierProduct: "monthly-197",
    distinct147Plans: [],
  });
  assert.equal(choice.freePlanAvailable, false);
  assert.ok(choice.freePlanGatedReason?.includes("Q47"));
  // Values side by side, never hidden: $2,548 vs $147.
  assert.equal(choice.freeYearValueCents, 254800);
  assert.equal(choice.freePlanValueCents, 14700);
  const ungated = packageChoiceFor({
    email: "a@example.com",
    purchaseDate: "2026-06-01",
    holdsCore: false,
    holdsFirstMonth: false,
    topTierProduct: "monthly-197",
    distinct147Plans: ["back-pain-plan"],
  });
  assert.equal(ungated.freePlanAvailable, true);
  assert.equal(ungated.freePlanGatedReason, null);
});

// ---------------------------------------------------------------------------
// Video credits
// ---------------------------------------------------------------------------

test("video credits: 4 with the package, none otherwise, 6-month expiry", () => {
  const grants = videoCreditGrantsForPurchase({
    email: "a@example.com",
    purchase: "package",
    grantedAt: "2026-06-01T10:00:00.000Z",
  });
  assert.equal(grants.length, 4);
  assert.deepEqual(
    grants.map((g) => g.creditNo),
    [1, 2, 3, 4]
  );
  for (const g of grants) {
    assert.equal(g.source, "flagship-package-video-credit");
    assert.equal(g.expiresAt, "2026-12-01T00:00:00.000Z");
  }
  assert.equal(VIDEO_CREDITS_PER_PACKAGE, 4);
  assert.equal(VIDEO_CREDIT_EXPIRY_MONTHS, 6);
  assert.deepEqual(
    videoCreditGrantsForPurchase({
      email: "a@example.com",
      purchase: "program-only",
      grantedAt: "2026-06-01T10:00:00.000Z",
    }),
    []
  );
  assert.deepEqual(
    videoCreditGrantsForPurchase({
      email: "a@example.com",
      purchase: "block",
      grantedAt: "2026-06-01T10:00:00.000Z",
    }),
    []
  );
  // One exercise per video, ~10 minutes, 3 sets x 3 angles.
  assert.deepEqual(VIDEO_CREDIT_SUBMISSION_SPEC, {
    exercisesPerVideo: 1,
    maxMinutes: 10,
    setsPerExercise: 3,
    anglesPerSet: ["side", "front", "other side"],
  });
  // Copy rule: certified professional personal trainer, never Gavin.
  assert.equal(
    VIDEO_REVIEWER_COPY,
    "by a certified professional personal trainer"
  );
});

test("video credit redemption is gated on the form-check queue", () => {
  const [credit] = videoCreditGrantsForPurchase({
    email: "a@example.com",
    purchase: "package",
    grantedAt: "2026-06-01T10:00:00.000Z",
  });
  const base = {
    credit,
    nowDay: "2026-06-15",
    redemptionsThisWeek: 0,
    queueUsedThisWeek: 0,
  };
  // The queue does not exist yet (PARKED) — nothing can be redeemed.
  assert.deepEqual(canRedeemVideoCredit({ ...base, queueExists: false }), {
    allowed: false,
    reason:
      "Form-check queue does not exist yet (PARKED) — no credit can be redeemed until it exists",
  });
  // Expired credit.
  assert.equal(
    canRedeemVideoCredit({
      ...base,
      queueExists: true,
      nowDay: "2026-12-02",
    }).allowed,
    false
  );
  // Max 1 redemption per week per buyer.
  assert.equal(
    canRedeemVideoCredit({ ...base, queueExists: true, redemptionsThisWeek: 1 })
      .allowed,
    false
  );
  // The 5/week cap binds the queue.
  assert.equal(
    canRedeemVideoCredit({ ...base, queueExists: true, queueUsedThisWeek: 5 })
      .allowed,
    false
  );
  assert.equal(FORM_CHECK_WEEKLY_CAP, 5);
  assert.equal(VIDEO_CREDIT_MAX_PER_WEEK, 1);
  // All clear: allowed.
  assert.deepEqual(canRedeemVideoCredit({ ...base, queueExists: true }), {
    allowed: true,
    reason: null,
  });
});

// ---------------------------------------------------------------------------
// Guarantee (Q62)
// ---------------------------------------------------------------------------

test("first-block guarantee: refund the price paid, only on the work + retest", () => {
  assert.equal(guaranteeRetestDay("2026-06-01"), "2026-07-13");
  const done = {
    pricePaidCents: 76300,
    blockFinished: true,
    retested: true,
    improved: false,
  };
  assert.equal(firstBlockGuaranteeRefund(done), 76300);
  // Covers every version: the refund is the price paid.
  assert.equal(
    firstBlockGuaranteeRefund({ ...done, pricePaidCents: 46300 }),
    46300
  );
  assert.equal(
    firstBlockGuaranteeRefund({ ...done, pricePaidCents: 14700 }),
    14700
  );
  // No refund without the work, the retest, or when they improved.
  assert.equal(
    firstBlockGuaranteeRefund({ ...done, blockFinished: false }),
    0
  );
  assert.equal(firstBlockGuaranteeRefund({ ...done, retested: false }), 0);
  assert.equal(firstBlockGuaranteeRefund({ ...done, improved: true }), 0);
});

// ---------------------------------------------------------------------------
// The counted stack (plan §2.10, repriced 2026-11-29)
// ---------------------------------------------------------------------------

test("package stack: $3,844 = program $900 + credits $396 + free year $2,548", () => {
  assert.equal(
    PACKAGE_STACK_CENTS,
    90000 + 4 * VIDEO_CREDIT_VALUE_CENTS + 13 * TOP_TIER_CYCLE_CENTS
  );
  assert.equal(PACKAGE_STACK_CENTS, 384400);
  // Dominance, as stated in the design: 15.4x a $249 plan, 9.8x the $300 step.
  assert.ok(Math.abs(PACKAGE_STACK_CENTS / 24900 - 15.4) < 0.1);
  assert.ok(
    Math.abs(
      (4 * VIDEO_CREDIT_VALUE_CENTS + 13 * TOP_TIER_CYCLE_CENTS) / 30000 - 9.8
    ) < 0.1
  );
});
