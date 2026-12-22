// Client hub — shared styles. Light stone product surface (the design
// system's product family); Krug floors: body text ≥16px, tap targets
// ≥44px, primary buttons 56px. Inline styles, following the
// workout-preview page pattern.
import type { CSSProperties } from "react";

export const S: Record<string, CSSProperties> = {
  page: { maxWidth: 1060, margin: "0 auto", padding: "16px 14px 40px", fontFamily: "var(--font-inter), system-ui, sans-serif", color: "#1c1917", background: "#fafaf9", minHeight: "100vh" },
  demoBanner: { background: "#fef3c7", border: "1px solid #f59e0b", color: "#92400e", borderRadius: 10, padding: "8px 12px", fontSize: 14, fontWeight: 600, marginBottom: 12, textAlign: "center" },
  h1: { fontSize: 26, lineHeight: 1.2, margin: "4px 0 2px", fontFamily: "var(--font-montserrat), sans-serif" },
  sub: { fontSize: 16, color: "#57534e", margin: "0 0 12px" },
  card: { background: "#fff", border: "1px solid #e7e5e4", borderRadius: 14, padding: "14px 16px", marginBottom: 12, boxShadow: "0 1px 2px rgba(0,0,0,0.04)" },
  cardTitle: { fontSize: 15, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", color: "#78716c", margin: "0 0 8px" },
  bigLine: { fontSize: 20, fontWeight: 700, margin: "2px 0" },
  line: { fontSize: 17, margin: "3px 0" },
  small: { fontSize: 14, color: "#57534e" },
  btn: { minHeight: 48, padding: "10px 16px", borderRadius: 10, border: "1px solid #a8a29e", background: "#fff", color: "#1c1917", fontSize: 16, fontWeight: 600, cursor: "pointer" },
  btnPrimary: { minHeight: 56, padding: "12px 20px", borderRadius: 12, border: "none", background: "#1d4ed8", color: "#fff", fontSize: 18, fontWeight: 700, cursor: "pointer", width: "100%" },
  btnDark: { minHeight: 48, padding: "10px 16px", borderRadius: 10, border: "none", background: "#1c1917", color: "#fff", fontSize: 16, fontWeight: 600, cursor: "pointer" },
  linkBtn: { background: "none", border: "none", color: "#1d4ed8", fontSize: 16, fontWeight: 600, cursor: "pointer", padding: "8px 4px", textDecoration: "underline" },
  chip: { display: "inline-block", padding: "4px 10px", borderRadius: 999, background: "#f5f5f4", border: "1px solid #e7e5e4", fontSize: 14, fontWeight: 600, marginRight: 6, marginBottom: 6 },
  toggleWrap: { display: "flex", gap: 8, marginBottom: 12 },
  toggleBtn: { flex: 1, minHeight: 52, borderRadius: 12, border: "1px solid #a8a29e", background: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer", padding: "8px" },
  toggleBtnOn: { flex: 1, minHeight: 52, borderRadius: 12, border: "2px solid #1d4ed8", background: "#eff6ff", fontSize: 16, fontWeight: 700, cursor: "pointer", padding: "8px", color: "#1d4ed8" },
  sheetBackdrop: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 60 },
  sheet: { position: "fixed", left: 0, right: 0, bottom: 0, height: "80vh", background: "#fff", borderRadius: "18px 18px 0 0", zIndex: 61, display: "flex", flexDirection: "column", maxWidth: 1060, margin: "0 auto", boxShadow: "0 -6px 30px rgba(0,0,0,0.25)" },
  sheetHead: { padding: "14px 16px 8px", borderBottom: "1px solid #e7e5e4" },
  sheetMsg: { fontSize: 19, fontWeight: 700, margin: "0 0 8px" },
  sheetBody: { overflowY: "auto", padding: "12px 16px 24px", flex: 1 },
  minimizeBtn: { width: "100%", minHeight: 52, borderRadius: 12, border: "2px solid #1c1917", background: "#fff", fontSize: 17, fontWeight: 700, cursor: "pointer" },
  upArrowBar: { position: "sticky", bottom: 10, display: "flex", justifyContent: "center", marginTop: 8, zIndex: 20 },
  upArrowBtn: { minHeight: 52, padding: "10px 22px", borderRadius: 999, border: "none", background: "#1c1917", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,0.3)" },
  rowItem: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: "1px solid #f5f5f4" },
  select: { minHeight: 48, fontSize: 16, borderRadius: 10, border: "1px solid #a8a29e", padding: "8px 10px", background: "#fff", width: "100%" },
  input: { minHeight: 48, fontSize: 16, borderRadius: 10, border: "1px solid #a8a29e", padding: "8px 10px", width: "100%", boxSizing: "border-box" },
  textarea: { fontSize: 16, borderRadius: 10, border: "1px solid #a8a29e", padding: "8px 10px", width: "100%", boxSizing: "border-box", minHeight: 64 },
};
