import type { CSSProperties, ReactNode } from "react";
import Header from "./frames/Header";
import { tokenCssVars, typeClass } from "../../lib/overhaul/tokens";
import { overhaulConfig } from "../../lib/overhaul/config";

// The Shell — every overhaul page renders inside it. It sets the design
// tokens as CSS variables on the root (the one source: lib/overhaul/tokens),
// then the fixed Header (LB-11: 64px — the main column carries the offset),
// page content, and the footer.
//
// The footer is Look Bible LB-13: one Ink-Black panel INSET on the Bone
// ground with a 12px bone frame (the rule's 10–16px band): name, one line
// saying what the business is, where/hours columns, and the legal line.
// On phone it stacks — tall is fine.
//
// The root carries the `fl-shell` class: styles/globals.css scopes the
// overhaul's :focus outline to it (Door, the approved tappable colour) so
// the legacy --royal-light outline never reaches an overhaul surface.

export default function Shell({ children }: { children: ReactNode }) {
  const { whereLines, hoursLines, legalLine } = overhaulConfig.site;
  return (
    <div
      style={tokenCssVars() as CSSProperties}
      className="fl-shell min-h-screen bg-[var(--fl-color-white)] text-[color:var(--fl-color-ink-black)]"
    >
      <Header />
      <main className="pt-16">{children}</main>
      <footer className="bg-[var(--fl-color-bone)] p-3">
        <div className="bg-[var(--fl-color-ink-black)] text-[color:var(--fl-color-white)]">
          <div
            className="mx-auto px-4 py-8"
            style={{ maxWidth: "var(--fl-content-max)" }}
          >
            <p className={typeClass.l2}>FL Best Trainer — Longboat Key, Florida</p>
            <p className={`${typeClass.l3} mt-2`}>
              Training for older adults: balance, core strength, and bone
              density, taught one simple step at a time.
            </p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <p className={typeClass.l2}>Where</p>
                {whereLines.map((line) => (
                  <p key={line} className={typeClass.l3}>
                    {line}
                  </p>
                ))}
              </div>
              <div>
                <p className={typeClass.l2}>Hours</p>
                {hoursLines.map((line) => (
                  <p key={line} className={typeClass.l3}>
                    {line}
                  </p>
                ))}
              </div>
            </div>
            <p className={`${typeClass.l3} mt-6`}>{legalLine}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
