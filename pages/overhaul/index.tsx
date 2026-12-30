import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import Header from "../../components/overhaul/frames/Header";
import Band from "../../components/overhaul/frames/Band";
import Card from "../../components/overhaul/frames/Card";
import FormBlock from "../../components/overhaul/frames/FormBlock";
import { typeClass } from "../../lib/overhaul/tokens";
import { GALLERY_ELEMENTS, homeCopy, type GalleryElement } from "../../lib/overhaul/gallery";
import {
  HeroBand,
  PointsBand,
  GuideFormBand,
  ProofBand,
  TrackerBand,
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
        <p className={`${typeClass.l3} mt-2`}>
          Each part has a name. Each part says the real page it will join.
        </p>
      </Band>

      <Band tone="slate">
        <h2 className={typeClass.l1}>Real words zone</h2>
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
        <ElementLabel el={byId("guide-form")} state="error" />
        <Band tone="white">
          <div className="max-w-xl">
            <FormBlock
              heading={homeCopy.form.heading}
              label={homeCopy.form.label}
              placeholder={homeCopy.form.placeholder}
              buttonLabel={homeCopy.form.buttonLabel}
              errorText={homeCopy.form.errorText}
              fieldId="fl-gallery-guide-email-error"
            />
          </div>
        </Band>
      </div>

      <ElementLabel el={byId("proof-counter")} />
      <div data-element="proof-counter" data-zone="element">
        <ProofBand />
      </div>

      <ElementLabel el={byId("tracker-links")} />
      <div data-element="tracker-links" data-zone="element">
        <TrackerBand />
      </div>

      <Band tone="slate">
        <h2 className={typeClass.l1}>System zone</h2>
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
          Phone menu, open — the real header, shown at phone width:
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
        <div className="grid gap-6 md:grid-cols-2">
          <Card on="white" title="Card on white">
            Bone card. Line edge. Slate head. Ink words.
          </Card>
        </div>
      </Band>
    </Shell>
  );
}
