# Visual + Functional Gate Report — FL Best Trainer overhaul preview

- Run: 2026-12-31T08:31:43.447Z
- Build commit: 30ce1fa (branch grim/overhaul-preview)
- Engine: Playwright + headless Chromium, production build (`next build` + `next start`), dummy env values only — no production database.
- Routes in manifest: /overhaul, /overhaul/home, /internal/stub-map, /overhaul/today, /overhaul/workout, /overhaul/entries · Visual viewports: 360x800, 390x844, 768x1024, 1366x768, 1920x1080 · Functional viewports: 390x844, 1366x768
- Console-error rule: same-origin page errors FAIL. Cross-origin analytics errors and Vercel platform scripts (`/_vercel/*` — served by Vercel when deployed, 404 under a local `next start`) are printed verbatim as WARN. Link destinations: HTTP 404 FAILs always; HTTP >= 500 or console errors FAIL on manifest routes and are WARN (verbatim) on legacy routes, which this gate reaches only one hop from an overhaul link and cannot prove under dummy env.
- Colour-lock rule (Gavin's fence, 2026-12-29): the overhaul uses ONLY the approved palette. Per route and viewport, rendered computed colours (backgrounds, text, borders with a visible width/style, box-shadows) are sampled from the live DOM; any colour outside the 12 token colours parsed from lib/overhaul/tokens.ts FAILs and is listed verbatim. Fully transparent values are ignored; box-shadows may be black-alpha only.
- Page-rules set (Gavin, 2026-12-29; thresholds and the banned list are read from lib/overhaul/config.ts pageRules — data, not code): colour roles (pastel never carries text; gold only on the ink-black band and only on counted numbers; door blue only on tappables, reserved colours never on tappables; stone is captions on white only); contrast floor (every rendered text element measured against its effective ground, opacity blended; below 4.5:1 FAILs); counter honesty (a gold number must share its band with its how-we-count line); banned-words scan (legacy class title, competitor names from Stan's studies, fenced claim forms from the proof-claim registry's X-rules — hits listed verbatim); reading grade (Flesch-Kincaid of the visible text must be <= 3; a sentence unit is a punctuated sentence or a text-block line, and the word/sentence counts print with the grade; the hardest words are listed verbatim either way, never silently exempted; scope — customer-facing routes only: routes under the prefixes in config pageRules.readingGradeExcludes (/internal) are excluded by Gavin's ruling, 2026-12-29, and on those routes the measured grade prints as WARN / out of scope with the ruling named, never silently exempted; no other check is scoped); prices in config only (overhaul page/component/seed sources scanned for $ literals — any price typed outside lib/overhaul/config.ts FAILs with file:line).
- Tap floor + Look Bible checks (shell restyle, 2026-12-30): the mobile tap-target floor is 44px (the FL law, Look Bible LB-25 — it replaces the 40px floor the gate opened with, which was Plúr's measured stepper width, not FL's floor; inventory Q-03: the older-reader floor wins over the baseline, and both numbers are recorded in the Look Bible). LB-23 load order: per route, the raw server-rendered document is fetched with no script run, and the heading plus every manifest element's named text must be present in the first HTML. LB-24 reserved boxes: per route and viewport, every <img>/<video> must carry width+height attributes or a CSS aspect-ratio, so its space is reserved before it loads.
- Totals: 1014 PASS · 0 FAIL · 37 WARN — **GATE GREEN**

## /overhaul @ 360x800

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul/360x800.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=360, clientWidth=360, body.scrollWidth=360 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counter band showing the counted number (845) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: pounds line off the proof band below the counted threshold (TPR-F3) | PASS | selector "section" with text "pounds lifted by all members" — expected exactly 0, found 0 |
| element: PR-05 bone line, whole, on the points band (TPR-F4) | PASS | selector "section" with text "improve bone density slightly" — expected exactly 1, found 1 |
| element: element zone heading | PASS | selector "h2" with text "Real words zone" — expected exactly 1, found 1 |
| element: cards (three points + card frame states) | PASS | selector "article" — expected exactly 6, found 6 |
| element: guide form in two states (default + error) | PASS | selector "form" — expected exactly 2, found 2 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| tap targets >= 44px (mobile) | PASS | 22 measurable tap target(s), all >= 44x44px |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade -0.05 over 671 words / 151 sentences; hardest words (>= 3 syllables), verbatim: florida ×3, density ×2, stanifer ×1, exercise ×1 |

## /overhaul @ 390x844

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul/390x844.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=390, clientWidth=390, body.scrollWidth=390 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counter band showing the counted number (845) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: pounds line off the proof band below the counted threshold (TPR-F3) | PASS | selector "section" with text "pounds lifted by all members" — expected exactly 0, found 0 |
| element: PR-05 bone line, whole, on the points band (TPR-F4) | PASS | selector "section" with text "improve bone density slightly" — expected exactly 1, found 1 |
| element: element zone heading | PASS | selector "h2" with text "Real words zone" — expected exactly 1, found 1 |
| element: cards (three points + card frame states) | PASS | selector "article" — expected exactly 6, found 6 |
| element: guide form in two states (default + error) | PASS | selector "form" — expected exactly 2, found 2 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |
| tap targets >= 44px (mobile) | PASS | 22 measurable tap target(s), all >= 44x44px |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade -0.05 over 671 words / 151 sentences; hardest words (>= 3 syllables), verbatim: florida ×3, density ×2, stanifer ×1, exercise ×1 |

## /overhaul @ 768x1024

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul/768x1024.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=768, clientWidth=768, body.scrollWidth=768 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counter band showing the counted number (845) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: pounds line off the proof band below the counted threshold (TPR-F3) | PASS | selector "section" with text "pounds lifted by all members" — expected exactly 0, found 0 |
| element: PR-05 bone line, whole, on the points band (TPR-F4) | PASS | selector "section" with text "improve bone density slightly" — expected exactly 1, found 1 |
| element: element zone heading | PASS | selector "h2" with text "Real words zone" — expected exactly 1, found 1 |
| element: cards (three points + card frame states) | PASS | selector "article" — expected exactly 6, found 6 |
| element: guide form in two states (default + error) | PASS | selector "form" — expected exactly 2, found 2 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade -0.08 over 678 words / 155 sentences; hardest words (>= 3 syllables), verbatim: florida ×3, density ×2, stanifer ×1, exercise ×1 |

## /overhaul @ 1366x768

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul/1366x768.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1366, clientWidth=1366, body.scrollWidth=1366 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counter band showing the counted number (845) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: pounds line off the proof band below the counted threshold (TPR-F3) | PASS | selector "section" with text "pounds lifted by all members" — expected exactly 0, found 0 |
| element: PR-05 bone line, whole, on the points band (TPR-F4) | PASS | selector "section" with text "improve bone density slightly" — expected exactly 1, found 1 |
| element: element zone heading | PASS | selector "h2" with text "Real words zone" — expected exactly 1, found 1 |
| element: cards (three points + card frame states) | PASS | selector "article" — expected exactly 6, found 6 |
| element: guide form in two states (default + error) | PASS | selector "form" — expected exactly 2, found 2 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade -0.08 over 678 words / 155 sentences; hardest words (>= 3 syllables), verbatim: florida ×3, density ×2, stanifer ×1, exercise ×1 |

## /overhaul @ 1920x1080

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul/1920x1080.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1920, clientWidth=1920, body.scrollWidth=1920 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counter band showing the counted number (845) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: pounds line off the proof band below the counted threshold (TPR-F3) | PASS | selector "section" with text "pounds lifted by all members" — expected exactly 0, found 0 |
| element: PR-05 bone line, whole, on the points band (TPR-F4) | PASS | selector "section" with text "improve bone density slightly" — expected exactly 1, found 1 |
| element: element zone heading | PASS | selector "h2" with text "Real words zone" — expected exactly 1, found 1 |
| element: cards (three points + card frame states) | PASS | selector "article" — expected exactly 6, found 6 |
| element: guide form in two states (default + error) | PASS | selector "form" — expected exactly 2, found 2 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade -0.08 over 678 words / 155 sentences; hardest words (>= 3 syllables), verbatim: florida ×3, density ×2, stanifer ×1, exercise ×1 |

## /overhaul/home @ 360x800

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-home/360x800.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=360, clientWidth=360, body.scrollWidth=360 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counted hours as a sentence inside the coach proof, no stat band (TPR-F12) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: pounds line off the proof band below the counted threshold (TPR-F3) | PASS | selector "section" with text "pounds lifted by all members" — expected exactly 0, found 0 |
| element: PR-05 bone line, whole, on the points band (TPR-F4) | PASS | selector "section" with text "improve bone density slightly" — expected exactly 1, found 1 |
| element: named-teacher line in the hero (TPR-F14) | PASS | selector "section" with text "teaches older adults in Longboat Key" — expected exactly 1, found 1 |
| element: coach named with his credential (TPR-F5) | PASS | selector "section" with text "NASM-CPT" — expected exactly 1, found 1 |
| element: class band with the park and the booking door (TPR-F6) | PASS | selector "section" with text "Bayfront Park" — expected exactly 1, found 1 |
| element: tracker band off the visitor home page (TPR-F13) | PASS | selector "section" with text "Member pages" — expected exactly 0, found 0 |
| element: point cards | PASS | selector "article" — expected exactly 3, found 3 |
| element: guide form | PASS | selector "form" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| tap targets >= 44px (mobile) | PASS | 10 measurable tap target(s), all >= 44x44px |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| self-referential copy scan (DDA F2 — real pages never talk about the build) | PASS | none of the 6 self-referential words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.83 over 437 words / 83 sentences; hardest words (>= 3 syllables), verbatim: florida ×3, stanifer ×2, density ×2, exercise ×1, significant ×1, improvement ×1, flexibility ×1, beginners ×1 |

## /overhaul/home @ 390x844

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-home/390x844.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=390, clientWidth=390, body.scrollWidth=390 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counted hours as a sentence inside the coach proof, no stat band (TPR-F12) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: pounds line off the proof band below the counted threshold (TPR-F3) | PASS | selector "section" with text "pounds lifted by all members" — expected exactly 0, found 0 |
| element: PR-05 bone line, whole, on the points band (TPR-F4) | PASS | selector "section" with text "improve bone density slightly" — expected exactly 1, found 1 |
| element: named-teacher line in the hero (TPR-F14) | PASS | selector "section" with text "teaches older adults in Longboat Key" — expected exactly 1, found 1 |
| element: coach named with his credential (TPR-F5) | PASS | selector "section" with text "NASM-CPT" — expected exactly 1, found 1 |
| element: class band with the park and the booking door (TPR-F6) | PASS | selector "section" with text "Bayfront Park" — expected exactly 1, found 1 |
| element: tracker band off the visitor home page (TPR-F13) | PASS | selector "section" with text "Member pages" — expected exactly 0, found 0 |
| element: point cards | PASS | selector "article" — expected exactly 3, found 3 |
| element: guide form | PASS | selector "form" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |
| tap targets >= 44px (mobile) | PASS | 10 measurable tap target(s), all >= 44x44px |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| self-referential copy scan (DDA F2 — real pages never talk about the build) | PASS | none of the 6 self-referential words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.83 over 437 words / 83 sentences; hardest words (>= 3 syllables), verbatim: florida ×3, stanifer ×2, density ×2, exercise ×1, significant ×1, improvement ×1, flexibility ×1, beginners ×1 |

## /overhaul/home @ 768x1024

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-home/768x1024.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=768, clientWidth=768, body.scrollWidth=768 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counted hours as a sentence inside the coach proof, no stat band (TPR-F12) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: pounds line off the proof band below the counted threshold (TPR-F3) | PASS | selector "section" with text "pounds lifted by all members" — expected exactly 0, found 0 |
| element: PR-05 bone line, whole, on the points band (TPR-F4) | PASS | selector "section" with text "improve bone density slightly" — expected exactly 1, found 1 |
| element: named-teacher line in the hero (TPR-F14) | PASS | selector "section" with text "teaches older adults in Longboat Key" — expected exactly 1, found 1 |
| element: coach named with his credential (TPR-F5) | PASS | selector "section" with text "NASM-CPT" — expected exactly 1, found 1 |
| element: class band with the park and the booking door (TPR-F6) | PASS | selector "section" with text "Bayfront Park" — expected exactly 1, found 1 |
| element: tracker band off the visitor home page (TPR-F13) | PASS | selector "section" with text "Member pages" — expected exactly 0, found 0 |
| element: point cards | PASS | selector "article" — expected exactly 3, found 3 |
| element: guide form | PASS | selector "form" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| self-referential copy scan (DDA F2 — real pages never talk about the build) | PASS | none of the 6 self-referential words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.75 over 444 words / 87 sentences; hardest words (>= 3 syllables), verbatim: florida ×3, stanifer ×2, density ×2, exercise ×1, significant ×1, improvement ×1, flexibility ×1, beginners ×1 |

## /overhaul/home @ 1366x768

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-home/1366x768.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1366, clientWidth=1366, body.scrollWidth=1366 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counted hours as a sentence inside the coach proof, no stat band (TPR-F12) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: pounds line off the proof band below the counted threshold (TPR-F3) | PASS | selector "section" with text "pounds lifted by all members" — expected exactly 0, found 0 |
| element: PR-05 bone line, whole, on the points band (TPR-F4) | PASS | selector "section" with text "improve bone density slightly" — expected exactly 1, found 1 |
| element: named-teacher line in the hero (TPR-F14) | PASS | selector "section" with text "teaches older adults in Longboat Key" — expected exactly 1, found 1 |
| element: coach named with his credential (TPR-F5) | PASS | selector "section" with text "NASM-CPT" — expected exactly 1, found 1 |
| element: class band with the park and the booking door (TPR-F6) | PASS | selector "section" with text "Bayfront Park" — expected exactly 1, found 1 |
| element: tracker band off the visitor home page (TPR-F13) | PASS | selector "section" with text "Member pages" — expected exactly 0, found 0 |
| element: point cards | PASS | selector "article" — expected exactly 3, found 3 |
| element: guide form | PASS | selector "form" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| self-referential copy scan (DDA F2 — real pages never talk about the build) | PASS | none of the 6 self-referential words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.75 over 444 words / 87 sentences; hardest words (>= 3 syllables), verbatim: florida ×3, stanifer ×2, density ×2, exercise ×1, significant ×1, improvement ×1, flexibility ×1, beginners ×1 |

## /overhaul/home @ 1920x1080

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-home/1920x1080.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1920, clientWidth=1920, body.scrollWidth=1920 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: counted hours as a sentence inside the coach proof, no stat band (TPR-F12) | PASS | selector "section" with text "845" — expected exactly 1, found 1 |
| element: pounds line off the proof band below the counted threshold (TPR-F3) | PASS | selector "section" with text "pounds lifted by all members" — expected exactly 0, found 0 |
| element: PR-05 bone line, whole, on the points band (TPR-F4) | PASS | selector "section" with text "improve bone density slightly" — expected exactly 1, found 1 |
| element: named-teacher line in the hero (TPR-F14) | PASS | selector "section" with text "teaches older adults in Longboat Key" — expected exactly 1, found 1 |
| element: coach named with his credential (TPR-F5) | PASS | selector "section" with text "NASM-CPT" — expected exactly 1, found 1 |
| element: class band with the park and the booking door (TPR-F6) | PASS | selector "section" with text "Bayfront Park" — expected exactly 1, found 1 |
| element: tracker band off the visitor home page (TPR-F13) | PASS | selector "section" with text "Member pages" — expected exactly 0, found 0 |
| element: point cards | PASS | selector "article" — expected exactly 3, found 3 |
| element: guide form | PASS | selector "form" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| self-referential copy scan (DDA F2 — real pages never talk about the build) | PASS | none of the 6 self-referential words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.75 over 444 words / 87 sentences; hardest words (>= 3 syllables), verbatim: florida ×3, stanifer ×2, density ×2, exercise ×1, significant ×1, improvement ×1, flexibility ×1, beginners ×1 |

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
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |
| tap targets >= 44px (mobile) | PASS | 2 measurable tap target(s), all >= 44x44px |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) — out of scope for this route | WARN | not scored on /internal/stub-map: the 3rd-grade check scopes to customer-facing routes only; routes under /internal are excluded by Gavin's ruling, 2026-12-29 (this page mirrors the decision register's own wording). Measured grade, printed for the record: grade 13.19 over 5499 words / 176 sentences; hardest words (>= 3 syllables), verbatim: decision ×69, register ×63, candidate ×41, charity ×13, every ×10, guarantee ×8, membership ×8, completion ×7, referral ×7, verified ×7, community ×4, baseline ×4 |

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
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) |
| tap targets >= 44px (mobile) | PASS | 2 measurable tap target(s), all >= 44x44px |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) — out of scope for this route | WARN | not scored on /internal/stub-map: the 3rd-grade check scopes to customer-facing routes only; routes under /internal are excluded by Gavin's ruling, 2026-12-29 (this page mirrors the decision register's own wording). Measured grade, printed for the record: grade 13.19 over 5499 words / 176 sentences; hardest words (>= 3 syllables), verbatim: decision ×69, register ×63, candidate ×41, charity ×13, every ×10, guarantee ×8, membership ×8, completion ×7, referral ×7, verified ×7, community ×4, baseline ×4 |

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
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) — out of scope for this route | WARN | not scored on /internal/stub-map: the 3rd-grade check scopes to customer-facing routes only; routes under /internal are excluded by Gavin's ruling, 2026-12-29 (this page mirrors the decision register's own wording). Measured grade, printed for the record: grade 12.93 over 5506 words / 180 sentences; hardest words (>= 3 syllables), verbatim: decision ×69, register ×63, candidate ×41, charity ×13, every ×10, guarantee ×8, membership ×8, completion ×7, referral ×7, verified ×7, community ×4, baseline ×4 |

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
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) — out of scope for this route | WARN | not scored on /internal/stub-map: the 3rd-grade check scopes to customer-facing routes only; routes under /internal are excluded by Gavin's ruling, 2026-12-29 (this page mirrors the decision register's own wording). Measured grade, printed for the record: grade 12.93 over 5506 words / 180 sentences; hardest words (>= 3 syllables), verbatim: decision ×69, register ×63, candidate ×41, charity ×13, every ×10, guarantee ×8, membership ×8, completion ×7, referral ×7, verified ×7, community ×4, baseline ×4 |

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
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) — out of scope for this route | WARN | not scored on /internal/stub-map: the 3rd-grade check scopes to customer-facing routes only; routes under /internal are excluded by Gavin's ruling, 2026-12-29 (this page mirrors the decision register's own wording). Measured grade, printed for the record: grade 12.93 over 5506 words / 180 sentences; hardest words (>= 3 syllables), verbatim: decision ×69, register ×63, candidate ×41, charity ×13, every ×10, guarantee ×8, membership ×8, completion ×7, referral ×7, verified ×7, community ×4, baseline ×4 |

