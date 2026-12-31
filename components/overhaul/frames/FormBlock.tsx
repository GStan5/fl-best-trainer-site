"use client";

import { useState } from "react";
import { typeClass } from "../../../lib/overhaul/tokens";

// FormBlock frame — the standard form shape, and (team page-review
// Plan A, steps 1–3, built 2026-12-31) a WORKING form: it carries its
// designed states and real delivery, everywhere the element appears.
//
// - TPR-F11: the email field is type="email" (her phone shows the
//   email keyboard; the field means what it says).
// - TPR-F1: the states are designed, in the system's own words — an
//   empty or malformed field shows its error AT the field; a failed
//   send shows the send error and keeps her words in place; a sent
//   form is replaced by the confirmation state, with the guide hers
//   to save on the spot. Delivery is the business's live guide route
//   (POST /api/guide-signup — the same route the live /guide and
//   /start forms use; the route requires a first name, so the form
//   asks for one, like the live form does). The route answers with
//   the download path; the confirmation links to exactly that.
// - TPR-F2: "Not now" dismisses the form — one behaviour, everywhere.
//   A host band may take the dismissal too (onDismiss), so the whole
//   band goes, as the words promise.
//
// Usage standard: White fields, Ink-Black words; focus ring Door (the
// only colour that means "touch me"); error text and border Rust, with
// the fix written in words beside it. One primary button per screen:
// Ink-Black fill, White words. Secondary: White fill, Slate border,
// Slate words. Look Bible: LB-07 — the form panel is square-cornered;
// buttons and fields use at most the 4px control radius. LB-08
// (FLQ-01) — borders are Line hairlines. LB-25 — the primary button
// is >= 56px tall; every control meets the 44px floor.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FALLBACK_DOWNLOAD = "/downloads/independent-for-life-guide.pdf";

export interface FormBlockCopy {
  heading: string;
  /** Email field label. */
  label: string;
  placeholder: string;
  buttonLabel: string;
  sendingLabel: string;
  /** The designed error for an empty email field. Also the gallery's
   *  error-state proof: passed as initialError it renders the state
   *  on first paint, exactly as a real empty submit leaves it. */
  errorText: string;
  nameLabel: string;
  namePlaceholder: string;
  nameErrorText: string;
  invalidEmailText: string;
  sendErrorText: string;
  successHeading: string;
  /** Confirmation body; "{email}" is replaced with the address she
   *  typed, so the confirmation names where the guide went. */
  successBody: string;
  downloadLabel: string;
}

