// Files from other kinds of work, each opened as something PDFBrick edits. Every kind belongs to a pack; opening such a
// file turns its pack on (the toast says how to turn it off), since opening it says what work it is.
import { esc, toast } from '../app/dom';
import type { Prefs } from '../ui/settings';
import * as P from './parse';
import { newPassport, keepPassport, type Passport } from './passport';

type Pack = 'packOffice' | 'packFinance' | 'packMaps' | 'packResearch' | 'packMedia' | 'packDev';
const KINDS: { re: RegExp; kind: string; pack: Pack; open: (f: { name: string; bytes: Uint8Array }, base: string) => Promise<void> }[] = [
  { re: /\.ics$/i, kind: 'Calendar (iCalendar)', pack: 'packOffice', open: async (f, b) => sheet(`${b} calendar`, P.icsRows(txt(f)), 'events') },
  { re: /\.vcf$/i, kind: 'Contacts (vCard)', pack: 'packOffice', open: async (f, b) => sheet(`${b} contacts`, P.vcfRows(txt(f)), 'contacts') },
  { re: /\.epub$/i, kind: 'EPUB ebook', pack: 'packOffice', open: openEpub },
  { re: /\.(ofx|qfx)$/i, kind: 'Bank statement (OFX)', pack: 'packFinance', open: async (f, b) => { const { rows, currency } = P.ofxRows(txt(f)); await money(b, rows, currency); } },
  { re: /\.qif$/i, kind: 'Bank statement (QIF)', pack: 'packFinance', open: async (f, b) => money(b, P.qifRows(txt(f)), '') },
  { re: /\.(gpx|kml|geojson)$/i, kind: 'Map (GPX, KML or GeoJSON)', pack: 'packMaps', open: openMap },
  { re: /\.(bib|ris)$/i, kind: 'References (BibTeX or RIS)', pack: 'packResearch', open: openRefs },
  { re: /\.(fasta|fa|fna|faa|ffn)$/i, kind: 'Sequences (FASTA)', pack: 'packResearch', open: async (f, b) => sheet(`${b} sequences`, P.fastaRows(txt(f)), 'sequences') },
  { re: /\.(srt|vtt)$/i, kind: 'Subtitles', pack: 'packMedia', open: openSubtitles },
  { re: /\.(stl|obj|glb)$/i, kind: '3D model', pack: 'packMedia', open: open3d },
  { re: /\.dxf$/i, kind: 'CAD drawing (DXF)', pack: 'packMedia', open: openDxf },
  { re: /\.(dcm|dicom)$/i, kind: 'Medical image (DICOM)', pack: 'packMedia', open: openDicom },
  { re: /\.ipynb$/i, kind: 'Jupyter notebook', pack: 'packDev', open: openNotebook },
  { re: /\.parquet$/i, kind: 'Parquet data', pack: 'packDev', open: openParquet },
  { re: /\.(eml|mbox)$/i, kind: 'Mail', pack: 'packOffice', open: openMail },
  { re: /\.(psd|psb)$/i, kind: 'Photoshop picture', pack: 'packMedia', open: openPsd },
  { re: /\.(cr2|cr3|nef|nrw|arw|srf|sr2|dng|orf|rw2|raf|pef|srw|3fr|iiq|erf|kdc|mrw|x3f)$/i, kind: 'Camera RAW photo', pack: 'packMedia', open: openRaw },
  { re: /\.(sav|zsav|dta)$/i, kind: 'Statistics data (SPSS or Stata)', pack: 'packResearch', open: openStats },
  { re: /\.(mobi|azw|azw3|prc)$/i, kind: 'MOBI ebook', pack: 'packOffice', open: openMobi },
];
export const SPECIAL = new RegExp(`\\.(ics|vcf|epub|ofx|qfx|qif|gpx|kml|geojson|bib|ris|fasta|fa|fna|faa|ffn|srt|vtt|stl|obj|glb|dxf|dcm|dicom|ipynb|parquet|eml|mbox|psd|psb|cr2|cr3|nef|nrw|arw|srf|sr2|dng|orf|rw2|raf|pef|srw|3fr|iiq|erf|kdc|mrw|x3f|sav|zsav|dta|mobi|azw|azw3|prc)$`, 'i');
export const PACK_NAMES: Record<Pack, string> = { packOffice: 'Office and everyday', packFinance: 'Finance', packMaps: 'Maps', packResearch: 'Research and science', packMedia: 'Media, 3D and scans', packDev: 'Developer' };

