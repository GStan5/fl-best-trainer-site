// Client hub — shared styles, INHERITED FROM THE LIVE SITE (Gavin's
// ruling, 2026-12-22: the hub must look like flbesttrainer.com — live
// pages win over any spec where they disagree). What the live pages
// actually use (read from components/shared/Layout|Header|Footer,
// components/home/Hero, tailwind.config.js, pages/_app.tsx):
//   · page background near-black #1A1A1A (Layout wrapper), heroes
//     gradient #0A0A0A → #1A1A1A
//   · cards on dark: translucent black/white fills, white/10 borders
//   · brand: royal #4169E1, royal-light #6B8EF2, navy #0A1A3F
//   · type: Inter body, Montserrat headings (loaded site-wide in _app)
//   · text: white headings, white/70–80 body
// The hub renders inside the shared Layout, so the site's fixed Header
// and Footer chrome frame it exactly like every other page.
// Krug floors still bind: body 18px, small 16px, caption 14px
// (metadata only), tap targets ≥44px, primary buttons 56px.
import type { CSSProperties } from "react";

export const S: Record<string, CSSProperties> = {
  page: { maxWidth: 880, margin: "0 auto", padding: "96px 16px 48px", fontFamily: "var(--font-inter), system-ui, sans-serif", color: "#FFFFFF", minHeight: "100vh" },
  demoBanner: { background: "rgba(245,158,11,0.14)", border: "1px solid #F59E0B", color: "#FCD34D", borderRadius: 12, padding: "8px 12px", fontSize: 14, fontWeight: 600, marginBottom: 12, textAlign: "center" },
  h1: { fontSize: 30, lineHeight: 1.2, margin: "4px 0 4px", fontFamily: "var(--font-montserrat), sans-serif", color: "#FFFFFF" },
  sub: { fontSize: 18, lineHeight: 1.55, color: "rgba(255,255,255,0.8)", margin: "0 0 10px" },
  card: { background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 12, padding: "18px", marginBottom: 12, boxShadow: "0 1px 3px rgba(0,0,0,0.4)" },
  cardTitle: { fontSize: 16, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", color: "#6B8EF2", margin: "0 0 10px", fontFamily: "var(--font-montserrat), sans-serif" },
  bigLine: { fontSize: 22, fontWeight: 700, margin: "2px 0", color: "#FFFFFF" },
  line: { fontSize: 18, lineHeight: 1.55, margin: "3px 0", color: "rgba(255,255,255,0.92)" },
  small: { fontSize: 16, lineHeight: 1.5, color: "rgba(255,255,255,0.7)" },
  caption: { fontSize: 14, lineHeight: 1.45, color: "rgba(255,255,255,0.6)" },
  btn: { minHeight: 48, padding: "10px 16px", borderRadius: 12, border: "1px solid rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.08)", color: "#FFFFFF", fontSize: 16, fontWeight: 600, cursor: "pointer" },
  btnPrimary: { minHeight: 56, padding: "12px 28px", borderRadius: 12, border: "none", background: "#4169E1", color: "#fff", fontSize: 18, fontWeight: 700, cursor: "pointer", width: "100%", fontFamily: "var(--font-montserrat), sans-serif" },
  btnDark: { minHeight: 48, padding: "10px 16px", borderRadius: 12, border: "none", background: "#4169E1", color: "#fff", fontSize: 16, fontWeight: 600, cursor: "pointer" },
  linkBtn: { background: "none", border: "none", color: "#6B8EF2", fontSize: 18, fontWeight: 600, cursor: "pointer", padding: "8px 4px", textDecoration: "underline" },
  chip: { display: "inline-block", padding: "4px 10px", borderRadius: 999, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.16)", color: "#FFFFFF", fontSize: 14, fontWeight: 600, marginRight: 6, marginBottom: 6 },
  toggleWrap: { display: "flex", gap: 8, marginBottom: 12 },
  toggleBtn: { flex: 1, minHeight: 56, borderRadius: 12, border: "1px solid rgba(255,255,255,0.16)", background: "rgba(255,255,255,0.06)", fontSize: 17, fontWeight: 700, cursor: "pointer", padding: "8px", color: "rgba(255,255,255,0.8)" },
  toggleBtnOn: { flex: 1, minHeight: 56, borderRadius: 12, border: "none", background: "#4169E1", fontSize: 17, fontWeight: 700, cursor: "pointer", padding: "8px", color: "#fff", fontFamily: "var(--font-montserrat), sans-serif" },
  sheetBackdrop: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 60 },
  sheet: { position: "fixed", left: 0, right: 0, bottom: 0, height: "80vh", background: "#1F1F1F", color: "#FFFFFF", borderRadius: "16px 16px 0 0", borderTop: "1px solid rgba(255,255,255,0.16)", zIndex: 61, display: "flex", flexDirection: "column", maxWidth: 880, margin: "0 auto", boxShadow: "0 -6px 30px rgba(0,0,0,0.5)" },
  sheetHead: { padding: "14px 16px 8px", borderBottom: "1px solid rgba(255,255,255,0.12)" },
  sheetMsg: { fontSize: 19, fontWeight: 700, margin: "0 0 8px", fontFamily: "var(--font-montserrat), sans-serif", color: "#FFFFFF" },
  sheetBody: { overflowY: "auto", padding: "12px 16px 24px", flex: 1 },
  minimizeBtn: { width: "100%", minHeight: 52, borderRadius: 12, border: "2px solid #6B8EF2", background: "transparent", color: "#6B8EF2", fontSize: 17, fontWeight: 700, cursor: "pointer" },
  upArrowBar: { position: "sticky", bottom: 10, display: "flex", justifyContent: "center", marginTop: 8, zIndex: 20 },
  upArrowBtn: { minHeight: 52, padding: "10px 22px", borderRadius: 999, border: "none", background: "#4169E1", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,0.5)" },
  rowItem: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: "1px solid rgba(255,255,255,0.08)" },
  select: { minHeight: 52, fontSize: 18, borderRadius: 8, border: "1px solid rgba(255,255,255,0.25)", padding: "8px 10px", background: "#2A2A2A", color: "#FFFFFF", width: "100%" },
  input: { minHeight: 52, fontSize: 18, borderRadius: 8, border: "1px solid rgba(255,255,255,0.25)", padding: "8px 10px", background: "#2A2A2A", color: "#FFFFFF", width: "100%", boxSizing: "border-box" },
  textarea: { fontSize: 18, borderRadius: 8, border: "1px solid rgba(255,255,255,0.25)", padding: "8px 10px", background: "#2A2A2A", color: "#FFFFFF", width: "100%", boxSizing: "border-box", minHeight: 64 },
};
