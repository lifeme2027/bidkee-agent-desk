# Bidkee Agent Desk

Unofficial static demo: an **Open Agentic Web** site themed as a Bidkee identity / ticket verification desk.

- Manual **offline** structure / contact checks work **without** an LLM.
- The embedded assistant uses the Cognizant agentify-website **browser runtime** (unchanged) with **BYOK**.
- Not affiliated with Cognizant. Demo / unaudited. Not legal identity advice.
- Fixtures are synthetic `DEMO` tickets — not real credentials.

## Requirements

- Node.js 22+
- A normal browser

Do **not** open `index.html` as `file://`. Module imports and the runtime need an HTTP origin.

## Serve locally

From the repo root, run the bundled static server. It sends `Access-Control-Allow-Origin: *` on the public agent artifacts (`agent-manifest.json`, the network JSON, `links.json`, `agent-mcp.json`, `.well-known/*`) and the worker CSP on `runtime/sandbox-worker.js`:

```bash
git clone https://github.com/lifeme2027/bidkee-agent-desk.git
cd bidkee-agent-desk
node scripts/serve.mjs --port 8080
```

Then open <http://127.0.0.1:8080/>.

Quick checks:

```bash
curl -sS -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/agent-manifest.json
curl -sS -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/bidkee_agent_desk.network.json
```

## Try without an LLM

1. Open the site.
2. Click **Load DEMO: valid shape** (or paste fixture JSON).
3. Optionally keep the filled email; click **Verify locally**.
4. Expect a local PASS/FAIL with reasons. This is **not** a Bidkee.com cryptographic verdict.

## Try the assistant (BYOK)

1. Open **⚙ AI model settings** in the assistant section.
2. Enter **your own** provider key (Otari default router in the manifest). Prefer a low spending limit on localhost.
3. Sample queries:
   - What can this desk verify?
   - Load the demo ticket and verify it locally
   - Explain why a checkCode matters in Bidkee
4. Afterward, clear saved setup and close the tab if you stored a key on localhost.

**Never** commit API keys. Keys stay in the browser BYOK panel / local cookie only.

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
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (Apache-2.0).
`scripts/serve.mjs` is a small separate reimplementation of that skill's static-server header policy; the upstream server is not bundled.
This project is an unofficial demo and is **not affiliated with Cognizant**.

See `SPEC-CHECKLIST.md` for the MVP conformance checklist and `NOTES.md` for limits and next steps.

## License

- Site code you see outside `runtime/`: MIT (`LICENSE`)
- Bundled runtime: see `runtime/LICENSE.txt` (upstream Cognizant / nsdeploy agentify runtime)
