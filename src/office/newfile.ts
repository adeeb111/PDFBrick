// New blank files and opening Office files: documents, presentations and spreadsheets all become
// things PDFBrick can edit and save as PDF or as their Office format.
import { routeOf } from '../formats/registry';
import { row } from '../ui/rows';
import { PDFDocument } from 'pdf-lib';
import { state, controller, refresh, shownNames } from '../app/state';
import { toast, esc, replaceMenu } from '../app/dom';
import { drawings } from '../draw/store';
import { blankDocument, flowSize } from './flow';
import { regionPaper } from './paper';
import { may } from '../core/rights';
import { cleanStyles } from '../draw/model';
import type { DPage, HFSet, DNoteText, DComment, DSect, DStyle, DSource, PageFmt } from '../draw/model';
import type { ReaderId, ReaderOut } from '../formats/readers';
import { t, tn } from '../i18n/i18n';

export const isOfficeName = (n: string) => routeOf(n) === 'office';

async function openWithDrawings(name: string, pdf: Uint8Array, pages: Map<number, DPage>, ws: 'edit' | 'draw', shown?: string, slides = false, made = false): Promise<string | undefined> {
  const { openFiles, leaveFile } = await import('../app/actions');
  // the pages are laid out before the file opens, so the reading view (another file opened with it, a tab clicked)
  // shows the document rather than an empty page, and an untouched file closes without asking (WEBSPACES-1, -3)
  let bytes = pdf, built = false;
  try { bytes = await layOut(pages, pdf, 'editable', slides); built = true; } catch (e) { console.warn('[PDFBrick] layout on open', e); }
  /* exactly the document this opened, never "the last one" (review PB-01) */
  const [id] = await openFiles([{ name, bytes }]);
  const d = id ? controller.get(id) : undefined;
  if (!d) return undefined;
  /* the PDF under the pages was made here just now: the tab belongs to no PDF of the person's (in the browser, Save on a
     Word file gave a PDF) */
  leaveFile(d.id);
  /* nor is it one to read: come back to from another tab, it is there to type in */
  (await import('../app/reader')).forget(d.id);
  if (shown) shownNames.set(d.id, shown); else if (made) (await import('../app/state')).fresh.add(d.id);
  drawings.load(d.id, pages);
  if (built) drawings.markSaved(d.id);
  else { d.savedRevisionId = null; for (const i of pages.keys()) drawings.change(d.id, i, () => {}); /* marks them unsaved, so Save writes them */ }
  state.activeDoc = d.id; state.currentPage = 0; state.workspace = ws;
  refresh('chrome', 'doc', 'workspace', 'status');
  return d.id;
}

/** The PDF with the drawings and text put in, editable, as Save would write it (a flowing document over all its pages). */
/** `mode` flatten: a plain PDF with no editable copy of the pages inside (Office to PDF). `slides`: the pages are a
 *  deck's, whose speaker notes are kept with it but not drawn on the slides. */
export async function layOut(pages: Map<number, DPage>, pdf: Uint8Array, mode: 'editable' | 'flatten' = 'editable', slides = false, /** a document's paper, when it is not one Write knows */ paper?: { w: number; h: number }): Promise<Uint8Array> {
  const { flowFrame, documentOp } = await import('./flow');
  const f = flowFrame(pages.get(0));
  if (f) { const [w, h] = flowSize(f.flow); return (await documentOp(pages, mode, paper ?? { w, h })).run(pdf); }
  const { saveDrawingsOp } = await import('../draw/pdf');
  const { layoutPages } = await import('../text/layout');
  return saveDrawingsOp(pages, mode, await layoutPages(pages), [], { slides }).run(pdf);
}

