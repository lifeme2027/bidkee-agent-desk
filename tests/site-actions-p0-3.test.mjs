// P0-3 website_* page tools, strengthened:
//  - the 4 registered tools pass the runtime's own ActionRegistry / schema checks, and their
//    parameter schemas have the expected types, limits and enum (all 5 DEMO fixtures);
//  - with a zero-dependency DOM stub built from index.html, the panel buttons and the
//    website_* tools share one page state: verify_ticket_local ok/reasons equal what the
//    panel renders, and clear_verification clears the visible form and result;
//  - load_demo_fixture fetches fixtures over real HTTP from scripts/serve.mjs;
//  - tool results never include the visitor's BYOK settings;
//  - the HOCON instructions name every catalog fixture and grounding_rules is unchanged.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative, sep } from "node:path";
import { registerActions } from "../site-actions.js";
import { App } from "../script.js";
import { fixtureIds, OFFLINE_DEMO_NOTE } from "../desk-data.js";
import { ActionRegistry, checkSchema, validateData } from "../runtime/actions.js";
import { createDocumentFromHtml } from "./helpers/mini-dom.js";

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

const PAGE_ELEMENTS = ["ticketEl", "emailEl", "phoneEl", "checkCodeEl", "resultEl", "statusEl"];

function resetPageState() {
  const page = App.page;
  page.ticketText = "";
  page.email = "";
  page.phone = "";
  page.checkCode = "";
  page.lastResult = null;
  page.loadedFixture = null;
  page.fixtureCache.clear();
}

/** Bind the page object to a fresh DOM stub parsed from index.html; restore on test end. */
async function bindDom(t) {
  const saved = Object.fromEntries(PAGE_ELEMENTS.map((k) => [k, App.page[k]]));
  const hadDocument = Object.hasOwn(globalThis, "document");
  const savedDocument = globalThis.document;
  const document = createDocumentFromHtml(join(site, "index.html"));
  globalThis.document = document;
  resetPageState();
  App.page.bind();
  t.after(() => {
    for (const k of PAGE_ELEMENTS) App.page[k] = saved[k];
    if (hadDocument) globalThis.document = savedDocument;
    else delete globalThis.document;
    resetPageState();
  });
  const q = (selector) => document.querySelector(selector);
  return {
    document,
    ticket: q("#ticket-json"),
    email: q("#contact-email"),
    phone: q("#contact-phone"),
    checkCode: q("#check-code"),
    result: q("#verify-result"),
    status: q("#verify-status"),
    verifyButton: q("#btn-verify"),
    clearButton: q("#btn-clear"),
    fixtureButton: (id) =>
      document.querySelectorAll("[data-load-fixture]").find((b) => b.getAttribute("data-load-fixture") === id),
  };
}

/** Start scripts/serve.mjs on a free port; returns its base URL. */
async function startServer(t) {
  const child = spawn(process.execPath, [join(site, "scripts", "serve.mjs"), "--port", "0", "--host", "127.0.0.1"], {
    cwd: site,
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => child.kill());
  const base = await new Promise((resolve, reject) => {
    let out = "";
    const timer = setTimeout(() => reject(new Error(`serve.mjs did not start: ${out}`)), 10000);
    child.stdout.on("data", (chunk) => {
      out += chunk;
      const m = out.match(/Open (http:\/\/127\.0\.0\.1:\d+\/)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`serve.mjs exited ${code}: ${out}`));
    });
  });
  return base;
}

/**
 * In Node, import.meta.url of script.js is a file: URL, and Node's fetch cannot read file:
 * URLs. Browsers load script.js over HTTP(S). This wrapper maps file: URLs under the repo
 * to the local scripts/serve.mjs HTTP server, so load_demo_fixture goes through real HTTP.
 */
function routeFileFetchToHttp(t, base) {
  const original = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (input, init) => {
    const url = input instanceof URL ? input : new URL(String(input));
    if (url.protocol === "file:") {
      const rel = relative(site, fileURLToPath(url)).split(sep).join("/");
      const httpUrl = new URL(rel, base).href;
      const response = await original(httpUrl, init);
      requests.push({ url: httpUrl, status: response.status, type: response.headers.get("content-type") });
      return response;
    }
    const response = await original(input, init);
    requests.push({ url: url.href, status: response.status, type: response.headers.get("content-type") });
    return response;
  };
  t.after(() => {
    globalThis.fetch = original;
  });
  return requests;
}

// ---------------------------------------------------------------- schemas

