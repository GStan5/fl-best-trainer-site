#!/usr/bin/env node
/**
 * VISUAL + FUNCTIONAL GATE — automated visitor-size and feature check for
 * the overhaul preview.
 *
 * Gavin's directive (2026-12-29): nothing pushes to the preview branch until
 * an automated system has checked the pages at all visitor screen sizes for
 * layout breakage and correctness — and (scope expansion, same morning) the
 * gate must test actual FEATURES AND FUNCTIONS, not only screenshots: click
 * every tappable element, follow internal links, exercise the forms, and
 * catch dead buttons. Gavin should only ever need a quick scan of the
 * preview, never hours of checking.
 *
 * The gate boots the production build with dummy env values only (the
 * overhaul pages never touch the production database), renders every route
 * in the ROUTE MANIFEST below in headless Chromium (Playwright), and runs:
 *
 * VISUAL LAYER — per route, per viewport (360x800, 390x844, 768x1024,
 * 1366x768, 1920x1080):
 *   (a) a full-page screenshot saved for the human quick-scan
 *   (b) no horizontal overflow (document scrollWidth > clientWidth = FAIL)
 *   (c) named elements present exactly the expected number of times
 *       (the manifest below is the harness config — edit it there)
 *   (d) no failed image loads (broken <img> or image response >= 400)
 *   (e) no page console errors (cross-origin analytics noise and Vercel
 *       platform scripts — `/_vercel/*`, served by Vercel when deployed and
 *       404 under a local `next start` — are reported verbatim as WARN,
 *       never silently dropped; same-origin page errors FAIL)
 *   (f) on mobile viewports, every measurable tap target is >= 40x40px
 *
 * FUNCTIONAL LAYER — per route, at 390x844 and 1366x768:
 *   (g) every tappable element (links, buttons, inputs, controls) is
 *       clicked on a fresh page load: a click that throws, fires a page
 *       error, or navigates to an HTTP >= 400 page is a DEAD CONTROL = FAIL
 *   (h) every internal link on the page is followed one hop and the
 *       destination verified: HTTP 404 = FAIL always; HTTP >= 500 or
 *       console errors on a manifest route = FAIL; on a legacy (non-
 *       manifest) route they are reported verbatim as WARN, because this
 *       gate boots with dummy env and cannot prove a legacy data page's
 *       production behaviour — it does NOT crawl the legacy site, it only
 *       verifies the one hop the overhaul's own links take
 *   (i) forms named in the manifest are exercised: filled and submitted;
 *       the /overhaul sample form is designed to send nothing, so any
 *       non-GET request, any navigation, or any error on submit = FAIL
 *
 * EXTENDING THE MANIFEST: when a wave adds a page, add one entry to PAGES
 * with its path, its named elements, and (if it has a form) a formTest.
 * Every check then applies to it automatically.
 *
 * Every check reports PASS/FAIL with the failing detail verbatim — never
 * summarised. One report lands in test-results/visual/REPORT.md and the
 * script exits nonzero when anything fails, so it can gate a push:
 *
 *   npm run test:visual                       # build + boot + check (the gate)
 *   VISUAL_SKIP_BUILD=1 npm run test:visual   # reuse the existing build
 *
 * Engine: Playwright (devDependency). Browser: Playwright's own Chromium if
 * installed; otherwise the newest Chromium already in ~/.cache/ms-playwright
 * is driven via executablePath (no download needed).
 */

const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const RESULTS_DIR = path.join(ROOT, "test-results", "visual");
const PORT = Number(process.env.VISUAL_PORT || 3217);
const BASE = `http://127.0.0.1:${PORT}`;

/* ------------------------------------------------------------------ */
/* HARNESS CONFIG — viewports, route manifest, named elements, forms.  */
/* ------------------------------------------------------------------ */

const VIEWPORTS = [
  { name: "360x800", width: 360, height: 800, mobile: true },
  { name: "390x844", width: 390, height: 844, mobile: true },
  { name: "768x1024", width: 768, height: 1024, mobile: false },
  { name: "1366x768", width: 1366, height: 768, mobile: false },
  { name: "1920x1080", width: 1920, height: 1080, mobile: false },
];

