// Stan scan: banned source names everywhere under stan/, plus
// core purity under stan/core/.
//
// Banned names from the source material never appear in code,
// comments, routes, schema, env names, or UI copy. Core additionally
// contains no business names, products, prices, or avatar rules:
// if a rule needs a business noun to state it, it belongs in the
// profile. Scan terms are assembled from fragments so this file
// itself stays clean under its own scan.
//
// Usage: node stan/scripts/scan.mjs [stanDir]
// Exit code 1 with one line per hit when the scan fails.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const joinParts = (...parts) => parts.join("");

// Source-material names banned across all of stan/.
export const BANNED_TERMS = Object.freeze([
  joinParts("hor", "mozi"),
  joinParts("al", "ex"),
  joinParts("gym ", "launch"),
  joinParts("acquisition", ".com"),
  joinParts("100", "m offers"),
  joinParts("100", "m leads"),
  joinParts("100", "m money"),
]);

// Business nouns banned from stan/core/ only; they belong in profile.
export const CORE_PURITY_TERMS = Object.freeze([
  joinParts("fl best ", "trainer"),
  joinParts("flag", "ship"),
  joinParts("mik", "ayla"),
  joinParts("gav", "in"),
  joinParts("independent for ", "life"),
  joinParts("side ", "plan"),
  joinParts("star", "ter"),
]);

// Price and avatar-rule patterns banned from stan/core/.
export const CORE_PURITY_PATTERNS = Object.freeze([
  { label: "currency amount", regex: /\$\s?\d/ },
  { label: "avatar age rule", regex: /over[-\s]?50/i },
]);

