// P0-8: forbidden-item scan must report 0 findings (API keys / tokens / private keys /
// mnemonic assignments, and composehk / lifeme2026 used as push remotes).
// The scanner itself is scripts/scan-forbidden.mjs (run directly with `npm run scan:forbidden`).
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { scan } from "../scripts/scan-forbidden.mjs";

const site = join(dirname(fileURLToPath(import.meta.url)), "..");

test("P0-8 forbidden-item scan: 0 findings", () => {
  const result = scan();
  const summary = result.findings.map((f) => `${f.file}:${f.line} [${f.rule}] ${f.match}`).join("\n");
  assert.equal(result.findings.length, 0, `forbidden findings:\n${summary}`);
  assert.ok(result.scanned > 0, "scanner must scan at least one file");
});

test("P0-8 scanner CLI exits 0 and prints PASS", () => {
  const run = spawnSync(process.execPath, [join(site, "scripts", "scan-forbidden.mjs")], {
    cwd: site,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /RESULT: 0 findings — PASS/);
});

test("P0-8 local git remote does not point to a banned account", () => {
  const result = scan();
  for (const remote of result.remotes) {
    assert.doesNotMatch(remote, /composehk|lifeme2026/i, remote);
  }
});
