// Generate the thin Stan registry for one profile.
//
// Default sources of truth: stan/core/frameworks.mjs (definitions,
// fixed order) and stan/profile/profile-1.mjs (per-framework state).
// The output, stan/generated/registry.json, is generated and
// committed so reviewers can see it; nobody edits it by hand.
//
// Another profile can use the same generator shape by passing a
// profile module and output inside stan/:
//
//   node stan/scripts/generate-registry.mjs \
//     --profile-module tests/fixtures/profile-2.mjs \
//     --export-name PROFILE_2_FIXTURE \
//     --output generated/registry-profile-2.json
//
// Paths are deliberately confined to stan/: profile modules are
// trusted in-repo config (importing one runs its top-level code),
// and output never writes outside the generated folder.
// Tests fail if the committed Profile 1 output differs from a fresh
// generation, so a stale registry cannot pass silently.

import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { FRAMEWORKS } from "../core/frameworks.mjs";
import { generateRegistry, serializeRegistry } from "../core/registry.mjs";
import { validateProfile } from "../core/profile-schema.mjs";

const STAN_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function confinedPath(stanDir, relativePath, requiredPrefixes, label) {
  if (typeof relativePath !== "string" || relativePath.length === 0) {
    throw new Error(`${label} must be a non-empty relative path`);
  }
  const root = realpathSync(resolve(stanDir));
  const prefixes = Array.isArray(requiredPrefixes) ? requiredPrefixes : [requiredPrefixes];
  const path = resolve(root, relativePath);
  const lexicalOk = prefixes.some((prefix) => {
    const requiredRoot = resolve(root, prefix);
    return path.startsWith(`${requiredRoot}${sep}`);
  });
  if (!lexicalOk) {
    throw new Error(`${label} must stay inside stan/${prefixes.join("/ or stan/")}/`);
  }
  // Symlinks cannot escape confinement: check the real path of the
  // target when it exists, otherwise its nearest existing parent.
  let existing = path;
  while (!existsSync(existing)) existing = dirname(existing);
  const realExisting = realpathSync(existing);
  const realOk = prefixes.some((prefix) => {
    const requiredRoot = resolve(root, prefix);
    return (
      realExisting === requiredRoot ||
      realExisting.startsWith(`${requiredRoot}${sep}`)
    );
  });
  if (!realOk) throw new Error(`${label} must stay inside stan/ after resolving symlinks`);
  return path;
}

export function resolveRegistryPaths({
  stanDir = STAN_DIR,
  profileModule = "profile/profile-1.mjs",
  output = "generated/registry.json",
} = {}) {
  if (!profileModule.endsWith(".mjs")) {
    throw new Error("profile module must be an .mjs file");
  }
  if (!output.endsWith(".json")) {
    throw new Error("registry output must be a .json file");
  }
  return {
    profileModulePath: confinedPath(
      stanDir,
      profileModule,
      ["profile", "tests/fixtures"],
      "profile module",
    ),
    outputPath: confinedPath(stanDir, output, "generated", "registry output"),
  };
}

export function parseRegistryArgs(argv) {
  const options = {};
  const names = {
    "--profile-module": "profileModule",
    "--export-name": "exportName",
    "--output": "output",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (!(flag in names)) throw new Error(`unknown argument: ${flag}`);
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`${flag} requires a value`);
    if (names[flag] in options) throw new Error(`duplicate argument: ${flag}`);
    options[names[flag]] = value;
    index += 1;
  }
  return options;
}

export async function loadRegistryProfile({
  stanDir = STAN_DIR,
  profileModule = "profile/profile-1.mjs",
  exportName = "PROFILE_1",
} = {}) {
  const { profileModulePath } = resolveRegistryPaths({ stanDir, profileModule });
  const module = await import(pathToFileURL(profileModulePath).href);
  if (!(exportName in module)) throw new Error(`profile export not found: ${exportName}`);
  const profile = module[exportName];
  if (!profile) throw new Error(`profile export is empty: ${exportName}`);
  const problems = validateProfile(profile);
  if (problems.length > 0) {
    throw new Error(`profile validation FAILED:\n${problems.join("\n")}`);
  }
  return profile;
}

export async function generateRegistryFile(options = {}) {
  // Validate every path before importing profile code.
  const { outputPath } = resolveRegistryPaths(options);
  const profile = await loadRegistryProfile(options);
  const entries = generateRegistry(FRAMEWORKS, profile);
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, serializeRegistry(entries));
  return { entries, outputPath, profile };
}

const isMain =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const options = parseRegistryArgs(process.argv.slice(2));
    const { entries, outputPath } = await generateRegistryFile(options);
    console.log(`wrote ${entries.length} registry entries to ${outputPath}`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
