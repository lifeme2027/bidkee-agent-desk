# Bidkee Agent Desk — notes

## Reused as-is

- Browser runtime from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) `skills/agentify-website/runtime/` (copy; do not edit).
- `build_network.mjs` from the same skill (not bundled). Local serving uses the in-repo `scripts/serve.mjs`.
- Structural patterns from `examples/marrow_point_pizza_agentified/` (manifest shape, assistant slots, site-actions register pattern) without pizza branding or partner tools.
- Protocol name `nsdeploy` per runtime README.

## Demo limits

- Fixtures under `fixtures/` are synthetic, labeled `_demo: true`.
- `verifyTicketLocal` checks JSON shape, hex-like checkCode length, required string fields, date parseability, and optional email/phone **hint** match. It does **not** implement Bidkee.Client `BidkeeCanonical` commits, signatures, or revocation.
- No live call to `https://bidkee.com` in v1 (avoids claiming online success/failure without a real client).
- Assistant needs a visitor BYOK key; the verify panel does not.

## Next steps (if productizing)

1. Port or WASM-wrap Bidkee structure/checkCode helpers, or call a documented public HTTP API with honest error handling.
2. Host on HTTPS with the CORS headers the skill README describes for static hosts.
3. Optionally open `peer_policy` and wire real partner networks (not fake ones).
4. Add Node tests under `tests/` mirroring pizza’s action tests.
5. Record ≤2 minute YouTube demo and Devpost materials **only after** jun confirms registration/submit.

## Provenance

- Upstream agentic-web / agentify-website: Cognizant AI Lab, [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (see `runtime/LICENSE.txt`, Apache-2.0).
- Site chrome + desk logic: MIT in `LICENSE`.
