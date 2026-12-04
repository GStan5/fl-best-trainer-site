import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  OFFER_GRID_CONFIG,
  validateOfferGridConfig,
} from "./config.mjs";
import { resolveOfferGrid, toTrialResolverInput } from "./resolver.mjs";

const C = OFFER_GRID_CONFIG;
const resolve = (facts, decisions) => resolveOfferGrid(C, facts, decisions);
const membershipRow = (r, id) => r.membership.find((row) => row.id === id);
const starterRow = (r, id) => r.starter.find((row) => row.id === id);
const route = (r, variant, routeId) =>
  r.flagship.routes.find(
    (row) => row.variant === variant && row.routeId === routeId,
  );

test("shipped config is valid and open decisions default to null", () => {
  assert.deepEqual(validateOfferGridConfig(C), []);
  assert.equal(C.openDecisions.trialCompleterEarnsCompleterPrice, null);
  assert.equal(C.openDecisions.starterShape, null);
});

test("config carries the decided prices and founding cap", () => {
  assert.equal(C.membership.core.cycleMinor, 9700);
  assert.equal(C.membership.top.cycleMinor, 19600);
  assert.equal(C.membership.founding.cycleMinor, 9200);
  assert.equal(C.membership.core.annualMinor, 107200);
  assert.equal(C.membership.top.annualMinor, 216600);
  assert.equal(C.membership.founding.annualMinor, 101700);
  assert.equal(C.membership.founding.cap, 20);
  assert.equal(C.starter.standaloneMinor, 14900);
  assert.equal(C.starter.premiumFirstMonthMinor, 3700);
  assert.equal(C.flagship.listMinor.package, 120000);
  assert.equal(C.flagship.listMinor.programOnly, 90000);
});

test("annuals reconcile to 13 cycles at 15% off, rounded to the dollar", () => {
  // Arithmetic check on config values only; logic never derives annuals.
  for (const tier of ["core", "top", "founding"]) {
    const { cycleMinor, annualMinor } = C.membership[tier];
    assert.equal(
      Math.round((cycleMinor * C.cyclesPerYear * 85) / 100 / 100) * 100,
      annualMinor,
      tier,
    );
  }
});

test("membership core/top resolve per cycle and annual", () => {
  const r = resolve({});
  assert.equal(membershipRow(r, "membership-core-cycle").priceMinor, 9700);
  assert.equal(membershipRow(r, "membership-core-annual").priceMinor, 107200);
  assert.equal(membershipRow(r, "membership-top-cycle").priceMinor, 19600);
  assert.equal(membershipRow(r, "membership-top-annual").priceMinor, 216600);
  assert.equal(r.previewOnly, true);
  assert.equal(r.live, false);
  assert.equal(r.claimMade, false);
});

test("founding is gated when eligibility is not determined", () => {
  const r = resolve({ foundingSpotsTaken: 0 });
  for (const id of ["membership-founding-cycle", "membership-founding-annual"]) {
    const row = membershipRow(r, id);
    assert.equal(row.status, "gated");
    assert.equal(row.eligible, null);
    assert.equal(row.priceMinor, null);
    assert.equal(row.gateReason, "founder-eligibility-open");
    assert.equal(row.eligibilityDeterminedHere, false);
    assert.equal(row.contents, null);
  }
});

test("founding resolves only with asserted eligibility and a free spot", () => {
  const r = resolve({ founderEligible: true, foundingSpotsTaken: 19 });
  const cycle = membershipRow(r, "membership-founding-cycle");
  assert.equal(cycle.status, "eligible");
  assert.equal(cycle.priceMinor, 9200);
  assert.equal(cycle.spotsRemaining, 1);
  assert.equal(
    membershipRow(r, "membership-founding-annual").priceMinor,
    101700,
  );
});

