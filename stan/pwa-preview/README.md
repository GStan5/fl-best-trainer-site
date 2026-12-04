# Stan PWA/frontend visual preview (preview/docs only)

Development phase. Not live, not merged, no DB/network, no real customer
data. Business state: 0 paying customers, blog + free guide only live.
Platform: mobile web + installable PWA now; native only on its trigger.
Content later (Gavin 2026-12-04): every price, claim, cue, demo, and
exercise name is a null config seam rendered as a labelled placeholder —
nothing invented. Zero-contact: no call/message/reply affordance anywhere.

## Files
- `index.html` — self-contained shell preview (open via file://, `?screen=`
  picks a screen: today, workout, keep, tracker, install, offline)
- `view-model.mjs` — tested pure view-models + null-seam CONFIG
- `view-model.test.mjs` — seam, toggle, offline-queue, and contrast tests
- `capture.mjs` — CDP device-emulation captures (plain `--window-size`
  clamps headless Chrome to 500px and crops a 390px shot; emulation reflows)

Screens: Today/next action · Workout (30/60 toggle seam, last-time
weight/reps/days-ago seam) · Keep Your Plan/trial panel seam ·
My Progress tracker/proof seam · Home Screen install prompt seam ·
Saved Offline queued-sync state.

## Visual gate verdicts (builder pass; checker is separate)
Captures: 6 screens × 390/768/1280/1920, inspected in pixels.

| Size | Layout | Spacing | Hierarchy | Typography | Contrast | Imagery | Polish | Accessibility |
|---|---|---|---|---|---|---|---|---|
| 390 phone | Pass — 2-col tab grid, single column, no overflow | Pass | Pass — one primary action per screen | Pass — 19px base, 34px H1 | Pass ≥4.5:1 (tested) | Seam — none invented | Pass | Pass — ≥56px targets, focus ring, aria tabs |
| 768 tablet | Pass — wrapped tabs, 2-col cards | Pass | Pass | Pass | Pass | Seam | Pass | Pass |
| 1280 desktop | Pass — sidebar nav, capped measure | Pass | Pass | Pass | Pass | Seam | Pass | Pass |
| 1920 wide | Pass — same 1200px measure centred, text never stretched | Pass | Pass | Pass — 20px base | Pass | Seam | Pass | Pass |

Fixes during the loop: (1) phone nav wrapped to 4 ragged rows pushing the
primary action down — changed to an even 2-column grid, re-captured;
(2) first capture method cropped instead of reflowing at 390 — replaced
with CDP emulation and re-captured all 24.

## Gaps / seams owed
- All content, prices, install wording: null seams until decided/approved.
- No service worker/manifest yet — shell preview only; installability,
  offline persistence, and sync are system work behind these seams.
- Imagery verdict is "seam": no photos/demos until real assets exist.
- Real-device check (iOS Safari home-screen flow) still owed before launch.
