# Bidkee Agent Desk

Unofficial static demo: an **Open Agentic Web** site themed as a Bidkee identity / ticket verification desk.

- Manual **offline** structure / contact checks work **without** an LLM.
- The embedded assistant uses the agentify-website **browser runtime** (unchanged copy, see [Upstream runtime](#upstream-runtime)) with **BYOK** (bring your own key).
- Not affiliated with Cognizant. Not a Bidkee official product. Demo / unaudited. Not legal identity advice.
- Fixtures are synthetic `DEMO` tickets — not real credentials.

## Requirements

- Node.js 22+
- A normal modern browser

Do **not** open `index.html` as `file://`. ES module imports and the runtime need an HTTP(S) origin.

## Serve locally

From the repo root, run the bundled static server. It sends `Access-Control-Allow-Origin: *` on the public agent artifacts (`agent-manifest.json`, `bidkee_agent_desk.network.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`) and this Content-Security-Policy on `runtime/sandbox-worker.js`:

```
default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'
```

```bash
git clone https://github.com/lifeme2027/bidkee-agent-desk.git
cd bidkee-agent-desk
node scripts/serve.mjs --port 8080
# or: npm run serve -- --port 8080
```

Then open <http://127.0.0.1:8080/>.

There are no npm dependencies; `npm install` is not needed.

## Tests and checks

```bash
npm test              # unified test runner (scripts/run-tests.mjs -> node --test on tests/**/*.mjs)
npm run scan:forbidden  # credential-shaped strings and banned account names used as push remotes
npm run check:hosted  # read-only header check against the local scripts/serve.mjs (status, CORS *, worker CSP)
```

`npm run check:hosted -- https://<host>/` checks a hosted site with GET/HEAD/OPTIONS only. No public URL is recorded in this README; see [HTTPS hosting and CORS](#https-hosting-and-cors).

## Try without an LLM

1. Open the site.
2. Click **Load DEMO: valid shape** (or paste ticket JSON). Five DEMO fixtures are available: valid shape, mismatch, missing field, unparseable date, checkCode mismatch.
3. Optionally keep the filled email; click **Verify locally**.
4. The status line and the **Result** area show a local `PASS (local DEMO)` or `FAIL (local DEMO)` with an icon (✓ / ✕), the reasons, and the parsed fields.
5. **Clear** resets the form and the result.

The whole flow works with the keyboard only (Tab / Shift+Tab, Enter or Space).

This is an **offline DEMO structure / contact check**. It checks JSON shape, `_demo: true`, `protocolVersion`, checkCode shape and match, required fields, date parseability and email/phone hint match. It does **not** verify signatures, extension commits, or revocation, and it is **not** a Bidkee.com cryptographic verdict.

## Try the assistant (BYOK)

1. The assistant section shows **“Assistant needs your AI provider key.”** until you add one. The **Local verify** panel works without a key.
2. Open **⚙ AI model settings** in the assistant section (it opens automatically when no key is set).
3. Enter **your own** provider key (the manifest's default router is Otari), or use **Connect with Otari** / **Connect with OpenRouter**. Prefer a key with a low spending limit.
4. Sample queries:
   - What can this desk verify?
   - Load the demo ticket and verify it locally
   - Explain why a checkCode matters in Bidkee
5. **After use, clear the saved setup:** open **⚙ AI model settings** → **Advanced settings (optional)** → **Delete setup**, and close the tab.

**Never** commit API keys. The runtime keeps saved setups in the browser's `localStorage`; on loopback hosts (`localhost` / `127.0.0.1`) only, it also mirrors them to a host cookie; the setup applied in a tab is kept in that tab's `sessionStorage`. No key is stored in this repository.

## HTTPS hosting and CORS

Other agent sites must be able to read the public agent artifacts cross-origin, so a public host must send `Access-Control-Allow-Origin: *` on those files, and the worker CSP above on `runtime/sandbox-worker.js` (it must be an HTTP response header; a `<meta>` tag does not apply to workers).

- `_headers` (repo root) — header rules for Cloudflare Pages / Netlify (same rules as `scripts/serve.mjs`).
- `hosting/_headers` — earlier draft of the same rules for Cloudflare Pages, Cloudflare Workers static assets and Netlify.
- `hosting/vercel.json` — draft header rules for Vercel.
- `hosting/README.md` — how the drafts would be used.

No public HTTPS URL is documented in this README. GitHub Pages cannot set custom response headers, so it cannot guarantee the worker CSP. Verify any deployment with `npm run check:hosted -- https://<host>/`.

## Accessibility

- Skip link **Skip to local verify**; landmarks and `aria-labelledby` on each section; labelled form fields.
- One polite live region for the verify panel (`#verify-status`, `role="status"`) announces fixture loaded, verification finished (PASS/FAIL and reason count) and cleared.
- Visible two-tone keyboard focus indicator; sticky header offset so anchor targets are not hidden.
- Text colours target WCAG 2.1 AA (4.5:1); form control borders target 3:1.
- PASS/FAIL is shown with text and an icon, not by colour alone.

## Rebuild the network

The published network JSON is already built. If you edit `bidkee_agent_desk.hocon` or `agent-manifest.json`, rebuild it with `build_network.mjs` from the upstream [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) repo (not bundled here), for example cloned next to this one:

```bash
# from the repo root
node ../agentic-web/skills/agentify-website/scripts/build_network.mjs \
  bidkee_agent_desk.hocon --manifest agent-manifest.json
```

Do not hand-edit `bidkee_agent_desk.network.json`, `.well-known/*`, or `bridge/action-bridge.html` / `bridge/agent-manifest.json`.

## Upstream runtime

The browser runtime in `runtime/` is copied unchanged from the agentify-website skill of
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web), which is itself based on the nsdeploy browser runtime (Apache-2.0, see `runtime/LICENSE.txt` and `runtime/README.md`).
`scripts/serve.mjs` is a small separate reimplementation of that skill's static-server header policy; the upstream server is not bundled.
This project is an unofficial demo and is **not affiliated with Cognizant**.

See `SPEC-CHECKLIST.md` for the MVP conformance checklist and `NOTES.md` for limits and next steps.

## Known limits

- No public HTTPS URL is documented here.
- Offline DEMO check only; no live Bidkee.com call, no cryptographic verification.
- Peer policy is `closed`; no partner agent sites in v1. The action bridge shares only the read-only `get_desk_state` action.
- The public MCP facade is `available: false` (static bundle).
- The assistant needs a real provider key to answer; the LLM-driven tool flow has not been demonstrated with a live model in this repository's checks.

## License

- Site code outside `runtime/`: MIT (`LICENSE`)
- Bundled runtime: Apache-2.0 (`runtime/LICENSE.txt`)
