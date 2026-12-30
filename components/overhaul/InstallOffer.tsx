"use client";

import { useEffect, useState } from "react";
import {
  platformStorageKeys,
  shouldOfferInstall,
} from "../../lib/overhaul/platform";
import { typeClass } from "../../lib/overhaul/tokens";

// The install offer (V-07: no download before first value). Renders
// NOTHING until every gate in lib/overhaul/platform.ts passes on this
// device: first value recorded, not already installed, no dismissal
// inside the re-ask window — and, on Chrome/Android, the browser has
// actually offered an install prompt to capture. On iOS (no prompt
// event) it shows the two plain steps instead. Dismissing records the
// dismissal, so the offer stays away for the re-ask window.

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function readTimestamp(key: string): number | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null; // unreadable storage reads as "no first value" — safe side
  }
}

export default function InstallOffer() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIOS, setIsIOS] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;
    setAllowed(
      shouldOfferInstall({
        firstValueAt: readTimestamp(platformStorageKeys.firstValue),
        dismissedAt: readTimestamp(platformStorageKeys.dismissal),
        isStandalone: standalone,
        now: Date.now(),
      })
    );
    setIsIOS(/iPad|iPhone|iPod/.test(window.navigator.userAgent));
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!allowed || gone) return null;
  if (!isIOS && !deferred) return null; // browser has not offered a prompt

  const dismiss = () => {
    try {
      window.localStorage.setItem(
        platformStorageKeys.dismissal,
        String(Date.now())
      );
    } catch {
      // a failed write just means the offer may return sooner — never throw
    }
    setGone(true);
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    if (choice.outcome === "accepted") {
      setGone(true);
    } else {
      dismiss();
    }
  };

  return (
    <section
      aria-label="Put FL Best Trainer on your home screen"
      className="border-t border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)]"
    >
      <div
        className="mx-auto px-4 py-6"
        style={{ maxWidth: "var(--fl-content-max)" }}
      >
        <p className={typeClass.l2}>Keep your workouts close</p>
        <p className={`${typeClass.l3} mt-2`}>
          Put FL Best Trainer on your home screen. It opens fast, like an
          app, and there is nothing new to learn.
        </p>
        {isIOS && !deferred ? (
          <p className={`${typeClass.l3} mt-3`}>
            Tap the Share button, then tap Add to Home Screen.
          </p>
        ) : (
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={install}
              className="inline-flex min-h-[48px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-door)] px-5 font-bold text-[color:var(--fl-color-white)]"
            >
              Add to home screen
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="inline-flex min-h-[48px] items-center rounded-[var(--fl-radius-sm)] border border-[color:var(--fl-color-slate)] bg-[var(--fl-color-white)] px-5 font-bold text-[color:var(--fl-color-slate)]"
            >
              Not now
            </button>
          </div>
        )}
        {isIOS && !deferred && (
          <div className="mt-4">
            <button
              type="button"
              onClick={dismiss}
              className="inline-flex min-h-[48px] items-center rounded-[var(--fl-radius-sm)] border border-[color:var(--fl-color-slate)] bg-[var(--fl-color-white)] px-5 font-bold text-[color:var(--fl-color-slate)]"
            >
              Not now
            </button>
          </div>
        )}
        <p className={`${typeClass.l4} mt-3`}>
          Free. No app store, no download.
        </p>
      </div>
    </section>
  );
}
