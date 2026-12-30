// The work behind the newer tools, on PDF bytes in and out (no page, no app state), so each can be tested on its own:
// filling a form and making one fillable, stamps, a dark reading copy, cropping to the ink, a table of contents, and
// finding pages that repeat. Positions in the arguments are in displayed page space (points, y down), as tools see them.
import { visibleBox } from './page-size';
import { PDFDocument, PDFName, PDFArray, PDFNull, PDFBool, PDFDict, PDFNumber, PDFRef, PDFStream, PDFString, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList, PDFSignature, type PDFField, BlendMode, rgb, StandardFontEmbedder, StandardFonts, type PDFPage, type PDFFont } from 'pdf-lib';
import { Stamper } from '../tools/_text';
import { OperationError } from './controller';
import { displayMatrix } from '../draw/pdf';
import { opacityOf } from './pages-more';
import { contentParts } from './page-color';
import { streamText, tokens } from './content';
import { readLabels, writeLabels } from './carry';
import { collectGarbage } from './gc';
import { dropWidgets } from './form-prune';
import { flattenFields, refreshFields } from './form-flatten';
import { keepFrame } from '../forms/frame';
import { userUnit } from './page-size';
import { radioOptions, radioValue, setRadio, choiceValue, choiceItems, keepAs } from '../forms/choices';
import { t } from '../i18n/i18n';

const load = (b: Uint8Array) => PDFDocument.load(b, { updateMetadata: false });
const hex = (c: string) => { const n = parseInt(c.replace('#', ''), 16) || 0; return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
/** A box given in displayed space (y down, as the page is shown, turned or not) as a box in PDF space. */
const toPdf = (page: PDFPage, x: number, y: number, w: number, h: number) => {
  const [a, b, c, d, e, f] = displayMatrix(page);
  const pts = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([u, v]) => [u * a + v * c + e, u * b + v * d + f]);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
};

// ---------------------------------------------------------------- forms
/** required: the PDF's own Required flag on the field. */
export type FieldInfo = { name: string; kind: 'text' | 'check' | 'choice' | 'radio'; value: string; options: string[]; multiline: boolean; readOnly: boolean; required: boolean; on?: string };

/** What is filled in in a PDF's form, a line for each answer (page text does not hold them). '' when there is none. */
export async function formAnswers(given: Uint8Array | PDFDocument): Promise<string> {
  try {
    const doc = given instanceof PDFDocument ? given : await load(given); if (!doc.catalog.has(PDFName.of('AcroForm'))) return '';
    return fieldsOf(doc).filter(f => f.value.trim()).map(f => `${f.name}: ${f.value.replace(/\s*\n\s*/g, ', ')}`).join('\n');
  } catch { return ''; }
}

export async function formFields(bytes: Uint8Array): Promise<FieldInfo[]> { return fieldsOf(await load(bytes)); }
function fieldsOf(doc: PDFDocument): FieldInfo[] {
  const form = doc.getForm();
  return form.getFields().flatMap((f): FieldInfo[] => {
    const name = f.getName(), readOnly = f.isReadOnly(), required = f.isRequired();
    if (f instanceof PDFTextField) return [{ name, kind: 'text', value: f.getText() ?? '', options: [], multiline: f.isMultiline(), readOnly, required }];
    if (f instanceof PDFCheckBox) { let on = 'Yes'; try { on = f.acroField.getOnValue()?.decodeText() ?? 'Yes'; } catch { /* the usual name */ } return [{ name, kind: 'check', value: f.isChecked() ? 'yes' : '', options: [], multiline: false, readOnly, required, on }]; }
    if (f instanceof PDFDropdown || f instanceof PDFOptionList) return [{ name, kind: 'choice', value: choiceValue(f), options: f.getOptions(), multiline: false, readOnly, required }];
    if (f instanceof PDFRadioGroup) return [{ name, kind: 'radio', value: radioValue(f), options: radioOptions(f), multiline: false, readOnly, required }];
    return [];
  });
}

/** How many fields the form has, of every kind (signatures and buttons too, which formFields leaves out). */
export async function fieldCount(bytes: Uint8Array): Promise<number> { return (await load(bytes)).getForm().getFields().length; }

/** How many signature fields the form has: they are signed, not filled in, so formFields leaves them out. */
export async function signatureFields(bytes: Uint8Array): Promise<number> {
  try { return (await load(bytes)).getForm().getFields().filter(f => f instanceof PDFSignature).length; } catch { return 0; }
}

/** Writes the answers into the form. Text that the form's own font cannot show (names in Bengali or Arabic on an
 *  English form) is drawn with a font that can. Returns how many fields changed. */
/** locked: read-only fields that are written anyway (worked-out totals, which nobody types into). `unknown` lists the
 *  answers whose name is no field in this form (a misspelt name), so a caller can tell them from filled ones. */
