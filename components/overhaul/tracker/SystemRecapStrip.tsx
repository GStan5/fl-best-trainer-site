import { overhaulConfig } from "../../../lib/overhaul/config";
import { typeClass } from "../../../lib/overhaul/tokens";

// THE SYSTEM RECAP STRIP — the Strength for Life Method, on screen at all
// times during a workout (method spec, exercise card item 5): the steps
// shown the whole time so she can follow them at all times and keep
// thinking about what she is doing. Fixed to the bottom of the screen;
// the logger page leaves bottom padding so it never covers a control.
// Ink-Black band, White words (usage standard: bands are ink or slate).

export default function SystemRecapStrip() {
  const { steps, controlLine } = overhaulConfig.method;
  return (
    <aside
      aria-label="The system — every rep"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[color:var(--fl-color-line)] bg-[var(--fl-color-ink-black)] text-[color:var(--fl-color-white)]"
    >
      <div
        className="mx-auto px-4 py-3"
        style={{ maxWidth: "var(--fl-content-max)" }}
      >
        <ol className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          {steps.map((step, i) => (
            <li key={step.name} className="flex items-baseline gap-3">
              {/* Separators are Bone, never Gold — gold is counted
                  numbers and proof only (Colour Usage Standard). */}
              {i > 0 ? (
                <span aria-hidden="true" className="text-[color:var(--fl-color-bone)]">
                  →
                </span>
              ) : null}
              <span className={typeClass.l2}>{step.name}</span>
            </li>
          ))}
        </ol>
        <p className={`${typeClass.l3} mt-1 text-[color:var(--fl-color-white)]`}>
          {controlLine}
        </p>
      </div>
    </aside>
  );
}
