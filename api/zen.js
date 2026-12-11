// /api/zen - same-origin relay for https://api.harouter.my.id/v1/*
//
// opencode.ai sends no CORS headers on /zen/* and answers OPTIONS with 404, so
// a browser discards the fetch() reply before it reaches the app: the request
// never fails, the upstream answers, yet the page sees only a blocked fetch.
// Relaying over the same origin restores the body and lets the page keep its
// existing relative /zen/* request path.
//
// vercel.json rewrites /zen/:path* to /api/zen?path=:path*, so the upstream
// path arrives in req.query.path (falling back to the raw URL for direct hits).
//
// CommonJS on purpose: Vercel's Node runtime treats a bare .js file as
// CommonJS unless package.json sets "type": "module".
//
// Now uses HAROUTER API (needs API key from environment) as upstream, with
// mapping from /zen/v1/* to /v1/*.

const UPSTREAM = process.env.HAROUTER_UPSTREAM || 'https://api.harouter.my.id';
const API_KEY = process.env.HAROUTER_API_KEY || '';

async function readBody(req) {
  // Vercel may hand the body over pre-parsed (object) or raw (Buffer/string).
  if (req.body != null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return JSON.stringify(req.body);
  }
  if (req.body != null) return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return chunks.length ? Buffer.concat(chunks) : undefined;
}

async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Accept,Authorization,x-opencode-client');
    res.status(204).end();
    return;
  }

  // Path from the rewrite (?path=v1/models&...), else from the raw URL so a
  // direct /api/zen/v1/models still works.
  let path = '';
  if (req.query && req.query.path != null) {
    path = Array.isArray(req.query.path) ? req.query.path.join('/') : String(req.query.path);
  } else {
    path = (req.url || '/').split('?')[0].replace(/^\/+/, '').replace(/^(?:api\/)?zen\/?/, '');
  }
  path = path.replace(/^\/+/, '');

  // Rebuild the query string, dropping the routing-only ?path=.
  const rawQuery = (req.url || '').includes('?') ? (req.url || '').split('?').slice(1).join('?') : '';
  const params = new URLSearchParams(rawQuery);
  params.delete('path');
  const qs = params.toString() ? '?' + params.toString() : '';

  // The client expects /zen/v1/..., but we send to /v1/... of HAROUTER.
  // Remove leading 'v1/' if present (path may be 'v1/...')
  let upstreamPath = path.replace(/^v1\//, '');
  if (upstreamPath.startsWith('zen/')) upstreamPath = upstreamPath.slice(4);
  if (!upstreamPath) upstreamPath = '';
  const upstreamUrl = `${UPSTREAM}/v1/${upstreamPath}${qs}`;

  const headers = {
    'Content-Type': req.headers['content-type'] || 'application/json',
    Accept: req.headers.accept || 'text/event-stream',
    Authorization: API_KEY ? `Bearer ${API_KEY}` : 'Bearer public',
    'x-opencode-client': req.headers['x-opencode-client'] || 'desktop'
  };

  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req);

  let upstream;
  try {
    upstream = await fetch(upstreamUrl, { method: req.method, headers, body });
  } catch (err) {
    res.setHeader('Content-Type', 'application/json');
    res.status(502).send(JSON.stringify({ type: 'error', message: 'Upstream unreachable' }));
    return;
  }

  // Copy upstream headers except those that Node/Express wants to set.
  for (const [k, v] of upstream.headers) {
    if (['connection','keep-alive','transfer-encoding','content-length','content-encoding','date','server','cf-ray'].includes(k.toLowerCase())) continue;
    res.setHeader(k, v);
  }
  if (!upstream.headers.get('content-type')) res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.status(upstream.status);

  // Stream the response body.
  if (!upstream.body) {
    res.end();
    return;
  }
  try {
    const reader = upstream.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
    res.end();
  } catch (err) {
    if (typeof res.destroy === 'function') res.destroy();
    else res.end();
  }
}

module.exports = handler;
