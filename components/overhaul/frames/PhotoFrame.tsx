import Image from "next/image";
import { typeClass } from "../../../lib/overhaul/tokens";

// Photo frame — gallery Plan A "Frames for the missing media"
// (owner-verdict diagnosis 2026-12-31, gallery Plan A RANK 1; Part 2b
// Gate 2). Two states, one component, so every page composes a photo
// the same way:
// - Filled: a REAL photograph of the real subject (next/image, the
//   repo's existing convention), with its space reserved before it
//   loads (width + height carried on the image).
// - Placeholder: a designed slot in the approved palette, labelled
//   with the exact shot it awaits. It reads as intentional at visitor
//   sizes before any photograph arrives — never a grey box, never
//   stock, never a generated or fake person. Pastel is a fill shape
//   only and never carries words (tokens NEVER_LIST), so the label
//   sits on Bone in Slate/Ink; the pastel wash is a shape behind it.
// Class clients are never photographed (standing rule): a slot names
// a shot of Gavin or the place, never a client.

export default function PhotoFrame({
  src,
  alt,
  width,
  height,
  awaiting,
  caption,
}: {
  /** The real photograph, when one exists. Omit for the placeholder. */
  src?: string;
  /** Plain words for the photograph — required in the filled state. */
  alt?: string;
  width?: number;
  height?: number;
  /** The exact shot this slot awaits, named as the shot list names it
   *  (e.g. "Gavin coaching at Bayfront Park, wide"). Required in the
   *  placeholder state; in the filled state it may name the shot the
   *  seated photograph answers. */
  awaiting: string;
  caption?: string;
}) {
  if (src) {
    return (
      <figure className="border border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] p-3">
        <Image
          src={src}
          alt={alt ?? ""}
          width={width ?? 3024}
          height={height ?? 4032}
          className="h-auto w-full"
          sizes="(max-width: 768px) 100vw, 50vw"
          priority
        />
        {caption ? (
          <figcaption className={`${typeClass.l4} mt-3`}>{caption}</figcaption>
        ) : null}
      </figure>
    );
  }
  return (
    <div className="border border-[color:var(--fl-color-line)] bg-[var(--fl-color-bone)]">
      {/* The slot's shape: a reserved 4/3 area, pastel wash shapes
          only (fill, never words) — the photograph's space, held at
          every width. The words stand below it in normal flow, so
          no label can clip at phone size (pack 20261231-110727
          finding: the caption clipped inside the aspect box). */}
      <div
        aria-hidden="true"
        className="relative overflow-hidden bg-[var(--fl-color-bone)]"
        style={{ aspectRatio: "4 / 3" }}
      >
        <div className="absolute right-0 top-0 h-16 w-16 bg-[var(--fl-color-pastel)]" />
        <div className="absolute bottom-0 left-0 h-3 w-40 bg-[var(--fl-color-pastel)]" />
      </div>
      <div role="img" aria-label={`${awaiting} — photograph to come`} className="p-6 pt-4">
        <p className={`${typeClass.l2} text-[color:var(--fl-color-slate)]`}>
          Photograph to come
        </p>
        <p className={`${typeClass.l3} mt-2 text-[color:var(--fl-color-ink-black)]`}>
          {awaiting} — photograph to come
        </p>
        {caption ? (
          // Ink, not Stone: Stone is captions on White only (tokens);
          // the placeholder's ground is Bone, so its caption is ink.
          <p className={`${typeClass.l3} mt-3`}>{caption}</p>
        ) : null}
      </div>
    </div>
  );
}