// Business-specific funnel metric ids belong in profile config,
// never in Core. Terms are derived from the profile metric
// definitions at scan time, with separator variants, and checked
// across all of core/ except framework definitions (where a
// framework name may legitimately contain a funnel word).
function profileMetricTerms(root) {
  const ids = [];
  for (const rel of [["profile", "profile-1.mjs"], ["tests", "fixtures", "profile-2.mjs"]]) {
    let text = "";
    try {
      text = readFileSync(join(root, ...rel), "utf8");
    } catch {
      continue;
    }
    const section = text.split("metric_definitions:")[1]?.split("metric_overrides:")[0] ?? "";
    ids.push(...[...section.matchAll(/id:\s*["'`]([a-z0-9-]+)["'`]/g)].map((m) => m[1]));
  }
  const terms = new Set();
  for (const id of ids) {
    terms.add(id);
    terms.add(id.replaceAll("-", "_"));
    terms.add(id.replaceAll("-", " "));
    terms.add(id.replace(/-rate$/, ""));
    terms.add(id.replace(/-rate$/, "").replaceAll("-", "_"));
    terms.add(id.replace(/-rate$/, "").replaceAll("-", " "));
    const camel = (value) => value.split("-").filter(Boolean).map((part, i) => i === 0 ? part : part[0].toUpperCase() + part.slice(1)).join("");
    terms.add(camel(id).toLowerCase());
    terms.add(camel(id.replace(/-rate$/, "")).toLowerCase());
  }
  return [...terms];
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function termRegex(term) {
  const flexible = escapeRegExp(term).replaceAll(" ", "[\\s_-]*");
  return new RegExp(`(?<![a-z])${flexible}(?:e?s)?(?![a-z])`, "i");
}

function walk(dir) {
  const files = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else files.push(path);
  }
  return files;
}

/**
 * Scan a stan/ directory. Returns hits as {file, line, kind} where
 * kind is "banned-name" or "core-purity". The matched term itself is
 * never reported, so scan output stays clean too.
 * @param {string} stanDir
 * @returns {Array<{file:string, line:number, kind:string}>}
 */
const compactText = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "");
function compactHit(text, terms) {
  const compact = compactText(text);
  return terms.some((term) => compact.includes(compactText(term)));
}

export function scanStan(stanDir) {
  const root = resolve(stanDir);
  const coreDir = join(root, "core");
  const metricTerms = profileMetricTerms(root);
  const hits = [];
  for (const file of walk(root)) {
    const inCore = file === coreDir || file.startsWith(`${coreDir}/`);
    const content = readFileSync(file, "utf8");
    const lines = content.split("\n");
    // Concatenated or split names inside string literals on one
    // line, or a split template literal.
    const literalTexts = [];
    for (const seq of content.matchAll(/(?:"[^"\\]*"|'[^'\\]*'|`[^`\\]*`)(?:\s*\+\s*(?:"[^"\\]*"|'[^'\\]*'|`[^`\\]*`))+/g)) {
      const parts = [...seq[0].matchAll(/"([^"\\]*)"|'([^'\\]*)'|`([^`\\]*)`/g)]
        .map((match) => match[1] ?? match[2] ?? match[3] ?? "");
      if (parts.every((part) => part.length <= 16)) literalTexts.push(parts.join(""));
    }
    for (const match of content.matchAll(/"([^"\\]{1,30})"|'([^'\\]{1,30})'/g)) {
      const text = match[1] ?? match[2] ?? "";
      if (!text.includes(" ")) literalTexts.push(text);
    }
    for (const match of content.matchAll(/`([^`]*\n[^`]*)`/g)) {
      if (match[1].trim().length <= 30 && !match[1].trim().includes(" ")) {
        literalTexts.push(match[1]);
      }
    }
    if (literalTexts.some((text) => compactHit(text, BANNED_TERMS))) {
      hits.push({ file: relative(root, file), line: 1, kind: "banned-name" });
    }
    if (inCore && literalTexts.some((text) => compactHit(text, CORE_PURITY_TERMS))) {
      hits.push({ file: relative(root, file), line: 1, kind: "core-purity" });
    }
    if (inCore && relative(root, file) !== "core/frameworks.mjs" &&
        literalTexts.some((text) => compactHit(text, metricTerms))) {
      hits.push({ file: relative(root, file), line: 1, kind: "core-purity:profile-metric" });
    }
    // Filename itself must stay clean.
    const relPath = relative(root, file);
    if (BANNED_TERMS.some((term) => termRegex(term).test(relPath)) || compactHit(relPath, BANNED_TERMS)) {
      hits.push({ file: relPath, line: 1, kind: "banned-name" });
    }
    if (inCore && (CORE_PURITY_TERMS.some((term) => termRegex(term).test(relPath)) || compactHit(relPath, CORE_PURITY_TERMS) || compactHit(relPath, metricTerms))) {
      hits.push({ file: relPath, line: 1, kind: "core-purity" });
    }
    lines.forEach((text, index) => {
      for (const term of BANNED_TERMS) {
        if (termRegex(term).test(text)) {
          hits.push({ file: relative(root, file), line: index + 1, kind: "banned-name" });
        }
      }
      if (inCore && relative(root, file) !== "core/frameworks.mjs") {
        for (const term of metricTerms) {
          if (text.toLowerCase().includes(term) || compactText(text).includes(compactText(term))) {
            hits.push({ file: relative(root, file), line: index + 1, kind: "core-purity:profile-metric" });
          }
        }
      }
      if (inCore) {
        for (const term of CORE_PURITY_TERMS) {
          if (termRegex(term).test(text)) {
            hits.push({ file: relative(root, file), line: index + 1, kind: "core-purity" });
          }
        }
        for (const pattern of CORE_PURITY_PATTERNS) {
          if (pattern.regex.test(text)) {
            hits.push({ file: relative(root, file), line: index + 1, kind: `core-purity:${pattern.label}` });
          }
        }
      }
    });
  }
  const seen = new Set();
  return hits.filter((hit) => {
    const key = `${hit.file}:${hit.line}:${hit.kind}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const stanDir = process.argv[2] ?? fileURLToPath(new URL("..", import.meta.url));
  const hits = scanStan(stanDir);
  if (hits.length > 0) {
    for (const hit of hits) console.error(`${hit.file}:${hit.line} ${hit.kind}`);
    console.error(`stan scan FAILED: ${hits.length} hit(s)`);
    process.exit(1);
  }
  console.log("stan scan passed: no banned names, core is pure");
}
