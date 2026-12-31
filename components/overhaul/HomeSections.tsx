"use client";

import { useState } from "react";
import Band from "./frames/Band";
import Card from "./frames/Card";
import FormBlock from "./frames/FormBlock";
import StatStrip from "./frames/StatStrip";
import { typeClass, displayClass } from "../../lib/overhaul/tokens";
import { overhaulConfig } from "../../lib/overhaul/config";
import {
  averageAgeLine,
  clientHoursByLane,
  countedMemberWorkouts,
  memberPoundsPublishable,
  totalMemberPounds,
} from "../../lib/overhaul/counter";
import { homeCopy } from "../../lib/overhaul/gallery";

// The home page's sections, built ONCE from the shared frames and the
// one copy source (lib/overhaul/gallery.ts homeCopy). The gallery
// (/overhaul) proves these exact sections; the pilot home page
// (/overhaul/home) assembles them unchanged — assembly, not invention
// (showcase-first hybrid, DDA 2026-12-30). A fork of a section here is
// a gate failure in spirit and in the single-source check's intent.
//
// Team page-review Plan A ("Make it true, then make it work", built
// 2026-12-31) is applied IN these shared sections, so the gallery and
// the page can never drift: the form delivers (TPR-F1/F2/F11), the
// bone line is PR-05 whole (TPR-F4), the safety frame stands beside
// the offer (TPR-F7), the proof band leads with the counted hours
// (TPR-F3), the coach is named with a verified review line (TPR-F5),
// the class door resolves to the live booking link (TPR-F6 class
// leg), the tracker band is labelled for a non-member (TPR-F10), and
// the hero's pastel tick is gone (TPR-F9). Client module because the
// form band holds the dismissal state (TPR-F2).
//
// Plan A round 2 ("A person first, the number in a sentence", pass
// set #2's top-ranked plan, built 2026-12-31) is applied in these
// same shared sections and in the home page's assembly: the hero
// carries the named-teacher line and the verified review line
// (TPR-F14); the counted hours are a quiet sentence inside the coach
// proof, with the how-we-count sentence and the full count beside
// it, and the gold stat band no longer stands on the home page
// (TPR-F12); the tracker band is off the home page and the page
// ends on the class invitation, beginners line included (TPR-F13).
// The ProofBand and TrackerBand sections remain in the gallery's
// element zone as frames on record; they are not on the visitor
// home page. No photograph is rendered anywhere by this build —
// both photo slots stay fenced on Gavin supplying a real one
// (TPR-F8), and no empty slot stands in their place.
//
// Gallery Plan A ("Prove the page that exists", gallery pass set
// #1's top-ranked plan, built 2026-12-31) restates the two bands'
// bench status, in the gallery's assembly and registry (the
// sections themselves are unchanged): the CoachBand and ClassBand
// are now proved in the gallery's element zone (TPR-G2); the
// ProofBand stands in the gallery's SYSTEM zone as the counter
// frame of record (TPR-G1/G3); and the TrackerBand is off the
// bench entirely — no page assembles it, so the bench no longer
// proves it (TPR-G1). The component stays below, unrendered,
// as the member-tour band in code until a page carries it again.
//
// Plan A loop 4 ("One proof, spoken once", pass set #3's top-ranked
// plan, built 2026-12-31) is applied in these same shared sections:
// TPR-F16 — the Ozzie Berling review is spoken once. The hero carries
// a short verified excerpt of the review (cut in code from the one
// coach copy source in lib/overhaul/gallery.ts, never retyped); the
// coach band retains the full review, whole, with its link and
// rating. Everything set #3 scored stays untouched in substance —
// the Avatar Fit PASS is protected (no display numeral, counter
// band, or member tour returns; the hero's teacher line and excerpt
// keep the first screen's human elements). The program door
// (PLAN-029) and both photographs (Gavin) stay fenced, unbuilt,
// with no slot rendered.
//
// Plan A loop 5 ("Compose the wide screen", pass set #4's top-ranked
// plan, built 2026-12-31) is applied in these same shared sections:
// TPR-F17 — on desktop the hero and the coach band no longer end at
// the measure's midpoint. The hero composes across the full measure
// (headline spanning both columns; lead and sub in the left column;
// the teacher line, the review excerpt, and the door in the right),
// and the coach band sets its credential-and-review column against
// its counted sentence and full-count disclosure — the guide band's
// two-column treatment is the in-page precedent. Type, spacing, and
// the sections' real content only: no new element, no image, no
// statistic, no decoration fills the measure, and below the md
// breakpoint the grid is off — the phone composition is the stack
// it was, untouched. The composition leaves the photographs' places
// honestly: the hero's right column is where the coaching photo
// will stand when Gavin supplies it (TPR-F8), and nothing here
// depends on that space staying empty. The Avatar Fit PASS is
// protected — the first screen's human elements remain, and no
// display numeral, counter band, or member tour returns. The
// program door (PLAN-029) stays fenced, unbuilt.

