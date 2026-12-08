// Pure desk facts and local (offline) ticket structure checks.
// Used by the page (script.js) and the action bridge (no DOM required).

/** Public facts shown on the page and returned by get_desk_state. */
export const DESK_FACTS = {
  brand: "Bidkee Agent Desk",
  tagline: "Verify Bidkee-like tickets and checkCodes in the browser with an open agent network.",
  whatIsBidkee: [
    "Bidkee is an identity / credential stack around did:bidkee:kaspa, checkCodes, and offline structure checks.",
    "Bidkee.Client documents local association, structure, checkCode, contact match, and optional online public lookup against https://bidkee.com.",
    "Local contact match and structure checks do not verify signatures or revocation by themselves.",
  ],
  links: {
    github: "https://github.com/bidkee/Bidkee",
    site: "https://bidkee.com",
  },
  disclaimers: [
    "Unofficial demo for exploring the Open Agentic Web MVP pattern.",
    "Not affiliated with Cognizant, Cognizant AI Lab, or Mozilla Otari.",
    "Demo / unaudited — not legal identity advice and not a production verifier.",
    "Fixtures are synthetic DEMO tickets, not real credentials.",
    "Not a Bidkee official product.",
    "This desk does not perform Bidkee.com cryptographic verification, signature checks, or revocation checks. It only runs an offline DEMO structure / contact check.",
  ],
  cannotDo: [
    "Cryptographic signature verification of real Bidkee tickets in this browser demo",
    "Issuing, claiming, or uploading tickets",
    "Storing passwords, seed phrases, private keys, or payment cards",
    "Legal identity certification",
    "Partner-site booking or payment",
  ],
  fixtures: [
    {
      id: "demo-ticket-valid",
      file: "fixtures/demo-ticket-valid.json",
      summary: "Well-formed DEMO ticket (structure + contact match should pass with matching email).",
    },
    {
      id: "demo-ticket-mismatch",
      file: "fixtures/demo-ticket-mismatch.json",
      summary: "Broken DEMO ticket (short checkCode, missing fields, contact mismatch).",
    },
    {
      id: "demo-ticket-missing-field",
      file: "fixtures/demo-ticket-missing-field.json",
      summary: "DEMO ticket missing one required field (device); otherwise well-formed, so the offline DEMO check fails with a single missing-field reason.",
    },
    {
      id: "demo-ticket-unparseable-date",
      file: "fixtures/demo-ticket-unparseable-date.json",
      summary: "DEMO ticket whose validFrom is not a parseable date; otherwise well-formed, so the offline DEMO check fails with a single date reason.",
    },
    {
      id: "demo-ticket-checkcode-mismatch",
      file: "fixtures/demo-ticket-checkcode-mismatch.json",
      summary: "DEMO ticket whose checkCode is not a hex digest; otherwise well-formed, so the offline DEMO check fails with a single checkCode-shape reason.",
    },
  ],
};

const CHECK_CODE_HEX_RE = /^[a-fA-F0-9]{32,128}$/;

/**
 * Normalize a visitor-entered email for demo comparisons.
 */
export function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

/**
 * Normalize a visitor-entered phone: keep leading +, digits only otherwise.
 */
