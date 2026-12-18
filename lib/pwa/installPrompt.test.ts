// PWA §4 tests — the install-offer gate (spec §4 req. 4; criterion 4.4):
// never before first value, never inside the re-ask window after a
// dismissal, never when already installed. The re-ask window is the
// DEFAULT-PENDING-GAVIN item B default (30 days) read from config.
// Run: npx tsc lib/pwa/config.ts lib/pwa/installPrompt.ts lib/pwa/installPrompt.test.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --rootDir lib --outDir /tmp/pwa-test-build && node --test /tmp/pwa-test-build/pwa/installPrompt.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { PWA_CONFIG } from "./config";
import {
  KeyValueStorage,
  readInstallOfferInputs,
  recordFirstValue,
  recordInstallDismissal,
  shouldOfferInstall,
} from "./installPrompt";

class FakeStorage implements KeyValueStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

test("no first value -> the offer never shows, however long the visit", () => {
  assert.equal(
    shouldOfferInstall({
      firstValueAt: null,
      dismissedAt: null,
      isStandalone: false,
      now: NOW,
    }),
    false
  );
});

test("first value recorded -> the offer may show", () => {
  assert.equal(
    shouldOfferInstall({
      firstValueAt: NOW - DAY,
      dismissedAt: null,
      isStandalone: false,
      now: NOW,
    }),
    true
  );
});

test("dismissed inside the re-ask window -> no nagging", () => {
  const window = PWA_CONFIG.installPromptReaskDays;
  assert.equal(window, 30); // DEFAULT-PENDING-GAVIN item B default
  assert.equal(
    shouldOfferInstall({
      firstValueAt: NOW - 40 * DAY,
      dismissedAt: NOW - (window - 1) * DAY,
      isStandalone: false,
      now: NOW,
    }),
    false
  );
});

test("dismissed before the re-ask window -> the offer may return", () => {
  const window = PWA_CONFIG.installPromptReaskDays;
  assert.equal(
    shouldOfferInstall({
      firstValueAt: NOW - 90 * DAY,
      dismissedAt: NOW - (window + 1) * DAY,
      isStandalone: false,
      now: NOW,
    }),
    true
  );
});

test("already installed (standalone) -> the offer never shows", () => {
  assert.equal(
    shouldOfferInstall({
      firstValueAt: NOW - DAY,
      dismissedAt: null,
      isStandalone: true,
      now: NOW,
    }),
    false
  );
});

test("recordFirstValue is write-once and readable back through the gate", () => {
  const storage = new FakeStorage();
  assert.equal(recordFirstValue(storage, NOW - 5 * DAY), true);
  assert.equal(recordFirstValue(storage, NOW), false); // does not move
  const inputs = readInstallOfferInputs(storage, false, NOW);
  assert.equal(inputs.firstValueAt, NOW - 5 * DAY);
  assert.equal(shouldOfferInstall(inputs), true);
});

test("recordInstallDismissal closes the gate for the window", () => {
  const storage = new FakeStorage();
  recordFirstValue(storage, NOW - 5 * DAY);
  recordInstallDismissal(storage, NOW - DAY);
  const inputs = readInstallOfferInputs(storage, false, NOW);
  assert.equal(inputs.dismissedAt, NOW - DAY);
  assert.equal(shouldOfferInstall(inputs), false);
});

test("broken storage reads as no-first-value (the safe direction)", () => {
  const broken: KeyValueStorage = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
  };
  assert.equal(recordFirstValue(broken, NOW), false);
  const inputs = readInstallOfferInputs(broken, false, NOW);
  assert.equal(inputs.firstValueAt, null);
  assert.equal(shouldOfferInstall(inputs), false);
});
