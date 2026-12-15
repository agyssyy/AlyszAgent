(() => {
'use strict';
const $ = id => document.getElementById(id);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
const wait = ms => new Promise(r => setTimeout(r, ms));

/* smooth scroll */
let lenis = null;
if (!reduceMotion && window.Lenis) {
  lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
  const raf = t => { lenis.raf(t); requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
}
const scrollTo = el => lenis ? lenis.scrollTo(el, { offset: -70 }) : el.scrollIntoView({ behavior: 'smooth' });

/* reveals */
const revealIO = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); revealIO.unobserve(e.target); }
}), { threshold: 0.12 });
document.querySelectorAll('.reveal:not(.marquee)').forEach(el => revealIO.observe(el));

/* nav */
const nav = $('nav');
const onScroll = () => nav.classList.toggle('scrolled', scrollY > 30);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

/* typing headline */
const phrases = ['AlyszAgent codes while you ship ideas.', 'Plan. Write. Test. Ship.', 'Your codebase, on autopilot.', 'Changer of Google AI Studio.'];
const typedEl = $('typed');
let typeTimer = null;
if (reduceMotion) {
  typedEl.textContent = phrases[0];
} else {
  let pi = 0, ci = 0, del = false;
  function typeLoop() {
    const t = phrases[pi];
    if (!del) {
      ci++;
      typedEl.textContent = t.slice(0, ci);
      if (ci === t.length) { del = true; typeTimer = setTimeout(typeLoop, 2600); return; }
      typeTimer = setTimeout(typeLoop, 55);
      return;
    }
    ci--;
    typedEl.textContent = t.slice(0, ci);
    if (ci === 0) {
      del = false;
      pi = (pi + 1) % phrases.length;
      typeTimer = setTimeout(typeLoop, 500);
      return;
    }
    typeTimer = setTimeout(typeLoop, 26);
  }
  typeTimer = setTimeout(typeLoop, 400);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { clearTimeout(typeTimer); typeTimer = null; }
    else if (!typeTimer) typeLoop();
  });
}

/* agent loop */
const CODE = [
  ['com','# Token-bucket rate limiter with Redis backing.\n'],
  ['kw','import'],['',' time\n'],['kw','import'],['',' redis\n\n'],
  ['kw','class'],['',' '],['fn','RateLimiter'],['',':\n    '],
  ['kw','def'],['',' '],['fn','__init__'],['','(self, r, rate=100, burst=10):\n        self.redis = r\n        self.rate = rate\n        self.burst = burst\n\n    '],
  ['kw','def'],['',' '],['fn','allow'],['','(self, key):\n        now = time.monotonic()\n        tokens, ts = self._state(key)\n        tokens = '],
  ['kw','min'],['','(self.burst, tokens + (now - ts) * self.rate)\n        '],
  ['kw','if'],['',' tokens < '],['num','1'],['',':\n            '],
  ['kw','return False'],['','\n        self._save(key, tokens - 1, now)\n        '],
  ['kw','return True'],['','\n']
];

