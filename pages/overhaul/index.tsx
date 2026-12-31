import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import Header from "../../components/overhaul/frames/Header";
import Band from "../../components/overhaul/frames/Band";
import Card from "../../components/overhaul/frames/Card";
import FormBlock from "../../components/overhaul/frames/FormBlock";
import PhotoFrame from "../../components/overhaul/frames/PhotoFrame";
import VideoFrame from "../../components/overhaul/frames/VideoFrame";
import TeachingFrame from "../../components/overhaul/frames/TeachingFrame";
import { typeClass } from "../../lib/overhaul/tokens";
import { GALLERY_ELEMENTS, homeCopy, type GalleryElement } from "../../lib/overhaul/gallery";
import {
  HeroBand,
  PointsBand,
  GuideFormBand,
  CoachBand,
  ClassBand,
  ProofBand,
} from "../../components/overhaul/HomeSections";

// THE SHOWCASE — a labelled element gallery (showcase-first hybrid,
// DDA 2026-12-30; Gavin Q1–Q3). This page is GENERATED from the
// registry in lib/overhaul/gallery.ts and the shared component files:
// each element is named, sits in one place, in site order, and carries
// the name of the real page it graduates to.
//
// Two zones (DDA F2): the ELEMENT zone proves real copy at real
// lengths — only those proofs count. The SYSTEM zone shows frames and
// mechanics in system words; it never counts as proof.
//
// LAUNCH FENCE: this route is a working tool, not a page for the
// public. It carries noindex, is not linked from any real page, and
// must be removed from the production build before launch (the launch
// checklist line lives in docs/showcase-method-hybrid-2026-12-30.md).
//
// Selling sections gate on Gavin's verdict before they graduate (Q2);
// craft-only sections graduate on team scores. This page is always
// labelled a showcase — never a finished page.
//
// Team page-review Plan A ("Prove the page that exists", pass set
// #1's top-ranked plan, built 2026-12-31) conforms the bench to the
// page that exists: the coach band and the class band are proved in
// the element zone, in site order — the coach where the counter
// stood, the class invitation closing the zone (TPR-G2); the
// counter band stands in the SYSTEM zone as the counter frame of
// record, and the tracker links are off the bench (TPR-G1/G3);
// the head band names the bench's keeper (TPR-G6); the zone titles
// take the ladder's second size under the page title (TPR-G4); and
// the demos are finished as labelled — the on-white card grid
// completed, the header demo's links held on the bench and its
// label saying so, the error-state form labelled live (TPR-G5).
// Schoger's dissent for Plan C (words, ladder, and demos first) is
// carried in this plan's own terms: his craft items land in this
// same build, not a later one — nothing he asked for waits. This
// build is committed to the holding branch (grim/overhaul-loop)
// and is NOT pushed to the preview: under Gavin's
// PERFECT-before-preview rule (2026-12-30 ~22:06) the push waits
// on a pass set scoring this build PERFECT.

function ElementLabel({ el, state }: { el: GalleryElement; state?: string }) {
  return (
    <div className="border-b border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] px-4 py-3">
      <div className="mx-auto" style={{ maxWidth: "var(--fl-content-max)" }}>
        <p className={typeClass.l2}>
          {el.name} — goes to: {el.graduatesTo}
        </p>
        <p className={typeClass.l3}>
          {el.selling ? "Selling part. " : "Craft part. "}
          {state ? `State: ${state}.` : `States: ${el.states.join(", ")}.`}
        </p>
      </div>
    </div>
  );
}

function byId(id: string): GalleryElement {
  return GALLERY_ELEMENTS.find((e) => e.id === id)!;
}

