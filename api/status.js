// GET /api/status - return the calling user's quota / pro status.
// Optional ?ref=AG-...&reference=T...: when the invoice for that ref is PAID
// (verified against the payment gateway's API, never trusted from the
// browser), Pro is granted here because the webhook cannot set the buyer's
// cookie.
// In mock mode (no gateway credentials) ?mock=1 with a matching pending
// invoice is accepted, since there is no real payment to verify.
// In manual QR mode ?code=<approval code> redeems an owner-signed code, and
// ?auto=1 lets the optional IMAP receipt-watcher match the amount on its own.
const { getQuota, saveQuota, freeQuota, grantedPro, unpack, pack, planFromRef, checkApproveCode } = require('./lib');
const imap = require('./imap');

const MIDTRANS_SERVER_KEY = process.env.MIDTRANS_SERVER_KEY || '';
const MIDTRANS_BASE = (process.env.MIDTRANS_BASE || 'https://api.midtrans.com').replace(/\/$/, '');

const TRIPAY_BASE = (process.env.TRIPAY_BASE || 'https://tripay.co.id/api').replace(/\/$/, '');
const API_KEY = process.env.TRIPAY_API_KEY || '';
const PRO_DAYS = 30;

async function midtransPaid(orderId) {
  const r = await fetch(MIDTRANS_BASE + '/v2/' + encodeURIComponent(orderId) + '/status', {
    headers: {
      'Authorization': 'Basic ' + Buffer.from(MIDTRANS_SERVER_KEY + ':').toString('base64'),
      'Accept': 'application/json'
    },
    cache: 'no-store'
  });
  const d = await r.json().catch(() => ({}));
  const paid = d.transaction_status === 'settlement' ||
    (d.transaction_status === 'capture' && d.fraud_status === 'accept');
  return !!(r.ok && paid && d.order_id === orderId);
}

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
  const code = url.searchParams.get('code') || '';
  const auto = url.searchParams.get('auto') === '1';

  let granted = false;
  if (!grantedPro(req) && ref) {
    const inv = unpack('alagent_inv', req);
    const plan = planFromRef(ref);
    if (plan && inv && inv.ref === ref) {
      let verified = false;
      let grantedPlan = plan;
      let grantedExp = Date.now() + PRO_DAYS * 86400 * 1000;
      if (MIDTRANS_SERVER_KEY) {
        verified = await midtransPaid(ref).catch(() => false);
      } else if (API_KEY && reference) {
        verified = await tripayPaid(reference).catch(() => false);
      } else if (code) {
        // Owner-signed approval code (manual QR mode).
        const c = checkApproveCode(code);
        if (c.ok && c.ref === ref) { verified = true; grantedPlan = c.plan; grantedExp = c.exp; }
      } else if (auto && imap.enabled()) {
        // Receipt email matched by exact amount + time window.
        verified = await imap.checkInbox(ref).catch(() => false);
      } else if (!API_KEY && mock) {
        verified = true; // mock mode only
      }
      if (verified) {
        pack('alagent_pro', { pro: true, plan: grantedPlan, exp: grantedExp, ref }, res, PRO_DAYS + 2);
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
