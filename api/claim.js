// GET /claim?t=<token> - redeem a share link on a new device: this browser
// gets its own signed plan cookie for the remaining time of the original
// purchase.
// GET /api/redeem?code=<code> (rewritten here) - redeem a promo code, e.g.
// ARRIVEALAGENT = Pro for 3 weeks. Codes live in PROMOS: code -> { plan,
// days, until }, where until is the last moment the code can be redeemed.
// One code per browser (alagent_promo cookie).
const { readToken, pack, PLANS } = require('./lib');

const PROMOS = {
  ARRIVEALAGENT: { plan: 'pro', days: 21, until: '2027-01-31T23:59:59+07:00' }
};

function redeem(req, res, url) {
  res.setHeader('Cache-Control', 'no-store');
  const json = (code, obj) => {
    res.statusCode = code;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(obj));
  };
  const headers = req.headers || {};
  const raw = headers.cookie || headers.Cookie || '';
  if (/alagent_promo=([^;]+)/.test(raw)) return json(409, { error: 'already_used' });
  const code = String(url.searchParams.get('code') || '').trim().toUpperCase();
  if (!code) return json(400, { error: 'code' });
  const promo = PROMOS[code];
  if (!promo) return json(404, { error: 'invalid' });
  if (Date.now() > Date.parse(promo.until)) return json(410, { error: 'expired' });
  const exp = Date.now() + promo.days * 86400000;
  pack('alagent_pro', { pro: true, plan: promo.plan, exp, ref: 'promo-' + code }, res, promo.days + 2);
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [].concat(prev || [], 'alagent_promo=' + code + '; Path=/; Max-Age=' + (promo.days + 2) * 86400 + '; SameSite=Lax'));
  return json(200, { ok: true, plan: promo.plan, days: promo.days, exp });
}

module.exports = async function (req, res) {
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.searchParams.get('code') != null) return redeem(req, res, url);

  res.setHeader('Cache-Control', 'no-store');
  const tok = readToken(url.searchParams.get('t') || '');

  const bad = () => { res.statusCode = 302; res.setHeader('Location', '/?claim=expired'); res.end(); };
  if (!tok || tok.t !== 'share' || !PLANS.includes(tok.plan)) return bad();
  if (Number(tok.until) < Date.now()) return bad();

  const exp = Number(tok.exp) || 0;
  if (exp <= Date.now()) return bad();

  const days = Math.max(1, Math.ceil((exp - Date.now()) / 86400000));
  pack('alagent_pro', { pro: true, plan: tok.plan, exp, ref: tok.ref || 'share' }, res, Math.min(days + 2, 400));
  res.statusCode = 302;
  res.setHeader('Location', '/#studio');
  res.end();
};
