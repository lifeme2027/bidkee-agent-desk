// P0-6: public JSON artifacts must parse.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const site = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (rel) => JSON.parse(readFileSync(join(site, rel), "utf8"));

const REQUIRED_ARTIFACTS = [
  "agent-manifest.json",
  "bidkee_agent_desk.network.json",
  "links.json",
  "agent-mcp.json",
];

const OPTIONAL_ARTIFACTS = [
  ".well-known/nsdeploy.json",
  ".well-known/nsdeploy-agent.json",
  "bridge/agent-manifest.json",
];

for (const rel of REQUIRED_ARTIFACTS) {
  test(`JSON artifact parses: ${rel}`, () => {
    const value = readJson(rel);
    assert.equal(typeof value, "object");
    assert.notEqual(value, null);
  });
}

for (const rel of OPTIONAL_ARTIFACTS) {
  test(`JSON artifact parses (discovery/bridge): ${rel}`, () => {
    const value = readJson(rel);
    assert.equal(typeof value, "object");
    assert.notEqual(value, null);
  });
}

test("agent-manifest names the network file and actions module that exist", () => {
  const manifest = readJson("agent-manifest.json");
  const network = manifest.networks?.[0];
  assert.equal(network?.name, "bidkee_agent_desk");
  assert.doesNotThrow(() => readJson(network.hocon.replace(/^\.\//, "")));
  assert.doesNotThrow(() => readFileSync(join(site, manifest.actions.module.replace(/^\.\//, ""))));
});

test("agent-mcp.json agrees with agent-manifest.json agent_mcp block", () => {
  const manifest = readJson("agent-manifest.json");
  const mcp = readJson("agent-mcp.json");
  for (const key of ["protocol", "network", "front_man", "available"]) {
    assert.deepEqual(mcp[key], manifest.agent_mcp[key], `agent_mcp.${key}`);
  }
});
