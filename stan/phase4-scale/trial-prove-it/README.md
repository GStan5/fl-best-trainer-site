# Stan Phase 4 — Trial prove-it + Keep Your Plan (pure-logic simulation)

Preview-only implementation of the adopted 4-week Flagship trial + prove-it
flow (G73/G74) and Trial Value Proof / Keep Your Plan (G87), as far as it
can go without a database or anything live. Isolated pure logic: no
database, network, payment, email, or site imports, and nothing in the live
site imports it. Prices and eligibility arrive via an offer-resolver input
(this module never stores its own prices); customer copy is copy keys with
an owed status, never authored copy; thresholds and catalogs are config.

Design sources: `flagship-free-trial-and-prove-it-flow-proposal-DRAFT.md`,
`trial-value-proof-system-design-DRAFT.md`, `stan-system-plan.md` (goal
files). Canonical owner here is Phase 4 (Stage 0 validation / proof /
onboarding); the slice crosses Phase 2 (trial magnet) and Phase 3 (trial
terms) without duplicating their work.

## Modules

- `config.mjs` — profile config (4 weeks, 3 sessions/week, retest Day 42,
  moment windows, suppression/sample rules) plus problem, value-item,
  moment, and objection registries. Ability concern thresholds are `null`
  (content owed): the assessment asserts nothing for an ability until real
  thresholds are authored. Value items carry decided/deliverable status so
  gating is data, not a code branch.
- `prove-it.mjs` — baseline assessment (both problem kinds: revealed by
  the test, worst first, and already known; each mapped to its fix via the
  registry; missing copy/thresholds flagged, never fabricated) and Day 42
  retest comparison (any-one-improves; nothing-improved requires the
  encouragement screen and keeps the claim tap visible).
- `trial-state.mjs` — state machine: guide → eager-buyer window → trial
  sequence guard, screening gate, 12 scheduled sessions, access through
  Day 28 then expiry, Day 29–35 post-expiry window, proof taps (session
  done + weekly felt check only; tracker fields rejected; no complete-week
  credit), conversion preserving baseline/schedule/proof/retest (no
  restart), event-id idempotency.
- `keep-your-plan.mjs` — quiet panel from Day 1, one value card at natural
  moments (never during a workout, prominent asks once each at baseline /
  midpoint / final week / last 3 days / expiry, dismissal suppression),
  gated value stack (only decided + deliverable + eligible items; no stack
  total from invented values), expiry choice screen (no $147 block option;
  guarantee conditions with proof-tap evidence and claim mechanics marked
  open), objection answers (open-rule answers gated, zero-contact).
  Trial completer pricing is OPEN: with the resolver reporting it undecided,
  no completer price or claim is produced; both decided branches work.
- `measurement.mjs` — rates with named denominators, blank never faked
  zero, minimum-sample / single-dot rule, conversion timing buckets,
  variant comparison with harm signals and no causal claim without a
  holdout design.
- `simulation.mjs` — in-memory journey adapter wiring it together: offer,
  start, baseline, workouts, felt checks, moments, panel, convert/expire,
  final Day 42 retest, measurement summary.

## Run the tests

```sh
node --test "stan/phase4-scale/trial-prove-it/*.test.mjs"
```

32/32 pass at build time (2026-12-04), including early-buy, expiry +
Starter downsell, do-nothing + flat-retest journeys and checker-pass
regressions (prominent moments firing once, weekly moment windows, felt
proof surfacing, final retest comparison).

## Not in scope / still owed

Persistence and the proposed `trial_instances` / `trial_proof_events` /
`trial_value_events` records, account/screening UI, checkout wiring, email
mirrors and contact arbitration, and all rendering (so no visual gate was
run — there is no frontend in this slice; view-models are structured for
it). Content owed: explanation/mapping copy, value/objection copy, ability
thresholds, felt-check items, Flagship session content. Decisions open:
trial completer pricing, proof taps as guarantee evidence, founder
eligibility, package composition, claim mechanics, trial card terms,
direct trial entry. Maturity: preview-proven pure logic only — not built
into product surfaces, not operating, nothing live.
