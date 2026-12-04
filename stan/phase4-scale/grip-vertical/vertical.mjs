// Grip vertical wiring: catalog -> shelf -> match/recommendation ->
// offer-grid price seam -> checkout/webhook ownership -> onboarding ->
// grip engine -> awards (money ledger + Written Fix queue) -> email
// arbitration -> proof report. Receipts pass stage to stage; no stage
// re-derives another stage's facts by hand.
//
// Honesty split, enforced in code:
// - Real path: the catalog row as supplied. Content/name/legal/price
//   gates stay closed, the plan is not sellable, checkout is gated, no
//   ownership is granted, and no baseline can start.
// - Fixture path: a clearly labelled synthetic clone flips the gates
//   (fixture content ids, fixture name, fixture price from the resolver
//   input) to prove the happy-path wiring. Fixture output is labelled
//   synthetic at every stage and is never real content, price, or proof.
//
// Preview only: nothing sends, charges, persists, or touches a database,
// network, or the live site. Open decisions (claim mechanics, stacking,
// free-plan scope, guarantee test) stay labelled seams in both paths.

import { shelfView, SHELF_CONFIG } from "../side-plan-shelf/shelf.mjs";
import { SIDE_PLAN_CONFIG } from "../side-plan-match/config.mjs";
import { onboardingMatch } from "../side-plan-match/match.mjs";
import { recommendFreeSidePlan } from "../side-plan-match/recommend.mjs";
import { OFFER_GRID_CONFIG } from "../../offer-grid/config.mjs";
import { resolveOfferGrid } from "../../offer-grid/resolver.mjs";
import { CHECKOUT_WEBHOOK_CONFIG } from "../../phase3-money/checkout-webhook/config.mjs";
import { createCheckoutWebhookSimulation } from "../../phase3-money/checkout-webhook/simulation.mjs";
import { emptyLedger, issueCredit, creditBalance, validateLedger } from "../../phase3-money/credits.mjs";
import { ONBOARDING_CONFIG } from "../onboarding-adaptation/config.mjs";
import { evaluateScreening } from "../onboarding-adaptation/onboarding.mjs";
import { EMAIL_LEAD_CONFIG } from "../../phase2-leads/email-lead/config.mjs";
import { arbitrate, validateCta } from "../../phase2-leads/email-lead/arbitration.mjs";
import { createCapacityQueue } from "../support-capacity/queue.mjs";
import { buildProofReport, buildAggregateProofReport } from "../tracker-retest/proof-report.mjs";
import { gripConfigFromCatalog } from "./config.mjs";
import {
  createGripState, applyGripEvent, evaluateGrip,
  trackerConfigForGrip, trackerStateForGrip,
} from "./grip.mjs";

const clone = (value) => JSON.parse(JSON.stringify(value));
export const GRIP_PLAN_ID = "side-plan-grip";
export const GRIP_PROBLEM_ID = "problem-grip-holding-carrying";

function gripRow(catalogDoc) {
  const row = catalogDoc?.catalog?.find((r) => r.id === GRIP_PLAN_ID);
  if (!row) throw new RangeError(`catalog has no ${GRIP_PLAN_ID} row`);
  return row;
}

// Match-slice catalog entry derived from the shelf receipt, so readiness
// can never disagree with the shelf gates.
function matchCatalogEntry(shelfRow, fixture) {
  const ready = fixture && shelfRow.sellable;
  return {
    id: shelfRow.id,
    problemIds: [GRIP_PROBLEM_ID],
    status: ready ? "ready" : "draft",
    contentReady: ready,
    testReady: ready,
    copyKey: fixture ? "fixture.grip.copy" : "grip.copy.owed",
    purposeCopyKey: fixture ? "fixture.grip.purpose" : "grip.purpose.owed",
    copyStatus: fixture ? "ready" : "owed",
    priority: 1,
    ...(fixture ? { contentRefId: "fixture-content-grip-v0" } : {}),
  };
}

