# AlyszAgent

A single-page studio for chatting with OpenCode's free public model endpoint.

## Layout

| Path | Role |
| --- | --- |
| `index.html` | page markup |
| `css/style.css` | all styling |
| `js/hero.js` | landing-page behaviour |
| `js/studio.js` | studio panel, model picker, streaming chat |
| `api/zen.js` | same-origin relay for `/zen/*` (Vercel function) |
| `vercel.json` | rewrite `/zen/:path*` to the relay |

## Deploy

Static files plus one serverless function, no build step:

```bash
npx vercel
```

or import this repository on https://vercel.com/new.

`api/zen.js` exists because `opencode.ai` sends no CORS headers on
`/zen/*`, so a browser cannot read the reply from a standalone page.
`vercel.json` forwards `/zen/:path*` to it as `?path=:path*`, and the
function relays the request to `https://opencode.ai/zen/` with the
public `Authorization: Bearer public` header.

## Run locally

```bash
python3 -m http.server 8765   # static preview (chat needs the function)
```

The chat only works when `/zen/*` is served by the relay, i.e. on
Vercel or behind a local proxy.

## Status

Relay (`api/zen.js`) routes `/zen/*` to `https://opencode.ai/zen/*`
on Vercel; the deployed build must include the `api/` folder for the
studio chat to reach the model endpoint.