## /overhaul/today @ 360x800

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-today/360x800.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=360, clientWidth=360, body.scrollWidth=360 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: start today's workout link | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| element: coach greeting in the header band (TPR-T1) | PASS | selector "p" with text "Gavin here" — expected exactly 1, found 1 |
| element: her counts in sentence form (F-08, TPR-T2) | PASS | selector "p" with text "counted from your entries" — expected exactly 1, found 1 |
| element: entries doors under the destination's own name (TPR-T3, renamed by TPR-T9) | PASS | selector "a" with text "See your entries" — expected exactly 2, found 2 |
| element: First Light explained in one line (TPR-T4) | PASS | selector "p" with text "you choose a free reward" — expected exactly 1, found 1 |
| element: loyalty one line (F-08) | PASS | selector "p" with text "to go to First Light" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |
| tap targets >= 44px (mobile) | PASS | 5 measurable tap target(s), all >= 44x44px |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.13 over 256 words / 37 sentences; hardest words (>= 3 syllables), verbatim: every ×2, florida ×2, eleanor ×1, everything ×1, estimated ×1, initiate ×1, giveaways ×1, density ×1 |

## /overhaul/today @ 390x844

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-today/390x844.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=390, clientWidth=390, body.scrollWidth=390 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: start today's workout link | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| element: coach greeting in the header band (TPR-T1) | PASS | selector "p" with text "Gavin here" — expected exactly 1, found 1 |
| element: her counts in sentence form (F-08, TPR-T2) | PASS | selector "p" with text "counted from your entries" — expected exactly 1, found 1 |
| element: entries doors under the destination's own name (TPR-T3, renamed by TPR-T9) | PASS | selector "a" with text "See your entries" — expected exactly 2, found 2 |
| element: First Light explained in one line (TPR-T4) | PASS | selector "p" with text "you choose a free reward" — expected exactly 1, found 1 |
| element: loyalty one line (F-08) | PASS | selector "p" with text "to go to First Light" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| tap targets >= 44px (mobile) | PASS | 5 measurable tap target(s), all >= 44x44px |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.13 over 256 words / 37 sentences; hardest words (>= 3 syllables), verbatim: every ×2, florida ×2, eleanor ×1, everything ×1, estimated ×1, initiate ×1, giveaways ×1, density ×1 |

