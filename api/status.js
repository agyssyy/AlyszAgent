// GET /api/status - return the calling user's quota / pro status.
// Client polls this to show remaining free requests and to detect payment.
const { getQuota, saveQuota, freeQuota, grantedPro, unpack } = require('./lib');

module.exports = function (req, res) {
  const q = getQuota(req, res);
  const pro = grantedPro(req);
  const limit = freeQuota(q.uid);
  saveQuota(q, res);

  res.setHeader('Content-Type', 'application/json');
  res.status(200).json({
    uid: q.uid,
    pro,
    quota: pro ? -1 : Math.max(0, limit - q.used),
    limit,
    plan: pro ? (unpack('alagent_pro', req) || {}).plan || 'pro' : null,
    expired: pro ? (unpack('alagent_pro', req) || {}).exp : null
  });
};
