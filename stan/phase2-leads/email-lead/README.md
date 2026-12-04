# Stan — Email/contact arbitration + lead-magnet registry (pure-logic simulation)

Preview/docs only, development phase. Isolated pure logic under
`stan/phase2-leads/email-lead/`: no database, network, email, or site
imports, and nothing in the live site imports it. It decides and
simulates; it never sends. Content/copy is a later seam — this slice
carries opaque refs only (`copyRef` / `assetRef` / `hrefRef`), no email
words, headline words, or prices, so approved words cannot change here.
Every tunable (priorities, caps, cooldowns, guards, samples, magnet
inventory) lives in `config.mjs`; a change is a config change.

Sources read before coding (goal files): `lead-magnet-system-plan-DRAFT.md`,
`lead-magnet-system-design-DRAFT.md`, `newsletter-system-design.md`,
`plan-update-emails-design-DRAFT.md`, `winback-sequence.md`,
`post-purchase-sequence.md`, `stan-system-plan.md`, `stan-build-log.md`
tail. Catalog context: 0/12 side plans shipped, 4/12 drafted — content
later, not a blocker for this system slice.

## Modules

- `config.mjs` — all tunables plus `decisionStatus` labelling every rule
  decided / built-documented / recommendation / draft / owed, and
  `validateEmailLeadConfig` (fails loud on test-order changes, marketing
  kinds escaping the send gate, duplicate priority ranks, copy/price
  fields in the registry, unknown statuses).
- `arbitration.mjs` — `arbitrate(config, {now, queue, persons, history,
  allowlistPersonIds})` and the zero-contact `validateCta` seam.
- `registry.mjs` — `listMagnets`, `validateMagnetRegistration`,
  `fourNumbers`, `scorePieces` (seven pieces), `nextVariationTest`,
  `validateVariationTest`, `judgeVariationTest`, `rotationPlan`,
  `monthlyReview`.
- `simulation.mjs` — in-memory idempotent events wrapping both:
  `upsertPerson`, `enqueue`, `runArbitration`, `recordMagnetEvent`,
  `fourNumbersFor`, `snapshot`.
- `validation.mjs` — strict-input helpers (unknown keys rejected, so no
  copy, price, or priority override can be smuggled past config).

## Arbitration rules

Every queued item gets exactly one decision with `reasonCode` +
`reasons`: `send`, `defer` (held, not dropped, `earliestAt` when known),
or terminal `skip`. Gate precedence: expiry → suppression →
unsubscribe/consent → send gate → copy approval + zero-contact CTA →
deliverability gate → eligibility (bought / ownership / update-live) →
duplicate → due → sunset → plan-update guard → caps/cooldown →
collision priority (rank, then dueAt, then id; deterministic).

Decided / documented, encoded as-is:

- Zero customer contact: exactly one CTA resolving to a link; reply /
  book-call / phone descriptors defer as invalid.
- Marketing send gate ON: non-allowlisted marketing is a terminal
  blackout skip (`skipped-not-allowlisted`), never deferred; the
  transactional guide delivery is exempt. The real allowlist is NOT
  duplicated here — the caller supplies allowlisted person ids, and a
  blank (null) allowlist gates instead of assuming.
- Unsubscribe stops marketing terminally; a requested transactional
  delivery still goes (delivery consent required). Suppression blocks
  everything, including delivery. Blank consent/suppression/unsubscribe
  facts defer gated — never assumed.
- Bought-skips where documented: sequence pitch step skipped for anyone
  who bought anything, with `advanceTo` the non-pitch check-in (buyers
  still get the check-in); post-purchase nudge skipped for buyers past
  its target; weekly never skipped for buying (per-recipient deal).
  Blank bought state gates a pitch instead of risking a down-ladder pitch.
- Sunset: 90 silent days defers sequence/weekly to the winback path;
  winback itself still goes; in simulation the final winback step
  suppresses the person (`winback-exhausted`, a state, never a delete).
- Plan-update: owners only, only after the update is live; held (not
  dropped) inside the frequency guard.
- No duplicate send: history dedupe and queued dedupe both skip;
  simulation event replay (even mutated) is a no-op returning the
  original outcome; a thrown call consumes nothing.
- Deferred is not dropped: deferrals stay queued in simulation and send
  on a later run; only expiry, suppression, unsubscribe/consent-denied,
  send-gate blackout, bought-skip, not-owner, and duplicates are terminal.

Recommendations, NOT Gavin decisions (config defaults so the simulation
can run; labelled `recommendation-not-decided`):

- Collision priority: transactional-delivery > plan-update >
  post-purchase > sequence > weekly > winback.
