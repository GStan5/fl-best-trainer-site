# Stan Phase 4 — Side-plan shelf (preview wiring)

Preview-only wiring from the draft side-plan catalog (12 rows drafted,
0 shipped, 2026-12-04) to shelf view-models. Pure logic: no database,
network, payment, email, or site imports; nothing live imports it.

- Catalog is caller-supplied data; this module stores no plans, copy, or
  prices (`price: null` — the offer resolver owns prices).
- Fail closed: designed maturity, blocked-by-rule, parked, missing
  customer name, missing test variables, or any open item means not
  sellable, with gate reasons named. Customer shelf contains sellable
  plans only, so designed/blocked plans never leak to customers.
- Overlap groups are config data (reaching: flexibility/overhead-reach/
  pick-up-floor; transfers: sit-stand/car-bed; walking-energy:
  walking/energy-mood). Members cannot co-sell until the merge/separate
  decision is recorded resolved — the shelf must not sell two plans for
  the same problem.
- Development phase: Gavin content/cues/demos are later seams. Real
  catalog today: 12 rows, 0 sellable, 1 blocked-by-rule (energy-mood,
  guarantee test unresolved). Denominator/merge decisions owed:
  flexibility is extra to the 12 brainstorm ideas, walking merges ideas
  (10)/(12), knee/back/challenge named plans not drafted.

Run: `node --test stan/phase4-scale/side-plan-shelf/shelf.test.mjs`
(real-catalog test activates with `SIDE_PLAN_CATALOG=<catalog.json>`).

Preview: `node preview/generate.mjs <catalog.json> [out.html]` renders the
internal shelf from `shelfView` (no hand mirror); `preview/capture.mjs`
captures 390/768/1280/1920 for the visual gate.

Maturity: preview-proven wiring only — not operating, nothing live,
nothing sellable.
