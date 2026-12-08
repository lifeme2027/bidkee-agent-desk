import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { verifyTicketJson, DESK_FACTS, fixtureIds } from "../desk-data.js";

const root = dirname(fileURLToPath(import.meta.url));
const site = join(root, "..");

test("manifest and network JSON parse", () => {
  JSON.parse(readFileSync(join(site, "agent-manifest.json"), "utf8"));
  JSON.parse(readFileSync(join(site, "bidkee_agent_desk.network.json"), "utf8"));
  JSON.parse(readFileSync(join(site, "links.json"), "utf8"));
});

test("valid DEMO fixture passes with matching email", () => {
  const text = readFileSync(join(site, "fixtures/demo-ticket-valid.json"), "utf8");
  const result = verifyTicketJson(text, { email: "demo.holder@example.com" });
  assert.equal(result.ok, true, result.reasons.join("; "));
});

test("mismatch DEMO fixture fails", () => {
  const text = readFileSync(join(site, "fixtures/demo-ticket-mismatch.json"), "utf8");
  const result = verifyTicketJson(text, { email: "demo.holder@example.com", phone: "+15550100001" });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.length > 1);
});

test("fixture ids match catalog", () => {
  assert.deepEqual(fixtureIds(), DESK_FACTS.fixtures.map((f) => f.id));
});
