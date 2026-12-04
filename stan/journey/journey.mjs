// Stan journey integration — one coherent simulated customer journey
// wiring the preview slices together (preview only).
//
// The orchestrator owns no prices, copy, content, or policy: it passes
// each slice's receipts into the next slice (resolver price -> checkout,
// webhook -> access, tracker facts -> money spine, purchase -> email /
// referral buyer facts). Open decisions stay gated/null in their owning
// slice and are reported as seams, never decided here. Nothing sends,
// charges, or touches a database/network/live site; persistence is
// the in-memory event-log contract only.
import { EMAIL_LEAD_CONFIG } from "../phase2-leads/email-lead/config.mjs";
import { createEmailLeadSimulation } from "../phase2-leads/email-lead/simulation.mjs";
import { createReferralProofSimulation } from "../phase2-leads/referral-proof/simulation.mjs";
import { OFFER_GRID_CONFIG } from "../offer-grid/config.mjs";
import { createOfferSimulation } from "../offer-grid/simulation.mjs";
import { CHECKOUT_WEBHOOK_CONFIG } from "../phase3-money/checkout-webhook/config.mjs";
import { createCheckoutWebhookSimulation } from "../phase3-money/checkout-webhook/simulation.mjs";
import { createProductFlowSimulation } from "../phase3-money/simulation.mjs";
import { TRIAL_CONFIG } from "../phase4-scale/trial-prove-it/config.mjs";
import { createTrialSimulation } from "../phase4-scale/trial-prove-it/simulation.mjs";
import { ONBOARDING_CONFIG } from "../phase4-scale/onboarding-adaptation/config.mjs";
import { createOnboardingSimulation } from "../phase4-scale/onboarding-adaptation/simulation.mjs";
import { createTrackerSimulation } from "../phase4-scale/tracker-retest/simulation.mjs";
import { addDaysIso } from "../phase4-scale/tracker-retest/tracker.mjs";
import { createSidePlanSimulation } from "../phase4-scale/side-plan-match/simulation.mjs";
import { createSupportCapacitySimulation } from "../phase4-scale/support-capacity/simulation.mjs";
import { createWinbackAngleSimulation } from "../winback-angle-magic/simulation.mjs";
import { evaluateMetricObservation } from "../core/metrics.mjs";
import { PROFILE_1 } from "../profile/profile-1.mjs";
import * as pwa from "../pwa-preview/view-model.mjs";
import { JOURNEY_CONFIG } from "./config.mjs";
import { realTemplateGate, wirePersistenceAndFixture } from "./templates-persistence.mjs";

function stage(timeline, id, label, receipt) {
  timeline.push(Object.freeze({ id, label, receipt }));
  return receipt;
}

function payWebhook(checkout, config, eventId, session, subscriptionId = null) {
  const event = {
    eventId,
    type: "payment_succeeded",
    profileId: config.profileId,
    occurredAt: 110,
    data: {
      sessionId: session.sessionId,
      subscriptionId,
      invoiceId: null,
      paymentId: `sim-pay-${eventId}`,
      amountMinor: session.amountDueMinor,
      currency: config.currency,
    },
  };
  const envelope = { rawBody: JSON.stringify(event), signature: "sim-sig" };
  // Test-double verifier seam only; real provider verification is gated.
  const deps = { verifySignature: ({ signature }) => signature === "sim-sig" };
  return { first: checkout.receiveProviderEvent(envelope, deps),
           replay: checkout.receiveProviderEvent(envelope, deps) };
}