/** A picture as a PNG data URL, drawn at about twice its size on the page (an empty string when it cannot be read). */
async function toPng(src: string, w: number, h: number): Promise<string> {
  try {
    const img = new Image(); img.src = src; await img.decode();
    const k = Math.min(4, 2000 / Math.max(w, h, 1)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } catch { return ''; }
}

/** Opens drawing pages (from Visio, say) as a new drawing in Draw, each page its own size. */
export async function openDrawingPages(name: string, pages: { w: number; h: number; page: DPage }[]) {
  // pictures in other formats (GIF, BMP, SVG from Visio) become PNG, the only kinds a page keeps, and every page goes
  // through the same checks as a drawing read from a file
  const { sanitizePage } = await import('../draw/model');
  for (const p of pages) {
    for (const pic of p.page.pics) if (!/^data:image\/(png|jpeg);base64,/.test(pic.src)) pic.src = await toPng(pic.src, pic.w, pic.h);
    p.page = sanitizePage(p.page);
  }
  const doc = await PDFDocument.create();
  for (const p of pages) doc.addPage([Math.max(72, Math.min(14400, p.w)), Math.max(72, Math.min(14400, p.h))]);
  await openWithDrawings(name, await doc.save(), new Map(pages.map((p, i) => [i, p.page])), 'draw');
}

/** Whether a page is of a size Write lays out on: A4 or Letter, either way up. */
export const knownPaper = (p: { w: number; h: number }) => { const s = Math.min(p.w, p.h), l = Math.max(p.w, p.h); return (Math.abs(s - 612) < 6 && Math.abs(l - 792) < 6) || (Math.abs(s - 595.28) < 6 && Math.abs(l - 841.89) < 6); };

/** A Word file's text as Write's first page, on the file's own paper and orientation (a landscape Letter page is 792
 *  wide) with its margin and page numbers: the page and the blank PDF under it. */
export async function wordPages(html: string, page: { w: number; h: number; margin: number; sides?: [number, number, number]; numbers?: boolean; hf?: HFSet; notes?: DNoteText[]; track?: boolean; comments?: DComment[] } & Sectioned) {
  const land = page.w > page.h, short = Math.min(page.w, page.h);
  const paper = Math.abs(short - 612) < 6 ? 'letter' : 'a4';
  const b = blankDocument(paper, html || undefined, land);
  setUp(b.page, paper, page.margin, land, !!page.numbers, page.hf, page.notes, page.track, page.comments, page.sides, page);
  return { page: b.page, pdf: await b.pdf, paper, land };
}
/** A Word file's sections and page numbers, kept with the document. */
type Sectioned = { lang?: string; pageStart?: number; pageFmt?: PageFmt; sects?: Record<string, DSect>; styles?: DStyle[]; sources?: DSource[]; citeStyle?: 'apa' | 'ieee' | 'mla' | 'chicago' | 'harvard' };
function setUp(page: DPage, paper: 'a4' | 'letter', margin: number | undefined, landscape: boolean, numbers: boolean, hf?: HFSet, notes?: DNoteText[], track?: boolean, comments?: DComment[], sides?: [number, number, number], more?: Sectioned) {
  if (more?.lang) page.frames[0].flow!.lang = more.lang;
  if (more?.pageStart !== undefined) page.frames[0].flow!.pageStart = more.pageStart;
  if (more?.pageFmt) page.frames[0].flow!.pageFmt = more.pageFmt;
  if (more?.sects) page.frames[0].flow!.sects = more.sects;
  if (more?.styles?.length) page.frames[0].flow!.styles = cleanStyles(more.styles);
  if (more?.sources?.length) page.frames[0].flow!.sources = more.sources;
  if (more?.citeStyle) page.frames[0].flow!.citeStyle = more.citeStyle;
  if (numbers) page.frames[0].flow!.numbers = true;
  if (hf) page.frames[0].flow!.hf = hf;
  if (notes?.length) page.frames[0].flow!.notes = notes;
  if (track) page.frames[0].flow!.track = true;
  if (comments?.length) page.frames[0].flow!.comments = comments;
  if (margin) { const f = page.frames[0]; f.flow!.margin = margin; if (sides) f.flow!.sides = sides; f.x = margin; f.y = sides?.[0] ?? margin; f.w = flowSize({ paper, landscape })[0] - margin - (sides?.[1] ?? margin); }
}

export async function newDocument(paper: 'a4' | 'letter' = regionPaper(), html?: string, name = `${t('Document')}.pdf`, margin?: number, landscape = false, numbers = false, shown?: string, hf?: HFSet, notes?: DNoteText[], track?: boolean, comments?: DComment[], sides?: [number, number, number], more?: Sectioned) {
  const b = blankDocument(paper, html, landscape);
  setUp(b.page, paper, margin, landscape, numbers, hf, notes, track, comments, sides, more);
  const id = await openWithDrawings(name, await b.pdf, new Map([[0, b.page]]), 'edit', shown, false, true);
  if (id) (await import('../app/state')).writes.add(id);
  return id;
}

export async function newPresentation(slides?: DPage[], size = { w: 960, h: 540 }, name = `${t('Presentation')}.pdf`, shown?: string) {
  const doc = await PDFDocument.create();
  const list = slides?.length ? slides : [titleSlide(size)];
  list.forEach(() => doc.addPage([size.w, size.h]));
  const id = await openWithDrawings(name, await doc.save(), new Map(list.map((p, i) => [i, p])), 'edit', shown, true, true);
  if (id) (await import('../app/state')).decks.add(id);
  if (document.body.classList.contains('mobile')) { if (slides) toast(t('Presentation opened.')); }
  else toast(slides ? t('Presentation opened.') : t('New presentation. Layout ▸ New slide adds one.'));
  return id;
}

function titleSlide(size: { w: number; h: number }): DPage {
  const id = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [], frames: [
    { id: id('TF:'), ph: 'ctrTitle', x: 80, y: size.h * 0.32, w: size.w - 160, h: 60, html: '<p data-prompt="1" data-style="title" style="font-size:44px;line-height:1;margin:0;text-align:center;color:#16181D">' + esc(t('Click to add a title')) + '</p>' },
    { id: id('TF:'), ph: 'subTitle:1', x: 120, y: size.h * 0.55, w: size.w - 240, h: 30, html: '<p data-prompt="1" style="font-size:22px;line-height:1.2;margin:0;text-align:center;color:#5B6270">' + esc(t('Subtitle')) + '</p>' },
  ] };
}

