// Draw ▸ Export ▸ Picture in a look: the page as a picture in one of the looks, to save, copy or put on a new sheet.
// The drawing is never changed; edit it, then make the picture again.
import { esc, toast, download } from '../app/dom';
import { LOOKS, drawLook } from './looks';
import type { DPage } from './model';
import { t } from '../i18n/i18n';

export function openLooks(page: DPage, W: number, H: number, name: string) {
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  const sw = (l: (typeof LOOKS)[number]) => `<svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true"><rect x="1" y="1" width="20" height="20" rx="4" fill="rgb(${l.paper.join(',')})" stroke="rgba(0,0,0,.12)"/><path d="M5 15 C8 8 12 16 17 7" fill="none" stroke="rgb(${(l.id === 'whiteboard' ? [37, 99, 235] : l.lead).join(',')})" stroke-width="2" stroke-linecap="round"/></svg>`;
  wrap.innerHTML = `<div class="dialog viewer lookdlg" role="dialog" aria-modal="true" aria-label="${esc(t('Picture in a look'))}">
    <header class="vw-head"><h2>${esc(t('Picture in a look'))}</h2><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}">×</button></header>
    <div class="lookstrip" role="radiogroup" aria-label="${esc(t('Look'))}">${LOOKS.map((l, i) => `<button role="radio" class="lookbtn" data-look="${l.id}" aria-checked="${i === 0}">${sw(l)}${esc(l.name)}</button>`).join('')}</div>
    <div class="vw-stage lookstage"><p class="vw-empty">${esc(t('Drawing it…'))}</p></div>
    <p class="hint vw-note">${esc(t('A picture of this page in the look. Your drawing is not changed: edit it, then make the picture again.'))}</p>
    <div class="row"><button class="secondary press" data-copy>${esc(t('Copy'))}</button><button class="secondary press" data-sheet>${esc(t('Add to the drawing'))}</button><button class="primary press" data-save>${esc(t('Save picture (PNG)'))}</button></div></div>`;
  document.body.append(wrap);
  let cur = LOOKS[0], cv: HTMLCanvasElement | null = null, n = 0;
  const stage = wrap.querySelector<HTMLElement>('.lookstage')!;
  const paint = async () => {
    const my = ++n; stage.innerHTML = `<p class="vw-empty">${esc(t('Drawing it in {look}…', { look: cur.name }))}</p>`;
    const c = await drawLook(page, W, H, cur, 2);
    if (my !== n) return;
    cv = c; c.className = 'fit'; stage.replaceChildren(c);
  };
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  const blob = () => new Promise<Blob | null>(r => (cv ? cv.toBlob(r, 'image/png') : r(null)));
  wrap.addEventListener('click', async e => {
    const tg = e.target as HTMLElement, b = tg.closest<HTMLElement>('button');
    if (tg.closest('[data-x]') || tg === wrap) { close(); return; }
    if (!b) return;
    if (b.dataset.look) { cur = LOOKS.find(l => l.id === b.dataset.look)!; wrap.querySelectorAll('[data-look]').forEach(x => x.setAttribute('aria-checked', String(x === b))); void paint(); }
    if (b.dataset.save !== undefined) { const bl = await blob(); if (bl && await download(`${name} - ${cur.name}.png`, new Uint8Array(await bl.arrayBuffer()), 'image/png')) toast(t('Saved the picture in {look}.', { look: cur.name })); }
    if (b.dataset.copy !== undefined) {
      const bl = await blob();
      try { if (!bl) throw new Error(); await navigator.clipboard.write([new ClipboardItem({ 'image/png': bl })]); toast(t('Copied. Paste it into a mail, a chat or a slide.')); }
      catch { toast(t('Copying a picture is not allowed here. Use Save picture.'), 'bad'); }
    }
    if (b.dataset.sheet !== undefined && cv) {
      const { uid, emptyPage } = await import('./model');
      const p = emptyPage();
      p.pics.push({ id: uid('DP:'), x: 0, y: 0, w: W, h: H, src: cv.toDataURL('image/png') });
      const pic = cv; close();
      const { placeClip } = await import('../workspaces/draw');
      await placeClip({ kind: 'pdfbrick-drawing', page: p }, t('The page in {look} is on the drawing as a picture ({w} × {h} pixels). Move it to its own sheet with Cut, + Add sheet, Paste.', { look: cur.name, w: pic.width, h: pic.height }));
    }
  });
  void paint();
}
