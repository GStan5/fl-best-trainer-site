import { typeClass } from "../../../lib/overhaul/tokens";

// Video frame — gallery Plan A "Frames for the missing media"
// (owner-verdict diagnosis 2026-12-31, gallery Plan A RANK 1; Part 2b
// Gate 2). The same two-state pattern as the photo frame:
// - Filled: a real video of the real subject, its space reserved by
//   aspect-ratio before it loads.
// - Placeholder: a designed slot in the approved palette, labelled
//   with the exact video it awaits, with a play mark drawn in CSS —
//   an intentional element at visitor sizes, never a grey box, never
//   stock footage, never a generated person. No real video exists
//   yet, so the gallery proof is the placeholder state.
// Pastel never carries words (tokens NEVER_LIST): the play mark is a
// shape on the pastel fill; every word sits on Bone.

export default function VideoFrame({
  src,
  poster,
  awaiting,
  caption,
}: {
  /** The real video file, when one exists. Omit for the placeholder. */
  src?: string;
  poster?: string;
  /** The exact video this slot awaits, named as the shot list names
   *  it (e.g. "A short hello video — 20 to 30 seconds"). */
  awaiting: string;
  caption?: string;
}) {
  if (src) {
    return (
      <figure className="border border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] p-3">
        <video
          controls
          preload="metadata"
          poster={poster}
          src={src}
          className="w-full"
          style={{ aspectRatio: "16 / 9" }}
        />
        {caption ? (
          <figcaption className={`${typeClass.l4} mt-3`}>{caption}</figcaption>
        ) : null}
      </figure>
    );
  }
  return (
    <div className="border border-[color:var(--fl-color-line)] bg-[var(--fl-color-bone)]">
      {/* The slot's shape: a reserved 16/9 area holding the play
          mark (a pastel disc — fill only — with an ink triangle).
          The words stand below it in normal flow, so no label can
          clip at phone size (pack 20261231-110727 finding: the
          awaiting line clipped inside the aspect box). */}
      <div
        aria-hidden="true"
        className="relative flex items-center justify-center overflow-hidden bg-[var(--fl-color-bone)]"
        style={{ aspectRatio: "16 / 9" }}
      >
        <div className="flex h-16 w-16 items-center justify-center rounded-[var(--fl-radius-full)] bg-[var(--fl-color-pastel)]">
          <div className="ml-1 h-0 w-0 border-y-[10px] border-l-[16px] border-y-transparent border-l-[color:var(--fl-color-ink-black)]" />
        </div>
      </div>
      <div role="img" aria-label={`${awaiting} — video to come`} className="p-6 pt-4">
        <p className={`${typeClass.l2} text-[color:var(--fl-color-slate)]`}>
          Video to come
        </p>
        <p className={`${typeClass.l3} mt-2 text-[color:var(--fl-color-ink-black)]`}>
          {awaiting} — video to come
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
