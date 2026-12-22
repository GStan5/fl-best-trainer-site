// S-NG2 — generate lib/guides/registry.ts from the registry of
// record. Usage: node scripts/generate-guide-registry.mjs [--check]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateRegistrySource } from "../lib/guides/generate.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "lib/guides/registry.ts");
const source = await generateRegistrySource();
if (process.argv.includes("--check")) {
  const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : "";
  if (current !== source) {
    console.error("lib/guides/registry.ts is out of date — regenerate it.");
    process.exit(1);
  }
  console.log("registry.ts is current.");
} else {
  fs.writeFileSync(target, source);
  console.log(`wrote ${target}`);
}