const DEMOS = {
  python: {
    file: 'limiter.py', testFile: 'test_limiter.py', test: 'pytest -q', code: CODE,
    tests: '<span class="com"># Unit tests for RateLimiter</span>\n<span class="kw">def</span> <span class="fn">test_burst</span>():\n    <span class="kw">assert</span> rl.allow(<span class="str">"ip:1"</span>)\n\n<span class="kw">def</span> <span class="fn">test_refill</span>():\n    <span class="kw">assert not</span> rl.allow(<span class="str">"ip:2"</span>)\n'
  },
  javascript: {
    file: 'limiter.js', testFile: 'limiter.test.js', test: 'npm test',
    code: [
      ['com','// Token-bucket rate limiter with Redis backing.\n'],
      ['kw','export class'],['',' '],['fn','RateLimiter'],['',' {\n  '],
      ['fn','constructor'],['','(redis, rate = 100, burst = 10) {\n    this.redis = redis\n    this.rate = rate\n    this.burst = burst\n  }\n\n  '],
      ['kw','async'],['',' '],['fn','allow'],['','(key) {\n    const { tokens, ts } = '],['kw','await'],['',' this.state(key)\n    const refilled = '],
      ['kw','Math.min'],['','(this.burst, tokens + (Date.now() - ts) / 1000 * this.rate)\n    '],
      ['kw','if'],['',' (refilled < '],['num','1'],['',') '],['kw','return false'],['','\n    '],['kw','await'],['',' this.save(key, refilled - 1)\n    '],['kw','return true'],['','\n  }\n}\n']
    ],
    tests: '<span class="com">// limiter.test.js</span>\n<span class="kw">test</span>(<span class="str">"burst"</span>, <span class="kw">async</span> () => {\n  <span class="kw">expect</span>(<span class="kw">await</span> rl.allow(<span class="str">"ip:1"</span>)).toBe(<span class="kw">true</span>)\n})\n'
  },
  typescript: {
    file: 'limiter.ts', testFile: 'limiter.test.ts', test: 'npx vitest run',
    code: [
      ['com','// Token-bucket rate limiter with Redis backing.\n'],
      ['kw','export class'],['',' '],['fn','RateLimiter'],['',' {\n  '],
      ['kw','constructor'],['','(private redis: Redis, private rate = 100, private burst = 10) {}\n\n  '],
      ['kw','async'],['',' '],['fn','allow'],[''],['','(key: string): Promise<boolean> {\n    const { tokens, ts } = '],['kw','await'],['',' this.state(key)\n    const refilled = '],
      ['kw','Math.min'],['','(this.burst, tokens + (Date.now() - ts) / 1000 * this.rate)\n    '],
      ['kw','if'],['',' (refilled < '],['num','1'],['',') '],['kw','return false'],['','\n    '],['kw','await'],['',' this.save(key, refilled - 1)\n    '],['kw','return true'],['','\n  }\n}\n']
    ],
    tests: '<span class="com">// limiter.test.ts</span>\n<span class="kw">it</span>(<span class="str">"allows a burst"</span>, <span class="kw">async</span> () => {\n  <span class="kw">expect</span>(<span class="kw">await</span> rl.allow(<span class="str">"ip:1"</span>)).toBe(<span class="kw">true</span>)\n})\n'
  },
  go: {
    file: 'limiter.go', testFile: 'limiter_test.go', test: 'go test ./...',
    code: [
      ['com','// Token-bucket rate limiter with Redis backing.\n'],
      ['kw','package'],['',' limiter\n\n'],
      ['kw','type'],['',' '],['fn','RateLimiter'],['',' '],['kw','struct'],['',' {\n    redis *redis.Client\n    rate  float64\n    burst float64\n}\n\n'],
      ['kw','func'],['',' (r *'],['fn','RateLimiter'],['',').'],['fn','Allow'],['','(ctx context.Context, key string) (bool, error) {\n    tokens, ts, err := r.state(ctx, key)\n    '],
      ['kw','if'],['',' err != '],['kw','nil'],['',' { '],['kw','return false'],['',', err }\n    refilled := '],
      ['fn','math.Min'],['','(r.burst, tokens+time.Since(ts).Seconds()*r.rate)\n    '],
      ['kw','if'],['',' refilled < '],['num','1'],['',' { '],['kw','return false'],['',', '],['kw','nil'],['',' }\n    '],['kw','return true'],['',' , r.save(ctx, key, refilled-1)\n}\n']
    ],
    tests: '<span class="com">// limiter_test.go</span>\n<span class="kw">func</span> <span class="fn">TestBurst</span>(t *testing.T) {\n    ok, _ := rl.Allow(ctx, <span class="str">"ip:1"</span>)\n    <span class="kw">if</span> !ok { t.Fatal(<span class="str">"expected allow"</span>) }\n}\n'
  },
  rust: {
    file: 'limiter.rs', testFile: 'limiter_test.rs', test: 'cargo test',
    code: [
      ['com','// Token-bucket rate limiter with Redis backing.\n'],
      ['kw','pub struct'],['',' '],['fn','RateLimiter'],['',' {\n    redis: Client,\n    rate: f64,\n    burst: f64,\n}\n\n'],
      ['kw','impl'],['',' '],['fn','RateLimiter'],['',' {\n    '],['kw','pub async fn'],['',' '],['fn','allow'],['','(&self, key: &str) -> Result<bool> {\n        let (tokens, ts) = self.state(key).await?;\n        let refilled = '],
      ['fn','self.burst.min'],['','(tokens + (now() - ts) * self.rate);\n        '],
      ['kw','if'],['',' refilled < '],['num','1.0'],['',' { '],['kw','return Ok(false)'],['','; }\n        self.save(key, refilled - '],['num','1.0'],['',').await?;\n        '],['kw','Ok(true)'],['','\n    }\n}\n']
    ],
    tests: '<span class="com">// tests/limiter.rs</span>\n<span class="kw">#[tokio::test]</span>\n<span class="kw">async fn</span> <span class="fn">burst</span>() {\n    <span class="kw">assert!</span>(rl.allow(<span class="str">"ip:1"</span>).await.unwrap());\n}\n'
  },
  sql: {
    file: 'rate_limit.sql', testFile: 'rate_limit_test.sql', test: 'psql -f test.sql',
    code: [
      ['com','-- Token-bucket rate limiter in Postgres\n'],
      ['kw','CREATE TABLE'],['',' rate_limits (\n  key        TEXT '],['kw','PRIMARY KEY'],['',' ,\n  tokens     NUMERIC '],['kw','NOT NULL'],['',' ,\n  updated_at TIMESTAMPTZ '],['kw','NOT NULL'],['',' '],['kw','DEFAULT'],['',' now()\n);\n\n'],
      ['kw','CREATE OR REPLACE FUNCTION'],['',' '],['fn','allow_request'],['','(k TEXT, rate NUMERIC, burst NUMERIC) '],['kw','RETURNS'],['',' BOOLEAN '],['kw','AS'],['',' $$\n  '],['kw','UPDATE'],['',' rate_limits\n  '],['kw','SET'],['',' tokens = LEAST(burst, tokens + rate), updated_at = now()\n  '],['kw','WHERE'],['',' key = k\n  '],['kw','RETURNING'],['',' tokens >= '],['num','1'],['',';\n$$ '],['kw','LANGUAGE'],['',' sql;\n']
    ],
    tests: '<span class="com">-- rate_limit_test.sql</span>\n<span class="kw">SELECT</span> allow_request(<span class="str">\'ip:1\'</span>, 100, 10);\n<span class="kw">SELECT</span> count(*) <span class="kw">FROM</span> rate_limits;\n'
  }
};

