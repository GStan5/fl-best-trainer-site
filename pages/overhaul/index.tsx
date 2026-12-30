import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import Band from "../../components/overhaul/frames/Band";
import Card from "../../components/overhaul/frames/Card";
import StatStrip from "../../components/overhaul/frames/StatStrip";
import FormBlock from "../../components/overhaul/frames/FormBlock";
import { typeClass, displayClass } from "../../lib/overhaul/tokens";
import { overhaulConfig } from "../../lib/overhaul/config";

// PREVIEW HOME — the Wave 0 shell proof for the overhaul (Two-Lane Build
// System, Part 3). This page is composed only from frames (Band, Card,
// StatStrip, FormBlock) inside the Shell, and every value on it is read from
// the tokens or the config — nothing is hardcoded. It proves the shell; it
// is not the finished home page (the standard page set waits on the Plúr
// capture, inventory Q-07).
//
// The one real number on this page is the counted client-hours figure from
// config (PR-20, inventory F-06). Nothing else here is a claim about the
// business — the copy describes the design system itself.

export default function OverhaulHome() {
  const { counter } = overhaulConfig;
  return (
    <Shell>
      <Head>
        <title>FL Best Trainer — New Home (Preview Shell)</title>
      </Head>

      {/* Hero band — Bone is the brand ground; the badge mark rides here in
          full colour on the light ground. */}
      <Band tone="bone">
        <div className="flex flex-wrap items-center gap-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/overhaul/badge-winner.webp"
            alt="FL Best Trainer rope badge — palm tree and barbell in a rope ring"
            width={120}
            height={120}
            className="h-28 w-28 object-contain"
          />
          <div className="min-w-64 flex-1">
            {/* LB-02: the page's one display headline — caps, tight
                leading, Slate on the Bone ground. Nothing else on the
                page uses the display size. */}
            <h1
              className={`${displayClass} text-[color:var(--fl-color-slate)]`}
            >
              The new FL Best Trainer home — preview shell
            </h1>
            <p className={`${typeClass.l3} mt-3`}>
              This page proves the new shell: the colours, the type ladder,
              and the frames every page will be built from. Light and calm,
              with black and white doing the clean, professional work.
            </p>
            {/* Captions on Bone are Ink-Black, never Stone (Colour Usage Standard). */}
            <p className="mt-2 text-[length:var(--fl-type-l4)] leading-relaxed text-[color:var(--fl-color-ink-black)]">
              Effect lines sit at body size, muted — never smaller (type
              ladder, L4).
            </p>
          </div>
        </div>
      </Band>

      {/* Card row — white cards on the white working ground take bone;
          here they sit on bone inside a bone band's sibling white band. */}
      <Band tone="white">
        <h2 className={typeClass.l1}>The frames</h2>
        <div className="mt-6 grid gap-6 md:grid-cols-3">
          <Card on="white" title="Band">
            Full-width strips set the rhythm of a page. Ink and slate bands
            carry white words; bone is the brand ground; white is the working
            ground.
          </Card>
          <Card on="white" title="Card">
            Cards are white on bone, or bone on white, with a stone hairline
            border. Headlines sit in slate; body words are ink-black, always.
          </Card>
          <Card on="white" title="One action">
            Every page is built around one main act — read, trust, or buy —
            and the frames keep that act easy to find.
          </Card>
        </div>
      </Band>

      {/* Form block sample — the standard form shape, not a live form. */}
      <Band tone="bone">
        <div className="max-w-xl">
          <FormBlock
            heading="The form shape"
            label="Your first name"
            placeholder="Type your name"
            buttonLabel="Continue"
            errorText="Sample error: this field is empty — type your name to continue."
          />
          {/* Captions on Bone are Ink-Black, never Stone (Colour Usage Standard). */}
          <p className="mt-3 text-[length:var(--fl-type-l4)] leading-relaxed text-[color:var(--fl-color-ink-black)]">
            A sample only — this form sends nothing. It shows the standard
            shape: white field, stone border, door-blue focus ring, and an
            error in rust with the fix written beside it.
          </p>
        </div>
      </Band>

      {/* LB-14: proof lives in ONE block, LOW on Home, and nowhere else.
          The counter band — gold on ink-black, the only place gold
          lives. The number is the real counted figure from config
          (PR-20). */}
      <StatStrip
        stats={[
          {
            value: counter.clientHours.toLocaleString("en-US"),
            label: "client-hours trained, counted in class",
          },
        ]}
        method={`How we count: ${counter.clientHoursMethod} (${counter.clientHoursSource}.)`}
      />

      {/* Wave 1 — the tracker. Plain links, not cards: this band is a
          signpost to the new pages, and the card row above keeps its
          three frames. */}
      <Band tone="white">
        <h2 className={typeClass.l1}>The tracker (Wave 1)</h2>
        <p className={`${typeClass.l3} mt-3`}>
          The workout logger, her page, and the entries ledger — built on
          the Strength for Life Method, with seeded sample data.
        </p>
        <ul className={`${typeClass.l3} mt-4 space-y-1`}>
          <li>
            <a
              href="/overhaul/today"
              className="inline-flex min-h-[44px] items-center font-bold text-[color:var(--fl-color-door)]"
            >
              Your page — today's workout and your numbers
            </a>
          </li>
          <li>
            <a
              href="/overhaul/workout"
              className="inline-flex min-h-[44px] items-center font-bold text-[color:var(--fl-color-door)]"
            >
              The workout logger — taps only, no typing
            </a>
          </li>
          <li>
            <a
              href="/overhaul/entries"
              className="inline-flex min-h-[44px] items-center font-bold text-[color:var(--fl-color-door)]"
            >
              Your entries — one system, counted
            </a>
          </li>
        </ul>
      </Band>
    </Shell>
  );
}