## /overhaul/today @ 768x1024

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-today/768x1024.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=768, clientWidth=768, body.scrollWidth=768 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: start today's workout link | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| element: coach greeting in the header band (TPR-T1) | PASS | selector "p" with text "Gavin here" — expected exactly 1, found 1 |
| element: her counts in sentence form (F-08, TPR-T2) | PASS | selector "p" with text "counted from your entries" — expected exactly 1, found 1 |
| element: entries doors under the destination's own name (TPR-T3, renamed by TPR-T9) | PASS | selector "a" with text "See your entries" — expected exactly 2, found 2 |
| element: First Light explained in one line (TPR-T4) | PASS | selector "p" with text "you choose a free reward" — expected exactly 1, found 1 |
| element: loyalty one line (F-08) | PASS | selector "p" with text "to go to First Light" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 1.9 over 263 words / 41 sentences; hardest words (>= 3 syllables), verbatim: every ×2, florida ×2, eleanor ×1, everything ×1, estimated ×1, initiate ×1, giveaways ×1, density ×1 |

## /overhaul/today @ 1366x768

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-today/1366x768.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1366, clientWidth=1366, body.scrollWidth=1366 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: start today's workout link | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| element: coach greeting in the header band (TPR-T1) | PASS | selector "p" with text "Gavin here" — expected exactly 1, found 1 |
| element: her counts in sentence form (F-08, TPR-T2) | PASS | selector "p" with text "counted from your entries" — expected exactly 1, found 1 |
| element: entries doors under the destination's own name (TPR-T3, renamed by TPR-T9) | PASS | selector "a" with text "See your entries" — expected exactly 2, found 2 |
| element: First Light explained in one line (TPR-T4) | PASS | selector "p" with text "you choose a free reward" — expected exactly 1, found 1 |
| element: loyalty one line (F-08) | PASS | selector "p" with text "to go to First Light" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 1.9 over 263 words / 41 sentences; hardest words (>= 3 syllables), verbatim: every ×2, florida ×2, eleanor ×1, everything ×1, estimated ×1, initiate ×1, giveaways ×1, density ×1 |

