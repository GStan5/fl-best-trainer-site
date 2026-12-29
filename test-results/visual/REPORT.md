# Visual + Functional Gate Report — FL Best Trainer overhaul preview

- Run: 2026-12-29T16:10:57.268Z
- Build commit: ff32a1b (branch grim/overhaul-preview)
- Engine: Playwright + headless Chromium, production build (`next build` + `next start`), dummy env values only — no production database.
- Routes in manifest: /overhaul, /internal/stub-map, /overhaul/today, /overhaul/workout, /overhaul/entries · Visual viewports: 360x800, 390x844, 768x1024, 1366x768, 1920x1080 · Functional viewports: 390x844, 1366x768
- Console-error rule: same-origin page errors FAIL. Cross-origin analytics errors and Vercel platform scripts (`/_vercel/*` — served by Vercel when deployed, 404 under a local `next start`) are printed verbatim as WARN. Link destinations: HTTP 404 FAILs always; HTTP >= 500 or console errors FAIL on manifest routes and are WARN (verbatim) on legacy routes, which this gate reaches only one hop from an overhaul link and cannot prove under dummy env.
- Colour-lock rule (Gavin's fence, 2026-12-29): the overhaul uses ONLY the approved palette. Per route and viewport, rendered computed colours (backgrounds, text, borders with a visible width/style, box-shadows) are sampled from the live DOM; any colour outside the 12 token colours parsed from lib/overhaul/tokens.ts FAILs and is listed verbatim. Fully transparent values are ignored; box-shadows may be black-alpha only.
- Page-rules set (Gavin, 2026-12-29; thresholds and the banned list are read from lib/overhaul/config.ts pageRules — data, not code): colour roles (pastel never carries text; gold only on the ink-black band and only on counted numbers; door blue only on tappables, reserved colours never on tappables; stone is captions on white only); contrast floor (every rendered text element measured against its effective ground, opacity blended; below 4.5:1 FAILs); counter honesty (a gold number must share its band with its how-we-count line); banned-words scan (legacy class title, competitor names from Stan's studies, fenced claim forms from the proof-claim registry's X-rules — hits listed verbatim); reading grade (Flesch-Kincaid of the visible text must be <= 3; a sentence unit is a punctuated sentence or a text-block line, and the word/sentence counts print with the grade; the hardest words are listed verbatim either way, never silently exempted; scope — customer-facing routes only: routes under the prefixes in config pageRules.readingGradeExcludes (/internal) are excluded by Gavin's ruling, 2026-12-29, and on those routes the measured grade prints as WARN / out of scope with the ruling named, never silently exempted; no other check is scoped); prices in config only (overhaul page/component/seed sources scanned for $ literals — any price typed outside lib/overhaul/config.ts FAILs with file:line).
- Totals: 660 PASS · 0 FAIL · 30 WARN — **GATE GREEN**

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
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) |
| tap targets >= 40px (mobile) | PASS | 12 measurable tap target(s), all >= 40x40px |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.4 over 286 words / 38 sentences; hardest words (>= 3 syllables), verbatim: every ×2, continue ×2, professional ×1, estimated ×1, florida ×1, density ×1 |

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
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| tap targets >= 40px (mobile) | PASS | 12 measurable tap target(s), all >= 40x40px |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.4 over 286 words / 38 sentences; hardest words (>= 3 syllables), verbatim: every ×2, continue ×2, professional ×1, estimated ×1, florida ×1, density ×1 |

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
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.4 over 286 words / 38 sentences; hardest words (>= 3 syllables), verbatim: every ×2, continue ×2, professional ×1, estimated ×1, florida ×1, density ×1 |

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
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.4 over 286 words / 38 sentences; hardest words (>= 3 syllables), verbatim: every ×2, continue ×2, professional ×1, estimated ×1, florida ×1, density ×1 |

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
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.4 over 286 words / 38 sentences; hardest words (>= 3 syllables), verbatim: every ×2, continue ×2, professional ×1, estimated ×1, florida ×1, density ×1 |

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
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| tap targets >= 40px (mobile) | PASS | 6 measurable tap target(s), all >= 40x40px |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) — out of scope for this route | WARN | not scored on /internal/stub-map: the 3rd-grade check scopes to customer-facing routes only; routes under /internal are excluded by Gavin's ruling, 2026-12-29 (this page mirrors the decision register's own wording). Measured grade, printed for the record: grade 13.43 over 5475 words / 172 sentences; hardest words (>= 3 syllables), verbatim: decision ×69, register ×63, candidate ×41, charity ×13, every ×10, guarantee ×8, membership ×8, completion ×7, referral ×7, verified ×7, community ×4, baseline ×4 |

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
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| tap targets >= 40px (mobile) | PASS | 6 measurable tap target(s), all >= 40x40px |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) — out of scope for this route | WARN | not scored on /internal/stub-map: the 3rd-grade check scopes to customer-facing routes only; routes under /internal are excluded by Gavin's ruling, 2026-12-29 (this page mirrors the decision register's own wording). Measured grade, printed for the record: grade 13.43 over 5475 words / 172 sentences; hardest words (>= 3 syllables), verbatim: decision ×69, register ×63, candidate ×41, charity ×13, every ×10, guarantee ×8, membership ×8, completion ×7, referral ×7, verified ×7, community ×4, baseline ×4 |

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
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) — out of scope for this route | WARN | not scored on /internal/stub-map: the 3rd-grade check scopes to customer-facing routes only; routes under /internal are excluded by Gavin's ruling, 2026-12-29 (this page mirrors the decision register's own wording). Measured grade, printed for the record: grade 13.43 over 5475 words / 172 sentences; hardest words (>= 3 syllables), verbatim: decision ×69, register ×63, candidate ×41, charity ×13, every ×10, guarantee ×8, membership ×8, completion ×7, referral ×7, verified ×7, community ×4, baseline ×4 |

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
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) — out of scope for this route | WARN | not scored on /internal/stub-map: the 3rd-grade check scopes to customer-facing routes only; routes under /internal are excluded by Gavin's ruling, 2026-12-29 (this page mirrors the decision register's own wording). Measured grade, printed for the record: grade 13.43 over 5475 words / 172 sentences; hardest words (>= 3 syllables), verbatim: decision ×69, register ×63, candidate ×41, charity ×13, every ×10, guarantee ×8, membership ×8, completion ×7, referral ×7, verified ×7, community ×4, baseline ×4 |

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
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) — out of scope for this route | WARN | not scored on /internal/stub-map: the 3rd-grade check scopes to customer-facing routes only; routes under /internal are excluded by Gavin's ruling, 2026-12-29 (this page mirrors the decision register's own wording). Measured grade, printed for the record: grade 13.43 over 5475 words / 172 sentences; hardest words (>= 3 syllables), verbatim: decision ×69, register ×63, candidate ×41, charity ×13, every ×10, guarantee ×8, membership ×8, completion ×7, referral ×7, verified ×7, community ×4, baseline ×4 |