/** undrawn: fields whose answer could not be drawn here, saved for the viewer to draw from the value. */
export async function fillForm(bytes: Uint8Array, values: Record<string, string>, locked: string[] = []): Promise<{ bytes: Uint8Array; changed: number; skipped: string[]; unknown: string[]; undrawn: string[]; plain: boolean; scripted: boolean }> {
  /* (pdf-lib takes an XFA part out as soon as the form is read: what kind it was is noted first) */
  const doc = await load(bytes), X = await import('../forms/xfa'), wasXfa = X.xfaKind(doc), form = doc.getForm();
  let changed = 0;
  // answers a field cannot take (not one of its choices, longer than it allows) are listed, and the rest still saved
  const skipped: string[] = [];
  const names = new Set(form.getFields().map(f => f.getName()));
  const unknown = Object.keys(values).filter(n => !names.has(n));
  for (const f of form.getFields()) {
    const name = f.getName(), v = values[name];
    if (v === undefined || (f.isReadOnly() && !locked.includes(name))) continue;
    try {
      if (f instanceof PDFTextField) { if ((f.getText() ?? '') !== v) { f.setText(v || undefined); changed++; } }
      else if (f instanceof PDFCheckBox) { const own = (() => { try { return [f.acroField.getOnValue()?.decodeText()].filter((x): x is string => !!x); } catch { return []; } })(); const on = /^(yes|y|true|on|1|x|checked)$/i.test(v.trim()) || own.some(o => o.toLowerCase() === v.trim().toLowerCase()); /* (an answer that is neither is not a no: the box is left, and said) */ if (!on && !/^(no|false|off|0|n|unchecked|-|)$/i.test(v.trim())) { skipped.push(name); continue; } if (on !== f.isChecked()) { if (on) f.check(); else f.uncheck(); changed++; } }
      else if (f instanceof PDFDropdown || f instanceof PDFOptionList) {
        // a list where several can be chosen takes them one per line
        const items = v ? choiceItems(f, v) : [];
        if (!items) skipped.push(name);
        else if (items.length && choiceValue(f) !== items.join('\n')) { f.select(items.length === 1 ? items[0] : items); changed++; }
        else if (!items.length && f.getSelected().length) { f.clear(); changed++; }
      }
      else if (f instanceof PDFRadioGroup) {
        // buttons that share an answer are told apart ("Yes (2)"), so the button that was chosen comes back
        if (v && v !== radioValue(f)) { if (setRadio(f, v)) changed++; else skipped.push(name); }
        else if (!v && f.getSelected()) { f.clear(); changed++; }
      }
    } catch { skipped.push(name); }
  }
  const undrawn = await drawFields(doc, form.getFields().filter(f => f.needsAppearancesUpdate()));
  /* a static XFA form keeps a second copy of the answers that Acrobat shows instead: with answers changed, that part
     goes, so every reader shows the ones filled in here */
  const plain = changed > 0 && wasXfa === 'static';
  // an old drawing taken off or replaced must not stay in the file unseen, with the old answer in it
  collectGarbage(doc);
  /* a field the form works out with its own script (/AA /C): not run here, so its total is not updated */
  const scripted = form.getFields().some(f => [f.acroField.dict, ...f.acroField.getWidgets().map(w => w.dict)].some(d => { try { return !!d.lookupMaybe(PDFName.of('AA'), PDFDict)?.get(PDFName.of('C')); } catch { return false; } }));
  return { bytes: await doc.save({ updateFieldAppearances: false }), changed, skipped, unknown, undrawn, plain, scripted };
}

/** Draws each field's answer in its boxes: one whose answer the form's font cannot show (Cyrillic, Bengali) in another
 *  font, and the rest as usual. Returns the names of those no font here can write; `drop`: their old drawing goes and
 *  the reader is asked to draw them. */
export async function drawFields(doc: PDFDocument, fields: PDFField[], drop = true): Promise<string[]> {
  const form = doc.getForm();
  let font: ReturnType<typeof form.getDefaultFont> | undefined;
  /* (whether an answer was drawn here in letters the form's own font does not have) */
  let own = false;
  const undrawn: string[] = [], shaped = new (await import('../forms/draw-shaped')).ShapedFields(doc);
  /* (a list that keeps codes is drawn with the words shown for them) */
  const lists = fields.filter(f => f instanceof PDFDropdown || f instanceof PDFOptionList);
  for (const f of lists) keepAs(f, 'words');
  const shownAgain = fields.filter(f => f instanceof PDFTextField && f.isPassword()).map(f => starred(f as PDFTextField));
  const frames = fields.flatMap(f => f.acroField.getWidgets().map(w => keepFrame(doc, w)));
  for (const f of fields) {
    try { font ??= form.getDefaultFont(); if (!autoMultiline(f, font)) f.defaultUpdateAppearances(font); }
    catch {
      // text the form's font has no letters for (Chinese, Greek) is drawn with a bundled font that has them all, only
      // its letters embedded; text that needs shaping (Bengali, Arabic) or several fonts is shaped and drawn here
      try { if (f instanceof PDFTextField && await drawWithBundledFont(doc, f)) { own = true; continue; } } catch { /* shaped, below */ }
      try { if (await shaped.draw(f)) continue; } catch { /* drawn by the viewer, below */ }
      undrawn.push(f.getName());
      if (!drop) continue;
      // the old drawing would show the old answer: it goes, so a viewer draws the new one
      for (const w of f.acroField.getWidgets()) w.dict.delete(PDFName.of('AP'));
    }
  }
  /* readers asked to draw the fields draw all of them, in the form's font: Arabic drawn here would show empty again. So
     they are asked only when nothing was drawn that they cannot */
  if (undrawn.length && drop && !own && !shaped.drew) form.acroForm.dict.set(PDFName.of('NeedAppearances'), doc.context.obj(true));
  if (shaped.drew) {
    await shaped.finish();
    form.acroForm.dict.delete(PDFName.of('NeedAppearances'));
  }
  for (const f of lists) if (f instanceof PDFOptionList) for (const w of f.acroField.getWidgets()) endPaths(doc, w.dict);
  for (const back of frames) back();
  for (const back of shownAgain) back();
  for (const f of lists) keepAs(f, 'codes');
  return undrawn;
}

/** In a list box with no background of its own, pdf-lib leaves the outline of the whole box undrawn but still open, and the
 *  colour behind the chosen line then fills that too, up to the top: such an outline is ended (n) before the next part. */
