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

// Short-lived signed tokens carried in a URL (share links, QR codes).
function signToken(obj) {
  const payload = Buffer.from(JSON.stringify(obj)).toString('base64url');
  return payload + '.' + sign(payload);
}
function readToken(token) {
  const [payload, mac] = String(token || '').split('.');
  if (!payload || !mac) return null;
  try {
    if (sign(payload) !== mac) return null;
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch { return null; }
}

// Invoice refs look like AG-<plan>-<time>-<random>, e.g. AG-pro-m5x2k1-a1b2c3.
// The callback has no access to the buyer's browser cookies, so the plan is
// encoded in the ref Tripay echoes back to us.
const PLANS = ['starter', 'pro', 'max', 'ultra', 'pro_year', 'max_year'];
const PLAN_DAYS = { starter: 30, pro: 30, max: 30, ultra: 30, pro_year: 365, max_year: 365 };

// Prices in IDR. Manual QR mode adds a small unique offset per invoice so each
// transfer amount is distinguishable (the owner matches receipts by amount).
const IDR_PER_USD = Number(process.env.IDR_PER_USD || 16500);
const PLAN_USD = { starter: 1.5, pro: 3.5, max: 6, ultra: 12, pro_year: 35, max_year: 60 };
const PLAN_LABEL = {
  starter: 'AlyszAgent Starter', pro: 'AlyszAgent Pro', max: 'AlyszAgent Max', ultra: 'AlyszAgent Ultra',
  pro_year: 'AlyszAgent Pro (1 year)', max_year: 'AlyszAgent Max (1 year)'
};
function planDays(plan) { return PLAN_DAYS[plan] || 30; }
function planAmount(plan, ref) {
  const base = Math.round((PLAN_USD[plan] || 0) * IDR_PER_USD);
  if (!ref) return base;
  const h = crypto.createHash('sha256').update('amt:' + ref).digest();
  return base + 100 + (h[0] % 900); // base + 100..999, unique-ish per ref
}

// Manual approval code, signed with ADMIN_SECRET (or the site secret):
// <ref>.<plan>.<exp>.<hmac>-<amount>. The amount is informational for the
// owner; only ref/plan/exp are signed.
const ADMIN_SECRET = process.env.ADMIN_SECRET || SECRET;
function approveCode(ref, plan, amount, days) {
  const exp = Date.now() + (days || 30) * 86400 * 1000;
  const body = ref + '.' + plan + '.' + exp;
  const mac = crypto.createHmac('sha256', ADMIN_SECRET).update('approve:' + body).digest('base64url').slice(0, 32);
  return body + '.' + mac + (amount ? '-' + amount : '');
}
function checkApproveCode(code) {
  const parts = String(code || '').trim().split('.');
  if (parts.length !== 4) return { ok: false, reason: 'malformed' };
  const [ref, plan, exp, last] = parts;
  const mac = String(last).split('-')[0];
  const body = ref + '.' + plan + '.' + exp;
  const want = crypto.createHmac('sha256', ADMIN_SECRET).update('approve:' + body).digest('base64url').slice(0, 32);
  if (mac !== want) return { ok: false, reason: 'signature' };
  if (!PLANS.includes(plan)) return { ok: false, reason: 'plan' };
  if (Number(exp) < Date.now()) return { ok: false, reason: 'expired' };
  return { ok: true, ref, plan, exp: Number(exp) };
}
function planFromRef(ref) {
  const m = /^AG-([a-z]+(?:_year)?)-/.exec(String(ref || ''));
  return m && PLANS.includes(m[1]) ? m[1] : null;
}



module.exports = {
  sign, pack, unpack, freeQuota, getQuota, saveQuota, grantedPro, todayKey,
  PLANS, planFromRef, planAmount, PLAN_LABEL, planDays, signToken, readToken, approveCode, checkApproveCode
};