test("P0-3 runtime ActionRegistry accepts all 4 tools; registered names equal manifest actions.agentTools", () => {
  const registry = new ActionRegistry();
  const scope = { base: "http://127.0.0.1/", network: "bidkee_agent_desk" };
  const registered = [];
  registerActions({
    register: (action) => {
      registered.push(action.name);
      return registry.register(scope, action);
    },
  });
  const catalog = registry.catalog(scope);
  assert.equal(catalog.length, 4);
  assert.deepEqual(catalog.map((c) => c.name).sort(), [...manifest.actions.agentTools].sort());
  assert.deepEqual(registered.sort(), [...manifest.actions.agentTools].sort());
  for (const entry of catalog) {
    assert.doesNotThrow(() => checkSchema(entry.inputSchema), `${entry.name} schema`);
    assert.equal(entry.inputSchema.additionalProperties, false, `${entry.name} rejects extra arguments`);
  }
});

test("P0-3 parameter schemas: types, limits, required and enum match the tool contract", async () => {
  const s = Object.fromEntries(tools.map((t) => [t.name, t.inputSchema]));

  assert.deepEqual(s.get_desk_state, { type: "object", properties: {}, additionalProperties: false });

  const load = s.load_demo_fixture;
  assert.deepEqual(load.required, ["fixtureId"]);
  assert.deepEqual(Object.keys(load.properties), ["fixtureId"]);
  assert.equal(load.properties.fixtureId.type, "string");
  const ids = fixtureIds();
  assert.equal(ids.length, 5, "catalog has 5 DEMO fixtures");
  assert.deepEqual(load.properties.fixtureId.enum, ids);

  const verify = s.verify_ticket_local;
  assert.equal(verify.required, undefined);
  assert.deepEqual(
    Object.fromEntries(Object.entries(verify.properties).map(([k, v]) => [k, [v.type, v.maxLength]])),
    {
      ticketJson: ["string", 200000],
      email: ["string", 200],
      phone: ["string", 40],
      checkCode: ["string", 200],
    },
  );

  const clear = s.clear_verification;
  assert.equal(clear.required, undefined);
  assert.deepEqual(Object.keys(clear.properties), ["clearTicket"]);
  assert.equal(clear.properties.clearTicket.type, "boolean");
});

test("P0-3 runtime argument validation: enum accepts all 5 fixture ids, rejects unknown, missing and extra arguments", () => {
  const load = byName.load_demo_fixture.inputSchema;
  for (const id of fixtureIds()) {
    assert.doesNotThrow(() => validateData(load, { fixtureId: id }), id);
  }
  assert.throws(() => validateData(load, { fixtureId: "demo-ticket-unknown" }));
  assert.throws(() => validateData(load, {}));
  assert.throws(() => validateData(load, { fixtureId: "demo-ticket-valid", extra: 1 }));

  const verify = byName.verify_ticket_local.inputSchema;
  assert.doesNotThrow(() => validateData(verify, {}));
  assert.doesNotThrow(() => validateData(verify, { ticketJson: "{}", email: "a@example.com", phone: "+1", checkCode: "x" }));
  assert.throws(() => validateData(verify, { email: 5 }));
  assert.throws(() => validateData(verify, { apiKey: "x" }));

  const clear = byName.clear_verification.inputSchema;
  assert.doesNotThrow(() => validateData(clear, { clearTicket: false }));
  assert.throws(() => validateData(clear, { clearTicket: "no" }));
  assert.doesNotThrow(() => validateData(byName.get_desk_state.inputSchema, {}));
  assert.throws(() => validateData(byName.get_desk_state.inputSchema, { ticketJson: "{}" }));
});

// ------------------------------------------------- panel vs tool (DOM stub)

for (const id of ["demo-ticket-valid", "demo-ticket-mismatch"]) {
  test(`P0-3 DOM: verify_ticket_local tool ok/reasons equal the panel (Verify locally button) for ${id}`, async (t) => {
    const dom = await bindDom(t);
    const base = await startServer(t);
    routeFileFetchToHttp(t, base);

    // Panel path: visitor clicks the Load button, then the Verify locally button.
    await dom.fixtureButton(id).click();
    assert.equal(dom.ticket.value, fixtureText(id), "panel textarea shows the fixture");
    await dom.verifyButton.click();
    const panel = App.page.lastResult;
    const panelBadge = dom.result.innerHTML.includes("PASS (local DEMO)")
      ? true
      : dom.result.innerHTML.includes("FAIL (local DEMO)")
        ? false
        : null;
    assert.equal(panelBadge, panel.ok, "panel badge matches panel result");
    assert.equal(dom.result.dataset.ok, String(panel.ok));

    // Tool path on a fresh page: load via website_load_demo_fixture, then website_verify_ticket_local.
    await byName.clear_verification.execute({});
    const loaded = await byName.load_demo_fixture.execute({ fixtureId: id });
    assert.equal(loaded.ok, true, loaded.reason);
    const viaTool = await byName.verify_ticket_local.execute({});

    assert.equal(viaTool.ok, panel.ok);
    assert.deepEqual(viaTool.reasons, panel.reasons);
    assert.ok(viaTool.reasons.includes(OFFLINE_DEMO_NOTE));
    // The tool result is what the panel now renders.
    const toolBadge = dom.result.innerHTML.includes("PASS (local DEMO)");
    assert.equal(toolBadge, viaTool.ok);
    assert.equal(dom.result.dataset.ok, String(viaTool.ok));
    for (const reason of viaTool.reasons) {
      assert.ok(dom.result.innerHTML.includes(escapeForHtml(reason)), `panel lists reason: ${reason}`);
    }
    if (id === "demo-ticket-valid") assert.equal(viaTool.ok, true, viaTool.reasons.join("; "));
    else {
      assert.equal(viaTool.ok, false);
      assert.ok(viaTool.reasons.filter((r) => !r.startsWith("Note:")).length > 1);
    }
  });
}

function escapeForHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

test("P0-3 DOM: clear_verification tool clears the visible ticket, contact fields and result", async (t) => {
  const dom = await bindDom(t);
  const base = await startServer(t);
  routeFileFetchToHttp(t, base);

  await byName.load_demo_fixture.execute({ fixtureId: "demo-ticket-valid" });
  dom.phone.value = "+15550100001"; // visitor typed a phone into the form
  await byName.verify_ticket_local.execute({});
  assert.ok(dom.ticket.value.length > 0);
  assert.ok(dom.result.innerHTML.includes("(local DEMO)"));

  const cleared = await byName.clear_verification.execute({});
  assert.equal(cleared.ok, true);
  assert.equal(cleared.cleared, true);
  assert.equal(dom.ticket.value, "");
  assert.equal(dom.email.value, "");
  assert.equal(dom.phone.value, "");
  assert.equal(dom.checkCode.value, "");
  assert.ok(dom.result.innerHTML.includes("No verification run yet."), dom.result.innerHTML);
  assert.ok(!dom.result.innerHTML.includes("PASS (local DEMO)"));
  assert.ok(!dom.result.innerHTML.includes("FAIL (local DEMO)"));
  assert.equal(dom.result.dataset.ok, "");
  assert.equal(dom.status.textContent, "Cleared verification state.");

  const state = await byName.get_desk_state.execute({});
  assert.equal(state.hasTicketText, false);
  assert.equal(state.loadedFixture, null);
  assert.equal(state.lastVerification, null);
  assert.deepEqual(state.contact, { emailEntered: false, phoneEntered: false, checkCodeEntered: false });
});

test("P0-3 DOM: clear_verification clearTicket:false keeps visible ticket/contact text, clears only the result", async (t) => {
  const dom = await bindDom(t);
  const base = await startServer(t);
  routeFileFetchToHttp(t, base);

  await byName.load_demo_fixture.execute({ fixtureId: "demo-ticket-mismatch" });
  await byName.verify_ticket_local.execute({});
  const ticketBefore = dom.ticket.value;
  const emailBefore = dom.email.value;
  assert.ok(ticketBefore.length > 0);

  await byName.clear_verification.execute({ clearTicket: false });
  assert.equal(dom.ticket.value, ticketBefore);
  assert.equal(dom.email.value, emailBefore);
  assert.ok(dom.result.innerHTML.includes("No verification run yet."));
  assert.equal(dom.result.dataset.ok, "");
});

test("P0-3 DOM: panel Clear button and clear_verification tool leave the same visible state", async (t) => {
  const dom = await bindDom(t);
  const base = await startServer(t);
  routeFileFetchToHttp(t, base);
  const visible = () => ({
    ticket: dom.ticket.value,
    email: dom.email.value,
    phone: dom.phone.value,
    checkCode: dom.checkCode.value,
    result: dom.result.innerHTML,
    resultOk: dom.result.dataset.ok,
    status: dom.status.textContent,
  });

  await byName.load_demo_fixture.execute({ fixtureId: "demo-ticket-valid" });
  await dom.verifyButton.click();
  await dom.clearButton.click();
  const afterButton = visible();

  await byName.load_demo_fixture.execute({ fixtureId: "demo-ticket-valid" });
  await byName.verify_ticket_local.execute({});
  await byName.clear_verification.execute({});
  assert.deepEqual(visible(), afterButton);
});

// ------------------------------------------------------ real HTTP fixture load

test("P0-3 HTTP: load_demo_fixture tool loads all 5 fixtures over real HTTP from scripts/serve.mjs", async (t) => {
  resetPageState();
  t.after(resetPageState);
  const base = await startServer(t);
  const requests = routeFileFetchToHttp(t, base);

  for (const id of fixtureIds()) {
    App.page.fixtureCache.clear();
    const loaded = await byName.load_demo_fixture.execute({ fixtureId: id });
    assert.equal(loaded.ok, true, `${id}: ${loaded.reason}`);
    assert.equal(loaded.fixtureId, id);
    assert.equal(App.page.ticketText, fixtureText(id), `${id}: loaded text equals the fixture file`);
    const req = requests.at(-1);
    assert.equal(req.url, `${base}fixtures/${id}.json`);
    assert.equal(req.status, 200);
    assert.match(req.type, /application\/json/);
  }
  assert.equal(requests.length, 5);
});

