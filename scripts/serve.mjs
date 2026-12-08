#!/usr/bin/env node
// Small static server for this repo, so the README does not depend on the upstream skill clone.
//
// Usage (from the repo root):
//   node scripts/serve.mjs [--port 8080] [--host 127.0.0.1]
//
// - Serves the repo root (the folder above scripts/).
// - Sends "Access-Control-Allow-Origin: *" on the public agent artifacts, so other
//   agent sites can read them: agent-manifest.json, the network file(s) named in the
//   manifest, links.json, agent-mcp.json and the .well-known/<protocol> files.
// - Sends the coded-tool worker CSP on runtime/sandbox-worker.js.
// - Refuses paths that resolve outside the repo root. No caching.
//
// Header policy follows "Static hosting" in the agentify-website skill of
// https://github.com/cognizant-ai-labs/agentic-web (Apache-2.0). This script is a
// separate, minimal reimplementation; the upstream serve_site.mjs is not bundled.

import { readFile, realpath, stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = await realpath(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."));
const WORKER_CSP = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".hocon": "text/plain; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

function parseArgs(argv) {
  const options = { host: "127.0.0.1", port: 8080 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      console.log("Usage: node scripts/serve.mjs [--port 8080] [--host 127.0.0.1]");
      process.exit(0);
    } else if (arg === "--port" || arg === "--host") {
      const value = argv[++i];
      if (value === undefined) throw new Error(`${arg} needs a value.`);
      options[arg.slice(2)] = arg === "--port" ? Number(value) : value;
    } else {
      throw new Error(`Unexpected argument: ${arg}`);
    }
  }
  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) {
    throw new Error("--port needs a number from 0 to 65535.");
  }
  return options;
}

const inside = (target) => target === ROOT || target.startsWith(`${ROOT}${path.sep}`);

async function publicPaths() {
  const paths = new Set(["/agent-manifest.json", "/links.json", "/agent-mcp.json"]);
  try {
    const manifest = JSON.parse(await readFile(path.join(ROOT, "agent-manifest.json"), "utf8"));
    for (const entry of Array.isArray(manifest.networks) ? manifest.networks : []) {
      const file = entry && typeof entry.hocon === "string" ? entry.hocon : "";
      if (file && !/^[a-z][a-z0-9+.-]*:/i.test(file)) paths.add(`/${file.replace(/^(\.\/|\/)+/, "")}`);
    }
    const match = String((manifest.linking || {}).protocol || "").match(/^([a-z][a-z0-9-]*)-link\/v1$/);
    if (match) {
      paths.add(`/.well-known/${match[1]}.json`);
      paths.add(`/.well-known/${match[1]}-agent.json`);
    }
  } catch {
    // No manifest: only the fixed public files get CORS.
  }
  return paths;
}

async function resolveFile(decoded) {
  if (decoded.includes("\0")) return null;
  const target = path.resolve(ROOT, `.${path.sep}${decoded}`);
  if (!inside(target)) return null;
  try {
    const real = await realpath(target);
    return inside(real) ? real : null;
  } catch {
    return target;
  }
}

function send(response, method, status, headers, body = "") {
  headers["Cache-Control"] = "no-store";
  headers["X-Content-Type-Options"] = "nosniff";
  headers["Content-Length"] = Buffer.byteLength(body);
  response.writeHead(status, headers);
  response.end(method === "HEAD" ? "" : body);
}

async function handle(request, response) {
  let urlPath = "/";
  try {
    urlPath = new URL(request.url, "http://localhost").pathname;
  } catch {
    return send(response, request.method, 400, {}, "Bad request");
  }
  const cors = {};
  if ((await publicPaths()).has(urlPath)) {
    cors["Access-Control-Allow-Origin"] = "*";
    cors["Access-Control-Allow-Methods"] = "GET, HEAD, OPTIONS";
  }
  if (request.method === "OPTIONS" && cors["Access-Control-Allow-Origin"]) {
    return send(response, request.method, 204, cors);
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return send(response, request.method, 405, { Allow: "GET, HEAD" }, "Method not allowed");
  }
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return send(response, request.method, 400, {}, "Bad request");
  }
  let file = await resolveFile(decoded);
  if (file === null) return send(response, request.method, 403, {}, "Forbidden");
  try {
    const info = await stat(file);
    if (info.isDirectory()) {
      if (!urlPath.endsWith("/")) return send(response, request.method, 301, { Location: `${urlPath}/` });
      file = path.join(file, "index.html");
    }
  } catch {
    return send(response, request.method, 404, {}, "Not found");
  }
  let body;
  try {
    body = await readFile(file);
  } catch {
    return send(response, request.method, 404, {}, "Not found");
  }
  const headers = { ...cors, "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream" };
  if (urlPath === "/runtime/sandbox-worker.js") headers["Content-Security-Policy"] = WORKER_CSP;
  return send(response, request.method, 200, headers, body);
}

const options = parseArgs(process.argv.slice(2));
const server = http.createServer((req, res) => {
  handle(req, res).catch(() => send(res, req.method, 500, {}, "Server error"));
});
server.on("error", (error) => {
  console.error(`Cannot listen: ${error.message}`);
  process.exit(2);
});
server.listen(options.port, options.host, () => {
  console.log(`Serving ${ROOT}`);
  console.log(`Open http://${options.host === "::1" ? "[::1]" : options.host}:${server.address().port}/`);
});
