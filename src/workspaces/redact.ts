import { ask } from '../app/form';
// Redact view: mark areas by dragging, or find text (words, patterns such as e-mail or IP
// addresses), then apply. The result is checked before it replaces the open file.
import { backCrumb } from '../app/nav';
import { controller, renderer, state, refresh } from '../app/state';
import { esc, toast } from '../app/dom';
import { redact, type Marks, type Box } from '../secure/redact';
import type { Store } from '../secure/redact-forget';
import { drawings } from '../draw/store';
import { isEmpty } from '../draw/model';
import { t, tn } from '../i18n/i18n';

export const PATTERNS: [string, string, string][] = [
  ['', 'Words I type', ''],
  ['email', 'E-mail addresses', '[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+'],
  ['ipv4', 'IPv4 addresses', '\\b(?:\\d{1,3}\\.){3}\\d{1,3}(?:/\\d{1,2})?\\b'],
  /* full and compressed forms (fe80::1, ::1, 2001:db8::, ::ffff:192.0.2.1), never a piece of a longer one */
  ['ipv6', 'IPv6 addresses', '(?<![\\w:])(?:(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,5}(?::[0-9a-fA-F]{1,4}){1,2}|(?:[0-9a-fA-F]{1,4}:){1,4}(?::[0-9a-fA-F]{1,4}){1,3}|(?:[0-9a-fA-F]{1,4}:){1,3}(?::[0-9a-fA-F]{1,4}){1,4}|(?:[0-9a-fA-F]{1,4}:){1,2}(?::[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:(?::[0-9a-fA-F]{1,4}){1,6}|::(?:ffff(?::0{1,4})?:)?(?:\\d{1,3}\\.){3}\\d{1,3}|:(?::[0-9a-fA-F]{1,4}){1,7}|(?:[0-9a-fA-F]{1,4}:){1,7}:)(?![\\w:]|\\.\\d)'],
  ['mac', 'MAC addresses', '\\b[0-9A-Fa-f]{2}(?:[:-][0-9A-Fa-f]{2}){5}\\b'],
  ['phone', 'Phone numbers', '(?<![\\w+])(?:\\+?\\d{1,3}[\\s.-]?)?\\(?\\d{3}\\)?[\\s.-]?\\d{3}[\\s.-]?\\d{4}\\b'],
  ['card', 'Card-like numbers', '\\b(?:\\d[ -]?){13,19}\\b'],
  ['imsi', 'IMSI / IMEI numbers', '\\b\\d{15}\\b'],
];
/** The patterns' names as the list shows them, in the chosen language (looked up when drawn). */
const patternName = (k: string) => ({ '': t('Words I type'), email: t('E-mail addresses'), ipv4: t('IPv4 addresses'), ipv6: t('IPv6 addresses'), mac: t('MAC addresses'), phone: t('Phone numbers'), card: t('Card-like numbers'), imsi: t('IMSI / IMEI numbers') } as Record<string, string>)[k] ?? k;

