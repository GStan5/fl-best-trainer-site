// Account view-model derived only from store state + labelled seams.
// Ownership (kept forever) and membership access (while active) are shown
// as different things; unknown/content values are null seams, never invented.
import { PERSISTENCE_CONFIG } from "./config.mjs";

export function accountViewModel(state, { pendingCount = 0 } = {}) {
  if (!Number.isSafeInteger(pendingCount) || pendingCount < 0) throw new Error("pendingCount must be a non-negative integer");
  const sync = pendingCount > 0 ? "Saved offline — will sync" : "Synced";
  const shapeOk = state && typeof state === "object" && Array.isArray(state.ownership) &&
    state.ownership.every((x) => typeof x === "string" && x.trim()) &&
    Number.isSafeInteger(state.creditBalanceCents) && state.creditBalanceCents >= 0 &&
    Number.isSafeInteger(state.tenureWeeksBanked) && state.tenureWeeksBanked >= 0 &&
    Array.isArray(state.progress) &&
    state.progress.every((x) => x && typeof x === "object" && typeof x.label === "string" && x.label.trim() && typeof x.value === "string" && x.value.trim()) &&
    (state.membership === null || (state.membership && typeof state.membership.tier === "string" && state.membership.tier.trim() &&
      ["active", "cancelled"].includes(state.membership.status)));
  if (!shapeOk) {
    if (state?.deleted) return { deleted: true, screens: [], seams: PERSISTENCE_CONFIG.seams };
    const e = new Error("account state shape invalid"); e.code = "invalid_state"; throw e;
  }
  if (state.deleted) {
    return { deleted: true, screens: [], seams: PERSISTENCE_CONFIG.seams };
  }
  const membershipActive = state.membership?.status === "active";
  return {
    deleted: false,
    seams: PERSISTENCE_CONFIG.seams,
    screens: [
      {
        id: "overview", title: "Your account",
        rows: [
          ["Owned forever", state.ownership.length ? state.ownership.join(", ") : "Nothing owned yet"],
          ["Membership access", membershipActive ? `Active (${state.membership.tier})` : "Not active"],
          ["Credit balance", `$${(state.creditBalanceCents / 100).toFixed(2)} (credit, never cash)`],
          ["Weeks banked toward free weeks", String(state.tenureWeeksBanked)],
        ],
      },
      {
        id: "progress", title: "My progress",
        rows: state.progress.length
          ? state.progress.map((p) => [p.label ?? "Progress", p.value ?? "—"])
          : [["Progress", "No progress recorded yet"]],
        seam: "encouragementCopy",
      },
      {
        id: "sync", title: "Saved on this device",
        rows: [
          ["Sync state", sync],
          ["Waiting to sync", String(pendingCount)],
        ],
      },
      {
        id: "privacy", title: "Your data",
        rows: [
          ["Export my data", "Available"],
          ["Delete my account", "Available (tombstone; cannot be undone in this preview)"],
          ["Sign-in provider", "Seam — not connected in preview"],
        ],
        seam: "signInProvider",
      },
    ],
  };
}
