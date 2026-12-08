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
2. Host on HTTPS with the CORS headers the skill README describes for static hosts. Header configs: root `_headers` plus `hosting/`; check with `npm run check:hosted -- https://<host>/`.
3. Optionally open `peer_policy` and wire real partner networks (not fake ones).
4. ~~Add Node tests under `tests/`~~ Done: `tests/` with `npm test` (fixtures, site actions / `website_*` tools, JSON artifacts, forbidden scan, hosted-header checker, M3 accessibility/design checks).
5. Record ≤2 minute YouTube demo and Devpost materials **only after** jun confirms registration/submit.

## Provenance

- Upstream agentic-web / agentify-website: Cognizant AI Lab, [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (see `runtime/LICENSE.txt`, Apache-2.0).
- Site chrome + desk logic: MIT in `LICENSE`.

## Accessibility and design notes (M3)

- The verify panel uses a single polite live region (`#verify-status`, `role="status"`). The result box is a labelled region (`role="region"`, `aria-labelledby="verify-result-heading"`) and is not itself live, so each change is announced once.
- Accent colour changed from `#1aa39a` to `#0d6b64` (eyebrow and brand text were about 2.7–3.1:1). Form-control borders use `--control-border: #5f8f9b` (≥ 3:1).
- `runtime/` is unchanged; assistant control borders are restyled from `styles.css`.
- The hero has a Chinese subtitle (`p.subtitle-zh`). Whether to keep it is pending jun's decision (challenge: submission materials in English).
