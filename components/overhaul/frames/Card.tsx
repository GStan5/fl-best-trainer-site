import type { ReactNode } from "react";
import { typeClass } from "../../../lib/overhaul/tokens";

// Card frame. Usage standard: cards are White on Bone, or Bone on White.
// Look Bible LB-07: content surfaces are square-cornered — no radius, no
// shadow. LB-08 (with Gavin's FLQ-01 ruling, 2026-12-29): structure is
// drawn with 1px hairlines in Line — the card's border is that hairline.
// Headline in Slate (brand voice) or Ink-Black; body words Ink-Black.

export default function Card({
  on = "bone",
  title,
  children,
}: {
  /** The ground the card sits on — the card takes the other ground. */
  on?: "bone" | "white";
  title: string;
  children: ReactNode;
}) {
  const ground =
    on === "bone"
      ? "bg-[var(--fl-color-white)]"
      : "bg-[var(--fl-color-bone)]";
  return (
    <article
      className={`${ground} rounded-[var(--fl-radius-none)] border border-[color:var(--fl-color-line)] p-6`}
    >
      <h3 className={`${typeClass.l1} text-[color:var(--fl-color-slate)]`}>
        {title}
      </h3>
      <div className={`${typeClass.l3} mt-2 text-[color:var(--fl-color-ink-black)]`}>
        {children}
      </div>
    </article>
  );
}
