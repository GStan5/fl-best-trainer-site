// PWA install prompt gating (Stan spec: website additions §4, req. 4).
//
// The platform rule (decided 2026-12-02): no install prompt before first
// value. First value = the member has something worth keeping — the free
// guide in hand, or a first session done. After a dismissal the prompt
// stays away for the re-ask window in config (DEFAULT-PENDING-GAVIN
// item B: 30 days). It never nags inside the window, and it never shows
// at all once the app is installed (standalone).

import { PWA_CONFIG } from "./config";

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const DAY_MS = 86_400_000;

function parseTimestamp(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Record that first value has happened on this device. Write-once: the
 *  first moment is the one that unlocks the prompt; later value moments
 *  do not move it. Returns true when this call recorded it. */
export function recordFirstValue(
  storage: KeyValueStorage,
  now: number = Date.now()
): boolean {
  try {
    if (storage.getItem(PWA_CONFIG.firstValueStorageKey)) return false;
    storage.setItem(PWA_CONFIG.firstValueStorageKey, String(now));
    return true;
  } catch {
    return false; // storage unavailable (private mode etc.) — never throw
  }
}

/** Record that the install offer was dismissed on this device. */
export function recordInstallDismissal(
  storage: KeyValueStorage,
  now: number = Date.now()
): void {
  try {
    storage.setItem(PWA_CONFIG.installDismissalStorageKey, String(now));
  } catch {
    // never throw — a failed write just means the offer may return sooner
  }
}

export interface InstallOfferInputs {
  firstValueAt: number | null;
  dismissedAt: number | null;
  isStandalone: boolean;
  now: number;
}

export function readInstallOfferInputs(
  storage: KeyValueStorage,
  isStandalone: boolean,
  now: number = Date.now()
): InstallOfferInputs {
  let firstValueAt: number | null = null;
  let dismissedAt: number | null = null;
  try {
    firstValueAt = parseTimestamp(
      storage.getItem(PWA_CONFIG.firstValueStorageKey)
    );
    dismissedAt = parseTimestamp(
      storage.getItem(PWA_CONFIG.installDismissalStorageKey)
    );
  } catch {
    // unreadable storage reads as "no first value" — the safe direction
  }
  return { firstValueAt, dismissedAt, isStandalone, now };
}

/** The one decision: may the install offer be shown right now? */
export function shouldOfferInstall(
  inputs: InstallOfferInputs,
  reaskDays: number = PWA_CONFIG.installPromptReaskDays
): boolean {
  if (inputs.isStandalone) return false; // already installed
  if (inputs.firstValueAt == null) return false; // never before first value
  if (
    inputs.dismissedAt != null &&
    inputs.now - inputs.dismissedAt < reaskDays * DAY_MS
  ) {
    return false; // dismissed inside the re-ask window — no nagging
  }
  return true;
}
