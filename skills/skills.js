// /skills - renders the design skills the studio feeds its code mode.
(function () {
  const CARDS = ["premium", "asdpqa", "colour", "building"];
  const state = { tag: 'all', q: '' };
  const cardsEl = document.querySelectorAll('.sk-card');
  const chips = Array.from(document.querySelectorAll('.sk-chip'));
  const input = document.getElementById('skSearch');
  const empty = document.getElementById('skEmpty');

  function renderMD(md) {
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const inline = t => esc(t)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>');
    const out = [];
    const lines = String(md).split('\n');
    let list = null, inTable = false;
    const closeList = () => { if (list) { out.push('</' + list + '>'); list = null; } };
    for (const raw of lines) {
      const line = raw.replace(/\s+$/, '');
      if (/^```/.test(line)) { closeList(); continue; }
      if (/^#{1,4} /.test(line)) {
        closeList();
        const h = line.replace(/^#+ /, '');
        const tag = /^## /.test(line) ? 'h3' : (/^### /.test(line) ? 'h4' : 'h2');
        out.push('<' + tag + '>' + inline(h) + '</' + tag + '>');
        continue;
      }
      if (/^\|.*\|$/.test(line)) { closeList(); continue; }
      if (/^[-*] /.test(line)) { if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; } out.push('<li>' + inline(line.replace(/^[-*] \s*/, '')) + '</li>'); continue; }
      if (/^\d+\. /.test(line)) { if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; } out.push('<li>' + inline(line.replace(/^\d+\. \s*/, '')) + '</li>'); continue; }
      if (/^---+$/.test(line)) { closeList(); out.push('<hr>'); continue; }
      if (/^> /.test(line)) { closeList(); out.push('<p class="q">' + inline(line.replace(/^> \s*/, '')) + '</p>'); continue; }
      if (!line) { closeList(); continue; }
      out.push('<p>' + inline(line) + '</p>');
    }
    closeList();
    return out.join('');
  }

  async function load(name) {
    const md = document.querySelector('[data-render="' + name + '"]');
    const btn = document.querySelector('[data-src="' + name + '"]');
    if (md && !md.innerHTML.trim()) {
      try {
        const r = await fetch('/skills/md/' + name + '.md?v=20261213', { cache: 'no-store' });
        if (r.ok) md.innerHTML = renderMD(await r.text());
      } catch (e) { md.textContent = 'Could not load this skill.'; }
    }
    return name;
  }

  document.querySelectorAll('.sk-body').forEach(d => {
    const card = d.closest('.sk-card');
    d.addEventListener('toggle', () => {
      if (d.open) load(card.querySelector('[data-render]').dataset.render);
    });
  });

  document.querySelectorAll('.sk-copy').forEach(b => {
    b.addEventListener('click', async () => {
      const name = b.dataset.src;
      b.classList.remove('is-done');
      try {
        await navigator.clipboard.writeText(await load(name).then(() => fetch('/skills/md/' + name + '.md?v=20261213').then(r => r.text())));
        b.textContent = 'Copied ✓'; b.classList.add('is-done');
        setTimeout(() => { b.textContent = 'Copy markdown'; b.classList.remove('is-done'); }, 2200);
      } catch (e) { b.textContent = 'Copy failed'; }
    });
  });

  function apply() {
    let shown = 0;
    cardsEl.forEach(c => {
      const tags = (c.dataset.tags || '').split(/\s+/);
      const hit = (state.tag === 'all' || tags.indexOf(state.tag) >= 0) && (!state.q || c.textContent.toLowerCase().includes(state.q));
      c.hidden = !hit;
      if (hit) shown++;
    });
    empty.hidden = shown > 0;
  }

  chips.forEach(ch => ch.addEventListener('click', () => {
    state.tag = ch.dataset.tag;
    chips.forEach(x => x.setAttribute('aria-pressed', String(x === ch)));
    apply();
  }));
  input.addEventListener('input', () => { state.q = input.value.trim().toLowerCase(); apply(); });
  apply();
})();
