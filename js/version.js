fetch('/VERSION', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
  var v = (t || '').trim();
  var el = document.getElementById('appVersion');
  if (el && v) el.textContent = 'v' + v;
}).catch(function () {});