const txt = (f: { bytes: Uint8Array }) => new TextDecoder().decode(f.bytes).replace(/^﻿/, '');

// the file being opened: its passport, filled in by the reader (what came in, what was left out)
let R: Passport | null = null;
const into = (where: string) => { if (R) R.into = where; };
const came = (...what: string[]) => { R?.imported.push(...what.filter(Boolean)); };
const left = (...what: string[]) => { R?.left.push(...what.filter(Boolean)); };
const fact = (k: string, v: string | number) => { if (R && v !== '' && v != null) R.facts.push([k, String(v)]); };
const note = (...what: string[]) => { R?.notes.push(...what.filter(Boolean)); };
export const MAX_FILE = 1024 * 1024 * 1024;

/** A reader's own message ("no messages in it") is kept; a slip inside a damaged file becomes a plain sentence. */
export function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (e instanceof RangeError || e instanceof TypeError || /out of (range|bounds)|offset|undefined|null|is not a function|Invalid array length/i.test(m)) return 'the file looks damaged or cut short';
  return m.length > 200 ? `${m.slice(0, 200)}…` : m;
}

export async function openSpecial(f: { name: string; bytes: Uint8Array }) {
  const k = KINDS.find(x => x.re.test(f.name));
  if (!k) return;
  await turnOn(k.pack);
  R = newPassport(f, k.kind);
  const rep = R;
  try {
    if (f.bytes.length > MAX_FILE) throw new Error('it is bigger than 1 GB, too big to open here');
    if (!f.bytes.length) throw new Error('the file is empty');
    await k.open(f, f.name.replace(/\.[^.]+$/, ''));
  } catch (e) { rep.failed = friendly(e); toast(`${f.name} could not be read: ${rep.failed}.`, 'bad'); }
  finally { R = null; keepPassport(rep); }
}

/** Turns a pack on the first time one of its files is opened, and says so once. */
export async function turnOn(pack: keyof Prefs) {
  const { state } = await import('../app/state');
  if ((state.prefs as unknown as Record<string, string>)[pack] === 'on') return;
  const { applyPrefs, savePrefs } = await import('../ui/settings');
  state.prefs = { ...state.prefs, [pack]: 'on' };
  applyPrefs(state.prefs); savePrefs(state.prefs);
  const name = (PACK_NAMES as Record<string, string>)[pack] ?? 'the';
  setTimeout(() => toast(`Turned on the ${name} pack for this kind of file. Settings ▸ Packs turns it off.`), 600);
}

async function sheet(name: string, rows: P.Rows, what: string, count = rows.length - 1) {
  if (rows.length < 2) throw new Error(`no ${what} in it`);
  const { toDelimited } = await import('../office/sheet-io');
  const { newSpreadsheet } = await import('../office/newfile');
  await newSpreadsheet({ name: `${name}.csv`, bytes: new TextEncoder().encode(toDelimited(rows)) });
  into('Sheets'); came(`${count} ${what}`, `${rows[0].length} columns: ${rows[0].slice(0, 12).join(', ')}`);
  toast(`${count} ${what} opened in Sheets.`);
}

async function money(base: string, rows: P.Rows, currency: string) {
  if (rows.length < 2) throw new Error('no transactions in it');
  // the money in and out, as formulas so they stay right when rows are changed
  const n = rows.length, col = 'C', count = n - 1;
  rows.push([], ['Money in', '', `=SUMIF(${col}2:${col}${n},">0")`], ['Money out', '', `=SUMIF(${col}2:${col}${n},"<0")`], ['Net', '', `=SUM(${col}2:${col}${n})`]);
  if (currency) rows.push(['Currency', '', currency]);
  fact('Currency', currency); note('Money in, money out and net are formulas, so they stay right when rows change.');
  await sheet(`${base} transactions`, rows, 'transactions', count);
}

async function doc(name: string, html: string, message: string) {
  const { newDocument } = await import('../office/newfile');
  await newDocument(undefined, html, `${name}.pdf`);
  into('A Write document'); came(message.replace(/\.$/, ''));
  toast(message);
}
const h = (tag: 'h1' | 'h2', text: string) => `<${tag} data-style="${tag}">${esc(text)}</${tag}>`;