/** False when the file could not be read (said so already). */
export async function newSpreadsheet(file?: { name: string; bytes: Uint8Array }): Promise<boolean> {
  return (await import('./sheet')).openSheet(file);
}

/** A reader run in the reader worker, with the progress panel and its Cancel (as open.ts does for other formats). */
async function inWorker<K extends ReaderId>(id: K, f: { name: string; bytes: Uint8Array }): Promise<ReaderOut<K>> {
  const { progress } = await import('../app/progress');
  const { runReader, readingWith } = await import('../formats/run-reader');
  const pg = progress(t('Reading {name}…', { name: f.name }));
  readingWith(pg.signal);
  try { return await runReader(id, f.bytes, f.name); } finally { pg.done(); readingWith(undefined); }
}

/** Opens .docx / .pptx / .xlsx / .csv files in the matching PDFBrick editor. */
/** Opens an Office, Markdown, CSV or JSON file; false when it could not be (which was said). */
export async function openOffice(f: { name: string; bytes: Uint8Array; shown?: string; /** where it is on disk (desktop app) */ path?: string; stamp?: string }): Promise<boolean> {
  const base = f.name.replace(/\.[^.]+$/, '');
  /* the name the person picked: a .docm read as a Word file by its contents is still "x.docm" in every message and on
     its tab (SAFETY-5, OFFICE-3); f.name (as its format) only chooses the reader */
  const shown = f.shown ?? f.name;
  const { officeLosses, lossNote, rememberLosses, keptOnSave, unseen, outsideTemplate, UNCHECKED } = await import('./losses');
  // a .docx that is really something else is said so, before any reader is tried
  try { await (await import('../formats/open')).checkContents(f); } catch (e) { toast(t('{name} could not be opened: {why}.', { name: shown, why: (e as Error).message }), 'bad'); return false; }
  // an empty file is said to be empty, as every other kind is, rather than opening as a blank sheet or document
  if (!f.bytes.length || (/\.(csv|tsv|md|markdown|json)$/i.test(f.name) && f.bytes.length < 4096 && !(await import('../formats/registry')).decodeText(f.bytes).trim())) { toast(t('{name} could not be opened: the file is empty.', { name: shown }), 'bad'); return false; }
  /* a .docx or .xlsx (by the name the person picked: a .docm or .xlsm is saved as a new file) is saved back into its
     own package, which keeps more of it (office/package.ts) */
  const found = /\.(docx|pptx|xlsx|xlsm)$/i.test(f.name) ? officeLosses(f.name, f.bytes) : [];
  /* a file with macros named .docx or .xlsx (a .docm or .xlsm renamed) is not: a .docx with macros inside is refused */
  const repack = /\.(docx|xlsx|pptx)$/i.test(shown) && /\.(docx|xlsx|pptx)$/i.test(f.name) && !found.includes(t('macros'));
  const { lost, kept } = repack ? keptOnSave(shown, found, f.bytes) : { lost: found, kept: [] as string[] };
  const P = await import('../formats/passport');
  const rep = P.newPassport({ ...f, name: shown }, /\.docx$/i.test(f.name) ? t('Word document') : /\.pptx$/i.test(f.name) ? t('PowerPoint presentation') : /\.(xlsx|xlsm)$/i.test(f.name) ? t('Excel workbook') : /\.(md|markdown)$/i.test(f.name) ? t('Markdown text') : /\.json$/i.test(f.name) ? t('JSON data') : t('Table (CSV or TSV)'));
  rep.into = /\.(docx|md|markdown)$/i.test(f.name) ? t('A Write document') : /\.pptx$/i.test(f.name) ? t('Slides') : t('Sheets');
  if (lost.length) rep.left.push(...lost.map(x => (x === 'parts PDFBrick could not check' ? t('parts PDFBrick could not check') : t('{what} (kept in the original file only)', { what: x }))));
  if (kept.length) rep.left.push(...unseen(shown, kept).map(x => t('{what} (not shown here, kept when saved)', { what: x })));
  // the warning belongs to the document this file becomes (the newest open one), or to the spreadsheet's own file
  const { controller } = await import('../app/state');
  const { kindOf, rememberOrigin, rememberPackage, rememberWithout, rememberBases, rememberSlides } = await import('./origin'), { drawings } = await import('../draw/store');
  const kind = kindOf(f.name);
  /* a .docx or .pptx opened from disk is saved back into it by Ctrl+S (a .docm read as Word keeps its own name, so it
     never matches here and is saved as a new file) */
  const origin = f.path && kind && kindOf(f.path) === kind ? { path: f.path, stamp: f.stamp, kind, shown } : undefined;
  /* (the slides as they were opened are noted before opening ends: a change made at once was taken for the original,
     and the save left it out) */
  const keep = (id?: string) => { if (id && controller.list().some(d => d.id === id)) { rememberLosses(id, lost); if (origin && kind !== 'xlsx') rememberOrigin(id, origin); if (repack && (kind === 'docx' || kind === 'pptx')) { rememberPackage(id, f.bytes); rememberWithout(id, found.length ? found : [UNCHECKED]); } if (repack && kind === 'pptx') rememberSlides(id, Array.from({ length: controller.current(id).pageCount }, (_, i) => drawings.page(id, i))); } };
  try {
    if (/\.docx$/i.test(f.name)) {
      const { docxToHtml } = await import('./docx-io'); await (await import('./shown-pictures')).readyPictures(f.bytes);
      const d = docxToHtml(f.bytes);
      rememberBases(f.bytes, d.bases);
      const fonts = await (await import('./losses')).fontsNotHere(d.html); if (fonts) rep.left.push(fonts);
      // the paper and its orientation as the file has them (a landscape Letter page is 792 wide)
      const land = d.page.w > d.page.h, short = Math.min(d.page.w, d.page.h);
      const paper = Math.abs(short - 612) < 6 ? 'letter' : 'a4';
      await newDocument(paper, d.html || undefined, `${base}.pdf`, d.page.margin, land, !!d.page.numbers, shown, d.page.hf, d.page.notes, d.page.track, d.page.comments, d.page.sides, d.page).then(keep);
      /* (the words here and a PDF made from here are on that paper: said, as a label or an A5 page looks wrong on it) */
      if (!knownPaper(d.page)) { const say = t('{name} is {w} × {h} mm. Here, and in a PDF made here, it is on {paper}; a Word copy keeps its size.', { name: shown, w: Math.round(d.page.w / 72 * 25.4), h: Math.round(d.page.h / 72 * 25.4), paper: paper === 'letter' ? t('Letter') : 'A4' }); rep.left.push(say); setTimeout(() => toast(say, 'bad'), 500); }
      /* a template fetched from elsewhere whenever Word opens the file stays in it when saved: said, so it is no surprise */
      const far = outsideTemplate(f.bytes);
      if (far) { const say = t('When Word opens this file it fetches a template from {place}. PDFBrick does not, and leaves that setting in the file.', { place: far }); rep.left.push(say); setTimeout(() => toast(`${shown}: ${say}`, 'bad'), 600); }
    } else if (/\.(md|markdown)$/i.test(f.name)) {
      const { markdownToHtml } = await import('./markdown');
      await newDocument(undefined, await markdownToHtml((await import('../formats/registry')).decodeText(f.bytes)), `${base}.pdf`, undefined, false, false, shown);
    } else if (/\.json$/i.test(f.name)) {
      const { jsonSheet } = await import('./json-table');
      // straight into a sheet (not through CSV): a long ID stays exact and text starting = stays text
      const j = await inWorker('json', f);
      (await import('./sheet')).openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: base, book: [jsonSheet(j.rows, base, j.text)] });
      if (j.notes.length) { rep.left.push(...j.notes); toast(t('{name} opened, but check it: {notes}', { name: shown, notes: j.notes.join(' ') }), 'bad'); }
    } else if (/\.pptx$/i.test(f.name)) {
      const { pptxToSlides, picturesToPng } = await import('./pptx-io');
      const p = pptxToSlides(f.bytes);
      // no slides at all is a damaged file, not a new presentation (which would show "Click to add a title")
      if (!p.slides.length) throw new Error(p.missing ? t('none of its slides could be read (the file is damaged)') : t('there are no slides in it (the file may be damaged)'));
      const lostPics = p.unreadable + await picturesToPng(p.slides, p.turns, p.crops);
      if (lostPics) rep.left.push(tn(lostPics, '{n} picture in a format PDFBrick cannot show (such as TIFF)', '{n} pictures in a format PDFBrick cannot show (such as TIFF)'));
      if (p.unseen) rep.left.push(tn(p.unseen, '{n} chart or linked picture whose contents are not in the file', '{n} charts or linked pictures whose contents are not in the file'));
      if (p.hidden) rep.left.push(tn(p.hidden, '{n} hidden slide (left out when presenting, printing and saving as PDF)', '{n} hidden slides (left out when presenting, printing and saving as PDF)'));
      if (p.turned) rep.left.push(tn(p.turned, '{n} turned text box (shown upright)', '{n} turned text boxes (shown upright)'));
      if (p.missing) { rep.left.push(tn(p.missing, '{n} slide listed in the file but missing from it', '{n} slides listed in the file but missing from it')); toast(tn(p.missing, '{name}: {n} slide is missing from the file (it may be damaged); the rest opened.', '{name}: {n} slides are missing from the file (it may be damaged); the rest opened.', { name: shown }), 'bad'); }
      await newPresentation(p.slides, p.size, `${base}.pdf`, shown).then(keep);
    } else {
      (await import('./losses')).rememberSheetLosses(f.bytes, lost);
      // a CSV or TSV is read in the reader worker: a big one shows its progress and can be stopped
      const table = /\.(csv|tsv)$/i.test(f.name) ? await inWorker('table', f) : undefined;
      /* a CSV or TSV opened from disk is saved back into it by Save (this sheet's values, in the file's own shape) */
      const csv = table && f.path && /\.(csv|tsv)$/i.test(f.path) && /\.(csv|tsv)$/i.test(shown) ? { path: f.path, stamp: f.stamp } : undefined;
      if (kind === 'xlsx') await (await import('./shown-pictures')).readyPictures(f.bytes);
      if (!(await import('./sheet')).openSheet(f, undefined, { table, origin: kind === 'xlsx' ? origin : undefined, repack, csv })) rep.failed = t('it could not be read');
    }
    // what the file had that is not kept is said once it has opened, never for a file that failed
    if (lost.length && !rep.failed) setTimeout(() => toast(lossNote(shown, lost), 'bad'), 400);
  } catch (e) {
    if (e instanceof (await import('../app/progress')).Cancelled) { rep.failed = t('stopped before it was read'); toast(t('Stopped reading {name}.', { name: shown })); }
    else { rep.failed = (await import('../formats/open')).friendly(e); toast(t('{name} could not be opened: {why}.', { name: shown, why: rep.failed }), 'bad'); }
  }
  // kept once the outcome is known, so the "opened as" note never shows for a file that failed
  P.keepPassport(rep);
  return !rep.failed;
}