## /overhaul/today @ 360x800

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-today/360x800.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=360, clientWidth=360, body.scrollWidth=360 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: start today's workout link | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| element: her pounds line (F-08) | PASS | selector "p" with text "Pounds you have lifted" — expected exactly 1, found 1 |
| element: loyalty one line (F-08) | PASS | selector "p" with text "to go to First Light" — expected exactly 1, found 1 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |
| tap targets >= 40px (mobile) | PASS | 8 measurable tap target(s), all >= 40x40px |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.35 over 118 words / 25 sentences; hardest words (>= 3 syllables), verbatim: everything ×1, estimated ×1, florida ×1, density ×1 |

## /overhaul/today @ 390x844

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-today/390x844.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=390, clientWidth=390, body.scrollWidth=390 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: start today's workout link | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| element: her pounds line (F-08) | PASS | selector "p" with text "Pounds you have lifted" — expected exactly 1, found 1 |
| element: loyalty one line (F-08) | PASS | selector "p" with text "to go to First Light" — expected exactly 1, found 1 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| tap targets >= 40px (mobile) | PASS | 8 measurable tap target(s), all >= 40x40px |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.35 over 118 words / 25 sentences; hardest words (>= 3 syllables), verbatim: everything ×1, estimated ×1, florida ×1, density ×1 |

