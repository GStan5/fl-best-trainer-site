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
  Prose/recommendation values (48-hour retest gap with basis
  `last-counted-session` and the mixed-timestamp presence rule
  below, 7-day extension, pause declaration grace
  0 days, void window, claim mechanics `open_not_decided`, stacking
  and price-paid recommendation seams) are labelled config data.
  The vertical freezes the config after its tier override.
- `grip.mjs` — on-ramp engine. Baseline validity (boundary day
  postpones, never zero; both hands at cap re-baselines heavier next
  day; trial load band with engine-counted capped adjustments — a
  caller self-report is never trusted; narrow void rule; the
  load-adjustment same-day exemption is same-date only, backdated
  baselines are rejected), frequency lock, counted weeks (different
  days, no banking, missed blocks, one pause extending the deadline
  day-for-day, window expiry), finish on the completing block's last
  day, retest window (opens finish date, 48 hours after the last
  counted session per catalog wording — later routine sessions do
  not restart the gap, training the same day still invalidates —
  deadline plus one symptom extension, lost-object substitution
  rules, partial retest indeterminate), claim window, and derived
  award intents. Comparison is the tracker-retest slice's
  any-one-variable rule via an adapter. Every well-formed event is
  idempotent by eventId; mutated replays return the original
  receipt. Ordering-artifact rejections (session/pause before a
  baseline, retest/claim before its prerequisite) do not consume
  the eventId, so replaying after the prerequisite lands processes
  the event fresh. An event `atIso` must be a UTC timestamp ending
  in `Z` whose UTC calendar date equals the event date; offset
  timestamps (including `+00:00`), timezone-less timestamps, and
  rollover times (`T24:00`) are malformed (throw, consume nothing),
  so a caller/persistence adapter converts to UTC `Z` first and
  stored timestamps stay canonical. The 48-hour rule therefore
  cannot be bypassed by pairing an early date with a late timestamp
  or by hiding the real instant behind an offset (same-day
  last-session selection compares parsed instants, never strings).
  The gap check is
  exact when both the last counted session and the retest carry an
  `atIso`, date-resolution (two calendar days) when neither does,
  and conservative when exactly one does: mixed presence requires
  three calendar days, because the unknown time of day could
  otherwise shrink the real gap below 48 hours (a date-only counted
  session on the last counted date likewise makes that day's
  last-session time unknown). A boundary-symptom retest attempt is
  judged for finish/window ordering first — pre-finish it is a
  transient ordering artifact that does not consume the eventId,
  after the window closes it is too-late, and it postpones only
  inside the valid retest window. Evaluations are
  as-of: facts dated after the as-of date (sessions, baseline,
  pause declaration, retest, claim) do not exist yet in that
  evaluation's progress, finish, or awards. A pause must be
  declared inside the window, overlap the window, start no earlier
  than its declaration minus the configured grace, and not be
  declared after it ends: no wholly-future pause extending the
  deadline from outside the window, no retroactive resurrection of
  an expired window.
- `vertical.mjs` — stage wiring plus award materialization into the
  money-spine credit ledger and the support Written Fix queue with
  deterministic ids (replay-safe). Materialization re-derives awards
  from state + config as of the supplied evaluation's as-of date;
  caller-supplied award amounts are never trusted, so a forged
  evaluation mints nothing beyond the derived intents. Credit only,
  never cash; premium completion + guarantee return the price paid
  once in total under the labelled stacking recommendation.
  Aggregate proof level is blank (null) below the minimum sample.
  Free grant ($0) earns no credit and still earns the Written Fix,
  and unknown price paid stays null — both proven at engine/award
  level only; a checkout-level free grant is not wired and is not
  claimed as vertical-level proof.
- `view-model.mjs` + `preview/` — five screens generated from receipts
  (real gated detail, fixture baseline, counted-weeks progress,
  retest improved, retest nothing-improved with encouragement seam and
  claim seam). Guarantee/credit/Written Fix lines are formatted from
  the award receipts; proof is labelled by variable id with blank
  rates guarded. Content areas render as labelled seams.

Deadline definition, recorded exactly: the window deadline is
inclusive — baseline (Day 1) is day 1 of the calendar window, so the
last permissible day is baseline + window days - 1 + pause days
(for the catalog values: baseline + 69 days + pause days, a 70-day
window including Day 1). The catalog prose says "deadline = Day 1 +
70 days + pause days (max 14 weeks)", which read literally as
baseline + 70 would be one day longer (71 days including Day 1).
The engine does not silently change the terms either way: the
inclusive definition above is what is built and tested, and a
catalog prose correction/confirmation is owed before any printed
terms rely on it. A trial hold between the too-heavy floor and the
load band is a legitimate easy start; the band guides load choice
and the ceiling guard catches a too-light load.