test("founding cap: full cap and unknown count never offer a price", () => {
  const full = resolve({ founderEligible: true, foundingSpotsTaken: 20 });
  assert.equal(
    membershipRow(full, "membership-founding-cycle").status,
    "unavailable-cap-full",
  );
  assert.equal(membershipRow(full, "membership-founding-cycle").priceMinor, null);

  const unknown = resolve({ founderEligible: true });
  assert.equal(membershipRow(unknown, "membership-founding-cycle").status, "gated");
  assert.equal(
    membershipRow(unknown, "membership-founding-cycle").gateReason,
    "founding-spots-taken-unknown",
  );

  const ineligible = resolve({ founderEligible: false, foundingSpotsTaken: 0 });
  assert.equal(
    membershipRow(ineligible, "membership-founding-cycle").status,
    "ineligible",
  );
});

test("spots taken beyond cap is an anomaly and founding stays closed", () => {
  const r = resolve({ founderEligible: true, foundingSpotsTaken: 25 });
  assert.equal(
    membershipRow(r, "membership-founding-cycle").status,
    "unavailable-cap-full",
  );
  assert.equal(membershipRow(r, "membership-founding-cycle").spotsRemaining, 0);
  assert.ok(r.anomalies.some((a) => a.code === "founding-spots-taken-exceeds-cap"));
});

test("existing member gets no invented switch or proration price", () => {
  const r = resolve({
    ownedMembership: true,
    founderEligible: true,
    foundingSpotsTaken: 0,
  });
  for (const row of r.membership) {
    assert.equal(row.status, "gated-already-member");
    assert.equal(row.priceMinor, null);
    assert.equal(row.eligible, null);
  }
});

test("starter rows are gated while starter shape is open", () => {
  const r = resolve({});
  for (const id of ["starter-standalone", "starter-premium-first-month"]) {
    const row = starterRow(r, id);
    assert.equal(row.status, "gated");
    assert.equal(row.eligible, null);
    assert.equal(row.priceMinor, null);
    assert.equal(row.gateReason, "starter-shape-open");
  }
  assert.equal(r.decisions.source, "config-defaults");
});

test("starter kept branch prices both paths; cut branch offers nothing", () => {
  const kept = resolve({}, { starterShape: "kept" });
  assert.equal(starterRow(kept, "starter-standalone").priceMinor, 14900);
  const premium = starterRow(kept, "starter-premium-first-month");
  assert.equal(premium.priceMinor, 3700);
  assert.equal(premium.billingPeriod, "first-premium-month");
  assert.equal(premium.planIncluded, true);
  assert.equal(premium.renewalPriceMinor, null);
  assert.equal(kept.decisions.source, "caller-supplied-branch-simulation");

  const cut = resolve({}, { starterShape: "cut" });
  for (const row of cut.starter) {
    assert.equal(row.status, "unavailable");
    assert.equal(row.priceMinor, null);
  }
});

test("starter is never sold twice", () => {
  const r = resolve(
    { starter: { paidVia: "standalone", completed: false } },
    { starterShape: "kept" },
  );
  for (const row of r.starter) {
    assert.equal(row.status, "already-purchased");
    assert.equal(row.priceMinor, null);
  }
});

test("flagship list route resolves for both variants", () => {
  const r = resolve({});
  assert.equal(route(r, "package", "list").dueMinor, 120000);
  assert.equal(route(r, "programOnly", "list").dueMinor, 90000);
  assert.equal(r.flagship.summary.package.dueMinor, 120000);
  assert.equal(r.flagship.summary.package.appliedRouteId, "list");
  assert.equal(r.flagship.contents, null);
});

test("premium-first-month starter path totals $800 / $500", () => {
  const r = resolve({
    starter: { paidVia: "premiumFirstMonth", completed: true },
  });
  const pkg = route(r, "package", "starter-completer");
  assert.equal(pkg.dueMinor, 76300);
  assert.equal(pkg.priorPaidMinor, 3700);
  assert.equal(pkg.pathTotalMinor, 80000);
  assert.equal(pkg.creditAppliedMinor, 3700);
  assert.equal(pkg.bonusAppliedMinor, 40000);
  const prog = route(r, "programOnly", "starter-completer");
  assert.equal(prog.dueMinor, 46300);
  assert.equal(prog.pathTotalMinor, 50000);
  assert.equal(r.flagship.summary.package.dueMinor, 76300);
  assert.equal(r.flagship.summary.package.pathTotalMinor, 80000);
});

