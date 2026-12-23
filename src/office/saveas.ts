// Save as: PDF, Word, PowerPoint or Excel from whatever is open. Documents and presentations
// made in PDFBrick export natively (fully editable); other PDFs go through Rebuild.
import { nextTurn } from '../core/save-turn';
import { plainPath } from '../core/paths';
import { state, controller, renderer, refresh, shownName } from '../app/state';
import { toast } from '../app/dom';
import { keepFile, type Place } from '../app/native';
import { drawings } from '../draw/store';
import { withoutArt } from '../draw/pdf';
import { flowFrame, flowSize } from './flow';
import { isEmpty, type DPage, type DFrame } from '../draw/model';
import { t, tn } from '../i18n/i18n';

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
    said(await keepFile(`${base()}.docx`, await wordBytes(id), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), t('Word file saved to your downloads.'));
    return;
  }
  if (kind === 'ppt') {
    const hasArt = [...pages.values()].some(p => !isEmpty(p));
    if (!hasArt || flow) return void runTool('pdf-to-ppt');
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

const nameOf = (id: string) => controller.get(id).name.replace(/\.[^.]+$/, '');

/** A Write document as a Word file. */
async function wordBytes(id: string): Promise<Uint8Array> {
  const flow = flowFrame(drawings.allPages(id).get(0))!;
  const { htmlToDocx, picturesForWord, wordLang } = await import('./docx-io');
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
  /* a document opened from a Word file is laid back into that file, keeping what PDFBrick does not edit (and its
     paragraphs and tables not changed here, as Word wrote them) */
  const { packageOf, basesOf } = await import('./origin'), orig = packageOf(id);
  const fresh = htmlToDocx(await picturesForWord(html), { w, h, margin: flow.flow!.margin, sides: flow.flow!.sides, numbers: flow.flow!.numbers, hf: flow.flow!.hf, notes: flow.flow!.notes, track: flow.flow!.track, comments: flow.flow!.comments, pageStart: flow.flow!.pageStart, pageFmt: flow.flow!.pageFmt, sects: flow.flow!.sects, styles: flow.flow!.styles, sources: flow.flow!.sources, lang: flow.flow!.lang }, nameOf(id), orig ? { keep: true, bases: await basesOf(orig) } : {});
  if (!orig) return fresh;
  /* headers and footers not changed here stay the original file's own parts */
  const { HF_FILE } = await import('./docx-io'), { HF_KEYS } = await import('../draw/model'), hf = flow.flow!.hf, keep: Record<string, string> = {}, from: Record<string, string> = {};
  const note = (file: string, p?: { part?: string; from?: string }) => { if (p?.part) keep[`word/${file}`] = p.part; else if (p?.from) from[`word/${file}`] = p.from; };
  if (hf) for (const k of HF_KEYS) note(HF_FILE[k], hf[k]);
  /* later sections' own headers and footers not changed here: the original's parts too */
  const { hfFileOf } = await import('./docx-io');
  for (const [sid, sc] of Object.entries(flow.flow!.sects ?? {})) if (sc.hf) for (const k of HF_KEYS) note(hfFileOf(sid, k), sc.hf[k]);
  /* notes not changed here stay the original file's own (the new file numbers them 1, 2… in the order of their marks) */
  const { notesInOrder } = await import('./hf-edit'), keepNotes = { footnote: new Map<string, string>(), endnote: new Map<string, string>() };
  const order = notesInOrder(flow.html, flow.flow!.notes ?? []);
  for (const { note, n } of order) if (note.orig) keepNotes[note.end ? 'endnote' : 'footnote'].set(String(n), note.orig);
  return (await import('./package')).mergeDocx(orig, fresh, keep, keepNotes, { from, ...(flow.flow!.lang ? { lang: wordLang(flow.flow!.lang) } : {}) });
}

/** Slides as a PowerPoint file, with what the person should know about it (`notes`). */
async function pptBytes(id: string): Promise<{ bytes: Uint8Array; notes: string[] }> {
  const { slidesToPptx, picturesToPng, masterParas } = await import('./pptx-io');
  const rev = controller.current(id), n = rev.pageCount;
  // the PDF page itself (when it has content) becomes the slide's background picture
  const bytes = await withoutArt(rev.bytes);
  const out = await renderer.withDoc(bytes, async (e, doc) => {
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
  const sizes = renderer.get(id)?.doc.pages.map(p => p.size) ?? [], sz = sizes[0] ?? { width: 960, height: 540 };
  // copies, so the pictures PowerPoint cannot take (GIF, WebP and others) are made PNG without changing the slides
  const slides = Array.from({ length: n }, (_, i) => structuredClone(drawings.page(id, i)));
  const lost = await picturesToPng(slides, new Map(), new Map(), true);
  // PowerPoint has one slide size for the whole file: slides of another size are said, never resized quietly
  const odd = sizes.filter(s => Math.abs(s.width - sz.width) > 1 || Math.abs(s.height - sz.height) > 1).length;
  const notes = [odd ? tn(odd, '{n} slide has a different size from the first; PowerPoint uses one size for all, so it is shown at the first slide\'s size.', '{n} slides have a different size from the first; PowerPoint uses one size for all, so they are shown at the first slide\'s size.') : '', lost ? tn(lost, '{n} picture could not be read and was left out.', '{n} pictures could not be read and were left out.') : ''].filter(Boolean);
  /* a deck opened from a PowerPoint file is laid back into that file: slides not changed here stay its own, exactly;
     masters, layouts, the theme, animations and media stay (office/package.ts) */
  const O = await import('./origin'), orig = O.packageOf(id), sigs = O.slidesOf(id);
  /* every slide turned into a plain page (a tool that flattened them): merging would replace the file's own slides
     with pictures, so a new deck is made instead (saveBack does not write it over the file) */
  if (orig && sigs && !slides.some(p => p.slide)) return { bytes: slidesToPptx(slides, { w: sz.width, h: sz.height }, nameOf(id), out), notes };
  if (orig && sigs) {
    const pages = Array.from({ length: n }, (_, i) => drawings.page(id, i));
    // the background read from the slide is the slide's own (kept): not drawn again as a shape
    /* (LY: the master's and layout's shapes; KP: what PowerPoint keeps of its own, charts, SmartArt, video) */
    /* (the background colour goes: written as the slide's own p:bg, it takes the place of the one in the file) */
    const own = <T extends { id: string }>(l: T[]) => l.filter(x => !x.id.startsWith('LY') && !x.id.startsWith('KP'));
    /* (a PowerPoint chart not changed here stays PowerPoint's own: not written again) */
    /* (only the first frame of a chart part: any other is written fresh) */
    const keptChart = (p: DPage, f: DFrame) => !!p.slide && !!f.src?.startsWith('ppt/charts/') && !f.mEdit && !!p.charts?.includes(f.src) && p.frames.find(x => x.src === f.src && !x.mEdit) === f;
    const plain = slides.map(p => (p.slide ? { ...p, covers: own(p.covers), pics: own(p.pics), frames: own(p.frames).filter(f => !keptChart(p, f)), boxes: own(p.boxes), ink: own(p.ink) } : p));
    /* (only the slides' own parts are unpacked here: the merge unpacks the whole file, its media too) */
    const parts = new Set(pages.map(p => p.slide)), { safeUnzip } = await import('../formats/zip'), z = safeUnzip(orig, { want: n => parts.has(n) }), text = (p?: string) => (p && z[p] ? new TextDecoder().decode(z[p]) : '');
    /* (new shapes get ids above the original slide's, so its animations never find the wrong one) */
    const above = pages.map(p => { let n = 1; for (const m of text(p.slide).matchAll(/<(?:[\w-]+:)?cNvPr\b[^>]*\sid="(\d{1,10})"/g)) n = Math.max(n, Number(m[1])); return n; });
    const fresh = slidesToPptx(plain, { w: sz.width, h: sz.height }, nameOf(id), out, above);
    /* a PDF-level change on the slide (a stamp, a mark, a redaction) changes it too: it is drawn as its background */
    const changed = pages.map((p, i) => !p.slide || out[i] != null || O.slideSig(p) !== sigs.get(p.slide));
    /* texts of the slide master or a layout typed here go into the master (once each); a design goes into the
       deck's theme only when one was chosen here (a footer alone leaves the theme as it is) */
    const mt = new Map<string, string>();
    for (const p of slides) for (const f of p.frames) if (f.src && f.mEdit && !f.src.startsWith('ppt/diagrams/') && !mt.has(f.src)) mt.set(f.src, f.html);
    const masters = [...mt].map(([src, html]) => ({ src, paras: masterParas(html) }));
    const { boxWords } = await import('./smartart'), smart = (p: DPage) => p.frames.filter(f => f.mEdit && f.src?.startsWith('ppt/diagrams/')).map(f => { const [part, id] = f.src!.split('#'); return { part, id, lines: boxWords(f.html) }; });
    const told = { lost: 0 }, bytes = (await import('./package')).mergePptx(orig, fresh, pages.map((p, i) => ({ slide: p.slide, changed: changed[i], show: { builds: p.buildEdit, transition: p.trEdit, secs: p.secs }, section: p.section, smart: smart(p), charts: (p.charts ?? []).map(part => { const f = p.frames.find(x => x.src === part && keptChart(p, x)); return { part, ...(f ? { box: [f.x, f.y, f.w, f.h] as [number, number, number, number] } : {}) }; }) })), pages[0]?.theme?.name ? pages[0].theme : undefined, masters, told);
    /* steps that named shapes deleted here (or their lines) went with them, and that is said */
    if (told.lost) notes.push(tn(told.lost, '{n} animation step of something no longer on its slide was left out.', '{n} animation steps of things no longer on their slides were left out.'));
    return { bytes, notes };
  }
  return { bytes: slidesToPptx(slides, { w: sz.width, h: sz.height }, nameOf(id), out), notes };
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
  if (!(await okToSave(id, originOf(id)?.shown ?? shownName(controller.get(id))))) return false;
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
  if (!(await okToSave(id, (await import('./origin')).originOf(id)?.shown ?? shownName(controller.get(id))))) { void forgetPlace(place); return false; }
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
  return o.kind !== 'pptx' || Array.from({ length: controller.current(id).pageCount }, (_, i) => drawings.page(id, i)).some(p => p.slide);
}

export async function saveBack(id: string): Promise<boolean> {
  const { originOf, saveOffice } = await import('./origin');
  const { docLosses } = await import('./losses');
  const o = originOf(id);
  if (!o) return false;
  if (!(await canSaveBack(id))) return false;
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