- Caps/cooldown: max 1 marketing per rolling day, 20h cooldown, max 3
  marketing per rolling 7 days; transactional exempt and not counted.
- Plan-update guard 28 days per person per plan (from the plan-update
  design DRAFT, verdict REVIEW — `draft-design-review-not-decided`).

Open / gated, shipped blank:

- Deliverability readiness is deferred: `deliverabilityGate.status` is
  `null` (blank/blocked), so marketing defers
  `deliverability-gate-blank-gated` under the shipped config; tests that
  exercise marketing sends use a labelled caller-asserted `"verified"`
  branch config. Transactional delivery is exempt, matching the live
  guide delivery. No SPF/DKIM/DMARC/Resend state is asserted here.

## Lead-magnet registry rules

Decided inventory: free 7-day guide **live only**; 4-week Flagship trial
**adopted, not live**, entry after the eager-buyer window (window first,
then trial if no buy); test magnet **kept as #3**, after the trial is
measured, capture point owed (null). Registration validation refuses a
new magnet until existing ones are measured (caller-asserted fact, blank
gates) and refuses live-status claims in this preview slice.

- Each magnet: delivery method + headline/image/sub-headline variation
  slots (refs null = content seam) + canonical source value owed (null).
- Four numbers per magnet: opt-ins, email engagement (clicks primary,
  opens approximate), lead→buyer rate (**deciding metric**), subscriber
  state. Blank inputs stay null, never fake zeros; a measured zero-lead
  rate is null, not 0%.
- Seven pieces: offer, page, form, email, delivery, follow-up,
  conversion-path. Form-start and delivery-open tracking are owed, so
  those metrics arrive blank. Weakest piece is rankable only against
  per-piece benchmarks (rates are not comparable across funnel stages);
  benchmarks are all null/owed, so weakest-piece judgement is gated
  until a caller supplies benchmarks in config.
- Variation testing: decided order headline > image > sub-headline,
  single-dot (exactly one dimension per test), minimum sample ~100
  leads per variation before judging, winner by lead→buyer rate only
  (opt-in/page-conversion movement is directional and never crowns).
- Rotation: by test, not preference; mechanism owed (`null`), so the
  shipped plan returns a gated null assignment. Only live magnets are
  rotation-eligible (today: the guide alone). A caller may simulate a
  `test-split` mechanism with basis-point shares summing to the config
  total; non-live magnets cannot receive share.
- Monthly review: ranks judgeable magnets by lead→buyer rate, names the
  weakest piece where benchmarks allow, action keep / improve-weakest /
  no-judgement. Cut threshold is owed (null), so nothing is ever cut on
  rank alone. Identifying a front-door winner is not assigning it:
  assignment stays gated while the rotation mechanism is owed, and a
  not-live magnet winning simulated numbers changes no live status.

## Run the tests

```sh
node --test "stan/phase2-leads/email-lead/*.test.mjs"
```

60/60 pass at build time (2026-12-04), syntax-checked with
`node --check` per file. Coverage includes hard gates, send-gate
blackout vs blank allowlist, zero-contact CTA rejection, deliverability
blank/blocked, bought-skips, plan-update ownership/live/guard,
duplicates, expiry trumping gated deferral, sunset, collisions, caps,
strict-input smuggling rejection, config tampering, magnet inventory,
four numbers blank-vs-zero, seven pieces, weakest-piece gating,
single-dot and variation judging, rotation gating, monthly review,
simulation replay/mutated-replay, deferred-then-sent, winback
suppression end-state, and the magnet ledger.

Derived owner-lens owner-lens audit-fix pass (builder's own; checker ≠ builder
verification is separate, by the coordinator): found and fixed
duplicate-queued reason masking, expiry deferring forever behind blank
gates, cap `earliestAt` indexing, future/cross-person history facts,
plan-update history without subject bypassing the guard, unregistered
variation ids mutating the ledger before validation, and unknown-magnet
keys silently ignored in monthly review.

## Not in scope / still owed (checker gaps)

Persistence, real sending, provider/deliverability setup, rendering, and
all copy/content. Owed or open, gated/null here, not decided in this
slice: collision priorities and caps/cooldowns (recommendations above),
plan-update guard confirmation, deliverability verification, rotation
mechanism, piece benchmarks, cut threshold, form-start and
delivery-open tracking, canonical `leads.source` values, variation
tagging storage, test-magnet capture point and journey, trial journey
and completer-price treatment, guide test, click-cancels-suppression
wiring after winback (copy must not promise it), weekly item expiry
policy (callers should set `expiresAt` so a sunset-deferred weekly does
not send stale), and any live-status change for trial/test magnets.
Maturity: preview-proven pure logic only — not built into product
surfaces, not operating, nothing live, no sends, no spend.
