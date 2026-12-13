// GET/POST/DELETE /api/library - saved snippets ("library") per browser.
// No database is needed: the list rides in a signed HttpOnly cookie, same
// trick as quota and plan, so it survives page reloads and follows the
// browser profile instead of any single site's local storage.
const { unpack, pack } = require('./lib');

const COOKIE = 'alagent_lib';
const MAX_ITEMS = 16;
const MAX_BYTES = 12000;

function clean(items) {
  if (!Array.isArray(items)) return [];
  const out = [];
  let bytes = 0;
  for (const it of items) {
    if (!it || typeof it.name !== 'string' || typeof it.code !== 'string') continue;
    const name = it.name.slice(0, 120);
    const code = it.code.slice(0, 8000);
    bytes += name.length + code.length;
    if (bytes > MAX_BYTES) break;
    out.push({ name, code });
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const lib = unpack(COOKIE, req);
    res.status(200).json({ items: clean(lib && lib.items) });
    return;
  }
  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
    if (!body || typeof body !== 'object') { res.status(400).json({ error: 'bad_body' }); return; }
    const items = clean(body.items);
    pack(COOKIE, { items }, res, 365);
    res.status(200).json({ ok: true, items: items.length });
    return;
  }
  if (req.method === 'DELETE') {
    pack(COOKIE, { items: [] }, res, 365);
    res.status(200).json({ ok: true, items: 0 });
    return;
  }
  res.status(405).json({ error: 'method_not_allowed' });
};
