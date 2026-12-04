# Stan Phase 4 — Tracker / retest (pure-logic simulation)

Preview-only implementation of the membership tracker and retest framework
as far as it can go without a database or anything live. Isolated pure
logic: no database, network, payment, email, or site imports, and nothing
in the live site imports it. Every tunable lives in `config.mjs` (profile
data); prices and eligibility arrive via a resolver input only — this
module stores no prices and decides no claim.

Decided shape encoded: a complete week is every prescribed workout fully
logged (every prescribed set with reps AND weight) plus the configured
weigh-in count that week (weigh-in gate DECIDED 2026-11-30); retest
comparison is any-one-variable-improves, and "nothing improved" is
asserted only when every variable was measured and none improved
(DECIDED 2026-11-30); baseline and retest use the same test protocol.

## Modules

- `config.mjs` — profile config: three abilities (unit, direction,
  bounds, improvement epsilon), test protocol id, week length, weigh-ins
  per week, guarantee required complete weeks, tenure qualifying weeks,
  proof-report sample rules. Aggregate proof bar is `null` (none decided,
  never invented).
- `tracker.mjs` — state machine: baseline recorded exactly once and only
  before training starts; week prescriptions (session ids globally
  unique, locked once logging starts, empty prescription rejected so a
  week is never vacuously complete); session/set logging (partial sets
  with missing reps or weight, weight 0 counts as logged, extra
  exercises/sets recorded but never substitute for prescribed work,
  recorded values never rewritten — `completeSet` fills missing fields
  only); weigh-ins assigned to weeks by date; complete-week determination
  with named reasons; cumulative complete-week counting (weeks bank, an
  incomplete week never subtracts). Every mutating call is idempotent by
  globally unique `eventId` (mutated/cross-method replay is a no-op; a
  thrown call consumes nothing). Dates are caller-asserted; no clock.
- `retest.mjs` — retest comparison (`improved` / `nothing_improved` /
  `indeterminate` for a partial retest with no observed improvement /
  `no_retest` / `no_baseline`; duplicate `retestId` rejected so an
  outcome cannot be flipped) and guarantee/tenure input derivation:
  complete weeks, work bar met, nothing-improved flag (true/false/null),
  retest timing flagged against work-bar completion, tenure blocks earned
  by weeks and remainder, resolver eligibility/price echoed verbatim
  (null when unsupplied). `guarantee.decision` is always `null` and
  `claimMechanics` stays `"open_not_decided"` — claim mechanics are not
  decided here.
- `proof-report.mjs` — view-models with level / rate / single-dot
  discipline: per-ability level, prior level, change from baseline, rate
  per week (one dot = level only, never a rate; same-day dots = blank
  rate); session completion rate with a named denominator (blank, never
  faked zero, at zero prescribed); weigh-in series; complete weeks with
  work-bar and next-tenure-block progress; last logged sets per exercise
  with days ago; the nothing-improved screen structure (encouragement +
  continue copy keys, owed, claim tap present). As-of semantics: facts
  dated after `asOfDateIso` do not exist in the report. Aggregate proof
  report: improved rate level, prior level, change in percentage points
  only when both windows meet the configured minimum sample, otherwise
  `single_dot_hypothesis`; indeterminate outcomes counted and excluded
  from the denominator.
- `simulation.mjs` — in-memory adapter wiring it into member journeys
  (`runJourney` over typed events; whole-journey replay is a no-op;
  receipts carry copies so callers cannot mutate held state). The
  resolver may be a function of `memberId` or a plain object.

## Run the tests

```sh
node --test "stan/phase4-scale/tracker-retest/*.test.mjs"
```

39/39 pass at build time (2026-12-04), including whole-journey replay
idempotency, mutated/cross-method replay, partial-retest indeterminacy,
and checker-pass regressions (baseline after training, receipt state
leak, out-of-order set dates, aggregate prior-window single dot, as-of
future facts, out-of-range week, retest timing flag).

## Not in scope / still owed

Persistence (tracker/retest tables), account UI and rendering (so no
visual gate was run — there is no frontend in this slice; view-models are
structured for it), checkout/email wiring, and all customer copy
(encouragement/continue examples owed, honest, never invented). Decisions
open: guarantee claim mechanics (one-tap proposed), work-bar looseness,
first-window baseline rule, retest claim window (timing is flagged, not
decided), log-correction mechanics beyond completing a partial set,
anti-backdating policy for caller-asserted dates, per-plan tests/finish
rules beyond this profile's config. Maturity: preview-proven pure logic
only — not built into product surfaces, not operating, nothing live.
