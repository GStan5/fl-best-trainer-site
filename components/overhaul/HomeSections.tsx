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
  totalMemberPounds,
} from "../../lib/overhaul/counter";
import { homeCopy } from "../../lib/overhaul/gallery";

// The home page's sections, built ONCE from the shared frames and the
// one copy source (lib/overhaul/gallery.ts homeCopy). The gallery
// (/overhaul) proves these exact sections; the pilot home page
// (/overhaul/home) assembles them unchanged — assembly, not invention
// (showcase-first hybrid, DDA 2026-12-30). A fork of a section here is
// a gate failure in spirit and in the single-source check's intent.

export function HeroBand({ asPageHeadline = false }: { asPageHeadline?: boolean }) {
  const { hero } = homeCopy;
  const HeadlineTag = asPageHeadline ? "h1" : "p";
  return (
    <Band tone="bone">
      {/* Surface-table review (2026-12-30): Pastel SHOWS as a fill
          shape with no words on it, so the brand colour is seen. */}
      <div aria-hidden="true" className="h-3 w-24 bg-[var(--fl-color-pastel)]" />
      {/* No wide lockup in the hero (Gavin's ruling, 2026-12-30): the
          header keeps its logo and the footer keeps the wide lockup —
          the lockup appears once per page, in the footer. The hero
          already carries the display headline. */}
      <HeadlineTag className={`${displayClass} mt-4 text-[color:var(--fl-color-slate)]`}>
        {hero.headline}
      </HeadlineTag>
      <p className={`${typeClass.l3} mt-4 max-w-xl`}>{hero.lead}</p>
      <p className={`${typeClass.l3} mt-2 max-w-xl`}>{hero.sub}</p>
      <a
        href={overhaulConfig.site.headerAction.href}
        className="mt-5 inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)]"
      >
        {overhaulConfig.site.headerAction.label}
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
          </Card>
        ))}
      </div>
    </Band>
  );
}

export function GuideFormBand({ withError = false, fieldId }: { withError?: boolean; fieldId?: string }) {
  const form = homeCopy.form;
  return (
    <Band tone="bone">
      <div className="max-w-xl">
        <p className={`${typeClass.l3} mb-4`}>{homeCopy.form.lead}</p>
        <FormBlock
          heading={form.heading}
          label={form.label}
          placeholder={form.placeholder}
          buttonLabel={form.buttonLabel}
          errorText={withError ? form.errorText : undefined}
          fieldId={fieldId}
        />
      </div>
    </Band>
  );
}

export function ProofBand() {
  const { counter } = overhaulConfig;
  // F-04: the pounds total is computed from the counted record set
  // alone (lib/overhaul/counter.ts) — no member workouts have been
  // logged in the preview data, so the counted truth it shows is 0.
  // F-06/F-09/F-10: the hours lanes are counted the same way, each
  // from its own records — class 845 (the PR-20 record in config),
  // PT 0 (no PT session log exists), online 0 (no sessions logged).
  const pounds = totalMemberPounds(countedMemberWorkouts);
  const hours = clientHoursByLane({ ptSessionLog: [], onlineSessionLog: [] });
  // F-07: the age line publishes only at 20+ members — with no counted
  // members in the preview data it is absent, by the rule itself.
  const ageLine = averageAgeLine([]);
  return (
    <StatStrip
      stats={[
        {
          value: pounds.toLocaleString("en-US"),
          label: "pounds lifted by all members",
        },
        {
          value: hours.totalHours.toLocaleString("en-US"),
          label: "client-hours trained, counted in class",
        },
      ]}
      method={`How we count: ${counter.poundsMethod} ${counter.clientHoursMethod} One-to-one hours: ${hours.ptHours} — no log yet, so none are added. Online hours count logged sessions only, at the set length for the program. 100% counted, 0% estimated. (${counter.clientHoursSource}.)`}
      notes={ageLine ? [ageLine] : undefined}
    />
  );
}

export function TrackerBand() {
  const { tracker } = homeCopy;
  return (
    <Band tone="white">
      <h2 className={typeClass.l1}>{tracker.heading}</h2>
      <p className={`${typeClass.l3} mt-3`}>{tracker.lead}</p>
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
