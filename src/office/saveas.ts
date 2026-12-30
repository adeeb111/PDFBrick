// Save as: PDF, Word, PowerPoint or Excel from whatever is open. Documents and presentations
// made in PDFBrick export natively (fully editable); other PDFs go through Rebuild.
import { nextTurn } from '../core/save-turn';
import { plainPath } from '../core/paths';
import { may, refused, rightsOf } from '../core/rights';
import { state, controller, renderer, refresh, shownName } from '../app/state';
import { toast } from '../app/dom';
import { keepFile, type Place } from '../app/native';
import { drawings } from '../draw/store';
import { withoutArt } from '../draw/pdf';
import { flowFrame, flowSize } from './flow';
import { isEmpty } from '../draw/model';
import { t, tn } from '../i18n/i18n';
import { wordFile, deckFile } from './write-file';

/** Says where a file went: the path picked in the desktop app, or the downloads in a browser (`browser`). False when
 *  the person cancelled the Save as. */
function said(where: string | null, browser: string, extra: string[] = []): boolean {
  if (!where) return false;
  toast([where === 'download' ? browser : t('Saved to {path}.', { path: plainPath(where) }), ...extra].join(' '), extra.length ? 'bad' : undefined);
  return true;
}

const base = () => controller.get(state.activeDoc!).name.replace(/\.[^.]+$/, '');

