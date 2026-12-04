# Stan foundation (preview only)

Stan is the phase-organized operating and architecture layer over
this codebase: four phases (Offer, Leads, Money, Scale), 175
framework definitions in fixed plan order, adopted by strangler
migration. Phases are taxonomy, not build order.

This slice is preview-only. Nothing here is imported by the live
site, touches a database, or changes client/class signup. No merge
to main is asked for; launch remains a separate owner decision for
the whole online business.

## Layers

- `core/` — business-agnostic. The 175 framework definitions
  (`frameworks.mjs`, id/order/phase/name only), the registry schema
  and generator (`registry.mjs`), the profile schema
  (`profile-schema.mjs`), generic metric definitions and observation
  judging (`metrics.mjs`), validated export/deletion contract
  (`data-portability.mjs`), and business-state context plus the
  frontend visual gate (`context.mjs`), partner target selection
  scoring (`partner-selection.mjs`), and gap-system readiness
  scoring (`gap-systems.mjs`), adapter contracts
  (`adapter-contracts.mjs`), and calendar-date helpers
  (`dates.mjs`). No business names,
  products, prices, or avatar rules; the scan enforces this.
- `profile/` — this business only. `profile-1.mjs` is schema-validated
  config: identity, avatar, offers and prices, channels, compliance
  rules, capacity caps, live gates, partner-selection types and weights, gap-system
  checks and thresholds, business-specific metric definitions and Core metric overrides,
  gated adapter declarations, and per-framework state. No
  secrets, ever; config holds only references to credentials stored
  outside Stan.
- `adapters/` — contract surface re-exported from
  `core/adapter-contracts.mjs`: kinds, gated/connected status,
  provider and credential-reference declarations, shared error
  codes, and the idempotency contract. No live integrations, no
  database. An adapter translates; it never decides price,
  eligibility, or status.
- `scripts/` — the registry generator and the banned-name /
  core-purity scan.
- `generated/` — generated output, committed for review, never
  hand-edited.
- `tests/` — foundation tests, runnable with plain Node.
  `tests/fixtures/profile-2.mjs` is a validation fixture proving a
  second, different business fits profile config plus adapter
  declarations alone; it is not operating config and never ships in
  this codebase. Findings: `tests/fixtures/profile-2-findings.md`.

Plain `.mjs` with JSDoc types is deliberate: the modules run and
test with no build step, no new dependencies, and no `package.json`
change, and the site build does not pick them up until a slice
wires one in behind a config flag defaulting off.

## Source of truth

Framework definitions live in `core/frameworks.mjs`. Per-framework
maturity, applicability, owner, evidence date, acceptance test, and
live gate live in the profile config. `generated/registry.json` is
derived from those two sources by the generator; if it disagrees
with a source, the source wins and the registry is regenerated.
Tests fail when the committed registry is stale, so there is no
hand-maintained duplicate to drift.

Launch-critical entries are wired with one canonical owner, one
acceptance test, dated evidence, applicability, maturity, and a
live gate. Every other framework carries explicit profile state
(designed/post-launch, absent/parked-until-trigger, or
absent/blocked-by-rule) matching the plan rollup; no row silently
defaults to absent/post-launch. Maturity moves up only when its
acceptance test passes and dated evidence is recorded.

## Commands

```sh
node stan/scripts/generate-registry.mjs   # regenerate the registry
node stan/scripts/scan.mjs                # banned-name + core-purity scan
node --test stan/tests/stan.test.mjs      # foundation tests
node --test stan/tests/profile-2.test.mjs # profile 2 validation fixture
node --test stan/tests/generic-launch.test.mjs # generic launch systems
```

## Rules that bind every slice

- Registry thin and generated; nobody edits it by hand.
- Config, not hardcoding: tunable values live in profile config.
- No empty folders: a directory exists only when code exists.
- Banned source names never appear under `stan/`; the scan fails
  the build on a hit. Core purity is scanned the same way.
- One canonical owner and acceptance test per framework; repeated
  framework rows reference the canonical entry.
- Every record carries `profile_id`; no cross-profile reads.
- Preview only, behind the live firewall, until the owner says the
  whole online business is complete.
- Proposals are judged against the profile business context:
  development stage, paying customers, revenue, live surfaces,
  constraints, and capacity. Later-stage machinery ahead of its
  evidence is deferred, not built.
- Frontend proposals pass the visual gate or they do not ship:
  capture evidence plus layout, spacing, hierarchy, typography,
  color contrast, imagery, polish, and accessibility verdicts at
  phone, tablet, desktop, and wide sizes. Works-but-looks-worse,
  or right on one size and broken on another, is a failure.