function endPaths(doc: PDFDocument, w: PDFDict) {
  const N = PDFName.of, ap = w.lookup(N('AP')), ref = ap instanceof PDFDict ? ap.get(N('N')) : undefined, s = ref instanceof PDFRef ? doc.context.lookup(ref) : ref;
  if (!(ref instanceof PDFRef) || !(s instanceof PDFStream)) return;
  const src = streamText(doc, s); let out = '', from = 0, open = false;
  for (const tk of tokens(src)) {
    if (tk.t !== 'op') continue;
    if (/^(m|re)$/.test(tk.v)) open = true;
    else if (/^(f|F|f\*|S|s|B|B\*|b|b\*|n)$/.test(tk.v)) open = false;
    else if (open && /^(q|Q|BT)$/.test(tk.v)) { out += `${src.slice(from, tk.at)}n `; from = tk.at!; open = false; }
  }
  if (!from) return;
  const made = doc.context.flateStream(Uint8Array.from(out + src.slice(from), c => c.charCodeAt(0) & 255));
  for (const [k, v] of s.dict.entries()) if (!['/Filter', '/DecodeParms', '/Length'].includes(k.toString())) made.dict.set(k, v);
  doc.context.assign(ref, made);
}

/** Has a password field hold a star for each letter while it is drawn, as PDF readers show it. Returns what puts the
 *  password itself back. */
function starred(f: PDFTextField): () => void {
  const d = f.acroField.dict, V = PDFName.of('V'), own = d.get(V);
  let text = ''; try { text = f.getText() ?? ''; } catch { return () => {}; }
  if (!text) return () => {};
  d.set(V, PDFString.of('*'.repeat([...text].length)));
  return () => { if (own) d.set(V, own); else d.delete(V); };
}

/** Scripts whose letters change shape with their neighbours: pdf-lib draws letters one by one, so these are not
 *  drawn by it. */
