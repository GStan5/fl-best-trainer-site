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
  titleLevel = 3,
  titleSize = "l1",
  children,
}: {
  /** The ground the card sits on — the card takes the other ground. */
  on?: "bone" | "white";
  title: string;
  /** Heading level for the title — h3 by default (every existing use
   *  is unchanged). A page's lead card may carry the page's h2:
   *  /overhaul/today's workout card kept the h2 it always had when it
   *  moved into this frame (TPR-T7, Look-Over Plan A on /today). */
  titleLevel?: 2 | 3;
  /** Type size for the title — l1 by default (every existing use is
   *  unchanged). A page whose own h1 carries l1 may set its section
   *  cards to l2 so the heading ladder reads as a ladder — page
   *  title first, section titles below it (TPR-E6, Look-Over Plan A
   *  on /overhaul/entries). The Band frame's `tight` prop is the
   *  precedent: optional, default off, existing cards identical. */
  titleSize?: "l1" | "l2";
  children: ReactNode;
}) {
  const ground =
    on === "bone"
      ? "bg-[var(--fl-color-white)]"
      : "bg-[var(--fl-color-bone)]";
  const Title = titleLevel === 2 ? "h2" : "h3";
  return (
    <article className={`${ground} rounded-[var(--fl-radius-none)] p-6`}>

      <Title
        className={`${typeClass[titleSize]} text-[color:var(--fl-color-slate)]`}
      >
        {title}
      </Title>
      <div className={`${typeClass.l3} mt-2 text-[color:var(--fl-color-ink-black)]`}>
        {children}
      </div>
    </article>
  );
}