export default function FormBlock({
  copy,
  errorText,
  fieldId = "fl-sample-field",
  onDismiss,
  quietDismiss = false,
}: {
  copy: FormBlockCopy;
  /** Seed the email error state (the gallery's state proof). */
  errorText?: string;
  /** Unique per instance — a page may show the form in two states. */
  fieldId?: string;
  /** The host band's dismissal hook (TPR-F2: the band goes too). */
  onDismiss?: () => void;
  /** Home Plan A (Part 2b Gate 4 — equal-weight exits): the refusal
   *  renders QUIET — a plain text control on its own row under the
   *  primary door, no fill, no border, never drawn at equal weight
   *  beside the door it refuses. The behaviour is unchanged
   *  (TPR-F2: it still dismisses the form). */
  quietDismiss?: boolean;
}) {
  const [dismissed, setDismissed] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [emailError, setEmailError] = useState<string | undefined>(errorText);
  const [sendError, setSendError] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [downloadUrl, setDownloadUrl] = useState(FALLBACK_DOWNLOAD);

  if (dismissed) return null;

  const nameId = `${fieldId}-name`;
  const nameErrorId = `${fieldId}-name-error`;
  const emailErrorId = `${fieldId}-email-error`;
  const sendErrorId = `${fieldId}-send-error`;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (status === "sending") return;
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const nextNameError = trimmedName ? undefined : copy.nameErrorText;
    const nextEmailError = !trimmedEmail
      ? copy.errorText
      : EMAIL_RE.test(trimmedEmail)
        ? undefined
        : copy.invalidEmailText;
    setNameError(nextNameError);
    setEmailError(nextEmailError);
    setSendError(undefined);
    if (nextNameError || nextEmailError) return;
    setStatus("sending");
    try {
      const res = await fetch("/api/guide-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: trimmedName,
          email: trimmedEmail,
          source: "guide",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error("guide-signup refused");
      if (typeof data?.downloadUrl === "string" && data.downloadUrl) {
        setDownloadUrl(data.downloadUrl);
      }
      setStatus("sent");
    } catch {
      setStatus("idle");
      setSendError(copy.sendErrorText);
    }
  }

  function dismiss() {
    setDismissed(true);
    onDismiss?.();
  }

  const fieldClass = (hasError: boolean) =>
    `mt-2 min-h-[44px] w-full rounded-[var(--fl-radius-sm)] border bg-[var(--fl-color-white)] px-3 py-2 text-[color:var(--fl-color-ink-black)] focus:outline-none focus:ring-2 focus:ring-[var(--fl-color-door)] ${
      hasError
        ? "border-[color:var(--fl-color-rust)]"
        : "border-[color:var(--fl-color-line)]"
    }`;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-[var(--fl-radius-none)] border border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] p-6"
    >
      {status === "sent" ? (
        <div>
          <h3 className={`${typeClass.l1} text-[color:var(--fl-color-ink-black)]`}>
            {copy.successHeading}
          </h3>
          <p className={`${typeClass.l3} mt-3 text-[color:var(--fl-color-ink-black)]`}>
            {copy.successBody.replace("{email}", email.trim())}
          </p>
          <a
            href={downloadUrl}
            className="mt-5 inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)]"
          >
            {copy.downloadLabel}
          </a>
        </div>
      ) : (
        <>
          <h3 className={`${typeClass.l1} text-[color:var(--fl-color-ink-black)]`}>
            {copy.heading}
          </h3>
          <label
            htmlFor={nameId}
            className={`${typeClass.l2} mt-4 block text-[color:var(--fl-color-ink-black)]`}
          >
            {copy.nameLabel}
          </label>
          <input
            id={nameId}
            type="text"
            autoComplete="given-name"
            placeholder={copy.namePlaceholder}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError(undefined);
            }}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? nameErrorId : undefined}
            className={fieldClass(!!nameError)}
          />
          {nameError ? (
            <p id={nameErrorId} role="alert" className="mt-2 font-bold text-[color:var(--fl-color-rust)]">
              {nameError}
            </p>
          ) : null}
          <label
            htmlFor={fieldId}
            className={`${typeClass.l2} mt-4 block text-[color:var(--fl-color-ink-black)]`}
          >
            {copy.label}
          </label>
          <input
            id={fieldId}
            type="email"
            autoComplete="email"
            placeholder={copy.placeholder}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailError) setEmailError(undefined);
            }}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? emailErrorId : undefined}
            className={fieldClass(!!emailError)}
          />
          {emailError ? (
            <p id={emailErrorId} role="alert" className="mt-2 font-bold text-[color:var(--fl-color-rust)]">
              {emailError}
            </p>
          ) : null}
          {sendError ? (
            <p id={sendErrorId} role="alert" className="mt-3 font-bold text-[color:var(--fl-color-rust)]">
              {sendError}
            </p>
          ) : null}
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={status === "sending"}
              className="inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)] disabled:opacity-60"
            >
              {status === "sending" ? copy.sendingLabel : copy.buttonLabel}
            </button>
            {quietDismiss ? null : (
              <button
                type="button"
                onClick={dismiss}
                className="inline-flex min-h-[48px] items-center rounded-[var(--fl-radius-sm)] border border-[color:var(--fl-color-slate)] bg-[var(--fl-color-white)] px-5 font-bold text-[color:var(--fl-color-slate)]"
              >
                Not now
              </button>
            )}
          </div>
          {quietDismiss ? (
            <div className="mt-2">
              <button
                type="button"
                onClick={dismiss}
                className="inline-flex min-h-[44px] items-center px-1 font-bold text-[color:var(--fl-color-slate)] underline"
              >
                Not now
              </button>
            </div>
          ) : null}
        </>
      )}
    </form>
  );
}
