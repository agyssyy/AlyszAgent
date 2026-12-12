// Optional receipt-watcher for the manual QR mode: reads the receipt inbox
// over IMAP (raw TLS socket, no node_modules) and matches a payment email to
// an invoice by exact amount + a narrow time window. Manual QR transfers are
// origin-agnostic, so we never require the sender to be GoPay itself; we only
// look at the amount that landed.
//
// Privacy note: this reads the owner's mailbox. Prefer a dedicated mailbox
// with an app password and a filter that forwards only payment receipts there.
//
// Env vars (all optional; disabled unless host/user/password are set):
//   GOPAY_IMAP_HOST, GOPAY_IMAP_PORT (993), GOPAY_IMAP_USER,
//   GOPAY_IMAP_PASSWORD, GOPAY_IMAP_SSL (1), GOPAY_IMAP_FOLDER (INBOX),
//   GOPAY_IMAP_WINDOW_MIN (90), GOPAY_IMAP_POLL_SEC (60)

const net = require('net');
const tls = require('tls');
const { planFromRef, planAmount } = require('./lib');

const IMAP = {
  host: process.env.GOPAY_IMAP_HOST || '',
  port: Number(process.env.GOPAY_IMAP_PORT || 993),
  user: process.env.GOPAY_IMAP_USER || '',
  pass: process.env.GOPAY_IMAP_PASSWORD || '',
  ssl: process.env.GOPAY_IMAP_SSL !== '0',
  folder: process.env.GOPAY_IMAP_FOLDER || 'INBOX',
  windowMin: Number(process.env.GOPAY_IMAP_WINDOW_MIN || 90),
  pollSec: Number(process.env.GOPAY_IMAP_POLL_SEC || 60)
};

function enabled() {
  return !!(IMAP.host && IMAP.user && IMAP.pass);
}

// Per-instance cache: ref -> { at, paid }
const cache = new Map();

// Returns true when exactly one receipt email matches the invoice.
async function checkInbox(ref) {
  if (!enabled()) return false;
  const e = cache.get(ref);
  if (e && Date.now() - e.at < IMAP.pollSec * 1000) return e.paid;
  const at = Date.now();
  const paid = await scan(ref).catch(() => false);
  cache.set(ref, { at, paid });
  return paid;
}

// --- minimal IMAP client ----------------------------------------------------

function connect() {
  return new Promise((resolve, reject) => {
    const sock = IMAP.ssl
      ? tls.connect({ host: IMAP.host, port: IMAP.port, servername: IMAP.host })
      : net.connect({ host: IMAP.host, port: IMAP.port });
    sock.once('error', reject);
    sock.once(IMAP.ssl ? 'secureConnect' : 'connect', () => {
      sock.removeListener('error', reject);
      resolve(sock);
    });
  });
}

// Reads one tagged IMAP response. Handles literals ({n}\r\n + n raw bytes).
function command(sock, tag, cmd) {
  return new Promise((resolve, reject) => {
    let buf = Buffer.alloc(0);
    let scan = 0;
    const onData = d => {
      buf = Buffer.concat([buf, d]);
      // Resolve literals: {n}\r\n means n raw bytes follow.
      for (;;) {
        const lit = buf.indexOf('{', scan);
        if (lit === -1) { scan = Math.max(0, buf.length - 16); break; }
        const close = buf.indexOf('}\r\n', lit);
        if (close === -1) { scan = lit; break; }
        const n = Number(buf.slice(lit + 1, close).toString());
        if (!Number.isInteger(n) || n < 0) { scan = close + 3; continue; }
        const end = close + 3 + n;
        if (buf.length < end) { scan = lit; break; } // wait for more data
        scan = end;
      }
      // Done when a full line starts with "<tag> OK|NO|BAD".
      const text = buf.toString('utf8');
      const done = new RegExp('(^|\\r?\\n)' + tag + ' (OK|NO|BAD)[^\\r\\n]*', 'i').exec(text);
      if (done) {
        sock.removeListener('data', onData);
        sock.removeListener('error', onErr);
        const status = done[2].toUpperCase();
        if (status === 'OK') resolve(text);
        else reject(new Error('IMAP ' + status + ': ' + text.slice(-200)));
        return;
      }
    };
    const onErr = e => {
      sock.removeListener('data', onData);
      reject(e);
    };
    sock.on('data', onData);
    sock.on('error', onErr);
    sock.write(tag + ' ' + cmd + '\r\n');
  });
}

