// js/payment.js — checkout flow for AlyszAgent Pro/Max.
// Manual GoPay QR, Midtrans Snap or Tripay QRIS, depending on the server config.
(function () {
  var params = new URLSearchParams(location.search);
  var ref = params.get('ref');
  var reference = params.get('reference');
  var planParam = params.get('plan');

  if (ref) showInvoice(ref, reference, planParam);
  else pollStatus();


  // Billing period switch. Yearly reuses the same plan with a longer
  // duration, priced at 10 months.
  var billMode = 'month';
  var YEARLY = { pro: 'pro_year', max: 'max_year' };
  function planFor(plan) { return billMode === 'year' ? (YEARLY[plan] || plan) : plan; }
  window.planFor = planFor;

  (function wireBilling() {
    var sw = document.getElementById('billSwitch');
    if (!sw) return;
    var ind = sw.querySelector('.bill-ind');
    var btns = [].slice.call(sw.querySelectorAll('.bill-btn'));
    var PRICE = { 'btn-pro': [3.5, 35], 'btn-max': [6, 60] };
    function place() {
      var b = btns.filter(function (x) { return x.classList.contains('is-on'); })[0] || btns[0];
      ind.style.width = b.offsetWidth + 'px';
      ind.style.transform = 'translateX(' + (b.offsetLeft - btns[0].offsetLeft) + 'px)';
      Object.keys(PRICE).forEach(function (id) {
        var el = document.getElementById(id);
        if (!el || el.disabled) return;
        var tier = id.replace('btn-', '');
        el.textContent = billMode === 'year'
          ? 'Get ' + tier.charAt(0).toUpperCase() + tier.slice(1) + ' · $' + PRICE[id][1] + '/yr'
          : 'Get ' + tier.charAt(0).toUpperCase() + tier.slice(1) + ' · $' + PRICE[id][0];
      });
    }
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        billMode = b.getAttribute('data-bill');
        btns.forEach(function (x) { x.classList.toggle('is-on', x === b); });
        document.body.classList.toggle('billed-year', billMode === 'year');
        place();
      });
    });
    place();
    window.addEventListener('resize', place);
  })();

  function statusUrl(q) {
    var p = new URLSearchParams();
    if (q && q.ref) p.set('ref', q.ref);
    if (q && q.reference) p.set('reference', q.reference);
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
        showOk('✓ Plan active! You have unlimited access. <a href="/">Start chatting →</a>');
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
    var proCard = document.getElementById(String(plan || 'pro').replace(/_year$/, '') + '-card');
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
    // Yearly plans reuse their card button (btn-pro_year -> btn-pro).
    var base = plan.replace(/_year$/, '');
    var btn = document.getElementById('btn-' + base);
    if (!btn) return;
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
        if (r.status === 404) { showErr('Checkout is not available on this deployment.'); btn.disabled = false; btn.textContent = 'Try Again'; return; }
        var msg = d.error === 'gateway_error'
          ? 'Payment gateway error. Please try again later.'
          : d.error === 'gateway_unreachable'
            ? 'Payment gateway unreachable. Please try again.'
            : 'Failed to create invoice: ' + (d.error || r.status);
        showErr(msg);
        btn.disabled = false; btn.textContent = 'Try Again';
        return;
      }

      if (d.mode === 'manual') showManualPayment(d, plan);
      else showPayment(d, plan);
    } catch (e) {
      showErr('Network error: ' + (e && e.message ? e.message : 'checkout failed'));
      btn.disabled = false; btn.textContent = 'Try Again';
    }
  }
  window.checkout = checkout;

  function step(n, label, done) {
    return '<div class="step' + (done ? ' done' : '') + '">' +
      '<span class="dot">' + (done ? '✓' : n) + '</span>' +
      '<span>' + label + '</span></div>';
  }

  // Manual GoPay QR: show the owner's QRIS, the exact amount to send, and an
  // approval-code box. The page keeps polling so Pro can appear on its own
  // once the receipt is matched (IMAP watcher) or the code is redeemed.
  function showManualPayment(d, plan) {
    var code = params.get('code') || '';
    var how = d.qris
      ? 'Scan this QR with GoPay'
      : 'Send GoPay to <b>' + (d.number || d.payee || 'the seller') + '</b>';
    // Reusable status layout: a step-by-step checklist whose items flip to
    // done as each part completes (redirect, payment, approval).
    showOk(
      '<div class="steps">' +
      step(1, 'Open the payment page', true) +
      step(2, 'Pay the exact amount to the QR / GoPay number', true) +
      step(3, 'Approval (automatic from receipt email, or code below)', false) +
      '</div>' +
      how + ' and send exactly <b>' + rupiah(d.amount) + '</b> (the exact amount identifies your invoice).<br>' +
      (d.qris ? '<div style="margin:12px auto;text-align:center">' + qrSvg(d.qris) + '</div>' : '') +
      'Payee: <b>' + (d.payee || 'AlyszAgent') + '</b>' +
      (d.number ? ' · GoPay <b>' + d.number + '</b>' : '') + '<br>' +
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

  // Back from Tripay: the return_url carries the ref.
  function showInvoice(invoiceRef, referenceId) {
    showOk('Invoice <code>' + invoiceRef + '</code> is being processed. ' +
      'If you already paid, wait a few seconds…');
    pollStatus({ ref: invoiceRef, reference: referenceId });
  }

  // Promo code, e.g. ARRIVEALAGENT: Pro for 3 weeks.
  (function wireRedeem() {
    var form = document.getElementById('redeemForm');
    if (!form) return;
    var input = document.getElementById('redeemCode');
    var box = document.getElementById('redeemMsg');
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var code = (input.value || '').trim().toUpperCase();
      if (!code) { input.focus(); return; }
      box.classList.add('show');
      box.textContent = 'Checking the code\u2026';
      try {
        var r = await fetch('/api/redeem?code=' + encodeURIComponent(code), { credentials: 'include', cache: 'no-store' });
        var d = await r.json();
        if (d.ok) {
          box.innerHTML = '\u2713 Code accepted! <b>' + String(d.plan || 'Pro') + '</b> is active for ' +
            Number(d.days || 21) + ' days. <a href="/#studio">Start chatting \u2192</a>';
          showProBadge(d.plan);
        } else if (d.error === 'already_used') {
          box.textContent = 'This browser already redeemed a promo code.';
        } else if (d.error === 'expired') {
          box.textContent = 'That code has expired.';
        } else if (d.error === 'invalid') {
          box.textContent = 'That code is not valid. Check the spelling.';
        } else {
          box.textContent = 'Could not redeem the code. Try again later.';
        }
      } catch (err) {
        box.textContent = 'Network error. Try again.';
      }
    });
  })();

})();