const PROBLEMS = [{ id: GRIP_PROBLEM_ID, askCopyKey: "grip.problem.ask.owed", copyStatus: "owed" }];

function checkoutConfigFor(fixture, gateReason, fixtureCurrency) {
  const config = clone(CHECKOUT_WEBHOOK_CONFIG);
  config.currency = fixtureCurrency;
  config.items[GRIP_PLAN_ID] = fixture
    ? { kind: "one_time", grants: "ownership", exclusiveGroup: null, priceMode: "resolver", priceMinor: null, gateReason: null }
    : { kind: "one_time", grants: "ownership", exclusiveGroup: null, priceMode: "gated", priceMinor: null, gateReason };
  return config;
}

function payWebhook(checkout, eventId, session) {
  const event = {
    eventId, type: "payment_succeeded", profileId: "profile-1", occurredAt: 110,
    data: {
      sessionId: session.sessionId, subscriptionId: null, invoiceId: null,
      paymentId: `fixture-pay-${eventId}`,
      amountMinor: session.amountDueMinor, currency: session.currency ?? "USD",
    },
  };
  const envelope = { rawBody: JSON.stringify(event), signature: "fixture-sig" };
  const deps = { verifySignature: ({ signature }) => signature === "fixture-sig" };
  return {
    first: checkout.receiveProviderEvent(envelope, deps),
    replay: checkout.receiveProviderEvent(envelope, deps),
  };
}

// Materialize derived award intents into the money ledger and the
// Written Fix queue. Deterministic ids make replay a no-op in both
// slices. Zero-amount intents issue nothing and say so.
//
// The caller's evaluation is never trusted for award facts: awards are
// re-derived here from state + config as of evaluation.asOfDate (the
// only field read from it). A forged evaluation claiming earned
// awards or larger amounts mints nothing beyond the derived intents.
export function materializeAwards({ state, config, evaluation, ledger, queue }) {
  const derivedEvaluation = evaluateGrip(state, config, evaluation?.asOfDate);
  const receipts = [];
  let currentLedger = ledger;
  const awards = derivedEvaluation.awards;
  if (awards.writtenFix.earned) {
    receipts.push({
      kind: "written-fix-queue",
      ...queue.issueCredit({
        eventId: `${state.memberId}:${state.planId}:written-fix-award`,
        creditId: `${state.memberId}:${state.planId}:written-fix`,
        memberId: state.memberId,
        kind: "written_fix",
        source: "free",
        issuedOn: awards.writtenFix.issuedOn,
        premium: state.memberTier === config.completionCreditTier,
      }),
    });
  }
  const issue = (kind, amountMinor) => {
    if (amountMinor === null || amountMinor === undefined) {
      receipts.push({ kind, status: "not-earned-or-price-unknown", amountMinor: null });
      return;
    }
    if (amountMinor === 0) {
      receipts.push({ kind, status: "no-credit-due-zero-price-paid", amountMinor: 0, payoutMethod: "credit", cashPaidMinor: 0 });
      return;
    }
    const result = issueCredit(currentLedger, {
      eventId: `${state.memberId}:${state.planId}:${kind}`,
      creditId: `${state.memberId}:${state.planId}:${kind}`,
      kind,
      amountMinor,
    });
    currentLedger = result.state;
    receipts.push({
      kind,
      status: result.issued ? "credit-issued" : "duplicate-ignored",
      amountMinor,
      payoutMethod: "credit",
      cashPaidMinor: 0,
      expiresAt: null,
    });
  };
  if (awards.premiumCompletionCredit.earned) {
    issue("premium-completion-credit", awards.premiumCompletionCredit.amountMinor);
  }
  if (awards.guaranteeCredit.eligible) {
    if (awards.guaranteeCredit.additionalAmountMinor === 0 &&
        awards.premiumCompletionCredit.earned &&
        (awards.premiumCompletionCredit.amountMinor ?? 0) > 0) {
      receipts.push({
        kind: "guarantee-credit",
        status: "satisfied-by-completion-credit-recommendation-seam",
        amountMinor: 0, payoutMethod: "credit", cashPaidMinor: 0,
        stacking: config.creditStacking, decision: null,
      });
    } else {
      issue("guarantee-credit", awards.guaranteeCredit.additionalAmountMinor);
    }
  }
  return {
    ledger: currentLedger,
    receipts,
    creditBalanceMinor: creditBalance(currentLedger),
    ledgerViolations: validateLedger(currentLedger),
    // The re-derived evaluation the awards actually came from.
    evaluation: derivedEvaluation,
  };
}

