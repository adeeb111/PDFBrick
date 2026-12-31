// The "Learn how this tool works" card: the same card on the website's tool pages, in PDFBrick Web and in the Windows
// app. Pictures first: a question, two drawings with a line each, the steps, where it runs, and the longer text folded
// under Read more (search engines read it; people mostly don't need it). The drawings and their words come from
// tools/how.ts (made by tools/how-it-works/build.py); a tool without them yet shows its tools/learn.ts text in the same
// card. On a phone the card is a sheet from the bottom: swipe it down, or tap outside, to close.
import { onLinux } from '../core/system';
import { esc } from '../core/esc';
import { lead } from '../ui/rows';
import { TOOLS } from '../tools/registry';
import { ABOUT } from '../tools/about';
import { hereDrawing, hereWords } from '../tools/about-words';
import { LEARN, SOURCE } from '../tools/learn';
import { t, currentLang } from '../i18n/i18n';

const ARROW = '<svg class="lt-arr" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const SHIELD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>';
const CODE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/></svg>';
const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
/** A phone-sized window: the card is a sheet from the bottom, as the stylesheet draws it. */
const PHONE = '(max-width: 600px)';

/** Small line icons for While it runs and the folded rows (24 × 24, drawn with the text colour). */
const ICON: Record<string, string> = {
  bg: '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/>',
  bar: '<rect x="3" y="9" width="18" height="6" rx="3"/><path d="M6 12h7"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 11v6M9 14h6"/>',
  stop: '<circle cx="12" cy="12" r="9"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
  run: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  fail: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17.5h.01"/>',
  more: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>',
};
const icon = (k: string) => `<svg class="hw-i" viewBox="0 0 24 24" aria-hidden="true">${ICON[k] ?? ICON.check}</svg>`;
/** A folded row: an icon, its name and a chevron; opens in place. More rows can be added without changing the card. */
const fold = (kind: string, label: string, inner: string) =>
  `<details class="hw-fold hw-${kind}"><summary>${icon(kind)}<span>${esc(label)}</span>${CHEVRON}</summary><div class="hw-in">${inner}</div></details>`;

/** The card for the tools with drawings. */
function drawn(h: import('../tools/how').How) {
  const figs = h.figs.map(([svg, cap]) => `<figure>${hereDrawing(svg)}<figcaption>${esc(hereWords(cap))}</figcaption></figure>`).join('');
  const folds = [
    h.run.length ? fold('run', t('While it runs'), `<ul class="hw-list">${h.run.map(([k, line]) => `<li>${icon(k)}<span>${esc(hereWords(line))}</span></li>`).join('')}</ul>`) : '',
    h.fail.length ? fold('fail', t('If it fails'), `<dl class="hw-fails">${h.fail.map(([what, fix]) => `<dt>${esc(hereWords(what))}</dt><dd>${esc(hereWords(fix))}</dd>`).join('')}</dl>`) : '',
    h.more?.length ? fold('more', t('Read more'), `${h.more.map(([head, text]) => `<h3>${esc(hereWords(head))}</h3><p>${esc(hereWords(text))}</p>`).join('')}${codeLinks(h.code)}`) : '',
  ].join('');
  return `${figs}<figure class="hw-steps">${hereDrawing(h.steps)}</figure>${h.note && !(onLinux() && h.note === 'Windows app only.') ? `<p class="hw-note">${esc(hereWords(h.note))}</p>` : ''}${device(h.code[0].endsWith('/protect/rights.ts') ? t('The document stays on your device. Your server gets its title, its key and the names.') : t('On your device. Nothing uploaded.'), h.code[0])}${folds ? `<div class="hw-folds">${folds}</div>` : ''}`;
}

/** The card for a tool whose drawings are not made yet: its tools/learn.ts text, as before, in the same card. */
function written(id: string) {
  const L = LEARN[id], about = ABOUT[id] ?? '', code = L?.code ?? [];
  const where = L?.desktop
    ? (onLinux() ? t('On this computer. Nothing is sent anywhere.') : t('In the PDFBrick Windows app, on your PC. Nothing is sent anywhere.'))
    : (onLinux() ? t('On this computer, in the app: JavaScript and WebAssembly. Your file is never uploaded.') : t('In this browser (or the Windows app), on your own device: JavaScript and WebAssembly. Your file is never uploaded.'));
  return `${about ? `<p class="lt-lede">${esc(about)}</p>` : ''}
    ${L ? `<div class="lt-flow" role="img" aria-label="${esc(L.steps.map(s => s[1]).join(', then '))}">${L.steps.map((s, i) => `${i ? ARROW : ''}<div class="lt-node">${lead(s[0])}<span>${esc(s[1])}</span></div>`).join('')}</div>
    <ol class="lt-steps">${L.steps.map(s => `<li>${lead(s[0])}<div><b>${esc(hereWords(s[1]))}</b><span>${esc(hereWords(s[2]))}</span></div></li>`).join('')}</ol>
    <h3>${esc(t('The method'))}</h3><ul class="lt-list">${L.method.map(m => `<li>${esc(hereWords(m))}</li>`).join('')}</ul>
    <h3>${esc(t('What to expect'))}</h3><p class="lt-p">${esc(hereWords(L.expect))}</p>` : ''}
    ${device(where, code[0] ?? 'src/tools')}${code.length > 1 ? codeLinks(code) : ''}`;
}

