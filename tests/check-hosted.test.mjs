// M2 P0-4: read-only hosting check (scripts/check-hosted.mjs) against local servers.
// No network access beyond 127.0.0.1.

import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WORKER_CSP, publicPathsFromManifest, runChecks } from "../scripts/check-hosted.mjs";

const site = join(dirname(fileURLToPath(import.meta.url)), "..");
const WORKER_CSP_EXACT = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";

async function startServe(t) {
  const child = spawn(process.execPath, [join(site, "scripts", "serve.mjs"), "--port", "0", "--host", "127.0.0.1"], {
    cwd: site,
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => child.kill());
  return new Promise((resolve, reject) => {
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
}

/**
 * A fake "static host" with no custom headers (like a host that cannot set CORS/CSP),
 * serving a few real repo files. Records every request method to prove read-only use.
 */
async function startPlainHost(t, { mount = "/", workerCsp = null, cors = null } = {}) {
  const files = {
    "/": ["index.html", "text/html; charset=utf-8"],
    "/index.html": ["index.html", "text/html; charset=utf-8"],
    "/agent-manifest.json": ["agent-manifest.json", "application/json"],
    "/links.json": ["links.json", "application/json"],
    "/agent-mcp.json": ["agent-mcp.json", "application/json"],
    "/bidkee_agent_desk.network.json": ["bidkee_agent_desk.network.json", "application/json"],
    "/.well-known/nsdeploy.json": [".well-known/nsdeploy.json", "application/json"],
    "/.well-known/nsdeploy-agent.json": [".well-known/nsdeploy-agent.json", "application/json"],
    "/runtime/index.js": ["runtime/index.js", "text/javascript"],
    "/runtime/sandbox-worker.js": ["runtime/sandbox-worker.js", "text/javascript"],
  };
  const methods = [];
  const server = http.createServer(async (req, res) => {
    methods.push(req.method);
    const pathname = new URL(req.url, "http://localhost").pathname;
    if (!pathname.startsWith(mount)) {
      res.writeHead(404).end();
      return;
    }
    const rel = `/${pathname.slice(mount.length)}`;
    const entry = files[rel];
    if (!entry) {
      res.writeHead(404).end("Not found");
      return;
    }
    const headers = { "Content-Type": entry[1] };
    if (cors && rel.endsWith(".json")) headers["Access-Control-Allow-Origin"] = cors;
    if (workerCsp && rel === "/runtime/sandbox-worker.js") headers["Content-Security-Policy"] = workerCsp;
    const body = await readFile(join(site, entry[0]));
    res.writeHead(200, headers).end(req.method === "HEAD" ? undefined : body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  return { base: `http://127.0.0.1:${server.address().port}${mount}`, methods };
}

const pick = (report, check, target) => report.results.filter((r) => r.check === check && (target === undefined || r.target === target));

test("check-hosted: expected worker CSP constant equals the CSP emitted by scripts/serve.mjs", async (t) => {
  const base = await startServe(t);
  const res = await fetch(new URL("runtime/sandbox-worker.js", base));
  assert.equal(res.headers.get("content-security-policy"), WORKER_CSP_EXACT);
  assert.equal(WORKER_CSP, WORKER_CSP_EXACT);
});

test("check-hosted: local scripts/serve.mjs self-check is OK (22 PASS, 0 FAIL)", async (t) => {
  const base = await startServe(t);
  const report = await runChecks(base);
  assert.equal(report.ok, true, JSON.stringify(report.results.filter((r) => r.level === "FAIL")));
  assert.equal(report.summary.FAIL, 0);
  assert.equal(pick(report, "CORS *").length, 6);
  assert.ok(pick(report, "CORS *").every((r) => r.level === "PASS"));
  assert.equal(pick(report, "worker CSP")[0].level, "PASS");
});

test("check-hosted: public artifact list is derived from the manifest like serve.mjs", async () => {
  const manifest = JSON.parse(await readFile(join(site, "agent-manifest.json"), "utf8"));
  assert.deepEqual(publicPathsFromManifest(manifest), [
    "/agent-manifest.json",
    "/links.json",
    "/agent-mcp.json",
    "/bidkee_agent_desk.network.json",
    "/.well-known/nsdeploy.json",
    "/.well-known/nsdeploy-agent.json",
  ]);
});

test("check-hosted: host without custom headers -> CORS * and worker CSP FAIL (exit-relevant)", async (t) => {
  const { base } = await startPlainHost(t);
  const report = await runChecks(base);
  assert.equal(report.ok, false);
  assert.ok(pick(report, "CORS *").every((r) => r.level === "FAIL"));
  assert.equal(pick(report, "worker CSP")[0].level, "FAIL");
  assert.ok(pick(report, "GET 200").every((r) => r.level === "PASS"));
});

test("check-hosted: --worker-csp-warn downgrades only the worker CSP result to WARN", async (t) => {
  const { base } = await startPlainHost(t, { cors: "*" });
  const strict = await runChecks(base);
  const lenient = await runChecks(base, { workerCspWarn: true });
  assert.equal(pick(strict, "worker CSP")[0].level, "FAIL");
  assert.equal(pick(lenient, "worker CSP")[0].level, "WARN");
  assert.ok(pick(lenient, "CORS *").every((r) => r.level === "PASS"));
  assert.equal(lenient.ok, true);
});

test("check-hosted: a different CSP on the worker is reported as mismatch", async (t) => {
  const { base } = await startPlainHost(t, { cors: "*", workerCsp: "default-src 'none'" });
  const report = await runChecks(base);
  const csp = pick(report, "worker CSP")[0];
  assert.equal(csp.level, "FAIL");
  assert.match(csp.detail, /expected: default-src 'none'; script-src blob:/);
});

test("check-hosted: works when the site is mounted under a subpath (project-pages style)", async (t) => {
  const serveBase = await startServe(t);
  // Proxy the local serve under /bidkee-agent-desk/ to simulate a project subpath.
  const proxy = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://localhost");
    if (!u.pathname.startsWith("/bidkee-agent-desk/")) {
      res.writeHead(404).end();
      return;
    }
    const upstream = await fetch(new URL(u.pathname.slice("/bidkee-agent-desk/".length) + u.search, serveBase), { method: req.method });
    const headers = {};
    upstream.headers.forEach((v, k) => {
      if (!["content-length", "transfer-encoding", "connection"].includes(k)) headers[k] = v;
    });
    res.writeHead(upstream.status, headers).end(req.method === "HEAD" ? undefined : Buffer.from(await upstream.arrayBuffer()));
  });
  await new Promise((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  t.after(() => proxy.close());
  const base = `http://127.0.0.1:${proxy.address().port}/bidkee-agent-desk/`;
  const report = await runChecks(base);
  assert.equal(report.ok, true, JSON.stringify(report.results.filter((r) => r.level === "FAIL")));
});

test("check-hosted: only GET, HEAD and OPTIONS requests are sent", async (t) => {
  const { base, methods } = await startPlainHost(t);
  await runChecks(base);
  assert.ok(methods.length > 0);
  assert.deepEqual([...new Set(methods)].sort(), ["GET", "HEAD", "OPTIONS"]);
});

test("check-hosted CLI: local self-check exits 0; unreachable base exits 1", async () => {
  const run = (args) =>
    new Promise((resolve) => {
      const child = spawn(process.execPath, [join(site, "scripts", "check-hosted.mjs"), ...args], { cwd: site });
      let out = "";
      child.stdout.on("data", (c) => (out += c));
      child.stderr.on("data", (c) => (out += c));
      child.on("exit", (code) => resolve({ code, out }));
    });
  const local = await run([]);
  assert.equal(local.code, 0, local.out);
  assert.match(local.out, /local-serve/);
  const dead = await run(["http://127.0.0.1:9/", "--timeout", "3000"]);
  assert.equal(dead.code, 1, dead.out);
});
