// The "Learn how this tool works" window: a picture of the steps, each step in a short line, the method by name, where
// it runs, what to expect, and the code that does it. Same window on the website's tool pages, in PDFBrick Web and
// in the Windows app. The words live in tools/learn.ts.
import { esc } from '../app/dom';
import { lead } from '../ui/rows';
import { TOOLS } from '../tools/registry';
import { ABOUT } from '../tools/about';
import { LEARN, SOURCE } from '../tools/learn';
import { t } from '../i18n/i18n';

const ARROW = '<svg class="lt-arr" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

export function showLearn(id: string) {
  const tool = TOOLS.find(x => x.id === id); if (!tool) return;
  document.querySelector('.learndlg')?.closest('.dialog-wrap')?.remove();
  const L = LEARN[id], about = ABOUT[id] ?? '';
  const desktopOnly = L?.desktop;
  const where = desktopOnly
    ? t('In the PDFBrick Windows app, on your PC. Nothing is sent anywhere.')
    : t('In this browser (or the Windows app), on your own device: JavaScript and WebAssembly. Your file is never uploaded.');
  const code = L?.code ?? [];
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog learndlg" role="dialog" aria-modal="true" aria-labelledby="lt-h">
    <h2 id="lt-h">${esc(t('How {tool} works', { tool: tool.label }))}</h2>
    ${about ? `<p class="lt-lede">${esc(about)}</p>` : ''}
    ${L ? `<div class="lt-flow" role="img" aria-label="${esc(L.steps.map(s => s[1]).join(', then '))}">${L.steps.map((s, i) => `${i ? ARROW : ''}<div class="lt-node">${lead(s[0])}<span>${esc(s[1])}</span></div>`).join('')}</div>
    <ol class="lt-steps">${L.steps.map(s => `<li>${lead(s[0])}<div><b>${esc(s[1])}</b><span>${esc(s[2])}</span></div></li>`).join('')}</ol>
    <h3>${esc(t('The method'))}</h3><ul class="lt-list">${L.method.map(m => `<li>${esc(m)}</li>`).join('')}</ul>
    <h3>${esc(t('What to expect'))}</h3><p class="lt-p">${esc(L.expect)}</p>` : ''}
    <h3>${esc(t('Where it runs'))}</h3><p class="lt-where">${lead('shield')}<span>${esc(where)}</span></p>
    <h3>${esc(t('Check it yourself'))}</h3><p class="lt-p">${esc(code.length ? t('The whole app is open source. Read the code that does this, or ask an AI assistant to read it and confirm nothing is sent.') : t('The whole app is open source. Read the code, or ask an AI assistant to read it and confirm nothing is sent.'))}</p>
    <p class="lt-code">${code.length ? code.map(c => `<a href="${SOURCE}${c}" target="_blank" rel="noopener">${lead('code')}<span>${esc(c)}</span></a>`).join('') : `<a href="${SOURCE}src/tools" target="_blank" rel="noopener">${lead('code')}<span>src/tools</span></a>`}</p>
    <div class="row"><span class="grow"></span><button class="primary press" data-x>${esc(t('Close'))}</button></div></div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); removeEventListener('keydown', keys, true); };
  const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener('keydown', keys, true);
  wrap.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    // links to the code open outside the app (the app keeps document links in; these are its own)
    const a = el.closest<HTMLAnchorElement>('a[href]');
    if (a) { e.preventDefault(); e.stopPropagation(); void import('./report').then(m => m.openLink(a.href)); }
  }, true);
  // focus goes to Close for the keyboard, without scrolling the page to it: it opens at the top
  wrap.querySelector<HTMLButtonElement>('[data-x]')?.focus({ preventScroll: true });
}
