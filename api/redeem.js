// GET /api/redeem?code=ARRIVEALAGENT - promo code: Pro for 3 weeks.
// Codes live in PROMOS below (code -> { plan, days, until }); until is ISO,
// the last day the code can be redeemed. One code per browser.
const { pack } = require('./lib');

const PROMOS = {
  ARRIVEALAGENT: { plan: 'pro', days: 21, until: '2027-01-31T23:59:59+07:00' }
};

module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const json = (code, obj) => {
    res.statusCode = code;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(obj));
  };
  const headers = req.headers || {};
  const raw = headers.cookie || headers.Cookie || '';
  const used = /alagent_promo=([^;]+)/.exec(raw);
  if (used) return json(409, { error: 'already_used' });
  const q = req.query || {};
  const code = String(q.code || '').trim().toUpperCase();
  if (!code) return json(400, { error: 'code' });
  const promo = PROMOS[code];
  if (!promo) return json(404, { error: 'invalid' });
  if (Date.now() > Date.parse(promo.until)) return json(410, { error: 'expired' });
  const exp = Date.now() + promo.days * 86400000;
  pack('alagent_pro', { pro: true, plan: promo.plan, exp, ref: 'promo-' + code }, res, promo.days + 2);
  res.setHeader('Set-Cookie', [].concat(res.getHeader('Set-Cookie') || [], 'alagent_promo=' + code + '; Path=/; Max-Age=' + (promo.days + 2) * 86400 + '; SameSite=Lax'));
  return json(200, { ok: true, plan: promo.plan, days: promo.days, exp });
};
