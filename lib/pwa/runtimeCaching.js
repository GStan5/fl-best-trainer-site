// PWA service-worker runtime cache policy (Stan spec: website additions
// §4, req. 2). This array is the WHOLE runtime cache policy — next-pwa
// replaces its defaults with it (next.config.js), and the generated
// public/sw.js is built from exactly these rules.
//
// CACHE POLICY — what the worker may cache at runtime:
//   * The static shell: build assets and public files, which next-pwa
//     precaches separately (hashed, revisioned, cleaned up on deploy).
//   * Public static assets below: fonts, images, code, media files.
// WHAT IT MUST NEVER CACHE:
//   * /api/ responses — ALL of them. That includes the authenticated,
//     account and checkout APIs: a member's numbers, session state,
//     entitlement or payment state must load live or not at all, never
//     be replayed from a cache as if current.
//   * /_next/data/ page-props JSON — the same dynamic data in page form.
//   * HTML documents — no runtime rule matches a navigation, so a page
//     is never served stale; offline, the document fallback
//     (/offline.html, precached) answers with an honest offline state.
// There is deliberately NO catch-all route: anything not matched above
// goes to the network and is never stored by the worker.
// scripts/verify-pwa-build.mjs scans this policy and the generated
// worker and fails if any rule lets an API response into a cache.

// Every entry carries an `options` object, including the NetworkOnly
// ones: next-pwa's fallbacks pass reads `options` on every entry and
// adds a handlerDidError plugin that serves the precached fallback for
// DOCUMENT requests only. For API/data requests that plugin returns a
// bare network error (next-pwa's fallback switch has no case for them),
// so an offline API call fails honestly — it is never answered from a
// cache and never dressed up as a page.

module.exports = [
  {
    // API responses: network only, never cached (see policy above).
    urlPattern: /\/api\//i,
    handler: "NetworkOnly",
    options: {},
  },
  {
    // Page-props data (member numbers in JSON form): network only.
    urlPattern: /\/_next\/data\//i,
    handler: "NetworkOnly",
    options: {},
  },
  {
    // Google Fonts stylesheets — public static assets.
    urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
    handler: "StaleWhileRevalidate",
    options: {
      cacheName: "pwa-google-fonts-stylesheets",
      expiration: { maxEntries: 4, maxAgeSeconds: 7 * 24 * 60 * 60 },
    },
  },
  {
    // Google Fonts webfont files — public static assets.
    urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
    handler: "CacheFirst",
    options: {
      cacheName: "pwa-google-fonts-webfonts",
      expiration: { maxEntries: 4, maxAgeSeconds: 365 * 24 * 60 * 60 },
    },
  },
  {
    // Font files — public static assets.
    urlPattern: /\.(?:eot|otf|ttc|ttf|woff|woff2)$/i,
    handler: "StaleWhileRevalidate",
    options: {
      cacheName: "pwa-static-fonts",
      expiration: { maxEntries: 8, maxAgeSeconds: 30 * 24 * 60 * 60 },
    },
  },
  {
    // Images — public static assets (brand, blog and card images).
    urlPattern: /\.(?:jpg|jpeg|gif|png|svg|ico|webp)$/i,
    handler: "StaleWhileRevalidate",
    options: {
      cacheName: "pwa-static-images",
      expiration: { maxEntries: 64, maxAgeSeconds: 30 * 24 * 60 * 60 },
    },
  },
  {
    // Next image-optimizer output for the public images above.
    urlPattern: /\/_next\/image\?url=.+$/i,
    handler: "StaleWhileRevalidate",
    options: {
      cacheName: "pwa-next-image",
      expiration: { maxEntries: 64, maxAgeSeconds: 30 * 24 * 60 * 60 },
    },
  },
  {
    // Audio/video — public static assets.
    urlPattern: /\.(?:mp3|wav|ogg|mp4)$/i,
    handler: "CacheFirst",
    options: {
      cacheName: "pwa-static-media",
      expiration: { maxEntries: 32, maxAgeSeconds: 30 * 24 * 60 * 60 },
    },
  },
  {
    // JS/CSS — public static code assets (build chunks are also
    // precached with revisions; this covers anything outside precache).
    urlPattern: /\.(?:js|css)$/i,
    handler: "StaleWhileRevalidate",
    options: {
      cacheName: "pwa-static-code",
      expiration: { maxEntries: 32, maxAgeSeconds: 30 * 24 * 60 * 60 },
    },
  },
];
