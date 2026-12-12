// Shared helpers for AlyszAgent payment/usage functions.
// State lives in signed cookies (HMAC-SHA256) so no database is needed;
// a tampered cookie simply fails verification and falls back to free limits.

const crypto = require('crypto');

const SECRET = process.env.ALAGENT_SIGN_SECRET || process.env.HAROUTER_SIGN_SECRET
  || Buffer.from('YWxhZ2VudC1kZWZhdWx0LXNpZ24tc2VjcmV0', 'base64').toString('utf8');

function sign(value) {
  return crypto.createHmac('sha256', SECRET).update(value).digest('base64url');
}

function pack(name, value, res, maxAgeDays) {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
  const cookie = `${name}=${payload}.${sign(payload)}; Path=/; Max-Age=${maxAgeDays * 86400}; SameSite=Lax; HttpOnly`;
  const prev = res.getHeader('Set-Cookie');
  const list = prev ? (Array.isArray(prev) ? prev : [prev]) : [];
  list.push(cookie);
  res.setHeader('Set-Cookie', list);
}

// Returns the decoded value or null when the cookie is absent/tampered.
function unpack(name, req) {
  const raw = (req.headers.cookie || '')
    .split(';').map(s => s.trim())
    .find(c => c.startsWith(name + '='));
  if (!raw) return null;
  const [payload, mac] = raw.slice(name.length + 1).split('.');
  if (!payload || !mac) return null;
  try {
    if (sign(payload) !== mac) return null;
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch { return null; }
}

// Free daily quota is drawn once per user from 3..15 and derived from the uid
// so it is stable across requests without any storage.
function freeQuota(uid) {
  const h = crypto.createHash('sha256').update('quota:' + uid).digest();
  return 3 + (h[0] % 13);
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

// Quota state cookie: { uid, day, used, pro }
function getQuota(req, res) {
  let q = unpack('alagent_q', req);
  const day = todayKey();
  if (!q || !q.uid) {
    q = { uid: crypto.randomUUID(), day, used: 0, pro: false };
  }
  if (q.day !== day) { q.day = day; q.used = 0; } // daily reset
  return q;
}

function saveQuota(q, res) {
  pack('alagent_q', q, res, 90);
}

function grantedPro(req) {
  const p = unpack('alagent_pro', req);
  return !!(p && p.pro && (!p.exp || Number(p.exp) > Date.now()));
}

// Invoice refs look like AG-<plan>-<time>-<random>, e.g. AG-pro-m5x2k1-a1b2c3.
// The callback has no access to the buyer's browser cookies, so the plan is
// encoded in the ref Tripay echoes back to us.
const PLANS = ['pro', 'max'];
function planFromRef(ref) {
  const m = /^AG-(pro|max)-/.exec(String(ref || ''));
  return m ? m[1] : null;
}

module.exports = { sign, pack, unpack, freeQuota, getQuota, saveQuota, grantedPro, todayKey, PLANS, planFromRef };