let lang = 'python';
const demo = () => DEMOS[lang] || DEMOS.python;

const PLAN = ['Inspect repo structure and existing tests','Add token-bucket limiter in src/limiter.py','Write unit tests for burst and refill','Run pytest and fix failures','Summarize diff for review'];
const TERM = [
  ['cmd','$ alysz run "add a token-bucket rate limiter"'],
  ['dim','Reading repository… 14 files, 3 test suites found.'],
  ['cmd','Writing src/limiter.py (+38 lines)'],
  ['cmd','Writing tests/test_limiter.py (+24 lines)'],
  ['dim','$ pytest -q'],
  ['ok','6 passed in 0.42s — all green'],
  ['ok','✓ Commit staged: "feat: token-bucket rate limiter"']
];
const codeEl = document.querySelector('#codePane code');
const codePane = $('codePane'), termEl = $('termOut'), planEl = $('planList');
const badge = $('agentBadge'), tabName = $('editorTabName');
const ftLimiter = $('ftLimiter'), ftTest = $('ftTest');
let running = false, stopped = false;

function buildPlan() {
  planEl.innerHTML = '';
  PLAN.forEach(p => { const li = document.createElement('li'); li.textContent = p; planEl.appendChild(li); });
}
function switchFile(name, active) {
  ftLimiter.classList.toggle('active', active === ftLimiter);
  ftTest.classList.toggle('active', active === ftTest);
  tabName.textContent = name;
}
function term(cls, s) {
  termEl.insertAdjacentHTML('beforeend', '<span class="' + cls + '">' + esc(s) + '</span>\n');
  termEl.scrollTop = termEl.scrollHeight;
}
async function typeCode() {
  for (const [cls, txt = ''] of demo().code) {
    codeEl.insertAdjacentHTML('beforeend', cls ? '<span class="' + cls + '">' + esc(txt) + '</span>' : esc(txt));
    codePane.scrollTop = codePane.scrollHeight;
    await wait(cls === 'com' ? 220 : 28);
    if (stopped) return;
  }
}
async function agentLoop() {
  if (running) return;
  running = true;
  while (!stopped) {
    codeEl.innerHTML = ''; termEl.innerHTML = '';
    badge.textContent = 'working…'; badge.classList.add('live');
    buildPlan(); switchFile(demo().file, ftLimiter);
    await wait(800); if (stopped) break;

    const items = [...planEl.children];
    for (let i = 0; i < items.length; i++) {
      items[i].classList.add('current');
      await wait(i === 0 ? 1000 : 700); if (stopped) break;
      items[i].classList.remove('current');
      items[i].classList.add('done');
    }
    if (stopped) break;

    term(...TERM[0]); await wait(700); if (stopped) break;
    term(...TERM[1]); await wait(450); if (stopped) break;
    await typeCode(); if (stopped) break;
    term('cmd', 'Writing ' + demo().file + ' (+38 lines)'); await wait(400); if (stopped) break;

    switchFile(demo().testFile, ftTest);
    codeEl.innerHTML = demo().tests;
    codePane.scrollTop = codePane.scrollHeight;
    term('cmd', 'Writing ' + demo().testFile + ' (+24 lines)'); await wait(1000); if (stopped) break;

    switchFile(demo().file, ftLimiter);
    term('dim', '$ ' + demo().test); await wait(800); if (stopped) break;
    term(...TERM[5]); await wait(600); if (stopped) break;
    term(...TERM[6]);
    badge.textContent = 'done ✓'; badge.classList.remove('live');
    await wait(4200);
  }
  running = false;
}
const demoEl = $('demo');
const demoIO = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { stopped = false; if (!running) agentLoop(); }
  else stopped = true;
}), { threshold: 0.15 });
demoIO.observe(demoEl);

