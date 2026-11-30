// The site's own script (kept out of the page so the page's security policy allows only scripts from this site).
(() => {
  const wall = document.getElementById('wall');
  const tools = [...wall.querySelectorAll('li.brick')].map(li => ({ id: li.dataset.id, name: li.querySelector('span').textContent, icon: li.querySelector('svg').outerHTML, d: li.dataset.d, k: li.dataset.k || '', g: li.dataset.g }));
  // the everyday jobs first; the rest in the app's own order
  const FIRST = ['merge', 'split', 'compress', 'pdf-to-word', 'office-to-pdf', 'images-to-pdf', 'pdf-to-images', 'sign', 'fill-form', 'organize', 'rotate', 'ocr', 'protect', 'unlock', 'redact', 'annotate', 'page-numbers', 'watermark', 'pdf-to-excel'];
  const rank = t => { const i = FIRST.indexOf(t.id); return i < 0 ? FIRST.length : i; };
  tools.sort((a, b) => rank(a) - rank(b));
  const search = document.getElementById('tq'), none = document.querySelector('.hero-tools .none');
  let words = [];
  const Q = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/></svg>';
  const attr = x => x.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const names = { organize: 'Organize', edit: 'Edit', convert: 'Convert', optimize: 'Optimize', protect: 'Protect', automate: 'Automate' };
  const groups = document.querySelector('.groups');
  const count = g => tools.filter(t => t.g === g).length;
  groups.innerHTML = `<button type="button" data-g="" aria-pressed="true">All<span>${tools.length}</span></button>` +
    Object.keys(names).map(g => `<button type="button" data-g="${g}" aria-pressed="false">${names[g]}<span>${count(g)}</span></button>`).join('');
  let active = '';
  const tone = i => { const v = ((i * 37) % 11) - 5; return `hsl(9 ${69 + v / 2}% ${38.5 + v * 0.45}%)`; };
  const GAP = 6;
  function build() {
    const had = document.activeElement && wall.contains(document.activeElement) ? document.activeElement.closest('.brick')?.querySelector('a.go')?.getAttribute('href') : null;
    const wasQ = had && document.activeElement.classList.contains('q');
    // the group chosen, then the words typed (in the name or what it does)
    const list = tools.filter(t => (!active || t.g === active) && words.every(w => `${t.name} ${t.d} ${t.k}`.toLowerCase().includes(w)));
    none.hidden = list.length > 0;
    // each group button counts what the typed words find in it
    const hit = t => words.every(w => `${t.name} ${t.d} ${t.k}`.toLowerCase().includes(w));
    groups.querySelectorAll('button').forEach(x => { const g = x.dataset.g; x.querySelector('span').textContent = tools.filter(t => (!g || t.g === g) && hit(t)).length; });
    const cnt = document.getElementById('tcount'); if (cnt) cnt.textContent = words.length || active ? `${list.length} tool${list.length === 1 ? '' : 's'}` : '';
    const W = wall.clientWidth;
    const per = Math.max(W < 300 ? 1 : 2, Math.floor((W + GAP) / (196 + GAP)));
    const b = (W - (per - 1) * GAP) / per;
    const rows = []; let i = 0, r = 0;
    while (i < list.length) {
      const odd = per > 1 && r % 2 === 1, n = odd ? per - 1 : per;
      const row = list.slice(i, i + n); i += n;
      while (row.length < n) row.push(null);
      rows.push({ odd, row }); r++;
    }
    let k = 0;
    wall.innerHTML = rows.map(({ odd, row }) => {
      const half = `<div class="brick half" aria-hidden="true" style="flex:0 0 ${b / 2 - GAP / 2}px"></div>`;
      const cells = row.map(t => t ? `<div class="brick" role="listitem" data-g="${t.g}" style="flex:0 0 ${b}px;background:${tone(k++)}"><a class="go" href="app/#tool=${t.id}">${t.icon}<span>${t.name}</span></a>${t.d ? `<button type="button" class="q" data-tip="${attr(t.d)}" aria-label="About ${attr(t.name)}">${Q}</button>` : ''}</div>`
        : `<div class="brick fill" aria-hidden="true" style="flex:0 0 ${b}px"></div>`).join('');
      return `<div class="course" role="none">${odd ? half : ''}${cells}${odd ? half : ''}</div>`;
    }).join('');
    if (had) { const a = [...wall.querySelectorAll('a.go')].find(x => x.getAttribute('href') === had); if (a) (wasQ ? a.parentElement.querySelector('.q') || a : a).focus({ preventScroll: true }); }
    wall.setAttribute('role', 'list'); wall.setAttribute('aria-label', active ? `${names[active]} tools` : 'Tools in PDFBrick');
  }
  build();
  let w = wall.clientWidth;
  // one rebuild a frame while the window is dragged wider or narrower
  let queued = 0;
  addEventListener('resize', () => { if (queued) return; queued = requestAnimationFrame(() => { queued = 0; if (wall.clientWidth !== w) { w = wall.clientWidth; build(); } }); });
  // one rebuild a frame however fast the typing; focus stays on the same tool across rebuilds
  const clear = document.querySelector('.tclear');
  let typed = 0;
  search.addEventListener('input', () => { clear.hidden = !search.value; if (typed) return; typed = requestAnimationFrame(() => { typed = 0; words = search.value.toLowerCase().split(/\s+/).filter(Boolean); build(); }); });
  clear.addEventListener('click', () => { search.value = ''; search.dispatchEvent(new Event('input')); search.focus(); });
  // Enter opens the tool when only one is found; with more, it moves to the first so arrows and Tab pick one
  search.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); const all = wall.querySelectorAll('a.go'); if (all.length === 1) location.href = all[0].href; else if (all.length) all[0].focus(); else none.animate([{ opacity: 0.4 }, { opacity: 1 }], 200); });
  groups.addEventListener('click', e => {
    const btn = e.target.closest('button'); if (!btn) return;
    active = btn.dataset.g;
    groups.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === btn)));
    build();
  });
  // no build-up animation: the wall is the first thing people use, so it is there at once

  // the ? on each brick: hover (after a short wait, then straight away along the row), focus or tap
  let tip = null, owner = null, timer = 0, warm = 0;
  const show = q => {
    clearTimeout(timer);
    if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; tip.id = 'tip'; tip.setAttribute('role', 'tooltip'); document.body.append(tip); }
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
  wall.addEventListener('pointerover', e => { const q = qOf(e); if (!q || e.pointerType !== 'mouse' || q === owner) return; clearTimeout(timer); timer = setTimeout(() => show(q), Date.now() < warm ? 0 : 280); });
  wall.addEventListener('pointerout', e => { const q = qOf(e); if (q && !q.contains(e.relatedTarget)) hide(); });
  wall.addEventListener('focusin', e => { const q = qOf(e); if (q && q.matches(':focus-visible')) show(q); });
  wall.addEventListener('focusout', e => { if (qOf(e)) hide(); });
  document.addEventListener('click', e => { const q = qOf(e); if (!q) return hide(); owner === q ? hide() : show(q); });
  addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  addEventListener('scroll', hide, { passive: true });
})();

// the page keeps working without internet once it has been opened (the app under /app/ has its own worker)
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