async function openEpub(f: { name: string; bytes: Uint8Array }, base: string) {
  const { epubToHtml } = await import('./epub');
  const { styleHtml } = await import('../office/markdown');
  const b = epubToHtml(f.bytes);
  if (!b.html) throw new Error('no chapters with text');
  fact('Title', b.title); left('pictures'); if (b.cut) left('the rest of the book (it is very long)');
  await doc(base, await styleHtml(`<h1>${esc(b.title)}</h1>${b.html}`), `${b.title}: ${b.chapters} chapter${b.chapters === 1 ? '' : 's'} opened as a document${b.cut ? ' (the first part; the book is very long)' : ''}. Pictures are left out.`);
}

async function openRefs(f: { name: string; bytes: Uint8Array }, base: string) {
  const refs = /\.bib$/i.test(f.name) ? P.bibtex(txt(f)) : P.ris(txt(f));
  if (!refs.length) throw new Error('no references in it');
  refs.sort((a, b) => P.refLine(a).localeCompare(P.refLine(b)));
  const { styleHtml } = await import('../office/markdown');
  await doc(`${base} references`, await styleHtml(`${h('h1', 'References')}${refs.map(r => `<p style="padding-left:24px;text-indent:-24px">${esc(P.refLine(r))}</p>`).join('')}`),
    `${refs.length} references listed in APA style, sorted by author. Edit any of them like normal text.`);
}

async function openSubtitles(f: { name: string; bytes: Uint8Array }, base: string) {
  const cues = P.subtitles(txt(f));
  left('styling and positions of the subtitles');
  if (!cues.length) throw new Error('no subtitles in it');
  const { styleHtml } = await import('../office/markdown');
  const rows = cues.map(c => `<tr><td style="white-space:nowrap;color:#5B6270">${esc(c.start)}</td><td>${esc(c.text)}</td></tr>`).join('');
  await doc(`${base} transcript`, await styleHtml(`${h('h1', `${base} transcript`)}<table><tr><th>Time</th><th>Said</th></tr>${rows}</table>`),
    `${cues.length} lines of subtitles opened as a transcript.`);
}

async function openMap(f: { name: string; bytes: Uint8Array }, base: string) {
  const t = txt(f), shapes = /\.gpx$/i.test(f.name) ? P.gpx(t) : /\.kml$/i.test(f.name) ? P.kml(t) : P.geojson(t);
  if (!shapes.length) throw new Error('no places, routes or areas in it');
  const { mapClip } = await import('./map');
  const { newBlankDrawing, placeClip } = await import('../workspaces/draw');
  await newBlankDrawing();
  const { clip, note: said } = mapClip(base, shapes);
  into('A drawing'); came(said.replace(/\.$/, '')); left('a background map (none offline)');
  await placeClip(clip, said);
}

// ---------------------------------------------------------------- medium formats
async function open3d(f: { name: string; bytes: Uint8Array }, base: string) {
  const { readMesh } = await import('./mesh');
  const { view3d } = await import('./viewer');
  const m = readMesh(f.name, f.bytes);
  into('The 3D viewer (a picture can go into a drawing)'); came(`${(m.tri.length / 3).toLocaleString()} triangles`); left('materials, textures and colours of the model');
  await view3d(m, base);
}

async function openDxf(f: { name: string; bytes: Uint8Array }, base: string) {
  const { readDxf } = await import('./dxf');
  const d = readDxf(txt(f));
  const { openDrawingPages } = await import('../office/newfile');
  await openDrawingPages(`${base}.pdf`, [{ w: d.w, h: d.h, page: d.page }]);
  const n = Object.values(d.counts).reduce((a, b) => a + b, 0) - d.skipped;
  into('A drawing'); came(`${n} items on ${d.layers.length} layers (${d.layers.slice(0, 10).join(', ')})`); fact('Units', d.units);
  Object.entries(d.counts).forEach(([t, c]) => fact(t, c));
  if (d.skipped) left(`${d.skipped} items: hatching, dimensions, pictures or others not drawn`);
  toast(`${f.name}: ${n} item${n === 1 ? '' : 's'} on ${d.layers.length} layer${d.layers.length === 1 ? '' : 's'} opened in Draw, fitted to the page${d.units ? ` (drawn in ${d.units})` : ''}${d.skipped ? `. ${d.skipped} item${d.skipped === 1 ? '' : 's'} (hatching, dimensions, pictures) left out` : ''}.`);
}

