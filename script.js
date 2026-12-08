// Page object for Bidkee Agent Desk. Buttons and site-actions.js share App.page.
import { DESK_FACTS, OFFLINE_DEMO_NOTE, fixtureIds, verifyTicketJson } from "./desk-data.js";

/**
 * Manual verify UI and in-tab verification state.
 */
class DeskPage {
  constructor() {
    this.version = 0;
    this.ticketText = "";
    this.email = "";
    this.phone = "";
    this.checkCode = "";
    this.lastResult = null;
    this.loadedFixture = null;
    this.fixtureCache = new Map();
  }

  /**
   * Bind DOM controls once the document is ready.
   */
  bind() {
    this.ticketEl = document.querySelector("#ticket-json");
    this.emailEl = document.querySelector("#contact-email");
    this.phoneEl = document.querySelector("#contact-phone");
    this.checkCodeEl = document.querySelector("#check-code");
    this.resultEl = document.querySelector("#verify-result");
    this.statusEl = document.querySelector("#verify-status");

    document.querySelector("#btn-verify")?.addEventListener("click", (event) => {
      event.preventDefault();
      this.syncFromForm();
      this.verifyTicketLocal({});
    });
    document.querySelector("#btn-clear")?.addEventListener("click", (event) => {
      event.preventDefault();
      this.clearVerification();
    });
    document.querySelectorAll("[data-load-fixture]").forEach((button) => {
      button.addEventListener("click", async (event) => {
        event.preventDefault();
        const id = button.getAttribute("data-load-fixture");
        await this.loadDemoFixture({ fixtureId: id });
      });
    });

    this.renderFacts();
    this.renderResult();
  }

  /**
   * Fill the static facts card from DESK_FACTS.
   */
  renderFacts() {
    const list = document.querySelector("#bidkee-facts");
    if (list) {
      list.innerHTML = "";
      for (const line of DESK_FACTS.whatIsBidkee) {
        const li = document.createElement("li");
        li.textContent = line;
        list.append(li);
      }
    }
    const disc = document.querySelector("#desk-disclaimers");
    if (disc) {
      disc.innerHTML = "";
      for (const line of DESK_FACTS.disclaimers) {
        const li = document.createElement("li");
        li.textContent = line;
        disc.append(li);
      }
    }
  }

  syncFromForm() {
    this.ticketText = this.ticketEl?.value ?? this.ticketText;
    this.email = this.emailEl?.value ?? this.email;
    this.phone = this.phoneEl?.value ?? this.phone;
    this.checkCode = this.checkCodeEl?.value ?? this.checkCode;
  }

  syncToForm() {
    if (this.ticketEl) this.ticketEl.value = this.ticketText;
    if (this.emailEl) this.emailEl.value = this.email;
    if (this.phoneEl) this.phoneEl.value = this.phone;
    if (this.checkCodeEl) this.checkCodeEl.value = this.checkCode;
  }

  bump() {
    this.version += 1;
  }

  /**
   * Snapshot for website_get_desk_state.
   */
  getState() {
    this.syncFromForm();
    return {
      brand: DESK_FACTS.brand,
      tagline: DESK_FACTS.tagline,
      whatIsBidkee: [...DESK_FACTS.whatIsBidkee],
      links: { ...DESK_FACTS.links },
      disclaimers: [...DESK_FACTS.disclaimers],
      cannotDo: [...DESK_FACTS.cannotDo],
      fixtures: DESK_FACTS.fixtures.map((f) => ({ ...f })),
      version: this.version,
      loadedFixture: this.loadedFixture,
      hasTicketText: Boolean(String(this.ticketText || "").trim()),
      ticketPreviewChars: String(this.ticketText || "").length,
      contact: {
        emailEntered: Boolean(String(this.email || "").trim()),
        phoneEntered: Boolean(String(this.phone || "").trim()),
        checkCodeEntered: Boolean(String(this.checkCode || "").trim()),
      },
      lastVerification: this.lastResult
        ? {
            ok: this.lastResult.ok,
            reasonCount: this.lastResult.reasons.length,
            reasons: [...this.lastResult.reasons],
            fields: { ...this.lastResult.fields },
          }
        : null,
    };
  }

  catalogIds() {
    return fixtureIds();
  }

