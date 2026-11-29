// Known limits: what PDFBrick does not do (yet), said plainly in one place. Settings ▸ About lists them all; a File
// Passport shows the ones for that kind of file. Kept in step with TESTING.md.
import { esc } from '../app/dom';

export interface Limit { title: string; text: string; kinds?: RegExp }

export const LIMITS: Limit[] = [
  { title: 'Office files', kinds: /^(Word|PowerPoint|Excel)/, text: 'Basic Word, PowerPoint and Excel features. Tracked changes, comments, SmartArt, animations, pivot tables and macros are not supported; complex files open simplified.' },
  { title: 'Office to PDF', kinds: /^(Word|PowerPoint)/, text: 'Uses Microsoft Office or LibreOffice installed on this PC; PDFBrick does not include them. Workflow Studio needs them too for Word and PowerPoint files.' },
  { title: 'Certificate signing', text: 'Signs with RSA certificates in .p12 or .pfx files (elliptic-curve ones can be checked, not used to sign). No trusted timestamp is added, and no list of trusted authorities is kept: a check says who issued a certificate, and you judge whether to trust it.' },
  { title: 'Watched folders', text: 'Run only while PDFBrick is open, in the desktop app.' },
  { title: 'Accessibility', text: 'Check accessibility finds problems; it cannot add tags. Fix those where the file was made.' },
  { title: 'Edit PDF text', text: 'Changed text covers the old line with an editable copy. The old text stays in the file until you use Redact.' },
  { title: 'Page tools and drawings', text: 'Rotating, removing or reordering pages first flattens editable drawings and text boxes into the pages (PDFBrick asks). Undo brings them back until you close the file.' },
  { title: '5G core captures (SBI)', text: 'Only unencrypted HTTP/2 can be read; SBI over TLS shows as TCP. A connection whose start is not in the capture shows "headers not readable" until new headers arrive.' },
  { title: 'MOBI ebooks', kinds: /^MOBI/, text: 'DRM-locked books cannot be opened.' },
  { title: 'Mail', kinds: /^Mail/, text: 'Messages open without scripts, links or remote pictures.' },
  { title: 'Medical images', kinds: /DICOM/, text: 'For looking at, not for diagnosis.' },
];

export const limitsFor = (kind: string) => LIMITS.filter(l => l.kinds?.test(kind));

export function openLimits() {
  document.querySelector('.limits-wrap')?.remove();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap limits-wrap';
  wrap.innerHTML = `<div class="dialog lessons" role="dialog" aria-modal="true" aria-labelledby="lm-h">
    <div class="lessons-head"><h2 id="lm-h">Known limits</h2><button class="iconbtn press" data-x aria-label="Close"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <p class="hint">What this version does not do yet. A file's passport (Inspect ▸ Imports) shows the ones for that kind of file.</p>
    <ul class="lesson-list">${LIMITS.map(l => `<li><div><h3>${esc(l.title)}</h3><p>${esc(l.text)}</p></div></li>`).join('')}</ul>
    <div class="news-foot"><button class="lnk" data-report>Report a problem</button></div>
  </div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  wrap.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    if (t === wrap || t.closest('[data-x]')) { close(); return; }
    if (t.closest('[data-report]')) { close(); void import('./report').then(m => m.reportProblem()); }
  });
  wrap.querySelector<HTMLElement>('[data-x]')?.focus();
}
