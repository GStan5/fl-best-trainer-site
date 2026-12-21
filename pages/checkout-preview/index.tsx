// Checkout walk — PREVIEW (not linked from the live site, nothing
// here is live, no real payment can happen on this page).
//
// This is the customer path shape, end to end, on the real
// purchase-system engine: pick a door → see your price WITH its
// reason, before paying → pay (through the Stripe Adapter running
// on an in-process fake transport — no network, no real keys) →
// the payment settles only when a properly signed payment report
// comes back → your account shows what you now own.
//
// The driver is lib/purchase-system/preview-checkout.ts; this page
// only renders it. The older pages/purchase-preview harness (a
// scripted scenario driver) is a different tool and stays as it is.

import { useRef, useState } from "react";
import Head from "next/head";
import {
  PREVIEW_CHECKOUT_NOW,
  beginPreviewCheckout, completePreviewPayment, createPreviewWalk,
  previewDoorOptions,
  type PreviewCheckout, type PreviewDoorId, type PreviewWalk,
} from "../../lib/purchase-system/preview-checkout";

const DAY = 24 * 3600_000;
const NOW = PREVIEW_CHECKOUT_NOW + DAY; // one day after the account door — inside the first-week window
const fmtDay = (isoStr: string) =>
  new Date(isoStr).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

const S = {
  page: { fontFamily: "system-ui, sans-serif", color: "#14201d", background: "#f2f7f5", minHeight: "100vh" } as const,
  band: { background: "#0f3d33", color: "#eefaf5", padding: "14px 16px" } as const,
  wrap: { maxWidth: 760, margin: "0 auto", padding: "0 16px 64px" } as const,
  h1: { fontSize: 30, lineHeight: 1.15, margin: "24px 0 8px" } as const,
  h2: { fontSize: 20, margin: "28px 0 6px" } as const,
  p: { fontSize: 15.5, lineHeight: 1.55, margin: "6px 0" } as const,
  card: { background: "#fff", border: "1px solid #bfd8cf", borderRadius: 14, padding: 16, margin: "12px 0" } as const,
  chosen: { background: "#e8f6ef", border: "2px solid #0f766e", borderRadius: 14, padding: 16, margin: "12px 0" } as const,
  btn: { display: "inline-block", background: "#0f766e", color: "#fff", border: "none", borderRadius: 10, padding: "10px 16px", fontSize: 15, fontWeight: 600, cursor: "pointer", margin: "4px 6px 4px 0" } as const,
  btnAlt: { display: "inline-block", background: "#fff", color: "#14201d", border: "2px solid #0f3d33", borderRadius: 10, padding: "8px 14px", fontSize: 15, fontWeight: 600, cursor: "pointer", margin: "4px 6px 4px 0" } as const,
  note: { fontSize: 13.5, color: "#47635b" } as const,
  price: { fontSize: 22, fontWeight: 700 } as const,
  reason: { background: "#fef9e7", border: "1px solid #d9a441", borderRadius: 10, padding: 12, margin: "10px 0", fontSize: 15.5, lineHeight: 1.5 } as const,
  good: { background: "#dcfce7", border: "1px solid #16a34a", borderRadius: 10, padding: 12, margin: "10px 0" } as const,
  bad: { background: "#fee2e2", border: "1px solid #dc2626", borderRadius: 10, padding: 12, margin: "10px 0" } as const,
  li: { fontSize: 15.5, lineHeight: 1.55, margin: "4px 0" } as const,
};

