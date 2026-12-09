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
            load (see components/shared/CookieConsent.tsx). */}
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
        {/* Global Site Tag (gtag.js) - Google Analytics */}
        {GA_TRACKING_ID && (
          <>
            <script
              async
              src={`https://www.googletagmanager.com/gtag/js?id=${GA_TRACKING_ID}`}
            />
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
          </>
        )}
        {/* Meta Pixel (base code, PageView only) */}
        {META_PIXEL_ID && (
          <>
            <script
              dangerouslySetInnerHTML={{
                __html: `
                  !function(f,b,e,v,n,t,s)
                  {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
                  n.callMethod.apply(n,arguments):n.queue.push(arguments)};
                  if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
                  n.queue=[];t=b.createElement(e);t.async=!0;
                  t.src=v;s=b.getElementsByTagName(e)[0];
                  s.parentNode.insertBefore(t,s)}(window, document,'script',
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
        {/* Microsoft Clarity */}
        {CLARITY_PROJECT_ID && (
          <script
            dangerouslySetInnerHTML={{
              __html: `
                if (window.__trackingConsent !== 'denied') {
                  (function(c,l,a,r,i,t,y){
                    c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                    t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
                    y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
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
                    ttq.load('${TIKTOK_PIXEL_ID}');
                    ttq.page();
                  }(window, document, 'ttq');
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
                  !function(e){if(!window.pintrk){window.pintrk = function () {
                  window.pintrk.queue.push(Array.prototype.slice.call(arguments))};var
                    n=window.pintrk;n.queue=[],n.version="3.0";var
                    t=document.createElement("script");t.async=!0;t.src=e;var
                    r=document.getElementsByTagName("script")[0];
                    r.parentNode.insertBefore(t,r)}}("https://s.pinimg.com/ct/core.js");
                  pintrk('load', '${PINTEREST_TAG_ID}');
                  pintrk('page');
                  pintrk('track', 'pagevisit');
                }
              `,
            }}
          />
        )}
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
        <link rel="manifest" href="/site.webmanifest" />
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
