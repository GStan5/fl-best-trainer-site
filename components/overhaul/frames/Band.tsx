import type { ReactNode } from "react";

// Band frame — a full-width section strip. Pages compose from bands.
// Usage standard: bands/headers/footers are Ink-Black or Slate with White
// words; Bone is the brand ground; White is the working ground; Pastel is a
// fill/wash only and never carries words (so a pastel band takes Ink-Black
// words at L1/L2 sizes only, as a wash behind a headline block — body copy
// never sits on pastel).

export type BandTone = "ink" | "slate" | "bone" | "white" | "pastel";

const toneClass: Record<BandTone, string> = {
  ink: "bg-[var(--fl-color-ink-black)] text-[color:var(--fl-color-white)]",
  slate: "bg-[var(--fl-color-slate)] text-[color:var(--fl-color-white)]",
  bone: "bg-[var(--fl-color-bone)] text-[color:var(--fl-color-ink-black)]",
  white: "bg-[var(--fl-color-white)] text-[color:var(--fl-color-ink-black)]",
  pastel: "bg-[var(--fl-color-pastel)] text-[color:var(--fl-color-ink-black)]",
};

export default function Band({
  tone = "white",
  children,
  id,
}: {
  tone?: BandTone;
  children: ReactNode;
  /** Anchor target for in-page actions (e.g. the hero's guide door
   *  scrolls to the form band, #guide-form). */
  id?: string;
}) {
  return (
    <section id={id} className={toneClass[tone]}>
      <div
        className="mx-auto px-4 py-10"
        style={{ maxWidth: "var(--fl-content-max)" }}
      >
        {children}
      </div>
    </section>
  );
}
