// Generate the thin Stan registry for Profile 1.
//
// Sources of truth: stan/core/frameworks.mjs (definitions, fixed
// order) and stan/profile/profile-1.mjs (per-framework state).
// The output, stan/generated/registry.json, is generated and
// committed so reviewers can see it; nobody edits it by hand.
// Regenerate after any source change:
//
//   node stan/scripts/generate-registry.mjs
//
// Tests fail if the committed output differs from a fresh
// generation, so a stale registry cannot pass silently.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { FRAMEWORKS } from "../core/frameworks.mjs";
import { generateRegistry, serializeRegistry } from "../core/registry.mjs";
import { validateProfile } from "../core/profile-schema.mjs";
import { PROFILE_1 } from "../profile/profile-1.mjs";

const problems = validateProfile(PROFILE_1);
if (problems.length > 0) {
  console.error(`profile validation FAILED:\n${problems.join("\n")}`);
  process.exit(1);
}

const entries = generateRegistry(FRAMEWORKS, PROFILE_1);
const outPath = resolve(dirname(fileURLToPath(import.meta.url)), "../generated/registry.json");
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, serializeRegistry(entries));
console.log(`wrote ${entries.length} registry entries to stan/generated/registry.json`);
