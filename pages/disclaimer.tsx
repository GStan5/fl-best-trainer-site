// S-D5a (preview) — the /disclaimer surface: renders the
// counsel-text SLOT (lib/legal/slots). Until counsel's text
// lands (S-D5b, Decision 7), the page renders the slot's empty
// state — no invented legal text is shown to anyone.

import Head from "next/head";
import { slotById } from "../lib/legal/slots";

export default function DisclaimerPage() {
  const slot = slotById("disclaimer-page");
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: 24, fontFamily: "system-ui" }}>
      <Head><title>Disclaimer — FL Best Trainer</title><meta name="robots" content="noindex" /></Head>
      <h1>Disclaimer</h1>
      {slot.text ? (
        <div style={{ whiteSpace: "pre-wrap" }}>{slot.text}</div>
      ) : (
        <p style={{ color: "#666" }}>
          This page&rsquo;s text is being prepared with counsel and will appear here before launch.
        </p>
      )}
    </main>
  );
}
