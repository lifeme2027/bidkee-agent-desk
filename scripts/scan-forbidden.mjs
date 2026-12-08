#!/usr/bin/env node
// P0-8 forbidden-item scan (skeleton).
//
// Scans the repository text (tracked + untracked, non-ignored files) plus the local
// git remote URLs for:
//   1. credential-shaped strings: provider API keys / tokens, PEM private keys,
//      JWT-like tokens, long hex values assigned to key/secret/token names,
//      and mnemonic / seed-phrase word lists assigned to a variable;
//   2. the banned GitHub accounts "composehk" and "lifeme2026" used as a push remote
//      (git remote URL, clone URL, or git push command). Plain mentions of the names
//      are reported separately as "mentions" and do not fail the scan.
//
// Usage:  node scripts/scan-forbidden.mjs [--json]
// Exit code 0 = 0 findings; 1 = findings; 2 = scan could not run.
//
// runtime/ is scanned read-only (never modified). Findings inside runtime/ are listed
// with a note, because runtime/ is an unmodified upstream copy.

import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MAX_BYTES = 8 * 1024 * 1024;

/** Banned GitHub account names (used only to build detection patterns). */
const BANNED_ACCOUNTS = ["composehk", "lifeme2026"];
const bannedAlt = BANNED_ACCOUNTS.join("|");

/**
 * Known non-secret literals in the unmodified upstream runtime/. They are still
 * listed in the report as "allowlisted", but do not fail the scan.
 * Each entry must name the exact file and the exact matched text.
 */
const ALLOWLIST = [
  {
    file: "runtime/ui.js",
    name: "backend_token",
    value: "demo-customer-token-123",
    reason: "Upstream runtime demo placeholder for sly_data (not a real credential).",
  },
];

