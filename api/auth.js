// /api/auth - Google sign-in without a database.
//
// The user's profile (name, email, picture) comes from their Google account
// on every login and is kept in a signed HttpOnly cookie, the same pattern as
// quota and library. Nothing is stored on a server.
//
// Endpoints (one function, selected by ?action=):
//   GET /api/auth?action=start&provider=google&next=/   -> redirect to Google
//   GET /api/auth?action=callback&code=...&state=...    -> finish, set cookie
//   GET /api/auth?action=me                             -> { user } or { user: null }
//   GET /api/auth?action=logout                         -> clear cookie
//
// Configuration (server-side only):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
// Authorized redirect URI in Google Cloud Console:
//   https://<your-domain>/api/auth/callback
//
// CommonJS on purpose, like the other functions.

const { pack, unpack } = require('./lib');

const USER_COOKIE = 'alagent_user';
const STATE_COOKIE = 'alagent_oauth';
const SESSION_DAYS = 30;

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_INFO = 'https://openidconnect.googleapis.com/v1/userinfo';

function origin(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
  return proto + '://' + host;
}

function redirect(res, url) {
  res.statusCode = 302;
  res.setHeader('Location', url);
  res.end();
}

function clearCookie(res, name) {
  const prev = res.getHeader('Set-Cookie');
  const list = prev ? (Array.isArray(prev) ? prev : [prev]) : [];
  list.push(name + '=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly');
  res.setHeader('Set-Cookie', list);
}

function safeNext(next) {
  const s = String(next || '');
  return s.startsWith('/') && !s.startsWith('//') ? s : '/';
}

async function exchange(code, redirectUri) {
  const body = new URLSearchParams({
    code,
    client_id: process.env.GOOGLE_CLIENT_ID,
    client_secret: process.env.GOOGLE_CLIENT_SECRET,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code'
  });
  const res = await fetch(GOOGLE_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });
  if (!res.ok) throw new Error('token ' + res.status);
  return res.json();
}

async function profile(accessToken) {
  const res = await fetch(GOOGLE_INFO, { headers: { Authorization: 'Bearer ' + accessToken } });
  if (!res.ok) throw new Error('userinfo ' + res.status);
  return res.json();
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const q = req.query || {};
  const action = String(q.action || 'me');
  const base = origin(req);
  const next = safeNext(q.next);

  if (action === 'start') {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) { redirect(res, base + '/?auth_error=not_configured'); return; }
    const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
    pack(STATE_COOKIE, { state, next }, res, 0.02); // ~28 minutes
    const u = new URL(GOOGLE_AUTH);
    u.searchParams.set('client_id', clientId);
    u.searchParams.set('redirect_uri', base + '/api/auth/callback');
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('scope', 'openid email profile');
    u.searchParams.set('state', state);
    u.searchParams.set('prompt', 'select_account');
    redirect(res, u.toString());
    return;
  }

  if (action === 'callback') {
    const saved = unpack(STATE_COOKIE, req);
    const code = String(q.code || '');
    const state = String(q.state || '');
    clearCookie(res, STATE_COOKIE);
    if (!saved || !code || saved.state !== state) { redirect(res, base + '/?auth_error=state'); return; }
    try {
      const tok = await exchange(code, base + '/api/auth/callback');
      const me = await profile(tok.access_token);
      pack(USER_COOKIE, {
        sub: String(me.sub || ''),
        email: String(me.email || ''),
        name: String(me.name || me.email || 'User'),
        picture: String(me.picture || ''),
        exp: Date.now() + SESSION_DAYS * 86400 * 1000
      }, res, SESSION_DAYS);
      redirect(res, base + safeNext(saved.next));
    } catch (e) {
      redirect(res, base + '/?auth_error=exchange');
    }
    return;
  }

  if (action === 'logout') {
    clearCookie(res, USER_COOKIE);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // me (default)
  const u = unpack(USER_COOKIE, req);
  const user = u && u.exp && Number(u.exp) > Date.now()
    ? { name: u.name, email: u.email, picture: u.picture }
    : null;
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ user, configured: !!process.env.GOOGLE_CLIENT_ID }));
};
