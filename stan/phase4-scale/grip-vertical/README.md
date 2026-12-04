# Stan Phase 4 — Grip side-plan vertical (preview wiring)

One launch-required side plan wired end to end in preview: catalog row
-> shelf view-model -> side-plan match/recommendation -> offer-grid
price seam -> checkout/webhook ownership -> onboarding screening seam
-> baseline protocol -> counted-weeks engine -> retest comparison ->
claim seam + premium completion credit + Written Fix queue -> email
arbitration -> proof report. Receipts pass stage to stage; no stage
re-derives another stage's facts. Pure logic: no database, network,
payment, email, or site imports; nothing live imports it; nothing
sends, charges, or persists.

## Honesty split

- **Real path** (catalog row as supplied): grip is designed maturity,
  name null, content/legal/price gates named, not sellable. Match
  returns no-ready-match without consulting the resolver, the offer
  grid carries no side-plan price row (price null seam), checkout is
  gated and a payment attempt grants nothing, no baseline can start.
- **Fixture path**: a labelled synthetic clone flips the gates (fixture
  content id, fixture name, fixture price from the resolver input) to
  prove the happy-path wiring. Every stage receipt and preview screen
  is labelled synthetic. Fixture output is never real content, price,
  or proof.

## Modules

- `config.mjs` — config built from the catalog row (shape, test,
  finish values read from data, consistency-checked, fail closed).
  Prose/recommendation values (48-hour retest gap, 7-day extension,
  void window, claim mechanics `open_not_decided`, stacking and
  price-paid recommendation seams) are labelled config data.
- `grip.mjs` — on-ramp engine. Baseline validity (boundary day
  postpones, never zero; both hands at cap re-baselines heavier next
  day; trial load band with capped adjustments; narrow void rule),
  frequency lock, counted weeks (different days, no banking, missed
  blocks, one pause extending the deadline day-for-day, window
  expiry), finish on the completing block's last day, retest window
  (opens finish date, 48 hours after last session, deadline plus one
  symptom extension, lost-object substitution rules, partial retest
  indeterminate), claim window, and derived award intents. Comparison
  is the tracker-retest slice's any-one-variable rule via an adapter.
  Every well-formed event is idempotent by eventId; mutated replays
  return the original receipt.
- `vertical.mjs` — stage wiring plus award materialization into the
  money-spine credit ledger and the support Written Fix queue with
  deterministic ids (replay-safe). Credit only, never cash; premium
  completion + guarantee return the price paid once in total under the
  labelled stacking recommendation; free grant ($0) earns no credit
  and still earns the Written Fix; unknown price paid stays null.
- `view-model.mjs` + `preview/` — five screens generated from receipts
  (real gated detail, fixture baseline, counted-weeks progress,
  retest improved, retest nothing-improved with encouragement seam and
  claim seam). Content areas render as labelled seams.

Interpretation recorded: the window deadline is the last permissible
day (baseline + calendar-window days + pause days, inclusive), so
baseline-to-finish never exceeds the configured weeks plus pause. A
trial hold between the too-heavy floor and the load band is a
legitimate easy start; the band guides load choice and the ceiling
guard catches a too-light load.

## Run

```sh
SIDE_PLAN_CATALOG=<catalog.json> node --test stan/phase4-scale/grip-vertical/grip-vertical.test.mjs
node stan/phase4-scale/grip-vertical/preview/generate.mjs <catalog.json>
node stan/phase4-scale/grip-vertical/preview/capture.mjs <out-dir> <abs path to preview/index.html>
```

29/29 pass with the real catalog at build time (2026-12-04), including
gated-real checkout refusal, fixture replay duplicates, same-day and
banking rules, pause expiry/abuse, retest early/late/partial,
improved-denies-guarantee, flat-pays-once, stacking seam, free-grant
zero case, and boundary postpone never zero. Preview captures at
390/768/1280/1920 pixel-inspected; contrast ratios all above 4.5:1
(muted on card 10.24, seam ink on seam background 6.86, navy on amber
7.93). A 768px grid-overflow defect found in capture was fixed
(min-width and breakpoint) and recaptured.

## Derived owner-lens audit-fix (derived, not a quote)

Round 1 findings, fixed: completion-credit tier was a logic literal
(now config data overridden from the match config receipt); match
readiness derived from the shelf receipt instead of the mode flag;
fixture currency is a resolver input, not a logic constant; email
arbitration time derives from the as-of receipt; tracker proof
defaults come from the tracker config; fixture checkout cannot open
on a null price; frequency-1 path and fixture free-plan claim gate
now tested. Round 2 re-audit: zero findings within this slice's stated
boundaries. This is builder-side only; a separate checker audits next
and perfect is not claimed.

## Seams remaining / maturity

Content (moves, cues, demos, entry bands, load steps), customer name
and shelf copy, encouragement copy and honest examples, legal review,
real price in the offer resolver, guarantee-test decision, claim
mechanics decision, stacking and price-paid confirmation, free-plan
scope, screening package adoption, persistence and account UI.
Catalog remains 0 shipped; maturity is preview-proven wiring only,
not operating, nothing live, nothing sellable.