## /overhaul/today @ 768x1024

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-today/768x1024.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=768, clientWidth=768, body.scrollWidth=768 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: start today's workout link | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| element: her pounds line (F-08) | PASS | selector "p" with text "Pounds you have lifted" — expected exactly 1, found 1 |
| element: loyalty one line (F-08) | PASS | selector "p" with text "to go to First Light" — expected exactly 1, found 1 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.35 over 118 words / 25 sentences; hardest words (>= 3 syllables), verbatim: everything ×1, estimated ×1, florida ×1, density ×1 |

## /overhaul/today @ 1366x768

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-today/1366x768.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1366, clientWidth=1366, body.scrollWidth=1366 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: start today's workout link | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| element: her pounds line (F-08) | PASS | selector "p" with text "Pounds you have lifted" — expected exactly 1, found 1 |
| element: loyalty one line (F-08) | PASS | selector "p" with text "to go to First Light" — expected exactly 1, found 1 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.35 over 118 words / 25 sentences; hardest words (>= 3 syllables), verbatim: everything ×1, estimated ×1, florida ×1, density ×1 |

## /overhaul/today @ 1920x1080

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-today/1920x1080.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1920, clientWidth=1920, body.scrollWidth=1920 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: start today's workout link | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| element: her pounds line (F-08) | PASS | selector "p" with text "Pounds you have lifted" — expected exactly 1, found 1 |
| element: loyalty one line (F-08) | PASS | selector "p" with text "to go to First Light" — expected exactly 1, found 1 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.35 over 118 words / 25 sentences; hardest words (>= 3 syllables), verbatim: everything ×1, estimated ×1, florida ×1, density ×1 |

## /overhaul/workout @ 360x800

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-workout/360x800.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=360, clientWidth=360, body.scrollWidth=360 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: exercise cards | PASS | selector "article" — expected exactly 2, found 2 |
| element: system recap strip (the method, always on screen) | PASS | selector "aside" with text "Initiate" — expected exactly 1, found 1 |
| element: finish workout button | PASS | selector "button" with text "Finish workout" — expected exactly 1, found 1 |
| element: ghost weight buttons (last session, tap to confirm) | PASS | selector "button" with text "Tap if the same" — expected exactly 6, found 6 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| tap targets >= 40px (mobile) | PASS | 51 measurable tap target(s), all >= 40x40px |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.2 over 579 words / 121 sentences; hardest words (>= 3 syllables), verbatim: initiate ×4, exercise ×3, movement ×2, exercises ×1, library ×1, every ×1, florida ×1, density ×1 |

## /overhaul/workout @ 390x844

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-workout/390x844.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=390, clientWidth=390, body.scrollWidth=390 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: exercise cards | PASS | selector "article" — expected exactly 2, found 2 |
| element: system recap strip (the method, always on screen) | PASS | selector "aside" with text "Initiate" — expected exactly 1, found 1 |
| element: finish workout button | PASS | selector "button" with text "Finish workout" — expected exactly 1, found 1 |
| element: ghost weight buttons (last session, tap to confirm) | PASS | selector "button" with text "Tap if the same" — expected exactly 6, found 6 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) |
| tap targets >= 40px (mobile) | PASS | 51 measurable tap target(s), all >= 40x40px |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.2 over 579 words / 121 sentences; hardest words (>= 3 syllables), verbatim: initiate ×4, exercise ×3, movement ×2, exercises ×1, library ×1, every ×1, florida ×1, density ×1 |

## /overhaul/workout @ 768x1024

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-workout/768x1024.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=768, clientWidth=768, body.scrollWidth=768 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: exercise cards | PASS | selector "article" — expected exactly 2, found 2 |
| element: system recap strip (the method, always on screen) | PASS | selector "aside" with text "Initiate" — expected exactly 1, found 1 |
| element: finish workout button | PASS | selector "button" with text "Finish workout" — expected exactly 1, found 1 |
| element: ghost weight buttons (last session, tap to confirm) | PASS | selector "button" with text "Tap if the same" — expected exactly 6, found 6 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.2 over 579 words / 121 sentences; hardest words (>= 3 syllables), verbatim: initiate ×4, exercise ×3, movement ×2, exercises ×1, library ×1, every ×1, florida ×1, density ×1 |

