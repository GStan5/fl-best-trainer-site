# Stan Phase 4 — Flagship / Starter system templates (preview only)

Preview-only pure logic: no database, network, payment, email, or site
imports, and nothing in the live site imports this. The system is built
now; owner content (exercises, cues, demos) arrives later through
seams. Nothing here invents exercises, cues, copy, prices, or proof,
and nothing is merged, live, or for sale.

## Decided shape encoded

- **Flagship**: lifelong push/pull/legs, 3 sessions/week on any 3 days
  (kinds assigned in chosen-day order). Spacing is a recommendation,
  never a rule: 1 rest day after push, 1 after pull, 2 after legs.
  30/60 duration toggle (same workout fitted to the day). First 4-week
  block is marked; its trial relationship stays gated (no terms here).
- **Starter**: 6 weeks, 18 sessions, 3/week, 30 minutes. Completion is
  the 18th full session logged; a partial session never counts.
  Baseline Day 1, retest Day 42 (start + 41 days).
- **Adaptation order** (reused onboarding concepts, no site/DB import):
  equipment first, level second, feedback third; feedback is bounded
  and can never undo the equipment fit.
- **Logging**: prescribed sessions only; extra sets never substitute
  for prescribed work; a session cannot bank toward another; recorded
  values are never rewritten (later logs fill missing fields only);
  weight 0 is a logged value. Events are idempotent by `eventId`
  (mutated replay is a no-op; a thrown call consumes nothing).
  Future-dated facts do not exist as-of an earlier date. Unknown is
  `null`, never a faked zero (e.g. full-rate at zero due sessions).
- **Fail-closed completeness**: any missing content seam makes the
  template not trainable and not sellable, with every seam named
  (`push.slot-1.contentId`, …). Unknown fields anywhere are rejected,
  so invented exercise names, cue text, copy, or prices cannot enter
  a template. Content seams accept ids only, never authored text.

## Proposed (labelled, not decided)

- Last-time display (G88 proposed): last weight/reps per set plus days
  ago, view-model labelled `proposed-g88`.
- Slot counts (3 structural slots per session template) are
  placeholders owed confirmation; slot ids are movement-pattern
  structure only and name no exercise.

## Open / gated / owed seams

- Exercise content, cue, and demo ids; equipment needs; substitutes;
  core/optional priority; sets, reps, rest, minutes per slot.
- Prices: resolver seam only, null/gated; an undecided resolver cannot
  carry a price. Sellable requires complete content **and** a decided
  resolver price.
- Starter shape/placement (quiet beginner/refusal metadata only),
  completer eligibility and any completer price (completion produces a
  receipt granting nothing), founder eligibility, claim mechanics.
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
