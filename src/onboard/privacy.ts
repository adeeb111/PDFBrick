// The privacy policy inside the app, so it can be read offline and from PDFBrick Web. The same words as
// site/privacy.html: change both together.
import { row } from '../ui/rows';
import { t } from '../i18n/i18n';

const ROWS = (): [icon: string, title: string, text: string][] => [
  ['shield', t('Your files never leave your device'), t('The Windows app and PDFBrick Web do all their work on your computer or phone. Nothing you open, edit or convert is uploaded, by any tool.')],
  ['noperson', t('No account, no tracking'), t('No sign-in, no cookies, no analytics, no telemetry and no automatic update checks, in the app or on the website.')],
  ['save', t('What PDFBrick keeps on your device'), t('Settings, recent files, your reading library, study cards and collected passages, the words of folders you choose to search, and a recovery copy of unsaved work (removed when you save or close). Each can be cleared in Settings › Privacy and data.')],
  ['export', t('What leaves, only when you choose'), t('Report a problem opens a public GitHub issue that you read and submit yourself; error details are added only if you tick them. Donate opens PayPal. Source code opens GitHub. Those sites have their own privacy policies.')],
  ['web', t('The website'), t('pdfbrick.com is plain files on GitHub Pages. GitHub, as the host, sees the address your browser connects from, as every web host does. PDFBrick itself receives nothing.')],
];

export function showPrivacy() {
  if (document.querySelector('.privacydlg')) return;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog privacydlg" role="dialog" aria-modal="true" aria-label="${t('Privacy')}"><h2>${t('Privacy')}</h2>
    <p class="hint">${t('Your files stay on your device. PDFBrick has no account, no servers that receive your work, and no tracking.')}</p>
    <ul class="prlist">${ROWS().map(([i, h, x]) => `<li>${row(i, h, x)}</li>`).join('')}</ul>
    <p class="hint prdate">${t('Updated 1 December 2026. If this ever changes, this page changes first.')}</p>
    <div class="row"><span class="grow"></span><button class="primary press" data-x>${t('Close')}</button></div></div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); removeEventListener('keydown', keys, true); };
  const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  addEventListener('keydown', keys, true);
  wrap.addEventListener('click', e => { const el = e.target as HTMLElement; if (el === wrap || el.closest('[data-x]')) close(); });
  wrap.querySelector<HTMLButtonElement>('[data-x]')?.focus();
}