## /overhaul/workout @ 1366x768

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-workout/1366x768.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1366, clientWidth=1366, body.scrollWidth=1366 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: exercise cards | PASS | selector "article" — expected exactly 2, found 2 |
| element: system recap strip (the method, always on screen) | PASS | selector "aside" with text "Initiate" — expected exactly 1, found 1 |
| element: finish workout button | PASS | selector "button" with text "Finish workout" — expected exactly 1, found 1 |
| element: ghost weight buttons (last session, tap to confirm) | PASS | selector "button" with text "Tap if the same" — expected exactly 6, found 6 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.2 over 579 words / 121 sentences; hardest words (>= 3 syllables), verbatim: initiate ×4, exercise ×3, movement ×2, exercises ×1, library ×1, every ×1, florida ×1, density ×1 |

## /overhaul/workout @ 1920x1080

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-workout/1920x1080.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1920, clientWidth=1920, body.scrollWidth=1920 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: exercise cards | PASS | selector "article" — expected exactly 2, found 2 |
| element: system recap strip (the method, always on screen) | PASS | selector "aside" with text "Initiate" — expected exactly 1, found 1 |
| element: finish workout button | PASS | selector "button" with text "Finish workout" — expected exactly 1, found 1 |
| element: ghost weight buttons (last session, tap to confirm) | PASS | selector "button" with text "Tap if the same" — expected exactly 6, found 6 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.2 over 579 words / 121 sentences; hardest words (>= 3 syllables), verbatim: initiate ×4, exercise ×3, movement ×2, exercises ×1, library ×1, every ×1, florida ×1, density ×1 |

## /overhaul/entries @ 360x800

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-entries/360x800.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=360, clientWidth=360, body.scrollWidth=360 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: entries balance line (L-01/L-02) | PASS | selector "p" with text "entries in your balance" — expected exactly 1, found 1 |
| element: free rate line with the weekly cap (L-02) | PASS | selector "li" with text "up to 3 a week" — expected exactly 1, found 1 |
| element: earner rate line (L-03) | PASS | selector "li" with text "Show Your Work earners" — expected exactly 1, found 1 |
| element: entries ledger table | PASS | selector "table" — expected exactly 1, found 1 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| tap targets >= 40px (mobile) | PASS | 6 measurable tap target(s), all >= 40x40px |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.79 over 160 words / 28 sentences; hardest words (>= 3 syllables), verbatim: giveaway ×1, florida ×1, density ×1 |

## /overhaul/entries @ 390x844

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-entries/390x844.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=390, clientWidth=390, body.scrollWidth=390 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: entries balance line (L-01/L-02) | PASS | selector "p" with text "entries in your balance" — expected exactly 1, found 1 |
| element: free rate line with the weekly cap (L-02) | PASS | selector "li" with text "up to 3 a week" — expected exactly 1, found 1 |
| element: earner rate line (L-03) | PASS | selector "li" with text "Show Your Work earners" — expected exactly 1, found 1 |
| element: entries ledger table | PASS | selector "table" — expected exactly 1, found 1 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| tap targets >= 40px (mobile) | PASS | 6 measurable tap target(s), all >= 40x40px |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.79 over 160 words / 28 sentences; hardest words (>= 3 syllables), verbatim: giveaway ×1, florida ×1, density ×1 |

## /overhaul/entries @ 768x1024

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-entries/768x1024.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=768, clientWidth=768, body.scrollWidth=768 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: entries balance line (L-01/L-02) | PASS | selector "p" with text "entries in your balance" — expected exactly 1, found 1 |
| element: free rate line with the weekly cap (L-02) | PASS | selector "li" with text "up to 3 a week" — expected exactly 1, found 1 |
| element: earner rate line (L-03) | PASS | selector "li" with text "Show Your Work earners" — expected exactly 1, found 1 |
| element: entries ledger table | PASS | selector "table" — expected exactly 1, found 1 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.79 over 160 words / 28 sentences; hardest words (>= 3 syllables), verbatim: giveaway ×1, florida ×1, density ×1 |

