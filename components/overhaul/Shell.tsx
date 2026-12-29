import type { CSSProperties, ReactNode } from "react";
import Header from "./frames/Header";
import Band from "./frames/Band";
import { tokenCssVars, typeClass } from "../../lib/overhaul/tokens";

// The Shell — every overhaul page renders inside it. It sets the design
// tokens as CSS variables on the root (the one source: lib/overhaul/tokens),
// then Header band, page content, footer band. Footer per the usage
// standard: Ink-Black band, White words.

export default function Shell({ children }: { children: ReactNode }) {
  return (
    <div
      style={tokenCssVars() as CSSProperties}
      className="min-h-screen bg-[var(--fl-color-white)] text-[color:var(--fl-color-ink-black)]"
    >
      <Header />
      <main>{children}</main>
      <Band tone="ink">
        <p className={typeClass.l2}>FL Best Trainer — Longboat Key, Florida</p>
        <p className="mt-2">
          Training for older adults: balance, core strength, and bone density,
          taught one simple step at a time.
        </p>
      </Band>
    </div>
  );
}