test("standalone starter path totals $800 / $500", () => {
  const r = resolve({ starter: { paidVia: "standalone", completed: true } });
  const pkg = route(r, "package", "starter-completer");
  assert.equal(pkg.dueMinor, 65100);
  assert.equal(pkg.priorPaidMinor, 14900);
  assert.equal(pkg.pathTotalMinor, 80000);
  assert.equal(pkg.creditAppliedMinor, 14900);
  const prog = route(r, "programOnly", "starter-completer");
  assert.equal(prog.dueMinor, 35100);
  assert.equal(prog.pathTotalMinor, 50000);
});

test("completer arithmetic reconciles: list - bonus - credit = due", () => {
  for (const [paidVia, credit] of [
    ["premiumFirstMonth", 3700],
    ["standalone", 14900],
  ]) {
    const r = resolve({ starter: { paidVia, completed: true } });
    for (const variant of ["package", "programOnly"]) {
      const row = route(r, variant, "starter-completer");
      assert.equal(
        row.listMinor - row.bonusAppliedMinor - row.creditAppliedMinor,
        row.dueMinor,
      );
      assert.equal(row.creditAppliedMinor, credit);
      assert.equal(row.discountMinor, row.bonusAppliedMinor + credit);
    }
  }
});

test("paid but not completed earns no completer price", () => {
  const r = resolve({
    starter: { paidVia: "premiumFirstMonth", completed: false },
  });
  const row = route(r, "package", "starter-completer");
  assert.equal(row.status, "ineligible");
  assert.equal(row.dueMinor, null);
  assert.equal(r.flagship.summary.package.appliedRouteId, "list");
});

test("eager window route prices $763 / $463 with no credit or bonus", () => {
  const r = resolve({ eagerWindowActive: true });
  const pkg = route(r, "package", "eager-window");
  assert.equal(pkg.dueMinor, 76300);
  assert.equal(pkg.priorPaidMinor, 0);
  assert.equal(pkg.pathTotalMinor, 76300);
  assert.equal(pkg.creditAppliedMinor, 0);
  assert.equal(pkg.bonusAppliedMinor, 0);
  assert.equal(route(r, "programOnly", "eager-window").dueMinor, 46300);
  assert.equal(r.flagship.summary.package.appliedRouteId, "eager-window");

  const inactive = resolve({ eagerWindowActive: false });
  assert.equal(route(inactive, "package", "eager-window").status, "ineligible");
  assert.equal(route(inactive, "package", "eager-window").dueMinor, null);
});

test("routes never stack: eager + starter completer applies one route", () => {
  const r = resolve({
    eagerWindowActive: true,
    starter: { paidVia: "standalone", completed: true },
  });
  const summary = r.flagship.summary.package;
  assert.equal(summary.appliedRouteId, "starter-completer");
  assert.equal(summary.dueMinor, 65100);
  assert.equal(summary.creditAppliedMinor, 14900);
  assert.equal(summary.bonusAppliedMinor, 40000);
  assert.equal(summary.routesStacked, false);
});

test("no double credit: both starter paths paid, unnamed completion gates", () => {
  const r = resolve({
    starter: { paidVia: "both", completed: true, completionPath: null },
  });
  const row = route(r, "package", "starter-completer");
  assert.equal(row.status, "gated-ambiguous");
  assert.equal(row.dueMinor, null);
  assert.equal(row.creditAppliedMinor, 0);
  // Summary cannot assert list either: the gated route could undercut it.
  assert.equal(r.flagship.summary.package.status, "gated");
  assert.equal(r.flagship.summary.package.dueMinor, null);
});

test("both paths paid with named completion applies exactly one credit", () => {
  const r = resolve({
    starter: {
      paidVia: "both",
      completed: true,
      completionPath: "standalone",
    },
  });
  const row = route(r, "package", "starter-completer");
  assert.equal(row.dueMinor, 65100);
  assert.equal(row.creditAppliedMinor, 14900);
  assert.equal(row.bonusAppliedMinor, 40000);
  // Never list - bonus - both credits.
  assert.notEqual(row.dueMinor, 120000 - 40000 - 14900 - 3700);
});