## /overhaul/today @ 1920x1080

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-today/1920x1080.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1920, clientWidth=1920, body.scrollWidth=1920 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: start today's workout link | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| element: coach greeting in the header band (TPR-T1) | PASS | selector "p" with text "Gavin here" — expected exactly 1, found 1 |
| element: her counts in sentence form (F-08, TPR-T2) | PASS | selector "p" with text "counted from your entries" — expected exactly 1, found 1 |
| element: entries doors under the destination's own name (TPR-T3, renamed by TPR-T9) | PASS | selector "a" with text "See your entries" — expected exactly 2, found 2 |
| element: First Light explained in one line (TPR-T4) | PASS | selector "p" with text "you choose a free reward" — expected exactly 1, found 1 |
| element: loyalty one line (F-08) | PASS | selector "p" with text "to go to First Light" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 1.9 over 263 words / 41 sentences; hardest words (>= 3 syllables), verbatim: every ×2, florida ×2, eleanor ×1, everything ×1, estimated ×1, initiate ×1, giveaways ×1, density ×1 |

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
| element: squat descent named Stretch (TPR-W1) | PASS | selector "article" with text "Stretch: sit your hips back and down" — expected exactly 1, found 1 |
| element: squat lowering named Stretch back out (TPR-W1) | PASS | selector "article" with text "Stretch back out: lower back down slow" — expected exactly 1, found 1 |
| element: no card names the descent Stretch back out (TPR-W1) | PASS | selector "article" with text "Stretch back out: sit your hips back" — expected exactly 0, found 0 |
| element: unit spelled pounds, never lb, on the cards (TPR-W2) | PASS | selector "article" with text " lb" — expected exactly 0, found 0 |
| element: no per-set effort openers (TPR-W6) | PASS | selector "button" with text "Add effort for this set" — expected exactly 0, found 0 |
| element: coach named on the weekly cue (TPR-W8) | PASS | selector "p" with text "From your coach, Gavin Stanifer" — expected exactly 1, found 1 |
| element: the method named below the sets on each card (TPR-W5) | PASS | selector "article" with text "The method for this one" — expected exactly 2, found 2 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| tap targets >= 44px (mobile) | PASS | 41 measurable tap target(s), all >= 44x44px |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.39 over 553 words / 115 sentences; hardest words (>= 3 syllables), verbatim: initiate ×4, exercise ×3, movement ×2, florida ×2, stanifer ×1, every ×1, exercises ×1, library ×1, density ×1 |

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
| element: squat descent named Stretch (TPR-W1) | PASS | selector "article" with text "Stretch: sit your hips back and down" — expected exactly 1, found 1 |
| element: squat lowering named Stretch back out (TPR-W1) | PASS | selector "article" with text "Stretch back out: lower back down slow" — expected exactly 1, found 1 |
| element: no card names the descent Stretch back out (TPR-W1) | PASS | selector "article" with text "Stretch back out: sit your hips back" — expected exactly 0, found 0 |
| element: unit spelled pounds, never lb, on the cards (TPR-W2) | PASS | selector "article" with text " lb" — expected exactly 0, found 0 |
| element: no per-set effort openers (TPR-W6) | PASS | selector "button" with text "Add effort for this set" — expected exactly 0, found 0 |
| element: coach named on the weekly cue (TPR-W8) | PASS | selector "p" with text "From your coach, Gavin Stanifer" — expected exactly 1, found 1 |
| element: the method named below the sets on each card (TPR-W5) | PASS | selector "article" with text "The method for this one" — expected exactly 2, found 2 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| tap targets >= 44px (mobile) | PASS | 41 measurable tap target(s), all >= 44x44px |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.39 over 553 words / 115 sentences; hardest words (>= 3 syllables), verbatim: initiate ×4, exercise ×3, movement ×2, florida ×2, stanifer ×1, every ×1, exercises ×1, library ×1, density ×1 |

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
| element: squat descent named Stretch (TPR-W1) | PASS | selector "article" with text "Stretch: sit your hips back and down" — expected exactly 1, found 1 |
| element: squat lowering named Stretch back out (TPR-W1) | PASS | selector "article" with text "Stretch back out: lower back down slow" — expected exactly 1, found 1 |
| element: no card names the descent Stretch back out (TPR-W1) | PASS | selector "article" with text "Stretch back out: sit your hips back" — expected exactly 0, found 0 |
| element: unit spelled pounds, never lb, on the cards (TPR-W2) | PASS | selector "article" with text " lb" — expected exactly 0, found 0 |
| element: no per-set effort openers (TPR-W6) | PASS | selector "button" with text "Add effort for this set" — expected exactly 0, found 0 |
| element: coach named on the weekly cue (TPR-W8) | PASS | selector "p" with text "From your coach, Gavin Stanifer" — expected exactly 1, found 1 |
| element: the method named below the sets on each card (TPR-W5) | PASS | selector "article" with text "The method for this one" — expected exactly 2, found 2 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.34 over 560 words / 119 sentences; hardest words (>= 3 syllables), verbatim: initiate ×4, exercise ×3, movement ×2, florida ×2, stanifer ×1, every ×1, exercises ×1, library ×1, density ×1 |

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
| element: squat descent named Stretch (TPR-W1) | PASS | selector "article" with text "Stretch: sit your hips back and down" — expected exactly 1, found 1 |
| element: squat lowering named Stretch back out (TPR-W1) | PASS | selector "article" with text "Stretch back out: lower back down slow" — expected exactly 1, found 1 |
| element: no card names the descent Stretch back out (TPR-W1) | PASS | selector "article" with text "Stretch back out: sit your hips back" — expected exactly 0, found 0 |
| element: unit spelled pounds, never lb, on the cards (TPR-W2) | PASS | selector "article" with text " lb" — expected exactly 0, found 0 |
| element: no per-set effort openers (TPR-W6) | PASS | selector "button" with text "Add effort for this set" — expected exactly 0, found 0 |
| element: coach named on the weekly cue (TPR-W8) | PASS | selector "p" with text "From your coach, Gavin Stanifer" — expected exactly 1, found 1 |
| element: the method named below the sets on each card (TPR-W5) | PASS | selector "article" with text "The method for this one" — expected exactly 2, found 2 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.34 over 560 words / 119 sentences; hardest words (>= 3 syllables), verbatim: initiate ×4, exercise ×3, movement ×2, florida ×2, stanifer ×1, every ×1, exercises ×1, library ×1, density ×1 |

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
| element: squat descent named Stretch (TPR-W1) | PASS | selector "article" with text "Stretch: sit your hips back and down" — expected exactly 1, found 1 |
| element: squat lowering named Stretch back out (TPR-W1) | PASS | selector "article" with text "Stretch back out: lower back down slow" — expected exactly 1, found 1 |
| element: no card names the descent Stretch back out (TPR-W1) | PASS | selector "article" with text "Stretch back out: sit your hips back" — expected exactly 0, found 0 |
| element: unit spelled pounds, never lb, on the cards (TPR-W2) | PASS | selector "article" with text " lb" — expected exactly 0, found 0 |
| element: no per-set effort openers (TPR-W6) | PASS | selector "button" with text "Add effort for this set" — expected exactly 0, found 0 |
| element: coach named on the weekly cue (TPR-W8) | PASS | selector "p" with text "From your coach, Gavin Stanifer" — expected exactly 1, found 1 |
| element: the method named below the sets on each card (TPR-W5) | PASS | selector "article" with text "The method for this one" — expected exactly 2, found 2 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 0.34 over 560 words / 119 sentences; hardest words (>= 3 syllables), verbatim: initiate ×4, exercise ×3, movement ×2, florida ×2, stanifer ×1, every ×1, exercises ×1, library ×1, density ×1 |

## /overhaul/entries @ 360x800

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-entries/360x800.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=360, clientWidth=360, body.scrollWidth=360 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: the coach's word at the head of the ledger (TPR-E1) | PASS | selector "p" with text "Gavin here" — expected exactly 1, found 1 |
| element: entries balance line (L-01/L-02) | PASS | selector "p" with text "entries in your balance" — expected exactly 1, found 1 |
| element: section headings at h2, below the page title (TPR-E6) | PASS | selector "h2" — expected exactly 2, found 2 |
| element: free rate line with the weekly cap (L-02) | PASS | selector "li" with text "up to 3 a week" — expected exactly 1, found 1 |
| element: earner rate line, explained in her words (L-03, TPR-E7) | PASS | selector "li" with text "Show Your Work is the group" — expected exactly 1, found 1 |
| element: no unexplained Show Your Work earners line (TPR-E7) | PASS | selector "li" with text "Show Your Work earners" — expected exactly 0, found 0 |
| element: the season named with its end (TPR-E4) | PASS | selector "li" with text "It ends on" — expected exactly 1, found 1 |
| element: no cost-framed telling of free (TPR-E7) | PASS | selector "li" with text "It costs 0 entries" — expected exactly 0, found 0 |
| element: entries ledger table | PASS | selector "table" — expected exactly 1, found 1 |
| element: counted pounds on the ledger lines (TPR-E2) | PASS | selector "th" with text "Pounds counted" — expected exactly 1, found 1 |
| element: the ledger's lines as phone blocks — every value in one reading line (TPR-E8) | PASS | selector "li" with text "pounds counted" — expected exactly 3, found 3 |
| element: her counted total beside the lines (TPR-E2) | PASS | selector "p" with text "pounds in all" — expected exactly 1, found 1 |
| element: the onward door to the earning (TPR-E5) | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| tap targets >= 44px (mobile) | PASS | 3 measurable tap target(s), all >= 44x44px |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.73 over 341 words / 51 sentences; hardest words (>= 3 syllables), verbatim: giveaways ×2, giveaway ×2, florida ×2, eleanor ×1, every ×1, february ×1, charity ×1, everyone ×1, density ×1 |

## /overhaul/entries @ 390x844

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-entries/390x844.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=390, clientWidth=390, body.scrollWidth=390 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: the coach's word at the head of the ledger (TPR-E1) | PASS | selector "p" with text "Gavin here" — expected exactly 1, found 1 |
| element: entries balance line (L-01/L-02) | PASS | selector "p" with text "entries in your balance" — expected exactly 1, found 1 |
| element: section headings at h2, below the page title (TPR-E6) | PASS | selector "h2" — expected exactly 2, found 2 |
| element: free rate line with the weekly cap (L-02) | PASS | selector "li" with text "up to 3 a week" — expected exactly 1, found 1 |
| element: earner rate line, explained in her words (L-03, TPR-E7) | PASS | selector "li" with text "Show Your Work is the group" — expected exactly 1, found 1 |
| element: no unexplained Show Your Work earners line (TPR-E7) | PASS | selector "li" with text "Show Your Work earners" — expected exactly 0, found 0 |
| element: the season named with its end (TPR-E4) | PASS | selector "li" with text "It ends on" — expected exactly 1, found 1 |
| element: no cost-framed telling of free (TPR-E7) | PASS | selector "li" with text "It costs 0 entries" — expected exactly 0, found 0 |
| element: entries ledger table | PASS | selector "table" — expected exactly 1, found 1 |
| element: counted pounds on the ledger lines (TPR-E2) | PASS | selector "th" with text "Pounds counted" — expected exactly 1, found 1 |
| element: the ledger's lines as phone blocks — every value in one reading line (TPR-E8) | PASS | selector "li" with text "pounds counted" — expected exactly 3, found 3 |
| element: her counted total beside the lines (TPR-E2) | PASS | selector "p" with text "pounds in all" — expected exactly 1, found 1 |
| element: the onward door to the earning (TPR-E5) | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| tap targets >= 44px (mobile) | PASS | 3 measurable tap target(s), all >= 44x44px |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.73 over 341 words / 51 sentences; hardest words (>= 3 syllables), verbatim: giveaways ×2, giveaway ×2, florida ×2, eleanor ×1, every ×1, february ×1, charity ×1, everyone ×1, density ×1 |

