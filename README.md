# AlyszAgent

A client‑side chat interface that works with the OpenCode AI platform (or any OpenAI‑compatible provider) via a same‑origin Vercel relay.

## Live demo

[https://alyszagent.vercel.app](https://alyszagent.vercel.app)

## How it works

The `opencode.ai/zen/*` endpoints do not send CORS headers, causing the browser to block the fetch. This project includes a serverless function (`/api/zen`) on Vercel that relays requests to the upstream API, adding the necessary CORS headers and streaming the response back.

The frontend is a static HTML page with two modes:
- **Hero mode**: a simple chat interface.
- **Studio mode**: a more advanced interface with model selection.

All JavaScript is vanilla, no build step.

## Files

```
.
├── index.html           # landing page with hero and studio toggles
├── css/
│   └── style.css        # styles
├── js/
│   ├── hero.js          # logic for hero mode
│   └── studio.js        # logic for studio mode
├── api/
│   └── zen.js           # Vercel serverless function (Node.js)
└── vercel.json          # rewrite rules to map /zen/* to /api/zen
```

## Deploy your own

1. Fork this repository.
2. Import it as a Vercel project (framework preset **Other**).
3. Add the following environment variable to your Vercel project:
   - `HAROUTER_API_KEY` – your API key for the provider (if you want to use a provider other than the default public endpoint). The relay uses `api.harouter.my.id` as upstream by default; you can change the upstream URL by setting `HAROUTER_UPSTREAM`.
4. That's it! The site will be live at your Vercel URL.

## Notes

- The public free tier of `opencode.ai` is rate‑limited. For unlimited usage, supply your own API key.
- The relay function expects the upstream to be OpenAI‑compatible; it strips the `/zen/` prefix and sends the request to `/v1/`.

## License

MIT
