// Files from other kinds of work, each opened as something PDFBrick edits. Every kind belongs to a pack; opening such a
// file turns its pack on (the toast says how to turn it off), since opening it says what work it is.
import { esc, toast } from '../app/dom';
import type { Prefs } from '../ui/settings';
import * as P from './parse';

type Pack = 'packOffice' | 'packFinance' | 'packMaps' | 'packResearch' | 'packMedia' | 'packDev';
const KINDS: { re: RegExp; pack: Pack; open: (f: { name: string; bytes: Uint8Array }, base: string) => Promise<void> }[] = [
  { re: /\.ics$/i, pack: 'packOffice', open: async (f, b) => sheet(`${b} calendar`, P.icsRows(txt(f)), 'events') },
  { re: /\.vcf$/i, pack: 'packOffice', open: async (f, b) => sheet(`${b} contacts`, P.vcfRows(txt(f)), 'contacts') },
  { re: /\.epub$/i, pack: 'packOffice', open: openEpub },
  { re: /\.(ofx|qfx)$/i, pack: 'packFinance', open: async (f, b) => { const { rows, currency } = P.ofxRows(txt(f)); await money(b, rows, currency); } },
  { re: /\.qif$/i, pack: 'packFinance', open: async (f, b) => money(b, P.qifRows(txt(f)), '') },
  { re: /\.(gpx|kml|geojson)$/i, pack: 'packMaps', open: openMap },
  { re: /\.(bib|ris)$/i, pack: 'packResearch', open: openRefs },
  { re: /\.(fasta|fa|fna|faa|ffn)$/i, pack: 'packResearch', open: async (f, b) => sheet(`${b} sequences`, P.fastaRows(txt(f)), 'sequences') },
  { re: /\.(srt|vtt)$/i, pack: 'packMedia', open: openSubtitles },
  { re: /\.(stl|obj|glb)$/i, pack: 'packMedia', open: open3d },
  { re: /\.dxf$/i, pack: 'packMedia', open: openDxf },
  { re: /\.(dcm|dicom)$/i, pack: 'packMedia', open: openDicom },
  { re: /\.ipynb$/i, pack: 'packDev', open: openNotebook },
  { re: /\.parquet$/i, pack: 'packDev', open: openParquet },
  { re: /\.(eml|mbox)$/i, pack: 'packOffice', open: openMail },
  { re: /\.(psd|psb)$/i, pack: 'packMedia', open: openPsd },
  { re: /\.(cr2|cr3|nef|nrw|arw|srf|sr2|dng|orf|rw2|raf|pef|srw|3fr|iiq|erf|kdc|mrw|x3f)$/i, pack: 'packMedia', open: openRaw },
  { re: /\.(sav|zsav|dta)$/i, pack: 'packResearch', open: openStats },
  { re: /\.(mobi|azw|azw3|prc)$/i, pack: 'packOffice', open: openMobi },
];
export const SPECIAL = new RegExp(`\\.(ics|vcf|epub|ofx|qfx|qif|gpx|kml|geojson|bib|ris|fasta|fa|fna|faa|ffn|srt|vtt|stl|obj|glb|dxf|dcm|dicom|ipynb|parquet|eml|mbox|psd|psb|cr2|cr3|nef|nrw|arw|srf|sr2|dng|orf|rw2|raf|pef|srw|3fr|iiq|erf|kdc|mrw|x3f|sav|zsav|dta|mobi|azw|azw3|prc)$`, 'i');
export const PACK_NAMES: Record<Pack, string> = { packOffice: 'Office and everyday', packFinance: 'Finance', packMaps: 'Maps', packResearch: 'Research and science', packMedia: 'Media, 3D and scans', packDev: 'Developer' };

const txt = (f: { bytes: Uint8Array }) => new TextDecoder().decode(f.bytes).replace(/^﻿/, '');

export async function openSpecial(f: { name: string; bytes: Uint8Array }) {
  const k = KINDS.find(x => x.re.test(f.name));
  if (!k) return;
  await turnOn(k.pack);
  try { await k.open(f, f.name.replace(/\.[^.]+$/, '')); }
  catch (e) { toast(`${f.name} could not be read: ${(e as Error).message}`, 'bad'); }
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
  toast(`${count} ${what} opened in Sheets.`);
}

async function money(base: string, rows: P.Rows, currency: string) {
  if (rows.length < 2) throw new Error('no transactions in it');
  // the money in and out, as formulas so they stay right when rows are changed
  const n = rows.length, col = 'C', count = n - 1;
  rows.push([], ['Money in', '', `=SUMIF(${col}2:${col}${n},">0")`], ['Money out', '', `=SUMIF(${col}2:${col}${n},"<0")`], ['Net', '', `=SUM(${col}2:${col}${n})`]);
  if (currency) rows.push(['Currency', '', currency]);
  await sheet(`${base} transactions`, rows, 'transactions', count);
}

async function doc(name: string, html: string, note: string) {
  const { newDocument } = await import('../office/newfile');
  await newDocument(undefined, html, `${name}.pdf`);
  toast(note);
}
const h = (tag: 'h1' | 'h2', text: string) => `<${tag} data-style="${tag}">${esc(text)}</${tag}>`;

