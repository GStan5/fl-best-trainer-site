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
- F3. Offers may carry optional `contents` and `delivery` (string or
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

## Logged, not fixed in this slice

- F6. Core metric definitions still carry Profile-1-shaped funnel
  metrics (trial-start, trial-to-buyer, retest-completion) beside
  the generic opt-in and lead-to-buyer rates, and profiles have no
  metric-config field. The core-purity scan does not catch funnel
  nouns. Recommended next slice: generic metrics stay in Core,
  funnel metrics move to profile config, both profiles tested.
  Not fixed here because it changes Profile 1's metric surface.
- F7. Export filters collections by `profile_id` and declares
  deletion supported, but there is no delete implementation,
  tombstone, or post-deletion verification, export does not
  re-validate the profile, and rows missing `profile_id` are
  silently dropped from export (safe direction for isolation,
  silent for data loss). Deletion remains a contract to implement
  per business codebase, with its own test.
- F8. `stan/scripts/generate-registry.mjs` is hardcoded to Profile 1
  and one output path. The Core generator is profile-generic and
  is what the fixture tests use; the script is not parameterized.
  Parameterizing it belongs with a real second codebase, not with
  wiring a test fixture into a generator.
- F9. Adapter contracts have no provider, credential-reference, or
  gated-versus-connected status field, the kind list has no CRM,
  AI-operator, or separate inventory/shipping kind (fulfillment
  covers the last two), and the profile schema has no adapters
  field, so an adapter set is not part of validated profile config.
  Fixture consistency (every contract carries profile-2) is
  test-asserted only.
- F10. Offer schema still has no guarantee terms, shipping charges,
  inventory/stock, or tax treatment. A physical offer is therefore
  expressible for validation but incomplete for operating; the
  fixture gates selling until the owner confirms those facts.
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

Builder and checker are the same agent in this slice, so the audit
was run as a separate adversarial pass over the finished diff
(re-read, 12 mutation probes all rejected for the intended reason,
scan, both suites re-run) and the coordinator re-run is the
independent check. Round 1 fixed two wording items (a wrapped
schema comment and the fixture evidence-date meaning); round 2
found nothing new. Findings F6-F13 above are each logged with a
disposition; no unaddressed finding remains within this scope. Visual
gate: no frontend was built or changed, so no captures apply; the
gate itself is test-pinned to fail without visual evidence.
