import { typeClass } from "../../../lib/overhaul/tokens";

// StatStrip frame — the counter band. Usage standard: the counter (pounds /
// hours) is Gold numbers on an Ink-Black band, nowhere else and in no other
// colour (6.5:1). Labels are White; the counting method line rides under the
// numbers in White (PR-20: the method is published beside the number, F-05).

export interface Stat {
  value: string;
  label: string;
}

export default function StatStrip({
  stats,
  method,
  methodDetail,
  methodDetailLabel,
  notes,
}: {
  stats: Stat[];
  method?: string;
  /** TPR-F3: the full published counting method, one tap deep on the
   *  same band — the short method sentence prints beside the number
   *  (PR-20), and every word of the full method stays on the band
   *  under this disclosure, never on another page. */
  methodDetail?: string;
  methodDetailLabel?: string;
  /** Extra counted lines that ride on the same band, under the method
   *  line (e.g. the F-07 average-age line, present only when its rule
   *  allows it to publish). */
  notes?: string[];
}) {
  return (
    <section className="bg-[var(--fl-color-ink-black)]">
      <div
        className="mx-auto flex flex-wrap items-end gap-x-12 gap-y-4 px-4 py-8"
        style={{ maxWidth: "var(--fl-content-max)" }}
      >
        {stats.map((s) => (
          <div key={s.label}>
            <div
              className="font-bold leading-none text-[color:var(--fl-color-gold)]"
              style={{ fontSize: "var(--fl-counter-number)" }}
            >
              {s.value}
            </div>
            <div className={`${typeClass.l2} mt-2 text-[color:var(--fl-color-white)]`}>
              {s.label}
            </div>
          </div>
        ))}
        {method ? (
          <p className="w-full text-[color:var(--fl-color-white)]">{method}</p>
        ) : null}
        {methodDetail ? (
          <details className="w-full">
            <summary className="inline-flex min-h-[44px] cursor-pointer items-center font-bold text-[color:var(--fl-color-white)]">
              {methodDetailLabel}
            </summary>
            <p className="mt-1 text-[color:var(--fl-color-white)]">{methodDetail}</p>
          </details>
        ) : null}
        {notes?.map((n) => (
          <p key={n} className="w-full text-[color:var(--fl-color-white)]">
            {n}
          </p>
        ))}
      </div>
    </section>
  );
}
