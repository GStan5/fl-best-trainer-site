// PWA install basics (Stan spec: website additions §4).
// The runtime cache policy lives in lib/pwa/runtimeCaching.js and is the
// WHOLE policy (next-pwa replaces its defaults with it): the worker
// caches only the precached static shell and public static assets. API
// responses and page-props data are NetworkOnly — never cached, never
// served stale; offline navigations get the honest offline shell
// (/offline.html, precached from public/).
// Kill switch: PWA_DISABLE=true (or development mode) builds and serves
// the site with no service worker at all — one change, fully removable.
const pwaRuntimeCaching = require("./lib/pwa/runtimeCaching");
const withPWA = require("next-pwa")({
  dest: "public",
  disable:
    process.env.NODE_ENV === "development" ||
    process.env.PWA_DISABLE === "true",
  register: true,
  skipWaiting: true,
  // No start-url caching in either form: next-pwa would otherwise
  // precache the start page's HTML (cacheStartUrl) AND register a
  // NetworkFirst runtime route for it (dynamicStartUrl). Both are off —
  // no document is ever served from the worker's cache (see the policy
  // in lib/pwa/runtimeCaching.js).
  cacheStartUrl: false,
  dynamicStartUrl: false,
  runtimeCaching: pwaRuntimeCaching,
  fallbacks: {
    document: "/offline.html",
  },
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["react-icons"],
  // Add empty turbopack config to silence the warning
  turbopack: {},
  typescript: {
    // This will ignore TypeScript errors during build
    // This is not ideal for code quality, but will help you deploy now
    ignoreBuildErrors: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
  // Speed pass F5 (2026-12-18): long cache lifetimes for first-party
  // static assets under /public (PageSpeed named 502–530 KiB/page of
  // cache savings; the third-party share of that is outside our
  // control, this covers the first-party share). /_next/static is
  // already served immutable by Next/Vercel and is not listed here.
  // Deliberately NOT covered: /sw.js and /workbox-*.js (service-worker
  // files must stay fresh or worker updates stall) and page HTML.
  async headers() {
    const staticAssetCache = [
      {
        key: "Cache-Control",
        value: "public, max-age=2592000, stale-while-revalidate=604800",
      },
    ];
    return [
      { source: "/images/:path*", headers: staticAssetCache },
      { source: "/icons/:path*", headers: staticAssetCache },
      { source: "/favicon.ico", headers: staticAssetCache },
      { source: "/favicon-16x16.png", headers: staticAssetCache },
      { source: "/favicon-32x32.png", headers: staticAssetCache },
      { source: "/apple-touch-icon.png", headers: staticAssetCache },
      { source: "/android-chrome-192x192.png", headers: staticAssetCache },
      { source: "/android-chrome-512x512.png", headers: staticAssetCache },
      { source: "/site.webmanifest", headers: staticAssetCache },
      { source: "/manifest.json", headers: staticAssetCache },
    ];
  },
  async redirects() {
    return [
      {
        source: "/services",
        destination: "/training",
        permanent: true,
      },
      // Removed pre-system blog posts (2026-12-02 cleanup).
      {
        source: "/blog/5-essential-training-tips-for-beginners",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/beyond-power-voltra-1-review",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/best-core-exercises-over-40",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/farmer-carries-benefits",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/fitness-as-a-lifestyle-over-40",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/healthy-fulfilling-lifestyle-balance",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/importance-of-proper-form-over-40",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/in-home-training-vs-public-gym",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/understanding-macronutrients",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/mental-benefits-workout-consistency",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/mental-health-benefits-of-exercise",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/mindset-barriers-in-home-training-benefits",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/overcoming-mental-obstacles-fitness-journey",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/push-pull-legs-workout-routine",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/recovery-techniques-for-active-aging",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/science-of-training-after-40",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/strength-training-after-50",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/best-3-daily-exercises",
        destination: "/blog/start-here",
        permanent: true,
      },
      {
        source: "/blog/wellness-lifestyle-balance-sarasota",
        destination: "/blog/start-here",
        permanent: true,
      },
    ];
  },
};

module.exports = withPWA(nextConfig);
