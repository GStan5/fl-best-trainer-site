import type { ReactNode } from "react";
import { typeClass } from "../../../lib/overhaul/tokens";

// Card frame. Usage standard: cards are White on Bone, or Bone on White.
// Look Bible LB-07: content surfaces are square-cornered — no radius, no
// shadow (kept). Separation: team page-review Plan A step 10 (TPR-F9,
// 2026-12-30) rules card separation BY BACKGROUND instead of hairlines
// — the card's ground always differs from the band it sits on, and that
// contrast is the separation. This supersedes LB-08's hairline border
// FOR CARDS on the reviewed surfaces; the change is named here so the
// landing review can confirm or revert it in one line. (LB-08's
// hairlines still govern the form panel and the menu rows, which Plan
// A does not name.) Headline in Slate (brand voice) or Ink-Black; body
// words Ink-Black.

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
    <article className={`${ground} rounded-[var(--fl-radius-none)] p-6`}>

      <h3 className={`${typeClass.l1} text-[color:var(--fl-color-slate)]`}>
        {title}
      </h3>
      <div className={`${typeClass.l3} mt-2 text-[color:var(--fl-color-ink-black)]`}>
        {children}
      </div>
    </article>
  );
}
