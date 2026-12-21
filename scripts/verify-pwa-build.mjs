// PWA install-basics verification (Stan spec: website additions §4).
// Run from the repo root AFTER `npm run build`:
//   node scripts/verify-pwa-build.mjs
// Checks, in order:
//   1. The manifest is valid and complete, and every icon it names is a
//      real PNG file on disk at exactly the declared size.
//   2. The cache policy (lib/pwa/runtimeCaching.js — the source the
//      worker is generated from): API and page-data URLs can only ever
//      hit NetworkOnly; no caching handler can match them; public static
//      assets do get a caching rule.
//   3. The generated public/sw.js: built from THIS policy (its cache
//      names, not next-pwa's old defaults), with the offline shell
//      precached, and no cache route for API responses.
// Exits non-zero on the first failed section, printing every failure.

import * as fs from "node:fs";
import * as path from "node:path";
import { createRequire } from "node:module";

const root = process.cwd();
const require = createRequire(path.join(root, "package.json"));
let failures = 0;
const ok = (cond, label) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
  if (!cond) failures += 1;
};

// ---------- 1. Manifest ----------
const manifestPath = path.join(root, "public", "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
ok(typeof manifest.name === "string" && manifest.name.length > 0, "manifest has a name");
ok(typeof manifest.short_name === "string" && manifest.short_name.length > 0, "manifest has a short_name");
ok(manifest.display === "standalone", "manifest display is standalone");
ok(typeof manifest.start_url === "string" && manifest.start_url.startsWith("/"), "manifest start_url is a site path");
ok(/^#[0-9a-f]{6}$/i.test(manifest.theme_color || ""), "manifest theme_color is a colour");
ok(/^#[0-9a-f]{6}$/i.test(manifest.background_color || ""), "manifest background_color is a colour");

function pngSize(file) {
  const buf = fs.readFileSync(file);
  // PNG: width/height are big-endian uint32 at bytes 16 and 20.
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}
let has192 = false;
let has512 = false;
for (const icon of manifest.icons || []) {
  const file = path.join(root, "public", icon.src.replace(/^\//, ""));
  ok(fs.existsSync(file), `icon resolves on disk: ${icon.src}`);
  if (!fs.existsSync(file)) continue;
  const { w, h } = pngSize(file);
  const [dw, dh] = icon.sizes.split("x").map(Number);
  ok(w === dw && h === dh, `icon ${icon.src} is really ${dw}x${dh} (file: ${w}x${h})`);
  if (dw >= 192 && dh >= 192) has192 = true;
  if (dw >= 512 && dh >= 512) has512 = true;
}
ok(has192, "manifest has an icon at least 192x192 (installability)");
ok(has512, "manifest has an icon at least 512x512 (installability)");

// ---------- 2. Cache policy ----------
const rules = require(path.join(root, "lib", "pwa", "runtimeCaching.js"));
const CACHING = new Set(["CacheFirst", "StaleWhileRevalidate", "NetworkFirst", "CacheOnly"]);
function firstMatchingRule(url) {
  for (const rule of rules) {
    const p = rule.urlPattern;
    const matched =
      p instanceof RegExp ? p.test(url) : typeof p === "function" ? p({ url: new URL(url), request: { mode: "navigate" } }) : false;
    if (matched) return rule;
  }
  return null;
}
const NEVER_CACHE_URLS = [
  "https://www.flbesttrainer.com/api/account",
  "https://www.flbesttrainer.com/api/checkout/session",
  "https://www.flbesttrainer.com/api/auth/session",
  "https://www.flbesttrainer.com/api/guide-signup",
  "https://www.flbesttrainer.com/_next/data/BUILDID/account.json",
];
for (const url of NEVER_CACHE_URLS) {
  const rule = firstMatchingRule(url);
  ok(rule !== null && rule.handler === "NetworkOnly", `never cached (NetworkOnly): ${new URL(url).pathname}`);
  ok(!(rule && CACHING.has(rule.handler)), `no caching handler can match: ${new URL(url).pathname}`);
}
const STATIC_URLS = [
  "https://www.flbesttrainer.com/images/brandphoto1.jpeg",
  "https://fonts.gstatic.com/s/roboto/v30/font.woff2",
  "https://www.flbesttrainer.com/favicon.ico",
];
for (const url of STATIC_URLS) {
  const rule = firstMatchingRule(url);
  ok(rule !== null && CACHING.has(rule.handler), `public static asset is cacheable: ${url}`);
}

// ---------- 3. Generated service worker ----------
const swPath = path.join(root, "public", "sw.js");
ok(fs.existsSync(swPath), "public/sw.js exists (run npm run build first)");
if (fs.existsSync(swPath)) {
  const sw = fs.readFileSync(swPath, "utf8");
  ok(sw.includes("/offline.html"), "generated worker precaches the offline shell /offline.html");
  for (const mine of ["pwa-static-images", "pwa-google-fonts-webfonts"]) {
    ok(sw.includes(mine), `generated worker carries this build's cache: ${mine}`);
  }
  for (const oldDefault of ['"apis"', '"next-data"', '"static-data-assets"', '"cross-origin"', '"others"']) {
    ok(!sw.includes(oldDefault), `generated worker has no old-default cache: ${oldDefault}`);
  }
  ok(!sw.includes('"start-url"'), "generated worker caches no start-url document (no document is served from cache)");
  ok(!/NetworkFirst/.test(sw), "generated worker uses no NetworkFirst route at all (nothing dynamic is cache-backed)");
}

console.log(failures === 0 ? "\nPWA VERIFY: ALL PASS" : `\nPWA VERIFY: ${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