export async function saveAs(kind: 'pdf' | 'word' | 'ppt' | 'excel') {
  const id = state.activeDoc;
  if (!id) { toast(t('Open or make something first.')); return; }
  const { saveActive, runTool } = await import('../app/actions');
  const pages = drawings.allPages(id), flow = flowFrame(pages.get(0));
  if (kind === 'pdf') return void saveActive(true);
  /* in the desktop app a Write document or a deck is saved as Word or PowerPoint the way Save as does: PDF offered in the
     same dialog, and the tab then belongs to the file written */
  const { isTauri } = await import('../app/native');
  if (isTauri() && ((kind === 'word' && flow) || (kind === 'ppt' && !flow && (await (await import('../app/actions')).officeKindOf(id)) === 'pptx'))) {
    if (await saveChoosing(id, kind === 'word' ? 'docx' : 'pptx')) refresh('chrome', 'status');
    return;
  }
  if (kind === 'word' || kind === 'ppt') { const { okToSave } = await import('./losses'); if (!(await okToSave(id, (await import('./origin')).originOf(id)?.shown ?? shownName(controller.get(id))))) return; }
  if (kind === 'word') {
    if (!flow) return void runTool('pdf-to-word');
    if (!(await okDrawn(id))) return;
    const bytes = await wordBytes(id);
    if (!(await (await import('./losses')).okToLose(id, shownName(controller.get(id)), (await import('./origin')).packageOf(id), bytes, false))) return;
    said(await keepFile(`${base()}.docx`, bytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), t('Word file saved to your downloads.'));
    return;
  }
  if (kind === 'ppt') {
    const hasArt = [...pages.values()].some(p => !isEmpty(p));
    if (!hasArt || flow) return void runTool('pdf-to-ppt');
    /* (its pages go into the file as pictures) */
    if (!may(id, 'copy')) { toast(refused('copy', rightsOf(id)), 'bad'); return; }
    const { bytes, notes } = await pptBytes(id);
    said(await keepFile(`${base()}.pptx`, bytes, 'application/vnd.openxmlformats-officedocument.presentationml.presentation'), t('PowerPoint file saved to your downloads.'), notes);
    return;
  }  if (flow) {
    // tables in the document → one sheet each
    const d = new DOMParser().parseFromString(`<body>${flow.html}</body>`, 'text/html');
    const { buildXlsx, tableRows, cellTexts } = await import('../rebuild/xlsx');
    cellTexts(d.body);
    const sheets = [...d.querySelectorAll('table')].map((tb, i) => ({ name: `Table ${i + 1}`, rows: tableRows(tb) }));
    if (!sheets.length) { toast(t('This document has no tables to put in Excel.')); return; }
    said(await keepFile(`${base()}.xlsx`, buildXlsx(sheets, base()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), tn(sheets.length, 'Excel file saved with {n} sheet.', 'Excel file saved with {n} sheets.'));
    return;
  }
  void runTool('pdf-to-excel');
}

/** What was drawn, marked or written over a Write document: a Word file has no place for it, so it is asked before one is
 *  written (once for the same drawings). True to go ahead. */
const drawnAgreed = new Map<string, string>();
async function okDrawn(id: string): Promise<boolean> {
  const l: string[] = [];
  for (const p of drawings.allPages(id).values()) { for (const k of ['boxes', 'texts', 'notes', 'links', 'ink', 'tables', 'pics', 'covers'] as const) for (const x of p[k] ?? []) l.push((x as { id?: string }).id ?? k); }
  if (!l.length || drawnAgreed.get(id) === l.join()) return true;
  if (!(await (await import('../app/form')).ask(t('What you drew or marked on the pages cannot be kept in a Word file. Save as PDF to keep it.'), t('Save without it')))) return false;
  drawnAgreed.set(id, l.join()); return true;
}

const nameOf = (id: string) => controller.get(id).name.replace(/\.[^.]+$/, '');

/** A Write document as a Word file. */
export async function wordBytes(id: string): Promise<Uint8Array> {
  const flow = flowFrame(drawings.allPages(id).get(0))!;
  const [w, h] = flowSize(flow.flow);
  /* a table of contents and cross-references go to Word filled in: the headings with the pages they are on as laid
     out here */
  let html = flow.html;
  if (/data-toc=|data-xref=/.test(html)) {
    const F = await import('./flow');
    let pages: string[] = [], byRef: Map<string, string> | undefined;
    try { const op = await F.documentOp(drawings.allPages(id), 'flatten', { w, h }); pages = op.headingPages ?? []; byRef = op.refPages; } catch { /* without numbers: Word fills them in */ }
    html = F.contents(html, pages, byRef);
  }
  return wordFile(nameOf(id), flow.flow!, html, (await import('./origin')).packageOf(id), flow.html);
}

/** Slides as a PowerPoint file, with what the person should know about it (`notes`). */
export async function pptBytes(id: string): Promise<{ bytes: Uint8Array; notes: string[] }> {
  const { picturesToPng } = await import('./pptx-io');
  const rev = controller.current(id), n = rev.pageCount;
  // the PDF page itself (when it has content) becomes the slide's background picture
  const bytes = await withoutArt(rev.bytes);
  /* (the slides' size is that of these pages: the viewer may not have opened the file yet) */
  let sizes: { width: number; height: number }[] = [];
  const out = await renderer.withDoc(bytes, async (e, doc) => {
    sizes = doc.pages.map(p => p.size);
    const bgs: (Uint8Array | null)[] = [];
    for (let i = 0; i < n; i++) {
      const px = await renderer.pixels(e, doc, i, 0.25);
      /* (very pale art counts: only white itself is nothing) */
      let ink = false; for (let k = 0; k < px.data.length && !ink; k += 4) ink = px.data[k] < 254 || px.data[k + 1] < 254 || px.data[k + 2] < 254;
      if (!ink) { bgs.push(null); continue; }
      const big = await renderer.pixels(e, doc, i, 3);
      const c = new OffscreenCanvas(big.width, big.height); c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(big.data), big.width, big.height), 0, 0);
      /* lines and text stay sharp as PNG; a photo, far bigger that way, goes as JPEG */
      const png = await c.convertToBlob({ type: 'image/png' }), pic = png.size <= 1_500_000 ? png : await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
      bgs.push(new Uint8Array(await pic.arrayBuffer()));
    }
    return bgs;
  });
  const sz = sizes[0];
  // copies, so the pictures PowerPoint cannot take (GIF, WebP and others) are made PNG without changing the slides
  const slides = Array.from({ length: n }, (_, i) => structuredClone(drawings.page(id, i)));
  const lost = await picturesToPng(slides, new Map(), new Map(), true);
  // PowerPoint has one slide size for the whole file: slides of another size are said, never resized quietly
  const odd = sizes.filter(s => Math.abs(s.width - sz.width) > 1 || Math.abs(s.height - sz.height) > 1).length;
  const notes = [odd ? tn(odd, '{n} slide has a different size from the first; PowerPoint uses one size for all, so it is shown at the first slide\'s size.', '{n} slides have a different size from the first; PowerPoint uses one size for all, so they are shown at the first slide\'s size.') : '', lost ? tn(lost, '{n} picture could not be read and was left out.', '{n} pictures could not be read and were left out.') : ''].filter(Boolean);
  const O = await import('./origin'), pages = Array.from({ length: n }, (_, i) => drawings.page(id, i));
  const made = await deckFile(nameOf(id), { w: sz.width, h: sz.height }, slides, pages, out, O.packageOf(id), O.slidesOf(id));
  /* steps that named shapes deleted here (or their lines) went with them, and that is said */
  if (made.lost) notes.push(tn(made.lost, '{n} animation step of something no longer on its slide was left out.', '{n} animation steps of things no longer on their slides were left out.'));
  return { bytes: made.bytes, notes };
}

