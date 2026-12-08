// Zero-dependency minimal DOM stub for Node tests (no jsdom / happy-dom).
//
// It models only what script.js touches on the verify panel: elements addressed by
// "#id" and "[data-load-fixture]", input/textarea .value, textContent, innerHTML,
// dataset, attributes, click listeners, and document.createElement for list items.
// The element list (ids, fixture buttons) is parsed from index.html so the stub
// follows the real markup.
import { readFileSync } from "node:fs";

class MiniElement {
  constructor(tagName, attrs = {}) {
    this.tagName = String(tagName).toUpperCase();
    this.attrs = { ...attrs };
    this.children = [];
    this.listeners = new Map();
    this.text = "";
    this.html = "";
    if (this.tagName === "TEXTAREA" || this.tagName === "INPUT") this.value = "";
    const el = this;
    this.dataset = new Proxy({}, {
      get(_, prop) {
        const key = `data-${String(prop).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
        return el.attrs[key];
      },
      set(_, prop, value) {
        const key = `data-${String(prop).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
        el.attrs[key] = String(value);
        return true;
      },
    });
  }

  get id() {
    return this.attrs.id;
  }

  get textContent() {
    return this.text;
  }

  set textContent(value) {
    this.text = String(value);
    this.html = escapeText(this.text);
    this.children = [];
  }

  get innerHTML() {
    if (this.children.length) return this.children.map((c) => c.outerHTML).join("");
    return this.html;
  }

  set innerHTML(value) {
    this.html = String(value);
    this.text = stripTags(this.html);
    this.children = [];
  }

  get outerHTML() {
    const tag = this.tagName.toLowerCase();
    return `<${tag}>${this.innerHTML}</${tag}>`;
  }

  getAttribute(name) {
    return Object.hasOwn(this.attrs, name) ? this.attrs[name] : null;
  }

  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }

  append(...nodes) {
    this.children.push(...nodes);
  }

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }

  /** Dispatch a click like a visitor pressing the button; waits for async handlers. */
  async click() {
    const event = { type: "click", target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    for (const listener of this.listeners.get("click") || []) {
      await listener(event);
    }
    return event;
  }
}

function escapeText(text) {
  return String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function stripTags(html) {
  return String(html)
    .replace(/<[^>]*>/g, " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replace(/\s+/g, " ")
    .trim();
}

function parseAttrs(source) {
  const attrs = {};
  for (const m of source.matchAll(/([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  }
  return attrs;
}

/**
 * Build a document stub whose elements come from the given HTML file.
 * Supports selectors "#id" and "[data-load-fixture]".
 */
export function createDocumentFromHtml(htmlPath) {
  const html = readFileSync(htmlPath, "utf8");
  const elements = [];
  for (const m of html.matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
    const attrs = parseAttrs(m[2]);
    if (attrs.id || Object.hasOwn(attrs, "data-load-fixture")) {
      elements.push(new MiniElement(m[1], attrs));
    }
  }
  const document = {
    readyState: "complete",
    elements,
    querySelector(selector) {
      if (selector.startsWith("#")) return elements.find((e) => e.id === selector.slice(1)) || null;
      const attr = selector.match(/^\[([\w-]+)\]$/);
      if (attr) return elements.find((e) => Object.hasOwn(e.attrs, attr[1])) || null;
      throw new Error(`mini-dom: unsupported selector ${selector}`);
    },
    querySelectorAll(selector) {
      const attr = selector.match(/^\[([\w-]+)\]$/);
      if (attr) return elements.filter((e) => Object.hasOwn(e.attrs, attr[1]));
      throw new Error(`mini-dom: unsupported selector ${selector}`);
    },
    createElement(tagName) {
      return new MiniElement(tagName);
    },
    addEventListener() {},
  };
  return document;
}
