// POST /api/payment - create an invoice (Tripay QRIS, or a local demo
// invoice when Tripay credentials are absent).
//
// Env vars:
//   TRIPAY_API_KEY, TRIPAY_PRIVATE_KEY, TRIPAY_MERCHANT_CODE
//   (empty -> mock mode: payment succeeds after "simulate" call)

const crypto = require('crypto');
const { pack, getQuota, saveQuota } = require('./lib');

const TRIPAY_BASE = process.env.TRIPAY_BASE || 'https://tripay.co.id/api';
const MERCHANT = process.env.TRIPAY_MERCHANT_CODE || '';
const API_KEY = process.env.TRIPAY_API_KEY || '';
const PRIVATE_KEY = process.env.TRIPAY_PRIVATE_KEY || '';

const PLANS = {
  pro: { label: 'AlyszAgent Pro', amountUsd: 3.5, seats: 1 },
  max: { label: 'AlyszAgent Max', amountUsd: 6.0, seats: 4 }
};
const IDR_PER_USD = Number(process.env.IDR_PER_USD || 16500);
const PRO_DAYS = 30;

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { return {}; }
}

async function handler(req, res) {
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST only' }); return; }

  const body = await readJson(req);
  const plan = PLANS[body.plan] ? body.plan : 'pro';
  const { uid } = getQuota(req, res);

  const amount = Math.round(PLANS[plan].amountUsd * IDR_PER_USD);
  const ref = 'AG-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');

  let invoice;
  if (MERCHANT && API_KEY && PRIVATE_KEY) {
    // --- real Tripay QRIS invoice -----------------------------------------
    const payload = {
      method: 'QRIS',
      merchant_ref: ref,
      amount,
      customer_name: 'AlyszAgent user ' + uid.slice(0, 8),
      customer_email: body.email || 'user@alagent.app',
      order_items: [{ sku: plan, name: PLANS[plan].label, price: amount, quantity: 1 }],
      expired_time: Math.floor(Date.now() / 1000) + 3600,
      signature: crypto.createHmac('sha256', PRIVATE_KEY)
        .update(MERCHANT + ref + amount).digest('hex')
    };
    const r = await fetch(TRIPAY_BASE + '/transaction/create', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.success) {
      res.status(502).json({ error: 'gateway_error', detail: data });
      return;
    }
    invoice = {
      mode: 'tripay', ref, plan, amount,
      checkout_url: data.data.checkout_url,
      qr_url: (data.data.qr_url) || null,
      pay_code: data.data.pay_code || null
    };
  } else {
    // --- mock mode (no Tripay credentials yet) -----------------------------
    invoice = {
      mode: 'mock', ref, plan, amount,
      checkout_url: '/payment.html?invoice=' + ref,
      qr_url: null
    };
  }

  // remember the pending invoice on the client
  pack('alagent_inv', { ref, plan, ts: Date.now() }, res, 1);
  res.status(200).json(invoice);
}

module.exports = handler;
