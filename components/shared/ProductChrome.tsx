// ProductChrome — the shared site chrome for the selling/member half
// of the site (S-U1 Tier 1, fix items 3–4). Before this component,
// /flagship, the Gate 3 family, /checkout-live, /member-account,
// /workout-preview and /friend rendered NO header, footer, logo or
// nav at all — and because the consent bar lives in the Footer, no
// consent bar either (the design audit's findings 3–4).
//
// It renders the site's real Header and Footer — the same chrome the
// marketing pages carry — never a second, product-only chrome (K38:
// one component vocabulary). The Header is fixed, so the wrapper
// reserves its height. The Footer carries Gavin's ruled consent bar
// (the bottom one), so every route wrapped here gains it.

import type { ReactNode } from "react";
import Header from "./Header";
import Footer from "./Footer";
import { T } from "./design";

export default function ProductChrome({ children }: { children: ReactNode }) {
  return (
    <div style={{ background: T.navy50, minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <Header />
      <main style={{ flex: 1, paddingTop: 84 }}>{children}</main>
      <Footer />
    </div>
  );
}
