import { ask } from '../app/form';
// Redact view: mark areas by dragging, or find text (words, patterns such as e-mail or IP
// addresses), then apply. The result is checked before it replaces the open file.
import { backCrumb } from '../app/nav';
import { controller, renderer, state, refresh } from '../app/state';
import { esc, toast } from '../app/dom';
import { redact, type Marks, type Box } from '../secure/redact';

const PATTERNS: [string, string, string][] = [
  ['', 'Words I type', ''],
  ['email', 'E-mail addresses', '[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+'],
  ['ipv4', 'IPv4 addresses', '\\b(?:\\d{1,3}\\.){3}\\d{1,3}(?:/\\d{1,2})?\\b'],
  ['ipv6', 'IPv6 addresses', '\\b(?:[0-9a-fA-F]{1,4}:){2,7}[0-9a-fA-F]{0,4}\\b'],
  ['mac', 'MAC addresses', '\\b[0-9A-Fa-f]{2}(?:[:-][0-9A-Fa-f]{2}){5}\\b'],
  ['phone', 'Phone numbers', '(?:\\+?\\d{1,3}[\\s.-]?)?\\(?\\d{3}\\)?[\\s.-]?\\d{3}[\\s.-]?\\d{4}\\b'],
  ['card', 'Card-like numbers', '\\b(?:\\d[ -]?){13,19}\\b'],
  ['imsi', 'IMSI / IMEI numbers', '\\b\\d{15}\\b'],
];

