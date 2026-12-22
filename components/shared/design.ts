// Design system v1 — the token set as code (S-U1, Track F).
// Source of truth: ~/workspace/krug-lens/fl-design-system-v1.md §2.
// One definition, read by everything: the CSS variables in
// styles/globals.css carry these same values, and tailwind.config.js
// carries them for the Tailwind pages. The product/checkout pages
// (inline styles) read them from here. A value that is not in this
// file is a defect by definition (K37).

import type { CSSProperties } from "react";

export const T = {
  navy900: "#0A1A3F",
  navy700: "#425376",
  navy200: "#D5DDE9",
  navy50: "#F5F7FA",
  royal: "#4169E1",
  royalDark: "#2A4BA8",
  royalLight: "#6B8EF2",
  ink: "#1F2937",
  inkSoft: "#4B5563",
  paper: "#FFFFFF",
  success: "#10B981",
  successText: "#047857",
  warning: "#F59E0B",
  warningText: "#92400E",
  error: "#EF4444",
  errorText: "#B91C1C",
  fontBody: "var(--font-inter), Inter, system-ui, sans-serif",
  fontHeading: "var(--font-montserrat), Montserrat, Inter, sans-serif",
} as const;

/** The single Primary button (§3): royal, white Montserrat 18px
 *  semibold, r-box (12px), min-height 56px. Every page's main action. */
export const primaryBtn: CSSProperties = {
  display: "inline-block",
  background: T.royal,
  color: "#fff",
  border: "none",
  borderRadius: 12,
  padding: "16px 28px",
  minHeight: 56,
  fontFamily: T.fontHeading,
  fontSize: 18,
  fontWeight: 600,
  cursor: "pointer",
  margin: "6px 8px 6px 0",
};

/** The single Secondary button (§3): paper, 2px navy-900 border, ink. */
export const secondaryBtn: CSSProperties = {
  display: "inline-block",
  background: T.paper,
  color: T.ink,
  border: `2px solid ${T.navy900}`,
  borderRadius: 12,
  padding: "14px 26px",
  minHeight: 56,
  fontFamily: T.fontHeading,
  fontSize: 18,
  fontWeight: 600,
  cursor: "pointer",
  margin: "6px 8px 6px 0",
};

/** Light product-page base (§4 member/checkout patterns). */
export const productPage: CSSProperties = {
  fontFamily: T.fontBody,
  color: T.ink,
  background: T.navy50,
  minHeight: "100vh",
};

/** The Card (§3): paper, 1px navy-200 border, r-box, 24px padding. */
export const cardStyle: CSSProperties = {
  background: T.paper,
  border: `1px solid ${T.navy200}`,
  borderRadius: 12,
  padding: 24,
  margin: "16px 0",
  boxShadow: "0 1px 3px rgba(10, 26, 63, 0.08)",
};

/** The Form field (§3): visible 16px semibold label; input 18px,
 *  min-height 52px, r-field (8px), navy-200 border. */
export const fieldLabel: CSSProperties = {
  display: "block",
  fontSize: 16,
  fontWeight: 600,
  margin: "12px 0 6px",
};
export const fieldInput: CSSProperties = {
  fontFamily: T.fontBody,
  fontSize: 18,
  minHeight: 52,
  padding: "10px 14px",
  borderRadius: 8,
  border: `1px solid ${T.navy200}`,
  width: "100%",
  boxSizing: "border-box",
  background: T.paper,
  color: T.ink,
};

/** Body text at the K24 floor (§2 type: body 18px / 1.55). */
export const bodyText: CSSProperties = { fontSize: 18, lineHeight: 1.55, margin: "8px 0" };
/** Secondary text (§2 type: small 16px — the minimum a visitor must read). */
export const smallText: CSSProperties = { fontSize: 16, lineHeight: 1.5, color: T.inkSoft, margin: "8px 0" };

export const h1Style: CSSProperties = {
  fontFamily: T.fontHeading, fontSize: 34, lineHeight: 1.2, margin: "28px 0 10px",
};
export const h2Style: CSSProperties = {
  fontFamily: T.fontHeading, fontSize: 26, lineHeight: 1.25, margin: "36px 0 8px",
};

/** The preview/status band: one Banner variant (§5 item 21's target,
 *  applied on the selling journey now) — navy-900, white text, same
 *  place on every preview surface. */
export const previewBand: CSSProperties = {
  background: T.navy900,
  color: "#fff",
  padding: "12px 16px",
  fontSize: 16,
};