/** Where it runs, with a link to the code that does it. */
function device(words: string, first: string) {
  return `<p class="hw-dev">${SHIELD}<span>${esc(words)}</span><a href="${SOURCE}${first}" target="_blank" rel="noopener">${CODE}<span>${esc(t('Code'))}</span></a></p>`;
}
function codeLinks(code: string[]) {
  return `<p class="lt-code">${code.map(c => `<a href="${SOURCE}${c}" target="_blank" rel="noopener">${lead('code')}<span>${esc(c)}</span></a>`).join('')}</p>`;
}

export async function showLearn(id: string) {
  const tool = TOOLS.find(x => x.id === id); if (!tool) return;
  document.querySelector('.hw-wrap')?.remove();
  const h = (await import('../tools/how')).HOW[id];
  const back = document.activeElement as HTMLElement | null;
  const wrap = document.createElement('div');
  wrap.className = 'hw-wrap';
  wrap.dataset.state = 'closed';
  wrap.innerHTML = `<div class="hw-card" role="dialog" aria-modal="true" aria-labelledby="hw-h"><div class="hw-grab" aria-hidden="true"></div>
    <div class="hw-head"><h2 id="hw-h">${esc(h ? hereWords(h.q) : t('How {tool} works', { tool: tool.label }))}</h2><button class="hw-x press" data-x aria-label="${esc(t('Close'))}">${X}</button></div>
    <div class="hw-body">${currentLang() === 'en' ? '' : `<p class="hint">${esc(t('This explanation is in English only.'))}</p>`}${h ? drawn(h) : written(id)}</div></div>`;
  document.body.append(wrap);
  /* two frames: the closed state is drawn first, so the change to open is a transition (interruptible, not a keyframe) */
  requestAnimationFrame(() => requestAnimationFrame(() => { if (wrap.dataset.state === 'closed') wrap.dataset.state = 'open'; }));
  const card = wrap.querySelector<HTMLElement>('.hw-card')!;
  const close = () => {
    if (wrap.dataset.state === 'closing') return;
    wrap.dataset.state = 'closing';
    card.style.transform = '';
    removeEventListener('keydown', keys, true);
    /* gone once the close has played (150 to 200 ms; at once with reduced motion) */
    setTimeout(() => wrap.remove(), 220);
    back?.focus({ preventScroll: true });
  };
  const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener('keydown', keys, true);
  wrap.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    // links to the code open outside the app (the app keeps document links in; these are its own)
    const a = el.closest<HTMLAnchorElement>('a[href]');
    if (a) { e.preventDefault(); e.stopPropagation(); void import('./report').then(m => m.openLink(a.href)); }
  }, true);
  swipeToClose(card, close);
  // focus goes to Close for the keyboard, without scrolling the card: it opens at the top
  wrap.querySelector<HTMLButtonElement>('[data-x]')?.focus({ preventScroll: true });
}

/** On a phone the sheet follows a finger on its grabber or title: a quick flick down is enough, a long drag past a
 *  quarter of its height too; dragged up it meets friction instead of a wall. */
function swipeToClose(card: HTMLElement, close: () => void) {
  let y0 = 0, t0 = 0, dy = 0, on = false;
  const down = (e: PointerEvent) => {
    if (on || !matchMedia(PHONE).matches || (e.target as HTMLElement).closest('[data-x]')) return;
    on = true; y0 = e.clientY; t0 = performance.now(); dy = 0;
    card.classList.add('dragging');
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!on) return;
    dy = e.clientY - y0;
    card.style.transform = `translateY(${dy > 0 ? dy : -Math.sqrt(-dy) * 2}px)`;
  };
  const up = () => {
    if (!on) return;
    on = false; card.classList.remove('dragging');
    const speed = Math.abs(dy) / Math.max(1, performance.now() - t0);
    if (dy > card.offsetHeight * 0.25 || (dy > 10 && speed > 0.11)) close(); else card.style.transform = '';
  };
  for (const el of card.querySelectorAll<HTMLElement>('.hw-grab, .hw-head')) {
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
}
