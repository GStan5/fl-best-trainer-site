// Purchase system — PREVIEW driver (not linked from the live site, nothing
// here is live). Builds Phases 1–4 of purchase-system-plan-2026-12-10.md
// behind the real record shapes, with mock state:
//   Phase 1 — the entitlement resolver + fairness rules AS DECIDED (G96):
//     the window opens only at a door, checkout never creates one, best
//     entitled price with its reason, one-per-person enforced at payment,
//     direct buyers pay list with the doors shown (trial first).
//   Phase 2 — the Flagship cash guarantee: hoop + Day-42 retest verdict read
//     from the workout engine; one-tap claim inside 30 days of the result.
//   Phase 3 — referrals: first-touch link attribution, purchases count,
//     side plan per buying friend, the $10 thank-you that vests on the buy.
//   Phase 4 — promo machinery (ADMIN surface only in preview; the calendar
//     publishes at launch): quarterly $999 windows, eligibility, and the
//     30-day price-protection report + issuing.
// The clock is simulated so a whole journey fits in one sitting.

import { useRef, useState } from "react";
import Head from "next/head";
import { PROMO_CALENDAR, PURCHASE_CONFIG as C, SIDE_PLAN_SHELF } from "../../lib/purchase-system/config";
import {
  completeStarter, createAccount, createRegistry, downloadGuide,
  getPerson, startStarter, startTrial, completeTrial,
} from "../../lib/purchase-system/spine";
import {
  checkout, directBuySurface, lapsedStatement, refundPurchase, resolvePrice,
} from "../../lib/purchase-system/resolver";
import {
  claimGuarantee, createGuaranteeBook, evaluateGuarantee,
  type TrainingEvidence,
} from "../../lib/purchase-system/guarantee";
import {
  accountStatement, attributeAccountCreation, onFlagshipPurchase,
  onPurchaseRefunded, recordReferralTouch, redeemGrant,
} from "../../lib/purchase-system/referral";
import {
  activePromoWindow, issuePriceProtection, priceProtectionReport, promoEligibility,
} from "../../lib/purchase-system/promo";
import {
  createDirectBuyer, PS_DEMO_EMAIL, PS_DEMO_NOW, PS_FARMER_ALT_EMAIL,
  PS_FRIEND_EMAIL, PS_MEMBER_EMAIL, PS_SPOUSE_EMAIL,
} from "../../lib/purchase-system/mock";
import type { Person, Registry } from "../../lib/purchase-system/types";

