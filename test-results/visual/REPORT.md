# Visual + Functional Gate Report — FL Best Trainer overhaul preview

- Run: 2026-12-29T14:42:53.679Z
- Build commit: adaa09a (branch grim/overhaul-preview)
- Engine: Playwright + headless Chromium, production build (`next build` + `next start`), dummy env values only — no production database.
- Routes in manifest: /overhaul, /internal/stub-map · Visual viewports: 360x800, 390x844, 768x1024, 1366x768, 1920x1080 · Functional viewports: 390x844, 1366x768
- Console-error rule: same-origin page errors FAIL. Cross-origin analytics errors and Vercel platform scripts (`/_vercel/*` — served by Vercel when deployed, 404 under a local `next start`) are printed verbatim as WARN. Link destinations: HTTP 404 FAILs always; HTTP >= 500 or console errors FAIL on manifest routes and are WARN (verbatim) on legacy routes, which this gate reaches only one hop from an overhaul link and cannot prove under dummy env.
- Totals: 160 PASS · 0 FAIL · 10 WARN — **GATE GREEN**

## /overhaul @ 360x800

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul/360x800.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=360, clientWidth=360, body.scrollWidth=360 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counter band showing the counted number (845) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: card row heading | PASS | selector "h2" with text "The frames" — expected exactly 1, found 1 |
| element: cards in the card row | PASS | selector "article" — expected exactly 3, found 3 |
| element: sample form | PASS | selector "form" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 2 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| tap targets >= 40px (mobile) | PASS | 8 measurable tap target(s), all >= 40x40px |

## /overhaul @ 390x844

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul/390x844.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=390, clientWidth=390, body.scrollWidth=390 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counter band showing the counted number (845) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: card row heading | PASS | selector "h2" with text "The frames" — expected exactly 1, found 1 |
| element: cards in the card row | PASS | selector "article" — expected exactly 3, found 3 |
| element: sample form | PASS | selector "form" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 2 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| tap targets >= 40px (mobile) | PASS | 8 measurable tap target(s), all >= 40x40px |

## /overhaul @ 768x1024

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul/768x1024.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=768, clientWidth=768, body.scrollWidth=768 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counter band showing the counted number (845) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: card row heading | PASS | selector "h2" with text "The frames" — expected exactly 1, found 1 |
| element: cards in the card row | PASS | selector "article" — expected exactly 3, found 3 |
| element: sample form | PASS | selector "form" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 2 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |

## /overhaul @ 1366x768

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul/1366x768.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1366, clientWidth=1366, body.scrollWidth=1366 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counter band showing the counted number (845) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: card row heading | PASS | selector "h2" with text "The frames" — expected exactly 1, found 1 |
| element: cards in the card row | PASS | selector "article" — expected exactly 3, found 3 |
| element: sample form | PASS | selector "form" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 2 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) |

## /overhaul @ 1920x1080

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul/1920x1080.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1920, clientWidth=1920, body.scrollWidth=1920 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counter band showing the counted number (845) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: card row heading | PASS | selector "h2" with text "The frames" — expected exactly 1, found 1 |
| element: cards in the card row | PASS | selector "article" — expected exactly 3, found 3 |
| element: sample form | PASS | selector "form" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 2 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) |

## /internal/stub-map @ 360x800

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/stub-map/360x800.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=360, clientWidth=360, body.scrollWidth=360 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: main landmark | PASS | selector "main" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: stub + fenced tables | PASS | selector "table" — expected exactly 2, found 2 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| tap targets >= 40px (mobile) | PASS | 5 measurable tap target(s), all >= 40x40px |

## /internal/stub-map @ 390x844

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/stub-map/390x844.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=390, clientWidth=390, body.scrollWidth=390 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: main landmark | PASS | selector "main" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: stub + fenced tables | PASS | selector "table" — expected exactly 2, found 2 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |
| tap targets >= 40px (mobile) | PASS | 5 measurable tap target(s), all >= 40x40px |

## /internal/stub-map @ 768x1024

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/stub-map/768x1024.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=768, clientWidth=768, body.scrollWidth=768 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: main landmark | PASS | selector "main" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: stub + fenced tables | PASS | selector "table" — expected exactly 2, found 2 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |

## /internal/stub-map @ 1366x768

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/stub-map/1366x768.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1366, clientWidth=1366, body.scrollWidth=1366 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: main landmark | PASS | selector "main" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: stub + fenced tables | PASS | selector "table" — expected exactly 2, found 2 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |

## /internal/stub-map @ 1920x1080

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/stub-map/1920x1080.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1920, clientWidth=1920, body.scrollWidth=1920 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: main landmark | PASS | selector "main" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: stub + fenced tables | PASS | selector "table" — expected exactly 2, found 2 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |

## /overhaul — functional @ 390x844

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 8 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about ; <input type=text> "Type your name" ; <button type=submit> "Continue" ; <button type=button> "Not now" |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <input type=text> "Type your name" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=submit> "Continue" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=button> "Not now" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| form: field "Your first name" fills | PASS | filled with "Gate Test", field now holds "Gate Test" |
| form: submit does not navigate | PASS | URL before submit: http://127.0.0.1:3217/overhaul — after submit: http://127.0.0.1:3217/overhaul |
| form: submit sends nothing (as designed) | PASS | no non-GET requests fired on submit |
| form: submit produces no page errors | PASS | no new page errors on submit |
| form: secondary button "Not now" is safe to tap | PASS | URL before: http://127.0.0.1:3217/overhaul — after: http://127.0.0.1:3217/overhaul; no page errors |

## /overhaul — functional @ 1366x768

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 8 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about ; <input type=text> "Type your name" ; <button type=submit> "Continue" ; <button type=button> "Not now" |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <input type=text> "Type your name" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=submit> "Continue" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=button> "Not now" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| form: field "Your first name" fills | PASS | filled with "Gate Test", field now holds "Gate Test" |
| form: submit does not navigate | PASS | URL before submit: http://127.0.0.1:3217/overhaul — after submit: http://127.0.0.1:3217/overhaul |
| form: submit sends nothing (as designed) | PASS | no non-GET requests fired on submit |
| form: submit produces no page errors | PASS | no new page errors on submit |
| form: secondary button "Not now" is safe to tap | PASS | URL before: http://127.0.0.1:3217/overhaul — after: http://127.0.0.1:3217/overhaul; no page errors |

## /internal/stub-map — functional @ 390x844

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 5 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /internal/stub-map — functional @ 1366x768

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 5 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
