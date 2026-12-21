/* The conversion check shown to the person: one row a check, a tick or a mark, what is missing under it, and what was not
   checked, always said. Copy puts the receipt as text on the clipboard. */
import { esc, toast } from '../app/dom';
import { t } from '../i18n/i18n';
import { receiptText, type Receipt } from './receipt';

const svg = (d: string) => `<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const OK = svg('<path d="M5 12l4 4 10-10"/>'), LOOK = svg('<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>');

/** Shows the receipts of one conversion (one or more files). */
export function showReceipts(list: Receipt[]) {
  if (!list.length) return;
  const one = (r: Receipt) => `<section class="rcpt"><h3>${esc(r.from)} → ${esc(r.to)}</h3><ul>
    ${r.checks.map(c => `<li class="${c.ok ? 'ok' : 'look'}">${c.ok ? OK : LOOK}<span>${esc(c.text)}${c.detail ? `<small>${esc(c.detail.join(', '))}</small>` : ''}</span></li>`).join('')}
    ${r.notes.map(n => `<li class="look">${LOOK}<span>${esc(n)}</span></li>`).join('')}</ul>
    <p class="hint">${esc(t('Not checked:'))} ${esc(r.notChecked.join(', '))}</p></section>`;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog wide rcptbox" role="dialog" aria-modal="true" aria-label="${esc(t('Conversion check'))}">
    <h2>${esc(t('Conversion check'))}</h2><p class="hint">${esc(t('The PDF was read back and its words and numbers set against the original.'))}</p>
    ${list.map(one).join('')}
    <div class="row"><span class="grow"></span><button class="secondary press" data-copy>${esc(t('Copy'))}</button><button class="primary press" data-x>${esc(t('Close'))}</button></div></div>`;
  document.body.append(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  wrap.addEventListener('click', async e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    if (el.closest('[data-copy]')) { try { await navigator.clipboard.writeText(list.map(receiptText).join('\n\n')); toast(t('Copied.'), 'ok'); } catch { toast(t('Could not copy.'), 'bad'); } }
  });
  wrap.querySelector<HTMLElement>('[data-x]')?.focus();
}
