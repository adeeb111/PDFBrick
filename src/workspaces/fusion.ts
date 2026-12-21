// Inspect ▸ Fusion: Document Fusion's view. Fuse puts what Collect found into the "Fused values" workbook; each value
// can then be put on a page (a live item) or copied into text (a Write document, a slide's text, a web page) where it
// stays live. Rebuild reads every source again and lists what would change; nothing changes until approved.
import { esc, toast, replaceMenu } from '../app/dom';
import { state } from '../app/state';
import { drawings } from '../draw/store';
import { uid } from '../draw/model';
import { t, tn } from '../i18n/i18n';
import type { SpanAt, SpanChange } from '../app/fusion';

let waiting: SpanChange[] = [], missing: SpanAt[] = [];
/* a long table shows its first rows until asked for all */
const ROWS = 300;
let allRows = false;
let mounts = 0;

export async function mountFusion(body: HTMLElement, outer: () => boolean) {
  const gen = ++mounts, still = () => outer() && gen === mounts;
  const F = await import('../app/fusion');
  const book = F.fusionBook(), vals = F.values();
  ({ changes: waiting, missing } = await F.spanReview());
  const stale = book ? await F.fusedStale() : null;
  const { refreshLive } = await import('../project/project');
  const items = book ? await refreshLive(undefined, false) : 0;
  if (!still()) return;
  const files = [...new Set(vals.map(v => v.file))], labels = [...new Set(vals.map(v => v.label))];
  const cells = new Map(vals.map(v => [`${v.file}\u0000${v.label}`, v])), cell = (f: string, l: string) => cells.get(`${f}\u0000${l}`);
  body.innerHTML = `<div class="dreport fuview">
    <header class="verdict ${book ? 'ok' : 'note'}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h6v5H4zM4 14h6v4H4zM14 9h6v6h-6z"/><path d="M10 8.5h2v5h2M10 16h2v-2.5"/></svg>
      <div><h1>${esc(t('Document Fusion'))}</h1><p>${book ? `${esc(tn(files.length, '{n} file', '{n} files'))} · ${esc(tn(vals.length, '{n} value', '{n} values'))}` : esc(t('Values found in your files, kept in one place and live wherever you use them.'))}</p></div>
      <button class="primary press" data-fu="fuse">${esc(book ? t('Rebuild everything') : t('Fuse what Collect found'))}</button>
      ${book ? `<button class="secondary press" data-fu="sheet">${esc(t('Open in Sheets'))}</button>` : ''}</header>
    ${stale && (stale.changed.length || stale.gone.length) ? `<section class="dsec fustale" role="status"><h2>${esc(t('Sources changed since the last fuse'))}</h2>
      <p class="hint">${esc(t('The fused values may be out of date. Rebuild everything reads them again; nothing changes until you approve it.'))}</p>
      <ul class="fuwait">${stale.changed.map(o => `<li><span class="fu-dot" aria-hidden="true"></span><bdi>${esc(o.name)}</bdi> <small>${esc(t('changed'))}</small></li>`).join('')}${stale.gone.map(o => `<li><span class="fu-dot gone" aria-hidden="true"></span><bdi>${esc(o.name)}</bdi> <small>${esc(t('closed or removed'))}</small></li>`).join('')}</ul></section>` : ''}
    ${waiting.length || items ? `<section class="dsec"><h2>${esc(t('Waiting for your approval'))}</h2>
      ${waiting.length ? `<ul class="fuwait">${waiting.map((w, i) => `<li><label><input type="checkbox" data-w="${i}" checked><span><bdi>${esc(w.doc)}</bdi> · ${esc(t('page {n}', { n: w.page + 1 }))}</span><span class="fuchg"><s>${esc(w.was || '—')}</s> → <b>${esc(w.now)}</b></span></label></li>`).join('')}</ul>
        <button class="primary press" data-fu="apply">${esc(t('Update selected'))}</button>` : ''}
      ${items ? `<p class="hint">${esc(tn(items, '{n} value placed on a page also waits.', '{n} values placed on pages also wait.'))} <button class="lnk" data-fu="sources">${esc(t('Review in Sources'))}</button></p>` : ''}</section>` : ''}
    ${missing.length ? `<section class="dsec"><h2>${esc(t('Source not found'))}</h2><p class="hint">${esc(t('These live values keep what they say: their source is empty now, or is in another project.'))}</p>
      <ul class="fuwait">${missing.slice(0, 100).map(w => `<li><span><bdi>${esc(w.doc)}</bdi> · ${esc(t('page {n}', { n: w.page + 1 }))}</span> <b dir="auto">${esc(w.was || '—')}</b></li>`).join('')}</ul>${missing.length > 100 ? `<p class="hint">${esc(tn(missing.length - 100, 'and {n} more', 'and {n} more'))}</p>` : ''}</section>` : ''}
    ${book && vals.length ? `<section class="dsec"><h2>${esc(t('Fused values'))}</h2><p class="hint">${esc(t('Choose a value to put it on the page, or copy it into text where it stays live.'))}</p>
      <div class="cl-scroll"><table class="cl-table fugrid"><thead><tr><th scope="col">${esc(t('File'))}</th>${labels.map(l => `<th scope="col"><bdi>${esc(l)}</bdi></th>`).join('')}</tr></thead><tbody>
      ${files.slice(0, allRows ? files.length : ROWS).map(f => `<tr><th scope="row"><bdi>${esc(f)}</bdi></th>${labels.map(l => { const v = cell(f, l); return v ? `<td><button class="fuval press" data-r="${v.r}" data-c="${v.c}" aria-haspopup="menu" aria-label="${esc(t('{what} of {file}: {value}', { what: l, file: f, value: v.value }))}" dir="auto">${esc(v.value)}</button></td>` : '<td class="cl-none">—</td>'; }).join('')}</tr>`).join('')}
      </tbody></table></div>${files.length > ROWS && !allRows ? `<p><button class="secondary press" data-fu="all">${esc(tn(files.length, 'Show all {n} row', 'Show all {n} rows'))}</button></p>` : ''}</section>` : ''}
    ${!book ? `<ol class="fusteps"><li>${esc(t('Collect reads your PDFs, documents and workbooks and finds their values.'))}</li><li>${esc(t('Fuse keeps them in one workbook, Fused values.'))}</li><li>${esc(t('Put them on pages, in text or in web pages: they stay live.'))}</li><li>${esc(t('Rebuild reads the files again; you approve each change.'))}</li></ol>` : ''}
  </div>`;

  const view = body.querySelector<HTMLElement>('.fuview')!;
  const again = () => { if (outer()) void mountFusion(body, outer); };
  view.addEventListener('click', async e => {
    const tg = e.target as HTMLElement;
    const a = tg.closest<HTMLElement>('[data-fu]')?.dataset.fu;
    if (a === 'fuse') {
      const b = tg.closest<HTMLButtonElement>('button')!; b.disabled = true;
      const r = await F.fuse(); b.disabled = false;
      if (!r) { toast(t('Collect found no values yet. Open or add files in Inspect ▸ Collect and choose the columns.'), 'bad'); return; }
      if (r.failed.length) toast(t('Could not be read, so their values are as they were: {names}', { names: r.failed.slice(0, 4).join(', ') }), 'bad');
      toast(r.waiting ? tn(r.waiting, 'Fused. {n} place shows a changed value: approve it below.', 'Fused. {n} places show a changed value: approve them below.') : tn(r.rows, 'Fused {n} row. Everything that uses it is up to date.', 'Fused {n} rows. Everything that uses them is up to date.'), 'ok');
      again(); return;
    }
    if (a === 'all') { allRows = true; again(); return; }
    if (a === 'sheet') { const b = F.fusionBook(); if (b) (await import('../office/sheet')).openSheet(undefined, b); return; }
    if (a === 'sources') { (await import('./inspect')).showTab('sources'); return; }
    if (a === 'apply') {
      const on = [...view.querySelectorAll<HTMLInputElement>('[data-w]:checked')].map(x => waiting[Number(x.dataset.w)]);
      const { n, steps, left } = await F.applySpans(on);
      (await import('../app/linked-undo')).linkedToast(tn(n, '{n} place updated. Ctrl+Z in that document takes it back.', '{n} places updated. Ctrl+Z in each document takes them back.'), steps);
      if (left) toast(tn(left, '{n} place changed since this list was made, so it was left as it is.', '{n} places changed since this list was made, so they were left as they are.'), 'bad');
      again(); return;
    }
    const v = tg.closest<HTMLElement>('.fuval');
    if (v) valueMenu(v, Number(v.dataset.r), Number(v.dataset.c), v.textContent ?? '');
  });
}

