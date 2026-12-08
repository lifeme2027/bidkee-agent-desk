#!/usr/bin/env node
// Unified test entry point (`npm test`).
//
// Why not `node --test tests/`? On Node 22/24 that directory form fails with
// "Cannot find module '.../tests'". Shell glob expansion of `tests/**/*.mjs` is not
// portable either (dash does not expand **). This runner enumerates tests/**/*.mjs
// itself with node:fs and passes the explicit file list to `node --test`, so it
// behaves the same on Node 22 and Node 24 and on any npm script shell.
//
// It fails if no test files are found (so an empty run can never look green).

import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TESTS_DIR = path.join(ROOT, "tests");

function collect(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) collect(abs, out);
    else if (name.endsWith(".mjs")) out.push(abs);
  }
  return out;
}

const files = collect(TESTS_DIR).map((f) => path.relative(ROOT, f));
if (files.length === 0) {
  console.error("run-tests: no tests/**/*.mjs files found");
  process.exit(1);
}

console.log(`run-tests: node ${process.version}; ${files.length} test file(s): ${files.join(", ")}`);
const result = spawnSync(process.execPath, ["--test", ...files, ...process.argv.slice(2)], {
  cwd: ROOT,
  stdio: "inherit",
});
process.exit(result.status ?? 1);
