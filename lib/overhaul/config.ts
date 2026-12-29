// Decided values for the FL overhaul, as config — never hardcoded in code.
// Each key names the Decision Inventory row it comes from
// (~/workspace/stan/overhaul-decision-inventory-2026-12-29.md). A ruling
// changes the value here, not the code (Two-Lane Build System, Part 2:
// DECISION = CONFIG).

export const overhaulConfig = {
  counter: {
    // F-06 (PR-20): client-hours is the counter's second line — 845
    // client-hours counted through 2026-12-26. The figure is recorded
    // minutes / 60, floored, never rounded up. F-05: 100% counted,
    // 0% estimated, the counting method published beside the number.
    clientHours: 845,
    clientHoursSource: "PR-20 counted 2026-12-26",
    clientHoursMethod: "Minutes counted from real class records, divided by 60, rounded down. Nothing is estimated.",
  },
  flagship: {
    // A-12: no Flagship start date or cap is set; both live here, never code.
    startDate: null as string | null,
    cap: null as number | null,
  },
  deliveryCost: {
    // A-16 (DEP-001, owner-set, closed 2026-12-24).
    onlinePerCustomer: 1, // dollars
    classPerPersonSession: 20, // dollars
    writtenFixPerFix: 25, // dollars
  },
  membership: {
    // D-01: tier names in config. "Keep Building" is retired.
    tierNames: {
      core: "Keep Showing Up",
      top: "Never Miss a Block",
      founding: "Founding Member",
    },
  },
} as const;
