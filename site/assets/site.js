// The site's own script (kept out of the page so the page's security policy allows only scripts from this site).
(() => {
  const wall = document.getElementById('wall');
  const tools = [...wall.querySelectorAll('li.brick')].map(li => ({ id: li.dataset.id, name: li.querySelector('span').textContent, icon: li.querySelector('svg').outerHTML, d: li.dataset.d, k: li.dataset.k, g: li.dataset.g }));
  // the everyday jobs first; the rest in the app's own order
  const FIRST = ['merge', 'split', 'compress', 'pdf-to-word', 'office-to-pdf', 'images-to-pdf', 'pdf-to-images', 'sign', 'fill-form', 'organize', 'rotate', 'ocr', 'protect', 'unlock', 'redact'];
  const rank = t => { const i = FIRST.indexOf(t.id); return i < 0 ? FIRST.length : i; };
  tools.sort((a, b) => rank(a) - rank(b));
  const search = document.getElementById('tq'), none = document.querySelector('.hero-tools .none');
  let words = [];
  const Q = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/></svg>';
  const attr = x => x.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  // the groups, each with what it is for in a few words
  const GROUPS = { organize: ['Organize', 'Merge, split, reorder'], edit: ['Edit', 'Text, sign, forms, notes'], convert: ['Convert', 'To and from Office, pictures'], optimize: ['Optimize', 'Compress, OCR, extract'], protect: ['Protect', 'Redact, password, sign'], automate: ['Automate', 'Many files at once'] };
  const tone = i => { const v = ((i * 37) % 11) - 5; return `hsl(9 ${69 + v / 2}% ${38.5 + v * 0.45}%)`; };
  const GAP = 6;
  /** Lays bricks in courses, every other one offset by half a brick, as a wall is laid. */
  function lay(host, items, cell, min = 196, least = 2) {
    const W = host.clientWidth || host.parentElement.clientWidth || 600;
    // tools want room for their names: a narrow pop-up shows one a row; the group bricks always go two a row
    const per = Math.max(W < 300 ? 1 : least, Math.floor((W + GAP) / (min + GAP)));
    const b = (W - (per - 1) * GAP) / per;
    const rows = []; let i = 0, r = 0;
    while (i < items.length) {
      const odd = per > 2 && r % 2 === 1, n = odd ? per - 1 : per;
      const row = items.slice(i, i + n); i += n;
      rows.push({ odd, row }); r++;
    }
    let k = 0;
    host.innerHTML = rows.map(({ odd, row }) => {
      const half = `<div class="brick half" aria-hidden="true" style="flex:0 0 ${b / 2 - GAP / 2}px"></div>`;
      // a short last row is centred rather than padded with empty bricks
      return `<div class="course" role="none" style="justify-content:${row.length < (odd ? per - 1 : per) ? 'center' : 'flex-start'}">${odd && row.length === per - 1 ? half : ''}${row.map(t => cell(t, b, tone(k++))).join('')}${odd && row.length === per - 1 ? half : ''}</div>`;
    }).join('');
  }
  const toolCell = (t, b, bg) => `<div class="brick" role="listitem" style="flex:0 0 ${b}px;background:${bg}"><a class="go" href="app/#tool=${t.id}">${t.icon}<span>${t.name}</span></a><button type="button" class="q" aria-label="What ${attr(t.name)} does" data-tip="${attr(t.d)}">${Q}</button></div>`;
  function build() {
    const list = tools.filter(t => words.every(w => `${t.name} ${t.d} ${t.k}`.toLowerCase().includes(w)));
    none.hidden = !words.length || list.length > 0;
    const cnt = document.getElementById('tcount'); if (cnt) cnt.textContent = words.length ? `${list.length} tool${list.length === 1 ? '' : 's'}` : '';
    wall.setAttribute('role', 'list');
    if (words.length) { wall.setAttribute('aria-label', 'Tools found'); lay(wall, list, toolCell, 196, wall.clientWidth < 380 ? 1 : 2); return; }
    // nothing typed: one brick a group, each opening its tools
    wall.setAttribute('aria-label', 'Tool groups');
    const groups = Object.keys(GROUPS).map(g => ({ g, n: tools.filter(t => t.g === g).length })).filter(x => x.n);
    lay(wall, groups, (x, b, bg) => `<div class="brick" role="listitem" style="flex:0 0 ${b}px;background:${bg};padding:0"><button type="button" class="gbrick" data-group="${x.g}" style="padding:14px 16px;background:none;min-height:76px"><b>${GROUPS[x.g][0]}</b><small>${GROUPS[x.g][1]} · ${x.n}</small></button></div>`, 240);
  }
  build();
  let w = wall.clientWidth, queued = 0;
  addEventListener('resize', () => { if (queued) return; queued = requestAnimationFrame(() => { queued = 0; if (wall.clientWidth !== w) { w = wall.clientWidth; build(); const g = document.getElementById('p-group'); if (g?.open) openGroup(g.dataset.g); } }); });
  const clear = document.querySelector('.tclear');
  let typed = 0;
  search.addEventListener('input', () => { clear.hidden = !search.value; if (typed) return; typed = requestAnimationFrame(() => { typed = 0; words = search.value.toLowerCase().split(/\s+/).filter(Boolean); build(); }); });
  clear.addEventListener('click', () => { search.value = ''; search.dispatchEvent(new Event('input')); search.focus(); });
  search.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); const all = wall.querySelectorAll('a.go'); if (all.length === 1) location.href = all[0].href; else if (all.length) all[0].focus(); });

  // pop-ups: a group's tools, a feature's details, the file list, install steps, links out
  const openPop = id => { const d = document.getElementById(id); if (d && !d.open) d.showModal(); return d; };
  function openGroup(g) {
    const d = document.getElementById('p-group'); d.dataset.g = g;
    d.querySelector('h2').textContent = `${GROUPS[g][0]} · ${tools.filter(t => t.g === g).length} tools`;
    if (!d.open) d.showModal();
    const gw = document.getElementById('gwall'); gw.setAttribute('role', 'list');
    lay(gw, tools.filter(t => t.g === g), toolCell, 196, gw.clientWidth < 380 ? 1 : 2);
  }
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-group]'); if (g) { openGroup(g.dataset.group); return; }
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

// the page keeps working without internet once it has been opened (the app under /app/ has its own worker)
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
