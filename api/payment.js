// POST /api/payment - create a payment invoice. Midtrans Snap is used when
// MIDTRANS_SERVER_KEY is set, Tripay QRIS when its credentials are set, and
// otherwise the owner's manual GoPay QR (GOPAY_QRIS). No demo/mock mode exists.
//
// Env vars:
//   GOPAY_QRIS           - owner's GoPay QRIS payload (manual QR mode)
//   GOPAY_NAME           - payee name shown in manual QR mode
//   GOPAY_NUMBER         - GoPay phone number shown next to the QR
//   MIDTRANS_SERVER_KEY  - Midtrans server key (sandbox or production)
//   MIDTRANS_CLIENT_KEY  - optional client key (exposed, for Snap.js)
//   MIDTRANS_BASE        - optional API base, e.g. https://api.sandbox.midtrans.com
//   TRIPAY_API_KEY       - merchant API key (sandbox or production)
//   TRIPAY_PRIVATE_KEY   - merchant private key
//   TRIPAY_MERCHANT_CODE - merchant code (e.g. T0001)
//   TRIPAY_BASE          - optional API base, e.g. https://tripay.co.id/api-sandbox
//   TRIPAY_METHOD        - optional channel code, default QRIS
//   PUBLIC_URL           - optional site origin for callback/return URLs
//   IDR_PER_USD          - optional IDR conversion, default 16500

const crypto = require('crypto');
const { pack, getQuota, planAmount, planDays } = require('./lib');

const GOPAY_QRIS = process.env.GOPAY_QRIS || ''; // raw QRIS payload string
const GOPAY_NAME = process.env.GOPAY_NAME || 'AlyszAgent';
const GOPAY_NUMBER = process.env.GOPAY_NUMBER || '';

const MIDTRANS_SERVER_KEY = process.env.MIDTRANS_SERVER_KEY || '';
const MIDTRANS_BASE = (process.env.MIDTRANS_BASE || 'https://api.midtrans.com').replace(/\/$/, '');

const TRIPAY_BASE = (process.env.TRIPAY_BASE || 'https://tripay.co.id/api').replace(/\/$/, '');
const MERCHANT = process.env.TRIPAY_MERCHANT_CODE || '';
const API_KEY = process.env.TRIPAY_API_KEY || '';
const PRIVATE_KEY = process.env.TRIPAY_PRIVATE_KEY || '';
const CHANNEL = process.env.TRIPAY_METHOD || 'QRIS';

const PLANS = {
  starter: { label: 'AlyszAgent Starter', amountUsd: 1.5 },
  pro: { label: 'AlyszAgent Pro', amountUsd: 3.5 },
  max: { label: 'AlyszAgent Max', amountUsd: 6.0 },
  ultra: { label: 'AlyszAgent Ultra', amountUsd: 12.0 },
  pro_year: { label: 'AlyszAgent Pro (1 year)', amountUsd: 35.0 },
  max_year: { label: 'AlyszAgent Max (1 year)', amountUsd: 60.0 }
};

