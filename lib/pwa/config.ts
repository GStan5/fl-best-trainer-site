// PWA install basics — config (Stan spec: website additions §4).
// Every tunable for the install prompt lives here as data, never as a
// constant buried in a component.

export const PWA_CONFIG = {
  // DEFAULT-PENDING-GAVIN (website-additions spec, item B): after a
  // dismissal, the install prompt does not return for this many days.
  // The platform rule itself — offer only after first value, never nag —
  // was decided 2026-12-02; this number is the pending default the build
  // ships with until Gavin rules on it.
  installPromptReaskDays: 30,

  // Device-local storage keys. Install state is a property of the device,
  // not of an account: the same phone keeps its answer whoever signs in.
  firstValueStorageKey: "flbt.pwa.firstValueAt",
  installDismissalStorageKey: "flbt.pwa.installDismissedAt",
} as const;
