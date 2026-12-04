# Profile 2 code-validation findings (2026-12-04)

Scope: prove in code that a second, different business (physical
starter-kit offers, guide/blog/shop/newsletter channels, fulfillment
constraint) is expressible as profile config plus adapter contract
declarations alone, against the same 175 Core framework definitions
as Profile 1. Development phase, preview only: no live, database,
merge, send, or spend. Fixture: `profile-2.mjs` in this folder.
Tests: `stan/tests/profile-2.test.mjs`. Known facts only; every
unknown is null or gated in the fixture decision queue. No contents,
standalone value, unit cost, or compliance claim is asserted.

Verdict: expressible, after five generic Core fixes below. This is
validation proof, not operating proof: kit contents, values, costs,
compliance, fulfillment method/charges/capacity, partner types,
providers, and per-framework mapping all remain owner-gated, and
deletion is still a declared contract, not an implementation.

## Reproduction before any Core change

An honest-null profile (unknown legal entity, avatar, fulfillment
capacity, live surfaces, partner types; kit contents/value/cost null)
failed validation verbatim:

```text
profile.identity.legal_entity must be a non-empty string
profile.avatar.description must be a non-empty string
profile.offers[0]: unknown field: contents
profile.offers[0]: unknown field: unit_cost_amount
profile.offers[0]: unknown field: standalone_value_amount
business_context.live_surfaces must be an array of non-empty strings
partner_selection.types must be a non-empty array
profile.capacity_caps.fulfillment_orders_per_week must be a non-negative number
```

Every failure was unknown-expressibility, none was business logic:
the schema forced invented strings, numbers, weights, or thresholds
for facts not yet known. That is the generalization gap the paper
mapping could not see.

## Fixed: generic Core changes, tested in both profiles

- F1. Unknown is null, everywhere the schema records a fact:
  `identity.legal_entity`, `avatar.description`, `capacity_caps`
  values, and `business_context.live_surfaces` may be null.
  Proposal judging treats null live surfaces as unknown evidence
  (fail, record dated evidence), empty as none yet (deferred), and
  a recorded list as pass. Same rule exercised on Profile 1 shapes.
- F2. `partner_selection.types` may be empty: no type decided means
  no invented weights or thresholds, and scoring any target is an
  unconfigured-type error, never a verdict. Profile 1 types and
  scoring are unchanged.
- F3. Offers carry required-but-nullable `contents` and `delivery` (string or
  null) and `standalone_value_amount` / `unit_cost_amount`
  (non-negative number or null). Generic to physical, digital, and
  service offers; negative or non-numeric economics are rejected in
  both profiles; unknown offer fields are still rejected. Fixture
  kits record all four honestly (delivery gated, the rest null) and
  stay `decision_status: "open"`, which is not sellable.
- F4. `validateProfile` itself now enforces explicit framework
  state for all 175 definitions and rejects unknown framework ids,
  for both profiles. Before, only registry generation caught a
  partial state, so a profile could "validate" while silently
  unmapped.
- F5. Fixture, adapter declarations, isolation, export, permissions,
  audit, idempotency keys, gap-system strict defaults, business
  context, and the visual gate (no screens built, so no visual
  evidence can pass) are pinned by `profile-2.test.mjs`, including
  cross-profile export filtering with mixed collections and a
  no-Profile-1-leak check on identity, offers, and channels.

## Fixed in the generic launch-systems slice (2026-12-04)

- F6. Core metric definitions are generic only (opt-in and
  lead-to-buyer). Business-specific funnel metrics moved to
  `profile.metric_definitions`; Profile 2 resolves generic metrics
  only. Observation judging enforces blank-never-zero, minimum
  sample, level/rate, and bar verdicts. Scan guards the generic
  metric/contract modules against profile funnel metric ids.
- F7. Export validates the profile first and reports rows missing
  `profile_id` in diagnostics instead of dropping them silently.
  The generic deletion contract produces a tombstone and verifies
  remaining rows; missing-owner rows make verification incomplete.
  Storage deletion itself remains per-business implementation.
- F8. Registry generator accepts a profile module, export name,
  and output path, confined to `stan/` and `stan/generated/`.
- F9. Adapters are validated profile config with id, status,
  provider, credential reference, and evidence date. Connected
  requires all three; gated declarations assert no connection.
  CRM, AI-operator, inventory, and shipping kinds exist.
- F10. Offer schema carries required-but-nullable guarantee terms, shipping
  charge, inventory status, and tax treatment, each null/unknown
  until confirmed. Fixture kits remain open and unsellable.

## Logged, not fixed in this slice
- F11. Gap systems force all 12 systems with checks and thresholds
  in every profile, by anti-drop design. There is no unconfigured
  state, so the fixture records strict defaults (threshold 100,
  completeness 1) and gates owner tuning in the decision queue.
- F12. There is no explicit "unmapped" maturity. The fixture's
  uniform absent/parked state is defined in its header as unmapped
  in this fixture, not a claim about the real business. Adding a
  maturity value would ripple through registry and rollup rules.
- F13. Decision-queue entries force recommendation and default-path
  strings even when no recommendation exists; the fixture records
  "no recommendation recorded; owner confirmation required" rather
  than inventing one. Channels, compliance rules, and live gates
  are free strings with no typed live-versus-planned status; the
  fixture channels therefore carry no live claim, and live surfaces
  stay null until dated evidence exists.

## Checker pass

Original Profile 2 validation slice: builder and checker were the
same agent, so that audit was a separate adversarial pass over the
finished diff (re-read, 12 mutation probes, scan, both suites
re-run), with coordinator re-run as the independent check.

Generic launch-systems slice (2026-12-04): an independent checker
(checker != builder) found P1 false
assurance in gated adapter/secret handling, offer sellability, and
export/deletion completeness; P2 issues in Core metric bars,
observation window/freshness, generator confinement, scan scope,
schema versioning, and this findings record; plus P3 adapter,
price, layering, and visual-gate gaps. Fixes were applied and
regression-tested; the re-check verdict is recorded in the Stan
build log. Visual gate: no frontend was built or changed in this
slice, so no captures apply; the gate remains test-pinned to fail
without evidence at phone, tablet, desktop, and wide sizes.
