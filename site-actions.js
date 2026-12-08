// Registers Bidkee Agent Desk operations with the agent runtime.
import { App } from "./script.js";
import { fixtureIds } from "./desk-data.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.loadDemoFixtureAction());
    actions.register(SiteActions.verifyTicketLocalAction());
    actions.register(SiteActions.clearVerificationAction());
  }

  static readStateAction() {
    return {
      name: "get_desk_state",
      description:
        "Read desk facts (what Bidkee is, links, disclaimers), DEMO fixture names, whether ticket text is loaded, contact fields present, and the last local verification summary (ok, reasons, fields). Call it before answering about Bidkee, this desk, or the current verification. Call it again each turn that needs fresh state: the visitor can also use the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.readState,
    };
  }

  static readState() {
    return App.page.getState();
  }

  static loadDemoFixtureAction() {
    return {
      name: "load_demo_fixture",
      description:
        "Call only when the visitor asks to load a DEMO ticket. Loads a named synthetic fixture into the ticket textarea and clears the previous verification result. Returns ok and fixture summary, or ok false with a reason. Does not verify.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["fixtureId"],
        properties: {
          fixtureId: {
            type: "string",
            enum: fixtureIds(),
            description: "DEMO fixture id from website_get_desk_state.",
          },
        },
      },
      execute: SiteActions.loadDemoFixture,
    };
  }

  static loadDemoFixture(args) {
    return App.page.loadDemoFixture(args);
  }

  static verifyTicketLocalAction() {
    return {
      name: "verify_ticket_local",
      description:
        "Run the page's offline DEMO structure and contact-match checks on the current ticket JSON (or ticketJson you pass). Optional email, phone, and checkCode are matched locally against ticket hints. Returns {ok, reasons[], fields{}}. Never invent success: report ok and reasons exactly. Does not call Bidkee.com and does not verify signatures.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          ticketJson: {
            type: "string",
            maxLength: 200000,
            description: "Optional ticket JSON text. If omitted, uses the textarea contents.",
          },
          email: {
            type: "string",
            maxLength: 200,
            description: "Optional email to match against the ticket email hint.",
          },
          phone: {
            type: "string",
            maxLength: 40,
            description: "Optional phone to match against the ticket phone hint.",
          },
          checkCode: {
            type: "string",
            maxLength: 200,
            description: "Optional checkCode the visitor entered; compared to ticket.checkCode.",
          },
        },
      },
      execute: SiteActions.verifyTicketLocal,
    };
  }

  static verifyTicketLocal(args) {
    return App.page.verifyTicketLocal(args || {});
  }

  static clearVerificationAction() {
    return {
      name: "clear_verification",
      description:
        "Clear the last verification result and, by default, the ticket textarea and contact fields. Call when the visitor asks to reset the desk.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          clearTicket: {
            type: "boolean",
            description: "If false, keep ticket/contact text and only clear the result. Default true.",
          },
        },
      },
      execute: SiteActions.clearVerification,
    };
  }

  static clearVerification(args) {
    return App.page.clearVerification(args || {});
  }
}

export const registerActions = SiteActions.registerActions;