/* Functional pass runs at one phone and one desktop size per route. */
const FUNCTIONAL_VIEWPORTS = [
  { name: "390x844", width: 390, height: 844, mobile: true },
  { name: "1366x768", width: 1366, height: 768, mobile: false },
];

const MIN_TAP_PX = 40;

/**
 * ROUTE MANIFEST — one entry per overhaul route. `elements` are the named
 * elements the visual layer counts exactly. `formTest` (optional) tells the
 * functional layer how to exercise the route's form: which field to fill
 * (by its label), which button submits, and the designed behaviour
 * (sendsNothing: any non-GET request on submit = FAIL).
 */
const PAGES = [
  {
    path: "/overhaul",
    slug: "overhaul",
    elements: [
      { name: "site header", selector: "header", count: 1 },
      {
        name: "counter band showing the counted number (845)",
        selector: "section",
        textIncludes: "845",
        count: 1,
      },
      {
        name: "card row heading",
        selector: "h2",
        textIncludes: "The frames",
        count: 1,
      },
      { name: "cards in the card row", selector: "article", count: 3 },
      { name: "sample form", selector: "form", count: 1 },
      { name: "page heading (h1)", selector: "h1", count: 1 },
    ],
    formTest: {
      fieldLabel: "Your first name",
      fillValue: "Gate Test",
      submitLabel: "Continue",
      secondaryLabel: "Not now",
      sendsNothing: true,
    },
  },
  {
    path: "/internal/stub-map",
    slug: "stub-map",
    elements: [
      { name: "site header", selector: "header", count: 1 },
      { name: "main landmark", selector: "main", count: 1 },
      { name: "page heading (h1)", selector: "h1", count: 1 },
      { name: "stub + fenced tables", selector: "table", count: 2 },
    ],
  },
];

const MANIFEST_PATHS = new Set(PAGES.map((p) => p.path));

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const DUMMY_ENV = {
  ...process.env,
  DATABASE_URL: "postgres://visualgate:visualgate@127.0.0.1:1/visualgate",
  NEXTAUTH_SECRET: "visual-gate-dummy-secret",
  NEXTAUTH_URL: BASE,
  GOOGLE_CLIENT_ID: "visual-gate-dummy",
  GOOGLE_CLIENT_SECRET: "visual-gate-dummy",
  STRIPE_SECRET_KEY: "sk_test_visual_gate_dummy",
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_visual_gate_dummy",
  STRIPE_WEBHOOK_SECRET: "whsec_visual_gate_dummy",
  NEXT_PUBLIC_GA_MEASUREMENT_ID: "",
  NEXT_PUBLIC_CLARITY_PROJECT_ID: "",
  NEXT_PUBLIC_META_PIXEL_ID: "",
  NEXT_PUBLIC_DOMAIN: "127.0.0.1",
  NODE_ENV: "production",
};

function findCachedChromium() {
  const cache = path.join(os.homedir(), ".cache", "ms-playwright");
  if (!fs.existsSync(cache)) return null;
  const candidates = [];
  for (const dir of fs.readdirSync(cache)) {
    for (const rel of [
      "chrome-linux64/chrome",
      "chrome-linux/chrome",
      "chrome-headless-shell-linux64/chrome-headless-shell",
    ]) {
      const p = path.join(cache, dir, rel);
      if (fs.existsSync(p)) candidates.push(p);
    }
  }
  candidates.sort(); // revision dirs sort ascending; take the newest
  return candidates.length ? candidates[candidates.length - 1] : null;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status > 0) return true;
    } catch {
      /* not up yet */
    }
    await sleep(1000);
  }
  return false;
}

function isLocalUrl(url) {
  if (!url) return true; // unlocated errors are page code until proven otherwise
  try {
    const u = new URL(url);
    return u.host === `127.0.0.1:${PORT}` || u.host === "localhost";
  } catch {
    return true;
  }
}

function isVercelPlatformUrl(url) {
  try {
    return new URL(url).pathname.startsWith("/_vercel/");
  } catch {
    return false;
  }
}

