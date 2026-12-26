// The files' text as Markdown, to look at before it goes anywhere: copied for an AI tool, or saved as .md files.
import { esc, toast, download } from '../app/dom';
import { t, tn } from '../i18n/i18n';
import type { In, Md } from './to-markdown';

const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
/** `pick`: asks for more files (none: no button for it). */
export async function markdownWindow(files: In[], pick?: () => Promise<In[]>) {
  const M = await import('./to-markdown'), stop = new AbortController(), was = document.activeElement as HTMLElement | null;
  const wrap = document.createElement('div'); wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog mdwin" role="dialog" aria-modal="true" aria-label="${esc(t('Markdown'))}"><h2>${esc(t('Markdown'))}</h2>
    <div class="mdwin-wait" role="status"><i class="pairspin"></i><span></span></div><div class="mdwin-body" hidden><div class="mdwin-files" role="listbox" aria-label="${esc(t('Files'))}"></div><textarea class="mdwin-text" readonly spellcheck="false" dir="auto" aria-label="${esc(t('The text as Markdown'))}"></textarea></div>
    <ul class="mdwin-notes" hidden></ul>
    <div class="row mdwin-row"><span class="mdwin-size"></span><button class="secondary press" data-x>${esc(t('Close'))}</button><button class="secondary press" data-save disabled>${svg('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>')}${esc(t('Save'))}</button><button class="primary press" data-copy disabled>${svg('<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2"/>')}${esc(t('Copy for AI'))}</button></div></div>`;
  document.body.append(wrap);
  const $ = <T extends HTMLElement>(s: string) => wrap.querySelector<T>(s)!, text = $<HTMLTextAreaElement>('.mdwin-text');
  let list: Md[] = [], on = -1;
  const close = () => { stop.abort(); wrap.remove(); removeEventListener('keydown', key, true); was?.focus?.(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener('keydown', key, true);
  const good = () => list.filter(m => m.md), now = () => (on < 0 ? M.joined(good()) : list[on].md);
  const draw = () => {
    const many = list.length > 1, md = good().length ? now() : '';
    $('.mdwin-files').hidden = !many;
    $('.mdwin-files').innerHTML = many ? [`<button class="press" role="option" data-f="-1" aria-selected="${on < 0}">${esc(t('All in one'))}</button>`, ...list.map((m, i) => `<button class="press${m.md ? '' : ' no'}" role="option" data-f="${i}" aria-selected="${on === i}" dir="auto">${esc(m.from.split('/').pop()!)}</button>`)].join('') : '';
    text.value = md; text.scrollTop = 0;
    const notes = (on < 0 ? list : [list[on]]).flatMap(m => m.notes.map(n => (many && on < 0 ? `${m.from.split('/').pop()}: ${n}` : n)));
    $('.mdwin-notes').hidden = !notes.length; $('.mdwin-notes').innerHTML = notes.map(n => `<li>${esc(n)}</li>`).join('');
    const words = (md.match(/[\p{L}\p{N}]+/gu) ?? []).length; $('.mdwin-size').textContent = md ? tn(words, '{n} word', '{n} words') : '';
    for (const b of ['[data-save]', '[data-copy]']) $<HTMLButtonElement>(b).disabled = !md;
  };
  wrap.addEventListener('click', async e => {
    const el = e.target as Element, f = el.closest<HTMLElement>('[data-f]');
    if (el.closest('[data-x]')) close();
    else if (f) { on = Number(f.dataset.f); draw(); $(`[data-f="${on}"]`).focus(); }
    else if (el.closest('[data-copy]')) { try { await navigator.clipboard.writeText(now()); toast(t('Copied. Paste it into your AI tool.')); } catch { text.select(); toast(t('The text could not be copied.'), 'bad'); } }
    else if (el.closest('[data-save]')) {
      if (on >= 0 || good().length === 1) { const [x] = M.named([on >= 0 ? list[on] : good()[0]]); download(x.name, x.bytes, x.type); }
      else download(`${t('Files as Markdown')}.md`, new TextEncoder().encode(now()), 'text/markdown');
    }
  });
  $('[data-x]').focus();
  if (!files.length && pick) files = await pick();
  if (!files.length || stop.signal.aborted) { if (wrap.isConnected) close(); return; }
  list = await M.toMarkdowns(files, s => { $('.mdwin-wait span').textContent = s; }, stop.signal);
  if (stop.signal.aborted) return;
  on = list.length === 1 ? 0 : -1; $('.mdwin-wait').hidden = true; $('.mdwin-body').hidden = false; draw();
  $(good().length ? '[data-copy]' : '[data-x]').focus();
}
