// "What next?": the three or four things people most often do with a kind of file (a scan gets OCR and Paper to Data,
// a PDF gets Edit, Redact and Compress, a drawing gets a picture in a look), offered in Suggestions when asked for.
import { esc } from '../core/esc';
import { state, controller, renderer, refresh } from '../app/state';
import { drawings } from '../draw/store';
import { t } from '../i18n/i18n';
import type { PDFPage } from 'pdf-lib';
import { visibleBox } from '../core/page-size';
import { registerSuggestions, openSuggestions, type Suggestion } from './suggest';
import { may, type What } from '../core/rights';

/** A page's size as it is shown, which is the space a drawing is in (draw/pdf.ts): the crop box, turned with the page. */
export function shownSize(pg: PDFPage) {
  const { width, height } = visibleBox(pg), turned = ((pg.getRotation().angle % 360) + 360) % 180 === 90;
  return turned ? { width: height, height: width } : { width, height };
}

type Kind = 'scan' | 'pdf' | 'drawing' | 'write';
/** `keep`: the strip stays after the step, for finishing touches done one after another. */
interface Step { label: string; hint: string; run: (anchor: HTMLElement) => Promise<unknown> | unknown; keep?: boolean; /** the workspace it goes to, left out when already there */ to?: 'edit' | 'draw' | 'inspect'; /** what the file's rights must allow: editing when not said, nothing ('look') for a step that only looks at the file or takes it along */ needs?: What | 'look' }

/** Whether a file is a scan, for the version of it that was looked at. */
const scans = new Map<string, { rev: string; scan: boolean }>();
const isOff = () => state.prefs.suggestions === 'off';

const tool = (id: string) => async () => (await import('../app/actions')).runTool(id);
const ws = (w: 'edit' | 'draw' | 'inspect') => () => { state.workspace = w; refresh('chrome', 'workspace', 'doc'); };

/** Send to…: the same menu every view has, for the file as a whole. */
const sendStep = (): Step => ({ needs: 'look', keep: true, label: t('Send to…'), hint: t('Check it, try its numbers, collect its values, present it'), run: async a => { if (state.activeDoc) (await import('../app/sendto')).sendTo(a, { kind: 'file', docId: state.activeDoc }); } });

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
    { label: t('See what it hides'), hint: t('PDF Detective: scripts, hidden text, signatures'), run: ws('inspect'), to: 'inspect', needs: 'look' },
    sendStep(),
  ],
  drawing: [
    { label: t('Save as a picture'), hint: t('PNG or SVG, or in a hand-drawn look'), needs: 'copy', run: async () => {
      const id = state.activeDoc!, { PDFDocument } = await import('pdf-lib');
      const size = shownSize((await PDFDocument.load(controller.current(id).bytes, { updateMetadata: false })).getPage(Math.min(state.currentPage, controller.current(id).pageCount - 1)));
      const { openLooks } = await import('../draw/look-dialog');
      openLooks(drawings.page(id, state.currentPage), size.width, size.height, (controller.list().find(d => d.id === id)?.name ?? 'drawing').replace(/\.pdf$/i, ''));
    } },
    { label: t('Add a logo'), hint: t('Your logo in the top corner of page 1; remembered for next time'), keep: true, run: async a => (await import('../office/finish')).addLogo(a) },
    { label: t('Mark it'), hint: t('Confidential, Internal only, Draft and more, across every page'), keep: true, run: async a => (await import('../office/finish')).addMark(a) },
    { label: t('Present it'), hint: t('Full screen, page by page'), needs: 'look', run: async () => (await import('../workspaces/present')).present({ docId: state.activeDoc!, page: state.currentPage, notes: false }) },
    { label: t('Compare with another version'), hint: t('Compare files: what boxes and links changed'), needs: 'look', run: async () => (await import('../workspaces/inspect')).openTab('files') },
    sendStep(),
  ],
  write: [
    { label: t('Add a logo'), hint: t('Your logo in the top corner of page 1; remembered for next time'), keep: true, run: async a => (await import('../office/finish')).addLogo(a) },
    { label: t('Add a drawing'), hint: t('One of your saved drawings (Draw › Your drawings): a logo, a banner, a diagram'), keep: true, run: async a => (await import('../office/finish')).addDrawing(a) },
    { label: t('Mark it'), hint: t('Confidential, Internal only, Draft and more, across every page'), keep: true, run: async a => (await import('../office/finish')).addMark(a) },
    { label: t('Page colour'), hint: t('A soft colour on every page; Print can leave it out'), keep: true, run: async a => (await import('../office/finish')).addPageColor(a) },
    { label: t('Lock with a password'), hint: t('Protect: a password to open it, and whether printing and copying are allowed'), run: tool('protect') },
    { label: t('Print'), hint: t('Ctrl+P'), needs: 'print', keep: true, run: async () => (await import('../app/print')).printActive() },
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
  const pages = drawings.allPages(id), first = drawings.page(id, 0);
  if (first.frames.some(f => f.flow)) return 'write';
  if ([...pages.values()].some(p => p.boxes.length || p.links.length)) return 'drawing';
  const at = String(controller.current(id).id), was = scans.get(id);
  if (was?.rev === at) return was.scan ? 'scan' : 'pdf';
  let scan = false;
  {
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
      if (look && bare === look && hasImage(rev.bytes)) scan = true;
    } catch { /* keep pdf */ }
  }
  scans.set(id, { rev: at, scan });
  return scan ? 'scan' : 'pdf';
}

