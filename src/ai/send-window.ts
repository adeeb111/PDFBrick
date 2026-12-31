/* The window the desktop app opens before anything goes to an AI model that is not on this PC: exactly what will be
   sent, how much, and to whom. Send or Cancel. It is PDFBrick's own page opened with ?aisend=1 (ai.rs): what it shows
   comes from the app, which sends that and nothing else, and only this window can answer. Nothing else of the document
   goes: no file, no pictures, no name. */
import { esc } from '../core/esc';
import { t, tn } from '../i18n/i18n';
import { PROVIDERS } from './client';

const words = (s: string) => (s.match(/\S+/g) ?? []).length;

export async function mountSend() {
  const { invoke } = await import('@tauri-apps/api/core');
  const s = await invoke<{ provider: string; address: string; model: string; system: string; text: string } | null>('ai_shown');
  if (!s) return;
  /* a model at an address of the person's own is named by that address */
  const to = s.address || PROVIDERS[s.provider as keyof typeof PROVIDERS];
  document.title = t('Send to {to}?', { to });
  document.body.className = 'aisend-page';
  document.body.innerHTML = `<main class="aiprev" aria-labelledby="aiprev-h">
    <h1 id="aiprev-h">${esc(t('Send to {to}?', { to }))}</h1>
    <div class="aistats"><div><small>${esc(t('Text'))}</small><b>${esc(tn(words(`${s.system} ${s.text}`), '{n} word', '{n} words'))}</b></div><div><small>${esc(t('File'))}</small><b>${esc(t('Not sent'))}</b></div><div><small>${esc(t('Pictures'))}</small><b>${esc(t('None'))}</b></div></div>
    <p class="hint">${esc(t('Exactly what will be sent'))}</p>
    <pre class="aisend" dir="auto" tabindex="0">${esc(`${s.system}\n\n${s.text}`)}</pre>
    <p class="hint aikey"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>${esc(s.provider === 'local' ? s.model : t('Your key · {model} · their privacy terms apply', { model: s.model }))}</p>
    <div class="row"><button type="button" class="secondary press" data-x>${esc(t('Cancel'))}</button><button type="button" class="primary press" data-send>${esc(t('Send'))}</button></div></main>`;
  const answer = (send: boolean) => void invoke('ai_answer', { send });
  document.querySelector('[data-x]')!.addEventListener('click', () => answer(false));
  document.querySelector('[data-send]')!.addEventListener('click', () => answer(true));
  addEventListener('keydown', e => { if (e.key === 'Escape') answer(false); });
  /* the text has the focus, not Send: an Enter typed as the window opens sends nothing */
  document.querySelector<HTMLElement>('.aisend')!.focus();
}