function emailStage({ fixture, memberId, owned, asOfDate }) {
  const now = Date.parse(`${asOfDate}T00:00:00Z`);
  const config = fixture
    ? { ...EMAIL_LEAD_CONFIG, deliverabilityGate: { ...EMAIL_LEAD_CONFIG.deliverabilityGate, status: "verified" } }
    : EMAIL_LEAD_CONFIG;
  const queue = [
    {
      id: "grip-plan-update", personId: memberId, kind: "plan-update",
      campaignId: "grip-plan-update-1", subjectId: GRIP_PLAN_ID, dueAt: now,
      copyApproved: fixture,
      updateLive: fixture ? true : null,
      cta: { type: "link", hrefRef: fixture ? "fixture-grip-plan-link" : "grip-plan-link-owed" },
    },
    {
      id: "weekly-collision", personId: memberId, kind: "weekly",
      campaignId: "weekly-1", dueAt: now, copyApproved: fixture,
      cta: { type: "link", hrefRef: "fixture-weekly-link" },
    },
  ];
  const result = arbitrate(config, {
    now,
    queue,
    persons: [{
      personId: memberId, marketingConsent: "granted", deliveryConsent: "granted",
      unsubscribed: false, suppressed: false, boughtAnything: owned,
      boughtBeyondPitchTarget: false, silentDays: 0,
      ownedSubjectIds: owned ? [GRIP_PLAN_ID] : [],
    }],
    history: [],
    allowlistPersonIds: fixture ? [memberId] : null,
  });
  return {
    decisions: result.decisions,
    sendPerformed: result.sendPerformed,
    previewOnly: result.previewOnly,
    zeroContact: {
      linkCtaErrors: validateCta(EMAIL_LEAD_CONFIG, { type: "link", hrefRef: "grip-plan-link" }),
      replyCtaErrors: validateCta(EMAIL_LEAD_CONFIG, { type: "reply", hrefRef: "grip-plan-link" }),
    },
    copyStatus: fixture ? "fixture-copy-approved" : "owed",
    deliverability: fixture ? "fixture-asserted-verified" : "blank-gated",
  };
}

function proofStage({ state, config, evaluation, asOfDate }) {
  const trackerConfig = trackerConfigForGrip(config);
  const report = state.baseline
    ? buildProofReport(trackerStateForGrip(state, config), trackerConfig, { asOfDateIso: asOfDate })
    : null;
  const comparison = evaluation.comparison;
  const rawAggregate = buildAggregateProofReport(trackerConfig, {
    currentOutcomes: comparison && comparison.status !== "no_retest"
      ? [{ improved: comparison.status === "improved" ? true
          : comparison.status === "nothing_improved" ? false : null }]
      : [],
  });
  // Blank below the minimum sample: a sample of 1 must not surface a
  // level of 0 or 1 as if it were a measured rate. Status and sample
  // still show; the level stays null until judgeable.
  const aggregate = {
    ...rawAggregate,
    level: rawAggregate.sample >= rawAggregate.minSample
      ? rawAggregate.level : null,
    priorLevel: rawAggregate.priorSample !== null &&
        rawAggregate.priorSample >= rawAggregate.minSample
      ? rawAggregate.priorLevel : null,
  };
  return {
    // Individual level/rate/single-dot discipline from the tracker slice.
    // Its prescription/week model is not grip's counted-week model, so
    // only abilities + retest structure are carried; finish facts come
    // from the grip evaluation receipt.
    abilities: report?.abilities ?? [],
    retest: report?.retest ?? null,
    countedWeeks: {
      level: evaluation.countedWeeks,
      required: evaluation.countedWeeksRequired,
      finishDate: evaluation.finishDate,
    },
    aggregate,
    copyStatus: "owed",
  };
}

