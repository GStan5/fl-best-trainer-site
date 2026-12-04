# Stan onboarding + adaptation + free-preview (pure logic + static preview)

Preview-only slice, development phase. No database, network, payment,
email, or site imports; nothing live imports this. Content later (Gavin
2026-12-04): exercise names/cues/demos, screening questions, level and
feedback parameters, prices, and customer copy are null seams or copy
keys with an owed status — nothing invented. Zero-contact throughout.

## Modules
- `config.mjs` — profile config + `DECISION_QUEUE`: every open/proposed
  item with a provisional default behind config (free-access shape OPEN,
  default taste + locked preview; medical screening package
  PROPOSED-not-adopted, flag-only; level/feedback parameters and the
  substitution catalog owed content; default duration 30; recommended
  days Mon/Wed/Fri). Validator rejects a full-program free shape in any
  position and any reordering of the adaptation pipeline.
- `onboarding.mjs` — step flow screening → equipment → level → schedule
  → duration. Screening gate seam: while proposed, it flags and asserts
  no clearance and blocks nothing; once adopted with authored questions,
  missing answers block and a flagged answer routes to the get-checked
  seam. Schedule: any 3 days valid (push/pull/legs in chosen order),
  spacing verdict recommended vs allowed-not-recommended, never a
  rejection. "No equipment" cannot combine with real options.
- `adaptation.mjs` — pipeline equipment first (substitution by available
  equipment, gym implies dumbbells/bands/none, seam when no substitute is
  known — never an invented movement), level second, feedback third
  (bounded delta, runs last so it cannot undo the equipment fit; both
  parameter sets are null seams until Gavin content lands). Duration
  toggle 30/60: core slots always kept (overflow flagged, never silently
  dropped), optional slots fill remaining minutes, order preserved.
  `lastTimeView`: per-set last weight/reps + days ago from caller history,
  seam when absent, future entries ignored.
- `free-preview.mjs` — decided taste (one full session per cycle,
  non-accumulating) + locked customization preview naming equipment /
  duration / level changes only. The preview schema has no sets, reps,
  loads, slots, or week fields to leak (test-pinned); free never receives
  the full program in any config shape. One next-step ask, price null
  (resolver-owned).
- `view-model.mjs` + `preview/index.html` — 7 static screens (Start,
  Equipment, Level, Days, Session, Taste, Fit preview), same palette as
  the PWA shell preview, selectable options/day picker/30-60 toggle,
  local state only. `preview/capture.mjs` — CDP emulation captures.

## Run the tests
```sh
node --test "stan/phase4-scale/onboarding-adaptation/*.test.mjs"
```
28/28 pass at build time (2026-12-04): config/decision queue, screening
seam both states, flow order, any-3-days spacing, pipeline order and
substitution seams, duration fit + core overflow, last-time, taste +
locked-preview leak pin, free/paid simulation journeys, and frontend
checks (seams, contrast ≥4.5:1, ≥56px targets, zero-contact, no
network/persistence, no dollar price).

## Visual gate (builder pass; checker is separate)
Captures: 7 screens × 390/768/1280/1920 = 28, plus 4 contact sheets, in
the goal `hidden_files/stan-onboarding-preview/`, inspected in pixels.

| Size | Layout | Hierarchy | Typography | Contrast | Imagery | Polish | Accessibility |
|---|---|---|---|---|---|---|---|
| 390 phone | Pass — single column, 2-col tabs, 4-col day grid, no overflow | Pass — step label + one primary action | Pass — 19px base, 34px H1 | Pass ≥4.5:1 (tested) | Seam — none invented | Pass | Pass — ≥56px targets, focus ring, aria-pressed |
| 768 tablet | Pass — wrapped tabs, 2-col options, 7-col days | Pass | Pass | Pass | Seam | Pass | Pass |
| 1280 desktop | Pass — sidebar nav, capped measure | Pass | Pass | Pass | Seam | Pass | Pass |
| 1920 wide | Pass — same 1200px measure centred | Pass | Pass — 20px base | Pass | Seam | Pass | Pass |

## Derived owner-lens audit-fix loop (within scope)
- Round 1 findings, all fixed and re-captured: (1) phone day-picker
  overflowed the card (Sun clipped) — 4-col grid on phone, 7-col from
  tablet, `minmax(0,1fr)`; (2) recommended days tagged "best" — unclear
  and claim-like — now a dot with a legend and aria-label; (3) tab labels
  wrapped to two lines pushing content down — shortened to one word;
  (4) "No equipment" could combine with dumbbells/bands — exclusive in
  preview and normalized in logic, regression-tested; (5) Continue stayed
  enabled with invalid picks — disabled until equipment chosen / exactly
  3 days picked.
- Round 2: zero findings within scope. Phone tab nav still takes 4 rows;
  that is preview navigation (same accepted pattern as the PWA shell
  preview), not product UI — the product flow is the step screens.

## Gaps / seams owed
- Decisions open: free-access shape (locked preview is the Grim/owner-lens
  derived recommendation, not tapped), medical screening package
  (proposed, not adopted — gate flags only), default duration,
  recommended days.
- Content owed: screening questions/flag rules, exercise catalog +
  substitution table, level/feedback parameters, taste session content,
  all customer copy, prices (resolver slice).
- Not in scope: persistence, accounts, entitlement enforcement, wiring
  into trial/tracker/PWA surfaces, real-device check. Maturity:
  preview-proven pure logic + static screens; nothing live, not merged.
