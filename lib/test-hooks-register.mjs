// Test-only loader registration (Fix 7, 2026-11-30). Loaded by
// `node --test --import ./lib/test-hooks-register.mjs` (see the
// "test" script in package.json); registers the resolve hook in
// lib/test-hooks.mjs so node --test can load the older lib modules
// whose relative imports omit the file extension. Tests only —
// no production code imports this file.

import { register } from "node:module";

register("./test-hooks.mjs", import.meta.url);