async function openEpub(f: { name: string; bytes: Uint8Array }, base: string) {
  const { epubToHtml } = await import('./epub');
  const { styleHtml } = await import('../office/markdown');
  const b = epubToHtml(f.bytes);
  if (!b.html) throw new Error('no chapters with text');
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
  const { clip, note } = mapClip(base, shapes);
  await placeClip(clip, note);
}

// ---------------------------------------------------------------- medium formats
async function open3d(f: { name: string; bytes: Uint8Array }, base: string) {
  const { readMesh } = await import('./mesh');
  const { view3d } = await import('./viewer');
  await view3d(readMesh(f.name, f.bytes), base);
}

async function openDxf(f: { name: string; bytes: Uint8Array }, base: string) {
  const { readDxf } = await import('./dxf');
  const d = readDxf(txt(f));
  const { openDrawingPages } = await import('../office/newfile');
  await openDrawingPages(`${base}.pdf`, [{ w: d.w, h: d.h, page: d.page }]);
  const n = Object.values(d.counts).reduce((a, b) => a + b, 0) - d.skipped;
  toast(`${f.name}: ${n} item${n === 1 ? '' : 's'} on ${d.layers.length} layer${d.layers.length === 1 ? '' : 's'} opened in Draw, fitted to the page${d.units ? ` (drawn in ${d.units})` : ''}${d.skipped ? `. ${d.skipped} item${d.skipped === 1 ? '' : 's'} (hatching, dimensions, pictures) left out` : ''}.`);
}

async function openDicom(f: { name: string; bytes: Uint8Array }, base: string) {
  const { readDicom } = await import('./dicom');
  const { viewDicom } = await import('./viewer');
  await viewDicom(readDicom(f.bytes), base);
}

async function openNotebook(f: { name: string; bytes: Uint8Array }, base: string) {
  const { notebookToHtml } = await import('./notebook');
  const nb = await notebookToHtml(txt(f), base);
  await doc(base, nb.html, `${nb.title}: ${nb.cells} cells opened as a document, ${nb.code} of them code${nb.pictures ? ` and ${nb.pictures} picture${nb.pictures === 1 ? '' : 's'}` : ''}. Nothing was run.`);
}

async function openParquet(f: { name: string; bytes: Uint8Array }, base: string) {
  const { readParquet, MAX_ROWS } = await import('./parquet');
  const p = await readParquet(f.bytes);
  if (p.rows.length < 2) throw new Error('no rows in it');
  const { toDelimited } = await import('../office/sheet-io');
  const { newSpreadsheet } = await import('../office/newfile');
  await newSpreadsheet({ name: `${base}.csv`, bytes: new TextEncoder().encode(toDelimited(p.rows)) });
  toast(p.total > MAX_ROWS ? `The first ${MAX_ROWS.toLocaleString()} of ${p.total.toLocaleString()} rows opened in Sheets (${p.columns} columns).` : `${p.total.toLocaleString()} rows and ${p.columns} columns opened in Sheets.`);
}

async function openMail(f: { name: string; bytes: Uint8Array }, base: string) {
  const M = await import('./mail');
  const { styleHtml } = await import('../office/markdown');
  if (/\.eml$/i.test(f.name)) {
    const m = await M.readMessage(f.bytes);
    await doc(base, await styleHtml(await M.mailHtml([m])), `${m.subject}: opened as a document${m.attachments.length ? `, with its ${m.attachments.length} attachment${m.attachments.length === 1 ? '' : 's'} listed` : ''}. Links and remote pictures are left out.`);
    return;
  }
  const { messages, total } = M.splitMbox(f.bytes);
  const list: Awaited<ReturnType<typeof M.readMessage>>[] = [];
  for (const raw of messages) { try { list.push(await M.readMessage(raw)); } catch { /* a damaged message is skipped */ } }
  if (!list.length) throw new Error('no messages could be read');
  list.sort((a, b) => (a.when?.getTime() ?? 0) - (b.when?.getTime() ?? 0));
  const more = total > list.length ? ` (the first ${list.length} of ${total})` : '';
  if (list.length > 60) await sheet(`${base} messages`, M.mailRows(list), `messages${more}`, list.length);
  else await doc(base, await styleHtml(await M.mailHtml(list)), `${list.length} message${list.length === 1 ? '' : 's'}${more} opened as a document, oldest first, with a list at the top.`);
}

async function openPsd(f: { name: string; bytes: Uint8Array }, base: string) {
  const { readPsd } = await import('./psd');
  const p = readPsd(f.bytes);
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
  toast(`${d.kind} data: ${shown < d.total ? `the first ${shown.toLocaleString()} of ${d.total.toLocaleString()}` : shown.toLocaleString()} cases and ${d.vars.length} variables opened in Sheets. Their labels are on the Variables sheet.`);
}

async function openMobi(f: { name: string; bytes: Uint8Array }, base: string) {
  const { readMobi } = await import('./mobi');
  const { styleHtml } = await import('../office/markdown');
  const m = readMobi(f.bytes);
  await doc(base, await styleHtml(`<h1>${esc(m.title)}</h1>${m.html}`), `${m.title} opened as a document${m.cut ? ' (the first part; the book is very long)' : ''}. Pictures are left out.`);
}
