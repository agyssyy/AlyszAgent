// POST /api/callback - payment notification webhook (Midtrans or Tripay).
//
// Midtrans: signature_key = SHA512(order_id + status_code + gross_amount +
// server_key). Tripay: X-Callback-Signature = HMAC-SHA256(raw body, private
// key). The raw body is verified before parsing.
//
// The callback comes from the gateway's server, not the buyer's browser, so it
// cannot set the buyer's Pro cookie. It only acknowledges the payment; the
// browser polls /api/status?ref=... which re-checks the invoice against the
// gateway and grants Pro there.

const crypto = require('crypto');

const MIDTRANS_SERVER_KEY = process.env.MIDTRANS_SERVER_KEY || '';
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
  let body = {};
  try { body = JSON.parse(raw.toString('utf8') || '{}'); } catch {}

  // --- Midtrans notification ----------------------------------------------
  if (body.signature_key && MIDTRANS_SERVER_KEY) {
    const valid = crypto.createHash('sha512')
      .update(body.order_id + body.status_code + body.gross_amount + MIDTRANS_SERVER_KEY)
      .digest('hex');
    if (valid !== body.signature_key) {
      console.error('midtrans signature mismatch');
      res.status(403).json({ success: false, message: 'Invalid signature' });
      return;
    }
    console.log('midtrans notification', {
      order_id: body.order_id, status: body.transaction_status,
      fraud: body.fraud_status, method: body.payment_type
    });
    res.status(200).json({ success: true });
    return;
  }

  // --- Tripay callback ------------------------------------------------------
  const sig = req.headers['x-callback-signature'] || '';
  if (PRIVATE_KEY) {
    const valid = crypto.createHmac('sha256', PRIVATE_KEY).update(raw).digest('hex');
    if (valid !== sig) {
      console.error('callback signature mismatch');
      res.status(403).json({ success: false, message: 'Invalid signature' });
      return;
    }
  }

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