## /overhaul/entries @ 768x1024

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-entries/768x1024.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=768, clientWidth=768, body.scrollWidth=768 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: the coach's word at the head of the ledger (TPR-E1) | PASS | selector "p" with text "Gavin here" — expected exactly 1, found 1 |
| element: entries balance line (L-01/L-02) | PASS | selector "p" with text "entries in your balance" — expected exactly 1, found 1 |
| element: section headings at h2, below the page title (TPR-E6) | PASS | selector "h2" — expected exactly 2, found 2 |
| element: free rate line with the weekly cap (L-02) | PASS | selector "li" with text "up to 3 a week" — expected exactly 1, found 1 |
| element: earner rate line, explained in her words (L-03, TPR-E7) | PASS | selector "li" with text "Show Your Work is the group" — expected exactly 1, found 1 |
| element: no unexplained Show Your Work earners line (TPR-E7) | PASS | selector "li" with text "Show Your Work earners" — expected exactly 0, found 0 |
| element: the season named with its end (TPR-E4) | PASS | selector "li" with text "It ends on" — expected exactly 1, found 1 |
| element: no cost-framed telling of free (TPR-E7) | PASS | selector "li" with text "It costs 0 entries" — expected exactly 0, found 0 |
| element: entries ledger table | PASS | selector "table" — expected exactly 1, found 1 |
| element: counted pounds on the ledger lines (TPR-E2) | PASS | selector "th" with text "Pounds counted" — expected exactly 1, found 1 |
| element: the ledger's lines as phone blocks — every value in one reading line (TPR-E8) | PASS | selector "li" with text "pounds counted" — expected exactly 3, found 3 |
| element: her counted total beside the lines (TPR-E2) | PASS | selector "p" with text "pounds in all" — expected exactly 1, found 1 |
| element: the onward door to the earning (TPR-E5) | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.52 over 342 words / 53 sentences; hardest words (>= 3 syllables), verbatim: giveaways ×2, giveaway ×2, florida ×2, eleanor ×1, every ×1, february ×1, charity ×1, everyone ×1, density ×1 |

## /overhaul/entries @ 1366x768

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-entries/1366x768.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1366, clientWidth=1366, body.scrollWidth=1366 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: the coach's word at the head of the ledger (TPR-E1) | PASS | selector "p" with text "Gavin here" — expected exactly 1, found 1 |
| element: entries balance line (L-01/L-02) | PASS | selector "p" with text "entries in your balance" — expected exactly 1, found 1 |
| element: section headings at h2, below the page title (TPR-E6) | PASS | selector "h2" — expected exactly 2, found 2 |
| element: free rate line with the weekly cap (L-02) | PASS | selector "li" with text "up to 3 a week" — expected exactly 1, found 1 |
| element: earner rate line, explained in her words (L-03, TPR-E7) | PASS | selector "li" with text "Show Your Work is the group" — expected exactly 1, found 1 |
| element: no unexplained Show Your Work earners line (TPR-E7) | PASS | selector "li" with text "Show Your Work earners" — expected exactly 0, found 0 |
| element: the season named with its end (TPR-E4) | PASS | selector "li" with text "It ends on" — expected exactly 1, found 1 |
| element: no cost-framed telling of free (TPR-E7) | PASS | selector "li" with text "It costs 0 entries" — expected exactly 0, found 0 |
| element: entries ledger table | PASS | selector "table" — expected exactly 1, found 1 |
| element: counted pounds on the ledger lines (TPR-E2) | PASS | selector "th" with text "Pounds counted" — expected exactly 1, found 1 |
| element: the ledger's lines as phone blocks — every value in one reading line (TPR-E8) | PASS | selector "li" with text "pounds counted" — expected exactly 3, found 3 |
| element: her counted total beside the lines (TPR-E2) | PASS | selector "p" with text "pounds in all" — expected exactly 1, found 1 |
| element: the onward door to the earning (TPR-E5) | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.52 over 342 words / 53 sentences; hardest words (>= 3 syllables), verbatim: giveaways ×2, giveaway ×2, florida ×2, eleanor ×1, every ×1, february ×1, charity ×1, everyone ×1, density ×1 |

## /overhaul/entries @ 1920x1080