/** The New menu (title bar + and the start screen). */
export function newMenu(anchor: HTMLElement) {
  const m = document.createElement('div');
  m.className = 'menu newmenu'; m.setAttribute('role', 'menu');
  const r = anchor.getBoundingClientRect();
  // right to left (Arabic), the menu hangs from the button's right edge, as the rest of the window mirrors
  const rtl = document.documentElement.dir === 'rtl';
  Object.assign(m.style, { position: 'fixed', top: `${r.bottom + 4}px` }, rtl ? { right: `${document.documentElement.clientWidth - r.right}px`, left: 'auto' } : { left: `${r.left}px` });
  m.innerHTML = ([['open', 'open', t('Open a file…'), t('PDF, Office, CSV, Markdown and more')], ['doc', 'doc', t('Blank document'), t('Saves as Word or PDF')],
    ['ppt', 'slides', t('Blank presentation'), t('Saves as PowerPoint or PDF')], ['xls', 'sheet', t('Blank spreadsheet'), t('Saves as Excel, CSV or PDF')],
    ['draw', 'draw', t('Blank drawing'), t('Diagrams and network maps')], ['tpl', 'template', t('From a template…'), t('Reports, guides, dashboards')], ...('__TAURI_INTERNALS__' in window ? [['make', 'template', t('From a sentence…'), t('Your AI model writes it')] as const] : [])] as const)
    .map(([k, i, l, h]) => `<button role="menuitem" data-n="${k}">${row(i, l, h)}</button>`).join('');
  document.body.append(m);
  (m.querySelector('button') as HTMLElement).focus();
  const close = () => { m.remove(); removeEventListener('pointerdown', out, true); };
  const out = (e: Event) => { if (!m.contains(e.target as Node)) close(); };
  replaceMenu('.newmenu', m, close);
  addEventListener('pointerdown', out, true);
  m.addEventListener('keydown', e => { if (e.key === 'Escape') { close(); anchor.focus(); } });
  m.addEventListener('click', async e => {
    const n = (e.target as HTMLElement).closest<HTMLElement>('[data-n]')?.dataset.n; if (!n) return;
    close();
    if (n === 'open') { const { openFiles } = await import('../app/actions'); void openFiles(); }
    if (n === 'doc') void newDocument();
    if (n === 'ppt') void newPresentation();
    if (n === 'xls') void newSpreadsheet();
    if (n === 'make') { void (await import('./make-ui')).openMake(); return; }
    if (n === 'tpl') { (await import('./templates')).pickTemplate(); return; }
    /* (Draw itself opens on the file in front, which may not allow it) */
    if (n === 'draw' && state.activeDoc && !may(state.activeDoc, 'edit')) { void (await import('../workspaces/draw')).newBlankDrawing(); return; }
    if (n === 'draw') { state.workspace = 'draw'; refresh('chrome', 'workspace'); const b = document.querySelector<HTMLElement>('[data-blank]'); b?.click(); }
  });
}