const SHAPED = /[\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0EFF\u0F00-\u0FFF\u1000-\u109F\u1780-\u17FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const fontsInForm = new WeakMap<PDFDocument, Map<string, PDFFont>>();

/** Draws a text field's answer with the bundled font that has every letter of it (Noto Sans SC for "Zoë 名前"), only
 *  the letters used embedded, and puts the font in the form's resources so the next program to draw it finds it too.
 *  False when no bundled font has them all or the text needs shaping. */
async function drawWithBundledFont(doc: PDFDocument, f: PDFTextField): Promise<boolean> {
  const text = f.getText() ?? '';
  if (!text || SHAPED.test(text)) return false;
  const { faceFor } = await import('../text/fonts');
  const face = await faceFor(text, 'Noto Sans', false, false);
  if (!face || ![...text].every(ch => { const c = ch.codePointAt(0)!; return c <= 32 || face.fk.hasGlyphForCodePoint(c); })) return false;
  let fonts = fontsInForm.get(doc);
  if (!fonts) { fonts = new Map(); fontsInForm.set(doc, fonts); doc.registerFontkit((await import('../text/fontkit')).default); }
  // cut down by HarfBuzz to the letters of this answer first (pdf-lib's own subsetting garbles these fonts)
  const { subsetFont } = await import('../text/embed');
  const key = `${face.key}|${text}`;
  let font = fonts.get(key);
  if (!font) { font = await doc.embedFont(await subsetFont(face.bytes, text), { subset: false }); fonts.set(key, font); }
  if (!autoMultiline(f, font)) f.updateAppearances(font);
  const acro = doc.getForm().acroForm.dict, dr = acro.lookupMaybe(PDFName.of('DR'), PDFDict) ?? doc.context.obj({}) as PDFDict;
  acro.set(PDFName.of('DR'), dr);
  const fd = dr.lookupMaybe(PDFName.of('Font'), PDFDict) ?? doc.context.obj({}) as PDFDict;
  dr.set(PDFName.of('Font'), fd);
  fd.set(PDFName.of(font.name), font.ref);
  return true;
}

/** A box of several lines set to "auto size" is drawn at the size that fits, but at most 12 pt, as other PDF programs
 *  draw it; pdf-lib's own auto size grows the words until they fill the box (a two-line note drawn 47 pt high). The
 *  field keeps its auto size for the next program that draws it. Returns false for every other field. */
function autoMultiline(f: unknown, font: Parameters<PDFTextField['defaultUpdateAppearances']>[0]): boolean {
  if (!(f instanceof PDFTextField) || !f.isMultiline()) return false;
  /* the size is the widget's own when it has one, else the field's */
  const ws = f.acroField.getWidgets(), das = [f.acroField.getDefaultAppearance() ?? '', ...ws.map(w => w.getDefaultAppearance() ?? '')];
  const used = das.slice(1).find(d => /Tf/.test(d)) ?? das[0], m = /(-?[\d.]+)\s+Tf/.exec(used);
  if (!m || Number(m[1]) !== 0 || !ws.length) return false;
  const r = ws[0].getRectangle(), text = f.getText() ?? '', W = Math.max(1, r.width - 4), H = Math.max(1, r.height - 4);
  /* the largest size from 12 pt down whose wrapped lines fit the box's height (4 pt when nothing fits) */
  /* lines counted by words (pdf-lib's own layout takes seconds over a long note, so it is run once, to draw) */
  /* (each word is measured once, at 1 pt: widths grow with the size) */
  const paras = text.split(/\r\n|\r|\n/).map(p => p.split(' ').map(w => font.widthOfTextAtSize(w, 1000) / 1000)), gap = font.widthOfTextAtSize(' ', 1000) / 1000;
  const fits = (size: number) => {
    const space = gap * size;
    let lines = 0;
    for (const para of paras) {
      lines++; let left = W;
      for (const w of para) { const ww = w * size; if (ww > left && left < W) { lines++; left = W; } left -= ww + space; }
    }
    return lines * font.heightAtSize(size) * 1.2 <= H;
  };
  let size = 12; while (size > 4 && !fits(size)) size -= 1;
  const sized = (d: string) => d.replace(/(-?[\d.]+)(\s+Tf)/,`${size}$2`);
  /* a DA set only where it was: an empty one added to the field would hide the form's own */
  if (das[0]) f.acroField.setDefaultAppearance(sized(das[0]));
  ws.forEach((w, i) => { if (das[i + 1]) w.setDefaultAppearance(sized(das[i + 1])); });
  try { f.defaultUpdateAppearances(font); }
  finally { if (das[0]) f.acroField.setDefaultAppearance(das[0]); else f.acroField.dict.delete(PDFName.of('DA')); ws.forEach((w, i) => { if (das[i + 1]) w.setDefaultAppearance(das[i + 1]); }); }
  return true;
}

export type NewField = { page: number; x: number; y: number; w: number; h: number; kind: 'text' | 'check'; name?: string };

/** Adds fillable fields where the blanks are. Names are made unique; returns how many were added. */
export async function addFields(bytes: Uint8Array, fields: NewField[]): Promise<{ bytes: Uint8Array; added: number }> {
  const doc = await load(bytes), form = doc.getForm();
  const taken = new Set(form.getFields().map(f => f.getName()));
  const unique = (base: string) => { let n = 1, name = base; while (taken.has(name)) name = `${base} ${++n}`; taken.add(name); return name; };
  let added = 0;
  for (const f of fields) {
    // a field off the file's pages, or with no size, is skipped rather than failing the whole batch
    if (!Number.isInteger(f.page) || f.page < 0 || f.page >= doc.getPageCount() || ![f.x, f.y, f.w, f.h].every(Number.isFinite) || f.w <= 0 || f.h <= 0) continue;
    const page = doc.getPage(f.page), box = toPdf(page, f.x, f.y, f.w, f.h);
    if (f.kind === 'check') form.createCheckBox(unique(f.name ?? `Check ${added + 1}`)).addToPage(page, { ...box, borderColor: rgb(0.36, 0.38, 0.44), borderWidth: 1 });
    else { const t = form.createTextField(unique(f.name ?? `Field ${added + 1}`)); t.addToPage(page, { ...box, borderWidth: 0 }); t.setFontSize(Math.max(6, Math.min(12, f.h * 0.7))); }
    added++;
  }
  return { bytes: await doc.save(), added };
}

/** Blanks in a page's text: runs of underscores become text fields, and ☐ or [ ] become tick boxes. Runs are the
 *  PDF engine's text runs (text, box in displayed space). */
// where a blank starts inside a run of text is worked out from a proportional font's letter widths (scaled to the
// run's real width), not as if every letter were the same width: "Name: ____" puts the field over the line
let helv: StandardFontEmbedder | null = null;
const widthOf = (t: string) => {
  helv ??= StandardFontEmbedder.for(StandardFonts.Helvetica as unknown as Parameters<typeof StandardFontEmbedder.for>[0]);
  let w = 0;
  for (const ch of t) { try { w += helv.widthOfTextAtSize(ch, 1); } catch { w += 0.6; } }   /* a letter Helvetica lacks: about 0.6 em */
  return w;
};
export function findBlanks(runs: { text: string; x: number; y: number; w: number; h: number }[], page: number): NewField[] {
  const out: NewField[] = [];
  for (const r of runs) {
    const total = widthOf(r.text) || 1, k = r.w / total;
    for (const m of r.text.matchAll(/_{3,}|☐|□|\[ \]/g)) {
      const x = r.x + widthOf(r.text.slice(0, m.index)) * k, w = widthOf(m[0]) * k;
      if (m[0].startsWith('_')) out.push({ page, kind: 'text', x, y: r.y - 2, w, h: r.h + 2 });
      else { const s = Math.max(8, Math.min(r.h, 14)); out.push({ page, kind: 'check', x, y: r.y + (r.h - s) / 2, w: s, h: s }); }
    }
  }
  return out;
}

// ---------------------------------------------------------------- stamps
export const STAMPS: Record<string, string> = { Approved: '#1E8E5A', Paid: '#1E8E5A', Received: '#1F5FD6', Draft: '#5B6270', Copy: '#5B6270', Confidential: '#C4320A', Rejected: '#C4320A', Void: '#C4320A' };

/** A rubber stamp: the word in a rounded frame, an optional date and name under it, at a corner or the centre. */
export async function stamp(bytes: Uint8Array, opt: { word: string; color: string; pages: number[]; spot: 'tr' | 'tl' | 'br' | 'bl' | 'c'; sub?: string; size?: number; opacity?: number }): Promise<Uint8Array> {
  const doc = await load(bytes), st = new Stamper(doc), asked = opt.size ?? 22;
  if (!opt.word.trim()) throw new OperationError(t('Type the word to stamp.'));
  if (!(Number.isFinite(asked) && asked >= 4 && asked <= 400)) throw new OperationError(t('The stamp size must be from 4 to 400 points.'));
  opt = { ...opt, opacity: opacityOf(opt.opacity ?? 0.9) };
  const pages = [...new Set(opt.pages)].filter(i => Number.isInteger(i) && i >= 0 && i < doc.getPageCount());
  if (!pages.length) throw new OperationError(t('None of those pages are in this file.'));
  for (const i of pages) {
    const page = doc.getPage(i), { w, h } = Stamper.size(page);
    // wide letters (Chinese, Japanese, Korean) take a whole em each, Latin ones about two thirds
    const em = [...opt.word].reduce((a, ch) => a + (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 1 : 0.68), 0);
    /* (a long word is made smaller, so its frame stays on the page) */
    const size = Math.min(asked, (w - 20) / Math.max(4.2, em + 1.4));
    const bw = Math.max(size * 4.2, em * size + size * 1.4), bh = size * (opt.sub ? 2.3 : 1.7), m = Math.max(10, Math.min(30, (w - bw) / 2));
    const x = opt.spot === 'c' ? (w - bw) / 2 : opt.spot.endsWith('l') ? m : w - bw - m;
    const y = opt.spot === 'c' ? (h - bh) / 2 : opt.spot.startsWith('t') ? m : h - bh - m;
    // the frame, turned back into PDF space: on a turned page it is the same box with its sides swapped
    /* (in the page's own units, which are not points when it sets /UserUnit) */
    const u = userUnit(page);
    page.drawRectangle({ ...toPdf(page, x / u, y / u, bw / u, bh / u), borderColor: hex(opt.color), borderWidth: 2.2 / u, opacity: 0, borderOpacity: opt.opacity });
    await st.draw(page, [
      { s: opt.word.toUpperCase(), x: x + bw / 2, y: y + size * 0.95, size, color: opt.color, anchor: 'middle', bold: true, opacity: opt.opacity ?? 0.9 },
      ...(opt.sub ? [{ s: opt.sub, x: x + bw / 2, y: y + size * 1.85, size: size * 0.42, color: opt.color, anchor: 'middle' as const, opacity: opt.opacity ?? 0.9 }] : []),
    ]);
  }
  await st.finish();
  return doc.save();
}

// ---------------------------------------------------------------- reading copy
/** Light text on dark pages for reading at night: every colour is inverted (white paper turns black, black text turns
 *  white) by a white layer in "difference" mode over each page. Text stays text: it can still be searched and copied. */
export async function darkCopy(bytes: Uint8Array): Promise<Uint8Array> {
  let doc = await load(bytes);
  // form fields and comments sit on top of the page and would stay light: they are drawn into the page first, so
  // they turn dark with it (links stay links). This is a reading copy; the original keeps them as they are.
  try { await refreshFields(doc); flattenFields(doc, 'screen'); } catch { /* a form pdf-lib cannot read: all its fields stay on top (read again: flattening can stop half way) */ doc = await load(bytes); }
  /* (the flatten leaves an empty form behind, with its calculation order pointing at fields it took away) */
  dropWidgets(doc, []);
  for (const page of doc.getPages()) bakeAnnotations(doc, page);
  for (const page of doc.getPages()) {
    const mb = page.getMediaBox();
    // the paper is painted white first, under everything: a page's own background is see-through, and "difference"
    // over nothing would leave it white instead of turning it black
    const paper = doc.context.register(doc.context.stream(`q 1 1 1 rg ${mb.x} ${mb.y} ${mb.width} ${mb.height} re f Q\n`));
    page.node.set(PDFName.of('Contents'), doc.context.obj([paper, ...contentParts(doc, page)]));
    // a little under white, so the paper turns a soft near-black (#17171A) and black text a light grey, easier than pure white on black
    page.drawRectangle({ x: mb.x, y: mb.y, width: mb.width, height: mb.height, color: rgb(0.91, 0.91, 0.92), blendMode: BlendMode.Difference });
  }
  return doc.save();
}

/** Draws a page's comments, stamps and drawings (their own appearance) into the page, and takes them off the top. */
function bakeAnnotations(doc: PDFDocument, page: PDFPage) {
  const annots = page.node.lookup(PDFName.of('Annots'));
  if (!(annots instanceof PDFArray)) return;
  const keep: unknown[] = [], ops: string[] = [];
  let gone = false;
  for (const ref of annots.asArray()) {
    const a = doc.context.lookup(ref);
    const sub = a instanceof PDFDict ? a.get(PDFName.of('Subtype'))?.toString() : '';
    // links stay links; a form field that could not be flattened stays a field (its form still points at it)
    /* an entry for a field the flatten above took away points at nothing: it is dropped, not kept */
    if (!(a instanceof PDFDict)) { gone = true; continue; }
    if (sub === '/Link' || sub === '/Popup' || sub === '/Widget') { keep.push(ref); continue; }
    const flags = (a.lookup(PDFName.of('F')) as PDFNumber | undefined)?.asNumber?.() ?? 0;
    /* hidden: not shown, so not drawn, but kept as it was (a reading copy must not lose it) */
    if (flags & 2) { keep.push(ref); continue; }
    const ap = a.lookup(PDFName.of('AP')), n0 = ap instanceof PDFDict ? ap.get(PDFName.of('N')) : undefined;
    let nRef = n0, n = n0 ? doc.context.lookup(n0) : undefined;
    if (n instanceof PDFDict && !(n instanceof PDFStream)) { const as = a.get(PDFName.of('AS')); nRef = as instanceof PDFName ? n.get(as) : undefined; n = nRef ? doc.context.lookup(nRef) : undefined; }
    const rect = a.lookup(PDFName.of('Rect'));
    if (!(n instanceof PDFStream) || !(nRef instanceof PDFRef) || !(rect instanceof PDFArray) || rect.size() !== 4) { keep.push(ref); continue; }
    const num = (arr: unknown, i: number, d: number) => (arr instanceof PDFArray ? (arr.lookup(i) as PDFNumber | undefined)?.asNumber?.() ?? d : d);
    const [r0, r1, r2, r3] = [0, 1, 2, 3].map(i => num(rect, i, 0)), rx0 = Math.min(r0, r2), ry0 = Math.min(r1, r3), rx1 = Math.max(r0, r2), ry1 = Math.max(r1, r3);
    const bb = n.dict.lookup(PDFName.of('BBox')), m = n.dict.lookup(PDFName.of('Matrix'));
    const M = [0, 1, 2, 3, 4, 5].map(i => num(m, i, [1, 0, 0, 1, 0, 0][i]));
    const corners = [[num(bb, 0, 0), num(bb, 1, 0)], [num(bb, 2, 1), num(bb, 1, 0)], [num(bb, 0, 0), num(bb, 3, 1)], [num(bb, 2, 1), num(bb, 3, 1)]].map(([x, y]) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]);
    const bx0 = Math.min(...corners.map(c => c[0])), by0 = Math.min(...corners.map(c => c[1])), bx1 = Math.max(...corners.map(c => c[0])), by1 = Math.max(...corners.map(c => c[1]));
    if (!(bx1 > bx0 && by1 > by0)) { keep.push(ref); continue; }
    const sx = (rx1 - rx0) / (bx1 - bx0), sy = (ry1 - ry0) / (by1 - by0), f = (v: number) => (Number.isFinite(v) ? +v.toFixed(4) : 0);
    const name = page.node.newXObject('Annot', nRef);
    ops.push(`q ${f(sx)} 0 0 ${f(sy)} ${f(rx0 - bx0 * sx)} ${f(ry0 - by0 * sy)} cm ${name.toString()} Do Q`);
  }
  if (!ops.length) { if (gone) { if (keep.length) page.node.set(PDFName.of('Annots'), doc.context.obj(keep as never[])); else page.node.delete(PDFName.of('Annots')); } return; }
  const list = contentParts(doc, page);
  // the page's own drawing is closed off first (q … Q), so a state it leaves behind does not move the comments
  const st = (t: string) => doc.context.register(doc.context.stream(t));
  page.node.set(PDFName.of('Contents'), doc.context.obj([st('q\n'), ...list, st('\nQ\n'), st(`${ops.join('\n')}\n`)]));
  if (keep.length) page.node.set(PDFName.of('Annots'), doc.context.obj(keep as never[])); else page.node.delete(PDFName.of('Annots'));
}