test("P0-3 HTTP: load_demo_fixture reports ok false (not success) when the fixture cannot be fetched over HTTP", async (t) => {
  resetPageState();
  t.after(resetPageState);
  const base = await startServer(t);
  const requests = routeFileFetchToHttp(t, base);

  // Missing file on the real server -> 404 -> ok false.
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const missing = new URL(url.pathname.replace(/[^/]+$/, "no-such-file.json"), url);
    return realFetch(missing, init);
  };
  const notFound = await byName.load_demo_fixture.execute({ fixtureId: "demo-ticket-valid" });
  assert.equal(notFound.ok, false);
  assert.match(notFound.reason, /Could not load fixture \(404\)/);
  assert.equal(requests.at(-1).status, 404);
  assert.equal(App.page.loadedFixture, null);

  // Server unreachable -> network error -> ok false.
  globalThis.fetch = async () => {
    throw new TypeError("fetch failed");
  };
  const unreachable = await byName.load_demo_fixture.execute({ fixtureId: "demo-ticket-mismatch" });
  assert.equal(unreachable.ok, false);
  assert.match(unreachable.reason, /Fixture load failed/);
  assert.equal(App.page.loadedFixture, null);
});

// ------------------------------------------------------ visitor key is never returned

test("P0-3 tool results never include the visitor's BYOK settings", async (t) => {
  resetPageState();
  const hadStorage = Object.hasOwn(globalThis, "localStorage");
  const savedStorage = globalThis.localStorage;
  const marker = "visitor-byok-marker-p03-not-a-real-key";
  const store = new Map([["nsweb-byok-profiles-v1", JSON.stringify({ apiKey: marker })]]);
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  t.after(() => {
    if (hadStorage) globalThis.localStorage = savedStorage;
    else delete globalThis.localStorage;
    resetPageState();
  });
  const base = await startServer(t);
  routeFileFetchToHttp(t, base);

  const results = [];
  results.push(await byName.get_desk_state.execute({}));
  results.push(await byName.load_demo_fixture.execute({ fixtureId: "demo-ticket-valid" }));
  results.push(await byName.verify_ticket_local.execute({}));
  results.push(await byName.get_desk_state.execute({}));
  results.push(await byName.clear_verification.execute({}));
  results.push(await byName.get_desk_state.execute({}));
  for (const result of results) {
    const text = JSON.stringify(result);
    assert.ok(!text.includes(marker), "BYOK marker leaked");
    assert.doesNotMatch(text, /api[_-]?key|byok/i);
  }
});

// ------------------------------------------------------ HOCON fixture list / grounding_rules

const GROUNDING_RULES_SHA256_BASELINE = "117c93b21eb07ca5c6a544260979a95244ce2e9857378efda0fb5b00ebdbd0e4";

function groundingRules(hoconText) {
  const m = hoconText.match(/"grounding_rules":\s*"""([\s\S]*?)"""/);
  assert.ok(m, "grounding_rules block found");
  return m[1];
}

test("P0-3 HOCON grounding_rules block is unchanged from baseline 7849d97", () => {
  const hocon = readFileSync(join(site, "bidkee_agent_desk.hocon"), "utf8");
  const sha = createHash("sha256").update(groundingRules(hocon)).digest("hex");
  assert.equal(sha, GROUNDING_RULES_SHA256_BASELINE);
  const network = JSON.parse(readFileSync(join(site, "bidkee_agent_desk.network.json"), "utf8"));
  const published = network.commondefs.replacement_strings.grounding_rules;
  assert.equal(createHash("sha256").update(published).digest("hex"), GROUNDING_RULES_SHA256_BASELINE);
});

test("P0-3 HOCON instructions and published network name every catalog fixture (all 5)", () => {
  const hocon = readFileSync(join(site, "bidkee_agent_desk.hocon"), "utf8");
  const network = JSON.parse(readFileSync(join(site, "bidkee_agent_desk.network.json"), "utf8"));
  const publishedInstructions = network.tools[0].instructions;
  for (const id of fixtureIds()) {
    assert.ok(hocon.includes(id), `hocon names ${id}`);
    assert.ok(publishedInstructions.includes(id), `network.json instructions name ${id}`);
  }
  assert.match(hocon, /website_load_demo_fixture with a fixtureId from the fixtures listed by website_get_desk_state/);
});
