"use client";

import { overhaulConfig } from "../../../lib/overhaul/config";

// Effort chips — the feedback system's one-tap rating (method spec,
// corrected 2026-12-29): perceived effort, Easy / Medium / Hard, from
// config. Always optional: nothing is selected until she taps, and the
// workout never waits on it. Selected = Door fill (Door is the colour
// that means "touch me"); unselected = White with a Line hairline (LB-08).

export type Effort = (typeof overhaulConfig.tracker.effortOptions)[number];

export default function EffortChips({
  value,
  onPick,
  label,
}: {
  value: Effort | null;
  onPick: (effort: Effort) => void;
  label: string;
}) {
  return (
    <div>
      <p className="font-bold">{label}</p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={label}>
        {overhaulConfig.tracker.effortOptions.map((option) => {
          const selected = value === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={selected}
              onClick={() => onPick(option)}
              className={`min-h-[44px] rounded-[var(--fl-radius-sm)] px-4 font-bold ${
                selected
                  ? "bg-[var(--fl-color-door)] text-[color:var(--fl-color-white)]"
                  : "border border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] text-[color:var(--fl-color-ink-black)]"
              }`}
            >
              {option}
            </button>
          );
        })}
      </div>
    </div>
  );
}