export async function openRedact() {
  const id = state.activeDoc;
  if (!id) { toast('Open a PDF first.'); return; }
  const rev = controller.current(id), key = `${id}#redact`;
  await renderer.sync(key, rev.id, rev.bytes);
  const marks: Marks = new Map();
  let page = state.currentPage, scale = 1.5;
  const el = document.createElement('div');
  el.className = 'redact';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Redact');
  el.innerHTML = `<header>
      ${backCrumb('Redact')}<span class="hint">Drag over anything to remove it. Click a mark to take it back.</span>
      <div class="spacer"></div>
      <select data-pat aria-label="What to find">${PATTERNS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <input data-q placeholder="Words to find" aria-label="Words to find">
      <button class="secondary press" data-find>Mark all</button>
      <label class="chk"><input type="checkbox" data-strong> Strongest (marked pages become pictures)</label>
      <button class="secondary press" data-x>Cancel</button><button class="primary press" data-apply disabled>Redact</button></header>
    <main><button class="iconbtn" data-nav="-1" aria-label="Previous page">‹</button><div class="rpage"><img alt=""><div class="rmarks"></div></div><button class="iconbtn" data-nav="1" aria-label="Next page">›</button></main>
    <footer class="hint" data-count></footer>`;
  document.body.append(el);
  const img = el.querySelector('img')!, layer = el.querySelector<HTMLElement>('.rmarks')!, rp = el.querySelector<HTMLElement>('.rpage')!;
  const count = () => { const n = [...marks.values()].reduce((a, b) => a + b.length, 0); el.querySelector('[data-count]')!.textContent = `Page ${page + 1} of ${rev.pageCount} · ${n} mark${n === 1 ? '' : 's'} on ${[...marks.values()].filter(b => b.length).length} page${marks.size === 1 ? '' : 's'}`; (el.querySelector('[data-apply]') as HTMLButtonElement).disabled = !n; };
  const drawMarks = () => { layer.innerHTML = (marks.get(page) ?? []).map((b, i) => `<button class="rmark" data-m="${i}" style="left:${b.x * scale}px;top:${b.y * scale}px;width:${b.w * scale}px;height:${b.h * scale}px" aria-label="Remove this mark"></button>`).join(''); count(); };
  const show = async () => {
    const l = renderer.get(key)!, pg = l.doc.pages[page];
    scale = Math.min((innerWidth - 160) / pg.size.width, (innerHeight - 150) / pg.size.height);
    Object.assign(rp.style, { width: `${pg.size.width * scale}px`, height: `${pg.size.height * scale}px` });
    img.src = await renderer.page(key, page, scale * (devicePixelRatio || 1));
    drawMarks();
  };
  const add = (p: number, b: Box) => { const a = marks.get(p) ?? []; a.push(b); marks.set(p, a); };
  rp.addEventListener('pointerdown', e => {
    if ((e.target as HTMLElement).closest('.rmark')) return;
    e.preventDefault();
    const r = rp.getBoundingClientRect(), x0 = e.clientX - r.left, y0 = e.clientY - r.top;
    const ghost = document.createElement('div'); ghost.className = 'rmark ghost'; layer.append(ghost);
    const mv = (m: PointerEvent) => Object.assign(ghost.style, { left: `${Math.min(x0, m.clientX - r.left)}px`, top: `${Math.min(y0, m.clientY - r.top)}px`, width: `${Math.abs(m.clientX - r.left - x0)}px`, height: `${Math.abs(m.clientY - r.top - y0)}px` });
    const up = (m: PointerEvent) => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); ghost.remove();
      const x1 = m.clientX - r.left, y1 = m.clientY - r.top;
      if (Math.abs(x1 - x0) > 4 && Math.abs(y1 - y0) > 4) add(page, { x: Math.min(x0, x1) / scale, y: Math.min(y0, y1) / scale, w: Math.abs(x1 - x0) / scale, h: Math.abs(y1 - y0) / scale });
      drawMarks();
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  layer.addEventListener('click', e => { const i = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m; if (i == null) return; marks.get(page)!.splice(Number(i), 1); drawMarks(); });
  const close = () => { el.remove(); void renderer.close(key); removeEventListener('keydown', onKey, true); };
  const onKey = (e: KeyboardEvent) => {
    // keys typed into a box (the words to find) are for the box
    if ((e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable="true"]')) { if (e.key === 'Escape') (e.target as HTMLElement).blur(); return; }
    if (e.key === 'Escape') close(); if (e.key === 'ArrowRight' || e.key === 'PageDown') nav(1); if (e.key === 'ArrowLeft' || e.key === 'PageUp') nav(-1); };
  const nav = (d: number) => { const n = page + d; if (n >= 0 && n < rev.pageCount) { page = n; void show(); } };
  addEventListener('keydown', onKey, true);
  el.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.nav) nav(Number(b.dataset.nav));
    if (b.dataset.x !== undefined) close();
    if (b.dataset.find !== undefined) {
      const pat = (el.querySelector('[data-pat]') as HTMLSelectElement).value, q = (el.querySelector('[data-q]') as HTMLInputElement).value.trim();
      const re = pat ? new RegExp(PATTERNS.find(p => p[0] === pat)![2], 'g') : null;
      if (!re && !q) { toast('Type the words to find, or pick a pattern.'); return; }
      const strings = new Set<string>();
      if (re) for (let i = 0; i < rev.pageCount; i++) for (const m of (await renderer.pageText(key, i)).matchAll(re)) strings.add(m[0].trim());
      // words typed count too, beside the pattern chosen
      if (q) strings.add(q);
      let n = 0;
      const hitsOn = new Map<number, number>();
      for (const s of strings) for (const hit of await renderer.search(key, s, { matchCase: false, wholeWord: false })) {
        hitsOn.set(hit.pageIndex, (hitsOn.get(hit.pageIndex) ?? 0) + 1);
        for (const rc of hit.rects) { add(hit.pageIndex, { x: rc.origin.x - 1, y: rc.origin.y - 1, w: rc.size.width + 2, h: rc.size.height + 2 }); n++; }
      }
      // what the search cannot mark is said: the words split over lines, hyphenated or with joined letters, and the
      // words in bookmarks, comments, form answers, alternate text or properties
      const { looseCount, foundElsewhere } = await import('../secure/find-elsewhere');
      const missed: number[] = [];
      if (q) for (let i = 0; i < rev.pageCount; i++) if (looseCount(await renderer.pageText(key, i), q) > (hitsOn.get(i) ?? 0)) missed.push(i + 1);
      const elsewhere = q ? await foundElsewhere(rev.bytes, q).catch(() => []) : [];
      const more = [
        missed.length ? `On page${missed.length === 1 ? '' : 's'} ${missed.slice(0, 8).join(', ')} the words also appear split over two lines or with joined letters, which could not be marked: mark those by hand.` : '',
        elsewhere.length ? `They are also in ${elsewhere.join(', ')}, which Redact does not change: remove them there, or use Secure Export after redacting.` : '',
      ].filter(Boolean).join(' ');
      toast(`${n ? `Marked ${n} place${n === 1 ? '' : 's'}. Check each page before you redact.` : 'Nothing found on the pages.'}${more ? ` ${more}` : ''}`, more ? 'bad' : undefined);
      drawMarks();
    }
    if (b.dataset.apply !== undefined) {
      const strong = (el.querySelector('[data-strong]') as HTMLInputElement).checked;
      if (!await ask('Redact for good? The marked content is removed from the file, not just covered. Undo works until you close the file.')) return;
      b.textContent = 'Redacting…'; (b as HTMLButtonElement).disabled = true;
      try {
        const res = await redact(renderer, rev.bytes, new Map([...marks].filter(([, v]) => v.length)), strong);
        if (!res.passed) { toast('The check found text that was not removed, so the file was not changed. Try the strongest mode.', 'bad'); b.textContent = 'Redact'; (b as HTMLButtonElement).disabled = false; showChecks(res.checks, false); return; }
        await controller.apply(id, { kind: 'redact', label: 'Redacted', run: async () => res.out });
        close();
        showChecks(res.checks, true);
        refresh('workspace');
      } catch (err) { toast(`Redaction failed: ${(err as Error).message}`, 'bad'); b.textContent = 'Redact'; (b as HTMLButtonElement).disabled = false; }
    }
  });
  void show();
}

function showChecks(rows: string[][], passed: boolean) {
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog report" role="dialog" aria-modal="true" aria-label="Redaction check"><h2>${passed ? 'Redacted and checked' : 'Redaction check failed'}</h2>
    <p class="hint">${passed ? 'PDFBrick read the new file back like anyone receiving it would. Save the file to keep it. For sharing, also run Secure Export to remove metadata and earlier versions.' : 'Nothing was changed.'}</p>
    <table><thead><tr><th>Where</th><th>Before</th><th>Result</th></tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <div class="row"><button class="primary press" data-x>Close</button></div></div>`;
  document.body.append(wrap);
  wrap.querySelector('[data-x]')!.addEventListener('click', () => wrap.remove());
}
