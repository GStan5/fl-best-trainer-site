import { Html, Head, Main, NextScript } from "next/document";

// GA4 Measurement ID for the FL Best Trainer property (property 568559574).
// NEXT_PUBLIC_GA_MEASUREMENT_ID can override it. The older GA_TRACKING_ID
// env var is intentionally NOT used: in the Vercel project it still holds a
// previous property's ID, which silently overrode this one when it was read
// first. Update or remove that env var in Vercel; this code does not need it.
const GA_TRACKING_ID =
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || "G-G1B5Z6XR42";

// Meta Pixel ID for FL Best Trainer; the NEXT_PUBLIC_META_PIXEL_ID env var
// can override it, but the base pixel loads site-wide either way.
const META_PIXEL_ID =
  process.env.NEXT_PUBLIC_META_PIXEL_ID || "982737101341439";

// Microsoft Clarity project ID for FL Best Trainer; the
// NEXT_PUBLIC_CLARITY_PROJECT_ID env var can override it, but the tracking
// script loads site-wide either way.
const CLARITY_PROJECT_ID =
  process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID || "zqfysc4m3g";

// TikTok Pixel ID for FL Best Trainer; the NEXT_PUBLIC_TIKTOK_PIXEL_ID env
// var can override it, but the base pixel loads site-wide either way.
const TIKTOK_PIXEL_ID =
  process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID || "DCCO9DJC77U24IQ6H4VG";