export function normalizePhone(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const hasPlus = raw.startsWith("+");
  const digits = raw.replace(/\D/g, "");
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Honest-scope note appended to every local check result (PASS, FAIL, parse errors, non-object JSON, and empty-ticket refusals).
 */
export const OFFLINE_DEMO_NOTE =
  "Note: this offline DEMO check does not verify signatures, extension commits, or revocation.";

/**
 * Run offline structure / contact checks on a ticket object.
 *
 * This is intentionally a DEMO checker: it does not implement BidkeeCanonical
 * commits or signature verification. It only checks shape and simple contact hints.
 *
 * :param ticket: Parsed ticket object.
 * :param options: Optional { email, phone, checkCode } visitor inputs.
 * :return: { ok, reasons[], fields{} }
 */
export function verifyTicketObject(ticket, options = {}) {
  const reasons = [];
  const fields = {};

  if (!ticket || typeof ticket !== "object" || Array.isArray(ticket)) {
    return {
      ok: false,
      reasons: ["Ticket is not a JSON object.", OFFLINE_DEMO_NOTE],
      fields: {},
    };
  }

  fields.demo = Boolean(ticket._demo);
  fields.protocolVersion = ticket.protocolVersion ?? null;
  fields.checkCode = ticket.checkCode ?? null;
  fields.holder = ticket.holder ?? null;
  fields.device = ticket.device ?? null;
  fields.authTo = ticket.authTo ?? null;
  fields.validFrom = ticket.validFrom ?? null;
  fields.validUntil = ticket.validUntil ?? null;

  if (ticket._demo !== true) {
    reasons.push("Missing _demo:true label. Only DEMO fixtures are supported on this desk.");
  }

  if (ticket.protocolVersion !== "1.1") {
    reasons.push(`Expected protocolVersion "1.1", got ${JSON.stringify(ticket.protocolVersion)}.`);
  }

  const checkCode = String(ticket.checkCode || "").trim();
  if (!checkCode) {
    reasons.push("checkCode is missing.");
  } else if (!CHECK_CODE_HEX_RE.test(checkCode)) {
    reasons.push("checkCode should look like a hex digest (32–128 hex chars) in this demo.");
  }

  if (options.checkCode) {
    const entered = String(options.checkCode).trim().toLowerCase();
    if (entered && entered !== checkCode.toLowerCase()) {
      reasons.push("Entered checkCode does not match the ticket checkCode.");
    }
  }

  for (const key of ["holder", "device", "credit", "authTo", "validFrom"]) {
    if (!String(ticket[key] || "").trim()) {
      reasons.push(`Required field "${key}" is missing or empty.`);
    }
  }

  if (ticket.validFrom && Number.isNaN(Date.parse(String(ticket.validFrom)))) {
    reasons.push("validFrom is not a parseable date.");
  }
  if (ticket.validUntil && Number.isNaN(Date.parse(String(ticket.validUntil)))) {
    reasons.push("validUntil is not a parseable date.");
  }

  const emailHint = ticket.email?.hint || ticket.emailHint || "";
  const phoneHint = ticket.phone?.hint || ticket.phoneHint || "";
  fields.emailHint = emailHint || null;
  fields.phoneHint = phoneHint || null;

  const reqEmail = Boolean(ticket.requirements?.email || ticket.email?.required);
  const reqPhone = Boolean(ticket.requirements?.phone || ticket.phone?.required);
  fields.emailRequired = reqEmail;
  fields.phoneRequired = reqPhone;

  const enteredEmail = normalizeEmail(options.email);
  const enteredPhone = normalizePhone(options.phone);

  if (enteredEmail) {
    if (!emailHint) {
      reasons.push("Email was provided but the ticket has no email hint to match.");
    } else if (normalizeEmail(emailHint) !== enteredEmail) {
      reasons.push("Email does not match the ticket email hint (local DEMO match only).");
    } else {
      fields.emailMatch = true;
    }
  } else if (reqEmail) {
    reasons.push("EMAIL_REQUIRED: ticket marks email as required; present an email for local match.");
  }

  if (enteredPhone) {
    if (!phoneHint) {
      reasons.push("Phone was provided but the ticket has no phone hint to match.");
    } else if (normalizePhone(phoneHint) !== enteredPhone) {
      reasons.push("Phone does not match the ticket phone hint (local DEMO match only).");
    } else {
      fields.phoneMatch = true;
    }
  } else if (reqPhone) {
    reasons.push("PHONE_REQUIRED: ticket marks phone as required; present a phone for local match.");
  }

  reasons.push(OFFLINE_DEMO_NOTE);

  // Soft note is always present; treat structural failures as the only blockers.
  const blocking = reasons.filter((r) => !r.startsWith("Note:"));
  return {
    ok: blocking.length === 0,
    reasons,
    fields,
  };
}

/**
 * Parse ticket JSON text and verify.
 */
export function verifyTicketJson(ticketText, options = {}) {
  let ticket;
  try {
    ticket = JSON.parse(ticketText);
  } catch (error) {
    return {
      ok: false,
      reasons: [`Ticket JSON parse error: ${error.message}`, OFFLINE_DEMO_NOTE],
      fields: {},
    };
  }
  return verifyTicketObject(ticket, options);
}

/**
 * Fixture catalog ids for enum schemas.
 */
export function fixtureIds() {
  return DESK_FACTS.fixtures.map((f) => f.id);
}