const SECRET_PATTERNS = [
  { id: "pem-private-key", re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/g },
  { id: "openai-style-key", re: /\bsk-(?:proj-|svcacct-|ant-)?[A-Za-z0-9_-]{20,}/g },
  { id: "github-token", re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{22,}/g },
  { id: "slack-token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { id: "aws-access-key-id", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { id: "google-api-key", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { id: "gitlab-token", re: /\bglpat-[A-Za-z0-9_-]{20,}/g },
  { id: "npm-token", re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { id: "jwt", re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
  {
    id: "assigned-secret-hex",
    re: /\b\w*(?:api[_-]?key|secret|token|password|passwd|private[_-]?key)\b["']?\s*[:=]\s*["'](?:0x)?[a-fA-F0-9]{32,}["']/gi,
  },
  {
    id: "assigned-secret-literal",
    re: /\b\w*(?:api[_-]?key|secret|password|passwd|private[_-]?key|token)\b["']?\s*[:=]\s*["'][A-Za-z0-9_\-+/=.]{16,}["']/gi,
  },
  {
    id: "mnemonic-assignment",
    re: /\b(?:mnemonic|seed[_-]?phrase|recovery[_-]?phrase)\b["']?\s*[:=]\s*["'](?:[a-z]{3,8}\s+){11,23}[a-z]{3,8}["']/gi,
  },
];

const REMOTE_PATTERNS = [
  {
    id: "banned-account-remote-url",
    re: new RegExp(`(?:https?://|git@|ssh://git@)(?:[^/\\s]*@)?github\\.com[/:](?:${bannedAlt})(?:/|\\b)`, "gi"),
  },
  {
    id: "banned-account-remote-config",
    re: new RegExp(`\\bremote\\.[\\w.-]+\\.(?:push)?url\\s*=\\s*\\S*(?:${bannedAlt})\\b`, "gi"),
  },
  {
    id: "banned-account-git-push",
    re: new RegExp(`\\bgit\\s+push\\b[^\\n]*\\b(?:${bannedAlt})\\b`, "gi"),
  },
];

const MENTION_PATTERN = new RegExp(`\\b(?:${bannedAlt})\\b`, "gi");

function listRepoFiles() {
  const out = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: ROOT, encoding: "utf8" },
  );
  return [...new Set(out.split("\0").filter(Boolean))].sort();
}

function gitRemotes() {
  try {
    const out = execFileSync("git", ["config", "--get-regexp", "^remote\\..*\\.(push)?url$"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    return out.split("\n").filter(Boolean);
  } catch {
    return [];
  }
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

function redact(match) {
  const s = String(match);
  if (s.length <= 12) return s;
  return `${s.slice(0, 8)}…(${s.length} chars)`;
}

function isAllowlisted(file, lineText) {
  return ALLOWLIST.find(
    (a) =>
      a.file === file &&
      lineText.includes(a.name) &&
      (lineText.includes(`"${a.value}"`) || lineText.includes(`'${a.value}'`)),
  );
}

export function scan() {
  const findings = [];
  const allowlisted = [];
  const mentions = [];
  const files = listRepoFiles();
  let scanned = 0;
  let skippedBinary = 0;

  for (const file of files) {
    const abs = path.join(ROOT, file);
    let buf;
    try {
      if (!statSync(abs).isFile() || statSync(abs).size > MAX_BYTES) continue;
      buf = readFileSync(abs);
    } catch {
      continue;
    }
    if (buf.subarray(0, 8000).includes(0)) {
      skippedBinary += 1;
      continue;
    }
    scanned += 1;
    const text = buf.toString("utf8");
    const lines = text.split("\n");

    for (const { id, re } of [...SECRET_PATTERNS, ...REMOTE_PATTERNS]) {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        const line = lineOf(text, m.index);
        const lineText = lines[line - 1] ?? "";
        const allow = isAllowlisted(file, lineText);
        const entry = {
          rule: id,
          file,
          line,
          match: redact(m[0]),
          inRuntime: file.startsWith("runtime/"),
        };
        if (allow) allowlisted.push({ ...entry, reason: allow.reason });
        else findings.push(entry);
      }
    }

    MENTION_PATTERN.lastIndex = 0;
    for (const m of text.matchAll(MENTION_PATTERN)) {
      mentions.push({ file, line: lineOf(text, m.index), name: m[0] });
    }
  }

  const remotes = gitRemotes();
  for (const r of remotes) {
    for (const { id, re } of REMOTE_PATTERNS) {
      re.lastIndex = 0;
      if (re.test(r)) findings.push({ rule: `${id} (local .git/config)`, file: ".git/config", line: 0, match: redact(r), inRuntime: false });
    }
  }

  return { scanned, skippedBinary, filesTotal: files.length, remotes, findings, allowlisted, mentions };
}

function printReport(result) {
  console.log("P0-8 forbidden-item scan");
  console.log(`root: ${ROOT}`);
  console.log(`files scanned: ${result.scanned} (of ${result.filesTotal} listed; binary skipped: ${result.skippedBinary})`);
  console.log("local git remotes:");
  for (const r of result.remotes) console.log(`  ${r}`);
  if (!result.remotes.length) console.log("  (none)");
  console.log(`allowlisted non-secret literals: ${result.allowlisted.length}`);
  for (const a of result.allowlisted) console.log(`  - ${a.file}:${a.line} [${a.rule}] ${a.match} — ${a.reason}`);
  console.log(`banned-account name mentions (informational): ${result.mentions.length}`);
  for (const m of result.mentions) console.log(`  - ${m.file}:${m.line} ${m.name}`);
  console.log(`findings: ${result.findings.length}`);
  for (const f of result.findings) {
    console.log(`  ! ${f.file}:${f.line} [${f.rule}] ${f.match}${f.inRuntime ? " (runtime/: unmodified upstream)" : ""}`);
  }
  console.log(result.findings.length === 0 ? "RESULT: 0 findings — PASS" : "RESULT: findings present — FAIL");
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const result = scan();
    if (process.argv.includes("--json")) console.log(JSON.stringify(result, null, 2));
    else printReport(result);
    process.exitCode = result.findings.length === 0 ? 0 : 1;
  } catch (error) {
    console.error(`scan could not run: ${error.message}`);
    process.exitCode = 2;
  }
}