export function HeroBand({ asPageHeadline = false }: { asPageHeadline?: boolean }) {
  const { hero, coach } = homeCopy;
  const HeadlineTag = asPageHeadline ? "h1" : "p";
  return (
    <Band tone="bone">
      {/* No wide lockup in the hero (Gavin's ruling, 2026-12-30): the
          header keeps its logo and the footer keeps the wide lockup —
          the lockup appears once per page, in the footer. The hero
          already carries the display headline. The unexplained pastel
          tick that opened this band is removed (TPR-F9). */}
      {/* TPR-F17 (Plan A loop 5, "Compose the wide screen"): at the
          md breakpoint and up, the hero composes across the full
          measure in two columns — the guide band's two-column
          treatment is the in-page precedent. The headline spans
          both columns; the lead and the sub stand in the left
          column; the support lines and the door stand in the right.
          Type and spacing only — no new element, no image, no
          apparatus fills the measure. Below md the grid is off and
          the phone composition is exactly the stack it was: the DOM
          order is unchanged, so the phone reads headline, lead,
          sub, teacher line, excerpt, door, as before. The right
          column is where the coaching photograph will stand when
          Gavin supplies it (TPR-F8): the composition does not
          depend on that space staying empty, and no slot is
          rendered meanwhile. */}
      <div className="md:grid md:grid-cols-2 md:gap-x-10">
        <HeadlineTag
          className={`${displayClass} text-[color:var(--fl-color-slate)] md:col-span-2`}
        >
          {hero.headline}
        </HeadlineTag>
        <div>
          <p className={`${typeClass.l3} mt-4 max-w-xl`}>{hero.lead}</p>
          <p className={`${typeClass.l3} mt-2 max-w-xl`}>{hero.sub}</p>
        </div>
        <div>
          {/* TPR-F14 (Plan A round 2, step 1): the first screen carries a
              person — the named-teacher line in the support lines, and
              the verified review line as the second human element. No
              photo slot is rendered: the coaching photograph stays
              fenced on Gavin (TPR-F8).
              TPR-F16 (Plan A loop 4, "One proof, spoken once"): the
              hero's line is now the SHORT EXCERPT of the review, cut in
              code from the one coach copy source — the full review is
              read once, in the coach band below, with its listing link
              and rating. The excerpt keeps the first screen's second
              human element; nothing else in the hero changes. */}
          <p className={`${typeClass.l3} mt-2 max-w-xl md:mt-4`}>
            {hero.teacherLine}
          </p>
          <p className={`${typeClass.l3} mt-2 max-w-xl`}>
            “{coach.quoteExcerpt}…” — {coach.credit}
          </p>
          <a
            href={hero.actionHref}
            className="mt-5 inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)]"
          >
            {hero.actionLabel}
          </a>
        </div>
      </div>
    </Band>
  );
}

export function PointsBand() {
  return (
    <Band tone="white">
      <h2 className={typeClass.l1}>What you build</h2>
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        {homeCopy.points.map((p) => (
          <Card key={p.title} on="white" title={p.title}>
            {p.body}
            {"linkHref" in p && p.linkHref ? (
              <span className="mt-2 block">
                <a
                  href={p.linkHref}
                  className="inline-flex min-h-[44px] items-center font-bold text-[color:var(--fl-color-door)]"
                >
                  {p.linkLabel}
                </a>
              </span>
            ) : null}
          </Card>
        ))}
      </div>
    </Band>
  );
}