export async function openRedact() {
  const id = state.activeDoc;
  if (!id) { toast(t('Open a PDF first.')); return; }
  const rev = controller.current(id), key = `${id}#redact`;
  await renderer.sync(key, rev.id, rev.bytes);
  const marks: Marks = new Map();
  // what Mark all looked for: Redact also takes it out of bookmark titles and alternate text
  const wanted: (string | RegExp)[] = [];
  let page = state.currentPage, scale = 1.5;
  const el = document.createElement('div');
  el.className = 'redact';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Redact'));
  el.innerHTML = `<header>
      ${backCrumb(t('Redact'))}<span class="hint">${esc(t('Drag over anything to remove it. Click a mark to take it back.'))}</span>
      <div class="spacer"></div>
      <select data-pat aria-label="${esc(t('What to find'))}">${PATTERNS.map(([k]) => `<option value="${k}">${esc(patternName(k))}</option>`).join('')}</select>
      <input data-q placeholder="${esc(t('Words to find'))}" aria-label="${esc(t('Words to find'))}">
      <button class="secondary press" data-find>${esc(t('Mark all'))}</button>
      <label class="chk"><input type="checkbox" data-strong> ${esc(t('Strongest (marked pages become pictures)'))}</label>
      <label class="chk"><input type="checkbox" data-conf> ${esc(t('Confidential'))}</label>
      <button class="secondary press" data-x>${esc(t('Cancel'))}</button><button class="primary press" data-apply disabled>${esc(t('Redact'))}</button></header>
    <main><button class="iconbtn" data-nav="-1" aria-label="${esc(t('Previous page'))}"><svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button><div class="rpage"><img alt=""><div class="rmarks"></div></div><button class="iconbtn" data-nav="1" aria-label="${esc(t('Next page'))}"><svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button></main>
    <footer class="hint"><span data-count></span><span data-confsaid hidden> · ${esc(t('Confidential: attached files go too, and no older version or crash copy is kept.'))}</span></footer>`;
  document.body.append(el);
  const img = el.querySelector('img')!, layer = el.querySelector<HTMLElement>('.rmarks')!, rp = el.querySelector<HTMLElement>('.rpage')!;
  const count = () => { const n = [...marks.values()].reduce((a, b) => a + b.length, 0); el.querySelector('[data-count]')!.textContent = `${t('Page {page} of {pages}', { page: page + 1, pages: rev.pageCount })} · ${tn(n, '{n} mark on {pages}', '{n} marks on {pages}', { pages: tn([...marks.values()].filter(b => b.length).length, '{n} page', '{n} pages') })}`; (el.querySelector('[data-apply]') as HTMLButtonElement).disabled = !n; };
  const drawMarks = () => { layer.innerHTML = (marks.get(page) ?? []).map((b, i) => `<button class="rmark" data-m="${i}" style="left:${b.x * scale}px;top:${b.y * scale}px;width:${b.w * scale}px;height:${b.h * scale}px" aria-label="${esc(t('Remove this mark'))}"></button>`).join(''); count(); };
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
  const conf = el.querySelector<HTMLInputElement>('[data-conf]')!;
  conf.addEventListener('change', () => { el.querySelector<HTMLElement>('[data-confsaid]')!.hidden = !conf.checked; });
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
      if (!re && !q) { toast(t('Type the words to find, or pick a pattern.')); return; }
      if (re) wanted.push(re);
      if (q) wanted.push(q);
      const { found: got, n, missed, cleaned, elsewhere } = await markText(key, rev.pageCount, rev.bytes, q, re);
      for (const [p, list] of got) for (const x of list) add(p, x);
      const more = [
        missed.length ? tn(missed.length, 'On page {pages} the words also appear split over two lines or with joined letters, which could not be marked: mark those by hand.', 'On pages {pages} the words also appear split over two lines or with joined letters, which could not be marked: mark those by hand.', { pages: missed.slice(0, 8).join(', ') }) : '',
        cleaned.length ? t('They are also in {places}: Redact takes them out of there too.', { places: cleaned.join(', ') }) : '',
        elsewhere.length ? t('They are also in {places}, which Redact does not change: edit them there. Secure Export can remove comments and document properties.', { places: elsewhere.join(', ') }) : '',
      ].filter(Boolean).join(' ');
      toast(`${n ? tn(n, 'Marked {n} place. Check each page before you redact.', 'Marked {n} places. Check each page before you redact.') : t('Nothing found on the pages.')}${more ? ` ${more}` : ''}`, missed.length || elsewhere.length ? 'bad' : undefined);
      drawMarks();
    }
    if (b.dataset.apply !== undefined) {
      const strong = (el.querySelector('[data-strong]') as HTMLInputElement).checked, confidential = conf.checked;
      if (!await ask(confidential ? t('Redact for good and keep no older version? Attached files are removed too. The file on disk keeps the old content until you save. Backups, synced copies and traces on the drive itself are not erased.') : t('Redact for good? The marked content is removed from the file, not just covered. Undo works until you close the file.'))) return;
      b.textContent = t('Redacting…'); (b as HTMLButtonElement).disabled = true;
      try {
        /* drawings and text boxes kept editable hold their words outside the page too, and are drawn again from there:
           they are flattened into the pages first, so what is under the marks goes with the rest (Undo brings them back) */
        let bytes = rev.bytes;
        if ([...drawings.allPages(id).values()].some(p => !isEmpty(p))) {
          const { commitDrawings } = await import('../draw/commit');
          if (!(await commitDrawings(id, 'flatten', true, true))) { b.textContent = t('Redact'); (b as HTMLButtonElement).disabled = false; return; }
          bytes = controller.current(id).bytes;
        }
        const res = await redact(renderer, bytes, new Map([...marks].filter(([, v]) => v.length)), strong, wanted, confidential);
        if (!res.passed) {
          /* (the strongest mode does not reach into attached files) */
          toast(res.attached === 'holding' ? IN_ATTACHED() : t('The check found something left, so the file was not changed. The check shows where.'), 'bad');
          b.textContent = t('Redact'); (b as HTMLButtonElement).disabled = false; showChecks(res.checks, false, res.attached === 'holding'); return;
        }
        const done = await controller.apply(id, { kind: 'redact', label: t('Redacted'), run: async () => res.out });
        /* the search index of your folders, Ask's notes from the file and your lines to Ask let go of the removed words
           before the check is shown, and it says which could not (the redaction stands either way). The file on disk
           still has them until it is saved: it is held out of the index and Ask's learning till then (redact-hold.ts) */
        const left = await Promise.all([import('../app/actions'), import('../secure/redact-forget'), import('../secure/redact-hold')]).then(([a, f, h]) => { const path = a.pathOf(id), mindbot = path ? h.hold(id, path, done, res.words.filter((w): w is string => typeof w === 'string' && w.trim().length >= 3)) : undefined; return f.forgetRedacted(path, res.words, undefined, mindbot); }).catch(() => ['index', 'ask'] as Store[]);
        /* the version before this one leaves the crash copies now, not at the next change; a confidential one leaves the
           undo history too */
        await import('../app/actions').then(a => a.forgetEarlier(id, confidential)).catch(() => { left.push('copy'); });
        close();
        showChecks(res.checks, true, !!res.attached, left);
        refresh('workspace');
      } catch (err) { toast(t('Redaction failed: {reason}', { reason: (err as Error).message }), 'bad'); b.textContent = t('Redact'); (b as HTMLButtonElement).disabled = false; }
    }
  });
  void show();
}

