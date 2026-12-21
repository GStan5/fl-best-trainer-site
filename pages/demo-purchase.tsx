import { useEffect, useRef, useState } from "react";
import Head from "next/head";
import { useRouter } from "next/router";
import Layout from "../components/Layout";
import SEO from "../components/shared/SEO";
import { FaSpinner, FaCreditCard } from "react-icons/fa";
import {
  DEMO_PACKAGE_CARDS,
  DemoPackageId,
} from "../lib/purchaseConfirmationDemo";

// PREVIEW DEMO — DO NOT MERGE TO LIVE IN THIS FORM.
//
// A walkable sample purchase for preview deployments. Sign-in can't
// work on a preview (auth is registered to the production domain
// only), so the real buy → confirmation walk is unreachable there.
// This page presents the two real class packages the way the live
// classes page's purchase card does — same names, prices, and the
// $20 online processing-fee notice on the 10-class package — and
// each Buy button fakes the checkout return: a brief processing
// state, then the REAL confirmation page in demo mode carrying the
// chosen package's sample purchase. No Stripe, no charge, no
// sign-in, nothing recorded.

export default function DemoPurchase() {
  const router = useRouter();
  const [processing, setProcessing] = useState<DemoPackageId | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const buy = (id: DemoPackageId) => {
    if (processing) {
      return;
    }
    setProcessing(id);
    // A beat of "processing", like a real checkout return, then land
    // on the confirmation page with this package's sample purchase.
    timerRef.current = setTimeout(() => {
      router.push(`/purchase-confirmed?demo=1&pkg=${id}`);
    }, 1800);
  };

  return (
    <Layout>
      <Head>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <SEO
        title="Preview Demo — Sample Purchase | FL Best Trainer"
        description="Preview-only sample purchase walk for FL Best Trainer class packages."
        url="/demo-purchase"
      />
      <section className="pt-28 pb-20 md:pt-36 relative overflow-hidden min-h-screen">
        <div className="absolute inset-0 bg-gradient-to-b from-black via-black to-[#0A0A0A] z-0"></div>
        <div className="absolute inset-0 opacity-20 bg-grid-pattern z-0"></div>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="max-w-2xl mx-auto mb-8 bg-yellow-400 text-black font-heading font-bold text-center text-sm sm:text-base uppercase tracking-wide py-3 px-4 rounded-xl">
            Preview demo — sample purchase
          </div>

          <div className="max-w-2xl mx-auto text-center mb-10">
            <h1 className="font-heading text-4xl md:text-5xl font-bold text-white mb-4 leading-tight">
              Buy class sessions
            </h1>
            <p className="text-white/75 text-lg leading-relaxed">
              This is a sample purchase — no real payment is taken and no
              sign-in is needed. Pick a package to walk the exact
              confirmation page and receipt email a buyer gets.
            </p>
          </div>

          <div className="max-w-4xl mx-auto grid gap-6 md:grid-cols-2 items-start">
            {DEMO_PACKAGE_CARDS.map((card) => {
              const isPackage = card.id === "package";
              const isProcessing = processing === card.id;
              return (
                <div
                  key={card.id}
                  className={`bg-white/5 rounded-lg p-5 border ${
                    isPackage
                      ? "border-royal-light/20"
                      : "border-green-500/20"
                  }`}
                >
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <h2 className="text-white font-semibold">
                        {card.title}
                      </h2>
                      <p className="text-white/60 text-xs">{card.tagline}</p>
                    </div>
                    <div className="text-right">
                      <span
                        className={`font-bold text-lg ${
                          isPackage ? "text-royal-light" : "text-green-400"
                        }`}
                      >
                        {card.priceDisplay}
                      </span>
                      <p className="text-white/50 text-xs">{card.priceNote}</p>
                    </div>
                  </div>

                  {isPackage && (
                    <div className="bg-yellow-500/20 border border-yellow-500/50 rounded-lg p-3 mb-3">
                      <p className="text-yellow-300 text-xs font-medium mb-1">
                        💳 Payment Processing Notice
                      </p>
                      <p className="text-yellow-100 text-xs mb-2">
                        <strong>
                          Online payments include a $20 processing fee.
                        </strong>
                      </p>
                      <p className="text-white/80 text-xs">
                        To avoid fees, pay with cash, check, or Zelle.
                        Contact us to arrange.
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => buy(card.id)}
                    disabled={processing !== null}
                    className={`w-full inline-flex items-center justify-center text-white font-bold py-3 px-4 rounded-lg transition-all duration-300 transform hover:scale-[1.02] text-sm disabled:opacity-60 disabled:cursor-not-allowed bg-gradient-to-r ${
                      isPackage
                        ? "from-royal-light to-blue-500 hover:from-blue-500 hover:to-royal-light"
                        : "from-green-500 to-emerald-500 hover:from-emerald-500 hover:to-green-500"
                    }`}
                  >
                    {isProcessing ? (
                      <>
                        <FaSpinner className="animate-spin mr-2" />
                        Processing...
                      </>
                    ) : (
                      <>
                        <FaCreditCard className="mr-2" />
                        {card.buttonLabel}
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          <p className="max-w-2xl mx-auto text-center text-white/50 text-sm mt-10">
            Demo only: the next page is the real purchase-confirmation
            page, shown with the sample purchase you picked.
          </p>
        </div>

        {processing && (
          <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center px-4">
            <div className="text-center">
              <FaSpinner className="text-royal-light text-5xl animate-spin mx-auto mb-6" />
              <h2 className="font-heading text-3xl font-bold text-white mb-3">
                Processing your sample payment…
              </h2>
              <p className="text-white/70 text-lg">
                One moment — taking you to your confirmation.
              </p>
            </div>
          </div>
        )}
      </section>
    </Layout>
  );
}
