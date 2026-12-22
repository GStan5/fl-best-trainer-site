// Shared chrome for the Gate 3 surfaces (quiz, find-your-number,
// get-started onboarding). One style set so the three pages can
// never drift apart. Built to the Krug checklist's over-50 pass:
// body text 18px, primary buttons ≥56px tall, every target ≥44px,
// labels always visible, plain words.

import type { CSSProperties, ReactNode } from "react";

export const S: Record<string, CSSProperties> = {
  page: { fontFamily: "system-ui, sans-serif", color: "#1c1917", background: "#fafaf9", minHeight: "100vh" },
  wrap: { maxWidth: 760, margin: "0 auto", padding: "0 16px 64px" },
  band: { background: "#1c1917", color: "#fafaf9", padding: "14px 16px" },
  h1: { fontSize: 32, lineHeight: 1.2, margin: "28px 0 10px" },
  h2: { fontSize: 24, lineHeight: 1.25, margin: "28px 0 8px" },
  sub: { fontSize: 20, lineHeight: 1.4, color: "#44403c", margin: "0 0 8px" },
  p: { fontSize: 18, lineHeight: 1.55, margin: "8px 0" },
  card: { background: "#fff", border: "1px solid #d6d3d1", borderRadius: 12, padding: 20, margin: "16px 0" },
  btn: {
    display: "inline-block", background: "#1d4ed8", color: "#fff", border: "none", borderRadius: 10,
    padding: "14px 22px", fontSize: 18, fontWeight: 600, cursor: "pointer", margin: "8px 8px 8px 0",
    minHeight: 56,
  },
  btnAlt: {
    display: "inline-block", background: "#fff", color: "#1c1917", border: "2px solid #1c1917", borderRadius: 10,
    padding: "12px 20px", fontSize: 18, fontWeight: 600, cursor: "pointer", margin: "8px 8px 8px 0",
    minHeight: 56,
  },
  btnDisabled: { opacity: 0.45, cursor: "not-allowed" },
  optBtn: {
    display: "block", width: "100%", textAlign: "left", background: "#fff", color: "#1c1917",
    border: "2px solid #a8a29e", borderRadius: 10, padding: "14px 18px", fontSize: 18,
    cursor: "pointer", margin: "10px 0", minHeight: 56, lineHeight: 1.4,
  },
  optBtnOn: { border: "2px solid #1d4ed8", background: "#eff6ff" },
  note: { fontSize: 15, color: "#57534e", lineHeight: 1.5 },
  label: { display: "block", fontSize: 16, fontWeight: 600, margin: "14px 0 6px" },
  input: {
    width: "100%", maxWidth: 420, padding: "12px 14px", fontSize: 18, borderRadius: 8,
    border: "1px solid #a8a29e", minHeight: 52, boxSizing: "border-box",
  },
  banner: { background: "#fef3c7", border: "1px solid #f59e0b", borderRadius: 12, padding: 18, margin: "16px 0" },
  danger: { background: "#fef2f2", border: "1px solid #dc2626", borderRadius: 12, padding: 18, margin: "16px 0" },
  ok: { background: "#dcfce7", border: "1px solid #16a34a", borderRadius: 12, padding: 18, margin: "16px 0" },
  error: { background: "#fef2f2", border: "1px solid #dc2626", borderRadius: 10, padding: "12px 16px", margin: "12px 0", fontSize: 17 },
  progressTrack: { background: "#e7e5e4", borderRadius: 999, height: 12, margin: "10px 0 4px", overflow: "hidden" },
};

export function PreviewBand({ children }: { children?: ReactNode }) {
  return (
    <div style={S.band}>
      <div style={{ maxWidth: 760, margin: "0 auto", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <strong>FL Best Trainer — Independent for Life</strong>
        <span style={{ fontSize: 14, opacity: 0.85 }}>Preview — not live{children ? ` · ${children}` : ""}</span>
      </div>
    </div>
  );
}

export function Progress({ index, total, label }: { index: number; total: number; label: string }) {
  const pct = Math.round((index / total) * 100);
  return (
    <div aria-label={label}>
      <p style={{ ...S.note, margin: "18px 0 0" }}>{label}</p>
      <div style={S.progressTrack} role="progressbar" aria-valuenow={index} aria-valuemin={0} aria-valuemax={total}>
        <div style={{ background: "#1d4ed8", height: "100%", width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function ErrorNote({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <div style={S.error} role="alert">
      {text}
    </div>
  );
}