test("starter completion without payment is a gated anomaly", () => {
  const r = resolve({ starter: { paidVia: null, completed: true } });
  const row = route(r, "package", "starter-completer");
  assert.equal(row.status, "gated-anomaly");
  assert.equal(row.dueMinor, null);
  assert.ok(
    r.anomalies.some((a) => a.code === "starter-completed-without-payment"),
  );
  assert.equal(r.flagship.summary.package.dueMinor, null);
});

test("completion path mismatching payment path is a gated anomaly", () => {
  const r = resolve({
    starter: {
      paidVia: "standalone",
      completed: true,
      completionPath: "premiumFirstMonth",
    },
  });
  assert.equal(route(r, "package", "starter-completer").status, "gated-anomaly");
  assert.ok(
    r.anomalies.some((a) => a.code === "starter-completion-path-mismatch"),
  );
});

test("trial completer open: gated, no completer price anywhere in output", () => {
  const r = resolve({ trialCompleted: true });
  const row = route(r, "package", "trial-completer");
  assert.equal(row.status, "gated");
  assert.equal(row.eligible, null);
  assert.equal(row.dueMinor, null);
  assert.equal(row.gateReason, "trial-completer-price-open");
  // The gated completer due must not leak through any field.
  assert.ok(!JSON.stringify(r).includes("76300"));
  assert.ok(!JSON.stringify(r).includes("46300"));
  // Summary is gated too: the open route could undercut list.
  assert.equal(r.flagship.summary.package.status, "gated");
  assert.equal(r.flagship.summary.package.dueMinor, null);
  assert.deepEqual(r.flagship.summary.package.gatedRouteIds, [
    "trial-completer",
  ]);
});

test("trial completer branch true earns completer due, no credit", () => {
  const r = resolve(
    { trialCompleted: true },
    { trialCompleterEarnsCompleterPrice: true },
  );
  const pkg = route(r, "package", "trial-completer");
  assert.equal(pkg.dueMinor, 76300);
  assert.equal(pkg.creditAppliedMinor, 0);
  assert.equal(pkg.bonusAppliedMinor, 0);
  assert.equal(pkg.pathTotalMinor, 76300);
  assert.equal(route(r, "programOnly", "trial-completer").dueMinor, 46300);
  assert.equal(r.flagship.summary.package.appliedRouteId, "trial-completer");
});

test("trial completer branch false leaves list price, claims nothing", () => {
  const r = resolve(
    { trialCompleted: true },
    { trialCompleterEarnsCompleterPrice: false },
  );
  const row = route(r, "package", "trial-completer");
  assert.equal(row.status, "not-earned-decided-branch");
  assert.equal(row.dueMinor, null);
  assert.equal(r.flagship.summary.package.dueMinor, 120000);
  assert.equal(r.flagship.summary.package.appliedRouteId, "list");
});

test("gated trial route does not block a cheaper known route", () => {
  // Standalone completer due is below anything the gated trial route
  // could produce, so the summary may assert it and lists the gate.
  const r = resolve({
    trialCompleted: true,
    starter: { paidVia: "standalone", completed: true },
  });
  const summary = r.flagship.summary.package;
  assert.equal(summary.status, "eligible");
  assert.equal(summary.dueMinor, 65100);
  assert.deepEqual(summary.gatedRouteIds, ["trial-completer"]);
});

test("trial not completed earns nothing under either branch", () => {
  for (const branch of [true, false, null]) {
    const r = resolve(
      { trialCompleted: false },
      { trialCompleterEarnsCompleterPrice: branch },
    );
    assert.equal(route(r, "package", "trial-completer").status, "ineligible");
  }
});

test("already owning flagship suppresses flagship and starter offers", () => {
  const r = resolve(
    {
      ownedFlagship: true,
      eagerWindowActive: true,
      trialCompleted: true,
      starter: { paidVia: "standalone", completed: true },
    },
    { starterShape: "kept", trialCompleterEarnsCompleterPrice: true },
  );
  for (const row of r.flagship.routes) {
    assert.equal(row.status, "suppressed-already-owns-flagship");
    assert.equal(row.dueMinor, null);
  }
  assert.equal(r.flagship.summary.package.dueMinor, null);
  assert.equal(r.flagship.summary.package.status, "unavailable");
  for (const row of r.starter) assert.equal(row.priceMinor, null);
});

