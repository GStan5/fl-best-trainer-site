// S9 — the store-wide sensitive-data scan (spec §5.5, §7
// criterion 19).
//
// The instance store must never hold a card number, a bank detail,
// or a provider credential — the provider holds payment
// instruments; the instance holds provider REFERENCES only. This
// scan is the proof, run three ways:
//
//   - scanPurchaseStore(store) — walks everything the store
//     interface can load (the registry + the guarantee book) as
//     parsed values: object KEYS are checked for sensitive field
//     names, string VALUES for card numbers (Luhn-verified, so a
//     timestamp or an id cannot false-positive), provider
//     credential shapes, and IBANs.
//   - scanInstanceDir(root, businessId) — the same walk over the
//     FilePurchaseStore's actual on-disk bytes (snapshot + the
//     append-only logs), so the proof covers what is persisted,
//     not only what the interface returns.
//   - scanValue / scanText — the pure detectors both passes share.
//
// A clean scan returns an empty findings list. Anything found is
// returned as a named finding with its location — the scan never
// edits, redacts, or repairs; it reports (the close's discipline:
// resolution is a recorded event, not a silent fix).

import * as fs from "node:fs";
import * as path from "node:path";
import type { PurchaseStore } from "./store";

export type SensitiveDataKind = "card_number" | "provider_credential" | "bank_detail" | "sensitive_field";

export interface SensitiveDataFinding {
  kind: SensitiveDataKind;
  location: string; // where in the store the value sits
  detail: string; // what matched, with the value itself masked
}

// ——— Detectors ———

const mask = (s: string): string =>
  s.length <= 4 ? "••••" : `${s.slice(0, 2)}••••${s.slice(-2)}`;

function luhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = digits.charCodeAt(i) - 48;
    if (d < 0 || d > 9) return false;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return digits.length >= 13 && sum % 10 === 0;
}

const CREDENTIAL_PATTERNS: { re: RegExp; name: string }[] = [
  { re: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{8,}/g, name: "provider secret key" },
  { re: /\bwhsec_[A-Za-z0-9]{8,}/g, name: "provider webhook signing secret" },
];

const IBAN_PATTERN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?\d{1,3})?\b/g;

// Field NAMES that must never appear in the store at all: their
// presence means someone persisted an instrument or a credential,
// whatever the value looks like.
const SENSITIVE_KEY_PARTS = [
  "card_number", "cardnumber", "cvv", "cvc", "routing_number",
  "bank_account", "iban", "secret_key", "webhook_secret",
  "api_key", "private_key",
];

/** Scan one string value for card numbers, credentials, IBANs. */
export function scanText(location: string, text: string): SensitiveDataFinding[] {
  const findings: SensitiveDataFinding[] = [];
  // Card numbers: digit runs (spaces/dashes allowed) of plausible
  // length that pass Luhn — the checksum is what separates a card
  // number from a timestamp, a phone number, or an id.
  const candidates = text.match(/(?:\d[ -]?){12,18}\d/g) ?? [];
  for (const candidate of candidates) {
    const digits = candidate.replace(/\D/g, "");
    if (digits.length >= 13 && digits.length <= 19 && luhnValid(digits)) {
      findings.push({
        kind: "card_number", location,
        detail: `a Luhn-valid ${digits.length}-digit number (${mask(digits)}) — a card number must never be stored`,
      });
    }
  }
  for (const { re, name } of CREDENTIAL_PATTERNS) {
    for (const m of text.matchAll(re)) {
      findings.push({
        kind: "provider_credential", location,
        detail: `a ${name} (${mask(m[0])}) — provider credentials live in the environment, never in the store`,
      });
    }
  }
  for (const m of text.matchAll(IBAN_PATTERN)) {
    // IBANs carry their own mod-97 check digits in the first four
    // characters; require the shape AND a plausible length so an
    // uppercase code cannot false-positive.
    const compact = m[0].replace(/ /g, "");
    if (compact.length >= 15 && compact.length <= 34) {
      findings.push({
        kind: "bank_detail", location,
        detail: `an IBAN-shaped value (${mask(compact)}) — bank details are the provider's to hold, not the instance's`,
      });
    }
  }
  return findings;
}

/** Walk a parsed JSON-shaped value: keys for sensitive field
 *  names, string values through scanText. Numbers and booleans are
 *  never scanned — a card number is stored as a string or not at
 *  all, and scanning numbers would flag timestamps. */
export function scanValue(location: string, value: unknown): SensitiveDataFinding[] {
  const findings: SensitiveDataFinding[] = [];
  if (typeof value === "string") {
    findings.push(...scanText(location, value));
  } else if (Array.isArray(value)) {
    value.forEach((item, i) => findings.push(...scanValue(`${location}[${i}]`, item)));
  } else if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      const lowered = key.toLowerCase();
      const hit = SENSITIVE_KEY_PARTS.find((part) => lowered.includes(part));
      if (hit) {
        findings.push({
          kind: "sensitive_field", location: `${location}.${key}`,
          detail: `a field named "${key}" (matches "${hit}") — the store holds provider references only, never instruments or credentials`,
        });
      }
      findings.push(...scanValue(`${location}.${key}`, child));
    }
  }
  return findings;
}

/** Scan everything a PurchaseStore can load. */
export function scanPurchaseStore(store: PurchaseStore): SensitiveDataFinding[] {
  return [
    ...scanValue("registry", store.loadRegistry()),
    ...scanValue("guarantee_book", store.loadGuaranteeBook()),
  ];
}

const STORE_FILES = ["snapshot.json", "events.jsonl", "credits.jsonl", "meta.json"];

/**
 * Scan the FilePurchaseStore's on-disk bytes for one instance:
 * every persisted file, parsed (JSONL line by line) and walked.
 * A file that does not parse is scanned as raw text for credential
 * shapes — an unparseable store file is itself worth surfacing,
 * and the raw pass keeps credentials detectable inside it.
 */
export function scanInstanceDir(rootDir: string, businessId: string): SensitiveDataFinding[] {
  const dir = path.join(rootDir, businessId);
  const findings: SensitiveDataFinding[] = [];
  for (const name of STORE_FILES) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) continue;
    const raw = fs.readFileSync(file, "utf8");
    if (name.endsWith(".jsonl")) {
      raw.split("\n").forEach((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        try {
          findings.push(...scanValue(`${name}:${i + 1}`, JSON.parse(trimmed)));
        } catch {
          findings.push(...scanText(`${name}:${i + 1} (unparsed)`, trimmed));
        }
      });
    } else {
      try {
        findings.push(...scanValue(name, JSON.parse(raw)));
      } catch {
        findings.push(...scanText(`${name} (unparsed)`, raw));
      }
    }
  }
  return findings;
}