export default function CheckoutPreview() {
  const walkRef = useRef<PreviewWalk | null>(null);
  if (!walkRef.current) walkRef.current = createPreviewWalk(PREVIEW_CHECKOUT_NOW);
  const walk = walkRef.current;

  const [checkout, setCheckout] = useState<PreviewCheckout | null>(null);
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0);

  const doors = previewDoorOptions(walk, NOW);

  const begin = async (door: PreviewDoorId) => {
    setBusy(true);
    try {
      setCheckout(await beginPreviewCheckout(walk, door, NOW));
    } finally {
      setBusy(false);
      setTick((t) => t + 1);
    }
  };

  const pay = async (outcome: "paid" | "declined", tamper = false) => {
    if (!checkout) return;
    setBusy(true);
    try {
      setCheckout(await completePreviewPayment(walk, checkout, outcome, NOW, { tamper }));
    } finally {
      setBusy(false);
      setTick((t) => t + 1);
    }
  };

  const st = checkout?.statement ?? null;

  return (
    <div style={S.page}>
      <Head>
        <title>Checkout — Preview Walk | FL Best Trainer</title>
        <meta name="robots" content="noindex" />
      </Head>
      <div style={S.band}>
        <div style={{ maxWidth: 760, margin: "0 auto", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <strong>PREVIEW — checkout walk</strong>
          <span style={{ fontSize: 13, opacity: 0.85 }}>Not live · a pretend customer · pretend money · no real payment is possible here</span>
        </div>
      </div>

      <div style={S.wrap}>
        <h1 style={S.h1}>Buying, the way you would actually do it.</h1>
        <p style={S.p}>
          You made your free account yesterday, so your first week is running. Below is everything you can
          buy, each at the price you are actually entitled to — and the reason for that price is printed
          with it, before you pay anything. That is the rule here: the best price you are entitled to,
          its reason in plain words, and no surprises at the register.
        </p>

        <h2 style={S.h2}>What would you like?</h2>
        {doors.map((d) => (
          <div key={d.door} style={checkout?.door === d.door ? S.chosen : S.card}>
            <p style={S.p}><strong>{d.label}</strong></p>
            <p style={S.price}>
              ${d.price}
              {d.list_price !== null && d.list_price !== d.price && (
                <span style={S.note}> — list price ${d.list_price}</span>
              )}
            </p>
            <div style={S.reason}>{d.reason}</div>
            <p style={S.note}>{d.note}</p>
            <button style={S.btn} disabled={busy} onClick={() => begin(d.door)}>
              Continue at ${d.price}
            </button>
          </div>
        ))}

        {checkout && checkout.status === "awaiting_payment" && (
          <>
            <h2 style={S.h2}>Your order</h2>
            <div style={S.card}>
              <p style={S.p}><strong>{checkout.label}</strong></p>
              <p style={S.price}>${checkout.price} today</p>
              <div style={S.reason}>{checkout.price_reason}</div>
              <p style={S.p}>{checkout.detail}</p>
              <p style={S.note}>
                In real life this button takes you to the payment page. In this preview the payment
                runs on pretend money, and you choose how the pretend card behaves:
              </p>
              <button style={S.btn} disabled={busy} onClick={() => pay("paid")}>Pay ${checkout.price} — card works</button>
              <button style={S.btnAlt} disabled={busy} onClick={() => pay("declined")}>Card is declined</button>
              <button style={S.btnAlt} disabled={busy} onClick={() => pay("paid", true)}>A forged payment report arrives</button>
            </div>
          </>
        )}

        {checkout && checkout.status === "settled" && st && (
          <>
            <h2 style={S.h2}>Done — here is what is yours now</h2>
            <div style={S.good}>{checkout.detail}</div>
            <div style={S.card}>
              <p style={S.p}><strong>On your account</strong></p>
              {st.owns.length > 0 ? (
                <ul style={{ margin: "6px 0", paddingLeft: 20 }}>
                  {st.owns.map((line, i) => <li key={i} style={S.li}>{line}</li>)}
                </ul>
              ) : (
                <p style={S.p}>Your purchase is recorded below; what it starts is in the membership lines.</p>
              )}
              {st.account.purchase_lines.map((l, i) => (
                <p key={i} style={S.p}>
                  {l.label} — ${l.amount_paid} on {l.date}. {l.reason}
                </p>
              ))}
              {st.credit_basis !== null && (
                <p style={S.p}>
                  <strong>${st.credit_basis} of what you paid stands as credit</strong> toward your first
                  annual premium — the full amount you paid, not a fraction of it.
                </p>
              )}
              {st.bridge_covered_cycles > 0 && (
                <p style={S.p}>
                  Your next {st.bridge_covered_cycles} membership cycles are covered by this purchase — no charge.
                </p>
              )}
              {st.account.membership_lines.map((l, i) => <p key={i} style={S.p}>{l}</p>)}
              {st.next_cycle_charge && (
                <p style={S.p}>
                  The first cycle you pay for yourself is <strong>${st.next_cycle_charge.amount}</strong>,
                  starting {fmtDay(st.next_cycle_charge.starts_at)}.
                </p>
              )}
              {!st.next_cycle_charge && st.bridge_covered_cycles > 0 && (
                <p style={S.p}>No cycle charge is due from you while those covered cycles run.</p>
              )}
            </div>
            <button style={S.btnAlt} onClick={() => window.location.reload()}>Start the walk over</button>
          </>
        )}

        {checkout && checkout.status === "payment_failed" && (
          <>
            <h2 style={S.h2}>That payment didn&apos;t go through</h2>
            <div style={S.bad}>{checkout.detail}</div>
            <p style={S.p}>
              Nothing was charged and nothing was added to your account. The price you saw —
              ${checkout.price}, with its reason — is still your price when you try again.
            </p>
            <button style={S.btn} disabled={busy} onClick={() => begin(checkout.door)}>Try again at ${checkout.price}</button>
          </>
        )}

        {checkout && checkout.status === "rejected_unverified" && (
          <>
            <h2 style={S.h2}>That report was turned away</h2>
            <div style={S.bad}>{checkout.detail}</div>
            <p style={S.p}>
              A payment only counts here when the payment company&apos;s signed report checks out.
              Anything else settles nothing — that is what keeps a forged report from putting
              purchases on anyone&apos;s account.
            </p>
            <button style={S.btn} disabled={busy} onClick={() => pay("paid")}>Let the real payment report arrive</button>
          </>
        )}

        <p style={{ ...S.note, marginTop: 32 }}>
          Preview only. The prices, the reasons, the settlement, and the account statement above are all
          computed by the real purchase system; the money is pretend, the payment company is simulated
          inside this page, and nothing here touches a live account, a real card, or an inbox.
        </p>
      </div>
    </div>
  );
}