function quote(s) {
  return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

async function scan(ref) {
  const plan = planFromRef(ref);
  if (!plan) return false;
  const t0 = parseInt(String(ref).split('-')[2] || '', 36);
  if (!t0) return false;
  const target = planAmount(plan, ref);
  const from = new Date(t0 - 5 * 60 * 1000);
  const to = new Date(t0 + IMAP.windowMin * 60 * 1000);

  const sock = await connect();
  let tagN = 0;
  const tag = () => 'a' + (++tagN);

  try {
    // Greeting
    await new Promise((resolve, reject) => {
      let g = '';
      const onG = d => {
        g += d.toString('utf8');
        if (g.includes('\r\n')) { sock.removeListener('data', onG); resolve(); }
      };
      sock.on('data', onG);
      sock.once('error', reject);
    });

    await command(sock, tag(), 'LOGIN ' + quote(IMAP.user) + ' ' + quote(IMAP.pass));
    await command(sock, tag(), 'SELECT ' + quote(IMAP.folder));

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const since = from.getUTCDate() + '-' + months[from.getUTCMonth()] + '-' + from.getUTCFullYear();
    const searchRes = await command(sock, tag(), 'UID SEARCH SINCE ' + since);
    const uidLine = searchRes.split(/\r?\n/).find(l => /^\* SEARCH/.test(l)) || '';
    const uids = uidLine.split(/\s+/).slice(2).filter(Boolean).map(Number).slice(-10);

    let hits = 0;
    for (const uid of uids) {
      const res = await command(sock, tag(), 'UID FETCH ' + uid + ' (INTERNALDATE BODY.PEEK[])');
      const when = internalDate(res);
      if (when && (when < from || when > to)) continue;
      if (matchesReceipt(res, target)) hits++;
      if (hits > 1) break; // ambiguous, refuse to grant
    }
    await command(sock, tag(), 'LOGOUT').catch(() => {});
    return hits === 1;
  } finally {
    sock.destroy();
  }
}

function internalDate(res) {
  const m = /INTERNALDATE "([^"]+)"/.exec(res);
  if (!m) return null;
  const t = Date.parse(m[1].replace(/-/g, ' ').replace(' +', ' +'));
  return Number.isNaN(t) ? null : new Date(t);
}

// Decodes quoted-printable and base64 parts, then looks for the exact amount
// (preferring amounts right after "menerima/diterima/masuk" wording).
function matchesReceipt(raw, target) {
  const text = decodeMime(raw);
  const targetStr = String(target);
  const plain = text.replace(/\s+/g, ' ');
  const nums = [];
  const rx = /(?:rp\.?\s*|idr\s*)?(\d{1,3}(?:[.,]\d{3})+|\d{4,})/gi;
  let m;
  while ((m = rx.exec(plain))) {
    const n = Number(m[1].replace(/[.,]/g, ''));
    if (Number.isFinite(n)) nums.push({ n, at: m.index });
  }
  const isTarget = o => String(o.n) === targetStr;
  // Preferred: the amount follows a receipt verb within 40 chars.
  const preferred = nums.filter(o => {
    if (!isTarget(o)) return false;
    const before = plain.slice(Math.max(0, o.at - 40), o.at).toLowerCase();
    return /(menerima|diterima|masuk|received|terima|transfer)/.test(before);
  });
  if (preferred.length) return true;
  return nums.some(isTarget);
}

function decodeMime(raw) {
  const text = String(raw);
  // quoted-printable (soft line breaks + =XX escapes)
  const qp = text.replace(/=\r?\n/g, '');
  const decoded = qp.replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  // base64 blobs: decode long runs that are valid base64
  return decoded.replace(/([A-Za-z0-9+/=\r\n]{80,})/g, blob => {
    const clean = blob.replace(/\s+/g, '');
    if (clean.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return blob;
    try { return Buffer.from(clean, 'base64').toString('utf8'); } catch { return blob; }
  });
}

module.exports = { enabled, checkInbox };