/** A Write document as a Word file, or a deck as a PowerPoint file, to send to someone. */
export async function officeBytes(id: string, kind: 'docx' | 'pptx'): Promise<Uint8Array> {
  await layOutFirst(id);
  return kind === 'docx' ? wordBytes(id) : (await pptBytes(id)).bytes;
}

/** Ctrl+S on a Word or PowerPoint file opened from disk: saves the work back into that file, in its own format
 *  (office/origin.ts decides over it or a copy). True when saved; the document is then marked saved. */
/** A save that failed, in the person's language (the desktop app's own messages are translated too). */
const notSaved = (e: unknown) => t('Not saved: {reason}', { reason: t(String((e as Error)?.message ?? e).replace(/\s*\(os error \d+\)/gi, '').trim()) });

/** A document's text, or a deck's slides, laid out onto the pages before it is saved as Word or PowerPoint, as a PDF save does: the save marks the work
 *  saved, so pages left as they were opened would stay the ones Read, Print and Save as PDF show (Read showed the
 *  document as it was before the edits until the file was opened again). One that cannot be laid out is still saved
 *  in its own format: that file is the work, the pages only show it. */
async function layOutFirst(id: string) {
  if (!drawings.isDirty(id)) return;
  await (await import('../draw/commit')).commitDrawings(id, 'editable', true);
}

/** Ctrl+S on a Write document that came from no file (new, or from a template): it is saved as Word. The desktop
 *  asks where the first time (Word or PDF, picked in the same dialog) and then saves back into that .docx; the
 *  browser downloads it. */
export async function saveNewWord(id: string): Promise<boolean> {
  return (await import('../app/native')).isTauri() ? saveChoosing(id, 'docx') : downloadOffice(id, 'docx');
}

/** Save in the browser, where no file can be written back: a Write document is downloaded as Word, a deck as PowerPoint. */
export async function downloadOffice(id: string, kind: 'docx' | 'pptx'): Promise<boolean> {
  const { okToSave } = await import('./losses'), { originOf, packageOf, MIME } = await import('./origin');
  if (!(await okToSave(id, originOf(id)?.shown ?? shownName(controller.get(id)))) || (kind === 'docx' && !(await okDrawn(id)))) return false;
  await layOutFirst(id);
  const version = drawings.version(id), rev = controller.current(id);
  try {
    const { bytes, notes } = kind === 'docx' ? { bytes: await wordBytes(id), notes: [] } : await pptBytes(id);
    const bad = (await import('./check-package')).brokenPart(bytes, kind, packageOf(id));
    if (bad) throw new Error(t('it was checked before saving and kept as it was ({why})', { why: bad }));
    if (kind === 'docx' && !(await (await import('./losses')).okToLose(id, shownName(controller.get(id)), packageOf(id), bytes, false))) return false;
    if (!said(await keepFile(`${nameOf(id)}.${kind}`, bytes, MIME[kind]), kind === 'docx' ? t('Word file saved to your downloads.') : t('PowerPoint file saved to your downloads.'), notes)) return false;
  } catch (e) { toast(notSaved(e), 'bad'); return false; }
  /* (saved as it was when the bytes were made: closing the tab does not ask again; a change made meanwhile stays unsaved) */
  drawings.markSaved(id, version);
  if (controller.current(id).id === rev.id) controller.get(id).savedRevisionId = rev.id;
  await (await import('../app/actions')).savedElsewhere(id);
  return true;
}

/** The desktop Save as for a Write document or a deck: Word (or PowerPoint) suggested, PDF offered in the same dialog. */
async function saveChoosing(id: string, kind: 'docx' | 'pptx'): Promise<boolean> {
  const { pickSave } = await import('../app/native');
  const { originOf } = await import('./origin');
  const from = originOf(id)?.path ?? (await import('../app/actions')).fileOf(id);
  let place: Place | null;
  try { place = await pickSave(`${nameOf(id)}.${kind}`, [kind, 'pdf'], from ? from.replace(/[\\/][^\\/]*$/, '') : undefined); }
  catch (e) { toast(notSaved(e), 'bad'); return false; }
  if (!place) return false;
  if (place.kind === 'pdf') return (await import('../app/actions')).savePdf(id, true, place);
  return saveOfficeAt(id, place);
}

/** Saves a Write document as Word, or a deck as PowerPoint, at a place picked in Save as. From then on the tab is that
 *  file: Ctrl+S saves back into it, as Word does after Save as. True when saved. */
