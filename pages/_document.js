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

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        {/* Cookie consent state: read before any tracker initializes.
            Visitors who declined get no GA config, no Meta Pixel init,
            and no Clarity load (see components/shared/CookieConsent.tsx). */}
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
