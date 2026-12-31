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

export function HeroBand({ asPageHeadline = false }: { asPageHeadline?: boolean }) {
  const { hero } = homeCopy;
  const HeadlineTag = asPageHeadline ? "h1" : "p";
  return (
    <Band tone="bone">
      {/* No wide lockup in the hero (Gavin's ruling, 2026-12-30): the
          header keeps its logo and the footer keeps the wide lockup —
          the lockup appears once per page, in the footer. The hero
          already carries the display headline. The unexplained pastel
          tick that opened this band is removed (TPR-F9). */}
      <HeadlineTag className={`${displayClass} text-[color:var(--fl-color-slate)]`}>
        {hero.headline}
      </HeadlineTag>
      <p className={`${typeClass.l3} mt-4 max-w-xl`}>{hero.lead}</p>
      <p className={`${typeClass.l3} mt-2 max-w-xl`}>{hero.sub}</p>
      <a
        href={hero.actionHref}
        className="mt-5 inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)]"
      >
        {hero.actionLabel}
      </a>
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
  return (
    <Band tone="white">
      <h2 className={typeClass.l1}>{coach.heading}</h2>
      <p className={`${typeClass.l2} mt-4 text-[color:var(--fl-color-ink-black)]`}>
        {coach.nameLine}
      </p>
      <p className={`${typeClass.l3} mt-2`}>{coach.line}</p>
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
      <p className={`${typeClass.l3} mt-5`}>{classes.joinLine}</p>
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
