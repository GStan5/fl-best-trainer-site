import { typeClass } from "../../../lib/overhaul/tokens";

// FormBlock frame — the standard form shape. Usage standard: White fields,
// Stone hairline border, Ink-Black words; focus ring Door (Door is the only
// colour that means "touch me"); error text and border Rust, with the fix
// written in words beside it. One primary button per screen: Ink-Black fill,
// White words. Secondary: White fill, Slate border, Slate words.

export default function FormBlock({
  heading,
  label,
  placeholder,
  buttonLabel,
  errorText,
}: {
  heading: string;
  label: string;
  placeholder: string;
  buttonLabel: string;
  errorText?: string;
}) {
  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      className="rounded-[var(--fl-radius-lg)] border border-[color:var(--fl-color-stone)] bg-[var(--fl-color-white)] p-6"
    >
      <h3 className={`${typeClass.l1} text-[color:var(--fl-color-ink-black)]`}>
        {heading}
      </h3>
      <label
        htmlFor="fl-sample-field"
        className={`${typeClass.l2} mt-4 block text-[color:var(--fl-color-ink-black)]`}
      >
        {label}
      </label>
      <input
        id="fl-sample-field"
        type="text"
        placeholder={placeholder}
        aria-invalid={errorText ? true : undefined}
        className={`mt-2 w-full rounded-[var(--fl-radius-md)] border bg-[var(--fl-color-white)] px-3 py-2 text-[color:var(--fl-color-ink-black)] focus:outline-none focus:ring-2 focus:ring-[var(--fl-color-door)] ${
          errorText
            ? "border-[color:var(--fl-color-rust)]"
            : "border-[color:var(--fl-color-stone)]"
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
          className="rounded-[var(--fl-radius-md)] bg-[var(--fl-color-ink-black)] px-5 py-2 font-bold text-[color:var(--fl-color-white)]"
        >
          {buttonLabel}
        </button>
        <button
          type="button"
          className="rounded-[var(--fl-radius-md)] border border-[color:var(--fl-color-slate)] bg-[var(--fl-color-white)] px-5 py-2 font-bold text-[color:var(--fl-color-slate)]"
        >
          Not now
        </button>
      </div>
    </form>
  );
}
