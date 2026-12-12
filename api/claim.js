// GET /claim?t=<token> — redeem a share link on a new device: this browser gets
// its own signed plan cookie for the remaining time of the original purchase.
const { readToken, pack, PLANS } = require('./lib');

module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const url = new URL(req.url || '/', 'http://localhost');
  const tok = readToken(url.searchParams.get('t') || '');

  const bad = () => { res.statusCode = 302; res.setHeader('Location', '/payment.html?claim=expired'); res.end(); };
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