/* The usual next steps for this kind of file, as the "For this file" part of Suggestions (onboard/suggest.ts). The
   strip that used to show them by itself under the toolbar is gone: they wait in the list until asked for. */
const NEXT = '<path d="M5 12h14M13 6l6 6-6 6"/>';
registerSuggestions(async m => {
  if (!m.docId || !(m.workspace === 'home' || m.workspace === 'edit' || m.workspace === 'draw')) return [];
  if (m.dot) return [];
  const kind = await kindOf(m.docId);
  /* (a file that may not be edited is looked at and sent, not changed) */
  const steps = STEPS()[kind].filter(s => s.needs === 'look' || may(m.docId!, s.needs ?? 'edit'));
  return steps.filter(s => s.to !== m.workspace).map((s, i): Suggestion => ({ id: `next:${kind}:${i}`, group: 'file', label: s.label, hint: s.hint, icon: NEXT, run: a => s.run(a) }));
});

/** The old strip's slot is left empty (kept so a layout that reserves it does not jump). */
export async function renderNext(slot: HTMLElement) { slot.innerHTML = ''; }

/** A workbook's own Suggestions button (Sheets is its own window): Live, Chart and Used in are what join it to the
 *  pages. */
export function mountWorkbookNext(slot: HTMLElement, bookId: string, name: string, act: (c: 'live' | 'chart' | 'usedin') => void) {
  if (isOff()) { slot.innerHTML = ''; return; }
  void bookId; void name;
  const steps: Suggestion[] = ([
    { c: 'live', label: t('Put a value on a page'), hint: t('Live: the chosen cell, saved as a brick for Draw; it updates when the workbook changes') },
    { c: 'chart', label: t('Chart the selection'), hint: t('Select cells with their headings first') },
    { c: 'usedin', label: t('Where it is used'), hint: t('Every page that shows a value or chart from this workbook') },
  ] as const).map(s => ({ id: `wb:${s.c}`, group: 'file' as const, label: s.label, hint: s.hint, icon: NEXT, run: () => act(s.c) }));
  slot.innerHTML = `<button class="suggestbtn press" aria-haspopup="menu" aria-expanded="false">${BULB}<span>${esc(t('Suggestions'))}</span></button>`;
  slot.querySelector<HTMLElement>('.suggestbtn')!.onclick = e => void openSuggestions(e.currentTarget as HTMLElement, steps);
}
const BULB = '<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>';