/**
 * Run the vertical. Real mode ignores fixture inputs. Fixture mode
 * requires an explicit synthetic price and event scenario; every stage
 * receipt is labelled synthetic.
 */
export function runGripVertical({ catalogDoc, mode, memberId = "member-1", memberTier = "premium", fixturePriceMinor = null, fixtureCurrency = "USD", events = [], asOfDate = null }) {
  if (mode !== "real" && mode !== "fixture") throw new RangeError("mode must be real or fixture");
  const fixture = mode === "fixture";
  if (fixture && (!Number.isSafeInteger(fixturePriceMinor) || fixturePriceMinor <= 0)) {
    throw new RangeError("fixture mode requires a positive synthetic fixturePriceMinor");
  }
  const stages = [];
  const stage = (id, receipt) => {
    stages.push({ id, synthetic: fixture, receipt });
    return receipt;
  };

  const row = gripRow(catalogDoc);
  // Frozen after the tier override: no stage may mutate tunables.
  const config = Object.freeze({
    ...gripConfigFromCatalog(row),
    completionCreditTier: SIDE_PLAN_CONFIG.completionCreditTier,
  });

  // 1. Catalog -> shelf view-model (fail closed on the real row).
  const shelfDoc = fixture
    ? { catalog: catalogDoc.catalog.map((r) => r.id === GRIP_PLAN_ID ? {
        ...clone(r),
        name: "Fixture grip plan (synthetic)",
        maturity: "operating",
        open_items: [],
      } : r) }
    : catalogDoc;
  const shelf = shelfView(shelfDoc, fixture ? { ...SHELF_CONFIG, priceResolved: true } : SHELF_CONFIG);
  const shelfRow = shelf.internalRows.find((r) => r.id === GRIP_PLAN_ID);
  stage("shelf", {
    totalRows: shelf.totalRows,
    sellableCount: shelf.sellableCount,
    customerShelfIds: shelf.customerShelf.map((r) => r.id),
    grip: shelfRow,
  });

  // 2. Match / recommendation. Real: no ready match, resolver untouched.
  const matchEntry = matchCatalogEntry(shelfRow, fixture);
  let resolverConsulted = false;
  const resolver = () => {
    resolverConsulted = true;
    return { priceMinor: fixturePriceMinor, currency: fixtureCurrency };
  };
  const match = onboardingMatch({
    config: SIDE_PLAN_CONFIG,
    catalog: [matchEntry],
    problems: PROBLEMS,
    resolver,
    memberTier,
    problemId: GRIP_PROBLEM_ID,
    ownedPlanIds: [],
  });
  const recommendation = recommendFreeSidePlan({
    config: SIDE_PLAN_CONFIG,
    catalog: [matchEntry],
    problems: PROBLEMS,
    reportedIssueProblemIds: [GRIP_PROBLEM_ID],
    purchaseCounts: fixture ? { [GRIP_PLAN_ID]: 3 } : {},
    ownedPlanIds: [],
    purchaseKind: "flagship-package",
  });
  stage("match", { match, recommendation, resolverConsulted });

  // 3. Offer-grid price seam: the grid carries no side-plan row, so the
  // real price is null. Fixture price arrives only via resolver input.
  const grid = resolveOfferGrid(OFFER_GRID_CONFIG, {});
  const gridRows = [...grid.membership, ...grid.starter,
    ...Object.values(grid.flagship).flatMap((v) => Array.isArray(v) ? v : [v])];
  const gridSidePlanRow = gridRows.find((r) => r && r.id === GRIP_PLAN_ID) ?? null;
  const price = fixture && match.primary?.offer
    ? { priceMinor: match.primary.offer.priceMinor, currency: match.primary.offer.currency, source: "fixture-resolver-input" }
    : { priceMinor: null, currency: null, source: "resolver-seam-no-side-plan-row" };
  stage("price", { gridSidePlanRow, price, gridDecisions: grid.decisions });

  // 4. Checkout / webhook ownership.
  const checkout = createCheckoutWebhookSimulation(
    checkoutConfigFor(fixture, shelfRow.gateReasons.join("; ") || "gated", fixtureCurrency),
  );
  const sessionOutcome = checkout.createCheckoutSession({
    checkoutRequestId: `${memberId}-grip-checkout`,
    profileId: "profile-1",
    itemId: GRIP_PLAN_ID,
    resolver: fixture && price.priceMinor !== null
      ? { status: "eligible", eligible: true, amountMinor: price.priceMinor, currency: price.currency, gateReason: null, routeId: "fixture-side-plan" }
      : { status: "gated", eligible: null, amountMinor: null, currency: null, gateReason: "grip-content-legal-price-gates", routeId: null },
  });
  let payment = null;
  if (fixture && sessionOutcome.status === "open") {
    payment = payWebhook(checkout, `${memberId}-grip-payment`, sessionOutcome.session);
  } else if (!fixture) {
    // A payment attempt against the gated session must grant nothing.
    payment = payWebhook(checkout, `${memberId}-grip-payment`, {
      ...sessionOutcome.session, amountDueMinor: 1,
    });
  }
  const access = checkout.canAccess({ kind: "owned_item", itemId: GRIP_PLAN_ID });
  const owned = access.allowed === true;
  stage("checkout", {
    sessionStatus: sessionOutcome.status,
    session: sessionOutcome.session,
    paymentFirst: payment?.first ?? null,
    paymentReplay: payment?.replay ?? null,
    access,
    owned,
  });

  // 5. Onboarding screening seam (proposed, not adopted: flags, asserts
  // nothing, blocks nothing) — carried, never decided here.
  stage("onboarding", { screening: evaluateScreening(ONBOARDING_CONFIG, null) });

  // 6. Grip engine. Real path: no ownership, so no baseline can start.
  let state = createGripState({
    memberId,
    planId: GRIP_PLAN_ID,
    memberTier,
    pricePaidMinor: owned ? sessionOutcome.session.amountDueMinor : null,
    ownershipSource: owned ? "fixture-checkout" : null,
  });
  const eventReceipts = [];
  let ledger = emptyLedger();
  const queue = createCapacityQueue();
  const awardReceipts = [];
  if (owned) {
    for (const event of events) {
      const result = applyGripEvent(state, config, event);
      state = result.state;
      eventReceipts.push({ eventId: event.eventId, type: event.type, duplicate: result.duplicate, ...result.receipt });
      const evaluation = evaluateGrip(state, config, event.date ?? asOfDate ?? state.baseline?.date ?? "1970-01-01");
      const materialized = materializeAwards({ state, config, evaluation, ledger, queue });
      ledger = materialized.ledger;
      awardReceipts.push(...materialized.receipts.filter((r) => !String(r.status).includes("duplicate")));
    }
  }
  const finalAsOf = asOfDate ?? events[events.length - 1]?.date ?? state.baseline?.date ?? row.evidence_date ?? "1970-01-01";
  const evaluation = evaluateGrip(state, config, finalAsOf);
  const finalMaterialized = owned
    ? materializeAwards({ state, config, evaluation, ledger, queue })
    : { ledger, receipts: [], creditBalanceMinor: 0, ledgerViolations: [] };
  ledger = finalMaterialized.ledger;
  awardReceipts.push(...finalMaterialized.receipts.filter((r) => !String(r.status).includes("duplicate")));
  stage("grip-engine", {
    owned,
    blockedReason: owned ? null : "no-ownership-gated-plan",
    eventReceipts,
    evaluation,
  });
  stage("awards", {
    receipts: awardReceipts,
    creditBalanceMinor: finalMaterialized.creditBalanceMinor,
    ledgerViolations: finalMaterialized.ledgerViolations,
    queueSnapshot: queue.snapshotCredit(`${memberId}:${GRIP_PLAN_ID}:written-fix`),
  });

  // 7. Email/contact arbitration (decides, never sends).
  stage("email", emailStage({ fixture, memberId, owned, asOfDate: finalAsOf }));

  // 8. Proof report (level / rate / single-dot, blank never zero).
  stage("proof", proofStage({ state, config, evaluation, asOfDate: finalAsOf }));

  return {
    mode,
    synthetic: fixture,
    previewOnly: true,
    live: false,
    claimMade: false,
    planId: GRIP_PLAN_ID,
    memberId,
    memberTier,
    config,
    stages,
    state,
    evaluation,
    seams: fixture ? [
      "fixture content/name/price are synthetic, not real",
      "claim mechanics open_not_decided",
      "credit stacking recommendation seam",
      "free-plan scope open",
      "screening package proposed-not-adopted",
      "catalog deadline prose vs inclusive engine definition: confirmation owed",
      "free-grant/unknown-price proven at engine level only, not checkout level",
    ] : [
      ...shelfRow.gateReasons,
      "claim mechanics open_not_decided",
      "credit stacking recommendation seam",
      "free-plan scope open",
      "screening package proposed-not-adopted",
      "catalog deadline prose vs inclusive engine definition: confirmation owed",
      "free-grant/unknown-price proven at engine level only, not checkout level",
    ],
  };
}