/**
 * Classify collected console/page errors into FAIL (page code) and WARN
 * (external services + Vercel platform scripts), keeping text verbatim.
 */
function classifyErrors(consoleErrors, pageErrors) {
  const fails = [];
  const warns = [];
  for (const e of consoleErrors) {
    if (isVercelPlatformUrl(e.url)) {
      warns.push({ ...e, note: "Vercel platform script (served by Vercel when deployed; 404 under local next start)" });
    } else if (isLocalUrl(e.url)) {
      fails.push(e);
    } else {
      warns.push({ ...e, note: "external service" });
    }
  }
  for (const e of pageErrors) fails.push({ text: `pageerror: ${e}`, url: "" });
  return { fails, warns };
}

function fmtErrors(list) {
  return list
    .map((e) => (e.url ? `${e.text} [at ${e.url}]` : e.text))
    .join(" | ");
}

/** Attach error collectors to a page; returns the buckets. */
function collectErrors(page) {
  const bucket = { consoleErrors: [], pageErrors: [], failedImages: [] };
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      bucket.consoleErrors.push({
        text: msg.text(),
        url: (msg.location() && msg.location().url) || "",
      });
    }
  });
  page.on("pageerror", (err) => bucket.pageErrors.push(String(err)));
  page.on("response", (res) => {
    try {
      if (res.request().resourceType() === "image" && res.status() >= 400) {
        bucket.failedImages.push(`${res.status()} ${res.url()}`);
      }
    } catch {
      /* ignore */
    }
  });
  return bucket;
}

async function loadPage(page, url) {
  const resp = await page.goto(url, { waitUntil: "load", timeout: 45000 });
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(400);
  return resp;
}

/* ------------------------------------------------------------------ */
/* Visual layer                                                        */
/* ------------------------------------------------------------------ */

