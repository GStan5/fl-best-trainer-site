// The provider's return landing (config checkout_paths.success_path),
// wired form (S-B2a): settlement happens at the webhook, not here —
// this page reads the buyer's statement from the wired API and shows
// what is on the account. Preview only.
import { useEffect, useState } from "react";
import Head from "next/head";

export default function CheckoutReturn() {
  const [lines, setLines] = useState<string[] | null>(null);
  useEffect(() => {
    const email = window.localStorage.getItem("wired-checkout-email");
    if (!email) { setLines([]); return; }
    fetch(`/api/checkout-live/statement?email=${encodeURIComponent(email)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => setLines(s ? s.owns : []))
      .catch(() => setLines([]));
  }, []);
  return (
    <div style={{ fontFamily: "system-ui, sans-serif", maxWidth: 680, margin: "0 auto", padding: "32px 16px" }}>
      <Head><title>Your purchase — FL Best Trainer</title><meta name="robots" content="noindex" /></Head>
      <h1>Thank you — here is what is on your account</h1>
      {lines === null && <p>Reading your account…</p>}
      {lines !== null && lines.length === 0 && (
        <p>Your payment is still settling, or nothing has settled yet. Your account page will show everything the moment it lands — nothing is lost.</p>
      )}
      {lines?.map((l) => <p key={l}>{l}</p>)}
      <p><a href="/checkout-live">Back to checkout (preview)</a></p>
    </div>
  );
}
