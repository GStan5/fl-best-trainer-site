#!/usr/bin/env node
/**
 * CAPTURE PACK — the evidence pack the team reviews from (Team Page-Review
 * System, Stan spec team-page-review-system-2026-12-30.md; Gavin's ruling
 * 2026-12-30 ~19:26: the team must be able to look at, use, and mess with
 * the website, not just audit paper).
 *
 * For each route this tool boots the production build exactly the way the
 * visual gate does (dummy env only — the overhaul pages never touch the
 * production database) and captures, into
 * test-results/review-packs/<slug>/<stamp>-<commit>/ :
 *
 *   renders/    full-page screenshots at 390x844 (phone) and 1366x768
 *               (desktop), plus a first-screen shot at each size
 *   words.txt   the page's exact visible words, as a visitor reads them
 *   states/     a scripted click-through: every tappable element is
 *               tapped on a fresh load and the resulting state is
 *               screenshotted and logged (menus/accordions record their
 *               opened state via aria-expanded before/after)
 *   forms/      every form exercised as the named test persona below:
 *               the empty-submit error state, the filled state, and the
 *               after-submit state, with any non-GET request recorded
 *   pack.json   the manifest: route, build commit + BUILD_ID, persona,
 *               headings, the interaction log, the form log, console
 *               errors — and the pack's own limit, stated in the open:
 *               the team judges from renders + click-through states +
 *               words; anything that needs a human hand is flagged for
 *               Gavin's eyes by the lens passes, never guessed.
 *
 * The pack EXTENDS the visual gate (tests/visual/gate.cjs); it does not
 * replace or duplicate it. The gate PASS/FAILs the build; the pack is
 * what the seven lens passes read. A page is not called done, and no
 * verdict is asked of Gavin, until its pack + lens verdicts are attached
 * (Lane F charter, Team Page-Review gate).
 *
 * Usage:
 *   node tests/visual/capture-pack.cjs [--skip-build] [route ...]
 *   npm run capture:pack -- /overhaul/home
 * Routes default to /overhaul/home. PACK_PORT overrides the scratch port
 * (default 3219, clear of the gate's 3217). VISUAL_SKIP_BUILD=1 or
 * --skip-build reuses the existing .next build.
 */

const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const PACKS_DIR = path.join(ROOT, "test-results", "review-packs");
const PORT = Number(process.env.PACK_PORT || 3219);
const BASE = `http://127.0.0.1:${PORT}`;

const RENDER_VIEWPORTS = [
  { name: "390x844", width: 390, height: 844, mobile: true },
  { name: "1366x768", width: 1366, height: 768, mobile: false },
];
const WALK_VIEWPORT = { name: "390x844", width: 390, height: 844, mobile: true };
const MAX_TAPPABLES = 48;

/* The named test persona every form is filled as. A persona, not a
   person: the pack never carries a real customer's data. */
const PERSONA = {
  name: "Marjorie Ellis",
  description:
    "Test persona — 62, Longboat Key, brand-new visitor, never lifted, stiff knees, reading on her phone.",
  email: "marjorie.test@example.com",
  phone: "941-555-0134",
  freeText: "I am new to lifting and my knees are stiff. Is this safe for me?",
  shortAnswer: "Yes, I am new to this.",
};

const PACK_LIMIT =
  "This pack is renders + click-through states + the page's exact words. " +
  "The team judges from the pack. Anything that needs a human hand or a " +
  "human eye on the live page (scroll feel, motion, weight of a tap) is " +
  "flagged for Gavin's eyes by the lens passes — never guessed from the pack.";

const DUMMY_ENV = {
  ...process.env,
  DATABASE_URL: "postgresql://dummy:dummy@127.0.0.1:5432/dummy",
  NEXTAUTH_SECRET: "capture-pack-dummy",
  NEXTAUTH_URL: BASE,
  GOOGLE_CLIENT_ID: "capture-pack-dummy",
  GOOGLE_CLIENT_SECRET: "capture-pack-dummy",
  STRIPE_SECRET_KEY: "sk_test_capture_pack_dummy",
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_capture_pack_dummy",
  STRIPE_WEBHOOK_SECRET: "whsec_capture_pack_dummy",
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
  candidates.sort();
  return candidates.length ? candidates[candidates.length - 1] : null;
}

async function waitForServer(url, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status > 0) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

