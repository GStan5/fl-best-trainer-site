import Head from "next/head";
import Layout from "../components/shared/Layout";
import SEO from "@/components/shared/SEO";
import { FaCheckCircle, FaDownload } from "react-icons/fa";

// Independent for Life — starter purchase thank-you (Phase 2).
// Copy: PAGE_COPY.md PAGE 3, verbatim for the delivery half.
// Documented adaptations: (1) Access model changed by Gavin
// 2026-10-08: no emailed library passwords — buyers sign in on the
// site with a free account (Google sign-in) when the library opens,
// so the body text says exactly that instead of the old password
// line. (2) 2026-12-01: the flagship upsell section was removed when
// /flagship came off the live site — its only action was the
// /flagship link.

export default function ThankYouStarterPage() {
  return (
    <Layout>
      <Head>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <SEO
        title="You're In — Your 4-Week Starter Plan | Independent for Life | FL Best Trainer"
        description="Your Independent for Life 4-Week Starter Plan is ready. Download it and start with Session 1 whenever you're ready."
        keywords="independent for life starter plan download, 4 week strength plan over 50, FL Best Trainer"
        url="/thank-you-starter"
      />

      {/* Delivery */}
      <section className="pt-28 pb-14 md:pt-36 md:pb-16 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-black via-black to-[#0A0A0A] z-0"></div>
        <div className="absolute inset-0 opacity-20 bg-grid-pattern z-0"></div>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="max-w-3xl mx-auto text-center">
            <FaCheckCircle className="text-royal text-5xl mx-auto mb-6" />
            <h1 className="font-heading text-4xl md:text-5xl font-bold text-white mb-5 leading-tight">
              You're in. Your 4-Week Starter Plan is{" "}
              <span className="text-royal">on its way.</span>
            </h1>
            <p className="text-white/80 text-lg md:text-xl leading-relaxed mb-10">
              Your plan is ready — download it below and start with Session 1
              whenever you're ready. When the exercise videos open, you'll
              unlock them by signing in here with a free site account (one
              tap with Google) — no password to keep track of.
            </p>
            <a
              href="/downloads/independent-for-life-starter-plan.pdf"
              className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-10 rounded-xl transition min-h-[56px]"
            >
              <FaDownload className="mr-3" />
              Download My Plan
            </a>
          </div>
        </div>
      </section>
    </Layout>
  );
}
