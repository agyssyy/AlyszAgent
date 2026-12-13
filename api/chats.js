// /api/chats - per-account chat history, no npm dependency.
//
// The user is identified by the signed Google session cookie set by
// /api/auth (user_id = the Google account id). Conversations live in
// Firestore, one document per chat at chats/<id>, reached over its REST API
// so this function only needs fetch. The service account stays server-side
// and the Firestore rules deny every client read/write.
//
// Endpoints (same URL, selected by ?action=):
//   GET  /api/chats?action=list            -> { items: [{ id, title, at }] }
//   GET  /api/chats?action=get&id=<id>     -> { chat: { id, title, convo } }
//   POST /api/chats  { id?, title, convo } -> { chat: { id, at } }
//   DELETE /api/chats?id=<id>             -> { ok: true }
//
// Configuration (server-side only), either:
//   FIREBASE_SERVICE_ACCOUNT  - the service-account JSON (one line)
// or FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY
// Rules: see db/firestore.rules

const { unpack } = require('./lib');

const MAX_CHATS = 50;
const MAX_BYTES = 300000;

function sa() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw) {
    try { return JSON.parse(raw); } catch (e) {
      try { return JSON.parse(Buffer.from(raw, 'base64').toString('utf8')); } catch (e2) { return null; }
    }
  }
  const project_id = process.env.FIREBASE_PROJECT_ID;
  const client_email = process.env.FIREBASE_CLIENT_EMAIL;
  let private_key = process.env.FIREBASE_PRIVATE_KEY;
  if (!project_id || !client_email || !private_key) return null;
  private_key = private_key.replace(/\\n/g, '\n');
  return { project_id, client_email, private_key };
}

let tokenCache = { key: '', token: '', exp: 0 };

// OAuth2 access token for the Firestore REST API, from the service account
// (JWT bearer grant, RS256 signed with crypto - no google-auth library).
async function fsToken(account) {
  const crypto = require('crypto');
  const now = Math.floor(Date.now() / 1000);
  const cacheKey = account.client_email + '|' + account.project_id;
  if (tokenCache.key === cacheKey && tokenCache.exp > now + 60) return tokenCache.token;

  const b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
  const header = b64({ alg: 'RS256', typ: 'JWT' });
  const claim = b64({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  });
  const sig = crypto.createSign('RSA-SHA256').update(header + '.' + claim).sign(account.private_key).toString('base64url');
  const jwt = header + '.' + claim + '.' + sig;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=' + encodeURIComponent(jwt)
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new Error('auth ' + res.status + ' ' + String(j.error_description || j.error || '').slice(0, 120));
  tokenCache = { key: cacheKey, token: j.access_token, exp: now + Number(j.expires_in || 3600) };
  return tokenCache.token;
}

// Firestore document fields <-> plain JS.
const toVal = v => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toVal) } };
  if (typeof v === 'object') return { mapValue: { fields: toFields(v) } };
  return { stringValue: String(v) };
};
const toFields = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toVal(v)]));
const fromVal = v => {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromVal);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  return null;
};
const fromFields = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromVal(v)]));

const DOCS = 'chats';

async function fs(path, opt, account) {
  const token = await fsToken(account);
  const res = await fetch('https://firestore.googleapis.com/v1/projects/' + account.project_id + '/databases/(default)/documents/' + path, Object.assign({}, opt, {
    headers: Object.assign({ Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, (opt && opt.headers) || {})
  }));
  const text = await res.text();
  if (res.status === 404 || res.status === 204) return null;
  if (!res.ok) throw new Error('db ' + res.status + ' ' + text.slice(0, 160));
  return text ? JSON.parse(text) : null;
}

function cleanConvo(convo) {
  if (!Array.isArray(convo)) return null;
  const out = convo
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map(m => ({ role: m.role, content: m.content.slice(0, 20000) }));
  return out.length ? out : null;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const json = (code, obj) => {
    res.statusCode = code;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(obj));
  };

  const u = unpack('alagent_user', req);
  if (!u || !u.sub || !u.exp || Number(u.exp) <= Date.now()) return json(401, { error: 'auth' });
  const account = sa();
  if (!account) return json(503, { error: 'db_not_configured' });

  const user = String(u.sub);
  const q = req.query || {};
  const action = String(q.action || 'list');

  try {
    if (req.method === 'GET' && action === 'get') {
      const id = String(q.id || '');
      if (!id) return json(400, { error: 'id' });
      const doc = await fs(DOCS + '/' + encodeURIComponent(id), {}, account);
      const f = doc && fromFields(doc.fields);
      if (!f || f.user_id !== user) return json(200, { chat: null });
      return json(200, { chat: { id, title: f.title || 'Chat', convo: f.convo || [] } });
    }

    if (req.method === 'GET') {
      const list = await fs(DOCS, { method: 'GET' }, account);
      const docs = ((list && list.documents) || [])
        .map(d => ({ id: decodeURIComponent(String(d.name).split('/').pop()), ...fromFields(d.fields) }))
        .filter(d => d.user_id === user)
        .sort((a, b) => (b.updated_ms || 0) - (a.updated_ms || 0))
        .slice(0, MAX_CHATS);
      return json(200, { items: docs.map(d => ({ id: d.id, title: d.title || 'Chat', at: d.updated_ms || 0 })) });
    }

    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
      const convo = body && cleanConvo(body.convo);
      if (!body || !convo) return json(400, { error: 'bad_body' });
      const title = String(body.title || 'Chat').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Chat';
      const bytes = Buffer.byteLength(JSON.stringify(convo));
      if (bytes > MAX_BYTES) return json(413, { error: 'too_big' });
      let id = typeof body.id === 'string' && /^[a-z0-9-]{6,64}$/i.test(body.id) ? body.id : '';
      if (!id) id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

      // Never let one account overwrite another account's chat id.
      const own = await fs(DOCS + '/' + encodeURIComponent(id), {}, account);
      const of = own && fromFields(own.fields);
      if (of && of.user_id !== user) return json(409, { error: 'id_taken' });

      const now = Date.now();
      await fs(DOCS + '/' + encodeURIComponent(id) + '?updateMask.fieldPaths=user_id&updateMask.fieldPaths=title&updateMask.fieldPaths=convo&updateMask.fieldPaths=updated_ms', {
        method: 'PATCH',
        body: JSON.stringify({ fields: toFields({ user_id: user, title, convo, updated_ms: now }) })
      }, account);

      // Keep only the newest MAX_CHATS conversations per account.
      const list = await fs(DOCS, { method: 'GET' }, account);
      const mine = ((list && list.documents) || [])
        .map(d => ({ id: decodeURIComponent(String(d.name).split('/').pop()), ...fromFields(d.fields) }))
        .filter(d => d.user_id === user)
        .sort((a, b) => (b.updated_ms || 0) - (a.updated_ms || 0));
      for (const old of mine.slice(MAX_CHATS)) {
        await fs(DOCS + '/' + encodeURIComponent(old.id), { method: 'DELETE' }, account);
      }
      return json(200, { chat: { id, at: now } });
    }

    if (req.method === 'DELETE') {
      const id = String(q.id || '');
      if (!id) return json(400, { error: 'id' });
      const doc = await fs(DOCS + '/' + encodeURIComponent(id), {}, account);
      const f = doc && fromFields(doc.fields);
      if (f && f.user_id === user) await fs(DOCS + '/' + encodeURIComponent(id), { method: 'DELETE' }, account);
      return json(200, { ok: true });
    }

    return json(405, { error: 'method' });
  } catch (e) {
    return json(500, { error: 'db', detail: String(e.message || e).slice(0, 200) });
  }
};
