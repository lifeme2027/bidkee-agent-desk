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

// ---- P0-2: new isolated DEMO fixtures (missing field / unparseable date / checkCode shape) ----

/** Inputs the page pre-fills when a fixture is loaded (script.js loadDemoFixture). */
function pagePrefilledInputs(parsed) {
  const opts = {};
  if (parsed?.checkCode) opts.checkCode = String(parsed.checkCode);
  if (parsed?.email?.hint) opts.email = String(parsed.email.hint);
  // phone is never pre-filled by the page.
  return opts;
}

const ISOLATED_CASES = [
  {
    id: "demo-ticket-missing-field",
    reason: 'Required field "device" is missing or empty.',
  },
  {
    id: "demo-ticket-unparseable-date",
    reason: "validFrom is not a parseable date.",
  },
  {
    id: "demo-ticket-checkcode-mismatch",
    reason: "checkCode should look like a hex digest (32–128 hex chars) in this demo.",
  },
];

for (const { id, reason } of ISOLATED_CASES) {
  test(`P0-2 ${id}: FAIL with exactly one blocking reason (as checked directly)`, () => {
    const result = verifyTicketJson(fixtureText(id), { email: "demo.holder@example.com" });
    assert.equal(result.ok, false);
    assert.deepEqual(blocking(result), [reason]);
    assert.ok(result.reasons.includes(OFFLINE_DEMO_NOTE), result.reasons.join("; "));
  });

  test(`P0-2 ${id}: FAIL with exactly one blocking reason (with inputs the page pre-fills on load)`, () => {
    const text = fixtureText(id);
    const result = verifyTicketJson(text, pagePrefilledInputs(JSON.parse(text)));
    assert.equal(result.ok, false);
    assert.deepEqual(blocking(result), [reason]);
    assert.ok(result.reasons.includes(OFFLINE_DEMO_NOTE), result.reasons.join("; "));
  });
}

test("P0-2 demo-ticket-missing-field: only the device field differs from the valid DEMO fixture", () => {
  const valid = JSON.parse(fixtureText("demo-ticket-valid"));
  const missing = JSON.parse(fixtureText("demo-ticket-missing-field"));
  const changed = Object.keys({ ...valid, ...missing }).filter(
    (k) => JSON.stringify(valid[k]) !== JSON.stringify(missing[k]),
  );
  assert.deepEqual(changed.sort(), ["_label", "device"]);
  assert.equal(missing.device, "");
});

test("P0-2 demo-ticket-unparseable-date: only validFrom differs from the valid DEMO fixture", () => {
  const valid = JSON.parse(fixtureText("demo-ticket-valid"));
  const dated = JSON.parse(fixtureText("demo-ticket-unparseable-date"));
  const changed = Object.keys({ ...valid, ...dated }).filter(
    (k) => JSON.stringify(valid[k]) !== JSON.stringify(dated[k]),
  );
  assert.deepEqual(changed.sort(), ["_label", "validFrom"]);
  assert.ok(Number.isNaN(Date.parse(dated.validFrom)));
});

test("P0-2 demo-ticket-checkcode-mismatch: only checkCode differs, and a different entered checkCode adds the entered-mismatch reason", () => {
  const valid = JSON.parse(fixtureText("demo-ticket-valid"));
  const cc = JSON.parse(fixtureText("demo-ticket-checkcode-mismatch"));
  const changed = Object.keys({ ...valid, ...cc }).filter(
    (k) => JSON.stringify(valid[k]) !== JSON.stringify(cc[k]),
  );
  assert.deepEqual(changed.sort(), ["_label", "checkCode"]);
  assert.doesNotMatch(cc.checkCode, /^[a-fA-F0-9]{32,128}$/);

  const entered = verifyTicketJson(fixtureText("demo-ticket-valid"), {
    email: "demo.holder@example.com",
    checkCode: cc.checkCode,
  });
  assert.equal(entered.ok, false);
  assert.deepEqual(blocking(entered), ["Entered checkCode does not match the ticket checkCode."]);
});

test("P0-2 existing fixtures are kept in the catalog (valid, mismatch)", () => {
  for (const id of ["demo-ticket-valid", "demo-ticket-mismatch"]) {
    assert.ok(fixtureIds().includes(id), id);
  }
});

test("P0-2 every catalog fixture is synthetic: _demo true, DEMO label, example.com email, 555-01xx phone", () => {
  for (const meta of DESK_FACTS.fixtures) {
    const parsed = JSON.parse(readFileSync(join(site, meta.file), "utf8"));
    assert.equal(parsed._demo, true, meta.id);
    assert.match(String(parsed._label || ""), /DEMO/, meta.id);
    assert.match(meta.summary, /DEMO/, `${meta.id} catalog summary`);
    if (parsed.email?.hint) assert.match(parsed.email.hint, /@example\.com$/i, `${meta.id} email hint`);
    if (parsed.phone?.hint) assert.match(parsed.phone.hint, /^\+1555010\d{4}$/, `${meta.id} phone hint`);
  }
});

test("P0-2 index.html has one load button per catalog fixture", () => {
  const html = readFileSync(join(site, "index.html"), "utf8");
  const buttons = [...html.matchAll(/data-load-fixture="([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(buttons, [...fixtureIds()].sort());
});
