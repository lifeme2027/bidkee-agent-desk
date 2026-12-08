// P0-3 / P0-6: the 4 page tools registered by site-actions.js must match
// agent-manifest.json actions.agentTools, expose input schemas, and report results
// honestly (no invented success). Runs in Node without a DOM: script.js only touches
// the DOM inside bind(), which is guarded by `typeof window !== "undefined"`.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { registerActions } from "../site-actions.js";
import { App } from "../script.js";
import { verifyTicketJson, OFFLINE_DEMO_NOTE } from "../desk-data.js";

const site = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(site, "agent-manifest.json"), "utf8"));
const fixtureText = (id) => readFileSync(join(site, "fixtures", `${id}.json`), "utf8");

function collectTools() {
  const tools = [];
  registerActions({ register: (action) => tools.push(action) });
  return tools;
}

const tools = collectTools();
const byName = Object.fromEntries(tools.map((t) => [t.name, t]));

function resetPage() {
  const page = App.page;
  page.ticketText = "";
  page.email = "";
  page.phone = "";
  page.checkCode = "";
  page.lastResult = null;
  page.loadedFixture = null;
}

test("registered tool names equal manifest actions.agentTools (same 4 tools)", () => {
  const registered = tools.map((t) => t.name).sort();
  const declared = [...manifest.actions.agentTools].sort();
  assert.equal(registered.length, 4);
  assert.deepEqual(registered, declared);
  assert.deepEqual(declared, [
    "clear_verification",
    "get_desk_state",
    "load_demo_fixture",
    "verify_ticket_local",
  ]);
});

test("every registered tool has name, description, effect and an object inputSchema", () => {
  for (const tool of tools) {
    assert.equal(typeof tool.name, "string");
    assert.ok(tool.description && tool.description.length > 0, `${tool.name} description`);
    assert.ok(["read", "write"].includes(tool.effect), `${tool.name} effect`);
    assert.equal(tool.inputSchema?.type, "object", `${tool.name} inputSchema.type`);
    assert.equal(typeof tool.inputSchema.properties, "object", `${tool.name} inputSchema.properties`);
    assert.equal(typeof tool.execute, "function", `${tool.name} execute`);
  }
  assert.equal(byName.get_desk_state.effect, "read");
});

test("tool input schemas expose the expected parameters", () => {
  assert.deepEqual(Object.keys(byName.load_demo_fixture.inputSchema.properties), ["fixtureId"]);
  assert.deepEqual(byName.load_demo_fixture.inputSchema.required, ["fixtureId"]);
  assert.deepEqual(Object.keys(byName.verify_ticket_local.inputSchema.properties), [
    "ticketJson",
    "email",
    "phone",
    "checkCode",
  ]);
  assert.deepEqual(Object.keys(byName.clear_verification.inputSchema.properties), ["clearTicket"]);
});

test("load_demo_fixture fixtureId enum equals the fixture catalog", async () => {
  const { fixtureIds } = await import("../desk-data.js");
  assert.deepEqual(byName.load_demo_fixture.inputSchema.properties.fixtureId.enum, fixtureIds());
});

test("verify_ticket_local tool: valid DEMO fixture -> ok true, same as direct check", async () => {
  resetPage();
  const text = fixtureText("demo-ticket-valid");
  const viaTool = await byName.verify_ticket_local.execute({ ticketJson: text, email: "demo.holder@example.com" });
  const direct = verifyTicketJson(text, { email: "demo.holder@example.com" });
  assert.equal(viaTool.ok, true, viaTool.reasons.join("; "));
  assert.equal(viaTool.ok, direct.ok);
  assert.deepEqual(viaTool.reasons, direct.reasons);
  assert.equal(viaTool.mode, "offline-demo-structure-check");
});

test("verify_ticket_local tool: mismatch DEMO fixture -> ok false with reasons, same as direct check", async () => {
  resetPage();
  const text = fixtureText("demo-ticket-mismatch");
  const opts = { email: "demo.holder@example.com", phone: "+15550100001" };
  const viaTool = await byName.verify_ticket_local.execute({ ticketJson: text, ...opts });
  const direct = verifyTicketJson(text, opts);
  assert.equal(viaTool.ok, false);
  assert.equal(viaTool.ok, direct.ok);
  assert.deepEqual(viaTool.reasons, direct.reasons);
  assert.ok(viaTool.reasons.filter((r) => !r.startsWith("Note:")).length > 1);
});

test("verify_ticket_local tool: nothing loaded -> refused (ok false)", async () => {
  resetPage();
  const result = await byName.verify_ticket_local.execute({});
  assert.equal(result.ok, false);
  assert.match(result.reasons[0], /Paste ticket JSON or load a DEMO fixture/);
});

test("verify_ticket_local page: empty / whitespace-only ticket refusal carries the offline DEMO note (P0-1)", () => {
  for (const ticketJson of ["", "   \n\t"]) {
    resetPage();
    const result = App.page.verifyTicketLocal({ ticketJson });
    assert.equal(result.ok, false);
    assert.equal(result.reasons[0], "Paste ticket JSON or load a DEMO fixture first.");
    assert.ok(result.reasons.includes(OFFLINE_DEMO_NOTE), result.reasons.join("; "));
    assert.ok(App.page.lastResult.reasons.includes(OFFLINE_DEMO_NOTE));
  }
});

test("verify_ticket_local tool: nothing loaded -> refusal carries the offline DEMO note (P0-1)", async () => {
  resetPage();
  const result = await byName.verify_ticket_local.execute({});
  assert.equal(result.ok, false);
  assert.match(result.reasons[0], /Paste ticket JSON or load a DEMO fixture/);
  assert.ok(result.reasons.includes(OFFLINE_DEMO_NOTE), result.reasons.join("; "));
});