// ---------------------------------------------------------------- cropping
/** A box on the page as shown (y down, from the top-left of its crop box, turned as the page is) in PDF space. A
 *  crop box need not start at 0,0 (scans, earlier crops), so its corner is added back. */
export function shownToPdf(cb: { x: number; y: number; width: number; height: number }, turn: number, x: number, y: number, w: number, h: number) {
  const [a, b, c, d, e, f] = turn === 90 ? [0, 1, 1, 0, cb.x, cb.y] : turn === 180 ? [-1, 0, 0, 1, cb.x + cb.width, cb.y]
    : turn === 270 ? [0, -1, -1, 0, cb.x + cb.width, cb.y + cb.height] : [1, 0, 0, -1, cb.x, cb.y + cb.height];
  const pts = [[x, y], [x + w, y + h]].map(([u, v]) => [u * a + v * c + e, u * b + v * d + f]);
  const x0 = Math.min(pts[0][0], pts[1][0]), y0 = Math.min(pts[0][1], pts[1][1]);
  return { x: x0, y: y0, width: Math.abs(pts[1][0] - pts[0][0]), height: Math.abs(pts[1][1] - pts[0][1]) };
}

/** Sets each page's visible area to the box given (displayed space, as found from the ink), plus a margin. Pages
 *  without a box keep theirs. */