## /overhaul/entries @ 1366x768

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-entries/1366x768.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1366, clientWidth=1366, body.scrollWidth=1366 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: entries balance line (L-01/L-02) | PASS | selector "p" with text "entries in your balance" — expected exactly 1, found 1 |
| element: free rate line with the weekly cap (L-02) | PASS | selector "li" with text "up to 3 a week" — expected exactly 1, found 1 |
| element: earner rate line (L-03) | PASS | selector "li" with text "Show Your Work earners" — expected exactly 1, found 1 |
| element: entries ledger table | PASS | selector "table" — expected exactly 1, found 1 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.79 over 160 words / 28 sentences; hardest words (>= 3 syllables), verbatim: giveaway ×1, florida ×1, density ×1 |

## /overhaul/entries @ 1920x1080

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-entries/1920x1080.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1920, clientWidth=1920, body.scrollWidth=1920 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: entries balance line (L-01/L-02) | PASS | selector "p" with text "entries in your balance" — expected exactly 1, found 1 |
| element: free rate line with the weekly cap (L-02) | PASS | selector "li" with text "up to 3 a week" — expected exactly 1, found 1 |
| element: earner rate line (L-03) | PASS | selector "li" with text "Show Your Work earners" — expected exactly 1, found 1 |
| element: entries ledger table | PASS | selector "table" — expected exactly 1, found 1 |
| no failed image loads | PASS | 1 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.79 over 160 words / 28 sentences; hardest words (>= 3 syllables), verbatim: giveaway ×1, florida ×1, density ×1 |

## SOURCE SCAN — prices in config only @ —

| Check | Result | Detail |
|---|---|---|
| no $ price literals outside lib/overhaul/config.ts | PASS | scanned 16 overhaul page/component/seed source files; no $ price literal outside lib/overhaul/config.ts |

## /overhaul — functional @ 390x844

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 12 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about ; <input type=text> "Type your name" ; <button type=submit> "Continue" ; <button type=button> "Not now" ; <a> "Your page — today's workout and your num" href=/overhaul/today ; <a> "The workout logger — taps only, no typin" href=/overhaul/workout ; <a> "Your entries — one system, counted" href=/overhaul/entries |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <input type=text> "Type your name" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=submit> "Continue" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=button> "Not now" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <a> "Your page — today's workout and your num" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "The workout logger — taps only, no typin" href=/overhaul/workout | PASS | navigated to http://127.0.0.1:3217/overhaul/workout — HTTP 200, no page errors |
| click: <a> "Your entries — one system, counted" href=/overhaul/entries | PASS | navigated to http://127.0.0.1:3217/overhaul/entries — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/workout | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/entries | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| form: field "Your first name" fills | PASS | filled with "Gate Test", field now holds "Gate Test" |
| form: submit does not navigate | PASS | URL before submit: http://127.0.0.1:3217/overhaul — after submit: http://127.0.0.1:3217/overhaul |
| form: submit sends nothing (as designed) | PASS | no non-GET requests fired on submit |
| form: submit produces no page errors | PASS | no new page errors on submit |
| form: secondary button "Not now" is safe to tap | PASS | URL before: http://127.0.0.1:3217/overhaul — after: http://127.0.0.1:3217/overhaul; no page errors |

## /overhaul — functional @ 1366x768

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 12 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about ; <input type=text> "Type your name" ; <button type=submit> "Continue" ; <button type=button> "Not now" ; <a> "Your page — today's workout and your num" href=/overhaul/today ; <a> "The workout logger — taps only, no typin" href=/overhaul/workout ; <a> "Your entries — one system, counted" href=/overhaul/entries |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <input type=text> "Type your name" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=submit> "Continue" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=button> "Not now" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <a> "Your page — today's workout and your num" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "The workout logger — taps only, no typin" href=/overhaul/workout | PASS | navigated to http://127.0.0.1:3217/overhaul/workout — HTTP 200, no page errors |
| click: <a> "Your entries — one system, counted" href=/overhaul/entries | PASS | navigated to http://127.0.0.1:3217/overhaul/entries — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/workout | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/entries | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| form: field "Your first name" fills | PASS | filled with "Gate Test", field now holds "Gate Test" |
| form: submit does not navigate | PASS | URL before submit: http://127.0.0.1:3217/overhaul — after submit: http://127.0.0.1:3217/overhaul |
| form: submit sends nothing (as designed) | PASS | no non-GET requests fired on submit |
| form: submit produces no page errors | PASS | no new page errors on submit |
| form: secondary button "Not now" is safe to tap | PASS | URL before: http://127.0.0.1:3217/overhaul — after: http://127.0.0.1:3217/overhaul; no page errors |

