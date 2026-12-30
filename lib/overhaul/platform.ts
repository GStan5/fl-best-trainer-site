// Platform machinery for inventory row V-07 (SETTLED, Wave 0): mobile web
// + installable PWA, no download before first value, native only at the
// row's stated thresholds. Pure functions only — no DB, no network, no
// DOM — so the unit tests prove the rules and the components stay thin.
// Every value comes from overhaulConfig.platform (config.ts) and the
// colour tokens (tokens.ts); nothing is hardcoded here (V-05).

import { overhaulConfig } from "./config.ts";
import { colors, type ColorName } from "./tokens.ts";

const platform = overhaulConfig.platform;

/** The web app manifest for the overhaul platform, built from config +
 *  tokens. public/manifest.json carries these same values for the served
 *  site; the unit tests fail if the two ever drift apart. */
export function buildManifest() {
  const m = platform.manifest;
  return {
    name: m.name,
    short_name: m.shortName,
    description:
      "Your free guide, your workouts and your progress from FL Best Trainer — right on your home screen.",
    start_url: m.startUrl,
    scope: "/",
    display: m.display,
    orientation: "portrait-primary",
    background_color: colors[m.backgroundColorToken as ColorName].hex,
    theme_color: colors[m.themeColorToken as ColorName].hex,
    categories: ["fitness", "health", "lifestyle"],
    icons: [
      { src: "/apple-touch-icon.png", sizes: "180x180", type: "image/png", purpose: "any" },
      { src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  } as const;
}

/** V-07's native thresholds: a native app is considered ONLY when all
 *  three hold at once — 500+ paying members AND a measured web limitation
 *  costing retention AND quoted native costs below the revenue at risk.
 *  Anything less, the answer is the PWA. */
export interface NativeThresholdInputs {
  payingMembers: number;
  measuredWebLimitationCostingRetention: boolean;
  nativeCostBelowRevenueAtRisk: boolean;
}

export function nativeThresholdsMet(inputs: NativeThresholdInputs): boolean {
  const t = platform.nativeThresholds;
  return (
    inputs.payingMembers >= t.minPayingMembers &&
    (!t.requiresMeasuredWebLimitationCostingRetention ||
      inputs.measuredWebLimitationCostingRetention) &&
    (!t.requiresNativeCostBelowRevenueAtRisk ||
      inputs.nativeCostBelowRevenueAtRisk)
  );
}

/** No download before first value (V-07): the install offer may show only
 *  when first value has happened on this device, the app is not already
 *  installed (standalone), and any dismissal is older than the re-ask
 *  window. Same rule as lib/pwa/installPrompt.ts, reading the overhaul
 *  config so the overhaul surfaces carry one source. */
export interface InstallOfferInputs {
  firstValueAt: number | null;
  dismissedAt: number | null;
  isStandalone: boolean;
  now: number;
}

const DAY_MS = 86_400_000;

export function shouldOfferInstall(inputs: InstallOfferInputs): boolean {
  if (inputs.isStandalone) return false; // already installed
  if (inputs.firstValueAt == null) return false; // never before first value
  if (
    inputs.dismissedAt != null &&
    inputs.now - inputs.dismissedAt < platform.install.reaskDays * DAY_MS
  ) {
    return false; // dismissed inside the re-ask window — no nagging
  }
  return true;
}

export const platformStorageKeys = {
  firstValue: platform.install.firstValueStorageKey,
  dismissal: platform.install.dismissalStorageKey,
} as const;
