#!/usr/bin/env node
// P0-4 read-only hosting check for Bidkee Agent Desk.
//
// Usage:
//   node scripts/check-hosted.mjs                      # self-check: starts the local scripts/serve.mjs
//   node scripts/check-hosted.mjs <base-url>           # checks a hosted site, e.g. https://example.pages.dev/
//   node scripts/check-hosted.mjs <base-url> --json    # machine-readable output
//   node scripts/check-hosted.mjs --worker-csp-warn    # worker CSP mismatch/missing = WARN instead of FAIL
//   node scripts/check-hosted.mjs --timeout 15000      # per-request timeout in ms (default 10000)
//
// What it does (GET / HEAD / OPTIONS only, never writes anything to the target):
//   - GET  /                                  -> 200, text/html
//   - GET  public agent artifacts             -> 200, JSON body, Access-Control-Allow-Origin: *
//          (agent-manifest.json, network file(s) named in the manifest, links.json,
//           agent-mcp.json, .well-known/<protocol>.json and <protocol>-agent.json;
//           same rule as scripts/serve.mjs)
//   - GET  /runtime/index.js                  -> 200 (runtime entry)
//   - GET  /runtime/sandbox-worker.js         -> 200, Content-Security-Policy == worker CSP
//   - HEAD public artifacts                   -> informational (ACAO *)
//   - OPTIONS public artifacts                -> informational (serve.mjs answers 204 + ACAO *)
//   - cross-origin browser read simulation    -> GET with "Origin: <other origin>", ACAO must be *
//   - scheme                                  -> https required for non-loopback hosts
//
// Exit code 0 = no FAIL; 1 = at least one FAIL; 2 = usage / could not run.

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const WORKER_CSP = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";
const CROSS_ORIGIN_PROBE = "https://cross-origin-probe.example";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const normalizeCsp = (value) =>
  String(value ?? "")
    .split(";")
    .map((part) => part.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .join("; ");

function parseArgs(argv) {
  const options = { base: null, json: false, workerCspWarn: false, timeout: 10000 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--worker-csp-warn") options.workerCspWarn = true;
    else if (arg === "--timeout") {
      options.timeout = Number(argv[++i]);
      if (!Number.isFinite(options.timeout) || options.timeout <= 0) throw new Error("--timeout needs a positive number of ms.");
    } else if (arg.startsWith("--")) throw new Error(`Unexpected option: ${arg}`);
    else if (options.base === null) options.base = arg;
    else throw new Error(`Unexpected argument: ${arg}`);
  }
  return options;
}

const isLoopback = (hostname) =>
  hostname === "localhost" || hostname === "::1" || hostname === "[::1]" || /^127\./.test(hostname);

async function startLocalServe() {
  const child = spawn(process.execPath, [path.join(ROOT, "scripts", "serve.mjs"), "--port", "0", "--host", "127.0.0.1"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
  });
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
  return { base, stop: () => child.kill() };
}

async function request(url, method, timeout, extraHeaders = {}) {
  try {
    const response = await fetch(url, {
      method,
      redirect: "follow",
      cache: "no-store",
      headers: { "user-agent": "bidkee-agent-desk check-hosted (read-only)", ...extraHeaders },
      signal: AbortSignal.timeout(timeout),
    });
    const body = method === "GET" ? await response.text() : "";
    return { ok: true, status: response.status, headers: response.headers, body, finalUrl: response.url };
  } catch (error) {
    return { ok: false, error: error?.cause?.code || error?.name || String(error) };
  }
}

/** Public artifact paths, derived from the manifest exactly like scripts/serve.mjs. */
export function publicPathsFromManifest(manifest) {
  const paths = ["/agent-manifest.json", "/links.json", "/agent-mcp.json"];
  for (const entry of Array.isArray(manifest?.networks) ? manifest.networks : []) {
    const file = entry && typeof entry.hocon === "string" ? entry.hocon : "";
    if (file && !/^[a-z][a-z0-9+.-]*:/i.test(file)) {
      const p = `/${file.replace(/^(\.\/|\/)+/, "")}`;
      if (!paths.includes(p)) paths.push(p);
    }
  }
  const match = String((manifest?.linking || {}).protocol || "").match(/^([a-z][a-z0-9-]*)-link\/v1$/);
  if (match) {
    paths.push(`/.well-known/${match[1]}.json`, `/.well-known/${match[1]}-agent.json`);
  }
  return paths;
}

export async function runChecks(baseInput, { workerCspWarn = false, timeout = 10000 } = {}) {
  const base = new URL(baseInput.endsWith("/") ? baseInput : `${baseInput}/`);
  const results = [];
  const add = (level, check, target, detail) => results.push({ level, check, target, detail });
  const url = (p) => new URL(p.replace(/^\//, ""), base).href;

  // Scheme
  if (base.protocol === "https:") add("PASS", "https", base.href, "HTTPS");
  else if (base.protocol === "http:" && isLoopback(base.hostname)) add("INFO", "https", base.href, "local loopback HTTP (self-check only)");
  else add("FAIL", "https", base.href, `public URL must be HTTPS (got ${base.protocol})`);

  // Home page
  const home = await request(url("/"), "GET", timeout);
  if (!home.ok) add("FAIL", "GET 200", "/", `request failed: ${home.error}`);
  else {
    const type = home.headers.get("content-type") || "";
    if (home.status === 200 && /text\/html/i.test(type)) add("PASS", "GET 200", "/", `200 ${type}`);
    else add("FAIL", "GET 200", "/", `status ${home.status}, content-type ${type || "(none)"}`);
  }

  // Manifest + derived public artifact list
  const manifestRes = await request(url("/agent-manifest.json"), "GET", timeout);
  let manifest = null;
  if (manifestRes.ok && manifestRes.status === 200) {
    try {
      manifest = JSON.parse(manifestRes.body);
    } catch {
      /* handled below */
    }
  }
  const publicPaths = publicPathsFromManifest(manifest);
  if (!manifest) add("INFO", "artifact list", "/agent-manifest.json", "manifest missing or not JSON; using fixed public artifact list");

  for (const p of publicPaths) {
    const res = p === "/agent-manifest.json" ? manifestRes : await request(url(p), "GET", timeout);
    if (!res.ok) {
      add("FAIL", "GET 200", p, `request failed: ${res.error}`);
      continue;
    }
    if (res.status !== 200) add("FAIL", "GET 200", p, `status ${res.status}`);
    else {
      try {
        JSON.parse(res.body);
        add("PASS", "GET 200", p, "200, JSON parses");
      } catch {
        add("FAIL", "GET 200", p, "200 but body is not JSON");
      }
    }
    const acao = res.headers.get("access-control-allow-origin");
    if (acao === "*") add("PASS", "CORS *", p, "Access-Control-Allow-Origin: *");
    else add("FAIL", "CORS *", p, `Access-Control-Allow-Origin: ${acao ?? "(missing)"}`);
    const methods = res.headers.get("access-control-allow-methods");
    add("INFO", "CORS methods", p, `Access-Control-Allow-Methods: ${methods ?? "(missing)"} (serve.mjs sends GET, HEAD, OPTIONS)`);

    // Cross-origin browser read simulation
    const cross = await request(url(p), "GET", timeout, { origin: CROSS_ORIGIN_PROBE });
    if (!cross.ok) add("FAIL", "cross-origin read", p, `request failed: ${cross.error}`);
    else if (cross.headers.get("access-control-allow-origin") === "*") add("PASS", "cross-origin read", p, `with Origin: ${CROSS_ORIGIN_PROBE} -> ACAO *`);
    else add("FAIL", "cross-origin read", p, `with Origin: ${CROSS_ORIGIN_PROBE} -> ACAO ${cross.headers.get("access-control-allow-origin") ?? "(missing)"}`);

    // HEAD / OPTIONS (informational)
    const head = await request(url(p), "HEAD", timeout);
    add("INFO", "HEAD", p, head.ok ? `${head.status}, ACAO ${head.headers.get("access-control-allow-origin") ?? "(missing)"}` : `failed: ${head.error}`);
    const options = await request(url(p), "OPTIONS", timeout, { origin: CROSS_ORIGIN_PROBE, "access-control-request-method": "GET" });
    add("INFO", "OPTIONS preflight", p, options.ok ? `${options.status}, ACAO ${options.headers.get("access-control-allow-origin") ?? "(missing)"}` : `failed: ${options.error}`);
  }

  // Runtime entry
  const runtime = await request(url("/runtime/index.js"), "GET", timeout);
  if (!runtime.ok) add("FAIL", "GET 200", "/runtime/index.js", `request failed: ${runtime.error}`);
  else if (runtime.status === 200) add("PASS", "GET 200", "/runtime/index.js", `200 ${runtime.headers.get("content-type") || ""}`.trim());
  else add("FAIL", "GET 200", "/runtime/index.js", `status ${runtime.status}`);

  // Worker CSP
  const workerPath = "/runtime/sandbox-worker.js";
  const worker = await request(url(workerPath), "GET", timeout);
  const cspFailLevel = workerCspWarn ? "WARN" : "FAIL";
  if (!worker.ok) add("FAIL", "GET 200", workerPath, `request failed: ${worker.error}`);
  else if (worker.status !== 200) add("FAIL", "GET 200", workerPath, `status ${worker.status}`);
  else add("PASS", "GET 200", workerPath, "200");
  if (worker.ok && worker.status === 200) {
    const csp = worker.headers.get("content-security-policy");
    if (csp !== null && normalizeCsp(csp) === normalizeCsp(WORKER_CSP)) add("PASS", "worker CSP", workerPath, `Content-Security-Policy: ${csp}`);
    else add(cspFailLevel, "worker CSP", workerPath, `Content-Security-Policy: ${csp ?? "(missing)"}; expected: ${WORKER_CSP}`);
  }

  const summary = { PASS: 0, FAIL: 0, WARN: 0, INFO: 0 };
  for (const r of results) summary[r.level] += 1;
  return { base: base.href, expectedWorkerCsp: WORKER_CSP, summary, ok: summary.FAIL === 0, results };
}

function printHuman(report, mode) {
  console.log(`check-hosted: ${mode} base ${report.base}`);
  for (const r of report.results) {
    console.log(`[${r.level}] ${r.check} ${r.target} — ${r.detail}`);
  }
  const s = report.summary;
  console.log(`summary: PASS ${s.PASS}, FAIL ${s.FAIL}, WARN ${s.WARN}, INFO ${s.INFO} -> ${report.ok ? "OK" : "NOT OK"}`);
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`check-hosted: ${error.message}`);
    return 2;
  }
  if (options.help) {
    console.log("Usage: node scripts/check-hosted.mjs [<base-url>] [--json] [--worker-csp-warn] [--timeout ms]");
    return 0;
  }
  let local = null;
  let base = options.base;
  if (!base) {
    local = await startLocalServe();
    base = local.base;
  }
  try {
    const report = await runChecks(base, options);
    if (options.json) console.log(JSON.stringify({ mode: local ? "local-serve" : "remote", ...report }, null, 2));
    else printHuman(report, local ? "local-serve" : "remote");
    return report.ok ? 0 : 1;
  } finally {
    local?.stop();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code), (error) => {
    console.error(`check-hosted: ${error.message}`);
    process.exit(2);
  });
}
