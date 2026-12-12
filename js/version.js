fetch('/VERSION', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
  var v = (t || '').trim();
  if (!v) return;
  document.querySelectorAll('[data-version]').forEach(function (el) { el.textContent = 'v' + v; });
}).catch(function () {});