## /internal/stub-map — functional @ 390x844

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 6 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /internal/stub-map — functional @ 1366x768

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 6 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /overhaul/today — functional @ 390x844

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 8 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about ; <a> "Start today's workout" href=/overhaul/workout ; <a> "See your entries" href=/overhaul/entries |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <a> "Start today's workout" href=/overhaul/workout | PASS | navigated to http://127.0.0.1:3217/overhaul/workout — HTTP 200, no page errors |
| click: <a> "See your entries" href=/overhaul/entries | PASS | navigated to http://127.0.0.1:3217/overhaul/entries — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/workout | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/entries | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /overhaul/today — functional @ 1366x768

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 8 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about ; <a> "Start today's workout" href=/overhaul/workout ; <a> "See your entries" href=/overhaul/entries |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <a> "Start today's workout" href=/overhaul/workout | PASS | navigated to http://127.0.0.1:3217/overhaul/workout — HTTP 200, no page errors |
| click: <a> "See your entries" href=/overhaul/entries | PASS | navigated to http://127.0.0.1:3217/overhaul/entries — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/workout | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/entries | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /overhaul/workout — functional @ 390x844

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 51 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about ; <button type=button> "40 lb Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Add effort for this set (you can skip it" ; <button type=button> "40 lb Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Add effort for this set (you can skip it" ; <button type=button> "40 lb Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Add effort for this set (you can skip it" ; <button type=button> "Easy" ; <button type=button> "Medium" ; <button type=button> "Hard" ; <button type=button> "Add your own note (you can skip it)" ; <button type=button> "25 lb Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Add effort for this set (you can skip it" ; <button type=button> "25 lb Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Add effort for this set (you can skip it" ; <button type=button> "25 lb Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Add effort for this set (you can skip it" ; <button type=button> "Easy" ; <button type=button> "Medium" ; <button type=button> "Hard" ; <button type=button> "Add your own note (you can skip it)" ; <button type=button> "Finish workout" |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <button type=button> "40 lb Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add effort for this set (you can skip it" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "40 lb Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add effort for this set (you can skip it" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "40 lb Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add effort for this set (you can skip it" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Easy" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Medium" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Hard" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add your own note (you can skip it)" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "25 lb Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add effort for this set (you can skip it" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "25 lb Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add effort for this set (you can skip it" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "25 lb Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add effort for this set (you can skip it" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Easy" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Medium" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Hard" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add your own note (you can skip it)" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Finish workout" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /overhaul/workout — functional @ 1366x768

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 51 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about ; <button type=button> "40 lb Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Add effort for this set (you can skip it" ; <button type=button> "40 lb Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Add effort for this set (you can skip it" ; <button type=button> "40 lb Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Add effort for this set (you can skip it" ; <button type=button> "Easy" ; <button type=button> "Medium" ; <button type=button> "Hard" ; <button type=button> "Add your own note (you can skip it)" ; <button type=button> "25 lb Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Add effort for this set (you can skip it" ; <button type=button> "25 lb Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Add effort for this set (you can skip it" ; <button type=button> "25 lb Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Add effort for this set (you can skip it" ; <button type=button> "Easy" ; <button type=button> "Medium" ; <button type=button> "Hard" ; <button type=button> "Add your own note (you can skip it)" ; <button type=button> "Finish workout" |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <button type=button> "40 lb Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add effort for this set (you can skip it" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "40 lb Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add effort for this set (you can skip it" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "40 lb Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add effort for this set (you can skip it" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Easy" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Medium" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Hard" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add your own note (you can skip it)" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "25 lb Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add effort for this set (you can skip it" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "25 lb Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add effort for this set (you can skip it" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "25 lb Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add effort for this set (you can skip it" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Easy" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Medium" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Hard" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add your own note (you can skip it)" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Finish workout" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /overhaul/entries — functional @ 390x844

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 6 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /overhaul/entries — functional @ 1366x768

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 6 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "Free Guide" href=/guide ; <a> "About" href=/about |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "Free Guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
