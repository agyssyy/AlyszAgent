// js/payment.js — checkout flow for AlyszAgent Pro/Max.
// Works in mock mode (no Tripay credentials) and real mode (Tripay QRIS).
(function () {
  var params = new URLSearchParams(location.search);
  var ref = params.get('ref');
  var reference = params.get('reference');
  var planParam = params.get('plan');
  var isMock = params.get('mock') === '1';

  if (ref) showInvoice(ref, reference, planParam, isMock);
  else pollStatus();

  function statusUrl(q) {
    var p = new URLSearchParams();
    if (q && q.ref) p.set('ref', q.ref);
    if (q && q.reference) p.set('reference', q.reference);
    if (q && q.mock) p.set('mock', '1');
    if (q && q.auto) p.set('auto', '1');
    if (q && q.code) p.set('code', q.code);
    var s = p.toString();
    return '/api/status' + (s ? '?' + s : '');
  }

  async function pollStatus(q) {
    try {
      var r = await fetch(statusUrl(q), { credentials: 'include', cache: 'no-store' });
      var d = await r.json();
      if (d.pro) {
        showProBadge(d.plan);
        showOk('✓ Pro account active! You have unlimited access. <a href="/">Start chatting →</a>');
        setTimeout(pollStatus, 10000);
      } else {
        setTimeout(function () { pollStatus(q); }, q && q.ref ? 4000 : 3000);
      }
    } catch (e) { setTimeout(function () { pollStatus(q); }, 5000); }
  }

  function showProBadge(plan) {
    ['btn-pro', 'btn-max'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) { b.textContent = '✓ Already Pro'; b.disabled = true; }
    });
    var cards = document.querySelectorAll('.card');
    cards.forEach(function (c) { c.style.opacity = '0.5'; });
    var proCard = document.getElementById((plan || 'pro') + '-card');
    if (proCard) {
      proCard.style.opacity = '1';
      var btn = proCard.querySelector('.cta');
      if (btn) { btn.textContent = '✓ Plan Active'; btn.disabled = true; }
    }
  }

  function showOk(html) {
    var el = document.getElementById('pay-ok');
    el.innerHTML = html;
    el.classList.add('show');
    var err = document.getElementById('pay-error');
    if (err) err.classList.remove('show');
  }
  function showErr(html) {
    var el = document.getElementById('pay-error');
    el.textContent = html;
    el.classList.add('show');
    document.getElementById('pay-ok').classList.remove('show');
  }
  function rupiah(n) { return 'Rp ' + Number(n || 0).toLocaleString('id-ID'); }

  // Renders a QRIS payload as inline SVG with the vendored qrcode-generator.
  function qrSvg(text) {
    try {
      var qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      return qr.createSvgTag({ cellSize: 6, margin: 8 });
    } catch (e) { return '<code>' + text + '</code>'; }
  }

  // --- checkout -------------------------------------------------------------
  async function checkout(plan) {
    var btn = document.getElementById('btn-' + plan);
    btn.disabled = true;
    btn.textContent = 'Creating invoice…';

    try {
      var r = await fetch('/api/payment', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: plan })
      });
      var d = await r.json();

      if (!r.ok) {
        var msg = d.error === 'gateway_error'
          ? 'Payment gateway error. Please try again later.'
          : d.error === 'gateway_unreachable'
            ? 'Payment gateway unreachable. Please try again.'
            : 'Failed to create invoice: ' + (d.error || r.status);
        showErr(msg);
        btn.disabled = false; btn.textContent = 'Try Again';
        return;
      }

      if (d.mode === 'mock') showMockPayment(d, plan);
      else if (d.mode === 'manual') showManualPayment(d, plan);
      else showPayment(d, plan);
    } catch (e) {
      showErr('Network error: ' + e.message);
      btn.disabled = false; btn.textContent = 'Try Again';
    }
  }
  window.checkout = checkout;

  function showMockPayment(d, plan) {
    showOk('Mock mode: invoice <code>' + d.ref + '</code> created (' + rupiah(d.amount) + '). ' +
      'Set <code>TRIPAY_API_KEY</code> in Vercel to enable real QRIS. ' +
      '<button class="cta" style="margin-top:1rem" onclick="simulatePaid(\'' + d.ref + '\',\'' + plan + '\')">Simulate Payment (test)</button>');
  }

  // Manual GoPay QR: show the owner's QRIS, the exact amount to send, and an
  // approval-code box. The page keeps polling so Pro can appear on its own
  // once the receipt is matched (IMAP watcher) or the code is redeemed.
  function showManualPayment(d, plan) {
    var code = params.get('code') || '';
    showOk(
      'Scan this QR with GoPay and send <b>' + rupiah(d.amount) + '</b> (exact amount, it identifies your invoice).<br>' +
      (d.qris ? '<div style="margin:12px auto;text-align:center">' + qrSvg(d.qris) + '</div>' : '') +
      'Payee: <b>' + (d.payee || 'AlyszAgent') + '</b><br>' +
      'Invoice: <code>' + d.ref + '</code>' +
      '<div style="margin-top:1rem">After paying you will get an approval code. Redeem it here:<br>' +
      '<input id="approve-code" placeholder="approval code" style="width:100%;margin-top:.5rem;padding:.6rem;border-radius:10px;border:1px solid #ccc"/>' +
      '<button class="cta cta-primary" style="margin-top:.6rem" onclick="redeemCode(\'' + d.ref + '\')">Activate Pro</button></div>' +
      '<div style="margin-top:.8rem;font-size:.85em;opacity:.7">Keep this page open. Pro activates automatically once the payment is confirmed.</div>'
    );
    var input = document.getElementById('approve-code');
    if (input && code) { input.value = code; redeemCode(d.ref); }

    var tries = 0;
    var interval = setInterval(async function () {
      tries++;
      try {
        var r = await fetch(statusUrl({ ref: d.ref, auto: true }), { credentials: 'include', cache: 'no-store' });
        var s = await r.json();
        if (s.pro) {
          clearInterval(interval);
          showProBadge(s.plan);
          showOk('✓ Payment confirmed! Pro account active. <a href="/">Start chatting →</a>');
        } else if (tries > 360) { // 30 min
          clearInterval(interval);
          showErr('Timed out. If you already paid, redeem your approval code or refresh this page.');
        }
      } catch (e) {}
    }, 5000);
  }

  async function redeemCode(invoiceRef) {
    var input = document.getElementById('approve-code');
    var code = (input && input.value || '').trim();
    if (!code) return showErr('Enter the approval code first.');
    try {
      var r = await fetch(statusUrl({ ref: invoiceRef, code: code }), { credentials: 'include', cache: 'no-store' });
      var d = await r.json();
      if (d.pro) {
        showProBadge(d.plan);
        showOk('✓ Code accepted! Pro account active. <a href="/">Start chatting →</a>');
      } else {
        showErr('Code not valid for this invoice (wrong signature, expired, or wrong invoice).');
      }
    } catch (e) { showErr('Network error: ' + e.message); }
  }
  window.redeemCode = redeemCode;

  // Real payment (Midtrans Snap or Tripay QRIS): open the checkout page in a
  // popup, then poll /api/status?ref=… The gateway verifies the invoice
  // server-side before Pro is granted.
  function showPayment(d, plan) {
    showOk('Please pay via ' + (d.payment_name || 'QRIS') + '. The payment page will open in a popup.<br>' +
      'Invoice: <code>' + d.ref + '</code> · ' + rupiah(d.amount) +
      '<br><br>Keep this page open until the payment finishes.');
    if (d.checkout_url) window.open(d.checkout_url, '_blank', 'width=420,height=640');

    var tries = 0;
    var interval = setInterval(async function () {
      tries++;
      try {
        var r = await fetch(statusUrl({ ref: d.ref, reference: d.reference }), { credentials: 'include', cache: 'no-store' });
        var s = await r.json();
        if (s.pro) {
          clearInterval(interval);
          showProBadge(s.plan);
          showOk('✓ Payment successful! Pro account active. <a href="/">Start chatting →</a>');
        } else if (tries > 180) { // 15 min timeout
          clearInterval(interval);
          showErr('Timed out. If you already paid, refresh this page to sync your plan.');
        }
      } catch (e) {}
    }, 5000);
  }

  // Test helper: mock mode only (no Tripay credentials configured).
  async function simulatePaid(invoiceRef, plan) {
    try {
      var r = await fetch(statusUrl({ ref: invoiceRef, mock: true }), { credentials: 'include', cache: 'no-store' });
      var d = await r.json();
      if (d.pro) {
        showProBadge(d.plan);
        showOk('✓ Simulation succeeded! <a href="/">Start chatting →</a>');
      } else {
        showErr('Simulation failed: invoice not found.');
      }
    } catch (e) { showErr('Simulation failed: ' + e.message); }
  }
  window.simulatePaid = simulatePaid;

  // Back from Tripay: the return_url carries the ref.
  function showInvoice(invoiceRef, referenceId, plan, mock) {
    showOk('Invoice <code>' + invoiceRef + '</code> is being processed. ' +
      'If you already paid, wait a few seconds…');
    pollStatus({ ref: invoiceRef, reference: referenceId, mock: mock || isMock });
  }

})();
