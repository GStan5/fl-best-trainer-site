import "../styles/globals.css";
import type { AppProps } from "next/app";
import { Inter, Montserrat } from "next/font/google";
import { useRouter } from "next/router";
import { useEffect } from "react";
import { pageview, setGATrackingId } from "../utils/gtag";
import { captureFirstTouch } from "../utils/firstTouch";
import { SessionProvider } from "next-auth/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/next";
import CookieConsent from "../components/shared/CookieConsent";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const montserrat = Montserrat({
  subsets: ["latin"],
  variable: "--font-montserrat",
});

export default function App({ Component, pageProps }: AppProps) {
  const router = useRouter();

  const { session, ...restPageProps } = pageProps || {};

  // GA4 Measurement ID for the FL Best Trainer property. Matches
  // pages/_document.js; the legacy GA_TRACKING_ID server env var is not
  // used because it still holds a previous property's ID in Vercel.
  const measurementId =
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || "G-G1B5Z6XR42";

  useEffect(() => {
    // Set the GA tracking ID from server-side
    if (measurementId) {
      setGATrackingId(measurementId);
    }
  }, [measurementId]);

  useEffect(() => {
    // First-touch source persistence (website-additions spec §2):
    // capture the source of the first sourced landing so it can be
    // sent with a later guide signup. Write-once and consent-gated
    // inside utils/firstTouch; runs on landing and on route changes
    // (a sourced arrival can be an in-app navigation too).
    captureFirstTouch();
    router.events.on("routeChangeComplete", captureFirstTouch);
    return () => {
      router.events.off("routeChangeComplete", captureFirstTouch);
    };
  }, [router.events]);

  useEffect(() => {
    // Track page views
    const handleRouteChange = (url: string) => {
      pageview(url);
    };

    if (measurementId) {
      router.events.on("routeChangeComplete", handleRouteChange);
      return () => {
        router.events.off("routeChangeComplete", handleRouteChange);
      };
    }
  }, [router.events, measurementId]);

  return (
    <SessionProvider session={session}>
      <div className={`${inter.variable} ${montserrat.variable} font-sans`}>
        <Component {...restPageProps} />
        <SpeedInsights />
        <Analytics />
        <CookieConsent />
      </div>
    </SessionProvider>
  );
}
