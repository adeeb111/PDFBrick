// One place that lists the studios and the reading tools, so the larger features are found from the start screen and
// not only from inside a document. Each line says what it is for in a few words.
import { esc } from './dom';

interface Entry { label: string; what: string; needsFile?: boolean; go: () => Promise<unknown> }

const ENTRIES: Entry[] = [
  { label: 'Print Studio', what: 'Preview, check and print: booklets, posters, labels, photos, ink estimate', needsFile: true, go: async () => (await import('./print')).printActive() },
  { label: 'Form Studio', what: 'Make a fillable form with totals, checks and fields that show when needed', needsFile: true, go: async () => (await import('./actions')).runTool('form-studio') },
  { label: 'Scan Studio', what: 'Scan paper from a scanner, a phone or pictures, straightened and readable', go: async () => (await import('../phone/scan')).openScanStudio() },
  { label: 'Screenshot Studio', what: 'Capture the screen, mark it up, black out what is private, make a how-to', go: async () => (await import('./actions')).runTool('screenshots') },
  { label: 'Workflow Studio', what: 'Run the same steps on many files', go: async () => (await import('../workflow/studio')).openStudio() },
  { label: 'Library', what: 'Every book you have read, where you stopped and how far you got', go: async () => (await import('../reader/shelf')).showLibrary() },
  { label: 'Study cards', what: 'Review the cards made while reading, a few each day', go: async () => (await import('../reader/study')).review() },
  { label: 'Collected passages', what: 'Passages gathered from any number of books, ready for a Research Board', go: async () => (await import('../reader/board')).showClips() },
];

export function openStudios() {
  if (document.querySelector('.studiosdlg')) return;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog studiosdlg" role="dialog" aria-modal="true" aria-label="Studios"><h2>Studios</h2>
    <ul class="stlist">${ENTRIES.map((e, i) => `<li><button class="stitem press" data-i="${i}"><b>${esc(e.label)}</b><span>${esc(e.what)}${e.needsFile ? '. Opens a file first.' : ''}</span></button></li>`).join('')}</ul>
    <div class="row"><span class="grow"></span><button class="secondary press" data-x>Close</button></div></div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); removeEventListener('keydown', keys, true); };
  const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  addEventListener('keydown', keys, true);
  wrap.addEventListener('click', async e => {
    const t = e.target as HTMLElement;
    if (t === wrap || t.closest('[data-x]')) { close(); return; }
    const b = t.closest<HTMLElement>('[data-i]'); if (!b) return;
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
