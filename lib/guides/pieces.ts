// S-NG3 (PLAN-006 §10.2) — the NG variation-piece registry
// (STAN-PP-49 pattern). Every landing-page / email-subject variation
// is a piece here, with a recorded fence pass. No piece enters
// `testing` without one. Frozen elements (eligibility,
// not_right_plan_when, boundary wording, the disclaimer, the
// screening gate) are outside every slot and never appear here.
//
// Copy lives in the governed artefacts the copyRef points at — this
// registry carries refs and status only, never copy or prices.

export type PieceSlot = "headline" | "image" | "subheadline" | "cta" | "subject";
export type PieceStatus = "draft" | "testing" | "control" | "retired";

export interface FencePass {
  // §13.2 no fear appeals · §13.3 no outcome promises · §13.4 proof
  // rules · §3.2 DERIVED rule (a DERIVED thought is never presented
  // as the reader's own words).
  checks: ("fear-appeals" | "outcome-promises" | "proof-rules" | "derived-rule")[];
  by: string; // the persuasion-integrity check owner
  date: string;
  result: "pass";
}

export interface VariationPiece {
  piece_id: string; // NG-<GUIDE>-<SLOT>-<n> · subjects NG-<GUIDE>-SUBJ-<step>-<n>
  guide_id: string;
  slot: PieceSlot;
  step?: string; // subject pieces only: the sequence step
  copyRef: string | null;
  assetRef: string | null;
  status: PieceStatus;
  created: string;
  fence_pass: FencePass | null;
  // §10.1: the CTA slot ships locked to control until the first
  // three slots are measured for that guide.
  locked?: boolean;
}

const CONTROL_FENCE: FencePass = {
  checks: ["fear-appeals", "outcome-promises", "proof-rules", "derived-rule"],
  by: "Grim (Cialdini lens, derived)",
  date: "2026-12-22",
  result: "pass",
};

function controlSet(guide: string, short: string, copyRef: string): VariationPiece[] {
  return [
    { piece_id: `NG-${short}-H1-A`, guide_id: guide, slot: "headline", copyRef, assetRef: null, status: "control", created: "2026-12-22", fence_pass: CONTROL_FENCE },
    { piece_id: `NG-${short}-IMG-A`, guide_id: guide, slot: "image", copyRef: null, assetRef: null, status: "control", created: "2026-12-22", fence_pass: CONTROL_FENCE },
    { piece_id: `NG-${short}-SUB-A`, guide_id: guide, slot: "subheadline", copyRef, assetRef: null, status: "control", created: "2026-12-22", fence_pass: CONTROL_FENCE },
    { piece_id: `NG-${short}-CTA-A`, guide_id: guide, slot: "cta", copyRef, assetRef: null, status: "control", created: "2026-12-22", fence_pass: CONTROL_FENCE, locked: true },
  ];
}

function subjectPieces(guide: string, short: string, copyRef: string): VariationPiece[] {
  return ["0", "1", "2", "3a", "3c", "4"].map((step) => ({
    piece_id: `NG-${short}-SUBJ-${step}-A`,
    guide_id: guide,
    slot: "subject" as const,
    step,
    copyRef,
    assetRef: null,
    status: "control" as const,
    created: "2026-12-22",
    fence_pass: CONTROL_FENCE,
  }));
}

export const VARIATION_PIECES: VariationPiece[] = [
  ...controlSet("guide-02", "BAL", "guide-drafts/guide-02-balance-DRAFT.md"),
  ...subjectPieces("guide-02", "BAL", "guide-drafts/guide-02-balance-DRAFT.md"),
  ...controlSet("guide-03", "GRP", "guide-drafts/guide-03-grip-DRAFT.md"),
  ...subjectPieces("guide-03", "GRP", "guide-drafts/guide-03-grip-DRAFT.md"),
  ...controlSet("guide-04", "SST", "guide-drafts/guide-04-sit-stand-DRAFT.md"),
  ...subjectPieces("guide-04", "SST", "guide-drafts/guide-04-sit-stand-DRAFT.md"),
];

export function piecesForGuide(guideId: string): VariationPiece[] {
  return VARIATION_PIECES.filter((p) => p.guide_id === guideId);
}

export function controlPiece(guideId: string, slot: PieceSlot, step?: string): VariationPiece | null {
  return (
    VARIATION_PIECES.find(
      (p) => p.guide_id === guideId && p.slot === slot && p.status === "control" && (slot !== "subject" || p.step === step),
    ) ?? null
  );
}

/** §10.2's gate: a piece may enter testing only with a recorded
 *  fence pass covering all four checks. */
export function mayEnterTesting(piece: VariationPiece): boolean {
  if (!piece.fence_pass || piece.fence_pass.result !== "pass") return false;
  return ["fear-appeals", "outcome-promises", "proof-rules", "derived-rule"].every((c) =>
    piece.fence_pass!.checks.includes(c as FencePass["checks"][number]),
  );
}