export function GuideFormBand({ fieldId }: { fieldId?: string }) {
  const form = homeCopy.form;
  // TPR-F2: "Not now" dismisses the whole form band, as its words
  // promise — the dismissal state lives here so the band, the lead,
  // and the answers all go together.
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <Band tone="bone" id="guide-form">
      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <p className={`${typeClass.l3} mb-4`}>{form.lead}</p>
          <FormBlock
            copy={form}
            fieldId={fieldId}
            onDismiss={() => setDismissed(true)}
          />
        </div>
        <div>
          {/* Plan A step 2: her three questions, answered beside the
              field. Step 5: the safety frame rides with the offer. */}
          {form.answers.map((a) => (
            <div key={a.title} className="mb-5">
              <h3 className={`${typeClass.l2} text-[color:var(--fl-color-ink-black)]`}>
                {a.title}
              </h3>
              <p className={`${typeClass.l3} mt-1`}>{a.body}</p>
            </div>
          ))}
          <p className={`${typeClass.l3} mt-6`}>{form.safetyLine}</p>
          <p className={`${typeClass.l3} mt-3`}>{form.screeningLine}</p>
        </div>
      </div>
    </Band>
  );
}

export function ProofBand() {
  // Plan A round 2 (TPR-F12): the home page no longer assembles
  // this band — its counted hours moved into the coach proof as a
  // sentence. The band remains as the counter frame of record
  // (F-04/F-05's built surface, member surfaces' form); the visitor
  // home page carries no display numeral. Gallery Plan A
  // (TPR-G1/G3, built 2026-12-31): the band's bench place is the
  // gallery's SYSTEM zone, under its conformed registry status —
  // a frame on record, not an element-zone selling proof.
  const { counter } = overhaulConfig;
  // F-04: the pounds total is computed from the counted record set
  // alone (lib/overhaul/counter.ts) — no member workouts have been
  // logged in the preview data, so the counted truth it holds is 0.
  // TPR-F3: below the config threshold the pounds line does not print
  // at all; the counted client-hours lead the band, in gold, at full
  // size. F-06/F-09/F-10: the hours lanes are counted from their own
  // records — class 845 (the PR-20 record in config), PT 0 (no PT
  // session log exists), online 0 (no sessions logged).
  const pounds = totalMemberPounds(countedMemberWorkouts);
  const hours = clientHoursByLane({ ptSessionLog: [], onlineSessionLog: [] });
  // F-07: the age line publishes only at 20+ members — with no counted
  // members in the preview data it is absent, by the rule itself.
  const ageLine = averageAgeLine([]);
  const stats = [
    {
      value: hours.totalHours.toLocaleString("en-US"),
      label: "client-hours trained, counted in class",
    },
  ];
  if (memberPoundsPublishable(pounds)) {
    stats.push({
      value: pounds.toLocaleString("en-US"),
      label: "pounds lifted by all members, logged here",
    });
  }
  return (
    <StatStrip
      stats={stats}
      method={counter.methodShort}
      methodDetail={`How we count: ${counter.poundsMethod} ${counter.clientHoursMethod} One-to-one hours: ${hours.ptHours} — no log yet, so none are added. Online hours count logged sessions only, at the set length for the program. 100% counted, 0% estimated. (${counter.clientHoursSource}.)`}
      methodDetailLabel={counter.fullCountLabel}
      notes={ageLine ? [ageLine] : undefined}
    />
  );
}

