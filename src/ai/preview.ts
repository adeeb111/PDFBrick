/* Before anything goes to an AI provider: exactly what will be sent, how much, and to whom. Send or Cancel. Nothing
   else of the document goes: no file, no pictures, no name. */
import { esc } from '../app/dom';
import { t, tn } from '../i18n/i18n';

const words = (s: string) => (s.match(/\S+/g) ?? []).length;

/** True when the person pressed Send. */
export function preview(to: string, model: string, instruction: string, text: string): Promise<boolean> {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    const shown = `${instruction}\n\n${text}`;
    wrap.innerHTML = `<div class="dialog wide aiprev" role="dialog" aria-modal="true" aria-labelledby="aiprev-h">
      <h2 id="aiprev-h">${esc(t('Send to {to}?', { to }))}</h2>
      <div class="aistats"><div><small>${esc(t('Text'))}</small><b>${esc(tn(words(text), '{n} word', '{n} words'))}</b></div><div><small>${esc(t('File'))}</small><b>${esc(t('Not sent'))}</b></div><div><small>${esc(t('Pictures'))}</small><b>${esc(t('None'))}</b></div></div>
      <p class="hint">${esc(t('Exactly what will be sent'))}</p>
      <pre class="aisend" dir="auto" tabindex="0">${esc(shown)}</pre>
      <p class="hint aikey"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>${esc(t('Your key · {model} · their privacy terms apply', { model }))}</p>
      <div class="row"><span class="grow"></span><button type="button" class="secondary press" data-x>${esc(t('Cancel'))}</button><button type="button" class="primary press" data-send>${esc(t('Send'))}</button></div></div>`;
    document.body.append(wrap);
    const opener = document.activeElement as HTMLElement | null;
    const done = (v: boolean) => { wrap.remove(); opener?.focus?.({ preventScroll: true }); resolve(v); };
    wrap.querySelector<HTMLElement>('[data-send]')!.focus();
    wrap.querySelector('[data-x]')!.addEventListener('click', () => done(false));
    wrap.querySelector('[data-send]')!.addEventListener('click', () => done(true));
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } });
  });
}
