// Known limits: what PDFBrick does not do (yet), said plainly in one place. Settings ▸ About lists them all; a File
// Passport shows the ones for that kind of file. Kept in step with TESTING.md.
import { onLinux } from '../core/system';
import { esc } from '../core/esc';
import { t } from '../i18n/i18n';

/** title and text are getters, read in the chosen language each time; kinds matches the English kind names. */
export interface Limit { title: string; text: string; kinds?: RegExp }

/** What is known of the Linux beta: the release notes' Known list, for someone who has the app from another person. */
const LINUX: Limit = { get title() { return t('Linux (beta)'); }, get text() { return t('Keep a copy of files that matter. Printing was tried with a virtual printer only, and the app not yet on a real Raspberry Pi. Scanning from a scanner is not there. Without a password store, a key for an AI service is kept only until PDFBrick closes.'); } };
export const LIMITS: Limit[] = [
  { get title() { return t('Office files'); }, kinds: /^(Word|PowerPoint|Excel)/, get text() { return t('Saving back keeps what is not edited here: tracked changes, comments, charts, pivot tables, animations and macros. SmartArt is shown but not edited, and macros never run.'); } },
  { get title() { return t('Office to PDF'); }, kinds: /^(Word|PowerPoint)/, get text() { return onLinux() ? t('Uses LibreOffice when it is installed; otherwise PDFBrick lays out .docx, .pptx and .xlsx itself. Older formats (.doc, .ppt, .xls) still need LibreOffice.') : t('Uses Office or LibreOffice when the PC has them; otherwise PDFBrick lays out .docx, .pptx and .xlsx itself. Older formats (.doc, .ppt, .xls) still need Office.'); } },
  { get title() { return t('Certificate signing'); }, get text() { return t('Signs with RSA certificates in .p12 or .pfx files (elliptic-curve ones can be checked, not used to sign). No trusted timestamp is added, and no list of trusted authorities is kept: a check says who issued a certificate, and you judge whether to trust it.'); } },
  { get title() { return t('Watched folders'); }, get text() { return t('Run only while PDFBrick is open, in the desktop app.'); } },
  { get title() { return t('Accessibility'); }, get text() { return t('Check accessibility finds problems; it cannot add tags. Fix those where the file was made.'); } },
  { get title() { return t('Edit PDF text'); }, get text() { return t('Changed text covers the old line with an editable copy. The old text stays in the file until you use Redact.'); } },
  { get title() { return t('Page tools and drawings'); }, get text() { return t('Rotating, removing or reordering pages first flattens editable drawings and text boxes into the pages (PDFBrick asks). Undo brings them back until you close the file.'); } },
  { get title() { return t('5G core captures (SBI)'); }, get text() { return t('Only unencrypted HTTP/2 can be read; SBI over TLS shows as TCP. A connection whose start is not in the capture shows "headers not readable" until new headers arrive.'); } },
  { get title() { return t('MOBI ebooks'); }, kinds: /^MOBI/, get text() { return t('DRM-locked books, and Kindle books packed with HUFF/CDIC, cannot be opened.'); } },
  { get title() { return t('Mail'); }, kinds: /^Mail/, get text() { return t('Messages open without scripts, links or remote pictures.'); } },
  { get title() { return t('Medical images'); }, kinds: /DICOM/, get text() { return t('For looking at, not for diagnosis.'); } },
];

export const limitsFor = (kind: string) => LIMITS.filter(l => l.kinds?.test(kind));

export function openLimits() {
  document.querySelector('.limits-wrap')?.remove();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap limits-wrap';
  wrap.innerHTML = `<div class="dialog lessons" role="dialog" aria-modal="true" aria-labelledby="lm-h">
    <div class="lessons-head"><h2 id="lm-h">${esc(t('Known limits'))}</h2><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <p class="hint">${esc(t('What this version does not do yet. A file\'s passport (Inspect ▸ Imports) shows the ones for that kind of file.'))}</p>
    <ul class="lesson-list">${[...(onLinux() ? [LINUX] : []), ...LIMITS].map(l => `<li><div><h3>${esc(l.title)}</h3><p>${esc(l.text)}</p></div></li>`).join('')}</ul>
    <div class="news-foot"><button class="lnk" data-report>${esc(t('Report a problem'))}</button></div>
  </div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  wrap.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    if (el.closest('[data-report]')) { close(); void import('./report').then(m => m.reportProblem()); }
  });
  wrap.querySelector<HTMLElement>('[data-x]')?.focus();
}