async function runVisual(browser, pg, vp, results) {
  const checks = [];
  const record = (name, status, detail) =>
    checks.push({ name, status, detail: detail || "" });

  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
    userAgent: vp.mobile
      ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
      : undefined,
  });
  const page = await context.newPage();
  const bucket = collectErrors(page);

  let status = 0;
  try {
    const resp = await loadPage(page, `${BASE}${pg.path}`);
    status = resp ? resp.status() : 0;
  } catch (e) {
    record("page loads", "FAIL", `goto threw: ${e.message}`);
    results.push({ page: pg.path, viewport: vp.name, checks });
    await context.close();
    return;
  }

  record(
    "page loads (HTTP 200)",
    status === 200 ? "PASS" : "FAIL",
    status === 200 ? `HTTP ${status}` : `HTTP ${status} (expected 200)`
  );

  /* (a) screenshot */
  const shotDir = path.join(RESULTS_DIR, pg.slug);
  fs.mkdirSync(shotDir, { recursive: true });
  const shotPath = path.join(shotDir, `${vp.name}.png`);
  try {
    await page.screenshot({ path: shotPath, fullPage: true });
    record("screenshot saved", "PASS", path.relative(ROOT, shotPath));
  } catch (e) {
    record("screenshot saved", "FAIL", `screenshot threw: ${e.message}`);
  }

  /* (b) horizontal overflow */
  const dims = await page.evaluate(() => {
    const de = document.documentElement;
    const body = document.body;
    return {
      docScrollWidth: de.scrollWidth,
      docClientWidth: de.clientWidth,
      bodyScrollWidth: body ? body.scrollWidth : 0,
    };
  });
  const overflowBy = Math.max(
    dims.docScrollWidth - dims.docClientWidth,
    dims.bodyScrollWidth - dims.docClientWidth
  );
  record(
    "no horizontal overflow",
    overflowBy <= 0 ? "PASS" : "FAIL",
    overflowBy <= 0
      ? `documentElement.scrollWidth=${dims.docScrollWidth}, clientWidth=${dims.docClientWidth}, body.scrollWidth=${dims.bodyScrollWidth}`
      : `overflow by ${overflowBy}px — documentElement.scrollWidth=${dims.docScrollWidth}, clientWidth=${dims.docClientWidth}, body.scrollWidth=${dims.bodyScrollWidth}`
  );

  /* (c) named elements, exact counts */
  for (const el of pg.elements) {
    let loc = page.locator(el.selector);
    if (el.textIncludes) loc = loc.filter({ hasText: el.textIncludes });
    const found = await loc.count();
    record(
      `element: ${el.name}`,
      found === el.count ? "PASS" : "FAIL",
      `selector "${el.selector}"${
        el.textIncludes ? ` with text "${el.textIncludes}"` : ""
      } — expected exactly ${el.count}, found ${found}`
    );
  }

  /* (d) images */
  const imgs = await page.evaluate(() =>
    Array.from(document.images).map((img) => ({
      src: img.getAttribute("src") || img.currentSrc || "",
      complete: img.complete,
      naturalWidth: img.naturalWidth,
    }))
  );
  const brokenImgs = imgs.filter((i) => !i.complete || i.naturalWidth === 0);
  if (brokenImgs.length === 0 && bucket.failedImages.length === 0) {
    record("no failed image loads", "PASS", `${imgs.length} <img> element(s), all loaded`);
  } else {
    const details = [
      ...brokenImgs.map(
        (i) => `<img src="${i.src}"> complete=${i.complete} naturalWidth=${i.naturalWidth}`
      ),
      ...bucket.failedImages.map((f) => `image response failed: ${f}`),
    ];
    record("no failed image loads", "FAIL", details.join(" | "));
  }

  /* (e) console errors */
  const { fails, warns } = classifyErrors(bucket.consoleErrors, bucket.pageErrors);
  record(
    "no page console errors",
    fails.length === 0 ? "PASS" : "FAIL",
    fails.length === 0
      ? warns.length
        ? "no same-origin page errors (external/platform noise listed separately)"
        : "no console errors at all"
      : fmtErrors(fails)
  );
  if (warns.length) {
    record(
      "external/platform console noise (not page code)",
      "WARN",
      warns.map((e) => `${e.text} [at ${e.url}] (${e.note})`).join(" | ")
    );
  }

  /* (f) tap targets on mobile viewports */
  if (vp.mobile) {
    const targets = await page.evaluate(() => {
      const els = Array.from(
        document.querySelectorAll(
          'a[href], button, input, select, textarea, [role="button"]'
        )
      );
      return els
        .map((el) => {
          const r = el.getBoundingClientRect();
          const style = window.getComputedStyle(el);
          const visible =
            r.width > 0 &&
            r.height > 0 &&
            style.visibility !== "hidden" &&
            style.display !== "none";
          return {
            tag: el.tagName.toLowerCase(),
            text: (el.textContent || el.getAttribute("aria-label") || "")
              .trim()
              .slice(0, 40),
            href: el.getAttribute("href") || "",
            w: Math.round(r.width),
            h: Math.round(r.height),
            visible,
          };
        })
        .filter((t) => t.visible);
    });
    const small = targets.filter((t) => t.w < MIN_TAP_PX || t.h < MIN_TAP_PX);
    record(
      `tap targets >= ${MIN_TAP_PX}px (mobile)`,
      small.length === 0 ? "PASS" : "FAIL",
      small.length === 0
        ? `${targets.length} measurable tap target(s), all >= ${MIN_TAP_PX}x${MIN_TAP_PX}px`
        : small
            .map(
              (t) =>
                `<${t.tag}> "${t.text}"${t.href ? ` href=${t.href}` : ""} — ${t.w}x${t.h}px (min ${MIN_TAP_PX}x${MIN_TAP_PX}px)`
            )
            .join(" | ")
    );
  }

  results.push({ page: pg.path, viewport: vp.name, checks });
  const failCount = checks.filter((c) => c.status === "FAIL").length;
  console.log(
    `[gate] visual ${pg.path} @ ${vp.name}: ${checks.length - failCount}/${checks.length} passed${failCount ? ` — ${failCount} FAIL` : ""}`
  );
  await context.close();
}

/* ------------------------------------------------------------------ */
/* Functional layer                                                    */
/* ------------------------------------------------------------------ */

const TAPPABLE_SELECTOR =
  'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"]';