export async function cropTo(bytes: Uint8Array, boxes: ({ x: number; y: number; w: number; h: number } | null)[], margin = 12): Promise<{ bytes: Uint8Array; cropped: number }> {
  const doc = await load(bytes);
  if (boxes.length !== doc.getPageCount()) throw new OperationError(t('The crop boxes do not match the pages of this file; open it again and retry.'));
  // a margin below 0 would cut into the ink it is meant to keep
  if (!Number.isFinite(margin) || margin < 0) throw new OperationError(t('The margin must be 0 or more.'));
  let cropped = 0;
  doc.getPages().forEach((page, i) => {
    // the box is in the page as shown (its crop box, turned pages included), as the renderer drew it
    const b = boxes[i]; if (!b) return;
    const cb = visibleBox(page), turn = ((page.getRotation().angle % 360) + 360) % 360;
    const SW = turn % 180 ? cb.height : cb.width, SH = turn % 180 ? cb.width : cb.height;
    const x = Math.max(0, b.x - margin), y = Math.max(0, b.y - margin), w = Math.min(SW - x, b.w + margin * 2), h = Math.min(SH - y, b.h + margin * 2);
    if (w < 36 || h < 36 || (w > SW - 4 && h > SH - 4)) return;
    const r = shownToPdf(cb, turn, x, y, w, h);
    page.setCropBox(r.x, r.y, r.width, r.height);
    cropped++;
  });
  return { bytes: await doc.save(), cropped };
}

/** The ink on a rendered page: the smallest box holding every pixel darker than paper, in page points; null when blank. */
export function inkBox(px: { width: number; height: number; data: Uint8ClampedArray | Uint8Array }, scale: number, threshold = 235): { x: number; y: number; w: number; h: number } | null {
  let x0 = px.width, y0 = px.height, x1 = -1, y1 = -1;
  for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) {
    const o = (y * px.width + x) * 4;
    if (px.data[o + 3] > 0 && (px.data[o] + px.data[o + 1] + px.data[o + 2]) / 3 < threshold) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : { x: x0 / scale, y: y0 / scale, w: (x1 - x0 + 1) / scale, h: (y1 - y0 + 1) / scale };
}

// ---------------------------------------------------------------- table of contents
export type TocEntry = { title: string; level: number; page: number };

/** Headings from the text runs: lines in a clearly larger size than the body text, short, not ending in a full stop. */
export function findHeadings(pages: { size: number; text: string; y: number }[][], body: number): TocEntry[] {
  const sizes = [...new Set(pages.flat().filter(l => l.size >= body * 1.18 && isHeading(l.text)).map(l => Math.round(l.size)))].sort((a, b) => b - a).slice(0, 5);
  const out: TocEntry[] = [];
  pages.forEach((lines, page) => lines.forEach(l => {
    const lv = sizes.indexOf(Math.round(l.size));
    if (lv >= 0 && isHeading(l.text)) out.push({ title: l.text.trim().replace(/\s+/g, ' ').slice(0, 120), level: lv, page });
  }));
  return out;
}
const isHeading = (t: string) => { const s = t.trim(); return s.length >= 2 && s.length <= 120 && !/[.;,]$/.test(s) && /\p{L}/u.test(s); };

