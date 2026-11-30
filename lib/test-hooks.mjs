// Test-only ESM resolve hook (Fix 7, 2026-11-30).
//
// Node's ESM loader (which `node --test` uses, with type stripping)
// requires full file paths in relative imports — it does not resolve
// "./mailer" to "./mailer.ts". The older lib modules (newsletter.ts,
// mailer.ts, purchaseDelivery.ts, …) import each other extensionless,
// which Next.js/webpack resolves fine but node --test does not. The
// newer testable modules (ladder.ts, flagship.ts) use explicit ".ts"
// extensions and need no hook.
//
// This hook resolves an extensionless relative import by trying
// .ts, then .tsx, then .js, in that order. It is loaded by
// lib/test-hooks-register.mjs via `node --test --import …` (see the
// "test" script in package.json). It runs for tests only — no
// production code imports it, and the Next.js build is unaffected.

import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const EXTENSIONS = [".ts", ".tsx", ".js", ".mjs"];

export async function resolve(specifier, context, nextResolve) {
  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    context.parentURL
  ) {
    try {
      return await nextResolve(specifier, context);
    } catch (err) {
      if (err.code !== "ERR_MODULE_NOT_FOUND") throw err;
      const parentPath = fileURLToPath(context.parentURL);
      const base = path.resolve(path.dirname(parentPath), specifier);
      for (const ext of EXTENSIONS) {
        const candidate = base + ext;
        if (existsSync(candidate)) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
      throw err;
    }
  }
  return nextResolve(specifier, context);
}
