// Actions shared with other agent sites through the action bridge.
// v1 peer_policy is closed (no partners wired). Still expose a public read of desk facts.
import { DESK_FACTS } from "../desk-data.js";
import { trustedHtml } from "../runtime/trusted-types.js";

class BridgeActions {
  /** No partner origins in v1; public facts may use EVERY_SITE. */
  static CALLERS = [];
  static EVERY_SITE = ["*"];
  static PAGE = new URL("../index.html", import.meta.url).href;

  static registerActions(actions) {
    actions.register(BridgeActions.readStateAction());
  }

  static readStateAction() {
    return {
      name: "get_desk_state",
      description:
        "Read public Bidkee Agent Desk facts: what Bidkee is, links, disclaimers, DEMO fixture names, and what this desk cannot do. Changes nothing. Does not include a visitor's pasted ticket or last verification from another tab.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: BridgeActions.readState,
    };
  }

  static async readState() {
    const page = await BridgeActions.readPage(BridgeActions.PAGE);
    const hero = page.querySelector("#welcome")?.textContent?.trim() || "";
    return {
      brand: DESK_FACTS.brand,
      tagline: DESK_FACTS.tagline,
      whatIsBidkee: [...DESK_FACTS.whatIsBidkee],
      links: { ...DESK_FACTS.links },
      disclaimers: [...DESK_FACTS.disclaimers],
      cannotDo: [...DESK_FACTS.cannotDo],
      fixtures: DESK_FACTS.fixtures.map((f) => ({ id: f.id, summary: f.summary })),
      pageHero: hero,
      lastVerification: null,
      note: "Bridge read returns public facts only; per-visitor verification state stays on the page.",
    };
  }

  static async readPage(url) {
    if (typeof DOMParser === "undefined") {
      throw new Error("Reading the site's page needs a browser.");
    }
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`The site's page answered ${response.status}.`);
    }
    const page = new DOMParser().parseFromString(trustedHtml(await response.text()), "text/html");
    const base = page.createElement("base");
    base.href = url;
    page.head.prepend(base);
    return page;
  }
}

export const registerActions = BridgeActions.registerActions;
