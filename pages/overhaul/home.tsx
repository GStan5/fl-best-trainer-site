import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import {
  HeroBand,
  PointsBand,
  GuideFormBand,
  ProofBand,
  TrackerBand,
} from "../../components/overhaul/HomeSections";

// PILOT HOME PAGE — the first real page assembled from proven gallery
// elements (showcase-first hybrid, DDA F6-1; Gavin Q1 ruling
// 2026-12-30). Every section here is the gallery's own shared section
// (components/overhaul/HomeSections.tsx) with the gallery's real copy —
// assembly, not invention. Preview only (V-14): seeded links, the form
// sends nothing, nothing touches the live database.
//
// This page is the pilot graduation: it goes to Gavin's verdict as a
// whole page (craft score AND selling score, the two-score rule)
// before the method scales to more pages. Selling sections are NOT
// marked graduated until his verdict lands.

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
      <TrackerBand />
    </Shell>
  );
}