export function runJourney(config = JOURNEY_CONFIG) {
  const timeline = [];
  const seams = [];
  const email = createEmailLeadSimulation(EMAIL_LEAD_CONFIG);
  const offers = createOfferSimulation(OFFER_GRID_CONFIG);
  const winback = createWinbackAngleSimulation();
  const referral = createReferralProofSimulation();
  const T0 = EMAIL_LEAD_CONFIG.time.dayMs * 20000;

  // 1. Discovery: live angle + source tag carried by the orchestrator
  // (no slice joins angle->person; that carry is the wiring).
  const angle = winback.getAngle("ANG-001");
  const source = winback.tagSource({ sourceId: "guide_start", arrivingSourceId: "blog_search" });
  stage(timeline, "discovery", "Found the guide (angle-tagged)", { angle, source });

  // 2. Referral first touch, then guide opt-in + delivery arbitration.
  referral.runJourney([{
    type: "touch", eventId: "j-touch", leadId: config.mainPersonId,
    referrerId: "sim-referrer", referrerKind: "member",
    touchedOn: config.startDateIso, codeId: "sim-code",
  }]);
  email.upsertPerson({ eventId: "j-person", person: {
    personId: config.mainPersonId, deliveryConsent: "granted", suppressed: false } });
  email.recordMagnetEvent({ eventId: "j-optin", magnetId: "free-7-day-guide",
    type: "opt-in", variationId: "guide-headline-a", count: 1 });
  email.enqueue({ eventId: "j-delivery-enqueue", item: {
    id: "j-guide-delivery", personId: config.mainPersonId,
    kind: "transactional-delivery", campaignId: "guide-delivery", dueAt: T0,
    copyApproved: true, cta: { type: "link", hrefRef: "sim-cta-ref" } } });
  const delivery = email.runArbitration({ eventId: "j-arbitration", now: T0 });
  stage(timeline, "guide", "Free guide delivered (simulated)", delivery);

  // 3. Eager-buyer window: resolver prices the package; starter and
  // founding stay gated (open decisions), reported as seams.
  const resolved = offers.resolveFor({ eagerWindowActive: true });
  const packageDue = resolved.flagship.summary.package.dueMinor;
  const topCycle = resolved.membership.find((r) => r.id === "membership-top-cycle");
  for (const row of [...resolved.starter, ...resolved.membership]) {
    if (row.status === "gated") seams.push({ id: row.id, gateReason: row.gateReason });
  }
  stage(timeline, "offer", "Eager-buyer offer resolved", {
    package: resolved.flagship.summary.package,
    decisions: resolved.decisions, gated: seams.slice() });

  // 4. Checkout priced ONLY from the resolver receipt; access exists
  // only after the webhook, and a replayed webhook grants nothing twice.
  const checkoutConfig = structuredClone(CHECKOUT_WEBHOOK_CONFIG);
  checkoutConfig.currency = config.currency;
  const checkout = createCheckoutWebhookSimulation(checkoutConfig);
  const resolverInput = (amountMinor) => ({
    status: "eligible", eligible: true, amountMinor,
    currency: config.currency, gateReason: null, routeId: "eager-window" });
  const ownershipItemId = "flagship-package";
  const pkg = checkout.createCheckoutSession({
    checkoutRequestId: "j-req-package", profileId: config.profileId,
    itemId: ownershipItemId, resolver: resolverInput(packageDue) });
  const accessBefore = checkout.canAccess({ kind: "owned_item", itemId: ownershipItemId });
  const pkgPay = payWebhook(checkout, config, "j-evt-package", pkg.session);
  const mem = checkout.createCheckoutSession({
    checkoutRequestId: "j-req-membership", profileId: config.profileId,
    itemId: "membership-top", resolver: resolverInput(topCycle.priceMinor) });
  const memPay = payWebhook(checkout, config, "j-evt-membership", mem.session, "sim-sub-1");
  const ownershipAccess = checkout.canAccess({ kind: "owned_item", itemId: ownershipItemId });
  const membershipAccess = checkout.canAccess({ kind: "membership" });
  stage(timeline, "checkout", "Paid; ownership + membership granted by webhook", {
    packageDueMinor: packageDue, accessBefore,
    packagePayment: pkgPay, membershipPayment: memPay,
    ownership: ownershipAccess, membership: membershipAccess });
  // Downstream paid stages consume webhook access; without it the
  // journey stops here instead of running paid stages on literals.
  if (!ownershipAccess.allowed || !membershipAccess.allowed) {
    seams.push({ id: "paid-access", gateReason: "webhook-access-not-granted" });
    return Object.freeze({ previewOnly: true, live: false, synthetic: true,
      timeline: Object.freeze(timeline), branch: Object.freeze([]),
      seams: Object.freeze(seams) });
  }

  // Purchase facts flow back into email + referral (buyer, not a pitch).
  email.upsertPerson({ eventId: "j-person-bought", person: {
    personId: config.mainPersonId, deliveryConsent: "granted", suppressed: false,
    boughtAnything: true } });
  email.recordMagnetEvent({ eventId: "j-buyer", magnetId: "free-7-day-guide",
    type: "buyer", count: 1 });
  referral.runJourney([{ type: "conversion", eventId: "j-conversion",
    leadId: config.mainPersonId, conversionKind: "purchase",
    convertedOn: config.startDateIso }]);

  // 5. Onboarding adaptation + PWA shell view-models (content seams).
  const onboarding = createOnboardingSimulation({
    config: ONBOARDING_CONFIG, template: structuredClone(config.onboardingTemplate) });
  const free = onboarding.freeJourney({
    equipment: ["bands"], level: "starting", days: [0, 2, 4], durationMin: 30,
    cycle: { cycleId: "sim-c1", opensIso: config.startDateIso,
             closesIso: addDaysIso(config.startDateIso, 27) },
    entitlement: { ownsFlagship: ownershipAccess.allowed, membership: membershipAccess.allowed } });
  const paid = onboarding.paidSession({
    inputs: free.inputs, feedbackChoice: null,
    history: [{ slotId: "slot-a", dateIso: config.startDateIso,
                sets: [{ weight: 10, unit: "lb", reps: 8 }] }],
    todayIso: addDaysIso(config.startDateIso, 3) });
  stage(timeline, "onboarding", "Plan fitted to equipment, days, and time", {
    free, paid,
    pwaToday: pwa.todayView({ nextWorkoutName: null, weekLabel: null }),
    pwaWorkout: pwa.workoutView({ durationMin: 30, exercises: [] }) });

  // 5b. Real templates: webhook access receipts into completeness +
  // access view; content/price/copy seams stay gated, not trainable
  // or sellable. Starter placement stays an open seam.
  stage(timeline, "templates", "Real program templates stay gated", realTemplateGate({
    ownershipAccess, membershipAccess }));
  seams.push({ id: "template-content", gateReason: "content-seams-open" },
             { id: "template-price", gateReason: "price-gated-null" },
             { id: "starter-placement", gateReason: "starter-placement-open" });

  // 6. Tracker: baseline, 12 complete weeks, flat retest. Facts feed
  // the money spine; nothing is caller-asserted twice.
  const tracker = createTrackerSimulation({
    memberId: config.mainPersonId, startDateIso: config.startDateIso,
    resolver: () => ({ guaranteeEligible: membershipAccess.allowed, tenureEligible: membershipAccess.allowed,
                       guaranteePriceCents: topCycle.priceMinor }) });
  tracker.recordBaseline({ eventId: "j-baseline", recordedOn: config.startDateIso,
    values: { ...config.baselineScores } });
  for (let week = 1; week <= 12; week++) {
    const weekStart = addDaysIso(config.startDateIso, (week - 1) * 7);
    const sessions = [0, 2, 4].map((offset, i) => ({
      sessionId: `j-w${week}-s${i + 1}`, offset,
      exercises: [{ exerciseId: "sim-exercise", prescribedSets: 2 }] }));
    tracker.prescribeWeek({ eventId: `j-prescribe-${week}`, weekIndex: week,
      sessions: sessions.map(({ sessionId, exercises }) => ({ sessionId, exercises })) });
    for (const s of sessions) for (let setNumber = 1; setNumber <= 2; setNumber++) {
      tracker.logSet({ eventId: `j-set-${s.sessionId}-${setNumber}`,
        sessionId: s.sessionId, exerciseId: "sim-exercise", setNumber,
        reps: 8, weight: 40, loggedOn: addDaysIso(weekStart, s.offset) });
    }
    tracker.recordWeighIn({ eventId: `j-weigh-${week}`, weighedOn: weekStart, weight: 180 });
  }
  tracker.recordRetest({ eventId: "j-retest", retestId: "j-r1",
    recordedOn: addDaysIso(config.startDateIso, 84),
    values: { ...config.baselineScores } });
  const derived = tracker.deriveGuaranteeTenureInputs();
  stage(timeline, "tracker", "12 complete weeks; retest flat", {
    derived, proofReport: tracker.proofReport({
      asOfDateIso: addDaysIso(config.startDateIso, 84) }) });

  // 7. Money spine consumes tracker facts + resolver price: tenure
  // shifts billing, guarantee pays credit (never cash), both pay.
  const money = createProductFlowSimulation({
    cyclePriceMinor: topCycle.priceMinor, cycleWeeks: config.moneyPolicy.cycleWeeks,
    tenure: { qualifyingWeeks: config.moneyPolicy.tenureQualifyingWeeks,
              freeWeeks: config.moneyPolicy.tenureFreeWeeks },
    guarantee: { completeWeeksRequired: config.moneyPolicy.guaranteeCompleteWeeks,
                 creditMinor: topCycle.priceMinor },
    nextChargeDateIso: config.startDateIso });
  money.startMembership({ eventId: "j-money-start" });
  // Cycles bill on schedule while the 12 weeks are being earned;
  // tenure/guarantee facts land only after the retest date.
  const interimBills = [money.billNextCycle({ eventId: "j-money-bill-1" }),
                        money.billNextCycle({ eventId: "j-money-bill-2" })];
  const tenure = money.recordCompleteWeeks({
    eventId: "j-money-weeks", completeWeeks: derived.completeWeeks });
  // Claim mechanics are open_not_decided in the tracker slice; this
  // claim is a labelled fixture event proving credit wiring only.
  seams.push({ id: "claim-mechanics", gateReason: "open_not_decided" });
  const guarantee = money.claimGuarantee({
    eventId: "j-money-claim", creditId: "j-guarantee-credit",
    claimWindowId: "j-window-1", completeWeeks: derived.completeWeeks,
    improved: derived.guarantee.nothingImproved === false });
  const bill = money.billNextCycle({ eventId: "j-money-bill" });
  const moneySnapshot = money.snapshot();
  stage(timeline, "money", "Free weeks earned; guarantee credit applied", {
    interimBills, tenure,
    guarantee: { ...guarantee, claimMechanicsFixture: true,
                 claimMechanics: derived.guarantee.claimMechanics },
    bill, snapshot: moneySnapshot });

  // 7b. Persistence/account (in-memory contract only) + labelled
  // synthetic fixture templates. Journey facts append to the event
  // log from their receipts; fixture session logs append to a separate
  // fixture account. Snapshot/restore and offline conflict surface.
  const wired = wirePersistenceAndFixture({
    config, ownershipItemId, ownershipAccess,
    membershipTierId: topCycle.id, membershipAccess,
    onboardingInputs: free.inputs, trackerDerived: derived,
    tenure, guarantee, bill, moneyTenure: moneySnapshot.tenure });
  stage(timeline, "persistence", "Account saved in memory; restore proven",
    wired.persistence);
  stage(timeline, "fixture-templates",
    "Synthetic fixture proves training wiring (not real content)",
    wired.fixture);
  seams.push({ id: "persistence-adapter", gateReason: "database-decision-gated" },
             { id: "account-sign-in", gateReason: "sign-in-provider-seam-null" },
             { id: "last-time-display", gateReason: "proposed-g88" });

  // 8. Side-plan match (synthetic catalog fixture) + completion credit.
  const side = createSidePlanSimulation({
    catalog: structuredClone(config.sidePlanCatalog),
    problems: structuredClone(config.sidePlanProblems),
    resolver: () => ({ priceMinor: config.sidePlanPriceMinor, currency: config.currency }) });
  const match = side.onboardingMatch({ memberTier: "premium", problemId: "sim-problem-a" });
  side.recordOnboardingPurchase({ eventId: "j-side-buy", purchaseId: "j-side-1",
    memberTier: "premium", problemId: "sim-problem-a", planId: "sim-plan-a" });
  const completion = side.recordCompletion({ eventId: "j-side-done", purchaseId: "j-side-1" });
  stage(timeline, "side-plan", "Problem matched to a side plan (fixture catalog)",
    { match, completion, syntheticCatalog: true });

  // 9. Support: Written Fix queue with checker != builder.
  const support = createSupportCapacitySimulation();
  const supportReceipts = support.runJourney([
    { type: "issue_credit", eventId: "j-fix-issue", creditId: "j-fix-1",
      memberId: config.mainPersonId, kind: "written_fix", source: "free",
      issuedOn: config.startDateIso },
    { type: "submit_credit", eventId: "j-fix-submit", creditId: "j-fix-1",
      submittedOn: config.startDateIso },
    { type: "assign_work", eventId: "j-fix-assign", creditId: "j-fix-1",
      builderId: "sim-builder", checkerId: "sim-checker" },
    { type: "complete_work", eventId: "j-fix-complete", creditId: "j-fix-1",
      checkedBy: "sim-checker", completedOn: addDaysIso(config.startDateIso, 2) },
  ]);
  stage(timeline, "support", "Written Fix completed, checker separate", supportReceipts);

  // 10. Referral reward stays gated; proof is synthetic-labelled.
  referral.runJourney([
    { type: "add_proof", eventId: "j-proof", proofId: "sim-proof-1",
      subjectId: config.mainPersonId, capturedOn: addDaysIso(config.startDateIso, 84),
      textRef: "sim-proof-text", claimTags: ["chair-stands"],
      avatarTags: ["sim-avatar"],
      specific: { metricId: "chair-stands", before: 5, after: 5, timeframeDays: 84 },
      permission: { status: "granted", surfaces: ["share_card"],
                    grantedOn: addDaysIso(config.startDateIso, 84) } },
    { type: "proof_moment", eventId: "j-proof-moment", memberId: config.mainPersonId,
      trigger: "retest_improvement", periodKey: "sim-cycle-1",
      occurredOn: addDaysIso(config.startDateIso, 84), facts: { improved: false } },
  ]);
  stage(timeline, "referral", "Attribution kept; reward gated, proof synthetic", {
    attribution: referral.attributionFor(config.mainPersonId, config.startDateIso),
    reward: referral.rewardEligibility(config.mainPersonId),
    syntheticProof: true });
  seams.push({ id: "referral-reward", gateReason: "no_member_reward_decided" });

  // 11. Measurement: one buyer / one lead is a single dot, unjudged.
  // Metric evidence is judged against the real run date, so the
  // observation window is the 28 days ending today (fixture counts).
  const todayIso = new Date().toISOString().slice(0, 10);
  const metric = evaluateMetricObservation(PROFILE_1, "lead-to-buyer-rate", {
    numerator_count: 1, denominator_count: 1, prior_rate: null,
    window_start: addDaysIso(todayIso, -27), window_end: todayIso,
    evidence_date: todayIso, as_of_date: todayIso });
  stage(timeline, "measurement", "Lead-to-buyer counted, not judged", metric);

  // Branch: eager window closes with no buy -> trial -> expiry ->
  // completer price gated -> segmented winback, no discount.
  const branch = [];
  const trial = createTrialSimulation({
    config: { ...TRIAL_CONFIG, abilityConcernBelow: { ...config.trialAbilityConcernBelow } },
    resolver: { prices: {
      packageMinor: resolved.flagship.routes.find((r) => r.id === "flagship-package-list").dueMinor,
      programOnlyMinor: resolved.flagship.routes.find((r) => r.id === "flagship-programOnly-list").dueMinor,
      membershipCoreMinor: resolved.membership.find((r) => r.id === "membership-core-cycle").priceMinor,
      membershipTopMinor: topCycle.priceMinor,
      starterMinor: config.trialStarterFixtureMinor },
      completerEarnedByTrial: null } });
  trial.offer({ trialId: "sim-trial-1", entryPath: "guide-eager-window",
    eagerWindowOutcome: "closed-no-buy" });
  trial.start({ startDateIso: config.startDateIso, screeningAcknowledged: true });
  const baseline = trial.baseline({ scores: { ...config.baselineScores }, reportedIssues: [] });
  for (const s of trial.sessions()) trial.workoutDone({ sessionId: s.sessionId, dateIso: s.dateIso });
  const panel = trial.panel(addDaysIso(config.startDateIso, 13));
  trial.expire(addDaysIso(config.startDateIso, 28));
  const rawChoice = trial.choiceScreen(addDaysIso(config.startDateIso, 28));
  const choice = { ...rawChoice, screen: { ...rawChoice.screen,
    options: rawChoice.screen.options.map((o) => o.id === "starter"
      ? { ...o, syntheticFixture: true, gateReason: "starter-shape-open" } : o) } };
  const completerOffer = offers.resolveFor({ trialCompleted: true });
  winback.runJourney([{ type: "reason_tap", eventId: "j-winback-tap",
    personId: config.branchPersonId, segment: "price",
    tappedOn: addDaysIso(config.startDateIso, 29) }]);
  const nextStep = winback.resolveNextStep({ personId: config.branchPersonId,
    trialState: "expired_nonbuyer", asOf: addDaysIso(config.startDateIso, 30) });
  branch.push(Object.freeze({ id: "trial-branch", label: "Trial expired; winback routed",
    receipt: { baseline, panel, choice,
      completerSummary: completerOffer.flagship.summary.package, nextStep } }));
  seams.push({ id: "trial-completer-price", gateReason: "trial-completer-price-open" },
             { id: "content-copy", gateReason: "content-later-seam" },
             { id: "deliverability", gateReason: "deliverability-gate-blank-gated" });

  return Object.freeze({
    previewOnly: true, live: false, synthetic: true,
    timeline: Object.freeze(timeline), branch: Object.freeze(branch),
    seams: Object.freeze(seams) });
}
