# Stan Phase 4 — Flagship / Starter system templates (preview only)

Preview-only pure logic: no database, network, payment, email, or site
imports, and nothing in the live site imports this. The system is built
now; owner content (exercises, cues, demos) arrives later through
seams. Nothing here invents exercises, cues, copy, prices, or proof,
and nothing is merged, live, or for sale.

## Decided shape encoded

- **Flagship**: lifelong push/pull/legs, 3 sessions/week on any 3 day
  offsets (offset 0 is the week-start date itself, not a weekday id;
  kinds assigned in offset order). Spacing within a week is a
  recommendation, never a rule: 1 rest day after push, 1 after pull,
  2 after legs. Week prescription itself is monotonic: a new week
  starts after every prior session and at least
  `schedule.minWeekStartGapDays` (7) after the prior week start, so
  weeks cannot go backwards, overlap, or compress 6 sessions into a
  shorter span. 30/60 duration toggle (same workout fitted to the
  day). First 4-week block is marked; its trial relationship stays
  gated (no terms here).
- **Starter**: 6 weeks, 18 sessions, 3/week, 30 minutes. Completion is
  the 18th full session logged; a partial session never counts.
  Baseline Day 1, retest Day 42 (start + 41 days).
- **Adaptation order** (reused onboarding concepts, no site/DB import):
  equipment first, level second, feedback third; feedback is bounded
  and can never undo the equipment fit. Options/implications are
  locked structural sets (only gym implies lesser equipment);
  parameters are bounded numeric shapes (level volumeScale in (0, 2],
  feedback delta within +/-`feedbackMaxVolumeDelta` <= 0.25; NaN and
  Infinity are impossible). Every unfitted slot names its seams,
  including `<slotId>.contentId` whenever content itself is owed (an
  equipment fit with no content is still unfitted, never a silent
  null). A session passed to adapt/fit is tied to that config's
  template exactly (synthetic fixture ids cannot run under operating
  config or vice versa), kind/session-number must agree, and fully
  prioritised slots must include a core slot.
- **Logging**: prescribed sessions only; extra sets never substitute
  for prescribed work; a session cannot bank toward another; recorded
  values and their first recorded date are never rewritten (later
  logs fill missing fields only and keep the original date, so a
  later log can never erase as-of completion — completion is
  therefore backdated to the first recorded log date; whether
  completer eligibility/pricing uses that backdated date is a
  decision owed before completer pricing, recorded in
  `DECISION_QUEUE` as `fill-missing-completion-date`). A set counts toward
  full only at reps >= `logging.minRepsPerFullSet` (>= 1): reps 0 is
  logged but never completes a set or a session; weight 0 is a logged
  value and counts. Events are idempotent by `eventId`
  (mutated replay is a no-op; a thrown call consumes nothing).
  Future-dated facts do not exist as-of an earlier date. Unknown is
  `null`, never a faked zero (e.g. full-rate at zero due sessions).
- **Fail-closed completeness**: any missing content seam makes the
  template not trainable and not sellable, with every seam named
  (`push.slot-1.contentId`, …). Every nested object is deep-validated
  with an exact field set (unknown/missing/symbol fields and array
  extra properties rejected everywhere, including
  `equipmentImplies.gym` and every clone-first entry point — config,
  options, inputs, sessions, history, price results, and log events
  are strict-cloned, so smuggled properties (including `__proto__`)
  are rejected, never silently dropped, with the offending path
  named, e.g. `config.programs.flagship.durationsMin`) and every
  gated status is
  locked to its open value, so no `DECISION_QUEUE` decision —
  completer, access, schedule, founder, claim, trial, placement, completion, copy,
  slot-count, default duration, price — can be decided by editing
  config. Content seams accept only registry-issued opaque ids
  (`reg:<kind>:<8-32 hex>`, or `fixture:<kind>:<hex>` for synthetic
  fixture), never authored/hyphenated names or text. `contentId`
  uniqueness spans every slot and every substitute in every program. Degenerate fills
  are rejected (empty substitutes, minutes/rest 0, price 0, authored
  currency). The engine deep-clones, revalidates, and deep-freezes
  config at creation; post-creation mutation has no effect.
- **Sellable** is true only when every gate is closed — content,
  price, copy, adaptation, measurement, access, founder/claim,
  slot-count, and the program's gated decisions — otherwise false
  with every blocker named in `sellableBlockers`
  (`contentPriceReady` reports content+price alone). Synthetic
  fixture config is never sellable, and synthetic labelling (and
  view-model titles) are derived from a single-read config snapshot
  (`configKind` tied to fixture ids, so a flipping getter cannot
  mislabel a fixture), never hardcoded per screen. Every screen
  snapshots its config once at entry and passes that frozen snapshot
  to every subcall, so a mutating `configKind`/`programs` getter
  cannot mix snapshots into a contradictory real/trainable screen.
  A logged `-0` weight is normalized to `+0`. Baseline/retest status
  is `ready` only when both protocol id and later cadence are filled.