| Check | Result | Detail |
|---|---|---|
| page loads (HTTP 200) | PASS | HTTP 200 |
| screenshot saved | PASS | test-results/visual/overhaul-entries/1920x1080.png |
| no horizontal overflow | PASS | documentElement.scrollWidth=1920, clientWidth=1920, body.scrollWidth=1920 |
| element: site header | PASS | selector "header" — expected exactly 1, found 1 |
| element: page heading (h1) | PASS | selector "h1" — expected exactly 1, found 1 |
| element: the coach's word at the head of the ledger (TPR-E1) | PASS | selector "p" with text "Gavin here" — expected exactly 1, found 1 |
| element: entries balance line (L-01/L-02) | PASS | selector "p" with text "entries in your balance" — expected exactly 1, found 1 |
| element: section headings at h2, below the page title (TPR-E6) | PASS | selector "h2" — expected exactly 2, found 2 |
| element: free rate line with the weekly cap (L-02) | PASS | selector "li" with text "up to 3 a week" — expected exactly 1, found 1 |
| element: earner rate line, explained in her words (L-03, TPR-E7) | PASS | selector "li" with text "Show Your Work is the group" — expected exactly 1, found 1 |
| element: no unexplained Show Your Work earners line (TPR-E7) | PASS | selector "li" with text "Show Your Work earners" — expected exactly 0, found 0 |
| element: the season named with its end (TPR-E4) | PASS | selector "li" with text "It ends on" — expected exactly 1, found 1 |
| element: no cost-framed telling of free (TPR-E7) | PASS | selector "li" with text "It costs 0 entries" — expected exactly 0, found 0 |
| element: entries ledger table | PASS | selector "table" — expected exactly 1, found 1 |
| element: counted pounds on the ledger lines (TPR-E2) | PASS | selector "th" with text "Pounds counted" — expected exactly 1, found 1 |
| element: the ledger's lines as phone blocks — every value in one reading line (TPR-E8) | PASS | selector "li" with text "pounds counted" — expected exactly 3, found 3 |
| element: her counted total beside the lines (TPR-E2) | PASS | selector "p" with text "pounds in all" — expected exactly 1, found 1 |
| element: the onward door to the earning (TPR-E5) | PASS | selector "a" with text "Start today's workout" — expected exactly 1, found 1 |
| no failed image loads | PASS | 0 <img> element(s), all loaded |
| no page console errors | PASS | no same-origin page errors (external/platform noise listed separately) |
| external/platform console noise (not page code) | WARN | Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/speed-insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: the server responded with a status of 404 (Not Found) [at http://127.0.0.1:3217/_vercel/insights/script.js] (Vercel platform script (served by Vercel when deployed; 404 under local next start)) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.googletagmanager.com/gtag/js?id=G-G1B5Z6XR42] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://connect.facebook.net/en_US/fbevents.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://www.clarity.ms/tag/zqfysc4m3g] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://s.pinimg.com/ct/core.js] (external service) \| Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED [at https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=DCCO9DJC77U24IQ6H4VG&lib=ttq] (external service) |
| reserved boxes (LB-24: every image ships with its space reserved) | PASS | no <img> or <video> elements on this page |
| colour lock (approved palette only) | PASS | every rendered background/text/border/shadow colour is one of the 12 token colours |
| colour roles (pastel / gold / door / stone jobs) | PASS | pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only |
| contrast floor (text >= 4.5:1) | PASS | every rendered text element measures at or above 4.5:1 against its ground |
| counter honesty (gold number + how-we-count line) | PASS | every gold number shares its band with its how-we-count line |
| banned words scan (legacy title / competitors / fenced claims) | PASS | none of the 16 banned words/phrases from lib/overhaul/config.ts appear in the visible text |
| reading grade (Flesch-Kincaid <= 3) | PASS | grade 2.52 over 342 words / 53 sentences; hardest words (>= 3 syllables), verbatim: giveaways ×2, giveaway ×2, florida ×2, eleanor ×1, every ×1, february ×1, charity ×1, everyone ×1, density ×1 |

## SOURCE SCAN — prices in config only @ —

| Check | Result | Detail |
|---|---|---|
| no $ price literals outside lib/overhaul/config.ts | PASS | scanned 19 overhaul page/component/seed source files; no $ price literal outside lib/overhaul/config.ts |

## /overhaul — load order (LB-23) @ —

| Check | Result | Detail |
|---|---|---|
| load order (LB-23): the page document arrives (HTTP 200) | PASS | HTTP 200 for the raw document at /overhaul |
| load order (LB-23): the page heading is in the first HTML | PASS | h1 in the server-rendered document: "Showcase" |
| load order (LB-23): "counter band showing the counted number (845)" is in the first HTML | PASS | "845" present in the server-rendered document, before any script runs |
| load order (LB-23): "pounds line off the proof band below the counted threshold (TPR-F3)" is absent from the first HTML (absence pin) | PASS | "pounds lifted by all members" absent from the server-rendered document, as the pin requires |
| load order (LB-23): "PR-05 bone line, whole, on the points band (TPR-F4)" is in the first HTML | PASS | "improve bone density slightly" present in the server-rendered document, before any script runs |
| load order (LB-23): "element zone heading" is in the first HTML | PASS | "Real words zone" present in the server-rendered document, before any script runs |

## /overhaul/home — load order (LB-23) @ —

| Check | Result | Detail |
|---|---|---|
| load order (LB-23): the page document arrives (HTTP 200) | PASS | HTTP 200 for the raw document at /overhaul/home |
| load order (LB-23): the page heading is in the first HTML | PASS | h1 in the server-rendered document: "Strong for life, at home" |
| load order (LB-23): "counted hours as a sentence inside the coach proof, no stat band (TPR-F12)" is in the first HTML | PASS | "845" present in the server-rendered document, before any script runs |
| load order (LB-23): "pounds line off the proof band below the counted threshold (TPR-F3)" is absent from the first HTML (absence pin) | PASS | "pounds lifted by all members" absent from the server-rendered document, as the pin requires |
| load order (LB-23): "PR-05 bone line, whole, on the points band (TPR-F4)" is in the first HTML | PASS | "improve bone density slightly" present in the server-rendered document, before any script runs |
| load order (LB-23): "named-teacher line in the hero (TPR-F14)" is in the first HTML | PASS | "teaches older adults in Longboat Key" present in the server-rendered document, before any script runs |
| load order (LB-23): "coach named with his credential (TPR-F5)" is in the first HTML | PASS | "NASM-CPT" present in the server-rendered document, before any script runs |
| load order (LB-23): "class band with the park and the booking door (TPR-F6)" is in the first HTML | PASS | "Bayfront Park" present in the server-rendered document, before any script runs |
| load order (LB-23): "tracker band off the visitor home page (TPR-F13)" is absent from the first HTML (absence pin) | PASS | "Member pages" absent from the server-rendered document, as the pin requires |

## /internal/stub-map — load order (LB-23) @ —

| Check | Result | Detail |
|---|---|---|
| load order (LB-23): the page document arrives (HTTP 200) | PASS | HTTP 200 for the raw document at /internal/stub-map |
| load order (LB-23): the page heading is in the first HTML | PASS | h1 in the server-rendered document: "Stub map — internal" |

## /overhaul/today — load order (LB-23) @ —

| Check | Result | Detail |
|---|---|---|
| load order (LB-23): the page document arrives (HTTP 200) | PASS | HTTP 200 for the raw document at /overhaul/today |
| load order (LB-23): the page heading is in the first HTML | PASS | h1 in the server-rendered document: "Your page" |
| load order (LB-23): "start today's workout link" is in the first HTML | PASS | "Start today's workout" present in the server-rendered document, before any script runs |
| load order (LB-23): "coach greeting in the header band (TPR-T1)" is in the first HTML | PASS | "Gavin here" present in the server-rendered document, before any script runs |
| load order (LB-23): "her counts in sentence form (F-08, TPR-T2)" is in the first HTML | PASS | "counted from your entries" present in the server-rendered document, before any script runs |
| load order (LB-23): "entries doors under the destination's own name (TPR-T3, renamed by TPR-T9)" is in the first HTML | PASS | "See your entries" present in the server-rendered document, before any script runs |
| load order (LB-23): "First Light explained in one line (TPR-T4)" is in the first HTML | PASS | "you choose a free reward" present in the server-rendered document, before any script runs |
| load order (LB-23): "loyalty one line (F-08)" is in the first HTML | PASS | "to go to First Light" present in the server-rendered document, before any script runs |

## /overhaul/workout — load order (LB-23) @ —

| Check | Result | Detail |
|---|---|---|
| load order (LB-23): the page document arrives (HTTP 200) | PASS | HTTP 200 for the raw document at /overhaul/workout |
| load order (LB-23): the page heading is in the first HTML | PASS | h1 in the server-rendered document: "Today's workout" |
| load order (LB-23): "system recap strip (the method, always on screen)" is in the first HTML | PASS | "Initiate" present in the server-rendered document, before any script runs |
| load order (LB-23): "finish workout button" is in the first HTML | PASS | "Finish workout" present in the server-rendered document, before any script runs |
| load order (LB-23): "ghost weight buttons (last session, tap to confirm)" is in the first HTML | PASS | "Tap if the same" present in the server-rendered document, before any script runs |
| load order (LB-23): "squat descent named Stretch (TPR-W1)" is in the first HTML | PASS | "Stretch: sit your hips back and down" present in the server-rendered document, before any script runs |
| load order (LB-23): "squat lowering named Stretch back out (TPR-W1)" is in the first HTML | PASS | "Stretch back out: lower back down slow" present in the server-rendered document, before any script runs |
| load order (LB-23): "no card names the descent Stretch back out (TPR-W1)" is absent from the first HTML (absence pin) | PASS | "Stretch back out: sit your hips back" absent from the server-rendered document, as the pin requires |
| load order (LB-23): "unit spelled pounds, never lb, on the cards (TPR-W2)" is absent from the first HTML (absence pin) | PASS | " lb" absent from the server-rendered document, as the pin requires |
| load order (LB-23): "no per-set effort openers (TPR-W6)" is absent from the first HTML (absence pin) | PASS | "Add effort for this set" absent from the server-rendered document, as the pin requires |
| load order (LB-23): "coach named on the weekly cue (TPR-W8)" is in the first HTML | PASS | "From your coach, Gavin Stanifer" present in the server-rendered document, before any script runs |
| load order (LB-23): "the method named below the sets on each card (TPR-W5)" is in the first HTML | PASS | "The method for this one" present in the server-rendered document, before any script runs |

## /overhaul/entries — load order (LB-23) @ —

| Check | Result | Detail |
|---|---|---|
| load order (LB-23): the page document arrives (HTTP 200) | PASS | HTTP 200 for the raw document at /overhaul/entries |
| load order (LB-23): the page heading is in the first HTML | PASS | h1 in the server-rendered document: "Your entries" |
| load order (LB-23): "the coach's word at the head of the ledger (TPR-E1)" is in the first HTML | PASS | "Gavin here" present in the server-rendered document, before any script runs |
| load order (LB-23): "entries balance line (L-01/L-02)" is in the first HTML | PASS | "entries in your balance" present in the server-rendered document, before any script runs |
| load order (LB-23): "free rate line with the weekly cap (L-02)" is in the first HTML | PASS | "up to 3 a week" present in the server-rendered document, before any script runs |
| load order (LB-23): "earner rate line, explained in her words (L-03, TPR-E7)" is in the first HTML | PASS | "Show Your Work is the group" present in the server-rendered document, before any script runs |
| load order (LB-23): "no unexplained Show Your Work earners line (TPR-E7)" is absent from the first HTML (absence pin) | PASS | "Show Your Work earners" absent from the server-rendered document, as the pin requires |
| load order (LB-23): "the season named with its end (TPR-E4)" is in the first HTML | PASS | "It ends on" present in the server-rendered document, before any script runs |
| load order (LB-23): "no cost-framed telling of free (TPR-E7)" is absent from the first HTML (absence pin) | PASS | "It costs 0 entries" absent from the server-rendered document, as the pin requires |
| load order (LB-23): "counted pounds on the ledger lines (TPR-E2)" is in the first HTML | PASS | "Pounds counted" present in the server-rendered document, before any script runs |
| load order (LB-23): "the ledger's lines as phone blocks — every value in one reading line (TPR-E8)" is in the first HTML | PASS | "pounds counted" present in the server-rendered document, before any script runs |
| load order (LB-23): "her counted total beside the lines (TPR-E2)" is in the first HTML | PASS | "pounds in all" present in the server-rendered document, before any script runs |
| load order (LB-23): "the onward door to the earning (TPR-E5)" is in the first HTML | PASS | "Start today's workout" present in the server-rendered document, before any script runs |

## /overhaul — functional @ 390x844

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 22 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <button type=button> "Menu" ; <a> "Get the free guide" href=#guide-form ; <a> "Read more about bones" href=/blog/osteoporosis-weight-lifting ; <input type=text> "Type your first name" ; <input type=email> "Type your email" ; <button type=submit> "Send my guide" ; <button type=button> "Not now" ; <input type=text> "Type your first name" ; <input type=email> "Type your email" ; <button type=submit> "Send my guide" ; <button type=button> "Not now" ; <a> "Your page — today's workout and your num" href=/overhaul/today ; <a> "The workout log — taps only, no typing" href=/overhaul/workout ; <a> "Your entries — one count, kept for you" href=/overhaul/entries ; <a> "FL Best Trainer" href=/overhaul ; <button type=button> "Close" ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "About" href=/about ; <a> "Get the free guide" href=/guide |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <button type=button> "Menu" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <a> "Get the free guide" href=#guide-form | PASS | stayed on http://127.0.0.1:3217/overhaul#guide-form, no page errors |
| click: <a> "Read more about bones" href=/blog/osteoporosis-weight-lifting | PASS | navigated to http://127.0.0.1:3217/blog/osteoporosis-weight-lifting — HTTP 200, no page errors |
| click: <input type=text> "Type your first name" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <input type=email> "Type your email" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=submit> "Send my guide" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=button> "Not now" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <input type=text> "Type your first name" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <input type=email> "Type your email" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=submit> "Send my guide" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=button> "Not now" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <a> "Your page — today's workout and your num" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "The workout log — taps only, no typing" href=/overhaul/workout | PASS | navigated to http://127.0.0.1:3217/overhaul/workout — HTTP 200, no page errors |
| click: <a> "Your entries — one count, kept for you" href=/overhaul/entries | PASS | navigated to http://127.0.0.1:3217/overhaul/entries — HTTP 200, no page errors |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <button type=button> "Close" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <a> "Get the free guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog/osteoporosis-weight-lifting | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/workout | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/entries | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| form: empty submit shows the designed error at the field | PASS | error text "This field is empty…" is visible after an empty submit |
| form: empty submit sends nothing and does not navigate | PASS | requests: none; URL before: http://127.0.0.1:3217/overhaul — after: http://127.0.0.1:3217/overhaul |
| form: field "Your first name" fills | PASS | filled with "Marjorie", field now holds "Marjorie" |
| form: field "Your email" fills | PASS | filled with "gate@example.com", field now holds "gate@example.com" |
| form: submit does not navigate | PASS | URL before submit: http://127.0.0.1:3217/overhaul — after submit: http://127.0.0.1:3217/overhaul |
| form: submit posts exactly once to the designed route (/api/guide-signup) | PASS | non-GET request(s) on submit: POST http://127.0.0.1:3217/api/guide-signup |
| form: confirmation state shows after submit | PASS | confirmation text "Your guide is on its way" is visible |
| form: submit produces no page errors | PASS | no new page errors on submit |
| form: secondary button "Not now" is safe to tap | PASS | URL before: http://127.0.0.1:3217/overhaul — after: http://127.0.0.1:3217/overhaul; no page errors |
| form: secondary button "Not now" dismisses the form (TPR-F2) | PASS | "Send my guide" buttons before: 2 — after "Not now": 1 |

## /overhaul — functional @ 1366x768

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 26 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "About" href=/about ; <a> "Get the free guide" href=/guide ; <a> "Get the free guide" href=#guide-form ; <a> "Read more about bones" href=/blog/osteoporosis-weight-lifting ; <input type=text> "Type your first name" ; <input type=email> "Type your email" ; <button type=submit> "Send my guide" ; <button type=button> "Not now" ; <input type=text> "Type your first name" ; <input type=email> "Type your email" ; <button type=submit> "Send my guide" ; <button type=button> "Not now" ; <a> "Your page — today's workout and your num" href=/overhaul/today ; <a> "The workout log — taps only, no typing" href=/overhaul/workout ; <a> "Your entries — one count, kept for you" href=/overhaul/entries ; <a> "FL Best Trainer" href=/overhaul ; <button type=button> "Close" ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "About" href=/about ; <a> "Get the free guide" href=/guide |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <a> "Get the free guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "Get the free guide" href=#guide-form | PASS | stayed on http://127.0.0.1:3217/overhaul#guide-form, no page errors |
| click: <a> "Read more about bones" href=/blog/osteoporosis-weight-lifting | PASS | navigated to http://127.0.0.1:3217/blog/osteoporosis-weight-lifting — HTTP 200, no page errors |
| click: <input type=text> "Type your first name" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <input type=email> "Type your email" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=submit> "Send my guide" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=button> "Not now" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <input type=text> "Type your first name" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <input type=email> "Type your email" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=submit> "Send my guide" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <button type=button> "Not now" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <a> "Your page — today's workout and your num" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "The workout log — taps only, no typing" href=/overhaul/workout | PASS | navigated to http://127.0.0.1:3217/overhaul/workout — HTTP 200, no page errors |
| click: <a> "Your entries — one count, kept for you" href=/overhaul/entries | PASS | navigated to http://127.0.0.1:3217/overhaul/entries — HTTP 200, no page errors |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <button type=button> "Close" | PASS | stayed on http://127.0.0.1:3217/overhaul, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <a> "Get the free guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog/osteoporosis-weight-lifting | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/workout | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/entries | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| form: empty submit shows the designed error at the field | PASS | error text "This field is empty…" is visible after an empty submit |
| form: empty submit sends nothing and does not navigate | PASS | requests: none; URL before: http://127.0.0.1:3217/overhaul — after: http://127.0.0.1:3217/overhaul |
| form: field "Your first name" fills | PASS | filled with "Marjorie", field now holds "Marjorie" |
| form: field "Your email" fills | PASS | filled with "gate@example.com", field now holds "gate@example.com" |
| form: submit does not navigate | PASS | URL before submit: http://127.0.0.1:3217/overhaul — after submit: http://127.0.0.1:3217/overhaul |
| form: submit posts exactly once to the designed route (/api/guide-signup) | PASS | non-GET request(s) on submit: POST http://127.0.0.1:3217/api/guide-signup |
| form: confirmation state shows after submit | PASS | confirmation text "Your guide is on its way" is visible |
| form: submit produces no page errors | PASS | no new page errors on submit |
| form: secondary button "Not now" is safe to tap | PASS | URL before: http://127.0.0.1:3217/overhaul — after: http://127.0.0.1:3217/overhaul; no page errors |
| form: secondary button "Not now" dismisses the form (TPR-F2) | PASS | "Send my guide" buttons before: 2 — after "Not now": 1 |

## /overhaul/home — functional @ 390x844

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 10 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <button type=button> "Menu" ; <a> "Get the free guide" href=#guide-form ; <a> "Read more about bones" href=/blog/osteoporosis-weight-lifting ; <input type=text> "Type your first name" ; <input type=email> "Type your email" ; <button type=submit> "Send my guide" ; <button type=button> "Not now" ; <a> "Ozzie Berling, Google review" href=https://www.google.com/maps/place/?q=place_id:ChIJBeKJaOk0m4URoAJ6kSwV3HQ ; <a> "Book a class" href=/booking |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <button type=button> "Menu" | PASS | stayed on http://127.0.0.1:3217/overhaul/home, no page errors |
| click: <a> "Get the free guide" href=#guide-form | PASS | stayed on http://127.0.0.1:3217/overhaul/home#guide-form, no page errors |
| click: <a> "Read more about bones" href=/blog/osteoporosis-weight-lifting | PASS | navigated to http://127.0.0.1:3217/blog/osteoporosis-weight-lifting — HTTP 200, no page errors |
| click: <input type=text> "Type your first name" | PASS | stayed on http://127.0.0.1:3217/overhaul/home, no page errors |
| click: <input type=email> "Type your email" | PASS | stayed on http://127.0.0.1:3217/overhaul/home, no page errors |
| click: <button type=submit> "Send my guide" | PASS | stayed on http://127.0.0.1:3217/overhaul/home, no page errors |
| click: <button type=button> "Not now" | PASS | stayed on http://127.0.0.1:3217/overhaul/home, no page errors |
| click: <a> "Ozzie Berling, Google review" href=https://www.google.com/maps/place/?q=place_id:ChIJBeKJaOk0m4URoAJ6kSwV3HQ | WARN | external link — not clicked (outside gate scope) |
| click: <a> "Book a class" href=/booking | PASS | navigated to http://127.0.0.1:3217/booking — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog/osteoporosis-weight-lifting | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /booking | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| form: empty submit shows the designed error at the field | PASS | error text "This field is empty…" is visible after an empty submit |
| form: empty submit sends nothing and does not navigate | PASS | requests: none; URL before: http://127.0.0.1:3217/overhaul/home — after: http://127.0.0.1:3217/overhaul/home |
| form: field "Your first name" fills | PASS | filled with "Marjorie", field now holds "Marjorie" |
| form: field "Your email" fills | PASS | filled with "gate@example.com", field now holds "gate@example.com" |
| form: submit does not navigate | PASS | URL before submit: http://127.0.0.1:3217/overhaul/home — after submit: http://127.0.0.1:3217/overhaul/home |
| form: submit posts exactly once to the designed route (/api/guide-signup) | PASS | non-GET request(s) on submit: POST http://127.0.0.1:3217/api/guide-signup |
| form: confirmation state shows after submit | PASS | confirmation text "Your guide is on its way" is visible |
| form: submit produces no page errors | PASS | no new page errors on submit |
| form: secondary button "Not now" is safe to tap | PASS | URL before: http://127.0.0.1:3217/overhaul/home — after: http://127.0.0.1:3217/overhaul/home; no page errors |
| form: secondary button "Not now" dismisses the form (TPR-F2) | PASS | "Send my guide" buttons before: 1 — after "Not now": 0 |

## /overhaul/home — functional @ 1366x768

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 14 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "About" href=/about ; <a> "Get the free guide" href=/guide ; <a> "Get the free guide" href=#guide-form ; <a> "Read more about bones" href=/blog/osteoporosis-weight-lifting ; <input type=text> "Type your first name" ; <input type=email> "Type your email" ; <button type=submit> "Send my guide" ; <button type=button> "Not now" ; <a> "Ozzie Berling, Google review" href=https://www.google.com/maps/place/?q=place_id:ChIJBeKJaOk0m4URoAJ6kSwV3HQ ; <a> "Book a class" href=/booking |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <a> "Get the free guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "Get the free guide" href=#guide-form | PASS | stayed on http://127.0.0.1:3217/overhaul/home#guide-form, no page errors |
| click: <a> "Read more about bones" href=/blog/osteoporosis-weight-lifting | PASS | navigated to http://127.0.0.1:3217/blog/osteoporosis-weight-lifting — HTTP 200, no page errors |
| click: <input type=text> "Type your first name" | PASS | stayed on http://127.0.0.1:3217/overhaul/home, no page errors |
| click: <input type=email> "Type your email" | PASS | stayed on http://127.0.0.1:3217/overhaul/home, no page errors |
| click: <button type=submit> "Send my guide" | PASS | stayed on http://127.0.0.1:3217/overhaul/home, no page errors |
| click: <button type=button> "Not now" | PASS | stayed on http://127.0.0.1:3217/overhaul/home, no page errors |
| click: <a> "Ozzie Berling, Google review" href=https://www.google.com/maps/place/?q=place_id:ChIJBeKJaOk0m4URoAJ6kSwV3HQ | WARN | external link — not clicked (outside gate scope) |
| click: <a> "Book a class" href=/booking | PASS | navigated to http://127.0.0.1:3217/booking — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog/osteoporosis-weight-lifting | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /booking | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| form: empty submit shows the designed error at the field | PASS | error text "This field is empty…" is visible after an empty submit |
| form: empty submit sends nothing and does not navigate | PASS | requests: none; URL before: http://127.0.0.1:3217/overhaul/home — after: http://127.0.0.1:3217/overhaul/home |
| form: field "Your first name" fills | PASS | filled with "Marjorie", field now holds "Marjorie" |
| form: field "Your email" fills | PASS | filled with "gate@example.com", field now holds "gate@example.com" |
| form: submit does not navigate | PASS | URL before submit: http://127.0.0.1:3217/overhaul/home — after submit: http://127.0.0.1:3217/overhaul/home |
| form: submit posts exactly once to the designed route (/api/guide-signup) | PASS | non-GET request(s) on submit: POST http://127.0.0.1:3217/api/guide-signup |
| form: confirmation state shows after submit | PASS | confirmation text "Your guide is on its way" is visible |
| form: submit produces no page errors | PASS | no new page errors on submit |
| form: secondary button "Not now" is safe to tap | PASS | URL before: http://127.0.0.1:3217/overhaul/home — after: http://127.0.0.1:3217/overhaul/home; no page errors |
| form: secondary button "Not now" dismisses the form (TPR-F2) | PASS | "Send my guide" buttons before: 1 — after "Not now": 0 |

## /internal/stub-map — functional @ 390x844

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 2 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <button type=button> "Menu" |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <button type=button> "Menu" | PASS | stayed on http://127.0.0.1:3217/internal/stub-map, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /internal/stub-map — functional @ 1366x768

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 6 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "About" href=/about ; <a> "Get the free guide" href=/guide |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <a> "Get the free guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /overhaul/today — functional @ 390x844

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 5 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <button type=button> "Menu" ; <a> "Start today's workout" href=/overhaul/workout ; <a> "See your entries" href=/overhaul/entries ; <a> "See your entries" href=/overhaul/entries |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <button type=button> "Menu" | PASS | stayed on http://127.0.0.1:3217/overhaul/today, no page errors |
| click: <a> "Start today's workout" href=/overhaul/workout | PASS | navigated to http://127.0.0.1:3217/overhaul/workout — HTTP 200, no page errors |
| click: <a> "See your entries" href=/overhaul/entries | PASS | navigated to http://127.0.0.1:3217/overhaul/entries — HTTP 200, no page errors |
| click: <a> "See your entries" href=/overhaul/entries | PASS | navigated to http://127.0.0.1:3217/overhaul/entries — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/workout | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/entries | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /overhaul/today — functional @ 1366x768

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 9 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "About" href=/about ; <a> "Get the free guide" href=/guide ; <a> "Start today's workout" href=/overhaul/workout ; <a> "See your entries" href=/overhaul/entries ; <a> "See your entries" href=/overhaul/entries |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <a> "Get the free guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "Start today's workout" href=/overhaul/workout | PASS | navigated to http://127.0.0.1:3217/overhaul/workout — HTTP 200, no page errors |
| click: <a> "See your entries" href=/overhaul/entries | PASS | navigated to http://127.0.0.1:3217/overhaul/entries — HTTP 200, no page errors |
| click: <a> "See your entries" href=/overhaul/entries | PASS | navigated to http://127.0.0.1:3217/overhaul/entries — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/workout | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/entries | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /overhaul/workout — functional @ 390x844

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 41 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <button type=button> "Menu" ; <button type=button> "40 pounds Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "40 pounds Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "40 pounds Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Easy" ; <button type=button> "Medium" ; <button type=button> "Hard" ; <button type=button> "Add your own note (you can skip it)" ; <button type=button> "25 pounds Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "25 pounds Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "25 pounds Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Easy" ; <button type=button> "Medium" ; <button type=button> "Hard" ; <button type=button> "Add your own note (you can skip it)" ; <button type=button> "Finish workout" |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <button type=button> "Menu" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "40 pounds Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "40 pounds Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "40 pounds Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Easy" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Medium" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Hard" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add your own note (you can skip it)" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "25 pounds Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "25 pounds Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "25 pounds Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Easy" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Medium" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Hard" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add your own note (you can skip it)" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Finish workout" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /overhaul/workout — functional @ 1366x768

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 45 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "About" href=/about ; <a> "Get the free guide" href=/guide ; <button type=button> "40 pounds Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "40 pounds Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "40 pounds Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Easy" ; <button type=button> "Medium" ; <button type=button> "Hard" ; <button type=button> "Add your own note (you can skip it)" ; <button type=button> "25 pounds Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "25 pounds Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "25 pounds Tap if the same" ; <button type=button> "−5" ; <button type=button> "+5" ; <button type=button> "−" ; <button type=button> "+" ; <button type=button> "Easy" ; <button type=button> "Medium" ; <button type=button> "Hard" ; <button type=button> "Add your own note (you can skip it)" ; <button type=button> "Finish workout" |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <a> "Get the free guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <button type=button> "40 pounds Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "40 pounds Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "40 pounds Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Easy" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Medium" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Hard" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add your own note (you can skip it)" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "25 pounds Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "25 pounds Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "25 pounds Tap if the same" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+5" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "−" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "+" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Easy" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Medium" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Hard" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Add your own note (you can skip it)" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| click: <button type=button> "Finish workout" | PASS | stayed on http://127.0.0.1:3217/overhaul/workout, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /overhaul/entries — functional @ 390x844

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 3 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <button type=button> "Menu" ; <a> "Start today's workout" href=/overhaul/workout |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <button type=button> "Menu" | PASS | stayed on http://127.0.0.1:3217/overhaul/entries, no page errors |
| click: <a> "Start today's workout" href=/overhaul/workout | PASS | navigated to http://127.0.0.1:3217/overhaul/workout — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/workout | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |

## /overhaul/entries — functional @ 1366x768

| Check | Result | Detail |
|---|---|---|
| tappable elements found | PASS | 7 visible tappable element(s): <a> "FL Best Trainer" href=/overhaul ; <a> "Home" href=/overhaul ; <a> "Today" href=/overhaul/today ; <a> "Blog" href=/blog ; <a> "About" href=/about ; <a> "Get the free guide" href=/guide ; <a> "Start today's workout" href=/overhaul/workout |
| click: <a> "FL Best Trainer" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Home" href=/overhaul | PASS | navigated to http://127.0.0.1:3217/overhaul — HTTP 200, no page errors |
| click: <a> "Today" href=/overhaul/today | PASS | navigated to http://127.0.0.1:3217/overhaul/today — HTTP 200, no page errors |
| click: <a> "Blog" href=/blog | PASS | navigated to http://127.0.0.1:3217/blog — HTTP 200, no page errors |
| click: <a> "About" href=/about | PASS | navigated to http://127.0.0.1:3217/about — HTTP 200, no page errors |
| click: <a> "Get the free guide" href=/guide | PASS | navigated to http://127.0.0.1:3217/guide — HTTP 200, no page errors |
| click: <a> "Start today's workout" href=/overhaul/workout | PASS | navigated to http://127.0.0.1:3217/overhaul/workout — HTTP 200, no page errors |
| follow link: /overhaul | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/today | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /blog | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /about | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /guide | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
| follow link: /overhaul/workout | PASS | destination HTTP 200, no page console errors (external/platform noise: 7) |
