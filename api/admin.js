// POST /api/admin/approve/:plan — mint an approval code an owner can hand
// to a buyer in manual QR mode. Protected by ADMIN_SECRET (separate from the
// client-facing app secret) via the X-Admin-Key header.
// Body: { ref: 'AG-pro-...' } (optional; a fresh invoice `ref` is generated
// from the plan + current time if not given).
const crypto = require('crypto');
const { approveCode, planAmount, planDays, PLANS, checkApproveCode } = require('./lib');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }
  let raw = '';
  for await (const c of req) raw += c;
  let body = {};
  if (raw) { try { body = JSON.parse(raw); } catch {} }
  const secret = process.env.ADMIN_SECRET || '';
  const given = (req.headers['x-admin-key'] || '').trim();
  if (!secret || !given || given.length !== secret.length ||
      !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  const u = new URL(req.url || '/', 'http://localhost');
  const plan = String((u.pathname.split('/').pop() || '') || body.plan || 'pro');
  if (!PLANS.includes(plan)) {
    res.status(400).json({ error: 'bad_plan' });
    return;
  }
  let ref = String(body.ref || '');
  if (!ref) {
    const m = /^AG-([a-z]+(?:_year)?)-/.exec(String(body.prefix || ''));
    ref = 'AG-' + plan + '-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');
    if (m) ref = 'AG-' + m[1] + '-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');
  }
  const amount = planAmount(plan, ref);
  const code = approveCode(ref, plan, amount, planDays(plan));
  res.status(200).json({ ref, plan, amount, code, expires_in_days: planDays(plan) });
};
