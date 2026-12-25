// Save as an app: PDFBrick Web on the home screen or in the Dock, opening in its own window. Where the browser can
// install it in one tap (Chrome, Edge, Android) the button does that; elsewhere (iPhone, iPad, Safari on a Mac) the
// sheet shows the two steps. What works offline is said plainly, because it is not everything.
import { sheet } from './shell';
import { toast, esc } from '../app/dom';
import { t } from '../i18n/i18n';

const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const OK = svg('<path d="m5 12 5 5 9-10"/>'), NO = svg('<path d="M12 4v10M12 18v.5"/>');

const DOTS = svg('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.4"/>'), SHARE = svg('<path d="M12 15V3M8 7l4-4 4 4"/><path d="M8 10H5v11h14V10h-3"/>'), PLUS = svg('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>');

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function steps(): string {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const mac = /Macintosh/.test(ua) && !ios, safari = /Safari/.test(ua) && !/Chrome|CriOS|Edg|FxiOS|Firefox/.test(ua);
  const list = (a: string[]) => `<ol class="mb-steps">${a.map(s => `<li>${s}</li>`).join('')}</ol>`;
  if (ios) {
    /* Safari's Share is at the bottom on an iPhone and at the top on an iPad; other browsers put it in the address bar or their menu */
    const ipad = /iPad/.test(ua) || /Macintosh/.test(ua);
    /* (since Safari 26 an iPhone keeps Share behind the three dots; one set to show it takes the second step) */
    if (!ipad && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua) && Number(/Version\/(\d+)/.exec(ua)?.[1]) >= 26) return `<ol class="mb-pics">${([
      [DOTS, t('Tap the three dots next to the address bar.')], [SHARE, t('Tap <b>Share</b>.')],
      [PLUS, t('Scroll down and tap <b>Add to Home Screen</b>.')], [`<b class="mb-addb">${esc(t('Add'))}</b>`, t('Tap <b>Add</b>.')],
    ]).map(([p, w]) => `<li><span class="mb-pic" aria-hidden="true">${p}</span><span>${w}</span></li>`).join('')}</ol>`;
    const where = !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua) && /Safari/.test(ua)
      ? (ipad ? t('Tap <b>Share</b> at the top of Safari (the square with an arrow).') : t('Tap <b>Share</b> at the bottom of Safari (the square with an arrow).'))
      : t('Tap the browser\'s <b>Share</b> button (the square with an arrow, in the address bar or in the browser\'s menu).');
    return list([where, t('Tap <b>Add to Home Screen</b>, then <b>Add</b>.')]);
  }
  if (mac && safari) return list([t('In Safari\'s menu, choose <b>File</b> ▸ <b>Add to Dock</b>.'), t('Click <b>Add</b>. PDFBrick opens from the Dock in its own window.')]);
  if (/Android/.test(ua)) return list([t('Tap the browser\'s <b>⋮</b> menu.'), t('Tap <b>Install app</b> or <b>Add to Home screen</b>.')]);
  return list([t('Click the <b>Install</b> icon at the right end of the address bar, or open the browser\'s menu and choose <b>Install PDFBrick</b>.'), t('PDFBrick opens in its own window, and from the Start menu or Dock.')]);
}

const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isSaved = () => matchMedia('(display-mode: standalone)').matches || !!(navigator as unknown as { standalone?: boolean }).standalone;
const NOT_NOW = 'pdfbrick.saveapp';
/** The words of Home's button that saves the app to this device; none when it is saved already, or was put away. */
export function saveOffer(): string {
  try { if (localStorage.getItem(NOT_NOW)) return ''; } catch { /* offered */ }
  const ua = navigator.userAgent; if (isSaved()) return '';
  return /iPhone|iPod/.test(ua) ? t('Save to my iPhone') : isApple() ? t('Save to my iPad') : /Android/.test(ua) ? t('Save to my phone') : '';
}
export const putAwayOffer = () => { try { localStorage.setItem(NOT_NOW, '1'); } catch { /* asked again next time */ } };

export function showInstall() {
  const installed = isSaved();
  const prompt = (window as unknown as { __install?: Prompt }).__install;
  const offline = `<h3 class="mb-sub">${esc(t('Offline'))}</h3>
    <p class="mb-line">${OK}<span>${esc(t('Opening and saving files, the tools, Write, Sheets, Slides, Draw and Scan'))}</span></p>
    <p class="mb-line">${NO}<span>${esc(t('Reading text from scans (OCR) needs the internet once for each language'))}</span></p>
    <p class="mb-line">${NO}<span>${esc(t('Word and web pages to PDF need the Windows app'))}</span></p>
    <p class="mb-note">${esc(t('Open it once online after an update. If the phone runs low on space it may clear the app\'s copy; opening it online brings it back.'))}</p>`;
  const body = installed
    ? `<p class="mb-line">${OK}<span>${esc(t('PDFBrick is already saved as an app on this device.'))}</span></p>${offline}`
    : (prompt ? `<button class="mb-open press" data-k="go">${svg('<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>')}<span><b>${esc(t('Save PDFBrick as an app'))}</b><small>${esc(t('On your home screen or Dock, in its own window'))}</small></span></button>` : steps() + (isApple() ? `<p class="mb-note">${esc(t('The saved app starts empty: files you made here in the browser stay in the browser. Share the ones you need first.'))}</p>` : '')) + offline;
  sheet(t('Save as an app'), body, (s, close) => s.addEventListener('click', async e => {
    const go = (e.target as Element).closest<HTMLButtonElement>('[data-k="go"]');
    if (!go || !prompt || go.disabled) return;
    /* the browser's prompt can be shown once: a second tap, or a prompt the browser has withdrawn, throws */
    go.disabled = true; await ask(prompt, close);
  }));
}
/** The browser's own question; what came of it is said. */
async function ask(prompt: Prompt, close = () => {}) {
  let outcome = 'failed';
  try { await prompt.prompt(); outcome = (await prompt.userChoice).outcome; } catch { /* shown again below, with the steps by hand */ }
  (window as unknown as { __install?: Prompt }).__install = undefined;
  close();
  if (outcome === 'accepted') { putAwayOffer(); toast(t('PDFBrick is on your device. Open it from the home screen or Dock.')); }
  else if (outcome === 'failed') showInstall();
  /* the browser offers its prompt once per visit: a "not now" is answered with the way to do it later */
  else toast(t('To save it later, open the browser\'s menu and choose Install app or Add to Home screen.'));
}
/** Home's button: in one tap where the browser can (Android), else the steps. */
export function saveNow() { const p = (window as unknown as { __install?: Prompt }).__install; if (p) void ask(p); else showInstall(); }