// Deterministic fixture scenarios shared by tests and the preview
// generator, so the preview can never drift from the tested wiring.
// Dates are synthetic; content ids are fixture ids, never real content.
export function fixtureScenario(kind) {
  const baselineDate = "2027-01-04";
  const addDays = (iso, days) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const events = [{
    type: "baseline_attempt", eventId: "fx-baseline", date: baselineDate,
    frequencyPerWeek: 2, position: "standing-supported",
    load: { objectId: "fixture-object-1", gripType: "handle", weightValue: 5, weightUnit: "lb" },
    trial: { seconds: 30, adjustmentsUsed: 0 },
    restAfterTrialMinutes: 3, restBetweenHandsMinutes: 2,
    attempts: {
      right_hold_seconds: { seconds: 20 },
      left_hold_seconds: { seconds: 18 },
    },
  }];
  // Two fully logged sessions on different days in each of 8 blocks.
  for (let block = 0; block < 8; block += 1) {
    for (const offset of [1, 3]) {
      const date = addDays(baselineDate, block * 7 + offset);
      events.push({
        type: "session_log",
        eventId: `fx-session-${block}-${offset}`,
        sessionId: `fx-session-${block}-${offset}`,
        date,
        fullyLogged: true,
        schedule: offset === 1 ? "off-day" : "same-day-after-flagship",
        contentRefId: "fixture-content-grip-v0",
      });
    }
  }
  const finishDate = addDays(baselineDate, 55); // last day of block 8
  const retestDate = addDays(finishDate, 3);
  events.push({
    type: "retest_attempt", eventId: "fx-retest", retestId: "fx-retest-1",
    date: retestDate, position: "standing-supported",
    load: { objectId: "fixture-object-1", gripType: "handle", weightValue: 5, weightUnit: "lb" },
    attempts: kind === "improved"
      ? { right_hold_seconds: { seconds: 24 }, left_hold_seconds: { seconds: 18 } }
      : { right_hold_seconds: { seconds: 20 }, left_hold_seconds: { seconds: 17 } },
  });
  if (kind === "flat") {
    events.push({ type: "claim_request", eventId: "fx-claim", date: addDays(retestDate, 2) });
  }
  return { events, baselineDate, finishDate, retestDate };
}
