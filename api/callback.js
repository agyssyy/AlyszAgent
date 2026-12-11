// POST /api/callback - Tripay payment notification webhook.
//
// Tripay POSTs here after a payment is received.  We verify the signature
// (X-Callback-Signature header = HMAC-SHA256 of merchant_ref + status + amount)
// and set the signed "pro" cookie on success.

const crypto = require('crypto');
const { pack, unpack } = require('./lib');

const PRIVATE_KEY = process.env.TRIPAY_PRIVATE_KEY || '';
const PRO_DAYS = 30;

function readBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  const chunks = [];
  return new Promise(resolve => {
    req.on('data', c => chunks.push(c));
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { resolve({}); } });
  });
}

async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).end(); return; }
  const body = await readBody(req);
  const sig = req.headers['x-callback-signature'] || '';
  const merchant_ref = body.merchant_ref || '';
  const status = body.status || '';
  const amount = body.amount != null ? String(body.amount) : '';

  if (PRIVATE_KEY && sig) {
    const valid = crypto.createHmac('sha256', PRIVATE_KEY)
      .update(merchant_ref + status + amount).digest('hex');
    if (valid !== sig) {
      console.error('callback signature mismatch');
      res.status(403).json({ error: 'invalid signature' });
      return;
    }
  }

  if (status !== 'PAID') { res.status(200).json({ received: true }); return; }

  const inv = unpack('alagent_inv', req);
  if (!inv || inv.ref !== merchant_ref) {
    console.warn('callback for unknown ref', merchant_ref);
    res.status(200).json({ received: true });
    return;
  }

  const exp = Date.now() + PRO_DAYS * 86400 * 1000;
  pack('alagent_pro', { pro: true, plan: inv.plan, exp }, res, 32);
  console.log('payment success', { ref: merchant_ref, plan: inv.plan });
  res.status(200).json({ received: true, pro: true, plan: inv.plan, exp: new Date(exp).toISOString() });
}

module.exports = handler;
