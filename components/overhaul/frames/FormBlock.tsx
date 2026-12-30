import { typeClass } from "../../../lib/overhaul/tokens";

// FormBlock frame — the standard form shape. Usage standard: White fields,
// Ink-Black words; focus ring Door (Door is the only colour that means
// "touch me"); error text and border Rust, with the fix written in words
// beside it. One primary button per screen: Ink-Black fill, White words.
// Secondary: White fill, Slate border, Slate words.
// Look Bible: LB-07 — the form panel is square-cornered; buttons and
// fields use at most the 4px control radius. LB-08 (FLQ-01) — borders are
// Line hairlines. LB-25 — the primary button is >= 56px tall; every
// control meets the 44px floor.

export default function FormBlock({
  heading,
  label,
  placeholder,
  buttonLabel,
  errorText,
  fieldId = "fl-sample-field",
}: {
  heading: string;
  label: string;
  placeholder: string;
  buttonLabel: string;
  errorText?: string;
  /** Unique per instance — a page may show the form in two states. */
  fieldId?: string;
}) {
  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      className="rounded-[var(--fl-radius-none)] border border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] p-6"
    >
      <h3 className={`${typeClass.l1} text-[color:var(--fl-color-ink-black)]`}>
        {heading}
      </h3>
      <label
        htmlFor={fieldId}
        className={`${typeClass.l2} mt-4 block text-[color:var(--fl-color-ink-black)]`}
      >
        {label}
      </label>
      <input
        id={fieldId}
        type="text"
        placeholder={placeholder}
        aria-invalid={errorText ? true : undefined}
        className={`mt-2 min-h-[44px] w-full rounded-[var(--fl-radius-sm)] border bg-[var(--fl-color-white)] px-3 py-2 text-[color:var(--fl-color-ink-black)] focus:outline-none focus:ring-2 focus:ring-[var(--fl-color-door)] ${
          errorText
            ? "border-[color:var(--fl-color-rust)]"
            : "border-[color:var(--fl-color-line)]"
        }`}
      />
      {errorText ? (
        <p className="mt-2 font-bold text-[color:var(--fl-color-rust)]">
          {errorText}
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="submit"
          className="inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)]"
        >
          {buttonLabel}
        </button>
        <button
          type="button"
          className="inline-flex min-h-[48px] items-center rounded-[var(--fl-radius-sm)] border border-[color:var(--fl-color-slate)] bg-[var(--fl-color-white)] px-5 font-bold text-[color:var(--fl-color-slate)]"
        >
          Not now
        </button>
      </div>
    </form>
  );
}
