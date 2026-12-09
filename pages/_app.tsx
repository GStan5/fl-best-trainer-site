import "../styles/globals.css";
import type { AppProps } from "next/app";
import { Inter, Montserrat } from "next/font/google";
import { useRouter } from "next/router";
import { useEffect } from "react";
import { pageview, setGATrackingId } from "../utils/gtag";
import { SessionProvider } from "next-auth/react";
import { SpeedInsights } from "@vercel/speed-insights/next";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const montserrat = Montserrat({
  subsets: ["latin"],
  variable: "--font-montserrat",
});

interface AppPropsWithGA extends AppProps {
  gaTrackingId?: string;
}

export default function App({
  Component,
  pageProps,
  gaTrackingId,
}: AppPropsWithGA) {
  const router = useRouter();

  const { session, ...restPageProps } = pageProps || {};

  // GA4 Measurement ID: server-side GA_TRACKING_ID env var wins; fall back to
  // the FL Best Trainer property's ID so the tag always loads site-wide.
  const measurementId =
    gaTrackingId ||
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ||
    "G-G1B5Z6XR42";

  useEffect(() => {
    // Set the GA tracking ID from server-side
    if (measurementId) {
      setGATrackingId(measurementId);
    }
  }, [measurementId]);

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
      </div>
    </SessionProvider>
  );
}

// Get the GA tracking ID on the server-side
App.getInitialProps = async () => {
  return {
    gaTrackingId: process.env.GA_TRACKING_ID,
  };
};