/** Marks the contents pages this tool adds, so running it again replaces them. */
const TOC_MARK = PDFName.of('PDFBrickContents');
/** The pages of contents this tool added before (they are replaced when it runs again). */
export async function tocPages(bytes: Uint8Array): Promise<number[]> {
  return (await load(bytes)).getPages().flatMap((p, i) => (p.node.get(TOC_MARK) ? [i] : []));
}

/** Puts contents page(s) at the start: each heading with its page number, clicking it goes there. Page numbers
 *  count the contents pages too, so they match what the reader sees. */
export async function addToc(bytes: Uint8Array, entries: TocEntry[], title = 'Contents'): Promise<Uint8Array> {
  const doc = await load(bytes);
  // contents pages this tool added before are replaced, not listed as headings of the new ones
  let old = doc.getPages().flatMap((p, i) => (p.node.get(TOC_MARK) ? [i] : []));
  if (old.length >= doc.getPageCount()) old = [];
  entries = entries.filter(e => !old.includes(e.page)).map(e => ({ ...e, page: e.page - old.filter(o => o < e.page).length }));
  // pdf-lib's page list is not updated by removePage, so the pages left are taken before
  const targets = doc.getPages().filter((_, i) => !old.includes(i));
  // page labels (i, ii, 1, 2 …) stay with their pages; the contents pages get an empty label of their own
  const labels = readLabels(doc)?.filter((_, i) => !old.includes(i)) ?? null;
  for (const i of [...old].reverse()) doc.removePage(i);
  const first = targets[0], { w, h } = Stamper.size(first);
  // a line must lead somewhere, and a contents page with no lines is not added
  entries = entries.filter(e => Number.isInteger(e.page) && e.page >= 0 && e.page < targets.length && e.title.trim());
  if (!entries.length) throw new OperationError(t('There are no headings to list, so no contents page was added.'));
  /* the contents page is not turned, so it takes the first page's shape as shown */
  const W = w, H = h;
  const M = 56, line = 18, per = Math.max(1, Math.floor((H - M * 2 - 48) / line)), n = Math.max(1, Math.ceil(entries.length / per));
  const st = new Stamper(doc);
  for (let p = 0; p < n; p++) {
    const page = doc.insertPage(p, [W, H]);
    page.node.set(TOC_MARK, PDFBool.True);
    const stamps: Parameters<Stamper['draw']>[1] = p === 0 ? [{ s: title, x: M, y: M + 10, size: 20, color: '#16181D', bold: true }] : [];
    const annots = doc.context.obj([]) as PDFArray;
    entries.slice(p * per, (p + 1) * per).forEach((e, i) => {
      const y = M + 48 + i * line, indent = e.level * 16, num = labels?.[e.page] ? labelText(labels[e.page]) : String(e.page + 1 + n);
      stamps.push({ s: e.title, x: M + indent, y, size: e.level ? 10 : 11, color: e.level ? '#3F4652' : '#16181D', bold: e.level === 0 });
      stamps.push({ s: num, x: W - M, y, size: 10, color: '#5B6270', anchor: 'end' });
      const target = targets[e.page];
      if (target) annots.push(doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [M, H - y - 8, W - M, H - y + 8], Border: [0, 0, 0], Dest: [target.ref, 'XYZ', PDFNull, PDFNull, PDFNull] })));
    });
    await st.draw(page, stamps);
    if (annots.size()) page.node.set(PDFName.of('Annots'), annots);
  }
  await st.finish();
  if (labels) writeLabels(doc, [...Array.from({ length: n }, () => ({ style: '', prefix: '', n: 1 })), ...labels]);
  // the contents pages replaced must not stay behind in the file as unused objects
  if (old.length) collectGarbage(doc);
  return doc.save();
}

/** A page label as a reader shows it: its prefix and its number in its style (1, i, I, a, A). */
function labelText(l: { style: string; prefix: string; n: number }): string {
  const roman = (k: number) => [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((s, [v, r]) => { while (k >= (v as number)) { s += r; k -= v as number; } return s; }, '');
  const letters = (k: number) => String.fromCharCode(97 + ((k - 1) % 26)).repeat(Math.ceil(k / 26));
  const n = l.style === 'D' ? String(l.n) : l.style === 'r' ? roman(l.n) : l.style === 'R' ? roman(l.n).toUpperCase() : l.style === 'a' ? letters(l.n) : l.style === 'A' ? letters(l.n).toUpperCase() : '';
  return l.prefix + n;
}

// ---------------------------------------------------------------- repeated pages
/** A small fingerprint of a rendered page (an 16×16 grey grid), and the page's text: two pages repeat when both match. */
export function fingerprint(px: { width: number; height: number; data: Uint8ClampedArray | Uint8Array }): number[] {
  const G = 16, out = new Array(G * G).fill(0), cnt = new Array(G * G).fill(0);
  for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) {
    const o = (y * px.width + x) * 4, k = Math.min(G - 1, Math.floor((y / px.height) * G)) * G + Math.min(G - 1, Math.floor((x / px.width) * G));
    out[k] += (px.data[o] + px.data[o + 1] + px.data[o + 2]) / 3; cnt[k]++;
  }
  return out.map((v, i) => Math.round(v / Math.max(1, cnt[i])));
}
type Px = { width: number; height: number; data: Uint8ClampedArray | Uint8Array };
/** How far a spot of one picture is from anything the other has there or a pixel beside it (the most of red, green and blue). A
 *  letter a hair to the side has edges between those, so it is not apart. */
