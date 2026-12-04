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

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function termRegex(term) {
  return new RegExp(`\\b${escapeRegExp(term)}\\b`, "i");
}

function walk(dir) {
  const files = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else if (/\.(mjs|js|ts|tsx|md|json)$/.test(name)) files.push(path);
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
export function scanStan(stanDir) {
  const root = resolve(stanDir);
  const coreDir = join(root, "core");
  const hits = [];
  for (const file of walk(root)) {
    const inCore = file === coreDir || file.startsWith(`${coreDir}/`);
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((text, index) => {
      for (const term of BANNED_TERMS) {
        if (termRegex(term).test(text)) {
          hits.push({ file: relative(root, file), line: index + 1, kind: "banned-name" });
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
  return hits;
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