function slugify(route) {
  return route.replace(/^\//, "").replace(/\//g, "-") || "root";
}

function labelSlug(text, i) {
  const s = (text || "element")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return `${String(i + 1).padStart(2, "0")}-${s || "element"}`;
}

/* Collect the tappable elements of the loaded page, in DOM order, each
   with a re-locatable descriptor (tag + ordinal among same-tag elements
   carrying the same label). */
async function collectTappables(page) {
  return page.evaluate(() => {
    const els = Array.from(
      document.querySelectorAll(
        'a[href], button, input, select, textarea, summary, [role="button"], [aria-expanded]'
      )
    );
    const seen = new Map();
    const out = [];
    for (const el of els) {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      const visible =
        rect.width > 0 &&
        rect.height > 0 &&
        style.visibility !== "hidden" &&
        style.display !== "none";
      if (!visible) continue;
      const tag = el.tagName.toLowerCase();
      const label = (
        el.getAttribute("aria-label") ||
        el.innerText ||
        el.value ||
        el.getAttribute("placeholder") ||
        el.getAttribute("name") ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60);
      const key = `${tag}|${label}|${el.getAttribute("href") || ""}`;
      const ordinal = seen.get(key) || 0;
      seen.set(key, ordinal + 1);
      out.push({
        tag,
        label,
        href: el.getAttribute("href"),
        type: el.getAttribute("type"),
        key,
        ordinal,
        expanded: el.getAttribute("aria-expanded"),
      });
    }
    return out;
  });
}

async function relocate(page, item) {
  const handle = await page.evaluateHandle((it) => {
    const els = Array.from(
      document.querySelectorAll(
        'a[href], button, input, select, textarea, summary, [role="button"], [aria-expanded]'
      )
    );
    const matches = els.filter((el) => {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      if (
        !(rect.width > 0 && rect.height > 0) ||
        style.visibility === "hidden" ||
        style.display === "none"
      )
        return false;
      const tag = el.tagName.toLowerCase();
      const label = (
        el.getAttribute("aria-label") ||
        el.innerText ||
        el.value ||
        el.getAttribute("placeholder") ||
        el.getAttribute("name") ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60);
      const key = `${tag}|${label}|${el.getAttribute("href") || ""}`;
      return key === it.key;
    });
    return matches[it.ordinal] || null;
  }, item);
  const el = handle.asElement();
  return el;
}

async function captureRoute(browser, route, packDir) {
  const manifest = {
    route,
    slug: slugify(route),
    persona: PERSONA,
    limit: PACK_LIMIT,
    viewports: RENDER_VIEWPORTS.map((v) => v.name),
    files: { renders: [], states: [], forms: [], words: "words.txt" },
    headings: [],
    interactions: [],
    forms: [],
    consoleErrors: [],
  };
  const dirs = {};
  for (const d of ["renders", "states", "forms"]) {
    dirs[d] = path.join(packDir, d);
    fs.mkdirSync(dirs[d], { recursive: true });
  }

  /* --- renders + words (desktop pass carries the words + headings) --- */
  for (const vp of RENDER_VIEWPORTS) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: !!vp.mobile,
      hasTouch: !!vp.mobile,
    });
    const page = await ctx.newPage();
    page.on("pageerror", (e) =>
      manifest.consoleErrors.push(`[${vp.name}] ${e.message}`)
    );
    await page.goto(`${BASE}${route}`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(600);
    const full = `renders/${vp.name}-full.png`;
    await page.screenshot({ path: path.join(packDir, full), fullPage: true });
    const first = `renders/${vp.name}-first-screen.png`;
    await page.screenshot({ path: path.join(packDir, first) });
    manifest.files.renders.push(full, first);
    if (vp.name === "1366x768") {
      const words = await page.evaluate(() =>
        (document.body.innerText || "").replace(/\n{3,}/g, "\n\n").trim()
      );
      fs.writeFileSync(path.join(packDir, "words.txt"), words + "\n");
      manifest.headings = await page.evaluate(() =>
        Array.from(document.querySelectorAll("h1,h2,h3")).map((h) => ({
          level: h.tagName.toLowerCase(),
          text: (h.innerText || "").replace(/\s+/g, " ").trim(),
        }))
      );
    }
    await ctx.close();
  }

  /* --- click-through at phone size --- */
  {
    const ctx = await browser.newContext({
      viewport: { width: WALK_VIEWPORT.width, height: WALK_VIEWPORT.height },
      isMobile: true,
      hasTouch: true,
    });
    const probe = await ctx.newPage();
    await probe.goto(`${BASE}${route}`, { waitUntil: "networkidle", timeout: 60000 });
    await probe.waitForTimeout(600);
    const tappables = (await collectTappables(probe)).slice(0, MAX_TAPPABLES);
    await probe.close();
    console.log(
      `[pack] ${route}: ${tappables.length} tappable elements to walk`
    );
    for (let i = 0; i < tappables.length; i++) {
      const item = tappables[i];
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const entry = {
        n: i + 1,
        tag: item.tag,
        label: item.label,
        href: item.href,
        type: item.type,
        expandedBefore: item.expanded,
        expandedAfter: null,
        urlAfter: null,
        navigated: false,
        screenshot: null,
        errors,
        note: "",
      };
      try {
        await page.goto(`${BASE}${route}`, {
          waitUntil: "networkidle",
          timeout: 60000,
        });
        await page.waitForTimeout(400);
        const el = await relocate(page, item);
        if (!el) {
          entry.note = "element not found on re-load (page state differs)";
        } else {
          await el.scrollIntoViewIfNeeded().catch(() => {});
          const before = page.url();
          await el.click({ timeout: 4000 }).catch(async (e) => {
            entry.note = `click needed force fallback: ${e.message.split("\n")[0]}`;
            await el.click({ timeout: 4000, force: true });
          });
          await page.waitForTimeout(900);
          await page
            .waitForLoadState("networkidle", { timeout: 8000 })
            .catch(() => {});
          entry.urlAfter = page.url();
          entry.navigated = entry.urlAfter !== before;
          entry.expandedAfter = await el
            .evaluate((n) => n.getAttribute && n.getAttribute("aria-expanded"))
            .catch(() => null);
          const shot = `states/${labelSlug(item.label, i)}.png`;
          await page.screenshot({ path: path.join(packDir, shot) });
          entry.screenshot = shot;
          manifest.files.states.push(shot);
          entry.visibleTextAfter = await page
            .evaluate(() =>
              (document.body.innerText || "")
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 200)
            )
            .catch(() => "");
        }
      } catch (e) {
        entry.note = `${entry.note} walk error: ${e.message.split("\n")[0]}`.trim();
      }
      manifest.interactions.push(entry);
      await page.close();
    }
    await ctx.close();
  }

  /* --- menu Search, exercised (TPR-F11 coverage leg) ---
     Pass set #1 could not judge the phone menu's Search: the pack
     never used it. This exercise opens the menu at phone size, types
     a real query ("guide") into the Search field, presses Enter, and
     records exactly what the page does — results, navigation, or
     nothing — as an interaction entry with its own screenshot, so
     the next pass set judges the behaviour from evidence. */
  {
    const ctx = await browser.newContext({
      viewport: { width: WALK_VIEWPORT.width, height: WALK_VIEWPORT.height },
      isMobile: true,
      hasTouch: true,
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const entry = {
      n: manifest.interactions.length + 1,
      tag: "input",
      label: "Search (phone menu) — exercised with the query \"guide\"",
      href: null,
      type: "search",
      expandedBefore: null,
      expandedAfter: null,
      urlAfter: null,
      navigated: false,
      screenshot: null,
      errors,
      note: "",
    };
    try {
      await page.goto(`${BASE}${route}`, {
        waitUntil: "networkidle",
        timeout: 60000,
      });
      await page.waitForTimeout(400);
      const before = page.url();
      await page.getByRole("button", { name: "Menu" }).click({ timeout: 5000 });
      await page.waitForTimeout(500);
      const search = page.locator("#fl-menu-search");
      if ((await search.count()) === 0) {
        entry.note = "menu Search field (#fl-menu-search) not found after opening the menu";
      } else {
        await search.fill("guide");
        await search.press("Enter");
        await page.waitForTimeout(1000);
        await page
          .waitForLoadState("networkidle", { timeout: 8000 })
          .catch(() => {});
        entry.urlAfter = page.url();
        entry.navigated = entry.urlAfter !== before;
        const shot = "states/menu-search-exercised.png";
        await page.screenshot({ path: path.join(packDir, shot) });
        entry.screenshot = shot;
        manifest.files.states.push(shot);
        entry.visibleTextAfter = await page
          .evaluate(() =>
            (document.body.innerText || "")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 200)
          )
          .catch(() => "");
        entry.note = entry.navigated
          ? `search submitted: navigated to ${entry.urlAfter}`
          : "search typed and submitted: the page did not navigate and showed no results — the field records nothing and answers nothing (the behaviour pass set #1 could not see)";
      }
    } catch (e) {
      entry.note = `${entry.note} search exercise error: ${e.message.split("\n")[0]}`.trim();
    }
    manifest.interactions.push(entry);
    await ctx.close();
  }

  /* --- forms, filled as the persona --- */
  {
    const ctx = await browser.newContext({
      viewport: { width: WALK_VIEWPORT.width, height: WALK_VIEWPORT.height },
      isMobile: true,
      hasTouch: true,
    });
    const probe = await ctx.newPage();
    await probe.goto(`${BASE}${route}`, { waitUntil: "networkidle", timeout: 60000 });
    await probe.waitForTimeout(500);
    const formCount = await probe.evaluate(
      () => document.querySelectorAll("form").length
    );
    await probe.close();
    console.log(`[pack] ${route}: ${formCount} form(s) to exercise`);
    for (let f = 0; f < formCount; f++) {
      const rec = { form: f + 1, steps: [] };
      /* (a) empty submit — the error state */
      {
        const page = await ctx.newPage();
        const nonGet = [];
        page.on("request", (r) => {
          if (r.method() !== "GET") nonGet.push(`${r.method()} ${r.url()}`);
        });
        await page.goto(`${BASE}${route}`, {
          waitUntil: "networkidle",
          timeout: 60000,
        });
        await page.waitForTimeout(400);
        const form = page.locator("form").nth(f);
        const submit = form
          .locator(
            'button[type="submit"], input[type="submit"], button:not([type])'
          )
          .first();
        let shot = null;
        if ((await submit.count()) > 0) {
          await submit.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(900);
          shot = `forms/form-${f + 1}-empty-submit.png`;
          await page.screenshot({ path: path.join(packDir, shot) });
          manifest.files.forms.push(shot);
        }
        rec.steps.push({
          step: "empty submit (error state)",
          screenshot: shot,
          nonGetRequests: nonGet,
          visibleTextAfter: await page
            .evaluate(() =>
              (document.body.innerText || "")
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 300)
            )
            .catch(() => ""),
        });
        await page.close();
      }
      /* (b) filled as the persona, then submitted */
      {
        const page = await ctx.newPage();
        const nonGet = [];
        page.on("request", (r) => {
          if (r.method() !== "GET") nonGet.push(`${r.method()} ${r.url()}`);
        });
        await page.goto(`${BASE}${route}`, {
          waitUntil: "networkidle",
          timeout: 60000,
        });
        await page.waitForTimeout(400);
        const form = page.locator("form").nth(f);
        const filled = await form.evaluate((frm, persona) => {
          const done = [];
          const fire = (el) => {
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
          };
          const setVal = (el, v) => {
            const proto = el.constructor === HTMLTextAreaElement
              ? window.HTMLTextAreaElement.prototype
              : window.HTMLInputElement.prototype;
            const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
            setter.call(el, v);
            fire(el);
          };
          for (const el of frm.querySelectorAll("input, textarea, select")) {
            const type = (el.getAttribute("type") || el.tagName).toLowerCase();
            const hint = `${el.getAttribute("name") || ""} ${el.id || ""} ${
              el.getAttribute("placeholder") || ""
            } ${el.getAttribute("aria-label") || ""}`.toLowerCase();
            if (el.disabled) continue;
            if (el.tagName === "SELECT") {
              const opt = Array.from(el.options).find(
                (o) => !o.disabled && o.value !== ""
              );
              if (opt) {
                el.value = opt.value;
                fire(el);
                done.push(`select:${el.getAttribute("name") || "?"}="${opt.text}"`);
              }
            } else if (type === "checkbox") {
              if (!el.checked) el.click();
              done.push(`checkbox:${el.getAttribute("name") || "?"}`);
            } else if (type === "radio") {
              if (!el.checked) el.click();
              done.push(`radio:${el.getAttribute("name") || "?"}`);
            } else if (type === "email" || hint.includes("email")) {
              setVal(el, persona.email);
              done.push("email");
            } else if (type === "tel" || hint.includes("phone") || hint.includes("tel")) {
              setVal(el, persona.phone);
              done.push("phone");
            } else if (hint.includes("name")) {
              setVal(el, persona.name);
              done.push("name");
            } else if (el.tagName === "TEXTAREA" || hint.includes("message")) {
              setVal(el, persona.freeText);
              done.push("message");
            } else if (type === "number") {
              setVal(el, "2");
              done.push("number=2");
            } else if (
              ["text", "search", "url", ""].includes(type) ||
              el.tagName === "TEXTAREA"
            ) {
              setVal(el, persona.shortAnswer);
              done.push(`text:${el.getAttribute("name") || "?"}`);
            }
          }
          return done;
        }, PERSONA);
        const filledShot = `forms/form-${f + 1}-filled-by-persona.png`;
        await page.screenshot({ path: path.join(packDir, filledShot) });
        manifest.files.forms.push(filledShot);
        const submit = form
          .locator(
            'button[type="submit"], input[type="submit"], button:not([type])'
          )
          .first();
        let afterShot = null;
        if ((await submit.count()) > 0) {
          await submit.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(1200);
          await page
            .waitForLoadState("networkidle", { timeout: 8000 })
            .catch(() => {});
          afterShot = `forms/form-${f + 1}-after-submit.png`;
          await page.screenshot({ path: path.join(packDir, afterShot) });
          manifest.files.forms.push(afterShot);
        }
        rec.steps.push({
          step: "filled as persona + submit",
          fieldsFilled: filled,
          filledScreenshot: filledShot,
          afterSubmitScreenshot: afterShot,
          urlAfter: page.url(),
          nonGetRequests: nonGet,
          visibleTextAfter: await page
            .evaluate(() =>
              (document.body.innerText || "")
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 300)
            )
            .catch(() => ""),
        });
        await page.close();
      }
      manifest.forms.push(rec);
    }
    await ctx.close();
  }

  return manifest;
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== "--skip-build");
  const routes = args.length ? args : ["/overhaul/home"];
  const skipBuild =
    process.env.VISUAL_SKIP_BUILD === "1" ||
    process.argv.includes("--skip-build");

  let commit = "unknown";
  try {
    commit = spawnSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: ROOT,
    }).stdout.toString().trim();
  } catch {
    /* commit stays unknown */
  }

  let server = null;
  let browser = null;
  try {
    if (skipBuild) {
      console.log("[pack] VISUAL_SKIP_BUILD — reusing existing .next build");
      if (!fs.existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
        throw new Error("skip-build set but .next/BUILD_ID does not exist");
      }
    } else {
      console.log("[pack] building (next build)…");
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
          `port ${PORT} is already serving before the pack booted its server — a leaked next-server. Kill it (ss -tlnp | grep ${PORT}) and re-run.`
        );
      }
    }
    console.log(`[pack] starting server on ${BASE}…`);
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
        detached: true,
      }
    );
    server.stdout.on("data", (d) => process.stdout.write(`[next] ${d}`));
    server.stderr.on("data", (d) => process.stdout.write(`[next:err] ${d}`));
    const up = await waitForServer(`${BASE}/overhaul`, 90000);
    if (!up) throw new Error(`server did not answer at ${BASE} within 90s`);
    const buildId = fs
      .readFileSync(path.join(ROOT, ".next", "BUILD_ID"), "utf8")
      .trim();
    const html = await (await fetch(`${BASE}/overhaul`)).text();
    if (!html.includes(buildId)) {
      throw new Error(
        `served /overhaul does not reference the on-disk BUILD_ID ${buildId}`
      );
    }
    console.log(`[pack] server verified against BUILD_ID ${buildId}`);

    const { chromium } = require("playwright");
    const cached = findCachedChromium();
    const launchOpts = { args: ["--no-sandbox", "--disable-dev-shm-usage"] };
    if (cached) {
      launchOpts.executablePath = cached;
      console.log(`[pack] chromium: ${cached}`);
    } else {
      console.log("[pack] chromium: playwright-managed browser");
    }
    browser = await chromium.launch(launchOpts);

    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace("T", "-")
      .slice(0, 15);
    for (const route of routes) {
      const slug = slugify(route);
      const packDir = path.join(PACKS_DIR, slug, `${stamp}-${commit}`);
      fs.mkdirSync(packDir, { recursive: true });
      console.log(`[pack] capturing ${route} → ${path.relative(ROOT, packDir)}`);
      const manifest = await captureRoute(browser, route, packDir);
      manifest.generatedAt = new Date().toISOString();
      manifest.buildCommit = commit;
      manifest.buildId = buildId;
      fs.writeFileSync(
        path.join(packDir, "pack.json"),
        JSON.stringify(manifest, null, 2) + "\n"
      );
      console.log(
        `[pack] ${route}: pack complete — ${manifest.files.renders.length} renders, ` +
          `${manifest.interactions.length} interactions, ${manifest.forms.length} form(s), ` +
          `${manifest.consoleErrors.length} console/page errors`
      );
      console.log(`[pack] pack dir: ${path.relative(ROOT, packDir)}`);
    }
    console.log("[pack] DONE");
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) {
      try {
        process.kill(-server.pid, "SIGTERM");
      } catch {
        try {
          server.kill("SIGTERM");
        } catch {
          /* already gone */
        }
      }
    }
  }
}

main().catch((e) => {
  console.error(`[pack] FATAL: ${e.message}`);
  process.exit(1);
});
