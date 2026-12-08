# hosting/ — M2 / P0-4 draft hosting configuration (NOT DEPLOYED)

Nothing in this folder enables hosting. There is no GitHub Pages / Netlify / Cloudflare /
Vercel project, workflow or token. Public hosting needs jun's explicit approval.

| File | Target platform | How it would be used (only after approval) |
|---|---|---|
| `_headers` | Cloudflare Pages, Cloudflare Workers static assets, Netlify | copy to the root of the published directory (repo root here, since the site is the repo root) |
| `vercel.json` | Vercel (Hobby) | copy to the repo root (draft marker is in `hosting/README.md`; `$comment` is not a valid vercel.json key) |

Verify any deployment with the read-only checker:

```
node scripts/check-hosted.mjs                       # local self-check via scripts/serve.mjs
node scripts/check-hosted.mjs https://<host>/       # hosted site (GET/HEAD/OPTIONS only)
```

Platform comparison: see the M2 hosting options document delivered with the handoff docs (outside this repo).