/** Marks every place the words (and the pattern's matches) are on the pages of a file synced as `key`: what Mark all
 *  does, and what the Redact tool does with no window (--text, --pattern). Also the pages where the words appear in a
 *  way the search cannot mark (split over lines, joined letters), and the other places in the file they are in. */
export async function markText(key: string, pages: number, bytes: Uint8Array, q: string, re: RegExp | null): Promise<{ found: Marks; n: number; missed: number[]; cleaned: string[]; elsewhere: string[] }> {
  const strings = new Set<string>(), found: Marks = new Map();
  if (re) for (let i = 0; i < pages; i++) for (const m of (await renderer.pageText(key, i)).matchAll(re)) strings.add(m[0].trim());
  // words typed count too, beside the pattern chosen
  if (q) strings.add(q);
  let n = 0;
  const hitsOn = new Map<number, number>();
  for (const s of strings) for (const hit of await renderer.search(key, s, { matchCase: false, wholeWord: false })) {
    hitsOn.set(hit.pageIndex, (hitsOn.get(hit.pageIndex) ?? 0) + 1);
    /* (taller than the match, not wider: a mark wider than the words took the letter beside them too, a dash before a number) */
    for (const rc of hit.rects) { const a = found.get(hit.pageIndex) ?? []; a.push({ x: rc.origin.x, y: rc.origin.y - 1, w: rc.size.width, h: rc.size.height + 2 }); found.set(hit.pageIndex, a); n++; }
  }
  // what the search cannot mark is said: the words split over lines, hyphenated or with joined letters, and the
  // words in bookmarks, comments, form answers, alternate text or properties
  const { looseCount, foundElsewhere, cleanedByRedact } = await import('../secure/find-elsewhere');
  const missed: number[] = [];
  if (q) for (let i = 0; i < pages; i++) if (looseCount(await renderer.pageText(key, i), q) > (hitsOn.get(i) ?? 0)) missed.push(i + 1);
  /* (the pattern chosen too: Redact takes its matches out of those places as well) */
  const where = await foundElsewhere(bytes, [...(re ? [re] : []), ...(q ? [q] : [])]).catch(() => []), ours = cleanedByRedact();
  return { found, n, missed, cleaned: where.filter(p => ours.includes(p)), elsewhere: where.filter(p => !ours.includes(p)) };
}

const IN_ATTACHED = () => t('An attached file still has the words, so the file was not changed. Make a copy without attached files with Secure Export, then redact that copy.');
/** The check's row for the app's own stores that still have the words (none when all were cleared). */
export const notClearedRow = (left: Store[]): string[][] => (left.length ? [[t('PDFBrick on this PC'), left.map(s => (s === 'index' ? t('Folder search index') : s === 'copy' ? t('Crash copies') : t('Ask notes'))).join(', '), t('NOT CLEARED: the words may still be found there')]] : []);
export function showChecks(rows: string[][], passed: boolean, attached = false, left: Store[] = []) {
  rows = [...rows, ...notClearedRow(left)];
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog report" role="dialog" aria-modal="true" aria-label="${esc(t('Redaction check'))}"><h2>${passed ? esc(attached ? t('Pages redacted. Look at the attached files') : t('Redacted and checked')) : esc(t('Redaction check failed'))}</h2>
    <p class="hint">${passed ? esc(t('PDFBrick read the new file back and found nothing left of what was removed. Save the file to keep it. Before sharing, Secure Export can also remove properties and comments.')) + (attached ? ` <b>${esc(t('Secure Export also removes attached files.'))}</b>` : '') : esc(attached ? IN_ATTACHED() : t('Nothing was changed.'))}</p>
    <table><thead><tr><th>${esc(t('Where'))}</th><th>${esc(t('Before'))}</th><th>${esc(t('Result'))}</th></tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <div class="row"><button class="primary press" data-x>${esc(t('Close'))}</button></div></div>`;
  document.body.append(wrap);
  wrap.querySelector('[data-x]')!.addEventListener('click', () => wrap.remove());
}