function siteOrigin(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = (req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  return proto + '://' + host;
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { return {}; }
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST only' }); return; }

  const body = await readJson(req);
  const plan = PLANS[body.plan] ? body.plan : 'pro';
  const { uid } = getQuota(req, res);
  const origin = siteOrigin(req);

  // The plan rides inside the ref because the Tripay callback never reaches
  // the buyer's browser, so it cannot read our signed cookie.
  const ref = 'AG-' + plan + '-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');
  // Unique per invoice (base + 100..999) so manual QR transfers can be told
  // apart by amount alone.
  const amount = planAmount(plan, ref);

  let invoice;
  if ((GOPAY_QRIS || GOPAY_NUMBER) && !MIDTRANS_SERVER_KEY && !(MERCHANT && API_KEY && PRIVATE_KEY)) {
    // --- manual GoPay QR mode -----------------------------------------------
    // The buyer scans the owner's QRIS, then an approval code (signed by the
    // owner) unlocks Pro on the status page.
    invoice = {
      mode: 'manual', ref, plan, amount, days: planDays(plan),
      qris: GOPAY_QRIS || null,
      payee: GOPAY_NAME,
      number: GOPAY_NUMBER,
      checkout_url: '/payment.html?ref=' + encodeURIComponent(ref),
      payment_name: GOPAY_QRIS ? 'GoPay QR (manual)' : 'GoPay transfer (manual)',
      expires_at: Date.now() + 3600 * 1000
    };
  } else if (MIDTRANS_SERVER_KEY) {
    // --- real Midtrans Snap transaction -----------------------------------
    const payload = {
      transaction_details: { order_id: ref, gross_amount: amount },
      item_details: [{ id: plan, price: amount, quantity: 1, name: PLANS[plan].label }],
      customer_details: {
        first_name: 'AlyszAgent',
        email: body.email || 'user@alagent.app',
        phone: body.phone || '08123456789'
      },
      callbacks: { finish: origin + '/payment.html?ref=' + encodeURIComponent(ref) },
      expiry: { unit: 'minutes', duration: 60 }
    };
    let r;
    try {
      r = await fetch(MIDTRANS_BASE + '/snap/v1/transactions', {
        method: 'POST',
        headers: {
          'Authorization': 'Basic ' + Buffer.from(MIDTRANS_SERVER_KEY + ':').toString('base64'),
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(payload)
      });
    } catch (e) {
      res.status(502).json({ error: 'gateway_unreachable', detail: String(e.message || e) });
      return;
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.token) {
      res.status(502).json({ error: 'gateway_error', detail: (data && data.error_messages) || data });
      return;
    }
    invoice = {
      mode: 'midtrans', ref, plan, amount, days: planDays(plan),
      token: data.token,
      checkout_url: data.redirect_url || null,
      payment_name: 'Midtrans Snap',
      expires_at: Date.now() + 3600 * 1000
    };
  } else if (MERCHANT && API_KEY && PRIVATE_KEY) {
    // --- real Tripay QRIS invoice -----------------------------------------
    const payload = {
      method: CHANNEL,
      merchant_ref: ref,
      amount,
      customer_name: 'AlyszAgent ' + uid.slice(0, 8),
      customer_email: body.email || 'user@alagent.app',
      customer_phone: body.phone || '08123456789',
      order_items: [{ sku: plan, name: PLANS[plan].label, price: amount, quantity: 1 }],
      callback_url: origin + '/api/callback',
      return_url: origin + '/payment.html?ref=' + encodeURIComponent(ref),
      expired_time: Math.floor(Date.now() / 1000) + 3600,
      signature: crypto.createHmac('sha256', PRIVATE_KEY)
        .update(MERCHANT + ref + amount).digest('hex')
    };
    let r;
    try {
      r = await fetch(TRIPAY_BASE + '/transaction/create', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } catch (e) {
      res.status(502).json({ error: 'gateway_unreachable', detail: String(e.message || e) });
      return;
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.success) {
      res.status(502).json({ error: 'gateway_error', detail: (data && data.message) || data });
      return;
    }
    const d = data.data || {};
    invoice = {
      mode: 'tripay', ref, plan, amount, days: planDays(plan),
      reference: d.reference || null,
      checkout_url: d.checkout_url || null,
      qr_url: d.qr_url || null,
      qr_string: d.qr_string || null,
      pay_code: d.pay_code || null,
      payment_name: d.payment_name || CHANNEL,
      expires_at: d.expired_time ? d.expired_time * 1000 : Date.now() + 3600 * 1000
    };
  } else {
    res.status(503).json({
      error: 'payment_unavailable',
      message: 'No payment method is configured yet. Set GOPAY_QRIS (manual QR) or Midtrans/Tripay credentials.'
    });
    return;
  }

  // remember the pending invoice on the client so the page can poll it
  pack('alagent_inv', { ref, plan, amount, ts: Date.now() }, res, 1);
  res.status(200).json(invoice);
}

module.exports = handler;
