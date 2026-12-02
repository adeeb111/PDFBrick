// Save as an app: PDFBrick Web on the home screen or in the Dock, opening in its own window. Where the browser can
// install it in one tap (Chrome, Edge, Android) the button does that; elsewhere (iPhone, iPad, Safari on a Mac) the
// sheet shows the two steps. What works offline is said plainly, because it is not everything.
import { sheet } from './shell';
import { toast, esc } from '../app/dom';
import { t } from '../i18n/i18n';

const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const OK = svg('<path d="m5 12 5 5 9-10"/>'), NO = svg('<path d="M12 4v10M12 18v.5"/>');

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function steps(): string {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const mac = /Macintosh/.test(ua) && !ios, safari = /Safari/.test(ua) && !/Chrome|CriOS|Edg|FxiOS|Firefox/.test(ua);
  const list = (a: string[]) => `<ol class="mb-steps">${a.map(s => `<li>${s}</li>`).join('')}</ol>`;
  if (ios) {
    /* Safari's Share is at the bottom on an iPhone and at the top on an iPad; other browsers put it in the address bar or their menu */
    const ipad = /iPad/.test(ua) || /Macintosh/.test(ua);
    const where = !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua) && /Safari/.test(ua)
      ? (ipad ? t('Tap <b>Share</b> at the top of Safari (the square with an arrow).') : t('Tap <b>Share</b> at the bottom of Safari (the square with an arrow).'))
      : t('Tap the browser\'s <b>Share</b> button (the square with an arrow, in the address bar or in the browser\'s menu).');
    return list([where, t('Tap <b>Add to Home Screen</b>, then <b>Add</b>.')]);
  }
  if (mac && safari) return list([t('In Safari\'s menu, choose <b>File</b> ▸ <b>Add to Dock</b>.'), t('Click <b>Add</b>. PDFBrick opens from the Dock in its own window.')]);
  if (/Android/.test(ua)) return list([t('Tap the browser\'s <b>⋮</b> menu.'), t('Tap <b>Install app</b> or <b>Add to Home screen</b>.')]);
  return list([t('Click the <b>Install</b> icon at the right end of the address bar, or open the browser\'s menu and choose <b>Install PDFBrick</b>.'), t('PDFBrick opens in its own window, and from the Start menu or Dock.')]);
}

export function showInstall() {
  const installed = matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
  const prompt = (window as unknown as { __install?: Prompt }).__install;
  const offline = `<h3 class="mb-sub">${esc(t('Offline'))}</h3>
    <p class="mb-line">${OK}<span>${esc(t('Opening and saving files, the tools, Write, Sheets, Slides, Draw and Scan'))}</span></p>
    <p class="mb-line">${NO}<span>${esc(t('Reading text from scans (OCR) needs the internet once for each language'))}</span></p>
    <p class="mb-line">${NO}<span>${esc(t('Word and web pages to PDF need the Windows app'))}</span></p>
    <p class="mb-note">${esc(t('Open it once online after an update. If the phone runs low on space it may clear the app\'s copy; opening it online brings it back.'))}</p>`;
  const body = installed
    ? `<p class="mb-line">${OK}<span>${esc(t('PDFBrick is already saved as an app on this device.'))}</span></p>${offline}`
    : (prompt ? `<button class="mb-open press" data-k="go">${svg('<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>')}<span><b>${esc(t('Save PDFBrick as an app'))}</b><small>${esc(t('On your home screen or Dock, in its own window'))}</small></span></button>` : steps()) + offline;
  sheet(t('Save as an app'), body, (s, close) => s.addEventListener('click', async e => {
    const go = (e.target as Element).closest<HTMLButtonElement>('[data-k="go"]');
    if (!go || !prompt || go.disabled) return;
    /* the browser's prompt can be shown once: a second tap, or a prompt the browser has withdrawn, throws */
    go.disabled = true;
    let outcome = 'failed';
    try { await prompt.prompt(); outcome = (await prompt.userChoice).outcome; } catch { /* shown again below, with the steps by hand */ }
    (window as unknown as { __install?: Prompt }).__install = undefined;
    close();
    if (outcome === 'accepted') toast(t('PDFBrick is on your device. Open it from the home screen or Dock.'));
    else if (outcome === 'failed') showInstall();
    /* the browser offers its prompt once per visit: a "not now" is answered with the way to do it later */
    else toast(t('To save it later, open the browser\'s menu and choose Install app or Add to Home screen.'));
  }));
}
