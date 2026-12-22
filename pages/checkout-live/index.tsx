// Checkout — PREVIEW, WIRED (S-B2a). Not linked from the live site.
// This page calls the live purchase engine through /api/checkout-live:
// doors are priced by the engine (price + reason shown BEFORE paying),
// payment happens at the provider (Stripe TEST mode on preview), and
// settlement lands only through the signed webhook. The routes answer
// 404 unless the preview env enables them (FLBT_WIRED_CHECKOUT).

import { useEffect, useState } from "react";
import Head from "next/head";

interface Door {
  door: string; label: string; price: number; list_price: number | null;
  reason: string; note: string;
}
interface Statement {
  owns: string[]; credit_basis: number | null; bridge_covered_cycles: number;
  next_cycle_charge: { amount: number; starts_at: string } | null;
}

const S = {
  page: { fontFamily: "system-ui, sans-serif", color: "#14201d", background: "#f2f7f5", minHeight: "100vh" } as const,
  band: { background: "#7c2d12", color: "#fff7ed", padding: "10px 16px", fontSize: 14 } as const,
  wrap: { maxWidth: 760, margin: "0 auto", padding: "0 16px 64px" } as const,
  h1: { fontSize: 28, margin: "24px 0 8px" } as const,
  p: { fontSize: 15.5, lineHeight: 1.55, margin: "6px 0" } as const,
  card: { background: "#fff", border: "1px solid #bfd8cf", borderRadius: 14, padding: 16, margin: "12px 0" } as const,
  btn: { display: "inline-block", background: "#0f766e", color: "#fff", border: "none", borderRadius: 10, padding: "10px 16px", fontSize: 15, fontWeight: 600, cursor: "pointer" } as const,
  price: { fontSize: 22, fontWeight: 700 } as const,
  reason: { background: "#fef9e7", border: "1px solid #d9a441", borderRadius: 10, padding: 12, margin: "10px 0", fontSize: 15, lineHeight: 1.5 } as const,
  note: { fontSize: 13.5, color: "#47635b" } as const,
  input: { fontSize: 15, padding: "9px 12px", borderRadius: 8, border: "1px solid #94a8a1", width: "100%", boxSizing: "border-box" } as const,
};

export default function CheckoutLive() {
  const [email, setEmail] = useState("");
  const [doors, setDoors] = useState<Door[] | null>(null);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("wired-checkout-email");
    if (saved) setEmail(saved);
  }, []);

  async function load() {
    setError(null);
    window.localStorage.setItem("wired-checkout-email", email);
    const [d, s] = await Promise.all([
      fetch(`/api/checkout-live/doors?email=${encodeURIComponent(email)}`),
      fetch(`/api/checkout-live/statement?email=${encodeURIComponent(email)}`),
    ]);
    if (!d.ok) { setError("The wired checkout is not enabled on this preview."); return; }
    setDoors((await d.json()).doors);
    if (s.ok) setStatement(await s.json());
  }

  async function pay(door: string) {
    setBusy(door); setError(null);
    const res = await fetch("/api/checkout-live/session", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, door }),
    });
    const body = await res.json();
    if (!res.ok) { setError(body.error ?? "checkout failed"); setBusy(null); return; }
    if (body.session_url) { window.location.href = body.session_url; return; }
    setError("The provider returned no payment page — nothing was charged.");
    setBusy(null);
  }

  return (
    <div style={S.page}>
      <Head><title>Checkout (wired preview) — FL Best Trainer</title><meta name="robots" content="noindex" /></Head>
      <div style={S.band}>PREVIEW — WIRED CHECKOUT · Stripe TEST mode · no real payment can happen here</div>
      <div style={S.wrap}>
        <h1 style={S.h1}>Checkout</h1>
        <p style={S.p}>Every price below is the engine&apos;s price for this buyer, with its reason printed before paying — the fairness rule, wired.</p>
        <div style={S.card}>
          <label style={S.p}>Buyer email (the preview buyer&apos;s account door)
            <input style={S.input} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="buyer@example.com" />
          </label>
          <p><button style={S.btn} onClick={load} disabled={!email}>See my doors</button></p>
          {error && <p style={{ color: "#b91c1c" }}>{error}</p>}
        </div>
        {statement && statement.owns.length > 0 && (
          <div style={S.card}>
            <h2 style={{ marginTop: 0 }}>On your account now</h2>
            {statement.owns.map((l) => <p key={l} style={S.p}>{l}</p>)}
            {statement.bridge_covered_cycles > 0 && (
              <p style={S.p}>Premium months covered by your bridge: {statement.bridge_covered_cycles}
                {statement.next_cycle_charge ? ` · your first own cycle is $${statement.next_cycle_charge.amount} from ${statement.next_cycle_charge.starts_at}` : ""}</p>
            )}
          </div>
        )}
        {doors?.map((d) => (
          <div key={d.door} style={S.card}>
            <div style={S.price}>{d.label} — ${d.price}{d.list_price && d.list_price !== d.price ? <span style={S.note}> (list ${d.list_price})</span> : null}</div>
            <div style={S.reason}>{d.reason}</div>
            <p style={S.note}>{d.note}</p>
            <button style={S.btn} onClick={() => pay(d.door)} disabled={busy !== null}>
              {busy === d.door ? "Opening the payment page…" : `Pay $${d.price}`}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