const DAY = 24 * 3600_000;
const fmt = (t: number) => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const fmtD = (isoStr: string | null) => (isoStr ? new Date(isoStr).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");

const S = {
  page: { fontFamily: "system-ui, sans-serif", color: "#1c1917", background: "#fafaf9", minHeight: "100vh" } as const,
  wrap: { maxWidth: 920, margin: "0 auto", padding: "0 16px 64px" } as const,
  band: { background: "#1c1917", color: "#fafaf9", padding: "14px 16px" } as const,
  h1: { fontSize: 30, lineHeight: 1.15, margin: "24px 0 8px" } as const,
  h2: { fontSize: 21, margin: "30px 0 6px" } as const,
  p: { fontSize: 15.5, lineHeight: 1.5, margin: "6px 0" } as const,
  card: { background: "#fff", border: "1px solid #d6d3d1", borderRadius: 12, padding: 16, margin: "12px 0" } as const,
  btn: { display: "inline-block", background: "#1d4ed8", color: "#fff", border: "none", borderRadius: 10, padding: "9px 14px", fontSize: 14.5, fontWeight: 600, cursor: "pointer", margin: "4px 6px 4px 0" } as const,
  btnAlt: { display: "inline-block", background: "#fff", color: "#1c1917", border: "2px solid #1c1917", borderRadius: 10, padding: "7px 12px", fontSize: 14.5, fontWeight: 600, cursor: "pointer", margin: "4px 6px 4px 0" } as const,
  note: { fontSize: 13.5, color: "#57534e" } as const,
  price: { fontSize: 18, fontWeight: 700 } as const,
  warn: { background: "#fef3c7", border: "1px solid #f59e0b", borderRadius: 10, padding: 12, margin: "10px 0" } as const,
  good: { background: "#dcfce7", border: "1px solid #16a34a", borderRadius: 10, padding: 12, margin: "10px 0" } as const,
  pre: { background: "#1c1917", color: "#e7e5e4", borderRadius: 10, padding: 12, fontSize: 12, overflowX: "auto" as const, lineHeight: 1.5, whiteSpace: "pre-wrap" as const },
};

const fullBlock = (n: number) =>
  Array.from({ length: n }, () => ({ prescribedSets: 9, loggedSets: 9, boundaryStop: false }));
const VARS = [
  { direction: "higher_better" as const, floor: null },
  { direction: "higher_better" as const, floor: null },
  { direction: "higher_better" as const, floor: null },
];

export default function PurchasePreview() {
  const regRef = useRef<Registry | null>(null);
  if (!regRef.current) regRef.current = createRegistry();
  const reg = regRef.current;
  const bookRef = useRef(createGuaranteeBook());

  const [, setTick] = useState(0);
  const bump = () => setTick((t) => t + 1);
  const [now, setNow] = useState(PS_DEMO_NOW);
  const [log, setLog] = useState<string[]>(["Preview ready. The visitor below has done nothing yet — every door is untried."]);
  const [cardId, setCardId] = useState("card-visitor-1");
  const [chosenPlan, setChosenPlan] = useState<string>(SIDE_PLAN_SHELF[0].id);
  const [evidence, setEvidence] = useState<TrainingEvidence>({ baselineRecorded: false, blockSessions: [], retest: null });

  const say = (line: string) => setLog((l) => [line, ...l].slice(0, 14));
  const advance = (to: number, label: string) => { setNow(to); say(`Clock → ${fmt(to)} (${label}).`); };

  const visitor: Person | null = (() => {
    const id = reg.email_to_person[PS_DEMO_EMAIL];
    return id ? reg.persons[id] : null;
  })();
  const member: Person | null = (() => {
    const id = reg.email_to_person[PS_MEMBER_EMAIL];
    return id ? reg.persons[id] : null;
  })();
  const friend: Person | null = (() => {
    const id = reg.email_to_person[PS_FRIEND_EMAIL];
    return id ? reg.persons[id] : null;
  })();
  const farmer: Person | null = (() => {
    const id = reg.email_to_person[PS_FARMER_ALT_EMAIL];
    return id ? reg.persons[id] : null;
  })();
  const spouse: Person | null = (() => {
    const id = reg.email_to_person[PS_SPOUSE_EMAIL];
    return id ? reg.persons[id] : null;
  })();
  // The direct-buyer panel's person: a fixed no-entitlement record (M1) —
  // never the live visitor, whose doors would leak into the panel.
  const directBuyerRef = useRef<Person | null>(null);
  if (!directBuyerRef.current) directBuyerRef.current = createDirectBuyer(PS_DEMO_NOW);
  const directBuyer = directBuyerRef.current;

  const lastPurchase = visitor?.purchases[visitor.purchases.length - 1] ?? null;
  const guarantee = visitor && lastPurchase
    ? evaluateGuarantee(bookRef.current, visitor, lastPurchase.purchase_id, evidence, now)
    : null;

  const doCheckout = (product: "package" | "program_only") => {
    if (!visitor) { say("Checkout refused: no account exists. Accounts are made at a door — checkout never creates one (or a window)."); return; }
    try {
      const out = checkout(reg, visitor.person_id, product, cardId, now);
      say(`Bought ${product === "package" ? "Flagship package" : "program only"} at $${out.resolved.price} (${out.resolved.state}). ${out.resolved.reason}`);
      if (out.window_voided_reason) say(`⚠ Window voided BEFORE payment: ${out.window_voided_reason}`);
      if (out.benefit_of_doubt_note) say(`Note: ${out.benefit_of_doubt_note}`);
      const counted = onFlagshipPurchase(reg, visitor, out.purchase, chosenPlan, now);
      if (counted.counted) say(`Referral counted for the member who sent this buyer: +1 side-plan unlock (${counted.grant?.plan_id ?? "banked"}), both $10 thank-yous vested.`);
      bump();
    } catch (e) { say(`Checkout refused: ${(e as Error).message}`); }
  };

  const promoNow = activePromoWindow(now);

  return (
    <div style={S.page}>
      <Head>
        <title>Purchase System — Preview Driver | FL Best Trainer</title>
        <meta name="robots" content="noindex" />
      </Head>
      <div style={S.band}>
        <div style={{ maxWidth: 920, margin: "0 auto", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <strong>FL Best Trainer — Purchase System (Preview)</strong>
          <span style={{ fontSize: 13, opacity: 0.8 }}>Preview driver — not live · mock state · no real payments</span>
        </div>
      </div>

      <div style={S.wrap}>
        <h1 style={S.h1}>The whole purchase system, walkable.</h1>
        <p style={S.p}>
          One visitor, one clock. Doors open the first-week window — checkout never does.
          Prices below are computed by the one resolver, each with its reason.
          Simulated now: <strong>{fmt(now)}</strong>
        </p>
        <div>
          <button style={S.btnAlt} onClick={() => advance(now + DAY, "+1 day")}>+1 day</button>
          <button style={S.btnAlt} onClick={() => advance(now + 8 * DAY, "+8 days — window lapses")}>+8 days</button>
          <button style={S.btnAlt} onClick={() => advance(now + 30 * DAY, "+30 days")}>+30 days</button>
          <button style={S.btnAlt} onClick={() => advance(new Date(PROMO_CALENDAR[0].opens_at).getTime() + DAY, "inside the January promo week")}>Jump to January promo week</button>
          <button style={S.btnAlt} onClick={() => window.location.reload()}>Reset the whole demo</button>
        </div>

        {/* ——— Phase 1: doors + resolver ——— */}
        <h2 style={S.h2}>Phase 1 — Doors and the resolver</h2>
        <div style={S.card}>
          <p style={S.p}><strong>The visitor</strong> ({PS_DEMO_EMAIL})</p>
          <button style={S.btn} onClick={() => { downloadGuide(reg, PS_DEMO_EMAIL, now); say("Guide downloaded — a door. The first-week window opens NOW, at the door, not at any checkout."); bump(); }}>Download the free guide (door)</button>
          <button style={S.btn} onClick={() => { createAccount(reg, "acct-visitor", PS_DEMO_EMAIL, now); say("Account created on the landing page — the other door. If the guide already opened the window, this changes nothing: once per person, never re-opened."); bump(); }}>Create account (door)</button>
          <button style={S.btnAlt} onClick={() => { if (visitor) { startTrial(reg, visitor, now); say("Trial started. Started inside the window, it ARMS the $763 lock; started after, it runs with no lock."); bump(); } }}>Start the 4-week trial</button>
          <button style={S.btnAlt} onClick={() => { if (visitor) { completeTrial(reg, visitor, now); say("Trial complete. An armed lock opens its 48-hour return."); bump(); } }}>Complete the trial</button>
          <button style={S.btnAlt} onClick={() => { if (visitor) { startStarter(reg, visitor, now); completeStarter(reg, visitor, now); say("Starter finished — the completer price is earned, with no clock on it."); bump(); } }}>Finish Starter (the road back)</button>

          {visitor ? (
            <>
              <pre style={S.pre}>{JSON.stringify({
                window: visitor.window && { opened: fmtD(visitor.window.opened_at), closes: fmtD(visitor.window.closes_at), door: visitor.window.door, consumed: !!visitor.window.consumed_at },
                lock: visitor.lock && { price: visitor.lock.locked_package_price, status: visitor.lock.status, return_closes: fmtD(visitor.lock.return_closes_at) },
                trial: visitor.trial && { started: fmtD(visitor.trial.started_at), completed: fmtD(visitor.trial.completed_at) },
                starter_completed: fmtD(visitor.starter?.completed_at ?? null),
              }, null, 1)}</pre>
              <p style={S.price}>
                Package: ${resolvePrice(visitor, "package", now).price}{" "}
                <span style={S.note}>({resolvePrice(visitor, "package", now).state}) — {resolvePrice(visitor, "package", now).reason}</span>
              </p>
              <p style={S.price}>
                Program only: ${resolvePrice(visitor, "program_only", now).price}{" "}
                <span style={S.note}>({resolvePrice(visitor, "program_only", now).state}) — {resolvePrice(visitor, "program_only", now).reason}</span>
              </p>
              <p style={S.note}>Program-only in the window is ${C.program_only_window_price} — the same first-week deal as the package (decided 2026-12-11). After the week, ${C.program_only_window_price} is earned only by finishing Starter, and the finisher's never expires. Program-only stays unadvertised; the package + premium pair is the hero offer.</p>
              {lapsedStatement(visitor, now) && <div style={S.warn}>{lapsedStatement(visitor, now)}</div>}
            </>
          ) : <p style={S.note}>No person record yet — the resolver has nobody to price. Take a door.</p>}
        </div>

        <div style={S.card}>
          <p style={S.p}><strong>Checkout</strong> — the account is ensured, the best ENTITLED price is applied with its reason before payment, and one-per-person is checked at the card. Checkout never opens a window.</p>
          <p style={S.p}>
            Payment card (type a new id for a new card; reuse an id to reuse that card):{" "}
            <input value={cardId} onChange={(e) => setCardId(e.target.value)} style={{ padding: 6, borderRadius: 8, border: "1px solid #a8a29e" }} />
          </p>
          {visitor && (
            <>
              <p style={S.price}>
                You will pay: package ${resolvePrice(visitor, "package", now).price}{" "}
                <span style={S.note}>— {resolvePrice(visitor, "package", now).reason}</span>
              </p>
              <p style={S.price}>
                You will pay: program only ${resolvePrice(visitor, "program_only", now).price}{" "}
                <span style={S.note}>— {resolvePrice(visitor, "program_only", now).reason}</span>
              </p>
            </>
          )}
          <button style={S.btn} onClick={() => doCheckout("package")}>Buy the package</button>
          <button style={S.btnAlt} onClick={() => doCheckout("program_only")}>Buy program only</button>
          {visitor && visitor.purchases.length > 0 && (
            <pre style={S.pre}>{visitor.purchases.map((x) => `${fmtD(x.purchased_at)} — ${x.product} $${x.price_paid} via ${x.price_state} on ${x.payment_identity_id}${x.refunded_at ? " (refunded)" : ""}${x.ownership_ended_at ? " (ownership ended — guarantee)" : ""}`).join("\n")}</pre>
          )}
          <p style={S.note}>
            The price and its reason print BEFORE payment (G96) — checkout applies the best entitled price, and the
            one-per-person check runs at the card, before anything is charged.
          </p>
        </div>

        <div style={S.card}>
          <p style={S.p}><strong>Payment enforcement — walkable</strong> (the farming VOID and the household benefit-of-the-doubt, both live from these buttons)</p>
          <p style={S.p}>
            <strong>Step 1:</strong> the visitor takes a door above and buys the package in the window on{" "}
            <strong>card-visitor-1</strong> (the default card). <strong>Step 2:</strong> create the farmer — a second
            account the spine ties to the same human (shared email signal), holding a fresh window of his own.{" "}
            <strong>Step 3:</strong> the farmer tries to spend the window a second time on the same card.
          </p>
          <button style={S.btnAlt} onClick={() => {
            const f = createAccount(reg, "acct-farmer", PS_FARMER_ALT_EMAIL, now);
            if (!f.emails.includes(PS_DEMO_EMAIL)) f.emails.push(PS_DEMO_EMAIL);
            say("Farmer created: a second account with a fresh window — and the visitor's own email sits on his record too, so the spine's signals tie him to the same human who already used a window on card-visitor-1.");
            bump();
          }}>Create the farmer (second account, same human)</button>
          <button style={S.btn} onClick={() => {
            if (!farmer) { say("Create the farmer first."); return; }
            try {
              const out = checkout(reg, farmer.person_id, "package", "card-visitor-1", now);
              if (out.window_voided_reason) say(`VOID — the window price was corrected BEFORE payment: the farmer pays $${out.resolved.price} (${out.resolved.state}). ${out.window_voided_reason}`);
              else say(`Farmer bought at $${out.resolved.price} (${out.resolved.state}) — no void. (The void needs a prior window purchase on card-visitor-1 by the same human: do Step 1 first.)`);
              bump();
            } catch (e) { say(`Farmer checkout refused: ${(e as Error).message}`); }
          }}>Farmer buys in-window on card-visitor-1</button>
          <p style={S.p}>
            The other path: a genuinely <em>different</em> person — a spouse — pays with the same household card.
            Different human, conflicting signals: the price stands, flagged for monthly review.
          </p>
          <button style={S.btnAlt} onClick={() => {
            const sp = createAccount(reg, "acct-spouse", PS_SPOUSE_EMAIL, now);
            try {
              const out = checkout(reg, sp.person_id, "package", "card-visitor-1", now);
              say(out.benefit_of_doubt_note
                ? `Spouse bought at $${out.resolved.price} — her own window price STANDS. ${out.benefit_of_doubt_note}`
                : `Spouse bought at $${out.resolved.price} (${out.resolved.state}) — no prior window use on this card to conflict with.`);
              bump();
            } catch (e) { say(`Spouse checkout refused: ${(e as Error).message}`); }
          }}>Spouse buys on the shared household card</button>
          {spouse && spouse.purchases.length > 0 && (
            <pre style={S.pre}>{spouse.purchases.map((x) => `spouse — ${x.product} $${x.price_paid} via ${x.price_state} on ${x.payment_identity_id}`).join("\n")}</pre>
          )}
          {farmer && farmer.purchases.length > 0 && (
            <pre style={S.pre}>{farmer.purchases.map((x) => `farmer — ${x.product} $${x.price_paid} via ${x.price_state} on ${x.payment_identity_id}`).join("\n")}</pre>
          )}
        </div>

        <div style={S.card}>
          <p style={S.p}><strong>The direct buyer</strong> — a fixed record with NO door behind them and no entitlement of any kind (never the live visitor, whose doors would leak into this panel). Arrives at the register: list price, and the doors shown, trial first (the trial is the bridge into the program + membership pair).</p>
          {(() => {
            const surface = directBuySurface(directBuyer, "package", now);
            return (
              <>
                <p style={S.price}>${surface.resolved.price} <span style={S.note}>({surface.resolved.state}) — {surface.resolved.reason}</span></p>
                {surface.doors.map((d) => (
                  <p key={d.id} style={S.p}><strong>{d.title}.</strong> {d.line}</p>
                ))}
                {promoNow && <p style={S.p}>A published promo week is open now ({promoNow.id}) — but the promo is for people whose window lapsed unused; a no-record buyer still resolves list above, exactly as the resolver composes it.</p>}
              </>
            );
          })()}
        </div>

        {/* ——— Phase 2: guarantee ——— */}
        <h2 style={S.h2}>Phase 2 — The Flagship cash guarantee</h2>
        <div style={S.card}>
          <p style={S.p}>
            Flagship only, first retest only: baseline + 12 fully logged workouts + the Day-42 retest, and if NOTHING
            improved, a full cash refund of what was paid — one tap, within 30 days of the retest result. The training
            record below is SIMULATED evidence (the buttons set it); the completion counts and the improvement
            verdict are computed by the workout engine&apos;s own classifiers on that evidence, not re-judged here.
          </p>
          <button style={S.btnAlt} onClick={() => { setEvidence({ baselineRecorded: true, blockSessions: fullBlock(12), retest: null }); say("Training record set: baseline recorded, 12 of 12 workouts fully logged."); }}>Log the full block (12/12)</button>
          <button style={S.btnAlt} onClick={() => { setEvidence((e) => ({ ...e, blockSessions: fullBlock(9) })); say("Training record set: only 9 of 12 workouts logged — the hoop is not met."); }}>Log a partial block (9/12)</button>
          <button style={S.btnAlt} onClick={() => { setEvidence((e) => ({ ...e, retest: { submittedAt: new Date(now).toISOString(), isFirstRetest: true, variables: VARS, baseline: [6, 20, 30], retest: [6, 20, 30] } })); say("First (Day-42) retest submitted: every number flat."); }}>Retest — nothing improved</button>
          <button style={S.btnAlt} onClick={() => { setEvidence((e) => ({ ...e, retest: { submittedAt: new Date(now).toISOString(), isFirstRetest: true, variables: VARS, baseline: [6, 20, 30], retest: [9, 20, 30] } })); say("First (Day-42) retest submitted: chair stands improved 6 → 9. Any one improvement is progress."); }}>Retest — one number improved</button>
          <button style={S.btnAlt} onClick={() => { setEvidence((e) => ({ ...e, retest: { submittedAt: new Date(now).toISOString(), isFirstRetest: false, variables: VARS, baseline: [6, 20, 30], retest: [6, 20, 30] } })); say("A LATER retest submitted, flat: later retests belong to the membership guarantee — they never open this claim."); }}>Retest — a later one, flat</button>
          {guarantee ? (
            <>
              <p style={S.price}>Guarantee state: {guarantee.status}
                {guarantee.claim_closes_at && <span style={S.note}> — claim by {fmtD(guarantee.claim_closes_at)}</span>}
              </p>
              {guarantee.status === "eligible" && (
                <button style={S.btn} onClick={() => {
                  try {
                    const c = claimGuarantee(reg, bookRef.current, visitor!.person_id, lastPurchase!.purchase_id, evidence, now);
                    say(`Claim settled: $${c.refund_amount} cash back to the original payment method (the adopted remedy; in this preview the payout rail is a seam — no real money moves). ${c.effects.join(" ")}`);
                    bump();
                  } catch (e) { say(`Claim refused: ${(e as Error).message}`); }
                }}>Claim the cash refund (one tap)</button>
              )}
              {guarantee.status === "settled" && <div style={S.good}>Settled: ${guarantee.refund_amount} refunded. {guarantee.effects.join(" ")}</div>}
              {guarantee.status === "progress_made" && <div style={S.good}>Progress was made — that is the program working. No claim, and the encouragement path runs instead.</div>}
              {guarantee.status === "not_first_retest" && <div style={S.warn}>Not the first retest — this guarantee keys to the first retest only. Later retests are judged by the membership guarantee instead.</div>}
            </>
          ) : <p style={S.note}>Buy Flagship (checkout above) to give the guarantee a purchase to judge.</p>}
        </div>

        {/* ——— Phase 3: referral ——— */}
        <h2 style={S.h2}>Phase 3 — Referrals</h2>
        <div style={S.card}>
          <p style={S.p}>
            A member&apos;s standing link. The friend arrives, makes an account — both sides immediately SEE a pending
            $10 thank-you — and only the friend&apos;s first Flagship purchase counts: the member earns a free side plan,
            and both $10s become real in-store credit. The friend pays the identical price as anyone (never a discount).
          </p>
          <button style={S.btn} onClick={() => { createAccount(reg, "acct-member", PS_MEMBER_EMAIL, now); say(`Member created. Their standing link code: ${getPerson(reg, reg.email_to_person[PS_MEMBER_EMAIL]).referral.code}.`); bump(); }}>Create the member</button>
          <button style={S.btn} onClick={() => {
            if (!member) { say("Create the member first."); return; }
            recordReferralTouch(reg, member.referral.code, PS_FRIEND_EMAIL, now);
            const f = createAccount(reg, "acct-friend", PS_FRIEND_EMAIL, now);
            const att = attributeAccountCreation(reg, f, member.referral.code, now);
            say(att.attributed
              ? "Friend arrived on the link and made an account: attribution written (first touch), and both accounts now show the pending $10 thank-you. Nothing is earned yet — a fake account earns $0."
              : "Friend made an account, but attribution did NOT attach (already attributed, or a self-referral) — no pending thank-you was created.");
            bump();
          }}>Friend arrives on the link + makes an account</button>
          <p style={S.p}>
            The member&apos;s side-plan CHOICE (G97: a free side plan <em>of their choice</em> — the page passes it
            through, never hard-wires it):{" "}
            <select value={chosenPlan} onChange={(e) => setChosenPlan(e.target.value)} style={{ padding: 6, borderRadius: 8, border: "1px solid #a8a29e" }}>
              {SIDE_PLAN_SHELF.map((pl) => <option key={pl.id} value={pl.id}>{pl.name}</option>)}
            </select>
          </p>
          <button style={S.btn} onClick={() => {
            if (!friend) { say("Bring the friend in first."); return; }
            try {
              const out = checkout(reg, friend.person_id, "package", "card-friend-1", now);
              const counted = onFlagshipPurchase(reg, friend, out.purchase, chosenPlan, now);
              say(counted.counted
                ? `Friend bought at $${out.resolved.price} — the identical price anyone pays. Referral counted: member +1 buying friend, side-plan unlock granted — the member's chosen plan (${counted.grant?.plan_id ?? "banked"}), both $10 thank-yous vested.`
                : `Friend bought at $${out.resolved.price} — not a counted referral (not a first purchase, or unattributed).`);
              bump();
            } catch (e) { say(`Friend checkout refused: ${(e as Error).message}`); }
          }}>Friend buys Flagship</button>
          <button style={S.btnAlt} onClick={() => {
            if (!member || !friend) return;
            const grant = member.referral.grants.find((g) => g.status === "granted");
            if (grant) { redeemGrant(reg, member.person_id, grant.grant_id, now); say(`Member redeemed the unlock (${grant.plan_id ?? "banked"}). Delivered rewards are never clawed back after this.`); bump(); }
            else say("No unredeemed unlock to redeem.");
          }}>Member redeems the side-plan unlock</button>
          <button style={S.btnAlt} onClick={() => {
            if (!friend) return;
            const buy = friend.purchases[friend.purchases.length - 1];
            if (!buy) { say("The friend has no purchase to refund."); return; }
            refundPurchase(reg, friend.person_id, buy.purchase_id, now);
            const back = onPurchaseRefunded(reg, friend, buy, now);
            say(back.steppedBack
              ? "Friend fully refunded BEFORE the reward was used: the counter steps back, the unused unlock and the vested $10s are revoked."
              : "Friend fully refunded — but a delivered reward is never clawed back, so the member keeps everything.");
            bump();
          }}>Refund the friend (step-back test)</button>
          {member && (
            <>
              <p style={S.p}><strong>Member statement:</strong> {accountStatement(member).referral_summary}</p>
              <pre style={S.pre}>{JSON.stringify({
                grants: member.referral.grants.map((g) => ({ plan: g.plan_id, banked: g.banked, status: g.status })),
                member_credits: accountStatement(member).credit_lines,
                member_vested: accountStatement(member).vested_balance_by_type,
              }, null, 1)}</pre>
            </>
          )}
          {friend && (
            <>
              <p style={S.price}>
                Friend&apos;s package price: ${resolvePrice(friend, "package", now).price}{" "}
                <span style={S.note}>({resolvePrice(friend, "package", now).state}) — {resolvePrice(friend, "package", now).reason}</span>
              </p>
              <p style={S.note}>Rendered from the same resolver as everyone else — referral state never enters the price path, so the friend pays the identical price (P8).</p>
              <pre style={S.pre}>{JSON.stringify({
                friend_credits: accountStatement(friend).credit_lines,
              }, null, 1)}</pre>
            </>
          )}
        </div>

        {/* ——— Phase 4: promo admin ——— */}
        <h2 style={S.h2}>Phase 4 — Promo machinery (admin surface only)</h2>
        <div style={S.card}>
          <p style={S.p}>
            The published calendar is config: four 7-day windows a year at ${C.promo_package_price} (package only in v1).
            In preview it lives here, in the driver — customers see it only at launch, when it publishes on the
            Flagship page. The promo never beats an entitlement and is never quoted to someone holding a better price.
          </p>
          <pre style={S.pre}>{PROMO_CALENDAR.map((w) => `${w.id}: ${fmtD(w.opens_at)} → ${fmtD(w.closes_at)}`).join("\n")}</pre>
          <p style={S.p}>Right now: {promoNow ? <strong>the {promoNow.id} window is OPEN</strong> : "no promo window is open"}.</p>
          {visitor && <p style={S.p}>Visitor promo eligibility: {promoEligibility(visitor, now).eligible ? "ELIGIBLE" : `not eligible (${promoEligibility(visitor, now).failed.join("; ")})`}</p>}
          {PROMO_CALENDAR.map((w) => {
            const rep = priceProtectionReport(reg, w);
            return (
              <p key={w.id} style={S.p}>
                {w.id} price protection owed: {rep.count} buyer(s), ${rep.dollars}
                {rep.count > 0 && (
                  <button style={S.btnAlt} onClick={() => { const issued = issuePriceProtection(reg, w, now); say(`Auto-issue ran for ${w.id}: ${issued.length} price-protection credit(s) — $${C.package_list_price - C.promo_package_price} each, as membership credit (G71: credit, never cash). At launch this fires BY ITSELF the moment the window opens; this button only stands in for that moment in the preview.`); bump(); }}>Run the auto-issue</button>
                )}
              </p>
            );
          })}
          <p style={S.note}>
            Protection rule: anyone who bought the package at list within {C.price_protection_days} days before a window
            opens gets the ${C.package_list_price - C.promo_package_price} difference as membership credit, automatically —
            countable here before every window, so the cost is never a surprise.
          </p>
        </div>

        <h2 style={S.h2}>What just happened</h2>
        <div style={S.card}>
          {log.map((line, i) => <p key={i} style={S.p}>{line}</p>)}
        </div>
      </div>
    </div>
  );
}
