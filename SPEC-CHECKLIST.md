# Open Agentic Web MVP — Bidkee Agent Desk conformance checklist

Source profile: Cognizant AI Lab *Minimum Viable Specification for a Worldwide Agentic Web* (MVP Profile 0.3), plus agentify-website skill practice.

| MVP / skill must | Covered? | Where |
| --- | --- | --- |
| Publish agent-site manifest (`agent-manifest.json`) | Yes | `agent-manifest.json` |
| Resolved data-only network artifact | Yes | `bidkee_agent_desk.network.json` (built from `.hocon`) |
| Front agent named in manifest | Yes | `bidkee_desk_assistant` |
| Browser JS runtime executes the graph | Yes | `runtime/` (copied unchanged from agentify-website) |
| Pluggable inference + visitor BYOK | Yes | `llm_router` Otari + `deployment.direct_byok: true`; settings slot in UI |
| Site-provided default model | Yes | `llm_config.model_name` in network |
| `website_*` tools from page actions | Yes | `get_desk_state`, `load_demo_fixture`, `verify_ticket_local`, `clear_verification` |
| Interactive UI works without assistant | Yes | Local verify panel in `index.html` + `script.js` |
| Peer-policy metadata | Yes | `peer_policy.mode: closed`; `allowed_peers: []` |
| Peer-link / linking export | Yes | `linking.exports` for `bidkee_agent_desk` |
| CORS-friendly static serve | Yes | `scripts/serve.mjs` (in-repo; CORS `*` on public artifacts) |
| Discovery files | Yes | `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json` |
| Action bridge for callers | Yes | `bridge/action-bridge.html` + `bridge/bridge-actions.js` (public `get_desk_state`) |
| Grounding: no invented verification success | Yes | HOCON `grounding_rules` |
| No passwords / cards / seeds collected | Yes | UI + instructions; tools omit secrets |
| Self-contained static deployment | Yes | `deployment.mode: static`, `self_contained_runtime: true` |

## Gaps / intentional limits

| Item | Status |
| --- | --- |
| Live Bidkee.com cryptographic verify | **Not implemented** — offline DEMO structure/contact check only |
| Partner agent sites | **Skipped in v1** — closed peer policy |
| Public MCP facade | `available: false` (static bundle) |
| Production hosting / HTTPS / Devpost submit | Header configs in the repo: root `_headers` (Cloudflare Pages / Netlify), `hosting/_headers`, `hosting/vercel.json`; read-only checker `scripts/check-hosted.mjs` (`npm run check:hosted`). No public URL is recorded in this checklist. Public push, hosting and Devpost submit need jun's approval |
| Automated tests | `npm test` (Node built-in test runner via `scripts/run-tests.mjs`), `npm run scan:forbidden` |
| Accessibility (WCAG 2.1 AA targets) | Skip link, labelled sections/fields, one `role="status"` live region for the verify panel, two-tone focus ring, darker accent colour, PASS/FAIL text + icon |
| Full BidkeeCanonical commit verification in JS | **Not ported** — see NOTES |
