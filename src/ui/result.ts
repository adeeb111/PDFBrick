// A small result card in the corner after a tool finishes: a headline and a few bars (before and after, counts),
// instead of a sentence of numbers. It goes away by itself, or with Esc or its close button.
import { esc } from '../core/esc';
import { t } from '../i18n/i18n';

export interface Bar { label: string; value: number; text: string; tone?: 'ghost' | 'good' }

export function showResult(title: string, bars: Bar[], note = '') {
  document.querySelector('.resultcard')?.remove();
  const max = Math.max(1, ...bars.map(b => b.value));
  const el = document.createElement('div');
  el.className = 'resultcard'; el.setAttribute('role', 'status');
  el.innerHTML = `<div class="rchead"><b>${esc(title)}</b><button class="iconbtn press" aria-label="${esc(t('Close'))}"><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    ${bars.map(b => `<div class="rcbar"><span>${esc(b.label)}</span><span class="rctrack"><i class="${b.tone ?? ''}" style="width:${(b.value / max) * 100}%"></i></span><span class="rcval">${esc(b.text)}</span></div>`).join('')}
    ${note ? `<p>${esc(note)}</p>` : ''}`;
  document.body.append(el);
  const close = () => { el.remove(); removeEventListener('keydown', key); clearTimeout(timer); };
  /* an Escape that a dialog or menu already took is not this card's */
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) close(); };
  el.querySelector('button')!.addEventListener('click', close);
  addEventListener('keydown', key);
  // longer while the pointer or the keyboard is on it, so it can be read
  let timer = setTimeout(close, 9000), over = false;
  const hold = () => clearTimeout(timer), go = () => { hold(); if (el.isConnected && !over && !el.contains(document.activeElement)) timer = setTimeout(close, 4000); };
  el.addEventListener('pointerenter', () => { over = true; hold(); });
  el.addEventListener('pointerleave', () => { over = false; go(); });
  el.addEventListener('focusin', hold);
  el.addEventListener('focusout', () => setTimeout(go));
}
