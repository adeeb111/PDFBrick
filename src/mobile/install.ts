// Save as an app: PDFBrick Web on the home screen or in the Dock, opening in its own window. Where the browser can
// install it in one tap (Chrome, Edge, Android) the button does that; elsewhere (iPhone, iPad, Safari on a Mac) the
// sheet shows the two steps. What works offline is said plainly, because it is not everything.
import { sheet } from './shell';
import { toast } from '../app/dom';

const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const OK = svg('<path d="m5 12 5 5 9-10"/>'), NO = svg('<path d="M12 4v10M12 18v.5"/>');

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function steps(): string {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const mac = /Macintosh/.test(ua) && !ios, safari = /Safari/.test(ua) && !/Chrome|CriOS|Edg|FxiOS|Firefox/.test(ua);
  const list = (a: string[]) => `<ol class="mb-steps">${a.map(s => `<li>${s}</li>`).join('')}</ol>`;
  if (ios) return list(['Tap <b>Share</b> at the bottom of Safari (the square with an arrow).', 'Tap <b>Add to Home Screen</b>, then <b>Add</b>.']);
  if (mac && safari) return list(['In Safari\'s menu, choose <b>File</b> ▸ <b>Add to Dock</b>.', 'Click <b>Add</b>. PDFBrick opens from the Dock in its own window.']);
  if (/Android/.test(ua)) return list(['Tap the browser\'s <b>⋮</b> menu.', 'Tap <b>Install app</b> or <b>Add to Home screen</b>.']);
  return list(['Click the <b>Install</b> icon at the right end of the address bar, or open the browser\'s menu and choose <b>Install PDFBrick</b>.', 'PDFBrick opens in its own window, and from the Start menu or Dock.']);
}

export function showInstall() {
  const installed = matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
  const prompt = (window as unknown as { __install?: Prompt }).__install;
  const offline = `<h3 class="mb-sub">Offline</h3>
    <p class="mb-line">${OK}<span>Opening and saving files, the tools, Write, Sheets, Slides, Draw and Scan</span></p>
    <p class="mb-line">${NO}<span>Reading text from scans (OCR) needs the internet once for each language</span></p>
    <p class="mb-line">${NO}<span>Word and web pages to PDF need the Windows app</span></p>
    <p class="mb-note">Open it once online after an update. If the phone runs low on space it may clear the app's copy; opening it online brings it back.</p>`;
  const body = installed
    ? `<p class="mb-line">${OK}<span>PDFBrick is already saved as an app on this device.</span></p>${offline}`
    : (prompt ? `<button class="mb-open press" data-k="go">${svg('<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>')}<span><b>Save PDFBrick as an app</b><small>On your home screen or Dock, in its own window</small></span></button>` : steps()) + offline;
  sheet('Save as an app', body, (s, close) => s.addEventListener('click', async e => {
    if (!(e.target as Element).closest('[data-k="go"]') || !prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    (window as unknown as { __install?: Prompt }).__install = undefined;
    close();
    if (outcome === 'accepted') toast('PDFBrick is on your device. Open it from the home screen or Dock.');
  }));
}