export function CoachBand() {
  const { coach } = homeCopy;
  const { counter } = overhaulConfig;
  // TPR-F12 (Plan A round 2, step 2): the counted hours live inside
  // this human proof as a quiet sentence — the number composed from
  // the same counted lanes ProofBand read (class 845 per the PR-20
  // record in config; PT and online lanes at their counted 0) — and
  // the one-sentence how-we-count plus the full published method
  // (one tap deep, the same disclosure text the stat band carried)
  // stay with the sentence. The name and the review lead the band;
  // no gold display numeral stands anywhere on the home page.
  const hours = clientHoursByLane({ ptSessionLog: [], onlineSessionLog: [] });
  return (
    <Band tone="white">
      <h2 className={typeClass.l1}>{coach.heading}</h2>
      {/* TPR-F17 (Plan A loop 5, "Compose the wide screen"): at the
          md breakpoint and up, the band composes across the full
          measure in two columns — the credential-and-review column
          (name, line, the full review) set against the counted
          sentence and the full-count disclosure, the guide band's
          two-column treatment being the in-page precedent. The
          section's real content only: no statistic, counter, or
          decoration fills the measure. Below md the grid is off
          and the phone composition is exactly the stack it was —
          the DOM order is unchanged. */}
      <div className="md:grid md:grid-cols-2 md:gap-x-10">
        <div>
          <p className={`${typeClass.l2} mt-4 text-[color:var(--fl-color-ink-black)]`}>
            {coach.nameLine}
          </p>
          <p className={`${typeClass.l3} mt-2`}>{coach.line}</p>
          {/* TPR-F16 (Plan A loop 4): the FULL review stands here, whole —
              this band is its one home on the page; the hero carries the
              short excerpt only, so the proof is spoken once. */}
          <blockquote className="mt-5 max-w-xl">
            <p className={typeClass.l3}>“{coach.quote}”</p>
            <p className="mt-2">
              <a
                href={coach.creditHref}
                className="inline-flex min-h-[44px] items-center font-bold text-[color:var(--fl-color-door)]"
              >
                {coach.credit}
              </a>
            </p>
            <p className={typeClass.l3}>{coach.ratingLine}</p>
          </blockquote>
        </div>
        <div>
          <p className={`${typeClass.l3} mt-5 max-w-xl md:mt-4`}>
            {hours.totalHours.toLocaleString("en-US")} {coach.hoursSentence}
          </p>
          <p className={`${typeClass.l3} mt-2 max-w-xl`}>{counter.methodShort}</p>
          <details className="mt-2 max-w-xl">
            {/* The disclosure's label is Ink-Black, not Door: on the
                white coach band the summary is a text disclosure, and
                Door is reserved for the tappable doors proper (the
                colour-role rule the gate enforces). On the ink-black
                stat band the same label rides in White (StatStrip). */}
            <summary className="inline-flex min-h-[44px] cursor-pointer items-center font-bold text-[color:var(--fl-color-ink-black)]">
              {counter.fullCountLabel}
            </summary>
            <p className={`${typeClass.l3} mt-1`}>
              {`How we count: ${counter.poundsMethod} ${counter.clientHoursMethod} One-to-one hours: ${hours.ptHours} — no log yet, so none are added. Online hours count logged sessions only, at the set length for the program. 100% counted, 0% estimated. (${counter.clientHoursSource}.)`}
            </p>
          </details>
        </div>
      </div>
    </Band>
  );
}

export function ClassBand() {
  const { classes } = homeCopy;
  const { whereLines, hoursLines } = overhaulConfig.site;
  return (
    <Band tone="bone">
      <h2 className={typeClass.l1}>{classes.heading}</h2>
      <p className={`${typeClass.l3} mt-3`}>{classes.lead}</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <p className={typeClass.l2}>Where</p>
          {whereLines.map((line) => (
            <p key={line} className={typeClass.l3}>
              {line}
            </p>
          ))}
        </div>
        <div>
          <p className={typeClass.l2}>Hours</p>
          {hoursLines.map((line) => (
            <p key={line} className={typeClass.l3}>
              {line}
            </p>
          ))}
        </div>
      </div>
      {/* TPR-F13 (Plan A round 2, step 3): the invitation's second
          half — the beginners line stands with the where and the
          hours, ahead of the booking door, and the home page ends
          on this band (the tracker band is off the page). The park
          photograph takes its place in this band when Gavin
          supplies a real one (TPR-F8); no empty slot is rendered
          meanwhile. */}
      <p className={`${typeClass.l3} mt-5`}>{classes.beginnerLine}</p>
      <p className={`${typeClass.l3} mt-3`}>{classes.joinLine}</p>
      <a
        href={classes.linkHref}
        className="mt-4 inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)]"
      >
        {classes.linkLabel}
      </a>
    </Band>
  );
}

export function TrackerBand() {
  const { tracker } = homeCopy;
  return (
    <Band tone="white">
      <h2 className={typeClass.l1}>{tracker.heading}</h2>
      <p className={`${typeClass.l2} mt-3 text-[color:var(--fl-color-ink-black)]`}>
        {tracker.memberLabel}
      </p>
      <p className={`${typeClass.l3} mt-2`}>{tracker.lead}</p>
      <ul className={`${typeClass.l3} mt-4 space-y-1`}>
        {tracker.links.map((l) => (
          <li key={l.href}>
            <a
              href={l.href}
              className="inline-flex min-h-[44px] items-center font-bold text-[color:var(--fl-color-door)]"
            >
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </Band>
  );
}
