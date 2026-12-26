// The files' text as Markdown, to look at before it goes anywhere: copied for an AI tool, or saved as .md files.
import { esc, toast, download } from '../app/dom';
import { t, tn } from '../i18n/i18n';
import { sizeText } from '../library/files';
import type { In, Md } from './to-markdown';
import type { PicStyle } from './md-pictures';

/** How much of a text the box shows. */
const SHOWN = 200_000, SHOWN_LINES = 3000;
const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
/** `pick`: asks for more files (none: no button for it). */
export async function markdownWindow(files: In[], pick?: () => Promise<In[]>) {
  const M = await import('./to-markdown'), stop = new AbortController(), was = document.activeElement as HTMLElement | null;
  const wrap = document.createElement('div'); wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog mdwin" role="dialog" aria-modal="true" aria-label="${esc(t('Markdown'))}"><h2>${esc(t('Markdown'))}</h2>
    <div class="mdwin-wait" role="status"><i class="pairspin"></i><span></span></div><div class="mdwin-body" hidden><div class="mdwin-files" role="listbox" aria-label="${esc(t('Files'))}"></div><textarea class="mdwin-text" readonly spellcheck="false" dir="auto" aria-label="${esc(t('The text as Markdown'))}"></textarea></div>
    <div class="mdwin-pics" role="radiogroup" aria-label="${esc(t('Pictures'))}" hidden></div>
    <ul class="mdwin-notes" hidden></ul>
    <div class="row mdwin-row"><span class="mdwin-size"></span><button class="secondary press" data-x>${esc(t('Close'))}</button><button class="secondary press" data-save disabled>${svg('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>')}${esc(t('Save'))}</button><button class="primary press" data-copy disabled>${svg('<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2"/>')}${esc(t('Copy for AI'))}</button></div></div>`;
  document.body.append(wrap);
  const $ = <T extends HTMLElement>(s: string) => wrap.querySelector<T>(s)!, text = $<HTMLTextAreaElement>('.mdwin-text');
  type Made = Awaited<ReturnType<typeof M.withPictures>>;
  let list: Md[] = [], on = -1, style: PicStyle = 'none', from = 0; const made = new Map<PicStyle, Made>(), counted = new Map<number, number>();
  const STYLES: [PicStyle, string][] = [['none', t('No pictures')], ['keep', t('As they are')], ['small', t('Smaller')], ['gray', t('16 greys, 4-bit')], ['bw', t('Black and white, 1-bit')]];
  const sizeOf = (l: Made) => l.reduce((n, f) => n + f.bytes.length + f.pictures.reduce((m, p) => m + p.bytes.length, 0), 0);
  const close = () => { stop.abort(); wrap.remove(); removeEventListener('keydown', key, true); was?.focus?.(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener('keydown', key, true);
  const good = () => list.filter(m => m.md || m.pics?.length), chosen = (): Made => { const l = made.get(style) ?? made.get('none') ?? []; return on < 0 ? l : l.filter((_, i) => good()[i] === list[on]); }, now = () => M.joined(chosen());
  const drawPics = () => {
    const n = list.reduce((k, m) => k + (m.pics?.length ?? 0), 0), box = $('.mdwin-pics'); box.hidden = !n; if (!n) return;
    const most = Math.max(1, ...[...made.values()].map(sizeOf));
    box.innerHTML = `<b>${esc(tn(n, '{n} picture', '{n} pictures'))}</b>${STYLES.map(([k, l]) => { const m = made.get(k), b = m ? sizeOf(m) : 0; return `<button class="press" role="radio" data-pic="${k}" aria-checked="${style === k}"${m ? '' : ' disabled'}><span>${esc(l)}</span><small>${m ? esc(sizeText(b)) : '…'}</small><i><b style="width:${m ? Math.max(1, b / most * 100) : 0}%"></b></i></button>`; }).join('')}`;
  };
  const draw = () => {
    const many = list.length > 1, md = good().length ? now() : '';
    $('.mdwin-files').hidden = !many;
    $('.mdwin-files').innerHTML = many ? [`<button class="press" role="option" data-f="-1" aria-selected="${on < 0}">${esc(t('All in one'))}</button>`, ...list.map((m, i) => `<button class="press${m.md || m.pics?.length ? '' : ' no'}" role="option" data-f="${i}" aria-selected="${on === i}" dir="auto">${esc(m.from.split('/').pop()!)}</button>`)].join('') : '';
    /* (a box with 10 MB in it stops the window for minutes: the beginning is shown, Save and Copy give all of it) */
    let end = md.length <= SHOWN ? md.length : md.lastIndexOf('\n', SHOWN) > SHOWN / 2 ? md.lastIndexOf('\n', SHOWN) : SHOWN;
    for (let k = 0, at = -1; k < SHOWN_LINES && (at = md.indexOf('\n', at + 1)) >= 0 && at < end; k++) if (k === SHOWN_LINES - 1) end = at;
    const all = end >= md.length - 1;
    text.value = all ? md : md.slice(0, end); text.scrollTop = 0;
    const notes = [...(all ? [] : [t('Only the beginning is shown here. Save and Copy give all of it.')]), ...(on < 0 ? list : [list[on]]).flatMap(m => m.notes.map(n => (many && on < 0 ? `${m.from.split('/').pop()}: ${n}` : n)))];
    $('.mdwin-notes').hidden = !notes.length; $('.mdwin-notes').innerHTML = notes.map(n => `<li>${esc(n)}</li>`).join('');
    const words = counted.get(on) ?? (md.match(/[\p{L}\p{N}]+/gu) ?? []).length; counted.set(on, words); $('.mdwin-size').textContent = md ? `${tn(words, '{n} word', '{n} words')} · ${sizeText(from)} → ${sizeText(sizeOf(chosen()))}` : '';
    for (const b of ['[data-save]', '[data-copy]']) $<HTMLButtonElement>(b).disabled = !md;
  };
  wrap.addEventListener('click', async e => {
    const el = e.target as Element, f = el.closest<HTMLElement>('[data-f]');
    if (el.closest('[data-x]')) close();
    else if (el.closest('[data-pic]')) { style = el.closest<HTMLElement>('[data-pic]')!.dataset.pic as PicStyle; drawPics(); draw(); $(`[data-pic="${style}"]`).focus(); }
    else if (f) { on = Number(f.dataset.f); draw(); $(`[data-f="${on}"]`).focus(); }
    else if (el.closest('[data-copy]')) { try { await navigator.clipboard.writeText(now()); toast(chosen().some(x => x.pictures.length) ? t('The text is copied. Its pictures are in the ZIP that Save makes: give that to your AI tool too.') : t('Copied. Paste it into your AI tool.')); } catch { if (text.value.length === now().length) text.select(); toast(t('The text could not be copied.'), 'bad'); } }
    else if (el.closest('[data-save]')) {
      const l = chosen(), pics = l.flatMap(x => x.pictures);
      if (pics.length) {
        const { zipSync } = await import('fflate'), z: Record<string, Uint8Array> = {}; for (const x of l) { z[x.name] = x.bytes; for (const p of x.pictures) z[p.name] = p.bytes; }
        download(l.length === 1 ? l[0].name.replace(/\.md$/, '.zip') : `${t('Files as Markdown')}.zip`, zipSync(z, { level: 6 }), 'application/zip');
      } else if (l.length === 1) download(l[0].name, l[0].bytes, l[0].type);
      else download(`${t('Files as Markdown')}.md`, new TextEncoder().encode(now()), 'text/markdown');
    }
  });
  $('[data-x]').focus();
  if (!files.length && pick) files = await pick();
  from = files.reduce((n, f) => n + f.bytes.length, 0);
  if (!files.length || stop.signal.aborted) { if (wrap.isConnected) close(); return; }
  list = await M.toMarkdowns(files, s => { $('.mdwin-wait span').textContent = s; }, stop.signal);
  if (stop.signal.aborted) return;
  made.set('none', await M.withPictures(good(), 'none')); if (good().some(m => m.pics?.length)) { made.set('keep', await M.withPictures(good(), 'keep')); style = 'keep'; }
  on = list.length === 1 ? 0 : -1; $('.mdwin-wait').hidden = true; $('.mdwin-body').hidden = false; drawPics(); draw();
  $(good().length ? '[data-copy]' : '[data-x]').focus();
  /* (the smaller ways are made one after another while the text is looked at, so each says its real size) */
  if (made.has('keep')) for (const k of ['small', 'gray', 'bw'] as const) {
    const l = await M.withPictures(good(), k, stop.signal); if (stop.signal.aborted) return;
    made.set(k, l); const at = (document.activeElement as HTMLElement | null)?.dataset.pic; drawPics(); if (at) $(`[data-pic="${at}"]`).focus();
  }
}
