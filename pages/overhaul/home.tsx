import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import {
  HeroBand,
  PointsBand,
  GuideFormBand,
  CoachBand,
  ClassBand,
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
      <HeroBand asPageHeadline />
      <PointsBand />
      <GuideFormBand fieldId="fl-home-guide-email" />
      <CoachBand />
      <ClassBand />
    </Shell>
  );
}