async function describeTappables(page) {
  return page.evaluate((sel) => {
    const els = Array.from(document.querySelectorAll(sel));
    return els
      .map((el, idx) => {
        const r = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        const visible =
          r.width > 0 &&
          r.height > 0 &&
          style.visibility !== "hidden" &&
          style.display !== "none";
        return {
          idx,
          tag: el.tagName.toLowerCase(),
          type: el.getAttribute("type") || "",
          text: (
            el.textContent ||
            el.getAttribute("aria-label") ||
            el.getAttribute("placeholder") ||
            ""
          )
            .trim()
            .replace(/\s+/g, " ")
            .slice(0, 40),
          href: el.getAttribute("href") || "",
          visible,
        };
      })
      .filter((t) => t.visible);
  }, TAPPABLE_SELECTOR);
}

function tappableLabel(t) {
  return `<${t.tag}${t.type ? ` type=${t.type}` : ""}> "${t.text}"${
    t.href ? ` href=${t.href}` : ""
  }`;
}

async function runFunctional(browser, pg, vp, results) {
  const checks = [];
  const record = (name, status, detail) =>
    checks.push({ name, status, detail: detail || "" });

  const newTestPage = async () => {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.mobile,
      hasTouch: vp.mobile,
      userAgent: vp.mobile
        ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
        : undefined,
    });
    const page = await context.newPage();
    const bucket = collectErrors(page);
    return { context, page, bucket };
  };

  /* Enumerate the tappables once on a scout load. */
  let tappables = [];
  {
    const { context, page } = await newTestPage();
    await loadPage(page, `${BASE}${pg.path}`);
    tappables = await describeTappables(page);
    await context.close();
  }
  record(
    "tappable elements found",
    tappables.length > 0 ? "PASS" : "FAIL",
    `${tappables.length} visible tappable element(s): ${tappables.map(tappableLabel).join(" ; ")}`
  );

  /* (g) click every tappable on a fresh load — dead control detection. */
  for (const t of tappables) {
    const label = `click: ${tappableLabel(t)}`;
    if (t.href && /^https?:\/\//i.test(t.href)) {
      record(label, "WARN", "external link — not clicked (outside gate scope)");
      continue;
    }
    const { context, page, bucket } = await newTestPage();
    try {
      await loadPage(page, `${BASE}${pg.path}`);
      const before = bucket.pageErrors.length;
      const locator = page.locator(TAPPABLE_SELECTOR).nth(t.idx);
      const respPromise = page
        .waitForResponse(
          (r) =>
            r.request().isNavigationRequest() &&
            r.request().frame() === page.mainFrame(),
          { timeout: 3000 }
        )
        .then((r) => r.status())
        .catch(() => null);
      await locator.click({ timeout: 5000 });
      const navStatus = await respPromise;
      await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(400);
      const newPageErrors = bucket.pageErrors.slice(before);
      const finalUrl = page.url();
      if (newPageErrors.length) {
        record(label, "FAIL", `pageerror on click: ${newPageErrors.join(" | ")}`);
      } else if (navStatus !== null && navStatus >= 400) {
        record(label, "FAIL", `click navigated to ${finalUrl} — HTTP ${navStatus}`);
      } else if (navStatus !== null) {
        record(label, "PASS", `navigated to ${finalUrl} — HTTP ${navStatus}, no page errors`);
      } else {
        record(label, "PASS", `stayed on ${finalUrl}, no page errors`);
      }
    } catch (e) {
      record(label, "FAIL", `click threw: ${String(e.message).split("\n")[0]}`);
    }
    await context.close();
  }

  /* (h) follow every unique internal link one hop and verify destination. */
  const internalHrefs = [
    ...new Set(
      tappables
        .map((t) => t.href)
        .filter((h) => h && h.startsWith("/") && !h.startsWith("/api/"))
        .map((h) => h.split("#")[0])
        .filter(Boolean)
    ),
  ];
  for (const href of internalHrefs) {
    const label = `follow link: ${href}`;
    const { context, page, bucket } = await newTestPage();
    try {
      const resp = await loadPage(page, `${BASE}${href}`);
      const status = resp ? resp.status() : 0;
      const { fails, warns } = classifyErrors(bucket.consoleErrors, bucket.pageErrors);
      const isManifest = MANIFEST_PATHS.has(href);
      if (status === 404) {
        record(label, "FAIL", `destination ${href} returned HTTP 404 (dead link)`);
      } else if (status >= 500 && !isManifest) {
        record(
          label,
          "WARN",
          `destination returned HTTP ${status} under the gate's dummy env (legacy route — production behaviour not proven by this gate)${fails.length ? `; console: ${fmtErrors(fails)}` : ""}`
        );
      } else if (status >= 400) {
        record(label, "FAIL", `destination ${href} returned HTTP ${status}`);
      } else if (fails.length && isManifest) {
        record(label, "FAIL", `destination HTTP ${status} but console errors: ${fmtErrors(fails)}`);
      } else if (fails.length) {
        record(
          label,
          "WARN",
          `destination HTTP ${status}; console errors on a legacy route under dummy env: ${fmtErrors(fails)}`
        );
      } else {
        record(
          label,
          "PASS",
          `destination HTTP ${status}, no page console errors${warns.length ? ` (external/platform noise: ${warns.length})` : ""}`
        );
      }
    } catch (e) {
      record(label, "FAIL", `follow threw: ${String(e.message).split("\n")[0]}`);
    }
    await context.close();
  }

  /* (i) exercise the manifest form. */
  if (pg.formTest) {
    const ft = pg.formTest;
    const { context, page, bucket } = await newTestPage();
    const sentRequests = [];
    page.on("request", (req) => {
      if (req.method() !== "GET" && req.method() !== "HEAD") {
        sentRequests.push(`${req.method()} ${req.url()}`);
      }
    });
    try {
      await loadPage(page, `${BASE}${pg.path}`);
      const errorsBefore = bucket.pageErrors.length + bucket.consoleErrors.filter((e) => isLocalUrl(e.url) && !isVercelPlatformUrl(e.url)).length;

      const field = page.getByLabel(ft.fieldLabel, { exact: false }).first();
      await field.fill(ft.fillValue);
      const value = await field.inputValue();
      record(
        `form: field "${ft.fieldLabel}" fills`,
        value === ft.fillValue ? "PASS" : "FAIL",
        `filled with "${ft.fillValue}", field now holds "${value}"`
      );

      const urlBefore = page.url();
      await page.getByRole("button", { name: ft.submitLabel }).click({ timeout: 5000 });
      await page.waitForTimeout(800);
      const errorsAfter = bucket.pageErrors.length + bucket.consoleErrors.filter((e) => isLocalUrl(e.url) && !isVercelPlatformUrl(e.url)).length;

      record(
        "form: submit does not navigate",
        page.url() === urlBefore ? "PASS" : "FAIL",
        `URL before submit: ${urlBefore} — after submit: ${page.url()}`
      );
      if (ft.sendsNothing) {
        record(
          "form: submit sends nothing (as designed)",
          sentRequests.length === 0 ? "PASS" : "FAIL",
          sentRequests.length === 0
            ? "no non-GET requests fired on submit"
            : `non-GET request(s) fired on submit: ${sentRequests.join(" | ")}`
        );
      }
      record(
        "form: submit produces no page errors",
        errorsAfter === errorsBefore ? "PASS" : "FAIL",
        errorsAfter === errorsBefore
          ? "no new page errors on submit"
          : `new errors on submit: ${fmtErrors(classifyErrors(bucket.consoleErrors, bucket.pageErrors).fails)}`
      );

      if (ft.secondaryLabel) {
        const { context: c2, page: p2, bucket: b2 } = await newTestPage();
        try {
          await loadPage(p2, `${BASE}${pg.path}`);
          const u2 = p2.url();
          await p2.getByRole("button", { name: ft.secondaryLabel }).click({ timeout: 5000 });
          await p2.waitForTimeout(600);
          const ok = p2.url() === u2 && b2.pageErrors.length === 0;
          record(
            `form: secondary button "${ft.secondaryLabel}" is safe to tap`,
            ok ? "PASS" : "FAIL",
            `URL before: ${u2} — after: ${p2.url()}${b2.pageErrors.length ? `; pageerrors: ${b2.pageErrors.join(" | ")}` : "; no page errors"}`
          );
        } catch (e) {
          record(`form: secondary button "${ft.secondaryLabel}" is safe to tap`, "FAIL", `threw: ${String(e.message).split("\n")[0]}`);
        }
        await c2.close();
      }
    } catch (e) {
      record("form: exercise", "FAIL", `form exercise threw: ${String(e.message).split("\n")[0]}`);
    }
    await context.close();
  }

  results.push({ page: `${pg.path} — functional`, viewport: vp.name, checks });
  const failCount = checks.filter((c) => c.status === "FAIL").length;
  console.log(
    `[gate] functional ${pg.path} @ ${vp.name}: ${checks.length - failCount}/${checks.length} passed${failCount ? ` — ${failCount} FAIL` : ""}`
  );
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  const startedAt = new Date();
  const results = [];
  let server = null;
  let browser = null;
  let fatal = null;

  fs.mkdirSync(RESULTS_DIR, { recursive: true });

  try {
    /* 1 — production build (the gate tests what would actually ship). */
    if (process.env.VISUAL_SKIP_BUILD === "1") {
      console.log("[gate] VISUAL_SKIP_BUILD=1 — reusing existing .next build");
      if (!fs.existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
        throw new Error("VISUAL_SKIP_BUILD=1 but .next/BUILD_ID does not exist");
      }
    } else {
      console.log("[gate] building (next build)…");
      const build = spawnSync("npx", ["next", "build"], {
        cwd: ROOT,
        env: DUMMY_ENV,
        stdio: "inherit",
        shell: false,
      });
      if (build.status !== 0) {
        throw new Error(`next build failed with exit code ${build.status}`);
      }
    }

    /* 2 — boot the production server on a scratch port, dummy env only.
       Refuse to test a stranger: if the port already answers, a previous
       run's server leaked (an npx wrapper can outlive its kill signal) and
       a rebuilt .next under it serves mixed-state pages. Abort instead. */
    {
      let alreadyUp = false;
      try {
        const res = await fetch(`${BASE}/overhaul`, { redirect: "manual" });
        alreadyUp = res.status > 0;
      } catch {
        alreadyUp = false;
      }
      if (alreadyUp) {
        throw new Error(
          `port ${PORT} is already serving before the gate booted its server — a leaked next-server from an earlier run. Kill it (ss -tlnp | grep ${PORT}) and re-run; the gate will not test a server it did not boot.`
        );
      }
    }
    console.log(`[gate] starting server on ${BASE}…`);
    server = spawn(
      process.execPath,
      [
        path.join(ROOT, "node_modules", "next", "dist", "bin", "next"),
        "start",
        "-p",
        String(PORT),
        "-H",
        "127.0.0.1",
      ],
      {
        cwd: ROOT,
        env: DUMMY_ENV,
        stdio: ["ignore", "pipe", "pipe"],
        detached: true, // own process group, so the finally can kill the tree
      }
    );
    server.stdout.on("data", (d) => process.stdout.write(`[next] ${d}`));
    server.stderr.on("data", (d) => process.stdout.write(`[next:err] ${d}`));
    const up = await waitForServer(`${BASE}/overhaul`, 90000);
    if (!up) throw new Error(`server did not answer at ${BASE} within 90s`);
    /* Sanity: the served page must reference the build on disk. */
    {
      const buildId = fs
        .readFileSync(path.join(ROOT, ".next", "BUILD_ID"), "utf8")
        .trim();
      const html = await (await fetch(`${BASE}/overhaul`)).text();
      if (!html.includes(buildId)) {
        throw new Error(
          `served /overhaul does not reference the on-disk BUILD_ID ${buildId} — the answering server is not running this build`
        );
      }
      console.log(`[gate] server verified against BUILD_ID ${buildId}`);
    }

    /* 3 — launch Chromium. */
    const { chromium } = require("playwright");
    const cached = findCachedChromium();
    const launchOpts = { args: ["--no-sandbox", "--disable-dev-shm-usage"] };
    if (cached) {
      launchOpts.executablePath = cached;
      console.log(`[gate] chromium: ${cached}`);
    } else {
      console.log("[gate] chromium: playwright-managed browser");
    }
    browser = await chromium.launch(launchOpts);

    /* 4 — visual layer: every route at every viewport. */
    for (const pg of PAGES) {
      for (const vp of VIEWPORTS) {
        await runVisual(browser, pg, vp, results);
      }
    }

    /* 5 — functional layer: every route at phone + desktop sizes. */
    for (const pg of PAGES) {
      for (const vp of FUNCTIONAL_VIEWPORTS) {
        await runFunctional(browser, pg, vp, results);
      }
    }
  } catch (e) {
    fatal = e;
    console.error(`[gate] FATAL: ${e.message}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) {
      // Kill the whole process group: the server was spawned detached, and
      // killing only the wrapper leaks a next-server that poisons the next
      // run (mixed build state — see the pre-boot check in main()).
      try {
        process.kill(-server.pid, "SIGTERM");
      } catch {
        try {
          server.kill("SIGTERM");
        } catch {
          /* already gone */
        }
      }
      await sleep(1500);
      try {
        process.kill(-server.pid, "SIGKILL");
      } catch {
        /* already gone */
      }
    }
  }

  /* 6 — the gate report. */
  let commit = "unknown";
  try {
    commit = spawnSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
    }).stdout.trim();
  } catch {
    /* leave unknown */
  }

  let pass = 0,
    fail = 0,
    warn = 0;
  for (const r of results)
    for (const c of r.checks) {
      if (c.status === "PASS") pass++;
      else if (c.status === "FAIL") fail++;
      else if (c.status === "WARN") warn++;
    }

  const lines = [];
  lines.push("# Visual + Functional Gate Report — FL Best Trainer overhaul preview");
  lines.push("");
  lines.push(`- Run: ${startedAt.toISOString()}`);
  lines.push(`- Build commit: ${commit} (branch grim/overhaul-preview)`);
  lines.push(
    "- Engine: Playwright + headless Chromium, production build (`next build` + `next start`), dummy env values only — no production database."
  );
  lines.push(
    `- Routes in manifest: ${PAGES.map((p) => p.path).join(", ")} · Visual viewports: ${VIEWPORTS.map((v) => v.name).join(", ")} · Functional viewports: ${FUNCTIONAL_VIEWPORTS.map((v) => v.name).join(", ")}`
  );
  lines.push(
    "- Console-error rule: same-origin page errors FAIL. Cross-origin analytics errors and Vercel platform scripts (`/_vercel/*` — served by Vercel when deployed, 404 under a local `next start`) are printed verbatim as WARN. Link destinations: HTTP 404 FAILs always; HTTP >= 500 or console errors FAIL on manifest routes and are WARN (verbatim) on legacy routes, which this gate reaches only one hop from an overhaul link and cannot prove under dummy env."
  );
  lines.push(
    `- Totals: ${pass} PASS · ${fail} FAIL · ${warn} WARN — **${
      fatal ? "GATE ERROR" : fail === 0 ? "GATE GREEN" : "GATE RED"
    }**`
  );
  if (fatal) lines.push(`- Fatal error (verbatim): ${fatal.message}`);
  lines.push("");
  for (const r of results) {
    lines.push(`## ${r.page} @ ${r.viewport}`);
    lines.push("");
    lines.push("| Check | Result | Detail |");
    lines.push("|---|---|---|");
    for (const c of r.checks) {
      lines.push(`| ${c.name} | ${c.status} | ${c.detail.replace(/\|/g, "\\|")} |`);
    }
    lines.push("");
  }
  fs.writeFileSync(path.join(RESULTS_DIR, "REPORT.md"), lines.join("\n"));
  console.log(
    `\n[gate] ${pass} PASS · ${fail} FAIL · ${warn} WARN — report: test-results/visual/REPORT.md`
  );
  if (fatal) process.exit(2);
  process.exit(fail > 0 ? 1 : 0);
}

main();
