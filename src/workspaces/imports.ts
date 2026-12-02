// Inspect ▸ Imports: the File Passport of every file opened from another format this session. What it was, what
// PDFBrick made of it, what came in, and what was left out or cut short: the import report that toasts cannot be.
import { esc, toast, download } from '../app/dom';
import { passports, passportText, sizeText, type Passport } from '../formats/passport';
import { limitsFor } from '../onboard/limits';
import { t, currentLang } from '../i18n/i18n';

let host: HTMLElement | null = null;
const shas = new Map<string, string>();

export function mountImports(el: HTMLElement) {
  host = el;
  draw();
  el.onclick = async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    const p = passports().find(x => x.id === b.closest<HTMLElement>('[data-pid]')?.dataset.pid); if (!p) return;
    if (b.dataset.a === 'copy') { try { await navigator.clipboard.writeText(passportText(p, shas.get(p.id), limitsFor(p.kind).map(l => `${l.title}: ${l.text}`))); toast(t('Report copied. Paste it into a ticket or a mail.')); } catch { toast(t('Copying is not allowed here. Use Save report.'), 'bad'); } }
    if (b.dataset.a === 'save') download(`${p.file} - import report.txt`, new TextEncoder().encode(passportText(p, shas.get(p.id), limitsFor(p.kind).map(l => `${l.title}: ${l.text}`))), 'text/plain');
    if (b.dataset.a === 'sha' && p.bytes) { const { sha } = await import('../inspect/hash'); shas.set(p.id, await sha('SHA-256', p.bytes)); draw(); }
  };
  document.addEventListener('pdfbrick-passport', onNew);
}
const onNew = () => { if (host?.isConnected) draw(); else document.removeEventListener('pdfbrick-passport', onNew); };

function card(p: Passport) {
  const list = (h: string, xs: string[], cls = '') => (xs.length ? `<div class="pp-list ${cls}"><h4>${esc(h)}</h4><ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '');
  const sha = shas.get(p.id);
  return `<article class="pp" data-pid="${p.id}">
    <header><div><h3>${esc(p.file)}</h3><p>${esc(p.kind)} · ${sizeText(p.size)} · ${new Date(p.at).toLocaleTimeString(currentLang(), { hour: '2-digit', minute: '2-digit' })}</p></div>
      <span class="pp-state ${p.failed ? 'bad' : p.left.length ? 'part' : 'ok'}">${p.failed ? t('Not opened') : p.left.length ? t('Opened, some left out') : t('Opened in full')}</span></header>
    <table class="vw-info">
      ${p.failed ? `<tr><th>${t('Why not')}</th><td>${esc(p.failed)}</td></tr>` : `<tr><th>${t('Opened as')}</th><td>${esc(p.into)}</td></tr><tr><th>${t('Original')}</th><td>${t('Not changed: what you save is a new file')}</td></tr>`}
      ${p.facts.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}
      ${sha ? `<tr><th>SHA-256</th><td class="mono">${sha}</td></tr>` : ''}
    </table>
    ${list(t('Came in'), p.imported)}${list(t('Left out or cut short'), p.left, 'warn')}${list(t('Notes'), p.notes)}${list(t('Known limits for this kind of file'), limitsFor(p.kind).map(l => `${l.title}: ${l.text}`))}
    <div class="row pp-act">${p.bytes && !sha ? `<button class="secondary press" data-a="sha">${t('Fingerprint')}</button>` : ''}<button class="secondary press" data-a="save">${t('Save report')}</button><button class="primary press" data-a="copy">${t('Copy report')}</button></div>
  </article>`;
}

function draw() {
  if (!host) return;
  const all = passports();
  host.innerHTML = all.length
    ? `<div class="pp-wrap"><p class="hint">${t('Every file opened from another format this session, newest first: what it was, what came in, and what was left out. Copy a report into a ticket or a mail.')}</p>${all.map(card).join('')}</div>`
    : `<div class="empty"><h2>${t('No imports yet')}</h2><p class="hint">${t('Open a Word, Excel or PowerPoint file, a bank statement, a notebook, a CAD drawing or any other file from another program. Its passport shows here: what came in, and what was left out.')}</p></div>`;
}