test("caller cannot smuggle prices or overrides through facts/decisions", () => {
  assert.throws(() => resolve({ priceMinor: 1 }), /unknown key/);
  assert.throws(
    () => resolve({ starter: { paidVia: "standalone", creditMinor: 99900 } }),
    /unknown key/,
  );
  assert.throws(
    () => resolve({}, { trialCompleterEarnsCompleterPrice: "yes" }),
    /must be null/,
  );
  assert.throws(() => resolve({}, { starterShape: "narrowed" }), /starterShape/);
  assert.throws(() => resolve({}, { foundingCap: 999 }), /unknown key/);
});

test("fact types are strict: no truthy strings, floats, or negatives", () => {
  assert.throws(() => resolve({ eagerWindowActive: "true" }), /must be true or false/);
  assert.throws(() => resolve({ foundingSpotsTaken: 1.5 }), /foundingSpotsTaken/);
  assert.throws(() => resolve({ foundingSpotsTaken: -1 }), /foundingSpotsTaken/);
  assert.throws(() => resolve({ founderEligible: "yes" }), /founderEligible/);
  assert.throws(
    () => resolve({ starter: { paidVia: "free", completed: true } }),
    /paidVia/,
  );
});

test("config tampering that breaks reconciliation fails validation", () => {
  const tampered = structuredClone(C);
  tampered.flagship.starterCompleterDueMinor.standalone.package = 64000;
  const errors = validateOfferGridConfig(tampered);
  assert.ok(errors.some((e) => e.includes("reconciliation failed")));
  assert.ok(errors.some((e) => e.includes("path total failed")));
  assert.throws(
    () => resolveOfferGrid(tampered, {}),
    /invalid offer grid config/,
  );
});

test("config validation rejects float prices and unknown keys", () => {
  const floaty = structuredClone(C);
  floaty.membership.core.cycleMinor = 97.5;
  assert.ok(validateOfferGridConfig(floaty).length > 0);

  const extra = structuredClone(C);
  extra.secretDiscountMinor = 50000;
  assert.ok(
    validateOfferGridConfig(extra).some((e) => e.includes("unknown key")),
  );
});

test("resolver does not mutate config, facts, or decisions", () => {
  const facts = {
    starter: { paidVia: "both", completed: true, completionPath: "standalone" },
    foundingSpotsTaken: 3,
  };
  const decisions = { starterShape: "kept" };
  const factsBefore = structuredClone(facts);
  const r1 = resolve(facts, decisions);
  assert.deepEqual(facts, factsBefore);
  assert.deepEqual(decisions, { starterShape: "kept" });
  // Mutating output cannot poison the next resolution.
  r1.flagship.summary.package.dueMinor = 1;
  r1.membership[0].priceMinor = 1;
  const r2 = resolve(facts, decisions);
  assert.equal(r2.flagship.summary.package.dueMinor, 65100);
  assert.equal(r2.membership[0].priceMinor, 9700);
});

test("every row is claim-free with contents owed, never invented", () => {
  const r = resolve(
    {
      eagerWindowActive: true,
      founderEligible: true,
      foundingSpotsTaken: 0,
      trialCompleted: true,
    },
    { starterShape: "kept", trialCompleterEarnsCompleterPrice: true },
  );
  for (const row of [...r.membership, ...r.starter, ...r.flagship.routes]) {
    assert.equal(row.claimMade, false, row.id);
    assert.equal(row.contents, null, row.id);
    assert.equal(row.contentsStatus, "owed-not-in-this-slice", row.id);
  }
});

test("trial adapter is gated while starter shape is open or cut", () => {
  for (const decisions of [{}, { starterShape: "cut" }]) {
    const adapted = toTrialResolverInput(C, {}, decisions);
    assert.equal(adapted.status, "gated");
    assert.equal(adapted.resolverInput, null);
  }
});

