// GET /api/status - return the calling user's quota / pro status.
// Optional ?ref=AG-...&reference=T...: when the Tripay invoice for that ref is
// PAID (verified against Tripay's API, never trusted from the browser), Pro is
// granted here because the webhook cannot set the buyer's cookie.
// In mock mode (no Tripay credentials) ?mock=1 with a matching pending invoice
// is accepted, since there is no real payment to verify.
const { getQuota, saveQuota, freeQuota, grantedPro, unpack, pack, planFromRef } = require('./lib');

const TRIPAY_BASE = (process.env.TRIPAY_BASE || 'https://tripay.co.id/api').replace(/\/$/, '');
const API_KEY = process.env.TRIPAY_API_KEY || '';
const PRO_DAYS = 30;

async function tripayPaid(reference) {
  const r = await fetch(TRIPAY_BASE + '/transaction/detail?reference=' + encodeURIComponent(reference), {
    headers: { 'Authorization': 'Bearer ' + API_KEY },
    cache: 'no-store'
  });
  const d = await r.json().catch(() => ({}));
  return !!(r.ok && d.success && d.data && d.data.status === 'PAID' && d.data);
}

module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const url = new URL(req.url || '/', 'http://localhost');
  const ref = url.searchParams.get('ref') || '';
  const reference = url.searchParams.get('reference') || '';
  const mock = url.searchParams.get('mock') === '1';

  let granted = false;
  if (!grantedPro(req) && ref) {
    const inv = unpack('alagent_inv', req);
    const plan = planFromRef(ref);
    if (plan && inv && inv.ref === ref) {
      const verified = API_KEY && reference
        ? await tripayPaid(reference).catch(() => false)
        : (!API_KEY && mock); // mock mode only, no real gateway configured
      if (verified) {
        const exp = Date.now() + PRO_DAYS * 86400 * 1000;
        pack('alagent_pro', { pro: true, plan, exp, ref }, res, PRO_DAYS + 2);
        granted = true;
      }
    }
  }

  const q = getQuota(req, res);
  const cookiePro = unpack('alagent_pro', req);
  const pro = granted || grantedPro(req);
  const limit = freeQuota(q.uid);
  saveQuota(q, res);

  res.setHeader('Content-Type', 'application/json');
  res.status(200).json({
    uid: q.uid,
    pro,
    granted,
    quota: pro ? -1 : Math.max(0, limit - q.used),
    limit,
    plan: pro ? ((cookiePro && cookiePro.plan) || planFromRef(ref) || 'pro') : null,
    expired: pro ? ((cookiePro && cookiePro.exp) || null) : null
  });
};