// Pinterest Tag ID for FL Best Trainer; the NEXT_PUBLIC_PINTEREST_TAG_ID
// env var can override it, but the base tag loads site-wide either way.
const PINTEREST_TAG_ID =
  process.env.NEXT_PUBLIC_PINTEREST_TAG_ID || "2612645608132";

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        {/* Cookie consent state: read before any tracker initializes.
            Visitors who declined get no GA config, no Meta Pixel init,
            no Clarity load, no TikTok Pixel load, and no Pinterest Tag
            load (the tracking_consent cookie is the record; the
            consent banner lives in components/shared/Footer.tsx). */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              window.__trackingConsent = (document.cookie.match(/(?:^|; )tracking_consent=([^;]*)/) || [])[1] || null;
              if (window.__trackingConsent === 'denied') {
                window['ga-disable-${GA_TRACKING_ID}'] = true;
              }
            `,
          }}
        />
        {/* Global Site Tag (gtag.js) - Google Analytics.
            Speed pass F2 (2026-12-18): only the queue stub is inline now.
            The gtag.js library itself is injected by the deferred loader
            at the bottom of this Head (first interaction or browser
            idle); calls queued in dataLayer before it arrives are
            processed by gtag.js on load, so the config/PageView is
            delayed, never lost. Consent behaviour is unchanged: a
            'denied' cookie means no config call and the loader never
            injects anything. */}
        {GA_TRACKING_ID && (
          <script
            dangerouslySetInnerHTML={{
              __html: `
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                if (window.__trackingConsent !== 'denied') {
                  gtag('config', '${GA_TRACKING_ID}', {
                    page_path: window.location.pathname,
                  });
                }
              `,
            }}
          />
        )}
        {/* Meta Pixel (base code, PageView only).
            Speed pass F2 (2026-12-18): the stub below is queue-only —
            the part of the official snippet that created the fbevents.js
            script element was removed; the deferred loader injects it.
            Queued init/PageView calls drain when the library arrives.
            Side benefit: visitors who declined previously downloaded
            fbevents.js anyway (only init was gated); now a 'denied'
            cookie means the library is never requested. */}
        {META_PIXEL_ID && (
          <>
            <script
              dangerouslySetInnerHTML={{
                __html: `
                  !function(f,b,e,v,n,t,s)
                  {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
                  n.callMethod.apply(n,arguments):n.queue.push(arguments)};
                  if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
                  n.queue=[]}(window, document,'script',
                  'https://connect.facebook.net/en_US/fbevents.js');
                  if (window.__trackingConsent !== 'denied') {
                    fbq('init', '${META_PIXEL_ID}');
                    fbq('track', 'PageView');
                  }
                `,
              }}
            />
            <noscript>
              <img
                height="1"
                width="1"
                style={{ display: "none" }}
                src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`}
                alt=""
              />
            </noscript>
          </>
        )}
        {/* Microsoft Clarity.
            Speed pass F2 (2026-12-18): queue stub only; the deferred
            loader injects the tag script, which drains the queue. */}
        {CLARITY_PROJECT_ID && (
          <script
            dangerouslySetInnerHTML={{
              __html: `
                if (window.__trackingConsent !== 'denied') {
                  (function(c,l,a,r,i,t,y){
                    c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                  })(window, document, "clarity", "script", "${CLARITY_PROJECT_ID}");
                }
              `,
            }}
          />
        )}
        {/* TikTok Pixel (base code, pageview only) */}
        {TIKTOK_PIXEL_ID && (
          <script
            dangerouslySetInnerHTML={{
              __html: `
                if (window.__trackingConsent !== 'denied') {
                  !function (w, d, t) {
                    w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];
                    ttq.methods=["track","page","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"];
                    ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};
                    ttq.factory=function(t){return function(){var e=ttq.url;ttq.push([t].concat(Array.prototype.slice.call(arguments,0)))}};
                    for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);
                    ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};
                    ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js",o=n&&n.partner;ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};var i=document.createElement("script");i.type="text/javascript",i.async=!0;i.src=r+"?sdkid="+e+"&lib="+t;var a=document.getElementsByTagName("script")[0];a.parentNode.insertBefore(i,a)};
                  }(window, document, 'ttq');
                  /* Speed pass F2 (2026-12-18): ttq.load() + ttq.page()
                     moved to the deferred loader below — the stub above
                     only queues. The loader calls load() then page(), in
                     the snippet's original order. */
                }
              `,
            }}
          />
        )}
        {/* Pinterest Tag (base code, pagevisit only, no enhanced match).
            No noscript fallback: it could not be consent-gated. */}
        {PINTEREST_TAG_ID && (
          <script
            dangerouslySetInnerHTML={{
              __html: `
                if (window.__trackingConsent !== 'denied') {
                  /* Speed pass F2 (2026-12-18): queue stub only — the
                     script-element creation was removed from the snippet;
                     the deferred loader injects core.js, which drains the
                     queued load/page/pagevisit calls. */
                  !function(e){if(!window.pintrk){window.pintrk = function () {
                  window.pintrk.queue.push(Array.prototype.slice.call(arguments))};var
                  n=window.pintrk;n.queue=[],n.version="3.0";}}("https://s.pinimg.com/ct/core.js");
                  pintrk('load', '${PINTEREST_TAG_ID}');
                  pintrk('page');
                  pintrk('track', 'pagevisit');
                }
              `,
            }}
          />
        )}
        {/* Deferred tracker loader (speed pass F2, 2026-12-18).
            The tracker blocks above now define queue stubs only; this
            loader injects the real libraries (gtag.js, fbevents.js,
            Clarity, TikTok events.js, Pinterest core.js) at the FIRST
            of: (a) a user interaction (pointerdown / keydown / scroll /
            touchstart), (b) browser idle after window load
            (requestIdleCallback, 8s timeout; setTimeout fallback), or
            (c) an explicit call when the visitor clicks Accept in the
            consent banner (the Footer banner's Accept calls
            window.__loadDeferredTrackers). Consent is re-read from the
            cookie at fire time: 'denied' means nothing is ever injected.
            Queued stub calls (GA config, fbq init/PageView, ttq page,
            pintrk load/pagevisit, Clarity calls) drain when each
            library arrives, so events still fire — later, not never.
            No pixel ID, banner wording, or consent behaviour changes. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              window.__trackersLoaded = false;
              window.__loadDeferredTrackers = function () {
                if (window.__trackersLoaded) return;
                var consent = (document.cookie.match(/(?:^|; )tracking_consent=([^;]*)/) || [])[1] || null;
                if (consent === 'denied') return;
                window.__trackersLoaded = true;
                var inject = function (src) {
                  var s = document.createElement('script');
                  s.async = true;
                  s.src = src;
                  var first = document.getElementsByTagName('script')[0];
                  if (first && first.parentNode) { first.parentNode.insertBefore(s, first); }
                  else { document.head.appendChild(s); }
                };
                inject('https://www.googletagmanager.com/gtag/js?id=${GA_TRACKING_ID}');
                inject('https://connect.facebook.net/en_US/fbevents.js');
                inject('https://www.clarity.ms/tag/${CLARITY_PROJECT_ID}');
                if (window.ttq && typeof window.ttq.load === 'function') {
                  window.ttq.load('${TIKTOK_PIXEL_ID}');
                  window.ttq.page();
                }
                inject('https://s.pinimg.com/ct/core.js');
              };
              (function () {
                if (window.__trackingConsent === 'denied') return;
                var fire = function () { window.__loadDeferredTrackers(); };
                ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (ev) {
                  window.addEventListener(ev, fire, { once: true, passive: true });
                });
                var armIdle = function () {
                  if ('requestIdleCallback' in window) {
                    requestIdleCallback(fire, { timeout: 8000 });
                  } else {
                    setTimeout(fire, 8000);
                  }
                };
                if (document.readyState === 'complete') { armIdle(); }
                else { window.addEventListener('load', armIdle); }
              })();
            `,
          }}
        />
        {/* Google Search Console verification */}
        <meta
          name="google-site-verification"
          content="SimivovNrFTr7ifRrKb8Q--BXl7uV098PX87RENRx_Y"
        />
        {/* Favicon links */}
        <link
          rel="apple-touch-icon"
          sizes="180x180"
          href="/apple-touch-icon.png"
        />
        <link
          rel="icon"
          type="image/png"
          sizes="32x32"
          href="/favicon-32x32.png"
        />
        <link
          rel="icon"
          type="image/png"
          sizes="16x16"
          href="/favicon-16x16.png"
        />
        <link rel="manifest" href="/manifest.json" />
        <meta name="msapplication-TileColor" content="#1a2d80" />
        <meta name="theme-color" content="#1a2d80" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
