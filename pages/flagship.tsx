// Independent for Life — Flagship landing page (PREVIEW only; not linked
// from the live site's navigation, nothing here is live). Implements the
// merged hero flow: brief 2026-12-10 §6 + lock-in review 2026-12-10 §3,
// adopted by Gavin's tap 2026-12-10 10:08 EST.
//
// Page order: daily-life problem → "Find your numbers" test hook → what
// Flagship is → how prove-it works → Flagship + membership pair → plain
// prices with the guarantee → claim step (create account → 7-day $763
// window, purchase link in-account AND marked as emailed — email is a
// seam, nothing is sent) → buy, or start the 4-week trial (arms the price
// lock) → 48-hour locked-price return → lapse → choice screen at list →
// Starter as the road back → free guide, last resort.
//
// The bottom panel is the preview driver: it shows the flow state and the
// price_lock record as data, and its buttons advance a simulated clock so
// the whole flow can be walked in one sitting. No database, no real email,
// no real checkout — purchase buttons record the purchase-system engine's
// own purchase record (with its bridge grant) in the page's state.
// Zero-contact throughout: every action is a button on this page.

import { useMemo, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import {
  applyTime, buyPackage, buyProgramOnly, captureGuide, completeStarter, completeTrial,
  createAccount, packagePriceFor, packagePriceReason, priceBoardLines, programOnlyPriceFor,
  programOnlyPriceReason, starterCompletionPrice, starterOfferLines, startTrial, takeStarter,
} from "../lib/hero-flow/flow";
import { FLOW_CONFIG as C } from "../lib/hero-flow/config";
import { latestPurchaseRecord } from "../lib/hero-flow/purchase-bridge";
import { DEMO_ACCOUNT_ID, DEMO_EMAIL, DEMO_NOW, demoInitialState } from "../lib/hero-flow/mock";
import type { FlowState } from "../lib/hero-flow/types";

const DAY = 24 * 3600_000;
const HOUR = 3600_000;
const fmtDate = (isoStr: string | null) =>
  isoStr ? new Date(isoStr).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";

const S = {
  page: { fontFamily: "system-ui, sans-serif", color: "#1c1917", background: "#fafaf9", minHeight: "100vh" } as const,
  wrap: { maxWidth: 880, margin: "0 auto", padding: "0 16px 64px" } as const,
  band: { background: "#1c1917", color: "#fafaf9", padding: "14px 16px" } as const,
  h1: { fontSize: 34, lineHeight: 1.15, margin: "28px 0 10px" } as const,
  h2: { fontSize: 24, margin: "36px 0 8px" } as const,
  p: { fontSize: 17, lineHeight: 1.55, margin: "8px 0" } as const,
  card: { background: "#fff", border: "1px solid #d6d3d1", borderRadius: 12, padding: 18, margin: "16px 0" } as const,
  price: { fontSize: 20, fontWeight: 700 } as const,
  btn: { display: "inline-block", background: "#1d4ed8", color: "#fff", border: "none", borderRadius: 10, padding: "12px 20px", fontSize: 16, fontWeight: 600, cursor: "pointer", margin: "6px 8px 6px 0" } as const,
  btnAlt: { display: "inline-block", background: "#fff", color: "#1c1917", border: "2px solid #1c1917", borderRadius: 10, padding: "10px 18px", fontSize: 16, fontWeight: 600, cursor: "pointer", margin: "6px 8px 6px 0" } as const,
  note: { fontSize: 14, color: "#57534e" } as const,
  banner: { background: "#fef3c7", border: "1px solid #f59e0b", borderRadius: 12, padding: 16, margin: "16px 0" } as const,
  owned: { background: "#dcfce7", border: "1px solid #16a34a", borderRadius: 12, padding: 16, margin: "16px 0" } as const,
  pre: { background: "#1c1917", color: "#e7e5e4", borderRadius: 10, padding: 14, fontSize: 12.5, overflowX: "auto" as const, lineHeight: 1.5 } as const,
};

export default function FlagshipLanding() {
  const [state, setState] = useState<FlowState>(() => demoInitialState());
  const [now, setNow] = useState<number>(DEMO_NOW);
  const [emailInput, setEmailInput] = useState("");

  const pkgPrice = useMemo(() => packagePriceFor(state, now), [state, now]);
  const poPrice = useMemo(() => programOnlyPriceFor(state, now), [state, now]);
  const advance = (to: number) => {
    setNow(to);
    setState((s) => applyTime(s, to));
  };

  const stageLabel: Record<FlowState["stage"], string> = {
    landing: "Reading the page — no account yet",
    window_open: `Account created — your $${C.window_package_price} window is open`,
    window_closed: "Your 7-day window closed — the trial and list prices remain",
    trial_active: state.price_lock?.status === "armed"
      ? `Trial running — your $${state.price_lock.locked_package_price} price is locked`
      : "Trial running (started after the window — no lock held)",
    return_window: `Trial complete — your locked $${state.price_lock?.locked_package_price} is held for 48 hours`,
    choice_list: "Choice screen — list prices",
    owned: "You own Flagship",
    starter_active: "Starter started — the road back to the completer price",
    starter_completed: "Starter finished — the completer price is live, with no clock on it",
    guide_captured: "Guide requested — its download opened your first-week window (preview seam — nothing is sent)",
  };

  return (
    <div style={S.page}>
      <Head>
        <title>Independent for Life — Flagship | FL Best Trainer (Preview)</title>
        <meta name="robots" content="noindex" />
      </Head>
      <div style={S.band}>
        <div style={{ maxWidth: 880, margin: "0 auto", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <strong>FL Best Trainer — Independent for Life</strong>
          <span style={{ fontSize: 13, opacity: 0.8 }}>Preview — not live</span>
        </div>
      </div>

      <div style={S.wrap}>
        {/* 1 — The problem, in daily life */}
        <h1 style={S.h1}>Strong enough for the life you actually live.</h1>
        <p style={S.p}>
          Getting up from a low chair without pushing off the arms. Carrying the
          groceries in one trip. Catching yourself on uneven ground instead of
          going down. Those three things — standing up, carrying, balance — are
          what decide whether you stay independent. And all three can be
          trained, measured, and improved.
        </p>

        {/* 2 — Find your numbers */}
        <h2 style={S.h2}>Find your numbers first.</h2>
        <p style={S.p}>
          Before any program, you take a short test: how you stand up from a
          chair, how much you can carry, how steady you are. Those are your
          numbers. You train, then you test again — and your own numbers tell
          you whether it worked. No guessing, no taking our word for it.
        </p>

        {/* 3 — What Flagship is */}
        <h2 style={S.h2}>Flagship: the program that moves those numbers.</h2>
        <p style={S.p}>
          A push / pull / legs program built around the three abilities,
          fitted to the equipment you actually have, at your level. The same
          plan, week after week — yours forever, not rented. One tap switches
          a workout between 30 and 60 minutes to fit the day.
        </p>

        {/* 4 — Prove-it */}
        <h2 style={S.h2}>How prove-it works.</h2>
        <p style={S.p}>
          Test first, and the test shows the problems — including ones you
          didn&apos;t know you had. The program works on each one. On Day{" "}
          {C.trial_retest_day} you retest. If even one of your three numbers
          improves, that is progress, in writing. If you did the work and
          nothing improved, the guarantee below speaks.
        </p>

        {/* 5 — The pair: the default sell */}
        <h2 style={S.h2}>The pair: the program, and the membership that runs it.</h2>
        <p style={S.p}>
          Flagship and premium membership are sold as a pair, because that is
          how they work: the program is yours forever, and membership is the
          tracker, the tests, and the tools that keep the program fitted to
          you and prove it is working. The pair is{" "}
          <strong>${C.package_list_price} once for the package, plus ${C.membership_top_price} every
          4 weeks</strong> for Never Miss a Block while you want it — that is
          the whole journey price, stated up front.
        </p>
        <p style={S.p}>
          The package is the program <em>plus</em> a free side plan of your
          choice. Program only (${C.program_only_list_price}) is the training
          program by itself — that is the ${C.package_list_price - C.program_only_list_price} difference.
        </p>

        {/* 6 — Plain prices + guarantee */}
        <h2 style={S.h2}>Prices, plainly.</h2>
        <div style={S.card}>
          {priceBoardLines().map((line) => (
            <div key={line} style={{ ...S.p, ...S.price }}>{line}</div>
          ))}
          <p style={S.p}>
            <strong>The guarantee:</strong> record your baseline, finish the
            first block (12 workouts, fully logged), take the Day{" "}
            {C.trial_retest_day} retest — and if nothing improved, you get a{" "}
            <strong>full cash refund of the amount you actually paid</strong>{" "}
            for the version you hold, back to your original payment method.
            One tap in your account, within 30 days of the retest result.
            Claiming returns the purchase — Flagship ownership and its
            unredeemed bundled grants end — and your logs and numbers stay
            yours. Membership, if you have it, is untouched.
          </p>
        </div>

        {/* 7 — The claim step + flow states */}
        <h2 style={S.h2}>Start here.</h2>

        {(state.stage === "landing" || state.stage === "guide_captured") && (
          <div style={S.card}>
            {state.stage === "guide_captured" ? (
              <p style={S.p}>
                Your guide is on its way — and the download already opened
                your first week: the Flagship package is{" "}
                <strong>${C.window_package_price}</strong> until{" "}
                {fmtDate(state.window_closes_at)}. Create your free account to
                claim that same week — creating the account never restarts
                it. No card to create the account.
              </p>
            ) : (
              <p style={S.p}>
                Your first {C.window_days} days are{" "}
                <strong>${C.window_package_price}</strong> for the Flagship
                package — the first-week price, stated before the form. The
                purchase link is emailed to you and waiting in your account.
                No card to create the account.
              </p>
            )}
            <label style={{ display: "block", fontSize: 14, margin: "10px 0 4px" }} htmlFor="acct-email">Email</label>
            <input
              id="acct-email"
              type="email"
              placeholder="you@example.com"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              style={{ width: "100%", maxWidth: 380, padding: "10px 12px", fontSize: 16, borderRadius: 8, border: "1px solid #a8a29e" }}
            />
            <div>
              <button style={S.btn} onClick={() => setState((s) => startTrial(createAccount(s, DEMO_ACCOUNT_ID, emailInput || DEMO_EMAIL, now), now))}>
                Start the free {C.trial_days / 7}-week trial — first
              </button>
              <button style={S.btnAlt} onClick={() => setState((s) => createAccount(s, DEMO_ACCOUNT_ID, emailInput || DEMO_EMAIL, now))}>
                Create my account — hold my ${C.window_package_price} price
              </button>
            </div>
            <p style={S.note}>
              The trial is the first door: starting it creates your account,
              opens your first week, and locks the ${C.window_package_price}{" "}
              price — finishing the trial holds it for {C.lock_return_hours}{" "}
              hours more. Preview seam: no real account is created and no
              email is sent. The state panel below shows what the system records.
            </p>
          </div>
        )}

        {state.stage === "window_open" && (
          <div style={S.banner}>
            <p style={S.p}>
              <strong>Your window is open.</strong> The Flagship package is{" "}
              <strong>${pkgPrice}</strong> until {fmtDate(state.window_closes_at)}. Your
              purchase link was emailed to {state.account_email} and is right
              here in your account — either one works.
            </p>
            <p style={S.p}>
              <strong>First door:</strong> start the free {C.trial_days / 7}-week
              trial and your ${C.window_package_price} stays locked. Finish the
              trial and you get {C.lock_return_hours} hours to use it.
            </p>
            <button style={S.btn} onClick={() => setState((s) => startTrial(s, now))}>
              Start the free trial — lock my ${C.window_package_price}
            </button>
            <p style={S.p}>
              <strong>Or buy now:</strong> the package is{" "}
              <strong>${pkgPrice}</strong>. {packagePriceReason(state, now)}
            </p>
            <button style={S.btn} onClick={() => setState((s) => buyPackage(s, now))}>
              Buy the package — ${pkgPrice}
            </button>
            <p style={S.note}>
              Just the training program, without the package:{" "}
              <button style={{ background: "none", border: "none", padding: 0, font: "inherit", color: "#1d4ed8", textDecoration: "underline", cursor: "pointer" }} onClick={() => setState((s) => buyProgramOnly(s, now))}>
                program only — ${poPrice}
              </button>
              <br />{programOnlyPriceReason(state, now)}
            </p>
          </div>
        )}

        {state.stage === "window_closed" && (
          <div style={S.card}>
            <p style={S.p}>
              Your {C.window_days}-day window closed without a purchase, so no
              price is locked. The free trial still runs the real program —
              it just ends at the list-price choice screen.
            </p>
            <button style={S.btn} onClick={() => setState((s) => startTrial(s, now))}>
              Start the free {C.trial_days / 7}-week trial
            </button>
            <button style={S.btnAlt} onClick={() => setState((s) => buyPackage(s, now))}>
              Buy the package — ${pkgPrice}
            </button>
            <p style={S.note}>{packagePriceReason(state, now)}</p>
          </div>
        )}

        {state.stage === "trial_active" && (
          <div style={S.card}>
            <p style={S.p}>
              <strong>Your trial is running</strong> — the real Flagship
              program, Days 1–{C.trial_days}, with your baseline numbers
              carried in. It completes {fmtDate(state.trial_completes_at)}.
            </p>
            {state.price_lock?.status === "armed" ? (
              <p style={S.p}>
                Your <strong>${state.price_lock.locked_package_price} price is locked</strong>.
                You can use it any day of the trial — or finish, and it is
                held for {C.lock_return_hours} hours after.
              </p>
            ) : (
              <p style={S.p}>This trial holds no locked price; it ends at the list-price choice screen.</p>
            )}
            <button style={S.btn} onClick={() => setState((s) => buyPackage(s, now))}>
              Buy now — ${pkgPrice}
            </button>
            <p style={S.note}>
              In the real program you train here (see the workout preview).
              The driver below can jump to Day {C.trial_days}.
            </p>
            <Link href="/workout-preview" style={{ fontSize: 15 }}>See the workout program →</Link>
          </div>
        )}

        {state.stage === "return_window" && (
          <div style={S.banner}>
            <p style={S.p}>
              <strong>You finished the trial.</strong> Your locked price —{" "}
              <strong>${state.price_lock?.locked_package_price}</strong> — is
              held until {fmtDate(state.price_lock?.return_window_closes_at ?? null)}.
              This is the price you claimed before you started, being honored
              — not a new sale.
            </p>
            <button style={S.btn} onClick={() => setState((s) => buyPackage(s, now))}>
              Use my locked price — ${pkgPrice}
            </button>
            <p style={S.note}>
              Just the training program, without the package:{" "}
              <button style={{ background: "none", border: "none", padding: 0, font: "inherit", color: "#1d4ed8", textDecoration: "underline", cursor: "pointer" }} onClick={() => setState((s) => buyProgramOnly(s, now))}>
                program only — ${poPrice}
              </button>
              <br />{programOnlyPriceReason(state, now)}
            </p>
          </div>
        )}

        {state.stage === "choice_list" && (
          <div style={S.card}>
            <p style={S.p}>
              <strong>The choice screen.</strong> Your baseline carries over,
              and your Day {C.trial_retest_day} retest still stands. At list:
            </p>
            <button style={S.btn} onClick={() => setState((s) => buyPackage(s, now))}>
              Package — ${pkgPrice}
            </button>
            <p style={S.note}>{packagePriceReason(state, now)}</p>
            <p style={S.note}>
              Just the training program, without the package:{" "}
              <button style={{ background: "none", border: "none", padding: 0, font: "inherit", color: "#1d4ed8", textDecoration: "underline", cursor: "pointer" }} onClick={() => setState((s) => buyProgramOnly(s, now))}>
                program only — ${poPrice}
              </button>
              <br />{programOnlyPriceReason(state, now)}
            </p>
            <p style={S.p}>
              Membership: ${C.membership_core_price} or ${C.membership_top_price} every 4 weeks.
            </p>
          </div>
        )}

        {state.stage === "owned" && (
          <div style={S.owned}>
            <p style={S.p}>
              <strong>You own Flagship</strong> — {state.purchase?.kind === "package" ? "the package" : "the program"} at{" "}
              <strong>${state.purchase?.price}</strong>
              {state.purchase?.via === "window" && ", bought inside your 7-day window."}
              {state.purchase?.via === "trial_early" && ", bought during your trial at your locked price."}
              {state.purchase?.via === "lock_return" && ", bought at your locked price — the lock, honored."}
              {state.purchase?.via === "completer" && ", at the completer price you earned by finishing Starter."}
              {state.purchase?.via === "promo" && ", in a published promo week."}
              {state.purchase?.via === "list" && ", at list price."}{" "}
              It is yours forever.
            </p>
            <Link href="/workout-preview" style={{ fontSize: 15 }}>Go to your program →</Link>
          </div>
        )}

        {/* Starter — the road back (shown where the flow offers it) */}
        {(state.stage === "choice_list" || state.stage === "window_closed" || state.stage === "return_window") && (
          <div style={S.card}>
            <h3 style={{ margin: "0 0 6px", fontSize: 20 }}>The smaller start: Starter</h3>
            {starterOfferLines().map((line) => (
              <p key={line} style={S.p}>{line}</p>
            ))}
            <button style={S.btn} onClick={() => setState((s) => takeStarter(s, "premium_first_month", now))}>
              Start with premium — ${C.premium_first_month_price} first month, Starter plan free
            </button>
            <button style={S.btnAlt} onClick={() => setState((s) => takeStarter(s, "standalone", now))}>
              Starter on its own — ${C.starter_standalone_price}
            </button>
          </div>
        )}

        {state.stage === "starter_active" && (
          <div style={S.owned}>
            <p style={S.p}>
              <strong>Starter is running</strong>{" "}
              {state.starter_via === "premium_first_month"
                ? `— plan free with premium, $${C.premium_first_month_price} for the first month, then $${C.membership_top_price} every 4 weeks.`
                : `— standalone, $${C.starter_standalone_price}.`}
              Finish it and the completer price is yours: package ${starterCompletionPrice(state, "package")},
              program only ${starterCompletionPrice(state, "program_only")} — no 48-hour box.
            </p>
            <button style={S.btn} onClick={() => setState((s) => completeStarter(s, now))}>
              Finish Starter (preview driver)
            </button>
          </div>
        )}

        {state.stage === "starter_completed" && (
          <div style={S.banner}>
            <p style={S.p}>
              <strong>You finished Starter.</strong> The completer price is
              yours, with no clock on it. {packagePriceReason(state, now)}
            </p>
            <button style={S.btn} onClick={() => setState((s) => buyPackage(s, now))}>
              Buy the package — ${pkgPrice}
            </button>
            <p style={S.note}>
              Just the training program, without the package:{" "}
              <button style={{ background: "none", border: "none", padding: 0, font: "inherit", color: "#1d4ed8", textDecoration: "underline", cursor: "pointer" }} onClick={() => setState((s) => buyProgramOnly(s, now))}>
                program only — ${poPrice}
              </button>
              <br />{programOnlyPriceReason(state, now)}
            </p>
          </div>
        )}

        {/* Guide — last resort */}
        {state.stage !== "owned" && state.stage !== "starter_active" && (
          <div style={{ marginTop: 28 }}>
            <h2 style={S.h2}>Not today? Start smaller, free.</h2>
            <p style={S.p}>
              The free 7-day guide — one short session a day for a week, no
              account needed beyond an email.
            </p>
            {state.guide_captured ? (
              <p style={S.p}><strong>Guide requested.</strong> (Preview seam — nothing is sent.)</p>
            ) : (
              <button style={S.btnAlt} onClick={() => setState((s) => captureGuide(s, now))}>
                Send me the free 7-day guide
              </button>
            )}
          </div>
        )}

        {/* Preview driver / state panel */}
        <h2 style={S.h2}>Preview driver — the flow as data</h2>
        <div style={S.card}>
          <p style={S.p}><strong>Where you are:</strong> {stageLabel[state.stage]}</p>
          <p style={S.note}>
            Simulated clock: {new Date(now).toLocaleString("en-US")}. Buttons below move time;
            the engine, not the clock, decides what each moment means.
          </p>
          <div>
            <button style={S.btnAlt} onClick={() => advance(now + 1 * DAY)}>+1 day</button>
            {state.stage === "window_open" && (
              <button style={S.btnAlt} onClick={() => advance(now + (C.window_days + 1) * DAY)}>Skip past the 7-day window</button>
            )}
            {state.stage === "trial_active" && (
              <button style={S.btnAlt} onClick={() => { const end = new Date(state.trial_completes_at!).getTime(); setNow(end); setState((s) => completeTrial(s, end)); }}>
                Jump to Day {C.trial_days} — complete the trial
              </button>
            )}
            {state.stage === "return_window" && (
              <button style={S.btnAlt} onClick={() => advance(now + (C.lock_return_hours + 1) * HOUR)}>Skip past the 48 hours</button>
            )}
            <button style={S.btnAlt} onClick={() => { setState(demoInitialState()); setNow(DEMO_NOW); }}>Reset the demo</button>
          </div>
          <p style={{ ...S.note, marginTop: 12 }}>price_lock record (the promise, as data):</p>
          <pre style={S.pre}>{JSON.stringify(state.price_lock, null, 2) ?? "null — no account yet"}</pre>
          <p style={{ ...S.note, marginTop: 12 }}>
            purchase-system record (the one engine&apos;s purchase + bridge grant, as data):
          </p>
          <pre style={S.pre}>{JSON.stringify(latestPurchaseRecord(state), null, 2) ?? "null — no purchase yet"}</pre>
          <p style={{ ...S.note, marginTop: 12 }}>
            Emails this flow would send (seam — recorded, never sent in preview):{" "}
            {state.emails.length === 0 ? "none yet" : ""}
          </p>
          {state.emails.map((e, i) => (
            <pre key={i} style={S.pre}>{`${e.kind} → ${e.to}\n"${e.subject}"\n${e.seam_note}`}</pre>
          ))}
        </div>
      </div>
    </div>
  );
}
