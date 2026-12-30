// Design tokens for the FL Best Trainer overhaul (Two-Lane Build System, Wave 0).
//
// SINGLE SOURCE OF TRUTH — Principle 25 / inventory row V-05: no hardcoded
// design values in components. Every colour, type size, spacing step, and
// radius the overhaul uses is read from this file.
//
// Colours: the Colour Usage Standard (brand-color-usage-standard-2026-12-28.md),
// APPROVED by Gavin 2026-12-29. Hex status is WORKING (inventory P-06) until the
// daylight re-proof; Framework 2 (Brand) locks the final set.
// Type ladder: locked in the Psychology Plan sitting (inventory Q-12) —
//   L1 verdict/headers 1.25x bold · L2 pick labels 1.1x bold inline ·
//   L3 body · L4 effect lines body-size muted, never smaller.
// Base body size sits at 18px as the older-reader floor token (Framework 1,
// Layer 4: the floor wins over the baseline).

export const COLOR_HEX_STATUS = "working" as const; // inventory P-06

export const colors = {
  /** Working surfaces, cards on bone. */
  white: { hex: "#FFFFFF", role: "surface" },
  /** Brand ground — home, her page, celebrations. */
  bone: { hex: "#EFE6D2", role: "brand-ground" },
  /** Captions and small print on white only. Never a word she must act on. */
  stone: { hex: "#6E675C", role: "caption" },
  /** Body words, always. Bands and primary buttons. */
  inkBlack: { hex: "#1E2A30", role: "ink" },
  /** Calm fills and washes. NEVER words, prices, or buttons. */
  pastel: { hex: "#A9C6D4", role: "fill" },
  /** Illustration line work — and, since Gavin's ruling FLQ-01
   *  (2026-12-29), the shell's structural hairlines: rows, panels, and
   *  sections are separated by 1px hairlines in this colour (Look Bible
   *  LB-08). One colour, both named jobs, on the record. */
  line: { hex: "#8CA6BE", role: "illustration + hairline" },
  /** Headlines and brand voice. Never body copy. Bands with white words. */
  slate: { hex: "#2E4A5F", role: "headline" },
  /** The only colour that means "touch me" — links and tappable text. */
  door: { hex: "#40668A", role: "tappable" },
  /** Proof and counted numbers — on ink-black ONLY. Never decoration, never in charts. */
  gold: { hex: "#D9A441", role: "proof" },
  /** Warning and error only. Never decoration. */
  rust: { hex: "#A34A26", role: "warning" },
  /** Done / complete only. */
  sage: { hex: "#66795A", role: "done" },
  /** B&W stamp layer ONLY — the one-colour badge, stamps, newspaper marks. Never a page, button, or body text. */
  trueBlack: { hex: "#111111", role: "stamp" },
} as const;

export type ColorName = keyof typeof colors;

/** The usage standard's never list (inventory P-05), carried in code so a
 *  builder meets it where the colours live. */
export const NEVER_LIST = [
  "Pastel never carries words, prices, or buttons.",
  "Gold never on Bone/White, never decoration, never in charts.",
  "Rust never decorates.",
  "Slate never writes body copy.",
  "Stone never carries a word she must act on.",
  "True Black never outside the stamp drawer.",
] as const;

// ---------------------------------------------------------------------------
// Type ladder (inventory Q-12). Ratios are the locked decision; the base size
// is the floor token. L4 is body-size and muted — never smaller.

export const typeBasePx = 18;

export const typeLadder = {
  /** L1 — verdicts and headers: 1.25x, bold. */
  l1: { scale: 1.25, weight: 700, muted: false },
  /** L2 — pick labels: 1.1x, bold, inline. */
  l2: { scale: 1.1, weight: 700, muted: false },
  /** L3 — body. */
  l3: { scale: 1.0, weight: 400, muted: false },
  /** L4 — effect lines: body size, muted, never smaller. */
  l4: { scale: 1.0, weight: 400, muted: true },
} as const;

