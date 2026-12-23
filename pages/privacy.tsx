import Layout from "@/components/shared/Layout";
import SEO from "@/components/shared/SEO";
import Link from "next/link";

export default function PrivacyPolicy() {
  return (
    <Layout>
      <SEO
        title="Privacy Policy | FL Best Trainer"
        description="Privacy policy for FL Best Trainer services and website."
        url="/privacy"
      />

      <div className="container mx-auto py-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto">
          <h1 className="text-3xl sm:text-4xl font-bold text-white mb-8">
            Privacy Policy
          </h1>

          <div className="prose prose-invert prose-lg max-w-none">
            <p>Last Updated: December 9, 2026</p>

            <h2>1. Introduction</h2>
            <p>
              FL Best Trainer ("we," "our," or "us") respects your privacy and
              is committed to protecting it through our compliance with this
              policy. This policy describes the types of information we may
              collect from you or that you may provide when you visit our
              website and our practices for collecting, using, maintaining,
              protecting, and disclosing that information.
            </p>

            <h2>2. Information We Collect</h2>
            <p>
              We may collect several types of information from and about users
              of our website, including:
            </p>
            <ul>
              <li>Contact information (name, email address, phone number)</li>
              <li>Fitness goals and health information you choose to share</li>
              <li>Information about your internet connection and device</li>
              <li>Usage details and browsing actions</li>
              <li>
                Analytics and advertising data collected by the tools listed
                in Section 4 below
              </li>
            </ul>

            <h2>3. How We Use Your Information</h2>
            <p>
              We use information that we collect about you or that you provide
              to us:
            </p>
            <ul>
              <li>To provide you with information, products, or services</li>
              <li>To improve our website and services</li>
              <li>To communicate with you about our services</li>
              <li>To fulfill any other purpose for which you provide it</li>
            </ul>

            <h2>4. Analytics, Advertising, and Site-Recording Tools</h2>
            <p>
              We use the tools below to understand how visitors find and use
              this website, to fix problems, and to measure our advertising.
              Each tool is run by the company named, and that company's own
              privacy policy also applies to the data it collects.
            </p>
            <ul>
              <li>
                <strong>Google Analytics 4 (Google).</strong> Counts visits
                and shows us which pages people read, roughly where visitors
                are located (city level), what device and browser they use,
                and how they move through the site. This helps us tell which
                articles and pages are useful. It sets cookies (see
                Section 5).
              </li>
              <li>
                <strong>Meta Pixel (Meta / Facebook).</strong> Records page
                views and actions on this site so we can measure whether our
                Facebook and Instagram ads work and show ads to people who
                have visited the site. Meta may match this activity to your
                Meta account if you have one. It sets cookies.
              </li>
              <li>
                <strong>Microsoft Clarity (Microsoft).</strong> Shows us
                heatmaps and recordings of how visitors use pages — mouse
                movements, clicks, and scrolling — so we can spot confusing
                layouts and broken features. Clarity is designed to hide text
                typed into form fields in these recordings. It sets cookies.
              </li>
              <li>
                <strong>Vercel Analytics (Vercel).</strong> Provides simple,
                anonymous counts of page views and visitors. It does not use
                cookies and does not identify individual visitors to us.
              </li>
              <li>
                <strong>Google Search Console (Google).</strong> Gives us
                combined, anonymous reports on how this site appears in
                Google search results. A small verification tag on the site
                only proves to Google that we own the site; it does not
                track visitors.
              </li>
              <li>
                <strong>TikTok Pixel (TikTok).</strong> Records page views
                on this site so we can measure whether our TikTok ads work
                and show ads to people who have visited the site. TikTok
                may match this activity to your TikTok account if you have
                one. It sets cookies.
              </li>
              <li>
                <strong>Pinterest Tag (Pinterest).</strong> Records page
                views on this site so we can measure whether our Pinterest
                ads work and show ads to people who have visited the site.
                Pinterest may match this activity to your Pinterest account
                if you have one. It sets cookies.
              </li>
            </ul>

            <h2>4A. Email Measurement</h2>
            <p>
              Our marketing emails (the guide follow-ups and the weekly
              letter) carry a small invisible image and tracked links.
              That tells us whether an email was opened and which links
              were clicked, so we can learn what actually helps and stop
              sending what does not. Our email provider also tells us
              whether an email was delivered, bounced, or marked as
              spam. When you answer one of our surveys, your answers are
              stored with the survey they belong to; surveys we describe
              as anonymous are stored in a way that cannot be linked
              back to you. Receipts, booking confirmations, and class
              notices are never tracked this way.
            </p>
            <p>
              These email measurement records are kept for 24 months,
              then deleted or combined into totals that no longer
              identify anyone. They are only ever read inside FL Best
              Trainer — by Gavin and his assistant — and are never sold
              or shared.
            </p>

            <h2>5. Cookies</h2>
            <p>
              Cookies are small files a website saves in your browser. We use
              them to remember your cookie choice on this site and, through
              the tools above, to measure visits and advertising. Google
              Analytics, the Meta Pixel, Microsoft Clarity, the TikTok
              Pixel, and the Pinterest Tag set cookies. Vercel Analytics
              and Google Search Console do not set visitor cookies. You can
              block or delete cookies in your browser settings at any time;
              the site will still work.
            </p>

            <h2>6. Your Choices</h2>
            <ul>
              <li>
                <strong>Cookie banner.</strong> When you first visit, you can
                choose "Decline." If you decline, we do not run
                Google Analytics, the Meta Pixel, Microsoft Clarity, the
                TikTok Pixel, or the Pinterest Tag for your visits, and your
                choice is remembered for a year. You
                can change your mind by clearing this site's cookies in your
                browser and choosing again.
              </li>
              <li>
                <strong>Browser controls.</strong> Most browsers let you
                block cookies, delete them, or browse privately, which stops
                most tracking.
              </li>
              <li>
                <strong>Google.</strong> You can install Google's Analytics
                opt-out add-on for your browser from Google's website.
              </li>
              <li>
                <strong>Meta.</strong> If you have a Facebook or Instagram
                account, you can adjust how ads are shown to you in that
                account's ad settings.
              </li>
              <li>
                <strong>Questions.</strong> Email us at the address in
                Section 8 and we will help with any request about your
                information.
              </li>
            </ul>

            <h2>7. Data Security</h2>
            <p>
              We have implemented measures designed to secure your personal
              information from accidental loss and from unauthorized access,
              use, alteration, and disclosure.
            </p>

            <h2>8. Contact Information</h2>
            <p>
              To ask questions or comment about this privacy policy, contact us
              at:{" "}
              <a
                href="mailto:flbesttrainer@gmail.com"
                className="text-royal-light hover:underline"
              >
                flbesttrainer@gmail.com
              </a>
            </p>
          </div>

          <div className="mt-12 border-t border-white/10 pt-8">
            <Link
              href="/"
              className="text-royal hover:text-royal-light transition-colors"
            >
              Return to Home
            </Link>
          </div>
        </div>
      </div>
    </Layout>
  );
}
