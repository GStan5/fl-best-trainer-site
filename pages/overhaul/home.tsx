import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import {
  HeroBand,
  PointsBand,
  GuideFormBand,
  CoachBand,
  ClassBand,
  MethodBand,
} from "../../components/overhaul/HomeSections";

// PILOT HOME PAGE — the first real page assembled from proven gallery
// elements (showcase-first hybrid, DDA F6-1; Gavin Q1 ruling
// 2026-12-30). Every section here is the gallery's own shared section
// (components/overhaul/HomeSections.tsx) with the gallery's real copy —
// assembly, not invention. Preview only (V-14).
//
// Team page-review Plan A round 2 (pass set #2's top-ranked plan,
// built 2026-12-31): "A person first, the number in a sentence" —
// the hero carries the named teacher and the verified review line
// (TPR-F14); the gold stat band is gone from this page, its counted
// hours a quiet sentence inside the coach proof (TPR-F12); the
// tracker band is off the page and the page ends on the class
// invitation (TPR-F13). Every round 1 gain stands: the form and its
// states, PR-05 whole, the safety frame, the class door, the coach
// band's verbatim review. No photograph is rendered — both photo
// slots stay fenced on Gavin (TPR-F8), with no empty slot shown.
//
// Team page-review Plan A loop 4 (pass set #3's top-ranked plan,
// built 2026-12-31): "One proof, spoken once" — TPR-F16: the hero
// now carries a short verified excerpt of the Ozzie Berling review
// (cut in code from the one coach copy source, never retyped); the
// full review is retained in the coach band and read nowhere else
// on the page. Set #3's Avatar Fit PASS is protected — no display
// numeral, counter band, or member tour returns, and the first
// screen's human elements (teacher line + excerpt) remain. The
// program door stays fenced to PLAN-029; both photographs stay
// fenced on Gavin, with no slot rendered.
//
// Team page-review Plan A loop 5 (pass set #4's top-ranked plan,
// built 2026-12-31): "Compose the wide screen" — TPR-F17: on
// desktop the hero and the coach band now compose across the full
// measure from the page's own material (the hero's headline spans
// both columns, its support lines and door in the right column;
// the coach band's credential-and-review column set against its
// counted sentence and full-count disclosure), following the guide
// band's two-column precedent. No photograph substitute, statistic,
// or decoration fills the measure; the phone composition is
// untouched, and the first screen's human elements remain, so set
// #4's Avatar Fit PASS is protected. This build is committed to
// the holding branch (grim/overhaul-loop) and is NOT pushed to the
// preview: under Gavin's PERFECT-before-preview rule (2026-12-30
// ~22:06) the push waits on a pass set scoring this build PERFECT.
//
// Team page-review Plan A (built 2026-12-31): the guide form is wired
// to the business's live guide delivery route (/api/guide-signup —
// the route the live /guide form uses), with its designed states;
// delivery tests use test addresses only, per the standing test rule.
// The class door resolves to the live booking page. Nothing on this
// page names the free Starter — the program door is fenced to the
// PLAN-029 door build.
//
// This page is inside the team page-review loop (STAN-57): it is not
// called complete, and no verdict is asked of Gavin, until a pass set
// scores it 10/10 from every lens. Selling sections are NOT marked
// graduated until his verdict lands.

export default function OverhaulPilotHome() {
  return (
    <Shell>
      <Head>
        <title>FL Best Trainer — Home (Preview)</title>
        <meta name="robots" content="noindex" />
      </Head>
      {/* Home Plan A "The coach's page" (owner-verdict diagnosis
          2026-12-31, RANK 1): the assembly follows the registry
          sequence — a person first (hero: headline beside its photo
          slot, the teacher named, her FULL sentence), the points,
          the one quiet proof line inside the coach band (845, in a
          sentence, the counting method behind its link only), the
          TEACHING (MethodBand: the method taught with the lat
          pulldown worked end to end + its video slot), then the
          doors (the guide form, then the class invitation with its
          photo slot). Photo bands and text bands alternate; no flat
          run of five text sections remains. The Flagship door is
          NOT here: it is a NAMED GATED STEP under PLAN-029 — not
          built, not invented, no price, no program block; the set
          record carries its absence as a named Gate 4 pull failure
          with PLAN-029 named as its gate. */}
      <HeroBand asPageHeadline />
      <PointsBand />
      <CoachBand />
      <MethodBand />
      <GuideFormBand fieldId="fl-home-guide-email" />
      <ClassBand />
    </Shell>
  );
}
