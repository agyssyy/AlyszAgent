// Sign in with Google, and the account chip in the nav.
// The session is a signed HttpOnly cookie set by /api/auth; the profile
// (name, email, picture) comes straight from the Google account.
(() => {
  const btn = document.getElementById('authBtn');
  const menu = document.getElementById('authMenu');
  const label = document.getElementById('authLabel');
  const ava = document.getElementById('authAva');
  if (!btn || !menu) return;

  let user = null;
  let configured = false;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const first = n => String(n || '').trim().split(/\s+/)[0] || 'Akun';

  function paintAvatar(el, u, size) {
    if (u && u.picture) {
      el.innerHTML = '<img alt="" width="' + size + '" height="' + size + '" src="' + esc(u.picture) + '"/>';
    } else {
      el.textContent = u ? first(u.name).charAt(0).toUpperCase() : '?';
    }
  }

  function render() {
    ava.hidden = !user;
    paintAvatar(ava, user, 22);
    label.textContent = user ? first(user.name) : 'Sign in';
    btn.title = user ? user.email : 'Sign in with Google';
    if (user) {
      menu.innerHTML =
        '<div class="nav-auth-who"><span class="nav-auth-big"></span><div class="nav-auth-txt">' +
        '<b>' + esc(user.name) + '</b><small>' + esc(user.email) + '</small></div></div>' +
        '<button type="button" class="nav-auth-out" id="authOut">Sign out</button>';
      paintAvatar(menu.querySelector('.nav-auth-big'), user, 34);
      menu.querySelector('#authOut').addEventListener('click', () => {
        fetch('/api/auth?action=logout', { cache: 'no-store' }).finally(() => location.reload());
      });
    } else {
      menu.innerHTML =
        '<a class="nav-auth-item" href="/api/auth?action=start&provider=google&next=' +
        encodeURIComponent(location.pathname + location.hash) + '">' +
        '<svg width="15" height="15" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.7-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.5l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.7-.4-3.9z"/></svg>' +
        'Continue with Google</a>';
    }
  }

  btn.addEventListener('click', e => {
    e.stopPropagation();
    if (!user) {
      location.href = '/api/auth?action=start&provider=google&next=' +
        encodeURIComponent(location.pathname + location.hash);
      return;
    }
    menu.hidden = !menu.hidden;
    btn.setAttribute('aria-expanded', String(!menu.hidden));
  });
  document.addEventListener('click', () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); });
  menu.addEventListener('click', e => e.stopPropagation());

  fetch('/api/auth?action=me', { cache: 'no-store' })
    .then(r => r.json())
    .then(j => {
      user = (j && j.user) || null;
      configured = !!(j && j.configured);
      window.AUTH = { user, configured };
      document.dispatchEvent(new CustomEvent('authchange', { detail: window.AUTH }));
      render();
    })
    .catch(() => {});

  // Surface ?auth_error=... from the OAuth redirect once, then clean the URL.
  const q = new URLSearchParams(location.search);
  const err = q.get('auth_error');
  if (err) {
    const msg = err === 'not_configured'
      ? 'Login Google belum disetup (GOOGLE_CLIENT_ID kosong di server).'
      : err === 'state'
        ? 'Login keburu expired, coba lagi.'
        : 'Login gagal, coba lagi.';
    const note = document.createElement('div');
    note.className = 'nav-auth-note';
    note.textContent = msg;
    document.body.appendChild(note);
    setTimeout(() => note.remove(), 6000);
    q.delete('auth_error');
    const clean = location.pathname + (q.toString() ? '?' + q.toString() : '') + location.hash;
    history.replaceState(null, '', clean);
  }
})();