/* language picker */
const langPick = $('langPick');
langPick.addEventListener('change', () => {
  lang = langPick.value;
  stopped = true;
  const restart = () => {
    if (running) return setTimeout(restart, 150);
    stopped = false;
    agentLoop();
  };
  setTimeout(restart, 150);
});
document.addEventListener('visibilitychange', () => {
  stopped = document.hidden;
  if (!document.hidden && !running) agentLoop();
});

/* marquee */
const langs = ['Python','TypeScript','Go','Rust','Ruby','Java','C#','PHP','Shell','Dart','Kotlin','Elixir'];
const track = $('marqueeTrack');
const groupHtml = '<div class="m-group">' + langs.map(l => '<span>' + l + '</span>').join('') + '</div>';
track.innerHTML = groupHtml + groupHtml;
if (reduceMotion) track.style.animation = 'none';

/* docs */
const DOCS = [
  { t:'Introduction', b:'<p>AlyszAgent is a focused AI workspace in the browser: one chat, every model, nothing to set up. Open Studio, describe what you need, and keep the answer.</p><h2>What it is</h2><p>A chat client for the Alagent Gateway. Ask questions, write and review code, and switch models from the picker above the composer.</p><h2>What it is not</h2><p>Not a plugin, not a browser extension, not an app you set up on your machine. Everything runs on this site.</p>' },
  { t:'Getting Started', b:'<p>Three steps, all inside this page:</p><h2>1. Open Studio</h2><p>Pick Enter Studio from the top bar. It opens full screen, no account needed.</p><h2>2. Pick a model</h2><p>The button above the chat lists the models your plan can use. Free covers two models; paid covers all of them.</p><h2>3. Ask</h2><p>Type a question or a task. Chat keeps it conversational; Code turns a build request into a short plan plus one card per file, each with copy and save buttons.</p>' },
  { t:'Plans & Usage', b:'<h2>Free</h2><p>A small daily request allowance on two models, reset every day.</p><h2>Paid</h2><p>Starter, Pro, Max and Ultra unlock every model with no request limit. Pro and Max can also be billed yearly.</p><h2>Paying</h2><p>Choose a plan, scan the QRIS code or transfer the exact amount, and your plan turns on for this browser when the payment is matched.</p><h2>Length</h2><p>Monthly plans run 30 days, yearly plans 365, counted from activation.</p>' },
  { t:'Other Devices', b:'<h2>Moving a plan</h2><p>On the paid device, open Studio and tap Other device next to the model picker. A QR and a link appear.</p><h2>Redeeming</h2><p>Scan with the other phone, or send the link. That browser gets its own session with the same plan and the same end date.</p><h2>Expiry</h2><p>The link is valid for 30 minutes after it is generated. Make a new one whenever you need it.</p>' },
  { t:'FAQ', b:'<h2>Do I need to download anything?</h2><p>No. The whole product lives in the browser.</p><h2>Which model powers it?</h2><p>AlyszAgent runs on the Alagent Gateway and keeps one identity regardless of the model behind a reply.</p><h2>Is my conversation stored?</h2><p>Chats stay in the page while it is open and are not written to a database.</p><h2>Can I stop a long answer?</h2><p>Yes. The Send button turns into Stop while a reply streams, and a reply that starts repeating itself is cut off automatically.</p>' }
];
const docs = $('docs'), backdrop = $('docsBackdrop'), sidebar = $('docsSidebar'), page = $('docsPage'), search = $('docsSearch');
let di = 0, lastFocus = null;

