// The site's own script (kept out of the page so the page's security policy allows only scripts from this site).
(() => {
  const wall = document.getElementById('wall');
  const item = (li, href) => ({ id: li.dataset.id, name: li.querySelector('span').textContent, icon: li.querySelector('svg').outerHTML, d: li.dataset.d, s: li.dataset.s, k: li.dataset.k, g: li.dataset.g, href: href ?? li.querySelector('a').getAttribute('href') });
  // the app's own parts (Write, Draw, Templates...) first, then the PDF tools
  const parts = [...document.querySelectorAll('#feats li')].map(li => item(li));
  const tools = [...wall.querySelectorAll('li.brick')].map(li => item(li, `app/#tool=${li.dataset.id}`));
  // the everyday jobs first; the rest in the app's own order
  const FIRST = ['merge', 'split', 'compress', 'pdf-to-word', 'office-to-pdf', 'images-to-pdf', 'pdf-to-images', 'sign', 'fill-form', 'organize', 'rotate', 'ocr', 'protect', 'unlock', 'redact'];
  const rank = t => { const i = FIRST.indexOf(t.id); return i < 0 ? FIRST.length : i; };
  tools.sort((a, b) => rank(a) - rank(b));
  tools.unshift(...parts);
  const search = document.getElementById('tq'), none = document.querySelector('.hero-tools .none');
  // on a phone the examples do not fit and were cut mid-word: just "Search 79 tools" there
  const fullHint = search.placeholder, narrow = matchMedia('(max-width: 560px)');
  const hint = () => { search.placeholder = narrow.matches ? fullHint.replace(/:.*$/, '') : fullHint; };
  hint(); narrow.addEventListener('change', hint);
  let words = [];
  const Q = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/></svg>';
  const attr = x => x.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  // a tool's line on its card: its short line (scripts/site-cards.ts), else the first sentence of what it does
  const line = d => (d.match(/^.*?[.!?](\s|$)/) || [d])[0].trim();
  const card = t => `<li><a class="tcard" href="${t.href}"><span class="ti">${t.icon}</span><b>${t.name}</b><small>${attr(t.s || line(t.d))}</small></a></li>`;
  /* the short wall: half the app's own parts, half the everyday PDF jobs */
  const TASTE = ['pdf', 'write', 'sheets', 'slides', 'draw', 'scan', 'merge', 'split', 'compress', 'pdf-to-word', 'office-to-pdf', 'sign'];
  let chip = '', open = false;
  wall.addEventListener('click', e => {
    if (!e.target.closest('.tmore')) return;
    open = true; build();
    const f = wall.querySelector('a.tcard'); if (f) f.focus({ preventScroll: true });
  });
  function build() {
    const list = tools.filter(t => (!chip || t.g === chip) && words.every(w => `${t.name} ${t.d} ${t.k}`.toLowerCase().includes(w)));
    // a result whose name has the words comes before one that only mentions them (Sign before Inspect for "sign"),
    // since Enter goes to the first; otherwise the order stays as it was
    if (words.length) { const named = t => words.every(w => t.name.toLowerCase().includes(w)) ? 0 : 1; list.sort((a, b) => named(a) - named(b)); }
    none.hidden = list.length > 0;
    const cnt = document.getElementById('tcount'); if (cnt) cnt.textContent = words.length || chip ? `${list.length} tool${list.length === 1 ? '' : 's'}` : '';
    /* with no search and no chip, the wall is a short taste: the first 12, then one button for the rest */
    const short = !open && !words.length && !chip;
    const shown = short ? TASTE.map(id => list.find(t => t.id === id)).filter(Boolean) : list;
    wall.innerHTML = `<ul class="tgrid" aria-label="Tools">${shown.map(card).join('')}</ul>`
      + (short ? '<button type="button" class="tmore">Show all tools</button>' : '');
    if (words.length) showFirst();
  }
  /* on a phone the Download button and the chips push the results below the fold (and under the keyboard): bring
     the first result up into view, keeping the search box itself in sight below the sticky bar */
  function showFirst() {
    if (!narrow.matches) return;
    const first = wall.querySelector('a.tcard') || (none.hidden ? null : none); if (!first) return;
    const bar = document.querySelector('header.top'), barH = bar ? bar.getBoundingClientRect().bottom : 0;
    const vh = window.visualViewport ? window.visualViewport.height : innerHeight;
    const r = first.getBoundingClientRect(), box = search.getBoundingClientRect();
    const by = Math.min(r.bottom + 12 - vh, box.top - barH - 8);
    if (by > 1) scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  document.querySelector('.chips').addEventListener('click', e => {
    const b = e.target.closest('[data-chip]'); if (!b) return;
    chip = b.dataset.chip;
    document.querySelectorAll('.chips [data-chip]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    build();
  });
  build();
  const clear = document.querySelector('.tclear');
  let typed = 0;
  search.addEventListener('input', () => { clear.hidden = !search.value; if (typed) return; typed = requestAnimationFrame(() => { typed = 0; words = search.value.toLowerCase().split(/\s+/).filter(Boolean); build(); }); });
  clear.addEventListener('click', () => { search.value = ''; search.dispatchEvent(new Event('input')); search.focus(); });
  search.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); const all = wall.querySelectorAll('a.tcard'); if (all.length === 1) location.href = all[0].href; else if (all.length) all[0].focus(); });

  // pop-ups: a group's tools, a feature's details, the file list, install steps, links out
  const openPop = id => { const d = document.getElementById(id); if (d && !d.open) d.showModal(); return d; };
  document.addEventListener('click', e => {
    const o = e.target.closest('[data-open]'); if (o) { openPop(o.dataset.open); return; }
    if (e.target.closest('[data-close]')) { e.target.closest('dialog').close(); return; }
    // a click on the dim area outside a pop-up closes it
    if (e.target instanceof HTMLDialogElement) { const r = e.target.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close(); }
  });

  // the ? on each brick: hover (after a short wait, then straight away along the row), focus or tap
  let tip = null, owner = null, timer = 0, warm = 0;
  const show = q => {
    clearTimeout(timer);
    if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; tip.id = 'tip'; tip.setAttribute('role', 'tooltip'); }
    // inside an open pop-up the note must live in it, or the pop-up covers it
    const host = q.closest('dialog') || document.body; if (tip.parentElement !== host) host.append(tip);
    tip.hidden = false;
    if (owner) owner.removeAttribute('aria-describedby');
    owner = q; q.setAttribute('aria-describedby', 'tip');
    tip.textContent = q.dataset.tip;
    tip.classList.toggle('instant', Date.now() < warm); tip.classList.remove('on');
    const r = q.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    const below = r.top - h - 8 < 8, left = Math.min(innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
    tip.style.left = left + 'px'; tip.style.top = (below ? r.bottom + 8 : r.top - h - 8) + 'px';
    tip.style.transformOrigin = `${r.left + r.width / 2 - left}px ${below ? '0' : '100%'}`;
    requestAnimationFrame(() => tip.classList.add('on'));
  };
  const hide = () => { clearTimeout(timer); if (!owner) return; if (tip.classList.contains('on')) warm = Date.now() + 500; tip.classList.remove('on'); owner.removeAttribute('aria-describedby'); owner = null; setTimeout(() => { if (!owner) tip.hidden = true; }, 160); };
  const qOf = e => e.target.closest && e.target.closest('.q');
  document.addEventListener('pointerover', e => { const q = qOf(e); if (!q || e.pointerType !== 'mouse' || q === owner) return; clearTimeout(timer); timer = setTimeout(() => show(q), Date.now() < warm ? 0 : 280); });
  document.addEventListener('pointerout', e => { const q = qOf(e); if (q && !q.contains(e.relatedTarget)) hide(); });
  document.addEventListener('focusin', e => { const q = qOf(e); if (q && q.matches(':focus-visible')) show(q); });
  document.addEventListener('focusout', e => { if (qOf(e)) hide(); });
  document.addEventListener('click', e => { const q = qOf(e); if (!q) return hide(); owner === q ? hide() : show(q); });
  addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  addEventListener('scroll', hide, { passive: true });
})();

// the page keeps working without internet once it has been opened (the app under /app/ has its own worker). Browsers
// allow a worker on https and on this computer (localhost) only; where one cannot start, the page simply needs the
// internet, which it does anyway the first time, so a failure is noted in the console and nothing more.
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(e => console.warn('No offline copy of this page:', e));