  /**
   * Load a named DEMO fixture into the textarea.
   */
  async loadDemoFixture(args) {
    const fixtureId = args?.fixtureId;
    if (!fixtureIds().includes(fixtureId)) {
      return { ok: false, reason: `Unknown fixtureId: ${fixtureId}`, field: "fixtureId" };
    }
    const meta = DESK_FACTS.fixtures.find((f) => f.id === fixtureId);
    try {
      let text = this.fixtureCache.get(fixtureId);
      if (!text) {
        const response = await fetch(new URL(meta.file, import.meta.url), { cache: "no-store" });
        if (!response.ok) {
          return { ok: false, reason: `Could not load fixture (${response.status}).` };
        }
        text = await response.text();
        this.fixtureCache.set(fixtureId, text);
      }
      this.ticketText = text;
      this.loadedFixture = fixtureId;
      this.lastResult = null;
      try {
        const parsed = JSON.parse(text);
        if (parsed?.checkCode) this.checkCode = String(parsed.checkCode);
        if (parsed?.email?.hint) this.email = String(parsed.email.hint);
        if (parsed?.phone?.hint && fixtureId === "demo-ticket-valid") {
          // Leave phone empty for valid fixture so EMAIL-only path is clear;
          // visitor can still type one.
        }
      } catch {
        // keep raw text
      }
      this.bump();
      this.syncToForm();
      this.renderResult();
      if (this.statusEl) {
        this.statusEl.textContent = `Loaded DEMO fixture: ${fixtureId}`;
      }
      return {
        ok: true,
        fixtureId,
        version: this.version,
        summary: meta.summary,
      };
    } catch (error) {
      return { ok: false, reason: `Fixture load failed: ${error.message}` };
    }
  }

  /**
   * Run local structure / contact checks on the current ticket JSON.
   */
  verifyTicketLocal(args = {}) {
    this.syncFromForm();
    const ticketText = args.ticketJson != null ? String(args.ticketJson) : this.ticketText;
    if (args.ticketJson != null) {
      this.ticketText = ticketText;
    }
    if (args.email != null) this.email = String(args.email);
    if (args.phone != null) this.phone = String(args.phone);
    if (args.checkCode != null) this.checkCode = String(args.checkCode);

    if (!String(ticketText || "").trim()) {
      const refused = {
        ok: false,
        reasons: ["Paste ticket JSON or load a DEMO fixture first.", OFFLINE_DEMO_NOTE],
        fields: {},
      };
      this.lastResult = refused;
      this.bump();
      this.syncToForm();
      this.renderResult();
      if (this.statusEl) {
        this.statusEl.textContent = "Verification not run: paste ticket JSON or load a DEMO fixture first.";
      }
      return refused;
    }

    const result = verifyTicketJson(ticketText, {
      email: this.email,
      phone: this.phone,
      checkCode: this.checkCode,
    });
    this.lastResult = result;
    this.bump();
    this.syncToForm();
    this.renderResult();
    if (this.statusEl) {
      // One polite live region for the whole panel: the status line announces the outcome
      // in text, so screen-reader users hear PASS/FAIL without relying on colour.
      const n = result.reasons.length;
      this.statusEl.textContent = `Verification finished: ${result.ok ? "PASS" : "FAIL"} (local DEMO), ${n} reason${n === 1 ? "" : "s"}. See the result below.`;
    }
    return {
      ok: result.ok,
      reasons: [...result.reasons],
      fields: { ...result.fields },
      version: this.version,
      loadedFixture: this.loadedFixture,
      mode: "offline-demo-structure-check",
    };
  }

  /**
   * Clear verification results and optional form fields.
   */
  clearVerification(args = {}) {
    const clearTicket = args.clearTicket !== false;
    this.lastResult = null;
    this.loadedFixture = null;
    if (clearTicket) {
      this.ticketText = "";
      this.email = "";
      this.phone = "";
      this.checkCode = "";
    }
    this.bump();
    this.syncToForm();
    this.renderResult();
    if (this.statusEl) {
      this.statusEl.textContent = "Cleared verification state.";
    }
    return { ok: true, version: this.version, cleared: true };
  }

  renderResult() {
    if (!this.resultEl) return;
    const heading = "<h3 id=\"verify-result-heading\" class=\"result-heading\">Result</h3>";
    if (!this.lastResult) {
      this.resultEl.innerHTML = heading + "<p class=\"muted\">No verification run yet. Load a DEMO fixture or paste ticket JSON, then Verify locally.</p>";
      this.resultEl.dataset.ok = "";
      return;
    }
    const badge = this.lastResult.ok ? "PASS (local DEMO)" : "FAIL (local DEMO)";
    const reasons = this.lastResult.reasons
      .map((r) => `<li>${escapeHtml(r)}</li>`)
      .join("");
    const fields = Object.entries(this.lastResult.fields || {})
      .map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(String(v))}</td></tr>`)
      .join("");
    this.resultEl.dataset.ok = this.lastResult.ok ? "true" : "false";
    this.resultEl.innerHTML = heading + `
      <p class="result-badge" data-ok="${this.lastResult.ok}"><span class="result-icon" aria-hidden="true">${this.lastResult.ok ? "✓" : "✕"}</span> <strong>${badge}</strong></p>
      <p class="muted">Offline structure / contact check only — not a Bidkee.com cryptographic verdict.</p>
      <h3>Reasons</h3>
      <ul>${reasons}</ul>
      <h3>Fields</h3>
      <table class="fields-table"><tbody>${fields}</tbody></table>
    `;
  }
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export class App {
  static page = new DeskPage();
}

if (typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => App.page.bind());
  } else {
    App.page.bind();
  }
}
