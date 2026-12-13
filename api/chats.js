// /api/chats - per-account chat history, no npm dependency.
//
// The user is identified by the signed Google session cookie set by
// /api/auth (user_id = the Google account id). Rows live in a Supabase
// Postgres table and are reached over its REST API, so this function only
// needs fetch. The service key stays server-side; the table has RLS on and
// no public policies, so nobody can read it with the anon key.
//
// Endpoints (same URL, selected by ?action=):
//   GET  /api/chats?action=list            -> { items: [{ id, title, at }] }
//   GET  /api/chats?action=get&id=<id>     -> { chat: { id, title, convo } }
//   POST /api/chats  { id?, title, convo } -> { chat: { id, at } }
//   DELETE /api/chats?id=<id>             -> { ok: true }
//
// Configuration (server-side only):
//   SUPABASE_URL, SUPABASE_SERVICE_KEY   (or SUPABASE_SERVICE_ROLE_KEY)
// Schema: see db/schema.sql

const { unpack } = require('./lib');

const MAX_CHATS = 50;
const MAX_BYTES = 300000;

function sbBase() { return String(process.env.SUPABASE_URL || '').replace(/\/+$/, ''); }
function sbKey() { return process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ''; }

async function sb(path, opt) {
  const res = await fetch(sbBase() + '/rest/v1/' + path, Object.assign({}, opt, {
    headers: Object.assign({
      apikey: sbKey(),
      Authorization: 'Bearer ' + sbKey(),
      'Content-Type': 'application/json',
      Prefer: 'return=minimal'
    }, (opt && opt.headers) || {})
  }));
  const text = await res.text();
  if (!res.ok) throw new Error('db ' + res.status + ' ' + text.slice(0, 160));
  return text ? JSON.parse(text) : null;
}

function cleanConvo(convo) {
  if (!Array.isArray(convo)) return null;
  const out = convo
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map(m => ({ role: m.role, content: m.content.slice(0, 20000) }));
  return out.length ? out : null;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const json = (code, obj) => {
    res.statusCode = code;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(obj));
  };

  const u = unpack('alagent_user', req);
  if (!u || !u.sub || !u.exp || Number(u.exp) <= Date.now()) return json(401, { error: 'auth' });
  if (!sbBase() || !sbKey()) return json(503, { error: 'db_not_configured' });

  const user = String(u.sub);
  const q = req.query || {};
  const action = String(q.action || 'list');
  const filter = 'user_id=eq.' + encodeURIComponent(user);

  try {
    if (req.method === 'GET' && action === 'get') {
      const id = String(q.id || '');
      if (!id) return json(400, { error: 'id' });
      const rows = await sb('chats?id=eq.' + encodeURIComponent(id) + '&' + filter + '&select=id,title,convo');
      return json(200, { chat: (rows && rows[0]) || null });
    }

    if (req.method === 'GET') {
      const rows = await sb('chats?' + filter + '&select=id,title,updated_at&order=updated_at.desc&limit=' + MAX_CHATS);
      const items = (rows || []).map(r => ({ id: r.id, title: r.title, at: Date.parse(r.updated_at) || 0 }));
      return json(200, { items });
    }

    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
      const convo = body && cleanConvo(body.convo);
      if (!body || !convo) return json(400, { error: 'bad_body' });
      const title = String(body.title || 'Chat').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Chat';
      const bytes = Buffer.byteLength(JSON.stringify(convo));
      if (bytes > MAX_BYTES) return json(413, { error: 'too_big' });
      let id = typeof body.id === 'string' && /^[a-z0-9-]{6,64}$/i.test(body.id) ? body.id : '';
      if (!id) id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

      // Never let one account overwrite another account's chat id.
      const own = await sb('chats?id=eq.' + encodeURIComponent(id) + '&select=id,user_id');
      if (own && own.length && own[0].user_id !== user) return json(409, { error: 'id_taken' });

      await sb('chats?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ id, user_id: user, title, convo, updated_at: new Date().toISOString() })
      });

      // Keep only the newest MAX_CHATS conversations per account.
      const extra = await sb('chats?' + filter + '&select=id&order=updated_at.desc&offset=' + MAX_CHATS);
      if (extra && extra.length) {
        const ids = extra.map(r => r.id).join(',');
        await sb('chats?' + filter + '&id=in.(' + ids.split(',').map(encodeURIComponent).join(',') + ')', { method: 'DELETE' });
      }
      return json(200, { chat: { id, at: Date.now() } });
    }

    if (req.method === 'DELETE') {
      const id = String(q.id || '');
      if (!id) return json(400, { error: 'id' });
      await sb('chats?id=eq.' + encodeURIComponent(id) + '&' + filter, { method: 'DELETE' });
      return json(200, { ok: true });
    }

    return json(405, { error: 'method' });
  } catch (e) {
    return json(500, { error: 'db', detail: String(e.message || e).slice(0, 200) });
  }
};