test("trial adapter emits resolver shape only in the kept branch", () => {
  const open = toTrialResolverInput(C, {}, { starterShape: "kept" });
  assert.equal(open.status, "eligible");
  assert.equal(open.resolverInput.prices.packageMinor, 120000);
  assert.equal(open.resolverInput.prices.programOnlyMinor, 90000);
  assert.equal(open.resolverInput.prices.membershipCoreMinor, 9700);
  assert.equal(open.resolverInput.prices.membershipTopMinor, 19600);
  assert.equal(open.resolverInput.prices.starterMinor, 3700);
  assert.equal(open.resolverInput.completerEarnedByTrial, null);
  // No completer price leaks while the trial decision is open.
  assert.ok(!("completerPackageMinor" in open.resolverInput.prices));

  const earned = toTrialResolverInput(
    C,
    {},
    { starterShape: "kept", trialCompleterEarnsCompleterPrice: true },
  );
  assert.equal(earned.resolverInput.prices.completerPackageMinor, 76300);
  assert.equal(earned.resolverInput.prices.completerProgramOnlyMinor, 46300);
});

test("logic modules contain no price literals and no site/db imports", () => {
  for (const file of ["resolver.mjs", "simulation.mjs"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    for (const literal of [
      "9700",
      "19600",
      "9200",
      "107200",
      "216600",
      "101700",
      "14900",
      "3700",
      "120000",
      "90000",
      "76300",
      "46300",
      "65100",
      "35100",
      "80000",
      "50000",
      "40000",
    ]) {
      assert.ok(!source.includes(literal), `${file} hardcodes ${literal}`);
    }
    assert.ok(!/from\s+["'](?!\.\/)/.test(source), `${file} imports outside module`);
    assert.ok(!source.includes("process.env"), `${file} reads env`);
  }
});

test("flagship owner gets no separate membership price while composition is open", () => {
  const r = resolve({
    ownedFlagship: true,
    founderEligible: true,
    foundingSpotsTaken: 0,
  });
  for (const row of r.membership) {
    assert.equal(row.status, "gated-flagship-owner");
    assert.equal(row.eligible, null);
    assert.equal(row.priceMinor, null);
    assert.equal(row.gateReason, "flagship-package-composition-open");
  }
});

test("existing member cannot re-buy the first premium month", () => {
  const r = resolve({ ownedMembership: true }, { starterShape: "kept" });
  const premium = starterRow(r, "starter-premium-first-month");
  assert.equal(premium.status, "gated-already-member");
  assert.equal(premium.priceMinor, null);
  assert.equal(starterRow(r, "starter-standalone").priceMinor, 14900);
});

test("earned starter completer resolves regardless of future starter shape", () => {
  // Starter shape gates new Starter offers; it does not erase an earned
  // completer fact in this simulation. Honor rules under a future cut
  // decision are listed as a gap in the README, not decided here.
  for (const starterShape of [null, "kept", "cut"]) {
    const r = resolve(
      { starter: { paidVia: "standalone", completed: true } },
      { starterShape },
    );
    assert.equal(route(r, "package", "starter-completer").dueMinor, 65100);
  }
});

test("trial adapter never pitches starter to prior buyers or members", () => {
  const bought = toTrialResolverInput(
    C,
    { starter: { paidVia: "standalone", completed: false } },
    { starterShape: "kept" },
  );
  assert.equal(bought.status, "gated");
  assert.equal(bought.gateReason, "starter-already-purchased");
  const member = toTrialResolverInput(
    C,
    { ownedMembership: true },
    { starterShape: "kept" },
  );
  assert.equal(member.status, "gated");
  assert.equal(
    member.gateReason,
    "starter-premium-price-not-applicable-to-existing-member",
  );
});

test("founding cycle and annual rows share one spot, not two", () => {
  const r = resolve({ founderEligible: true, foundingSpotsTaken: 0 });
  for (const id of ["membership-founding-cycle", "membership-founding-annual"]) {
    assert.equal(
      membershipRow(r, id).spotConsumption,
      "one-spot-per-person-regardless-of-billing-period",
    );
  }
});
