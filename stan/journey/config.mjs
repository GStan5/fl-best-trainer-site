// Journey integration — synthetic fixture config (preview only).
// Every person, date, score, catalog entry, and template below is a
// labelled simulation fixture, not customer data, authored content,
// proof, or a decided policy. Prices are NOT set here: they arrive
// from the offer-grid resolver at run time. Open decisions stay
// gated/null in their owning slices.
export const JOURNEY_CONFIG = Object.freeze({
  profileId: "profile-1",
  currency: "USD",
  mainPersonId: "sim-person-main",
  branchPersonId: "sim-person-trial",
  // Past fixture window so metric evidence is not future-dated.
  startDateIso: "2026-09-07",
  // Synthetic ability scores for tracker/trial fixtures.
  baselineScores: Object.freeze({
    "chair-stands": 5,
    "carry-seconds": 20,
    "balance-seconds": 10,
  }),
  // Synthetic thresholds so the trial fixture can surface a revealed
  // problem; shipped config keeps these null (content owed).
  trialAbilityConcernBelow: Object.freeze({
    "chair-stands": 6,
    "carry-seconds": 30,
    "balance-seconds": 30,
  }),
  onboardingTemplate: Object.freeze({
    sessionId: "sim-session-fixture",
    kind: "push",
    slots: Object.freeze([
      Object.freeze({
        slotId: "slot-a",
        movementId: null, // content seam: no authored movement yet
        equipment: "dumbbells",
        priority: "core",
        minutes: 12,
        substitutes: Object.freeze([
          Object.freeze({ movementId: null, equipment: "bands" }),
          Object.freeze({ movementId: null, equipment: "none" }),
        ]),
      }),
    ]),
  }),
  // Synthetic side-plan catalog fixture. Shipped catalog is empty
  // (content later); this proves match/purchase/completion wiring.
  sidePlanProblems: Object.freeze([
    Object.freeze({ id: "sim-problem-a", askCopyKey: "fixture.ask.a", copyStatus: "owed" }),
  ]),
  sidePlanCatalog: Object.freeze([
    Object.freeze({
      id: "sim-plan-a",
      problemIds: Object.freeze(["sim-problem-a"]),
      status: "ready",
      contentReady: true,
      testReady: true,
      copyKey: "fixture.plan.a",
      purposeCopyKey: "fixture.plan.a.purpose",
      copyStatus: "owed",
    }),
  ]),
  sidePlanPriceMinor: 14900, // fixture resolver input, premium tier
  // Trial resolver requires a starter amount; starter shape/price is
  // gated open, so this is a synthetic fixture input only, never shown
  // as a price claim (seam: starter-shape-open).
  trialStarterFixtureMinor: 3700,
  // Decided program parameters, in config not orchestrator literals.
  moneyPolicy: Object.freeze({
    cycleWeeks: 4, tenureQualifyingWeeks: 12, tenureFreeWeeks: 4,
    guaranteeCompleteWeeks: 12,
  }),
  // Synthetic persistence fixture ids (in-memory contract only; no
  // database). The fixture account is separate so labelled synthetic
  // session progress never pollutes the real account view; the other
  // profile id proves cross-profile restore rejection.
  persistence: Object.freeze({
    accountId: "sim-account-main",
    fixtureAccountId: "sim-account-fixture",
    otherProfileId: "sim-other-profile",
  }),
});
