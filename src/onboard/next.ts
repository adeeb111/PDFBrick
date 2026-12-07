// "What next?": after a file opens, a quiet strip under the toolbar with the three or four things people most often do
// with that kind of file: a scan gets OCR and Paper to Data, a PDF gets Edit, Redact and Compress, a drawing gets a
// picture in a look. It names actions, not features, and goes away when closed (for that file) or turned off.
import { esc } from '../app/dom';
import { state, controller, renderer, refresh } from '../app/state';
import { drawings } from '../draw/store';
import { t } from '../i18n/i18n';

type Kind = 'scan' | 'pdf' | 'drawing' | 'write';
/** `keep`: the strip stays after the step, for finishing touches done one after another. */
interface Step { label: string; hint: string; run: (anchor: HTMLElement) => Promise<unknown> | unknown; keep?: boolean; /** the workspace it goes to, left out when already there */ to?: 'edit' | 'draw' | 'inspect' }

// a strip closed for a file stays closed for that file next time too (kept by file name, the last 200)
const CLOSED = 'pdfbrick.next.closed';
const closedNames = (): string[] => { try { const v = JSON.parse(localStorage.getItem(CLOSED) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const nameOf = (id: string) => { try { return controller.get(id).name; } catch { return id; } };
const closed = {
  has: (id: string) => closedNames().includes(nameOf(id)) || closedNames().includes(id),
  add: (id: string) => { const n = nameOf(id); try { localStorage.setItem(CLOSED, JSON.stringify([...closedNames().filter(x => x !== n), n].slice(-200))); } catch { /* this session only */ } },
};
const kinds = new Map<string, Kind>();
const isOff = () => state.prefs.suggestions === 'off';

const tool = (id: string) => async () => (await import('../app/actions')).runTool(id);
const ws = (w: 'edit' | 'draw' | 'inspect') => () => { state.workspace = w; refresh('chrome', 'workspace', 'doc'); };

/** Send to…: the same menu every view has, for the file as a whole. */
const sendStep = (): Step => ({ keep: true, label: t('Send to…'), hint: t('Check it, try its numbers, collect its values, present it'), run: async a => { if (state.activeDoc) (await import('../app/sendto')).sendTo(a, { kind: 'file', docId: state.activeDoc }); } });

/** The steps, read when the strip is shown so they are in the chosen language. */
const STEPS = (): Record<Kind, Step[]> => ({
  scan: [
    { label: t('Make it searchable'), hint: t('Read the text on the pages (OCR), so you can search and copy it'), run: tool('ocr') },
    { label: t('Turn into a sheet'), hint: t('Paper to Data: receipts, statements and printed tables into a workbook'), run: tool('paper-to-data') },
    { label: t('Clean up the scan'), hint: t('Straighten pages and remove shadows'), run: tool('clean-scans') },
    { label: t('Make it smaller'), hint: t('Compress the PDF'), run: tool('compress') },
  ],
  pdf: [
    { label: t('Edit or sign'), hint: t('Change text, add text, pictures and a signature'), run: ws('edit'), to: 'edit' },
    { label: t('Mark it'), hint: t('Confidential, Internal only, Draft and more, across every page'), keep: true, run: async a => (await import('../office/finish')).addMark(a) },
    { label: t('Black out text'), hint: t('Redact: text under the marks is removed for real, and checked'), run: tool('redact') },
    { label: t('Make it smaller'), hint: t('Compress the PDF'), run: tool('compress') },
    { label: t('See what it hides'), hint: t('PDF Detective: scripts, hidden text, signatures'), run: ws('inspect'), to: 'inspect' },
    sendStep(),
  ],
  drawing: [
    { label: t('Save as a picture'), hint: t('PNG or SVG, or in a hand-drawn look'), run: async () => {
      const id = state.activeDoc!, { PDFDocument } = await import('pdf-lib');
      const size = (await PDFDocument.load(controller.current(id).bytes, { updateMetadata: false })).getPage(Math.min(state.currentPage, controller.current(id).pageCount - 1)).getSize();
      const { openLooks } = await import('../draw/look-dialog');
      openLooks(drawings.page(id, state.currentPage), size.width, size.height, (controller.list().find(d => d.id === id)?.name ?? 'drawing').replace(/\.pdf$/i, ''));
    } },
    { label: t('Add a logo'), hint: t('Your logo in the top corner of page 1; remembered for next time'), keep: true, run: async a => (await import('../office/finish')).addLogo(a) },
    { label: t('Mark it'), hint: t('Confidential, Internal only, Draft and more, across every page'), keep: true, run: async a => (await import('../office/finish')).addMark(a) },
    { label: t('Present it'), hint: t('Full screen, page by page'), run: async () => (await import('../workspaces/present')).present({ docId: state.activeDoc!, page: state.currentPage, notes: false }) },
    { label: t('Compare with another version'), hint: t('Compare files: what boxes and links changed'), run: async () => (await import('../workspaces/inspect')).openTab('files') },
    sendStep(),
  ],
  write: [
    { label: t('Add a logo'), hint: t('Your logo in the top corner of page 1; remembered for next time'), keep: true, run: async a => (await import('../office/finish')).addLogo(a) },
    { label: t('Add a drawing'), hint: t('One of your saved drawings (Draw › Bricks): a diagram, a signature block, a letterhead'), keep: true, run: async a => (await import('../office/finish')).addDrawing(a) },
    { label: t('Mark it'), hint: t('Confidential, Internal only, Draft and more, across every page'), keep: true, run: async a => (await import('../office/finish')).addMark(a) },
    { label: t('Page colour'), hint: t('A soft colour on every page; Print can leave it out'), keep: true, run: async a => (await import('../office/finish')).addPageColor(a) },
    { label: t('Lock with a password'), hint: t('Protect: a password to open it, and whether printing and copying are allowed'), run: tool('protect') },
    { label: t('Print'), hint: t('Ctrl+P'), keep: true, run: async () => (await import('../app/print')).printActive() },
    { label: t('Save as Word or PDF'), hint: t('Save as… keeps it editable as a .docx, or makes a PDF'), run: async a => {
      /* a choice of format, never a PDF straight away (OFFICE-3): Write's own Save as menu, else the formats menu */
      const own = [...document.querySelectorAll<HTMLElement>('[data-pop="saveas"]')].find(b => b.offsetParent);
      if (own) own.click(); else (await import('../workspaces/home')).saveAsMenu(a);
    } },
    sendStep(),
  ],
});

const hasImage = (b: Uint8Array) => { const s = new TextDecoder('latin1').decode(b); return /\/Subtype\s*\/Image/.test(s); };

async function kindOf(id: string): Promise<Kind> {
  const k = kinds.get(id); if (k) return k;
  const pages = drawings.allPages(id), first = drawings.page(id, 0);
  let kind: Kind = 'pdf';
  if (first.frames.some(f => f.flow)) kind = 'write';
  else if ([...pages.values()].some(p => p.boxes.length || p.links.length)) kind = 'drawing';
  else {
    // a page with no text of its own at all (just a picture of one) is a scan; a cover, poster or certificate with a short
    // real title and a logo is not
    // the renderer may not have this file yet (just opened): load it first, or every new file looks like a scan
    // (the first three pages are looked at, whatever the length: a long scan is still a scan)
    try {
      const rev = controller.current(id); await renderer.sync(id, rev.id, rev.bytes);
      const look = Math.min(3, rev.pageCount);
      let bare = 0; for (let i = 0; i < look; i++) if (!(await renderer.pageText(id, i)).trim().length) bare++;
      // a scan is a picture of a page: no picture at all (a new blank drawing or document) is not a scan. Images are
      // streams, and a stream's dictionary is never inside a compressed object stream, so this finds every one
      if (look && bare === look && hasImage(rev.bytes)) kind = 'scan';
    } catch { /* keep pdf */ }
  }
  kinds.set(id, kind);
  return kind;
}

/** The steps that did not fit, as a menu under More… (arrows, Enter, Esc). */
function moreMenu(anchor: HTMLElement, items: { i: number; label: string; hint: string }[], run: (i: number) => void) {
  document.querySelector('.nbmore')?.remove();
  const m = document.createElement('div');
  m.className = 'menu nbmore'; m.setAttribute('role', 'menu');
  m.innerHTML = items.map(x => `<button role="menuitem" data-i="${x.i}"><b>${esc(x.label)}</b><span>${esc(x.hint)}</span></button>`).join('');
  document.body.append(m);
  const r = anchor.getBoundingClientRect();
  m.style.position = 'fixed'; m.style.top = `${r.bottom + 4}px`; m.style.left = `${Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8))}px`;
  anchor.setAttribute('aria-expanded', 'true');
  const done = (back: boolean) => { m.remove(); anchor.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', away, true); if (back) anchor.focus(); };
  const away = (e: Event) => { if (!m.contains(e.target as Node) && e.target !== anchor) done(false); };
  document.addEventListener('pointerdown', away, true);
  m.addEventListener('keydown', e => {
    const b = [...m.querySelectorAll<HTMLButtonElement>('button')], k = b.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); done(true); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); b[(k + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus(); }
  });
  m.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]'); if (b) { done(false); run(Number(b.dataset.i)); } });
  m.querySelector<HTMLButtonElement>('button')?.focus();
}

export async function renderNext(slot: HTMLElement) {
  const id = state.activeDoc;
  const show = id && !isOff() && !closed.has(id) && (state.workspace === 'home' || state.workspace === 'edit' || state.workspace === 'draw');
  if (!show) { slot.innerHTML = ''; return; }
  const kind = await kindOf(id!);
  if (state.activeDoc !== id) return;
  /* a step that only goes to the workspace already shown (Edit or sign, in Edit) would do nothing */
  const steps = STEPS()[kind].filter(s => s.to !== state.workspace);
  /* four steps and Send to… in sight; the rest under More… (fewer choices read faster) */
  const send = steps.findIndex(s => s.label === t('Send to…'));
  const rest = steps.map((_, i) => i).filter(i => i !== send);
  const shown = [...rest.slice(0, 4), ...(send >= 0 ? [send] : [])], more = rest.slice(4);
  const name = controller.list().find(d => d.id === id)?.name ?? '';
  const b = `<b>${esc(name)}</b>`;
  slot.innerHTML = `<div class="nextbar" role="region" aria-label="${esc(t('Next steps'))}"><span class="nb-lead">${esc(kind === 'scan' ? t('This looks like a scan. {name}') : t('Next with {name}')).replace('{name}', b)}</span>
    ${shown.map(i => `<button class="nb-step press" data-step="${i}" title="${esc(steps[i].hint)}">${esc(steps[i].label)}</button>`).join('')}${more.length ? `<button class="nb-step press" data-more aria-haspopup="menu" aria-expanded="false">${esc(t('More…'))}</button>` : ''}
    <div class="spacer"></div><button class="lnk nb-off" data-off>${esc(t('Turn off'))}</button><button class="iconbtn nb-x" data-x aria-label="${esc(t('Close these suggestions'))}"><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
  slot.onclick = e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-x]')) { closed.add(id!); slot.innerHTML = ''; return; }
    if (el.closest('[data-off]')) {
      slot.innerHTML = '';
      void import('../ui/settings').then(m => { state.prefs = { ...state.prefs, suggestions: 'off' }; m.savePrefs(state.prefs); });
      void import('../app/dom').then(d => d.toast(t('Suggestions are off. Settings ▸ Opening and saving turns them back on.')));
      return;
    }
    const mb = el.closest<HTMLElement>('[data-more]');
    if (mb) { moreMenu(mb, more.map(i => ({ i, label: steps[i].label, hint: steps[i].hint })), i => { const st = steps[i]; if (!st.keep) { closed.add(id!); slot.innerHTML = ''; } void st.run(mb); }); return; }
    const i = el.closest<HTMLElement>('[data-step]')?.dataset.step;
    if (i !== undefined) {
      const st = steps[Number(i)], b = el.closest<HTMLElement>('[data-step]')!;
      if (!st.keep) { closed.add(id!); slot.innerHTML = ''; }
      void st.run(b);
    }
  };
}


/** The same strip for a workbook (Sheets is its own window): Live, Chart and Used in are what join it to the pages. */
export function mountWorkbookNext(slot: HTMLElement, bookId: string, name: string, act: (c: 'live' | 'chart' | 'usedin') => void) {
  if (isOff() || closed.has(bookId)) { slot.innerHTML = ''; return; }
  const steps: { c: 'live' | 'chart' | 'usedin'; label: string; hint: string }[] = [
    { c: 'live', label: t('Put a value on a page'), hint: t('Live: the chosen cell, saved as a brick for Draw; it updates when the workbook changes') },
    { c: 'chart', label: t('Chart the selection'), hint: t('Select cells with their headings first') },
    { c: 'usedin', label: t('Where it is used'), hint: t('Every page that shows a value or chart from this workbook') },
  ];
  slot.innerHTML = `<div class="nextbar" role="region" aria-label="${esc(t('Next steps'))}"><span class="nb-lead">${esc(t('Next with {name}')).replace('{name}', `<b>${esc(name)}</b>`)}</span>
    ${steps.map(s => `<button class="nb-step press" data-wstep="${s.c}" title="${esc(s.hint)}">${esc(s.label)}</button>`).join('')}
    <div class="spacer"></div><button class="iconbtn nb-x" data-x aria-label="${esc(t('Close these suggestions'))}"><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
  slot.onclick = e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-x]')) { closed.add(bookId); slot.innerHTML = ''; return; }
    const c = el.closest<HTMLElement>('[data-wstep]')?.dataset.wstep as 'live' | 'chart' | 'usedin' | undefined;
    if (c) act(c);
  };
}