export async function saveOfficeAt(id: string, place: Place): Promise<boolean> {
  const kind = place.kind === 'pptx' ? 'pptx' : 'docx';
  const { okToSave } = await import('./losses');
  const { writePlace, forgetPlace, rememberRecent } = await import('../app/native');
  if (!(await okToSave(id, (await import('./origin')).originOf(id)?.shown ?? shownName(controller.get(id)))) || (kind === 'docx' && !(await okDrawn(id)))) { void forgetPlace(place); return false; }
  await layOutFirst(id);
  const version = drawings.version(id), rev = controller.current(id), turn = nextTurn();
  let bytes: Uint8Array, notes: string[] = [];
  const got: { stamp?: string } = {};
  let path: string;
  try {
    if (kind === 'docx') bytes = await wordBytes(id); else ({ bytes, notes } = await pptBytes(id));
    const bad = (await import('./check-package')).brokenPart(bytes, kind, (await import('./origin')).packageOf(id));
    if (bad) throw new Error(t('it was checked before saving and kept as it was ({why})', { why: bad }));
    if (kind === 'docx' && !(await (await import('./losses')).okToLose(id, shownName(controller.get(id)), (await import('./origin')).packageOf(id), bytes, false))) { void forgetPlace(place); return false; }
    path = await writePlace(place, bytes, got, turn);
  } catch (e) { void forgetPlace(place); toast(notSaved(e), 'bad'); return false; }
  const shown = path.split(/[\\/]/).pop() ?? path;
  const O = await import('./origin'), o = O.originOf(id), A = await import('../app/actions');
  /* the work now belongs to the file just written: an opened file's tab moves to it (its owner file too), a new one
     starts belonging to it; a PDF it was opened from or saved to is no longer its file */
  if (o && o.kind === kind) O.moveOrigin(o, { path, stamp: got.stamp, shown, over: true });
  else { if (o) O.forgetOrigin(id); O.rememberOrigin(id, { path, stamp: got.stamp, kind, shown }); }
  A.leaveFile(id);
  const { shownNames, fresh } = await import('../app/state'); shownNames.set(id, shown); fresh.delete(id);
  drawings.markSaved(id, version);
  if (controller.current(id).id === rev.id) controller.get(id).savedRevisionId = rev.id;
  await A.savedElsewhere(id);
  rememberRecent([{ name: shown, bytes: new Uint8Array(), path }]);
  toast([t('Saved to {path}.', { path: plainPath(path) }), ...notes].join(' '), notes.length ? 'bad' : undefined);
  return true;
}

/** Whether the work can still be the kind of file it was opened from: not once its Write text was removed, or its slides
 *  were made a plain PDF. */
export async function canSaveBack(id: string): Promise<boolean> {
  const o = (await import('./origin')).originOf(id);
  if (!o) return false;
  if (o.kind === 'docx') return !!flowFrame(drawings.allPages(id).get(0));
  if (o.kind !== 'pptx') return true;
  const pages = Array.from({ length: controller.current(id).pageCount }, (_, i) => drawings.page(id, i));
  /* (a deck made here has no slides from a file: it is one until its slides are flattened) */
  return pages.some(p => p.slide) || (!(await import('./origin')).packageOf(id) && (await import('./hidden-slides')).isDeck(id) && pages.some(p => !isEmpty(p)) && !(await import('../draw/commit')).wasFlattened(id));
}

export async function saveBack(id: string): Promise<boolean> {
  const { originOf, saveOffice } = await import('./origin');
  const { docLosses } = await import('./losses');
  const o = originOf(id);
  if (!o) return false;
  if (!(await canSaveBack(id)) || (o.kind === 'docx' && !(await okDrawn(id)))) return false;
  await layOutFirst(id);
  const version = drawings.version(id), rev = controller.current(id), turn = nextTurn();
  let bytes: Uint8Array, notes: string[] = [];
  /* (a file PDFBrick could not write back is said, never left to fail without a word) */
  try {
    if (o.kind === 'docx') bytes = await wordBytes(id);
    else {
      /* (every slide is drawn first, which a long deck takes a while over) */
      const pg = (await import('../app/progress')).progress(t('Saving {name}…', { name: o.shown }), false);
      try { ({ bytes, notes } = await pptBytes(id)); } finally { pg.done(); }
    }
    if (o.kind === 'docx' && !(await (await import('./losses')).okToLose(id, o.shown, (await import('./origin')).packageOf(id), bytes, true))) return false;
    if (!(await saveOffice(o, bytes, docLosses(id), (await import('./origin')).packageOf(id), turn))) return false;
  } catch (e) { toast(notSaved(e), 'bad'); return false; }
  /* saved as it was when the bytes were made: a change typed while it was writing stays unsaved */
  drawings.markSaved(id, version);
  if (controller.current(id).id === rev.id) controller.get(id).savedRevisionId = rev.id;
  await (await import('../app/actions')).savedElsewhere(id);
  if (notes.length) toast(notes.join(' '), 'bad');
  return true;
}