/** What to do with one value: put it on the page open now, or copy it for text. */
export function valueMenu(anchor: HTMLElement, r: number, c: number, value: string) {
  const m = document.createElement('div');
  m.className = 'menu fumenu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<button role="menuitem" data-m="page"${state.activeDoc ? '' : ' disabled'}><b>${esc(t('Put on the page open now'))}</b><span>${esc(t('A live value you can move, in Draw, slides or a PDF'))}</span></button>
    <button role="menuitem" data-m="copy"><b>${esc(t('Copy for text'))}</b><span>${esc(t('Paste into a Write document, a slide or Web Studio: it stays live'))}</span></button>`;
  anchor.parentElement!.append(m);
  m.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const quiet = () => { m.remove(); document.removeEventListener('pointerdown', away, true); };
  const done = () => { quiet(); anchor.focus(); };
  const away = (e: Event) => { if (!m.contains(e.target as Node)) done(); };
  replaceMenu('.fumenu', m, quiet);
  document.addEventListener('pointerdown', away, true);
  m.addEventListener('keydown', e => {
    const items = [...m.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') { e.preventDefault(); done(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); }
  });
  m.addEventListener('click', async e => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m; if (!k) return;
    const F = await import('../app/fusion');
    if (k === 'page' && state.activeDoc) {
      drawings.change(state.activeDoc, state.currentPage, p => { p.texts.push({ id: uid('DT:'), text: value, x: 48, y: 72, size: 14, live: F.refOf(r, c) }); });
      toast(t('Put on page {n} as a live value. Drag it into place in Draw.', { n: state.currentPage + 1 }), 'ok');
    }
    if (k === 'copy') {
      const html = F.spanOf(r, c, value);
      try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([value], { type: 'text/plain' }) })]); toast(t('Copied. Paste it where it goes (Ctrl+V): it stays live.'), 'ok'); }
      catch { toast(t('The clipboard is not available here.'), 'bad'); }
    }
    done();
  });
  (m.querySelector('button:not(:disabled)') as HTMLElement | null)?.focus();
}
