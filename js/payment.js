// js/payment.js — alur checkout buat AlyszAgent Pro/Max.
// Works in mock mode (no Tripay credentials) and real mode (Tripay QRIS).
(function () {
  var invoiceId = new URLSearchParams(location.search).get('invoice');
  var plan = new URLSearchParams(location.search).get('plan');

  // --- render state on load -----------------------------------------------
  if (invoiceId) showInvoice(invoiceId, plan);
  else pollStatus();

  async function pollStatus() {
    try {
      var r = await fetch('/api/status', { credentials: 'include' });
      var d = await r.json();
      if (d.pro) {
        showProBadge(d.plan);
        showOk('✓ Pro account active! You have unlimited access. <a href="/">Start chatting →</a>');
        // Refresh page every 10s to keep status in sync
        setTimeout(pollStatus, 10000);
      } else {
        setTimeout(pollStatus, 3000);
      }
    } catch (e) { setTimeout(pollStatus, 5000); }
  }

  function showProBadge(plan) {
    ['btn-pro','btn-max'].forEach(function(id) {
      var b = document.getElementById(id);
      if (b) { b.textContent = '✓ Sudah Pro'; b.disabled = true; }
    });
    var cards = document.querySelectorAll('.card');
    cards.forEach(function(c) { c.style.opacity = '0.5'; });
    var proCard = document.getElementById(plan + '-card');
    if (proCard) { proCard.style.opacity = '1'; var btn = proCard.querySelector('.cta'); if (btn) { btn.textContent = '✓ Plan Aktif'; btn.disabled = true; } }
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
  function goHome() { location.href = '/'; }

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

      if (!r.ok) { showErr('Failed to create invoice: ' + (d.error || r.status)); btn.disabled = false; btn.textContent = 'Try Again'; return; }

      if (d.mode === 'mock') {
        showMockPayment(d, plan);
      } else {
        showQRIS(d, plan);
      }
    } catch (e) { showErr('Network error: ' + e.message); btn.disabled = false; btn.textContent = 'Try Again'; }
  }

  function showMockPayment(d, plan) {
    showOk('Mock mode: Invoice <code>' + d.ref + '</code> created (Rp ' + d.amount.toLocaleString('id') + ').' +
      ' Set <code>TRIPAY_API_KEY</code> in Vercel to enable real QRIS. ' +
      '<button class="cta" style="margin-top:1rem" onclick="simulatePaid(\'' + d.ref + '\',\'' + plan + '\')">Simulate Payment (test)</button>');
  }

  // Real QRIS: open Tripay checkout in popup, then poll /api/status.
  function showQRIS(d, plan) {
    showOk('Silakan bayar via QRIS. Popup akan terbuka.<br>' +
      'Invoice: <code>' + d.ref + '</code> · Rp ' + d.amount.toLocaleString('id') +
      '<br><br>Jangan tutup halaman ini sebelum popup selesai.');
    if (d.checkout_url) window.open(d.checkout_url, '_blank', 'width=400,height=600');
    // Poll for pro status (Tripay webhook hits /api/callback after payment).
    var tries = 0;
    var interval = setInterval(async function() {
      tries++;
      try {
        var r = await fetch('/api/status', { credentials: 'include' });
        var s = await r.json();
        if (s.pro) {
          clearInterval(interval);
          showProBadge(s.plan);
          showOk('✓ Payment successful! Pro account active. <a href="/">Start chatting →</a>');
        } else if (tries > 120) { // 10 min timeout
          clearInterval(interval);
          showErr('Timed out. Make sure the QRIS is paid, then refresh the page.');
        }
      } catch (e) {}
    }, 5000);
  }

  // Test helper: simulates a paid webhook (only works in mock mode).
  async function simulatePaid(ref, plan) {
    try {
      await fetch('/api/callback', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ merchant_ref: ref, status: 'PAID', amount: 0 })
      });
      showOk('✓ Simulation succeeded! <a href="/">Start chatting →</a>');
      pollStatus();
    } catch (e) { showErr('Simulation failed: ' + e.message); }
  }
  window.simulatePaid = simulatePaid; // expose for onclick

  // Show invoice page after Tripay redirect (if user clicks "Selesai" in popup).
  function showInvoice(invoiceId, plan) {
    showOk('Invoice <code>' + invoiceId + '</code> diproses. ' +
      'Jika sudah bayar, tunggu beberapa detik…');
    pollStatus();
  }

})();