function beyond(p: Px, q: Px, x: number, y: number): number {
  const W = p.width, H = p.height, o = (y * W + x) * 4; let most = 0;
  for (let c = 0; c < 3; c++) {
    let lo = 255, hi = 0;
    for (let v = Math.max(0, y - 1); v <= Math.min(H - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(W - 1, x + 1); u++) { const k = q.data[(v * W + u) * 4 + c]; if (k < lo) lo = k; if (k > hi) hi = k; }
    const d = p.data[o + c]; most = Math.max(most, lo - d, d - hi);
  }
  return most;
}
/** Whether two pictures of pages show the same: every spot of one is found, within a pixel, in the other, in colour. A
 *  tick in a box or a red block where the other is green is a different page; the softened edges of letters are not. */
export function sameLook(a: Px, b: Px): boolean {
  const W = a.width, H = a.height; if (W !== b.width || H !== b.height) return false;
  const FAR = 64, off = new Uint8Array(W * H), apart = (p: Px, q: Px, x: number, y: number) => beyond(p, q, x, y) >= FAR;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    if (Math.abs(a.data[o] - b.data[o]) < FAR && Math.abs(a.data[o + 1] - b.data[o + 1]) < FAR && Math.abs(a.data[o + 2] - b.data[o + 2]) < FAR) continue;
    if (apart(a, b, x, y) || apart(b, a, x, y)) off[y * W + x] = 1;
  }
  /* a speck of one or two pixels is noise; three together are not */
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (off[y * W + x]) {
    let n = 0; for (let v = y; v < Math.min(H, y + 3); v++) for (let u = Math.max(0, x - 1); u < Math.min(W, x + 3); u++) n += off[v * W + u];
    if (n >= 3) return false;
  }
  return true;
}
/** Whether two pages look the same, and how much of them does not. `a` and `b` draw them at a scale. Drawn alike to the dot at
 *  their own size they are the same; else they are looked at three times as large, where a 6 is no longer nearly an 8. */
export async function samePage(a: (scale: number) => Promise<Px>, b: (scale: number) => Promise<Px>): Promise<{ same: boolean; part: number }> {
  const x = await a(1), y = await b(1); if (x.width !== y.width || x.height !== y.height) return { same: false, part: 1 };
  let any = false, n = 0;
  for (let k = 0; k < x.data.length; k += 4) {
    const r = Math.abs(x.data[k] - y.data[k]), g = Math.abs(x.data[k + 1] - y.data[k + 1]), l = Math.abs(x.data[k + 2] - y.data[k + 2]);
    if (r > 8 || g > 8 || l > 8) any = true;
    /* (a pale fill that is there in one only: every spot of it is apart, a little) */
    if (r + g + l > 60) { const i = k / 4, u = i % x.width, v = (i - u) / x.width; if (beyond(x, y, u, v) > 16 || beyond(y, x, u, v) > 16) n++; }
  }
  const part = n / (x.data.length / 4);
  if (!any) return { same: true, part: 0 };
  if (!sameLook(x, y)) return { same: false, part };
  /* (a poster is drawn no larger than about 12 million dots) */
  const large = Math.min(3, Math.sqrt(12e6 / (x.width * x.height))); if (large <= 1.2) return { same: true, part };
  return { same: sameLook(await a(large), await b(large)), part };
}
/** Pages that may repeat an earlier page: same text and nearly the same look. Returns [repeat, of] pairs (0-based).
 *  `same` looks closely at a pair found (sameLook); one it finds different is not a repeat of that page. */
export function repeats(pages: { text: string; print: number[] }[], tolerance?: number): [number, number][];
export function repeats(pages: { text: string; print: number[] }[], tolerance: number, same: (i: number, j: number) => Promise<boolean>): Promise<[number, number][]>;
export function repeats(pages: { text: string; print: number[] }[], tolerance = 6, same?: (i: number, j: number) => Promise<boolean>): [number, number][] | Promise<[number, number][]> {
  const texts = pages.map(p => p.text.replace(/\s+/g, ' ').trim());
  const near = (i: number, j: number) => {
    const p = pages[i], q = pages[j];
    if (texts[i] !== texts[j]) return false;
    // close on average and in every part: a different chart in one corner is a different page, even when the
    // rest matches (one cell far off is enough)
    const diffs = p.print.map((v, k) => Math.abs(v - q.print[k]));
    return diffs.reduce((a, v) => a + v, 0) / diffs.length <= tolerance && Math.max(...diffs) <= tolerance * 6;
  };
  const out: [number, number][] = [];
  if (same) return (async () => {
    for (let i = 0; i < pages.length; i++) for (let j = 0; j < i; j++) if (near(i, j) && await same(i, j)) { out.push([i, j]); break; }
    return out;
  })();
  pages.forEach((_p, i) => {
    for (let j = 0; j < i; j++) if (near(i, j)) { out.push([i, j]); break; }
  });
  return out;
}
// ---------------------------------------------------------------- counting
/** Words, characters and reading time from each page's text. Words are runs of letters or digits in any script; CJK
 *  characters count one word each, as word processors count them. */
export function countText(pages: string[]) {
  // 1,234 and 10:30 are one word each (a comma or colon between digits)
  const words = (t: string) => (t.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}](?:[\p{L}\p{N}\p{M}'’.-]|(?<=\p{N})[,:](?=\p{N}))*/gu) ?? []).length;
  const per = pages.map(words), total = per.reduce((a, b) => a + b, 0);
  const chars = pages.reduce((a, t) => a + [...t.replace(/\s/g, '')].length, 0);
  return { pages: pages.length, words: total, chars, perPage: per, minutes: Math.max(total ? 1 : 0, Math.round(total / 230)), empty: per.filter(n => n === 0).length };
}