async function openDicom(f: { name: string; bytes: Uint8Array }, base: string) {
  const { readDicom } = await import('./dicom');
  const { viewDicom } = await import('./viewer');
  const d = readDicom(f.bytes);
  into('The DICOM viewer (looking at, not diagnosis)'); came(`${d.tags.length} fields`, d.image ? `a ${d.image.w} × ${d.image.h} picture${d.image.frames > 1 ? `, ${d.image.frames} frames` : ''}` : '');
  if (!d.image) left(d.why); note('Patient details are hidden unless shown, and never go into the picture or the passport.');
  await viewDicom(d, base);
}

async function openNotebook(f: { name: string; bytes: Uint8Array }, base: string) {
  const { notebookToHtml } = await import('./notebook');
  const nb = await notebookToHtml(txt(f), base);
  fact('Language', nb.lang); note('Nothing in the notebook was run.');
  await doc(base, nb.html, `${nb.title}: ${nb.cells} cells opened as a document, ${nb.code} of them code${nb.pictures ? ` and ${nb.pictures} picture${nb.pictures === 1 ? '' : 's'}` : ''}. Nothing was run.`);
}

async function openParquet(f: { name: string; bytes: Uint8Array }, base: string) {
  const { readParquet, MAX_ROWS } = await import('./parquet');
  const p = await readParquet(f.bytes);
  if (p.rows.length < 2) throw new Error('no rows in it');
  const { toDelimited } = await import('../office/sheet-io');
  const { newSpreadsheet } = await import('../office/newfile');
  await newSpreadsheet({ name: `${base}.csv`, bytes: new TextEncoder().encode(toDelimited(p.rows)) });
  into('Sheets'); came(`${Math.min(p.total, MAX_ROWS).toLocaleString()} rows`, `${p.columns} columns: ${p.rows[0].slice(0, 12).join(', ')}`);
  if (p.total > MAX_ROWS) left(`${(p.total - MAX_ROWS).toLocaleString()} rows after the first ${MAX_ROWS.toLocaleString()}`);
  toast(p.total > MAX_ROWS ? `The first ${MAX_ROWS.toLocaleString()} of ${p.total.toLocaleString()} rows opened in Sheets (${p.columns} columns).` : `${p.total.toLocaleString()} rows and ${p.columns} columns opened in Sheets.`);
}

async function openMail(f: { name: string; bytes: Uint8Array }, base: string) {
  const M = await import('./mail');
  const { styleHtml } = await import('../office/markdown');
  if (/\.eml$/i.test(f.name)) {
    const m = await M.readMessage(f.bytes);
    fact('Subject', m.subject); fact('From', m.from); fact('Date', m.date); left('scripts, links and remote pictures');
    if (m.attachments.length) left(`the attachments themselves (listed by name: ${m.attachments.map(a => a.name).join(', ')})`);
    await doc(base, await styleHtml(await M.mailHtml([m])), `${m.subject}: opened as a document${m.attachments.length ? `, with its ${m.attachments.length} attachment${m.attachments.length === 1 ? '' : 's'} listed` : ''}. Links and remote pictures are left out.`);
    return;
  }
  const { messages, total } = M.splitMbox(f.bytes);
  const list: Awaited<ReturnType<typeof M.readMessage>>[] = [];
  for (const raw of messages) { try { list.push(await M.readMessage(raw)); } catch { /* a damaged message is skipped */ } }
  if (!list.length) throw new Error('no messages could be read');
  list.sort((a, b) => (a.when?.getTime() ?? 0) - (b.when?.getTime() ?? 0));
  const more = total > list.length ? ` (the first ${list.length} of ${total})` : '';
  if (total > list.length) left(`${total - list.length} messages (damaged, or after the first ${M.MAX_MESSAGES})`); left('scripts, links, remote pictures and attachments');
  if (list.length > 60) await sheet(`${base} messages`, M.mailRows(list), `messages${more}`, list.length);
  else await doc(base, await styleHtml(await M.mailHtml(list)), `${list.length} message${list.length === 1 ? '' : 's'}${more} opened as a document, oldest first, with a list at the top.`);
}

async function openPsd(f: { name: string; bytes: Uint8Array }, base: string) {
  const { readPsd } = await import('./psd');
  const p = readPsd(f.bytes);
  into('The picture viewer (it can go into a drawing)'); came(p.rgba ? `the flattened picture, ${p.w} × ${p.h}` : '', `${p.layers.length} layer names`); left('the layers as separate pictures, effects and text layers'); if (p.why) left(p.why);
  const { viewPicture } = await import('./viewer');
  await viewPicture(base, p.rgba ? { rgba: p.rgba, w: p.w, h: p.h } : null,
    [['Size', `${p.w} × ${p.h}`], ['Colour', `${p.mode}, ${p.depth} bits`], ['Layers', p.layers.length ? `${p.layers.length}: ${p.layers.slice(0, 40).join(', ')}${p.layers.length > 40 ? '…' : ''}` : 'none (one flat picture)']],
    'The flattened picture Photoshop keeps in the file. Layers are listed but not edited here.', p.why);
}