## Run

```sh
SIDE_PLAN_CATALOG=<catalog.json> node --test stan/phase4-scale/grip-vertical/grip-vertical.test.mjs
node stan/phase4-scale/grip-vertical/preview/generate.mjs <catalog.json>
node stan/phase4-scale/grip-vertical/preview/capture.mjs <out-dir> <abs path to preview/index.html>
```

44/44 pass with the real catalog (2026-12-04 offset-atIso P3 pass;
43/43 standalone synthetic), including gated-real checkout refusal,
fixture replay duplicates, same-day and banking rules, pause
expiry/abuse, retest early/late/partial, improved-denies-guarantee,
flat-pays-once, stacking seam, free-grant zero case, boundary
postpone never zero, and checker-fix regressions: forged evaluation
mints nothing beyond derived awards, future-dated sessions/facts do
not count as of today, pause overlap/no-retroactivity, engine-counted
trial adjustments, atIso/date consistency with exact 48-hour gap
from the last counted session, backdated baseline rejection, frozen
config, ordering-artifact eventIds not consumed, inclusive deadline,
receipt-derived view-model lines with blank aggregate level, and the
two residual checker P3s: mixed-timestamp 48-hour fallback
conservative in both mirrors (valid three-day mixed case records;
both-timestamp 47h59 still rejects, date-only two-day rule
unchanged) and boundary-symptom retest ordering (pre-finish
transient and unconsumed, after-close too-late, inside-window
postpone), plus the offset-atIso P3: offset/timezone-less/rollover
timestamps are malformed and consume nothing under the UTC `Z`
contract (both checker manifestations regression-pinned; valid
`Z` paths unchanged — 47h59 rejects, 48h00 records, mixed
three-day records, neither-timestamp two-day records).
Preview captures at 390/768/1280/1920 pixel-inspected; contrast
ratios all above 4.5:1 (muted on card 10.24, seam ink on seam
background 6.86, navy on amber 7.93).

## Derived owner-lens audit-fix (derived, not a quote)

Builder Round 1 findings, fixed: completion-credit tier was a logic
literal (now config data overridden from the match config receipt);
match readiness derived from the shelf receipt instead of the mode
flag; fixture currency is a resolver input, not a logic constant;
email arbitration time derives from the as-of receipt; tracker proof
defaults come from the tracker config; fixture checkout cannot open
on a null price; frequency-1 path and fixture free-plan claim gate
tested. A separate checker then audited and found 6 P2 + P3
findings (forged-evaluation credit, future-dated sessions counting
early, pause detached from its period, self-reported trial
adjustments, 48-hour bypass via inconsistent timestamps, backdated
baseline exemption, plus config freeze, ordering-artifact eventId
consumption, 48-hour basis, view-model receipt derivation, deadline
prose drift, free-grant proof level, aggregate blanking, and visual
token-wrap/orphan/label issues). The fix pass addressed each with
regression tests and builder-side adversarial probes; a separate
checker re-audits after the fix pass. Perfect is not claimed. The
re-audit left two residual P3s — the mixed-timestamp 48-hour
fallback accepting a possibly-shorter gap, and a boundary-symptom
retest attempt bypassing finish/window ordering — both fixed with
regression tests in the residual-P3 pass; a separate checker
re-audits after that pass too. Perfect is still not claimed. That
re-audit left one further P3 — offset `atIso` values accepted while
the logic assumed the written date/time was UTC — fixed by the UTC
`Z`-only contract above with regression tests; a separate checker
re-audits after this pass too. Perfect is still not claimed.

## Seams remaining / maturity

Content (moves, cues, demos, entry bands, load steps), customer name
and shelf copy, encouragement copy and honest examples, legal review,
real price in the offer resolver, guarantee-test decision, claim
mechanics decision, stacking and price-paid confirmation, free-plan
scope, screening package adoption, persistence and account UI,
catalog deadline-prose correction/confirmation, checkout-level free
grant (engine-level only today). Catalog remains 0 shipped;
maturity is preview-proven wiring only, not operating, nothing
live, nothing sellable.