- **Snapshot-once entries**: every exported direct entry strict-clones
  its object inputs exactly once at entry, before validating or using
  any of them, so each getter (including shared references, array
  elements, and array lengths) is read exactly once and a flipping
  getter can never mix two input states into a result neither state
  would produce alone. `validateTemplateConfig` clones once,
  deep-freezes the snapshot, validates the frozen snapshot, and
  returns that frozen snapshot (never the caller's live object; a
  first-read mixture such as a synthetic label over operating
  programs throws). `scheduleAssessment` strict-clones `dayOffsets`
  once before assessment (a valid list flipping to duplicates can
  never yield negative rest gaps). The same rule covers engine
  options, week options, adaptation/access inputs, sessions,
  history, price-resolver results, log events, the field-list
  utilities (`rejectUnknown`/`requireExactFields` snapshot and
  return the snapshot), and the fixture log-event helper;
  `programId` must be a plain string everywhere and is allowlisted
  to `flagship`/`starter` with own-property lookup at every entry
  (templates, engine, session paths, price resolver): inherited keys
  (`__proto__`, `constructor`, `toString`, `hasOwnProperty`) are
  uniformly RangeError `unknown program: <id>`, never a builtin
  leaking downstream. The same own-property/allowlist rule covers
  session kind, equipment, level, feedback, and slot ids
  (pattern/Map/Set-checked, never prototype-resolved), and
  missing-field checks are own-property, so an inherited name never
  counts as present.

## Proposed (labelled, not decided)

- Last-time display (G88 proposed): last weight/reps per set plus days
  ago, view-model labelled `proposed-g88`. Empty/all-null entries
  never mask earlier history; same-date ties break deterministically
  on canonical set content, independent of input order and of the
  caller's object key order.
- Slot counts (3 structural slots per session template) are
  placeholders owed confirmation; slot ids are movement-pattern
  structure only and name no exercise.

## Open / gated / owed seams

- Exercise content, cue, and demo ids; equipment needs; substitutes;
  core/optional priority; sets, reps, rest, minutes per slot.
- Prices: resolver seam only, null/gated; an undecided resolver cannot
  carry a price or currency, a decided price is positive with an
  ISO-style currency code. Content+price alone never makes sellable.
- Starter shape/placement (quiet beginner/refusal metadata only),
  completer eligibility and any completer price (completion produces a
  receipt granting nothing), founder eligibility, claim mechanics.
  Fill-missing completion is backdated to the first recorded log
  date; using that date for completer eligibility/pricing is a
  decision owed before completer pricing.
- Flagship opening duration (30 vs 60), first-block trial terms,
  ownership-vs-membership access basis (input seam; unknown stays
  unknown), measurement protocol id and later retest cadence,
  level/feedback adaptation parameters, all customer copy.

## Modules

- `config.mjs` — template registry/config plus `DECISION_QUEUE`.
- `templates.mjs` — strict validation, completeness, price resolver
  seam, week instantiation, schedule assessment, adaptation seams,
  duration fit, last-time view-model, baseline/Day 42 seam, access seam.
- `engine.mjs` — prescribed sessions + logging receipts
  (tracker-compatible prescription shape), Starter completion receipt,
  as-of evaluation.
- `fixture.mjs` — synthetic labelled fixture ids filling every seam so
  wiring is provable; not program content, never operating config.
- `view-model.mjs` — preview screens from receipts only (Flagship week,
  workout session with 30/60 + last-time seams, Starter
  progress/completion, gated content state).
- `preview/` — generated `index.html` (from view-models, no hand
  mirror) plus the 390/768/1280/1920 capture script.

## Run

```sh
node --test "stan/phase4-scale/flagship-starter/*.test.mjs"
node stan/phase4-scale/flagship-starter/preview/generate.mjs
node stan/phase4-scale/flagship-starter/preview/capture.mjs <output-dir>
node stan/scripts/scan.mjs
```

## Derived owner-lens audit (builder-side)

Derived owner-lens review, not a quote and not owner approval:
Round 1 findings fixed — founder/claim gate check treated a null
eligibility as decided (nullish-coalescing bug); sessions could be
logged before their prescribed date (banking ahead to fake Starter
completion); Starter Mon/Wed/Fri could never meet its own spacing
recommendation; adaptation parameter shapes were unvalidated;
Flagship weeks could prescribe out of order; the Starter preview
re-instantiated sessions instead of reading engine receipts.
Round 2: zero findings
within scope (fail-closed gates, no invented content/prices, open
decisions stay open, fixture clearly labelled, preview generated from
view-models). Maturity: preview-proven pure logic only.