async function openRaw(f: { name: string; bytes: Uint8Array }, base: string) {
  const { jpegsIn } = await import('./raw');
  const { readExif, readTiffExif } = await import('./exif');
  const found = jpegsIn(f.bytes);
  const jpeg = found[0] ? f.bytes.subarray(found[0].at, found[0].at + found[0].len) : undefined;
  // the camera details: from the RAW file itself when it is TIFF-based, else from its preview
  const fromRaw = readTiffExif(f.bytes), ex = Object.keys(fromRaw).length ? fromRaw : jpeg ? safe(() => readExif(jpeg)) : null;
  const facts: [string, string][] = ex ? Object.entries(ex as Record<string, unknown>).filter(([, v]) => typeof v === 'string' || typeof v === 'number').slice(0, 14).map(([k, v]) => [k, String(v)]) : [];
  const { viewPicture } = await import('./viewer');
  into('The picture viewer (it can go into a drawing)'); came(jpeg ? `the camera's preview picture (${found.length} found inside, the largest shown)` : ''); facts.forEach(([k, v]) => fact(k, v));
  left('the RAW sensor data itself (it is not developed here)');
  await viewPicture(base, jpeg ? { jpeg, w: 0, h: 0 } : null, [['File', f.name], ...facts],
    'The preview the camera saved inside the RAW file: what it showed on its own screen. It is not developed from the RAW data.',
    'This RAW file has no preview picture inside that can be shown.');
}
const safe = <T,>(fn: () => T): T | null => { try { return fn(); } catch { return null; } };

async function openStats(f: { name: string; bytes: Uint8Array }, base: string) {
  const S = await import('./stats');
  const d = /\.z?sav$/i.test(f.name) ? S.readSav(f.bytes) : S.readDta(f.bytes);
  if (d.rows.length < 2) throw new Error('no cases in it');
  const io = await import('../office/sheet-io');
  const data = io.newSheet('Data'), vars = io.newSheet('Variables');
  d.rows.forEach((r, ri) => r.forEach((v, ci) => { if (v !== '') data.cells.set(io.key(ri, ci), v); }));
  d.rows[0].forEach((_, ci) => data.styles.set(io.key(0, ci), { b: true }));
  data.freeze = true;
  const vrows = [['Variable', 'Label', 'Type', 'Value labels'], ...d.vars.map(v => [v.name, v.label, v.type, v.values])];
  vrows.forEach((r, ri) => r.forEach((v, ci) => { if (v) vars.cells.set(io.key(ri, ci), v); }));
  [0, 1, 2, 3].forEach(c => vars.styles.set(io.key(0, c), { b: true }));
  vars.colW.set(0, 140); vars.colW.set(1, 260); vars.colW.set(3, 360); vars.freeze = true;
  (await import('../office/sheet')).openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: base, book: [data, vars] });
  const shown = d.rows.length - 1;
  into('Sheets (a Data sheet and a Variables sheet)'); came(`${shown.toLocaleString()} cases`, `${d.vars.length} variables with their labels`); fact('File label', d.label);
  if (shown < d.total) left(`${(d.total - shown).toLocaleString()} cases after the first ${shown.toLocaleString()}`);
  toast(`${d.kind} data: ${shown < d.total ? `the first ${shown.toLocaleString()} of ${d.total.toLocaleString()}` : shown.toLocaleString()} cases and ${d.vars.length} variables opened in Sheets. Their labels are on the Variables sheet.`);
}

async function openMobi(f: { name: string; bytes: Uint8Array }, base: string) {
  const { readMobi } = await import('./mobi');
  const { styleHtml } = await import('../office/markdown');
  const m = readMobi(f.bytes);
  fact('Title', m.title); left('pictures'); if (m.cut) left('the rest of the book (it is very long)');
  await doc(base, await styleHtml(`<h1>${esc(m.title)}</h1>${m.html}`), `${m.title} opened as a document${m.cut ? ' (the first part; the book is very long)' : ''}. Pictures are left out.`);
}
