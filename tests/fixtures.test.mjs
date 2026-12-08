// P0-2 / P0-6: DEMO fixtures — valid PASS, mismatch FAIL, directory == catalog, _demo: true.
// These are offline DEMO structure/contact checks only; nothing here verifies signatures.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { verifyTicketJson, verifyTicketObject, DESK_FACTS, fixtureIds } from "../desk-data.js";

const site = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixtureText = (id) => readFileSync(join(site, "fixtures", `${id}.json`), "utf8");
const blocking = (result) => result.reasons.filter((r) => !r.startsWith("Note:"));

test("valid DEMO fixture passes with matching email (offline DEMO check)", () => {
  const result = verifyTicketJson(fixtureText("demo-ticket-valid"), { email: "demo.holder@example.com" });
  assert.equal(result.ok, true, result.reasons.join("; "));
  assert.deepEqual(blocking(result), []);
});

test("mismatch DEMO fixture fails with more than one blocking reason", () => {
  const result = verifyTicketJson(fixtureText("demo-ticket-mismatch"), {
    email: "demo.holder@example.com",
    phone: "+15550100001",
  });
  assert.equal(result.ok, false);
  assert.ok(blocking(result).length > 1, `blocking reasons: ${blocking(result).length}`);
});

test("invalid JSON returns ok false with a parse error reason", () => {
  const result = verifyTicketJson("{not json", {});
  assert.equal(result.ok, false);
  assert.match(result.reasons[0], /parse error/i);
});

const OFFLINE_DEMO_NOTE =
  "Note: this offline DEMO check does not verify signatures, extension commits, or revocation.";

test("invalid JSON result carries the same offline DEMO note as PASS/FAIL results (P0-1)", () => {
  const invalid = verifyTicketJson("{not json", {});
  assert.equal(invalid.ok, false);
  assert.match(invalid.reasons[0], /parse error/i);
  assert.ok(invalid.reasons.includes(OFFLINE_DEMO_NOTE), invalid.reasons.join("; "));

  const pass = verifyTicketJson(fixtureText("demo-ticket-valid"), { email: "demo.holder@example.com" });
  assert.equal(pass.ok, true, pass.reasons.join("; "));
  assert.ok(pass.reasons.includes(OFFLINE_DEMO_NOTE), pass.reasons.join("; "));

  const fail = verifyTicketJson(fixtureText("demo-ticket-mismatch"), {
    email: "demo.holder@example.com",
    phone: "+15550100001",
  });
  assert.equal(fail.ok, false);
  assert.ok(fail.reasons.includes(OFFLINE_DEMO_NOTE), fail.reasons.join("; "));
});

test("valid JSON that is not an object carries the same offline DEMO note (P0-1)", () => {
  for (const text of ["[]", "null", "42", '"str"', "true", '[{"_demo":true}]']) {
    const result = verifyTicketJson(text, {});
    assert.equal(result.ok, false, text);
    assert.equal(result.reasons[0], "Ticket is not a JSON object.", text);
    assert.ok(result.reasons.includes(OFFLINE_DEMO_NOTE), `${text}: ${result.reasons.join("; ")}`);
    assert.equal(result.reasons.filter((r) => r === OFFLINE_DEMO_NOTE).length, 1, text);
  }
  for (const value of [undefined, null, [], "x", 7]) {
    const result = verifyTicketObject(value, {});
    assert.equal(result.ok, false);
    assert.ok(result.reasons.includes(OFFLINE_DEMO_NOTE), String(value));
  }
});

test("fixtureIds() matches DESK_FACTS.fixtures", () => {
  assert.deepEqual(fixtureIds(), DESK_FACTS.fixtures.map((f) => f.id));
});

test("fixtures/ directory matches the catalog exactly", () => {
  const onDisk = readdirSync(join(site, "fixtures"))
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""))
    .sort();
  const catalog = DESK_FACTS.fixtures.map((f) => f.id).sort();
  assert.deepEqual(onDisk, catalog);
  for (const f of DESK_FACTS.fixtures) {
    assert.equal(f.file, `fixtures/${f.id}.json`, `catalog file path for ${f.id}`);
  }
});

for (const meta of DESK_FACTS.fixtures) {
  test(`fixture ${meta.id} is parseable, labelled _demo: true and DEMO`, () => {
    const parsed = JSON.parse(readFileSync(join(site, meta.file), "utf8"));
    assert.equal(parsed._demo, true);
    assert.match(String(parsed._label || ""), /DEMO/);
  });
}
