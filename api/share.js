// POST /api/share — turn the caller's paid plan into a short-lived link that
// can be opened (or scanned as a QR) on another device to unlock the same plan
// there. Nothing is stored: the link is a signed grant with a 30 minute life.
const { unpack, signToken, PLANS, planDays } = require('./lib');

function siteOrigin(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return proto + '://' + host;
}

module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed' }); return; }

  const p = unpack('alagent_pro', req);
  if (!p || !p.pro || (p.exp && Number(p.exp) <= Date.now())) {
    res.status(403).json({ error: 'not_pro', message: 'Only a paid plan can be shared.' });
    return;
  }
  const plan = PLANS.includes(p.plan) ? p.plan : 'pro';
  const grantExp = Number(p.exp) > Date.now() ? Number(p.exp) : Date.now() + planDays(plan) * 86400000;
  const token = signToken({
    t: 'share', plan, exp: grantExp, ref: p.ref || null,
    until: Date.now() + 30 * 60000
  });

  res.status(200).json({
    url: siteOrigin(req) + '/claim?t=' + encodeURIComponent(token),
    plan,
    expires_in: 1800
  });
};
