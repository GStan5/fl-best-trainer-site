import { useEffect, useRef, useState } from "react";
import Head from "next/head";
import { useSession } from "next-auth/react";
import { useRouter } from "next/router";
import Layout from "../components/Layout";
import SEO from "../components/shared/SEO";
import PurchaseConfirmationView, {
  PurchaseConfirmationDetails,
} from "../components/shared/PurchaseConfirmationView";
import { FaSpinner, FaExclamationCircle } from "react-icons/fa";

// Post-purchase confirmation (2026-12-21) — where Stripe sends the
// buyer after a completed class-package checkout
// (/api/stripe/create-checkout-session's success_url).
//
// Replaces the old return to /account, where the only confirmation
// was a small panel inside the Purchase Packages card — no amounts,
// no session counts — that a buyer could (and did) miss entirely,
// then paid a second time thinking the first purchase had failed.
//
// This page's flow: record the purchase via the existing
// /api/stripe/process-success (unchanged behaviour — it credits the
// sessions and, now, sends the confirmation email), then read the
// confirmed facts from /api/stripe/purchase-confirmation and show
// them, full-page, in PurchaseConfirmationView.

type PageState =
  | { kind: "working" }
  | { kind: "confirmed"; details: PurchaseConfirmationDetails }
  | { kind: "unpaid" }
  | { kind: "error"; message: string };

// PREVIEW DEMO — DO NOT MERGE TO LIVE IN THIS FORM.
// ?demo=1 renders the confirmed view with the sample purchase below,
// no session lookup and no sign-in, so the page can be eyeballed on a
// preview deployment where sign-in doesn't work. The sample values are
// the realistic settled shape used in this build's verification
// (10-class package, $400 + $20 processing fee = $420, balance 12
// after credit). Remove this block — and the demo branch in the
// component — before this page ships to production.
const DEMO_DETAILS: PurchaseConfirmationDetails = {
  packageName: "10 Class Package",
  sessionsIncluded: 10,
  amountPaid: 420,
  sessionsBalance: 12,
  balanceLabel: "class sessions",
  paymentReference: "pi_3UpBjq7hPN02XNqV1Bf4B1Td",
  purchaseDate: "2026-12-21T18:55:19.000Z",
  buyerEmail: "sample.buyer@example.com",
};

export default function PurchaseConfirmed() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [pageState, setPageState] = useState<PageState>({ kind: "working" });
  const startedRef = useRef(false);
  const isDemo = router.isReady && router.query.demo === "1";

  useEffect(() => {
    if (
      isDemo ||
      status !== "authenticated" ||
      !router.isReady ||
      startedRef.current
    ) {
      return;
    }
    const sessionId = router.query.session_id as string | undefined;
    if (!sessionId) {
      setPageState({
        kind: "error",
        message:
          "This page needs the payment reference from your checkout. Your purchase history is on your account page.",
      });
      return;
    }
    startedRef.current = true;

    (async () => {
      try {
        // Record the purchase + credit the sessions (existing endpoint,
        // unchanged). Safe to call again — it answers alreadyProcessed.
        await fetch("/api/stripe/process-success", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId }),
        });

        // Read the confirmed facts; the record can lag a moment behind
        // the payment, so retry a few times before giving up.
        for (let attempt = 0; attempt < 6; attempt++) {
          const response = await fetch(
            `/api/stripe/purchase-confirmation?session_id=${encodeURIComponent(
              sessionId
            )}`
          );
          const result = await response.json();
          if (result.status === "confirmed") {
            setPageState({ kind: "confirmed", details: result.details });
            return;
          }
          if (result.status === "unpaid") {
            setPageState({ kind: "unpaid" });
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
        setPageState({
          kind: "error",
          message:
            "Your payment went through at Stripe, but we couldn't load your confirmation yet. Give it a minute, then check your account page — your sessions and purchase will be listed there. If they're missing, contact us and mention this page.",
        });
      } catch (error) {
        console.error("Error confirming purchase:", error);
        setPageState({
          kind: "error",
          message:
            "We couldn't load your confirmation. Check your account page — your sessions and purchase will be listed there once the payment is recorded.",
        });
      }
    })();
  }, [isDemo, status, router.isReady, router.query.session_id]);

  return (
    <Layout>
      <Head>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <SEO
        title="Payment Received — Order Confirmed | FL Best Trainer"
        description="Your FL Best Trainer purchase is confirmed."
        url="/purchase-confirmed"
      />
      <section className="pt-28 pb-20 md:pt-36 relative overflow-hidden min-h-screen">
        <div className="absolute inset-0 bg-gradient-to-b from-black via-black to-[#0A0A0A] z-0"></div>
        <div className="absolute inset-0 opacity-20 bg-grid-pattern z-0"></div>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          {isDemo ? (
            <div>
              <div className="max-w-2xl mx-auto mb-8 bg-yellow-400 text-black font-heading font-bold text-center text-sm sm:text-base uppercase tracking-wide py-3 px-4 rounded-xl">
                Preview demo — sample purchase
              </div>
              <PurchaseConfirmationView details={DEMO_DETAILS} />
            </div>
          ) : status === "unauthenticated" ? (
            <div className="max-w-2xl mx-auto text-center py-16">
              <h1 className="font-heading text-3xl font-bold text-white mb-4">
                Please log in to see your confirmation
              </h1>
              <p className="text-white/70 text-lg mb-8">
                Sign in with the account you used to buy, and this page will
                show your confirmed order.
              </p>
              <a
                href="/account"
                className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-10 rounded-xl transition min-h-[56px]"
              >
                Go to sign in
              </a>
            </div>
          ) : status === "loading" || pageState.kind === "working" ? (
            <div className="max-w-2xl mx-auto text-center py-16">
              <FaSpinner className="text-royal-light text-5xl animate-spin mx-auto mb-6" />
              <h1 className="font-heading text-3xl font-bold text-white mb-3">
                Confirming your payment…
              </h1>
              <p className="text-white/70 text-lg">
                One moment — we&apos;re recording your purchase and adding
                your sessions.
              </p>
            </div>
          ) : pageState.kind === "confirmed" ? (
            <PurchaseConfirmationView details={pageState.details} />
          ) : pageState.kind === "unpaid" ? (
            <div className="max-w-2xl mx-auto text-center py-16">
              <FaExclamationCircle className="text-yellow-400 text-6xl mx-auto mb-6" />
              <h1 className="font-heading text-3xl md:text-4xl font-bold text-white mb-4">
                This payment wasn&apos;t completed
              </h1>
              <p className="text-white/75 text-lg leading-relaxed mb-8">
                Stripe doesn&apos;t show a completed payment for this
                checkout, so no sessions were added and you were not charged
                for it. If you meant to buy, you can start again from the
                classes page.
              </p>
              <a
                href="/classes"
                className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-10 rounded-xl transition min-h-[56px]"
              >
                Go to classes
              </a>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto text-center py-16">
              <FaExclamationCircle className="text-yellow-400 text-6xl mx-auto mb-6" />
              <h1 className="font-heading text-3xl md:text-4xl font-bold text-white mb-4">
                We couldn&apos;t load your confirmation
              </h1>
              <p className="text-white/75 text-lg leading-relaxed mb-8">
                {pageState.message}
              </p>
              <a
                href="/account"
                className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-10 rounded-xl transition min-h-[56px]"
              >
                View my account
              </a>
            </div>
          )}
        </div>
      </section>
    </Layout>
  );
}
