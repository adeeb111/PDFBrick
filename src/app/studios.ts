// One place that lists the studios and the reading tools, so the larger features are found from the start screen and
// not only from inside a document. Each line says what it is for in a few words.
import { onLinux } from '../core/system';
import { askOn } from '../ai/switch';
import { row } from '../ui/rows';
import { esc } from './dom';
import { t } from '../i18n/i18n';

interface Entry { icon: string; label: string; what: string; needsFile?: boolean; go: () => Promise<unknown> }

const ENTRIES: Entry[] = [
  { icon: 'chat', label: 'Ask PDFBrick', what: 'Ask about your files, or say what to do', go: async () => (await import('../agent/chat-ui')).openChat() },
  { icon: 'print', label: 'Print Studio', what: 'Booklets, posters, labels, photos', needsFile: true, go: async () => (await import('./print')).printActive() },
  { icon: 'form', label: 'Form Studio', what: 'Fillable forms with totals and checks', needsFile: true, go: async () => (await import('./actions')).runTool('form-studio') },
  { icon: 'scan', label: 'Scan Studio', what: 'Scanner, phone or pictures', go: async () => (await import('../phone/scan')).openScanStudio() },
  { icon: 'camera', label: 'Screenshot Studio', what: 'Capture, mark up, make a how-to', go: async () => (await import('./actions')).runTool('screenshots') },
  { icon: 'flow', label: 'Workflow Studio', what: 'Same steps on many files', go: async () => (await import('../workflow/studio')).openStudio() },
  { icon: 'book', label: 'Library', what: 'Your books and how far you got', go: async () => (await import('../reader/shelf')).showLibrary() },
  { icon: 'cards', label: 'Study cards', what: 'A few cards each day', go: async () => (await import('../reader/study')).review() },
  { icon: 'quote', label: 'Collected passages', what: 'For a Research Board', go: async () => (await import('../reader/board')).showClips() },
];

export function openStudios() {
  if (document.querySelector('.studiosdlg')) return;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog studiosdlg" role="dialog" aria-modal="true" aria-label="${esc(t('Studios'))}"><h2>${esc(t('Studios'))}</h2>
    <ul class="stlist">${ENTRIES.map((e, i) => e.icon === 'chat' && !askOn() ? '' : `<li><button class="stitem press" data-i="${i}">${row(e.icon, t(e.label), e.icon === 'scan' && onLinux() ? t('Phone or pictures') : t(e.what))}</button></li>`).join('')}</ul>
    <div class="row"><span class="grow"></span><button class="secondary press" data-x>${esc(t('Close'))}</button></div></div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); removeEventListener('keydown', keys, true); };
  const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  addEventListener('keydown', keys, true);
  wrap.addEventListener('click', async e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    const b = el.closest<HTMLElement>('[data-i]'); if (!b) return;
    const entry = ENTRIES[Number(b.dataset.i)];
    close();
    if (entry.needsFile) {
      const { state } = await import('./state');
      if (!state.activeDoc) {
        await (await import('./actions')).openFiles();
        if (!state.activeDoc) return;
      }
    }
    await entry.go();
  });
  wrap.querySelector<HTMLButtonElement>('.stitem')?.focus();
}