export default function OverhaulGallery() {
  return (
    <Shell>
      <Head>
        <title>Showcase — FL Best Trainer (Preview)</title>
        <meta name="robots" content="noindex" />
      </Head>

      <Band tone="ink">
        <h1 className={typeClass.l1}>Showcase</h1>
        <p className={`${typeClass.l3} mt-2`}>
          This is a test page. It is not a real page.
        </p>
        {/* TPR-G6: the head band names the bench's keeper, in words —
            the person stands at the head of this page as he now does
            on the four real pages. No photograph, no substitute. */}
        <p className={`${typeClass.l3} mt-2`}>
          Gavin Stanifer keeps this bench. The parts below are his shop's,
          proved here before they join a real page.
        </p>
        <p className={`${typeClass.l3} mt-2`}>
          Each part has a name. Each part says the real page it will join.
        </p>
      </Band>

      <Band tone="slate">
        {/* TPR-G4: the zone titles take the ladder's second size —
            the page title stands at the top size, the zones below
            it, as the entries build answered the same class there. */}
        <h2 className={typeClass.l2}>Real words zone</h2>
        <p className={`${typeClass.l3} mt-2`}>
          The words here are the real words, at real lengths. Proofs here count.
        </p>
      </Band>

      <ElementLabel el={byId("home-hero")} />
      <div data-element="home-hero" data-zone="element">
        <HeroBand />
      </div>

      <ElementLabel el={byId("three-points")} />
      <div data-element="three-points" data-zone="element">
        <PointsBand />
      </div>

      <ElementLabel el={byId("guide-form")} />
      <div data-element="guide-form" data-zone="element">
        <GuideFormBand fieldId="fl-gallery-guide-email" />
        {/* TPR-G5: the error-state instance is a second LIVE form —
            it sends for real, like the one above it — and its label
            now says so, instead of naming only the state. */}
        <ElementLabel
          el={byId("guide-form")}
          state="error — a live form, like the one above: it sends for real"
        />
        <Band tone="white">
          <div className="max-w-xl">
            <FormBlock
              copy={homeCopy.form}
              errorText={homeCopy.form.errorText}
              fieldId="fl-gallery-guide-email-error"
            />
          </div>
        </Band>
      </div>

      {/* TPR-G2: the coach band stands where the counter stood in
          the reading sequence — home's proof, proved here from the
          same shared component home assembles. */}
      <ElementLabel el={byId("coach-band")} />
      <div data-element="coach-band" data-zone="element">
        <CoachBand />
      </div>

      {/* TPR-G2: the class band closes the element zone, as the
          class invitation closes the home page. */}
      <ElementLabel el={byId("class-band")} />
      <div data-element="class-band" data-zone="element">
        <ClassBand />
      </div>

      <Band tone="slate">
        {/* TPR-G4: the ladder's second size, as above. */}
        <h2 className={typeClass.l2}>System zone</h2>
        <p className={`${typeClass.l3} mt-2`}>
          Frames and rules live here. Words here talk about the build. They do not count as proof.
        </p>
      </Band>

      <ElementLabel el={byId("site-header")} />
      <Band tone="white">
        <p className={typeClass.l3}>
          The header sits at the top of this page. It is fixed. It holds the name, the links, and one action.
        </p>
        <p className={`${typeClass.l3} mt-4`}>
          Phone menu, open — the real header, shown at phone width. Its
          links are held on this page: they show their places and do not
          leave the bench.
        </p>
        {/* The frame's transform makes the header's fixed bands anchor
            to the frame, so the open menu renders inside it (Lane A F2). */}
        <div
          data-element-state="site-header: phone menu open"
          className="relative mt-3 w-full max-w-[390px] overflow-hidden border border-[color:var(--fl-color-line)]"
          style={{ height: "620px", transform: "translateZ(0)" }}
        >
          <Header demoPhoneMenuOpen />
        </div>
      </Band>

      <ElementLabel el={byId("band-frame")} />
      <Band tone="white">
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="bg-[var(--fl-color-ink-black)] p-4 text-[color:var(--fl-color-white)]">Ink band</div>
          <div className="bg-[var(--fl-color-slate)] p-4 text-[color:var(--fl-color-white)]">Slate band</div>
          <div className="bg-[var(--fl-color-bone)] p-4">Bone band</div>
          <div className="border border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] p-4">White band</div>
        </div>
        {/* Pastel shows as a fill shape only — no words on it. */}
        <div aria-hidden="true" className="mt-3 h-3 w-24 bg-[var(--fl-color-pastel)]" />
      </Band>

      <ElementLabel el={byId("card-frame")} />
      <Band tone="bone">
        <div className="grid gap-6 md:grid-cols-2">
          <Card on="bone" title="Card on bone">
            White card. Line edge. Slate head. Ink words.
          </Card>
          <Card on="bone" title="Card frame">
            Square edge. No shade. One line edge all round.
          </Card>
        </div>
      </Band>
      <Band tone="white">
        {/* TPR-G5: the on-white state completes its two-column grid
            with the frame's second card, as the on-bone state above
            stands — no half of the measure left empty. */}
        <div className="grid gap-6 md:grid-cols-2">
          <Card on="white" title="Card on white">
            Bone card. Line edge. Slate head. Ink words.
          </Card>
          <Card on="white" title="Card frame">
            Square edge. No shade. One line edge all round.
          </Card>
        </div>
      </Band>

      {/* Gallery Plan A "Frames for the missing media" (owner-verdict
          diagnosis 2026-12-31, RANK 1): the bench gains the frames
          the system lacked. Photo frame in BOTH states — filled with
          brandphoto11.jpg (Gavin's standing headshot; shot list item
          2's interim seat, named honestly as such) and a placeholder
          naming shot list item 1. Video frame as a placeholder
          naming shot list item 5 (no real video exists yet).
          Teaching frame: the method + the lat pulldown worked end
          to end, from the seed's own exercise record. */}
      <ElementLabel el={byId("photo-frame")} />
      <Band tone="bone">
        <div className="grid gap-6 md:grid-cols-2">
          <div data-element="photo-frame" data-zone="system">
            <PhotoFrame
              src="/images/brandphoto11.jpg"
              alt="Gavin Stanifer, head and shoulders, smiling at the camera."
              width={3024}
              height={4032}
              awaiting="Gavin portrait"
              caption="Filled state — a real photo: brandphoto11.jpg, Gavin's standing headshot. It seats here until he replaces it with a new portrait (shot list item 2)."
            />
          </div>
          <PhotoFrame awaiting="Gavin coaching at Bayfront Park, wide" caption="Placeholder state — shot list item 1: Gavin in frame at the park, the class setting readable, clients out of frame. Class clients are never photographed." />
        </div>
      </Band>

      <ElementLabel el={byId("video-frame")} />
      <Band tone="white">
        <div data-element="video-frame" data-zone="system" className="max-w-xl">
          <VideoFrame awaiting="A short hello video, 20 to 30 seconds — Gavin to camera, the today-page greeting in his own words" caption="Placeholder state — shot list item 5. No real video exists yet, so the placeholder is the proof." />
        </div>
      </Band>

      <ElementLabel el={byId("teaching-frame")} />
      <Band tone="bone">
        <div data-element="teaching-frame" data-zone="system">
          <TeachingFrame />
        </div>
      </Band>

      {/* TPR-G1 + TPR-G3: the counter band stands in the system zone
          as the counter frame of record — its counted hours are the
          record they are, kept where records stand, not in the
          element zone as a selling proof. The band itself is
          unchanged; its place and its label are what moved. */}
      <ElementLabel el={byId("proof-counter")} />
      <div data-element="proof-counter" data-zone="system">
        <ProofBand />
      </div>
    </Shell>
  );
}
