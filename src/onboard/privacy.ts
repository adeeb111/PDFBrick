// The privacy policy inside the app, so it can be read offline and from PDFBrick Web. The same words as
// site/privacy.html: change both together.
import { onLinux } from '../core/system';
import { lead } from '../ui/rows';
import { esc } from '../core/esc';
import { t } from '../i18n/i18n';

/** Each row: its icon, its title and its paragraphs (the site's list of what is kept is one paragraph a line). */
const ROWS = (): [icon: string, title: string, text: string[]][] => [
  ['shield', t('Your files never leave your device'), [t('The Windows app and PDFBrick Web do all their work on your computer or phone. Nothing you open, edit or convert is uploaded, by any tool. Only what you choose to send leaves: text for the Assistant, or a file you send to another device, both described below.')]],
  ['noperson', t('Your work stays local'), [
    t('No sign-in or document uploads. The Windows app and browser document editor have no analytics beacon.'),
    t('The app checks for updates only when you press Check for updates: it asks GitHub once which version is the newest. GitHub sees your internet address and the kind of system you use, as any website does. Nothing else about you or your files is sent. PDFBrick Web loads its newest files when you are online, like any web page.'),
  ]],
  ['save', t('What PDFBrick keeps on your device'), [
    t('Settings and recent files'),
    t('Workspaces: every version you add, in the folder you choose or in this browser'),
    t('Reading library, study cards, collected passages'),
    t('Research sources, findings and the PDFs you add to them'),
    t('Words of folders you choose to search'),
    t('A recovery copy of unsaved work, removed when you save or close'),
    t('Earlier versions of files you save over, 2 GB at most (in the app, not in PDFBrick Web)'),
    t('Files on the Shelf and your corrections in Your files'),
    t('Settings › Privacy and data lists them with Clear buttons. A workspace is removed in the Workspaces window.'),
  ]],
  ['export', t('What leaves, only when you choose'), [
    t('Phone to PC: files go straight from the phone to your PC, encrypted. A small service on Cloudflare introduces the two. It sees their internet addresses, but never a file or its name.'),
    t('Protect for people: a document stays on your device. The rights server you type gets its title, its key and the names of the people, and the name of this computer when someone opens it. It is your own server or that of the person who sent you the file.'),
    t("Print counter: a customer's file goes straight from their phone to the shop's PC the same way. PDFBrick deletes it there within 10 minutes of printing, or after 3 hours if it is not paid for."),
    t('Report a problem opens a public GitHub issue that you read and submit yourself. Error details are added only if you tick them.'),
    t('Donate opens PayPal. Source code opens GitHub. Those sites have their own privacy policies.'),
    t('Find papers (Research) asks Crossref and OpenAlex, the open indexes of published research, only when you press Search or Fill in from DOI. It sends the words you typed or the DOI, nothing else: no file, no account, no name.'),
    t("The Assistant works only with an AI service you set up yourself. It sends your questions and the text they need. A window shows you text from your files first, and you press Send, unless you turn that off in Settings. With a model on your own PC nothing leaves it. Your key for the service is kept in Windows Credential Manager, or on Linux in your desktop's password store; where there is none, only until PDFBrick closes. What the service does with the text is covered by its own privacy policy."),
    t("You can also connect an AI app on your PC to PDFBrick's tools (pdfbrick mcp). That app then sees the results it asks for, and may send them to its own service."),
    t('Word, PowerPoint and web page to PDF use the Microsoft Office or LibreOffice on your PC, when there is one. PDFBrick removes links to outside files before handing the file over and asks Office not to update links, but what those programs do is outside its control. On Linux only LibreOffice is used, held so that it reaches neither the network nor your other files.'),
  ]],
  ['web', t('This website'), [
    t('It is plain files hosted on GitHub Pages. GitHub, as the host, sees the address your browser connects from, as every web host does. Public pages also load Cloudflare Web Analytics to count visits and page views and measure page performance. Cloudflare receives browser requests for this service; we use its aggregate reports to improve the website.'),
    t('Cloudflare describes Web Analytics as cookie-free and says it does not track individuals across websites. This beacon is not included in PDFBrick Web or the Windows app and does not receive documents you open in the editor.'),
  ]],
  ['chat', t('Changes and questions'), [t('If this ever changes, this page changes first, with the date below. Ask anything through Report a problem on the home page, or remove a report you filed by asking there too.')]],
];

/** The date the policy was last changed: the same as site/privacy.html's. */
const updated = () => t('Updated 28 December 2026.');

const rowOf = ([icon, title, text]: [string, string, string[]]) =>
  `${lead(icon)}<span class="rt"><b>${esc(title)}</b>${text.map(p => `<span>${esc(p)}</span>`).join('')}</span>`;

export function showPrivacy() {
  if (document.querySelector('.privacydlg')) return;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog privacydlg" role="dialog" aria-modal="true" aria-label="${t('Privacy')}"><h2>${t('Privacy')}</h2>
    <p class="hint">${t('Your files stay on your device. The public website uses cookie-free Cloudflare Web Analytics. The document editor and Windows app do not load this analytics beacon.')}</p>
    ${onLinux() ? `<p class="hint">${esc(t('This is the Linux app: what is said below of the Windows app is true of it too.'))}</p>` : ''}
    <ul class="prlist">${ROWS().map(r => `<li>${rowOf(r)}</li>`).join('')}</ul>
    <p class="hint prdate">${esc(updated())}</p>
    <div class="row"><span class="grow"></span><button class="primary press" data-x>${t('Close')}</button></div></div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); removeEventListener('keydown', keys, true); };
  const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  addEventListener('keydown', keys, true);
  wrap.addEventListener('click', e => { const el = e.target as HTMLElement; if (el === wrap || el.closest('[data-x]')) close(); });
  wrap.querySelector<HTMLButtonElement>('[data-x]')?.focus();
}
