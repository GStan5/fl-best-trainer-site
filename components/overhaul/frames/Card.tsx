import type { ReactNode } from "react";
import { typeClass } from "../../../lib/overhaul/tokens";

// Card frame. Usage standard: cards are White on Bone, or Bone on White,
// with a Stone hairline border. Headline in Slate (brand voice) or Ink-Black;
// body words are Ink-Black, always.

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
      className={`${ground} rounded-[var(--fl-radius-lg)] border border-[color:var(--fl-color-stone)] p-6`}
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