function renderDocs() {
  page.innerHTML = '<h1>' + DOCS[di].t + '</h1>' + DOCS[di].b;
  page.scrollTop = 0;
  const f = search.value.trim().toLowerCase();
  sidebar.innerHTML = '';
  let shown = 0;
  DOCS.forEach((d, i) => {
    if (f && !(d.t + ' ' + d.b).toLowerCase().includes(f)) return;
    shown++;
    const b = document.createElement('button');
    b.className = 'docs-nav-item' + (i === di ? ' active' : '');
    b.type = 'button';
    b.textContent = d.t;
    b.onclick = () => { di = i; renderDocs(); };
    sidebar.appendChild(b);
  });
  if (!shown) {
    const n = document.createElement('p');
    n.className = 'empty-note';
    n.textContent = 'No pages match.';
    sidebar.appendChild(n);
  }
}
function openDocs() {
  lastFocus = document.activeElement;
  docs.hidden = false; backdrop.hidden = false;
  search.value = ''; renderDocs(); search.focus();
}
function closeDocs() {
  docs.hidden = true; backdrop.hidden = true;
  if (lastFocus) lastFocus.focus();
}
$('docsLink').addEventListener('click', e => { e.preventDefault(); openDocs(); });
$('docsHeroLink').addEventListener('click', e => { e.preventDefault(); openDocs(); });
$('docsClose').addEventListener('click', closeDocs);
backdrop.addEventListener('click', closeDocs);
addEventListener('keydown', e => { if (e.key === 'Escape' && !docs.hidden) closeDocs(); });
search.addEventListener('input', renderDocs);
$('docsPrev').addEventListener('click', () => { di = (di - 1 + DOCS.length) % DOCS.length; renderDocs(); });
$('docsNext').addEventListener('click', () => { di = (di + 1) % DOCS.length; renderDocs(); });

/* anchor scroll */
document.querySelectorAll('a[href^="#"]:not(#docsLink):not([data-studio])').forEach(a => {
  a.addEventListener('click', e => {
    const t = document.querySelector(a.getAttribute('href'));
    if (!t) return;
    e.preventDefault(); scrollTo(t);
  });
});

