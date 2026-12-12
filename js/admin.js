// js/admin.js - owner tool: mint an approval code for a manual GoPay payment.
(function () {
  var keyEl = document.getElementById('admin-key');
  var planEl = document.getElementById('plan');
  var refEl = document.getElementById('ref');
  var btn = document.getElementById('mint');
  var msg = document.getElementById('msg');
  var box = document.getElementById('code-box');

  keyEl.value = sessionStorage.getItem('admin_key') || '';

  function show(kind, html) {
    msg.className = 'msg show ' + kind;
    msg.innerHTML = html;
  }

  btn.addEventListener('click', async function () {
    var key = keyEl.value.trim();
    if (!key) return show('err', 'Enter the admin key first.');
    sessionStorage.setItem('admin_key', key);
    btn.disabled = true;
    btn.textContent = 'Generating…';
    box.hidden = true;
    try {
      var r = await fetch('/api/admin/approve/' + planEl.value, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Key': key },
        body: JSON.stringify(refEl.value.trim() ? { ref: refEl.value.trim() } : {})
      });
      var d = await r.json();
      if (!r.ok) {
        show('err', 'Failed: <code>' + (d.error || r.status) + '</code>' +
          (r.status === 401 ? ' - wrong admin key (or ADMIN_SECRET not set on the server).' : ''));
        return;
      }
      box.hidden = false;
      box.textContent = d.code;
      show('ok', 'Code for <b>' + d.plan + '</b> · ' + d.ref + ' · Rp ' +
        Number(d.amount).toLocaleString('id-ID') + ' - valid ' + d.expires_in_days + ' days.<br>' +
        'Hand this to the buyer: <code>' + d.code + '</code>');
    } catch (e) {
      show('err', 'Network error: ' + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Generate approval code';
    }
  });
})();
