# AlyszAgent

A client-side chat interface served on the **Alagent Gateway** via a same-origin Vercel relay.

## Live

[https://alagent.vercel.app](https://alagent.vercel.app)

## How it works

The gateway's endpoints send no CORS headers, causing a browser to block the fetch. This project includes a serverless function (`/api/zen`) on Vercel that relays requests to the gateway, adds the allowed headers, and streams the response back. The upstream host and API key live only on the server (environment variables), never in the browser.

The frontend is static HTML with two modes:

- **Hero**: a simple chat interface.
- **Studio**: advanced interface with model picker and streaming.

All JavaScript is vanilla; no build step.

## Files

```
.
├── index.html           # landing page with hero and studio toggles
├── css/
│   └── style.css
├── js/
│   ├── hero.js
│   └── studio.js
├── api/
│   └── zen.js           # Vercel serverless relay (CommonJS)
├── vercel.json          # rewrite /zen/:path* -> /api/zen?path=:path*
└── AGENTS.md            # contributor + naming policy
```

## Deploy your own

1. Fork this repository.
2. Import it as a Vercel project (framework preset **Other**, Root Directory empty).
3. Add environment variables:
   - `ALAGENT_API_KEY` - gateway access key (required for chat)
   - `ALAGENT_UPSTREAM` - optional, overrides the default gateway base URL
4. Deploy. Redeploy after any env change.

## Notes

- Client requests use the relative path `/zen/v1/*`; `vercel.json` rewrites them to the relay, which maps `/v1/*` on the gateway.
- Never ship API keys in the client or the repo.

## License

MIT