export type TypeLevel = keyof typeof typeLadder;

const pxToRem = (px: number) => `${(px / 16).toFixed(4)}rem`;

export const typeSizeRem: Record<TypeLevel, string> = {
  l1: pxToRem(typeBasePx * typeLadder.l1.scale),
  l2: pxToRem(typeBasePx * typeLadder.l2.scale),
  l3: pxToRem(typeBasePx * typeLadder.l3.scale),
  l4: pxToRem(typeBasePx * typeLadder.l4.scale),
};

/** Tailwind class strings per level — components use these, never raw sizes.
 *  Look Bible LB-03: headlines set in the display face (Montserrat,
 *  Tailwind's font-heading); body, UI, buttons, and labels set in the text
 *  face (Inter, the inherited default). LB-04: body and UI text breathe at
 *  line-height >= 1.5 — L2 labels included; only display type runs tight. */
export const typeClass: Record<TypeLevel, string> = {
  l1: "font-heading text-[length:var(--fl-type-l1)] font-bold leading-snug",
  l2: "text-[length:var(--fl-type-l2)] font-bold leading-relaxed",
  l3: "text-[length:var(--fl-type-l3)] leading-relaxed",
  l4: "text-[length:var(--fl-type-l4)] leading-relaxed text-[color:var(--fl-color-stone)]",
};

/** The display headline (Look Bible LB-02): all caps, tight leading
 *  (≈0.95), ≈5.5x body (≈99px) on desktop and ≈2.75x (≈50px) on phone, in
 *  the display face. One per page, at the top, Bone on the Ink-Black band
 *  or Slate on Bone — Gold never sets a headline. The clamp carries both
 *  measured ends; nothing else on a page uses this size. */
export const typeDisplayClamp = "clamp(3.125rem, 9vw, 6.1875rem)";

export const displayClass =
  "font-heading font-bold uppercase leading-[0.95] text-[length:var(--fl-type-display)]";

// ---------------------------------------------------------------------------
// Spacing + radii scales. Components step on these, never raw pixel values.

export const spacingRem = {
  0: "0",
  1: "0.25rem",
  2: "0.5rem",
  3: "0.75rem",
  4: "1rem",
  5: "1.25rem",
  6: "1.5rem",
  8: "2rem",
  10: "2.5rem",
  12: "3rem",
  16: "4rem",
  20: "5rem",
  24: "6rem",
} as const;

export const radiiRem = {
  none: "0",
  sm: "0.25rem",
  md: "0.5rem",
  lg: "0.75rem",
  xl: "1rem",
  full: "9999px",
} as const;

/** Content width for the shell (Framework 1, Layer 3 — layout rhythm token). */
export const contentMaxWidthRem = "72rem";

/** Counter number display size (StatStrip) — a display size, not a ladder
 *  level; the ladder governs words, the counter governs numbers. */
export const counterNumberRem = "2.5rem";

// ---------------------------------------------------------------------------
// CSS variables. The Shell sets these on its root element from the tokens
// above, so Tailwind arbitrary values (bg-[var(--fl-color-bone)] etc.) and
// plain style props all read the one source.

export function tokenCssVars(): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [name, c] of Object.entries(colors)) {
    vars[`--fl-color-${name.replace(/([A-Z])/g, "-$1").toLowerCase()}`] = c.hex;
  }
  for (const [level, size] of Object.entries(typeSizeRem)) {
    vars[`--fl-type-${level}`] = size;
  }
  for (const [step, size] of Object.entries(spacingRem)) {
    vars[`--fl-space-${step}`] = size;
  }
  for (const [name, size] of Object.entries(radiiRem)) {
    vars[`--fl-radius-${name}`] = size;
  }
  vars["--fl-content-max"] = contentMaxWidthRem;
  vars["--fl-counter-number"] = counterNumberRem;
  vars["--fl-type-display"] = typeDisplayClamp;
  return vars;
}