/* dock: Chat / Code switch */
const dock = $('dock');
if (dock) {
  const ind = dock.querySelector('.dock-ind');
  const btns = [...dock.querySelectorAll('.dock-btn')];
  const select = name => {
    const b = btns.find(x => x.dataset.dock === name) || btns[0];
    btns.forEach(x => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    ind.style.width = b.offsetWidth + 'px';
    ind.style.transform = `translateX(${b.offsetLeft - btns[0].offsetLeft}px)`;
  };
  btns.forEach(b => b.addEventListener('click', () => {
    select(b.dataset.dock);
    if (b.dataset.dock === 'code') openDocs();
    else { if (!docs.hidden) closeDocs(); const s = document.querySelector('[data-studio]'); if (s) s.click(); }
  }));
  select('chat');
  addEventListener('resize', () => select(dock.querySelector('.dock-btn.is-on')?.dataset.dock || 'chat'));
  [$('docsClose'), backdrop].forEach(el => el && el.addEventListener('click', () => select('chat')));
  addEventListener('keydown', e => { if (e.key === 'Escape') select('chat'); });
}

/* share link feedback */
if (new URLSearchParams(location.search).get('claim') === 'expired') {
  const note = document.createElement('div');
  note.className = 'claim-note';
  note.innerHTML = '<p><b>That share link has expired.</b> On the device that paid, open Studio, tap \u201cOther device\u201d and scan a fresh QR. Links last 30 minutes.</p>' +
    '<button type="button" aria-label="Dismiss">&times;</button>';
  note.querySelector('button').addEventListener('click', () => note.remove());
  document.querySelector('main').prepend(note);
  history.replaceState({}, '', location.pathname + location.hash);
}

/* a dense halftone star behind the hero, blinking as a wave from the left */
(function star() {
  const cv = document.getElementById('heroSpark');
  const wrap = document.getElementById('heroSparkWrap');
  if (!cv || !wrap) return;
  const ctx = cv.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let dots = [], W = 0, H = 0, raf = 0, visible = true, start = 0;

  function build() {
    const brand = document.querySelector('.brand');
    const note = document.querySelector('.hero-note') || document.querySelector('.hero');
    if (!brand || !note) return;
    const vw = document.documentElement.clientWidth;
    const top = brand.getBoundingClientRect().top + window.scrollY + 10;
    const bottom = note.getBoundingClientRect().bottom + window.scrollY - 10;
    const left = 0;
    const width = Math.round(vw * 0.7);
    const height = Math.max(240, Math.round(bottom - top));
    wrap.style.left = left + 'px';
    wrap.style.top = Math.round(top) + 'px';
    wrap.style.width = width + 'px';
    wrap.style.height = height + 'px';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = width; H = height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cx = 0, cy = H / 2, Rx = vw * 0.7, Ry = H * 0.5;
    const pts = [];
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 4;
      const f = i % 2 ? 0.22 : 1;
      pts.push([cx + Math.cos(a) * Rx * f, cy + Math.sin(a) * Ry * f]);
    }
    const inside = (x, y) => {
      let hit = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    };
    let seed = 20261212;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const step = 2.35;
    dots = [];
    for (let gy = cy - Ry; gy <= cy + Ry; gy += step) {
      for (let gx = 0; gx <= cx + Rx; gx += step) {
        const x = gx + (rnd() - 0.5) * step * 0.7;
        const y = gy + (rnd() - 0.5) * step * 0.7;
        if (!inside(x, y)) continue;
        dots.push({ x, y, s: 1.8 + rnd() * 1.0, ph: (x / W) * 0.9 + rnd() * 0.1 });
      }
    }
    paint(performance.now());
  }

  function paint(now) {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#10054D';
    const cycle = 3000;
    const t = (now - start) / cycle;
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i];
      const v = reduce ? 0 : (t + d.ph) % 1;
      if (v >= 0.52) continue;
      ctx.fillRect(d.x - d.s / 2, d.y - d.s / 2, d.s, d.s);
    }
  }

  function loop(now) {
    paint(now);
    raf = visible ? requestAnimationFrame(loop) : 0;
  }

  function play() {
    if (reduce) { paint(0); return; }
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  start = performance.now();
  build();
  play();
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(es => {
      visible = es[0].isIntersecting;
      if (visible && !reduce && !raf) raf = requestAnimationFrame(loop);
    }, { threshold: 0 }).observe(cv);
  }
  let rz = 0;
  const rebuild = () => { build(); play(); };
  addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(rebuild, 160); });
  addEventListener('load', () => setTimeout(rebuild, 120));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => setTimeout(rebuild, 60));
})();

/* gsap entrance for the window only (cards use their own reveal) */
if (window.gsap && !reduceMotion) {
  gsap.from('.macos', { opacity: 0, y: 50, rotateX: 7, transformOrigin: '50% 100%', duration: 1, ease: 'power3.out', delay: .15 });
}
})();
