// M3 (P1-1 accessibility, P1-2 design, P1-4 BYOK UX) static checks. Zero dependencies.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const site = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(site, f), "utf8");

function luminance(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function cssVar(css, name) {
  const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  assert.ok(m, `--${name} not found`);
  return m[1].toLowerCase();
}

test("P1-1 existing a11y hooks are kept: aria-labelledby, role=status, label associations", () => {
  const html = read("index.html");
  for (const id of ["welcome", "verify-heading", "about-heading", "assistant-heading"]) {
    assert.match(html, new RegExp(`aria-labelledby="${id}"`), `section labelled by ${id}`);
  }
  assert.match(html, /id="verify-status"[^>]*role="status"/);
  assert.match(html, /id="assistant-status"[^>]*role="status"|role="status"[^>]*id="assistant-status"/);
  for (const id of ["ticket-json", "check-code", "contact-email", "contact-phone"]) {
    assert.match(html, new RegExp(`<label for="${id}">`), `label for ${id}`);
  }
});

test("P1-1 skip link targets the verify panel, and the panel can receive focus", () => {
  const html = read("index.html");
  assert.match(html, /<a class="skip-link" href="#verify">/);
  assert.match(html, /<section id="verify"[^>]*tabindex="-1"/);
});

test("P1-1 the verify panel has exactly one live region (status); result is a labelled region", () => {
  const html = read("index.html");
  const verify = html.slice(html.indexOf('<section id="verify"'), html.indexOf('<section id="about"'));
  assert.equal((verify.match(/aria-live=/g) || []).length, 0, "no aria-live inside verify panel");
  assert.equal((verify.match(/role="status"/g) || []).length, 1);
  assert.match(verify, /id="verify-result"[^>]*role="region"[^>]*aria-labelledby="verify-result-heading"/);
});

test("P1-1 keyboard focus indicator is styled and sticky header offset is set", () => {
  const css = read("styles.css");
  assert.match(css, /:focus-visible\s*\{[^}]*outline:\s*3px solid/);
  assert.match(css, /scroll-padding-top/);
});

test("P1-1 accent and control-border colours meet WCAG 2.1 AA contrast thresholds", () => {
  const css = read("styles.css");
  const accent = cssVar(css, "accent");
  for (const bg of ["#f4fafb", "#d7f3f0", "#e9f2f8", "#ffffff"]) {
    assert.ok(contrast(accent, bg) >= 4.5, `accent ${accent} on ${bg} = ${contrast(accent, bg).toFixed(2)}`);
  }
  const border = cssVar(css, "control-border");
  for (const bg of ["#ffffff", "#fbfeff", "#f4fafb"]) {
    assert.ok(contrast(border, bg) >= 3, `control border ${border} on ${bg} = ${contrast(border, bg).toFixed(2)}`);
  }
  const nsAccent = cssVar(css.slice(css.indexOf("#agent-app {")), "ns-accent");
  assert.ok(contrast("#ffffff", nsAccent) >= 4.5, "white text on --ns-accent");
});

test("P1-2 PASS/FAIL result carries text and an aria-hidden icon (not colour alone)", () => {
  const js = read("script.js");
  assert.match(js, /"PASS \(local DEMO\)"/);
  assert.match(js, /"FAIL \(local DEMO\)"/);
  assert.match(js, /class="result-icon" aria-hidden="true"/);
  assert.match(js, /Verification finished: \$\{result\.ok \? "PASS" : "FAIL"\} \(local DEMO\)/);
});

test("P1-2 About disclaimers are complete and not hedged", async () => {
  const { DESK_FACTS } = await import(new URL("../desk-data.js", import.meta.url));
  const all = DESK_FACTS.disclaimers.join(" ");
  assert.match(all, /Not affiliated with Cognizant/);
  assert.match(all, /Not a Bidkee official product/);
  assert.match(all, /unaudited/);
  assert.match(all, /not legal identity advice/);
  assert.match(all, /synthetic DEMO tickets/);
  assert.doesNotMatch(all, /unless a public call is actually made/);
});

test("P1-4 BYOK note: no-key message and clear-saved-setup path are on the page", () => {
  const html = read("index.html");
  assert.match(html, /No API key\? The assistant stays idle/);
  assert.match(html, /still works without one/);
  assert.match(html, /Delete setup/);
});
