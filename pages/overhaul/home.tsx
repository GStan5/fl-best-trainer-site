import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import {
  HeroBand,
  PointsBand,
  GuideFormBand,
  ProofBand,
  CoachBand,
  ClassBand,
  TrackerBand,
} from "../../components/overhaul/HomeSections";

// PILOT HOME PAGE — the first real page assembled from proven gallery
// elements (showcase-first hybrid, DDA F6-1; Gavin Q1 ruling
// 2026-12-30). Every section here is the gallery's own shared section
// (components/overhaul/HomeSections.tsx) with the gallery's real copy —
// assembly, not invention. Preview only (V-14).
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
      <ProofBand />
      <CoachBand />
      <ClassBand />
      <TrackerBand />
    </Shell>
  );
}
