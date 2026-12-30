# Showcase-first hybrid — method as built (2026-12-30)

Source: showcase-first DDA (~/workspace/stan/showcase-first-dda-2026-12-30.md)
and Gavin's rulings Q1 (hybrid), Q2 (checkpoints: selling sections only),
Q3 (triage: reuse decides) — recorded in the overhaul decision inventory.

## The method

1. **Two proof stages.** Elements prove on the showcase (/overhaul).
   Flows prove on their real pages, pre-launch, with seeded accounts.
   The named flows (config `gallery.flowProofs`): guide to signup ·
   book a class · checkout in test mode · log a first workout · retest.
   Seeded proofs have a ceiling (DDA OR-4): real-money checkout and
   real member data cannot be proven under the preview fence (V-14).
2. **Per-element state matrix.** Every gallery element lists its states
   in the registry (`lib/overhaul/gallery.ts`); the guide form is shown
   in default and error states on the gallery itself.
3. **Two zones.** Element zone = real copy at real lengths; only those
   proofs count. System zone = frames and mechanics in system words.
   The gate scans the pilot home page for the self-referential words
   in config `pageRules.selfRefWords`; a unit test scans the element
   copy source.
4. **Triage.** Lane "showcase": 2+ pages, or selling. Lane
   "earn-its-place": one-use, not selling — built on its real page,
   joins the gallery when a second page needs it. The Wave 2 element
   log is the settling measurement for the double-build tax (OR-1).
5. **Generated gallery.** Sections render from the shared component
   files and the registry — no hand-written gallery copies, no forks.
6. **Measured render + blind-spot ledger.** The gate measures rendered
   colours, contrast, tap targets (44px floor) and type via the token
   CSS vars. Blind-spot ledger (defects a human eye caught that the
   gate missed, each now a named check):
   - 2026-12-30 type ladder never generated (headings at 16px) →
     Tailwind content globs fixed to include lib/ (commit 105b696);
     gate colour/type sampling reads the same token source.
   - 2026-12-30 self-referential home copy scored 8/10 → the
     self-referential-copy scan (this run).
   - 2026-12-30 badge kept shipping after retirement → badge removed
     from header and hero (this run); no img element may carry it.
7. **Pilot graduation.** /overhaul/home is assembled from proven
   elements only. Gavin's verdict on the assembled whole gates the
   selling sections (Q2) before the method scales.
8. **Colour surface-table review (this run).** The Usage Standard
   table stands with one change of use, recorded in config
   (`gallery.pastelShowsAs`): Pastel shows on brand surfaces as a fill
   shape or wash with no words on it, so the brand colour is seen.
   All other rows unchanged.

## Launch fence for /overhaul

Before ANY production deploy, the launch checklist must confirm:
- [ ] /overhaul and /overhaul/home routes removed from the production
      build (preferred) — they are working tools, not public pages.
- [ ] Until removal: both routes carry `<meta name="robots"
      content="noindex">`, are not linked from any real page, and are
      not in any sitemap.
- [ ] No preview link to /overhaul is shared in launch communications.
