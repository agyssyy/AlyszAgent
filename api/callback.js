// POST /api/callback - Tripay payment notification webhook.
//
// Tripay POSTs here after a payment is received. The signature is
// X-Callback-Signature = HMAC-SHA256(raw JSON body, private key), so the raw
// body must be verified before parsing.
//
// The callback comes from Tripay's server, not the buyer's browser, so it
// cannot set the buyer's Pro cookie. It only acknowledges (and logs) the
// payment; the browser polls /api/status?ref=... which re-checks the invoice
// against Tripay and grants Pro there.

const crypto = require('crypto');

const PRIVATE_KEY = process.env.TRIPAY_PRIVATE_KEY || '';

async function rawBody(req) {
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody;
  if (typeof req.rawBody === 'string') return Buffer.from(req.rawBody);
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body);
  if (req.body && typeof req.body === 'object') return Buffer.from(JSON.stringify(req.body));
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).end(); return; }

  const raw = await rawBody(req);
  const sig = req.headers['x-callback-signature'] || '';

  if (PRIVATE_KEY) {
    const valid = crypto.createHmac('sha256', PRIVATE_KEY).update(raw).digest('hex');
    if (valid !== sig) {
      console.error('callback signature mismatch');
      res.status(403).json({ success: false, message: 'Invalid signature' });
      return;
    }
  }

  let body = {};
  try { body = JSON.parse(raw.toString('utf8') || '{}'); } catch {}

  if (body.status !== 'PAID') {
    res.status(200).json({ success: true });
    return;
  }

  console.log('payment paid', {
    ref: body.merchant_ref || '',
    amount: body.total_amount || body.amount || 0,
    method: body.payment_method || ''
  });
  // Tripay expects exactly { success: true } and retries up to 3 times.
  res.status(200).json({ success: true });
}

module.exports = handler;