test("get_desk_state reports last verification truthfully", async () => {
  resetPage();
  await byName.verify_ticket_local.execute({
    ticketJson: fixtureText("demo-ticket-mismatch"),
    email: "demo.holder@example.com",
  });
  const state = await byName.get_desk_state.execute({});
  assert.equal(state.lastVerification.ok, false);
  assert.equal(state.hasTicketText, true);
});

test("clear_verification resets ticket, contacts and last result in page state", async () => {
  resetPage();
  await byName.verify_ticket_local.execute({
    ticketJson: fixtureText("demo-ticket-valid"),
    email: "demo.holder@example.com",
    phone: "+15550100001",
    checkCode: "abc",
  });
  const cleared = await byName.clear_verification.execute({});
  assert.equal(cleared.ok, true);
  const state = await byName.get_desk_state.execute({});
  assert.equal(state.hasTicketText, false);
  assert.equal(state.loadedFixture, null);
  assert.equal(state.lastVerification, null);
  assert.deepEqual(state.contact, { emailEntered: false, phoneEntered: false, checkCodeEntered: false });
});

test("clear_verification with clearTicket false keeps ticket text but clears result", async () => {
  resetPage();
  await byName.verify_ticket_local.execute({
    ticketJson: fixtureText("demo-ticket-valid"),
    email: "demo.holder@example.com",
  });
  await byName.clear_verification.execute({ clearTicket: false });
  const state = await byName.get_desk_state.execute({});
  assert.equal(state.hasTicketText, true);
  assert.equal(state.lastVerification, null);
});

test("load_demo_fixture with unknown fixtureId is refused", async () => {
  resetPage();
  const result = await byName.load_demo_fixture.execute({ fixtureId: "no-such-fixture" });
  assert.equal(result.ok, false);
  assert.equal(result.field, "fixtureId");
});

test("load_demo_fixture loads a catalog fixture when fetch serves the file (fetch stubbed)", async (t) => {
  resetPage();
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async (url) => {
    const href = String(url);
    const id = href.split("/").pop().replace(/\.json$/, "");
    try {
      return new Response(fixtureText(id), { status: 200 });
    } catch {
      return new Response("not found", { status: 404 });
    }
  };
  const loaded = await byName.load_demo_fixture.execute({ fixtureId: "demo-ticket-valid" });
  assert.equal(loaded.ok, true, loaded.reason);
  assert.equal(loaded.fixtureId, "demo-ticket-valid");
  const state = await byName.get_desk_state.execute({});
  assert.equal(state.loadedFixture, "demo-ticket-valid");
  assert.equal(state.hasTicketText, true);
  const verified = await byName.verify_ticket_local.execute({});
  assert.equal(verified.ok, true, verified.reasons.join("; "));
});

// ---- P0-2: every catalog fixture loads through the load_demo_fixture tool and verifies honestly ----

const P0_2_EXPECTED = {
  "demo-ticket-valid": { ok: true, blocking: [] },
  "demo-ticket-mismatch": { ok: false, minBlocking: 2 },
  "demo-ticket-missing-field": { ok: false, blocking: ['Required field "device" is missing or empty.'] },
  "demo-ticket-unparseable-date": { ok: false, blocking: ["validFrom is not a parseable date."] },
  "demo-ticket-checkcode-mismatch": {
    ok: false,
    blocking: ["checkCode should look like a hex digest (32–128 hex chars) in this demo."],
  },
};

test("P0-2 every catalog fixture has an expected outcome listed in this test", async () => {
  const { fixtureIds } = await import("../desk-data.js");
  assert.deepEqual([...fixtureIds()].sort(), Object.keys(P0_2_EXPECTED).sort());
});

for (const id of Object.keys(P0_2_EXPECTED)) {
  test(`P0-2 load_demo_fixture tool loads ${id}; verify_ticket_local then reports the same ok/reasons as the direct check`, async (t) => {
    resetPage();
    const originalFetch = globalThis.fetch;
    t.after(() => {
      globalThis.fetch = originalFetch;
    });
    globalThis.fetch = async (url) => {
      const fetchedId = String(url).split("/").pop().replace(/\.json$/, "");
      try {
        return new Response(fixtureText(fetchedId), { status: 200 });
      } catch {
        return new Response("not found", { status: 404 });
      }
    };
    const loaded = await byName.load_demo_fixture.execute({ fixtureId: id });
    assert.equal(loaded.ok, true, loaded.reason);
    assert.equal(loaded.fixtureId, id);

    const viaTool = await byName.verify_ticket_local.execute({});
    const page = App.page;
    const direct = verifyTicketJson(page.ticketText, {
      email: page.email,
      phone: page.phone,
      checkCode: page.checkCode,
    });
    assert.equal(viaTool.ok, direct.ok);
    assert.deepEqual(viaTool.reasons, direct.reasons);

    const expected = P0_2_EXPECTED[id];
    assert.equal(viaTool.ok, expected.ok, viaTool.reasons.join("; "));
    const blockingReasons = viaTool.reasons.filter((r) => !r.startsWith("Note:"));
    if (expected.blocking) assert.deepEqual(blockingReasons, expected.blocking);
    if (expected.minBlocking) assert.ok(blockingReasons.length >= expected.minBlocking);
    assert.ok(viaTool.reasons.includes(OFFLINE_DEMO_NOTE), viaTool.reasons.join("; "));
    assert.equal(viaTool.mode, "offline-demo-structure-check");
  });
}
