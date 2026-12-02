// Files from other kinds of work, each opened as something PDFBrick edits. Every kind belongs to a pack; opening such a
// file turns its pack on (the toast says how to turn it off), since opening it says what work it is.
import { esc, toast } from '../app/dom';
import type { Prefs } from '../ui/settings';
import * as P from './parse';
import { newPassport, keepPassport, type Passport } from './passport';
import { routeOf, formatOf, looksLike, sniff, decodeText } from './registry';
import { runReader } from './run-reader';
import { unzipError } from './zip';

type Pack = 'packOffice' | 'packFinance' | 'packMaps' | 'packResearch' | 'packMedia' | 'packDev' | 'packNetwork';
const KINDS: { re: RegExp; kind: string; pack: Pack; open: (f: { name: string; bytes: Uint8Array }, base: string) => Promise<void> }[] = [
  { re: /\.ics$/i, kind: 'Calendar (iCalendar)', pack: 'packOffice', open: async (f, b) => { left('repeats beyond the first date (the Repeats column says which events repeat), reminders, attendees and time zones'); const c = await runReader('ics', f.bytes, f.name); cutShort(f, c.cut); await sheet(`${b} calendar`, c.rows, 'events'); } },
  { re: /\.vcf$/i, kind: 'Contacts (vCard)', pack: 'packOffice', open: async (f, b) => { left('photos, and notes past their first 300 characters'); const c = await runReader('vcf', f.bytes, f.name); cutShort(f, c.cut); await sheet(`${b} contacts`, c.rows, 'contacts'); } },
  { re: /\.epub$/i, kind: 'EPUB ebook', pack: 'packOffice', open: openEpub },
  { re: /\.(ofx|qfx)$/i, kind: 'Bank statement (OFX)', pack: 'packFinance', open: async (f, b) => { const { rows, currency } = await runReader('ofx', f.bytes, f.name); await money(b, rows, currency); } },
  { re: /\.qif$/i, kind: 'Bank statement (QIF)', pack: 'packFinance', open: async (f, b) => money(b, await runReader('qif', f.bytes, f.name), '') },
  { re: /\.(gpx|kml|geojson)$/i, kind: 'Map (GPX, KML or GeoJSON)', pack: 'packMaps', open: openMap },
  { re: /\.(bib|ris)$/i, kind: 'References (BibTeX or RIS)', pack: 'packResearch', open: openRefs },
  { re: /\.(fasta|fa|fna|faa|ffn)$/i, kind: 'Sequences (FASTA)', pack: 'packResearch', open: async (f, b) => sheet(`${b} sequences`, await runReader('fasta', f.bytes, f.name), 'sequences') },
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
  { re: /\.har$/i, kind: 'Browser network log (HAR)', pack: 'packNetwork', open: openHar },
  { re: /\.(graphml|gexf)$/i, kind: 'Graph (GraphML or GEXF)', pack: 'packDev', open: openGraph },
  { re: /\.opml$/i, kind: 'Outline (OPML)', pack: 'packOffice', open: openOpml },
  { re: /\.ged$/i, kind: 'Family tree (GEDCOM)', pack: 'packOffice', open: openGedcom },
  { re: /\.cbz$/i, kind: 'Comic book (CBZ)', pack: 'packMedia', open: openCbz },
  { re: /\.(camt|camt053)$/i, kind: 'Bank statement (CAMT.053)', pack: 'packFinance', open: openCamt },
];
export const SPECIAL = { test: (name: string) => routeOf(name) === 'special' };
export const PACK_NAMES: Record<Pack, string> = { packOffice: 'Office and everyday', packFinance: 'Finance', packMaps: 'Maps', packResearch: 'Research and science', packMedia: 'Media, 3D and scans', packDev: 'Developer', packNetwork: 'Network' };

const txt = (f: { bytes: Uint8Array }) => decodeText(f.bytes);

// the file being opened: its passport, filled in by the reader (what came in, what was left out)
let R: Passport | null = null;
const into = (where: string) => { if (R) R.into = where; };
const came = (...what: string[]) => { R?.imported.push(...what.filter(Boolean)); };
const left = (...what: string[]) => { R?.left.push(...what.filter(Boolean)); };
const fact = (k: string, v: string | number) => { if (R && v !== '' && v != null) R.facts.push([k, String(v)]); };
const note = (...what: string[]) => { R?.notes.push(...what.filter(Boolean)); };
export const MAX_FILE = 512 * 1024 * 1024;

/** A reader's own message ("no messages in it") is kept; a slip inside a damaged file becomes a plain sentence. */
export function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  // valid but nested thousands of levels deep (lists, quotes, tables in tables): not damage, and said so
  if (/maximum call stack|too much recursion/i.test(m)) { console.warn('[PDFBrick reader]', e); return 'it is nested too deeply to open here'; }
  // the unzip library's words (invalid distance, unexpected EOF) carry a number code
  if (typeof (e as { code?: unknown })?.code === 'number' && /^(unexpected EOF|invalid |unknown compression)/.test(m)) return unzipError(e).message;
  if (e instanceof RangeError || e instanceof TypeError || /out of (range|bounds)|offset|undefined|null|is not a function|Invalid array length/i.test(m)) {
    // the person sees a plain sentence; the real error stays in the console, so a bug in a reader can still be found
    console.warn('[PDFBrick reader]', e);
    return 'the file looks damaged or cut short';
  }
  return m.length > 200 ? `${m.slice(0, 200)}…` : m;
}

/** A file whose contents are not what its name says is refused with what it really looks like (a .pdf named .ofx). */
export function checkContents(f: { name: string; bytes: Uint8Array }) {
  const fmt = formatOf(f.name);
  if (!fmt || looksLike(fmt, f.bytes)) return;
  const real = sniff(f.bytes);
  throw new Error(real && real.id !== fmt.id ? `its contents are not ${fmt.name}; it looks like ${real.name} with the wrong name. Rename it to .${real.exts[0]} and open it again` : `its contents are not ${fmt.name} (it may be misnamed or damaged)`);
}

// one file is read at a time: each read has its own Cancel, and big files are not held in memory side by side
let queue: Promise<void> = Promise.resolve();
export function openSpecial(f: { name: string; bytes: Uint8Array }): Promise<void> {
  const run = queue.then(() => openOne(f));
  queue = run.catch(() => {});
  return run;
}

async function openOne(f: { name: string; bytes: Uint8Array }) {
  const k = KINDS.find(x => x.re.test(f.name));
  if (!k) return;
  R = newPassport(f, k.kind);
  const rep = R;
  // a big file shows what is being read, and can be stopped (the worker is ended; nothing is opened)
  const { progress, Cancelled } = await import('../app/progress');
  const { readingWith } = await import('./run-reader');
  const pg = progress(`Reading ${f.name}…`);
  readingWith(pg.signal);
  try {
    if (f.bytes.length > MAX_FILE) throw new Error('it is bigger than 512 MB, too big to open here');
    if (!f.bytes.length) throw new Error('the file is empty');
    checkContents(f);
    // the pack is turned on only for a file that is really of its kind
    await turnOn(k.pack);
    await k.open(f, f.name.replace(/\.[^.]+$/, ''));
  } catch (e) {
    if (e instanceof Cancelled) { rep.failed = 'stopped before it was read'; toast(`Stopped reading ${f.name}.`); }
    else { rep.failed = friendly(e); toast(`${f.name} could not be read: ${rep.failed}.`, 'bad'); }
  }
  finally { pg.done(); readingWith(undefined); R = null; keepPassport(rep); }
}

/** Turns a pack on the first time one of its files is opened, and says so once. */
export async function turnOn(pack: keyof Prefs) {
  const { state } = await import('../app/state');
  if ((state.prefs as unknown as Record<string, string>)[pack] === 'on') return;
  const { applyPrefs, savePrefs } = await import('../ui/settings');
  state.prefs = { ...state.prefs, [pack]: 'on' };
  applyPrefs(state.prefs); savePrefs(state.prefs);
  const name = (PACK_NAMES as Record<string, string>)[pack] ?? 'the';
  setTimeout(() => toast(`Turned on the ${name} pack for this kind of file. Settings ▸ Packs for your work turns it off.`), 600);
}

/** Rows read from a file, opened in Sheets. Text from the file stays text: a payee or memo that starts with = is never
 *  run as a formula. Rows from `ours` on are PDFBrick's own (the totals under a statement) and keep their formulas. */
export async function openRows(name: string, rows: string[][], ours = rows.length, money?: number) {
  const { jsonSheet } = await import('../office/json-table');
  const { key } = await import('../office/sheet-io');
  const s = jsonSheet(rows, name);
  for (let r = ours; r < rows.length; r++) rows[r].forEach((_, c) => { if (s.styles.get(key(r, c))?.fmt === 'text') s.styles.delete(key(r, c)); });
  // a statement's amounts and totals show their cents (0.10, not 0.1), unless the bank wrote more decimals (dinars)
  if (money !== undefined && rows.slice(1, ours).every(r => !/\.\d{3,}$/.test(r[money] ?? ''))) {
    for (let r = 1; r < rows.length; r++) if (rows[r][money] && s.styles.get(key(r, money))?.fmt !== 'text') s.styles.set(key(r, money), { ...s.styles.get(key(r, money)), fmt: 'number' });
  }
  (await import('../office/sheet')).openSheet(undefined, { id: `W${Date.now().toString(36)}`, name, book: [s] });
}

/** The most rows a reader of a text format opens in Sheets (as Parquet, statistics and HAR files stop at theirs). */
export const SHEET_ROWS = 100_000;

/** A file that ends part-way through: what was read opens, and the person is told the rest is missing. */
function cutShort(f: { name: string }, why: string) {
  if (!why) return;
  left(why.replace(/^the file is cut short: /, 'whatever came after the cut: '));
  setTimeout(() => toast(`${f.name}: ${why}.`, 'bad'), 400);
}

/** A huge file opens its first rows, and says so, rather than holding the window for a minute. */
function capRows(name: string, rows: P.Rows, what: string): P.Rows {
  const total = rows.length - 1;
  if (total <= SHEET_ROWS) return rows;
  left(`${(total - SHEET_ROWS).toLocaleString('en-US')} ${what} after the first ${SHEET_ROWS.toLocaleString('en-US')}`);
  setTimeout(() => toast(`${name}: the first ${SHEET_ROWS.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} ${what} opened.`, 'bad'), 400);
  return rows.slice(0, SHEET_ROWS + 1);
}

async function sheet(name: string, rows: P.Rows, what: string, count = rows.length - 1, ours = rows.length, money?: number) {
  if (rows.length < 2) throw new Error(`no ${what} in it`);
  if (ours === rows.length && rows.length > SHEET_ROWS + 1) { rows = capRows(name, rows, what); ours = rows.length; count = Math.min(count, SHEET_ROWS); }
  await openRows(name, rows, ours, money);
  into('Sheets'); came(`${count} ${what}`, `${rows[0].length} columns: ${rows[0].slice(0, 12).join(', ')}`);
  toast(`${count} ${what} opened in Sheets.`);
}

async function money(base: string, rows: P.Rows, currency: string) {
  if (rows.length < 2) throw new Error('no transactions in it');
  rows = capRows(`${base} transactions`, rows, 'transactions');
  // the money in and out, as formulas so they stay right when rows are changed
  const n = rows.length, col = 'C', count = n - 1, ci = rows[0].indexOf('Currency');
  const ccys = ci < 0 ? [] : [...new Set(rows.slice(1).map(r => r[ci]).filter(Boolean))];
  rows.push([]);
  if (ccys.length > 1) {
    // amounts in different currencies are never added together: one set of totals per currency
    const cc = String.fromCharCode(65 + ci), range = `${col}2:${col}${n}`, cur = `${cc}2:${cc}${n}`;
    for (const c of ccys) rows.push([`Money in (${c})`, '', `=SUMIFS(${range},${cur},"${c}",${range},">0")`], [`Money out (${c})`, '', `=SUMIFS(${range},${cur},"${c}",${range},"<0")`], [`Net (${c})`, '', `=SUMIFS(${range},${cur},"${c}")`]);
  } else {
    rows.push(['Money in', '', `=SUMIF(${col}2:${col}${n},">0")`], ['Money out', '', `=SUMIF(${col}2:${col}${n},"<0")`], ['Net', '', `=SUM(${col}2:${col}${n})`]);
    if (currency) rows.push(['Currency', '', currency]);
  }
  fact('Currency', currency || ccys.join(', ')); note('Money in, money out and net are formulas, so they stay right when rows change.');
  await sheet(`${base} transactions`, rows, 'transactions', count, n, 2);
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
  if (b.missing) left(`${b.missing} chapter${b.missing === 1 ? '' : 's'} listed in the book but missing from the file`);
  // (a book's web links stay links, as Markdown's do; links inside the book have no address to go to and become text)
  await doc(base, await styleHtml(`<h1>${esc(b.title)}</h1>${b.html}`, true),`${b.title}: ${b.chapters} chapter${b.chapters === 1 ? '' : 's'} opened as a document${b.cut ? ' (the first part; the book is very long)' : ''}. Pictures are left out.${b.missing ? ` ${b.missing} chapter${b.missing === 1 ? ' is' : 's are'} missing from the file.` : ''}`);
}

async function openRefs(f: { name: string; bytes: Uint8Array }, base: string) {
  const { refs, cut } = await runReader('refs', f.bytes, f.name);
  if (!refs.length) throw new Error(cut ? 'the file is cut short inside its first reference' : 'no references in it');
  if (cut) cutShort(f, 'the file is cut short: it ends part-way through its last reference, which was left out');
  refs.sort((a, b) => P.refLine(a).localeCompare(P.refLine(b)));
  const { styleHtml } = await import('../office/markdown');
  await doc(`${base} references`, await styleHtml(`${h('h1', 'References')}${refs.map(r => `<p style="padding-left:24px;text-indent:-24px">${esc(P.refLine(r))}</p>`).join('')}`),
    `${refs.length} references listed in APA style, sorted by author. Edit any of them like normal text.`);
}

async function openSubtitles(f: { name: string; bytes: Uint8Array }, base: string) {
  const cues = await runReader('subtitles', f.bytes, f.name);
  left('styling and positions of the subtitles');
  if (!cues.length) throw new Error('no subtitles in it');
  const { styleHtml } = await import('../office/markdown');
  const rows = cues.map(c => `<tr><td style="white-space:nowrap;color:#5B6270">${esc(c.start)}</td><td>${esc(c.text).replace(/\n/g, "<br>")}</td></tr>`).join('');
  await doc(`${base} transcript`, await styleHtml(`${h('h1', `${base} transcript`)}<table><tr><th>Time</th><th>Said</th></tr>${rows}</table>`),
    `${cues.length} lines of subtitles opened as a transcript.`);
}

async function openMap(f: { name: string; bytes: Uint8Array }, base: string) {
  // GeoJSON is read in the reader worker; GPX and KML need the page's XML parser
  let shapes: P.Shape[], bad = 0, badShapes = 0;
  if (/\.geojson$/i.test(f.name)) ({ shapes, bad, badShapes } = await runReader('geojson', f.bytes, f.name));
  else { const t = txt(f); shapes = /\.gpx$/i.test(f.name) ? P.gpx(t) : P.kml(t); bad = P.badPoints; badShapes = P.badShapes; }
  if (!shapes.length) throw new Error('no places, routes or areas in it');
  const { mapClip } = await import('./map');
  const { newBlankDrawing, placeClip } = await import('../workspaces/draw');
  await newBlankDrawing();
  const { clip, note: said } = mapClip(base, shapes);
  into('A drawing'); came(said.replace(/\.$/, '')); left('a background map (none offline)');
  if (badShapes) left(`${badShapes} shape${badShapes === 1 ? '' : 's'} whose coordinates could not be read; the rest of the map is drawn`);
  if (bad) left(`${bad} point${bad === 1 ? '' : 's'} that are not real places (missing or impossible coordinates); the rest of each route or area is drawn`);
  await placeClip(clip, said);
}

// ---------------------------------------------------------------- medium formats
async function open3d(f: { name: string; bytes: Uint8Array }, base: string) {
  const { view3d } = await import('./viewer');
  const m = await runReader('mesh', f.bytes, f.name);
  into('The 3D viewer (a picture can go into a drawing)'); came(`${(m.tri.length / 3).toLocaleString()} triangles`); left('materials, textures and colours of the model');
  if (m.skipped) left(`${m.skipped} triangle${m.skipped === 1 ? '' : 's'} where the file is damaged`);
  if (m.cut) left('whatever came after the point where the file is cut short (it has no endsolid line)');
  if (m.skipped || m.cut) toast(`${f.name}: ${m.cut ? 'the file is cut short, so part of the model may be missing' : `${m.skipped} damaged triangle${m.skipped === 1 ? ' was' : 's were'} left out`}.`, 'bad');
  if (m.notDrawn) { left(`${m.notDrawn} part${m.notDrawn === 1 ? '' : 's'} made of lines or points (only surfaces are drawn)`); toast(`${f.name}: ${m.notDrawn} part${m.notDrawn === 1 ? ' is' : 's are'} made of lines or points, which the 3D viewer does not draw.`, 'bad'); }
  await view3d(m, base);
}

async function openDxf(f: { name: string; bytes: Uint8Array }, base: string) {
  const d = await runReader('dxf', f.bytes, f.name);
  const { openDrawingPages } = await import('../office/newfile');
  await openDrawingPages(`${base}.pdf`, [{ w: d.w, h: d.h, page: d.page }]);
  const n = Object.values(d.counts).reduce((a, b) => a + b, 0) - d.skipped;
  into('A drawing'); came(`${n} items on ${d.layers.length} layers (${d.layers.slice(0, 10).join(', ')})`); fact('Units', d.units);
  Object.entries(d.counts).forEach(([t, c]) => fact(t, c));
  if (d.skipped) left(`${d.skipped} items: hatching, dimensions, pictures or others not drawn`);
  if (d.cut) { left('whatever came after the point where the file is cut short (it has no end marker)'); toast(`${f.name} looks cut short: it has no end marker, so items at the end may be missing.`, 'bad'); }
  if (d.damaged) left(`${d.damaged} item${d.damaged === 1 ? '' : 's'} with a coordinate that is not a number (the file is damaged there)`);
  if (d.turned) note(`${d.turned} text${d.turned === 1 ? ' is' : 's are'} turned in the file and drawn level here.`);
  toast(`${f.name}: ${n} item${n === 1 ? '' : 's'} on ${d.layers.length} layer${d.layers.length === 1 ? '' : 's'} opened in Draw, fitted to the page${d.units ? ` (drawn in ${d.units})` : ''}${d.skipped ? `. ${d.skipped} item${d.skipped === 1 ? '' : 's'} (hatching, dimensions, pictures) left out` : ''}.`);
}

async function openDicom(f: { name: string; bytes: Uint8Array }, base: string) {
  const { viewDicom } = await import('./viewer');
  const d = await runReader('dicom', f.bytes, f.name);
  into('The DICOM viewer (looking at, not diagnosis)'); came(`${d.tags.length} fields`, d.image ? `a ${d.image.w} × ${d.image.h} picture${d.image.frames > 1 ? `, ${d.image.frames} frames` : ''}` : '');
  if (!d.image) left(d.why);
  if (d.cut) { left(d.cut); toast(`${f.name} is cut short: ${d.cut}.`, 'bad'); }
  note('Patient details are hidden unless shown, and never go into the picture or the passport.');
  await viewDicom(d, base);
}

async function openNotebook(f: { name: string; bytes: Uint8Array }, base: string) {
  const { notebookToHtml } = await import('./notebook');
  const nb = await notebookToHtml(txt(f), base);
  fact('Language', nb.lang); note('Nothing in the notebook was run.');
  if (nb.shown < nb.cells) left(`${nb.cells - nb.shown} cells after the first ${nb.shown}`);
  if (nb.svgLeft) left(`${nb.svgLeft} SVG figure${nb.svgLeft === 1 ? '' : 's'} that could not be drawn here (the text written under ${nb.svgLeft === 1 ? 'it' : 'them'} is shown)`);
  // cleaned once more as a whole, as EPUB is: nothing from the file reaches the page unchecked
  const { sanitizeHtml } = await import('../text/sanitize');
  await doc(base, sanitizeHtml(nb.html), `${nb.title}: ${nb.shown < nb.cells ? `the first ${nb.shown} of ${nb.cells}` : nb.cells} cells opened as a document, ${nb.code} of them code${nb.pictures ? ` and ${nb.pictures} picture${nb.pictures === 1 ? '' : 's'}` : ''}. Nothing was run.`);
}

async function openParquet(f: { name: string; bytes: Uint8Array }, base: string) {
  const { MAX_ROWS } = await import('./parquet');
  const p = await runReader('parquet', f.bytes, f.name);
  if (p.rows.length < 2) throw new Error('no rows in it');
  await openRows(base, p.rows);
  into('Sheets'); came(`${Math.min(p.total, MAX_ROWS).toLocaleString()} rows`, `${p.columns} columns: ${p.rows[0].slice(0, 12).join(', ')}`);
  if (p.total > MAX_ROWS) left(`${(p.total - MAX_ROWS).toLocaleString()} rows after the first ${MAX_ROWS.toLocaleString()}`);
  toast(p.total > MAX_ROWS ? `The first ${MAX_ROWS.toLocaleString()} of ${p.total.toLocaleString()} rows opened in Sheets (${p.columns} columns).` : `${p.total.toLocaleString()} rows and ${p.columns} columns opened in Sheets.`);
}

async function openMail(f: { name: string; bytes: Uint8Array }, base: string) {
  const M = await import('./mail');
  const { styleHtml } = await import('../office/markdown');
  if (/\.eml$/i.test(f.name)) {
    const m = await runReader('eml', f.bytes, f.name);
    fact('Subject', m.subject); fact('From', m.from); fact('Date', m.date); left('scripts, links and remote pictures');
    if (m.attachments.length) left(`the attachments themselves (listed by name: ${m.attachments.map(a => a.name).join(', ')})`);
    if (m.cut) cutShort(f, 'the message is cut short (its last part never ends), so text or attachments after the cut are missing');
    await doc(base, await styleHtml(await M.mailHtml([m])), `${m.subject}: opened as a document${m.attachments.length ? `, with its ${m.attachments.length} attachment${m.attachments.length === 1 ? '' : 's'} listed` : ''}. Links and remote pictures are left out.`);
    return;
  }
  const { list, total } = await runReader('mbox', f.bytes, f.name);
  if (!list.length) throw new Error('no messages could be read');
  list.sort((a, b) => (a.when?.getTime() ?? 0) - (b.when?.getTime() ?? 0));
  const more = total > list.length ? ` (the first ${list.length} of ${total})` : '';
  if (total > list.length) left(`${total - list.length} messages (damaged, or after the first ${M.MAX_MESSAGES})`); left('scripts, links, remote pictures and attachments');
  const cutMsgs = list.filter(m => m.cut).length;
  if (cutMsgs) cutShort(f, `${cutMsgs === 1 ? 'a message is' : `${cutMsgs} messages are`} cut short, so text or attachments after the cut are missing`);
  // a message with no headers (an mbox cut just after a "From " line) is not shown as an empty one: it is left out, and said
  const damaged = Math.min(total, M.MAX_MESSAGES) - list.length;
  if (damaged > 0) setTimeout(() => toast(`${f.name}: ${damaged} message${damaged === 1 ? ' is' : 's are'} damaged or cut short and ${damaged === 1 ? 'was' : 'were'} left out.`, 'bad'), 400);
  if (list.length > 60) await sheet(`${base} messages`, M.mailRows(list), `messages${more}`, list.length);
  else await doc(base, await styleHtml(await M.mailHtml(list)), `${list.length} message${list.length === 1 ? '' : 's'}${more} opened as a document, oldest first, with a list at the top.`);
}

async function openPsd(f: { name: string; bytes: Uint8Array }, base: string) {
  const p = await runReader('psd', f.bytes, f.name);
  into('The picture viewer (it can go into a drawing)'); came(p.rgba ? `the flattened picture, ${p.w} × ${p.h}` : '', `${p.layers.length} layer names`); left('the layers as separate pictures, effects and text layers'); if (p.why) left(p.why);
  const { viewPicture } = await import('./viewer');
  await viewPicture(base, p.rgba ? { rgba: p.rgba, w: p.w, h: p.h } : null,
    [['Size', `${p.w} × ${p.h}`], ['Colour', `${p.mode}, ${p.depth} bits`], ['Layers', p.layers.length ? `${p.layers.length}: ${p.layers.slice(0, 40).join(', ')}${p.layers.length > 40 ? '…' : ''}` : 'none (one flat picture)']],
    'The flattened picture Photoshop keeps in the file. Layers are listed but not edited here.', p.why);
}

async function openRaw(f: { name: string; bytes: Uint8Array }, base: string) {
  const { readExif } = await import('./exif');
  const { jpegs: found, exif: fromRaw } = await runReader('raw', f.bytes, f.name);
  const jpeg = found[0] ? f.bytes.subarray(found[0].at, found[0].at + found[0].len) : undefined;
  // the camera details: from the RAW file itself when it is TIFF-based, else from its preview
  const ex = Object.keys(fromRaw).length ? fromRaw : jpeg ? safe(() => readExif(jpeg)) : null;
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
  const d = await runReader('stats', f.bytes, f.name);
  if (d.rows.length < 2) throw new Error('no cases in it');
  const io = await import('../office/sheet-io');
  const data = io.newSheet('Data'), vars = io.newSheet('Variables');
  // (text that starts with = is marked Text, so it is shown, never run as a formula)
  d.rows.forEach((r, ri) => r.forEach((v, ci) => { if (v !== '') data.cells.set(io.key(ri, ci), v); if (v.startsWith('=')) data.styles.set(io.key(ri, ci), { fmt: 'text' }); }));
  d.rows[0].forEach((_, ci) => data.styles.set(io.key(0, ci), { b: true }));
  data.freeze = true;
  const vrows = [['Variable', 'Label', 'Type', 'Value labels'], ...d.vars.map(v => [v.name, v.label, v.type, v.values])];
  vrows.forEach((r, ri) => r.forEach((v, ci) => { if (v) vars.cells.set(io.key(ri, ci), v); }));
  [0, 1, 2, 3].forEach(c => vars.styles.set(io.key(0, c), { b: true }));
  vars.colW.set(0, 140); vars.colW.set(1, 260); vars.colW.set(3, 360); vars.freeze = true;
  (await import('../office/sheet')).openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: base, book: [data, vars] });
  const shown = d.rows.length - 1;
  into('Sheets (a Data sheet and a Variables sheet)'); came(`${shown.toLocaleString()} cases`, `${d.vars.length} variables with their labels`); fact('File label', d.label);
  // a file cut short has fewer cases than its header claims: that is not the same as the 20,000 limit
  if (d.cut) { left(`the file ends after ${shown.toLocaleString()} of the ${d.total.toLocaleString()} cases its header lists; the rest are not in the file`); toast(`${f.name} is cut short: only ${shown.toLocaleString()} of ${d.total.toLocaleString()} cases are in it.`, 'bad'); }
  else if (shown < d.total) left(`${(d.total - shown).toLocaleString()} cases after the first ${shown.toLocaleString()}`);
  toast(`${d.kind} data: ${shown < d.total ? `the first ${shown.toLocaleString()} of ${d.total.toLocaleString()}` : shown.toLocaleString()} cases and ${d.vars.length} variables opened in Sheets. Their labels are on the Variables sheet.`);
}

async function openMobi(f: { name: string; bytes: Uint8Array }, base: string) {
  const { styleHtml } = await import('../office/markdown');
  const m = await runReader('mobi', f.bytes, f.name);
  fact('Title', m.title); left('pictures'); if (m.cut) left('the rest of the book (it is very long)');
  await doc(base, await styleHtml(`<h1>${esc(m.title)}</h1>${m.html}`), `${m.title} opened as a document${m.cut ? ' (the first part; the book is very long)' : ''}. Pictures are left out.`);
}

// ---------------------------------------------------------------- HAR, graphs, outlines, family trees, comics, CAMT
async function drawClip(clip: import('../draw/features').Clip, said: string) {
  const { newBlankDrawing, placeClip } = await import('../workspaces/draw');
  await newBlankDrawing();
  await placeClip(clip, said);
}

async function openHar(f: { name: string; bytes: Uint8Array }, base: string) {
  const C = await import('./cheap'), D = await import('./cheap-draw');
  const h = await runReader('har', f.bytes, f.name);
  if (!h.entries.length) throw new Error('no requests in it');
  const failed = h.entries.filter(e => !e.status || e.status >= 400).length, slow = [...h.entries].sort((a, b) => b.total - a.total)[0];
  const bytes = h.entries.reduce((a, e) => a + e.size, 0), hosts = new Set(h.entries.map(e => e.host)).size;
  fact('Recorded by', h.creator); fact('Pages', h.pages.join(', ')); fact('Requests', h.total); fact('Failed (no answer or 4xx/5xx)', failed);
  fact('Hosts', hosts); fact('Downloaded', `${(bytes / 1048576).toFixed(2)} MB`); fact('Slowest', `${Math.round(slow.total)} ms: ${slow.host}${slow.path}`.slice(0, 120));
  left(...h.dropped);
  if (h.total > h.entries.length) left(`${(h.total - h.entries.length).toLocaleString()} requests after the first ${C.HAR_MAX.toLocaleString()}`);
  if (h.entries.length > D.WATERFALL_MAX) note(`The waterfall shows the first ${D.WATERFALL_MAX} requests; the sheet has them all.`);
  // the sheet first: if the drawing fails, the requests are open and the passport says what is missing
  await sheet(`${base} requests`, C.harRows(h), 'requests');
  await drawClip(D.harWaterfall(`${base}: request waterfall`, h), '');
  into('Sheets (every request) and a drawing (the waterfall)');
  toast(`${h.entries.length.toLocaleString()} requests opened in Sheets${failed ? `, ${failed} failed` : ''}, with a waterfall drawing behind it.`);
}

async function openGraph(f: { name: string; bytes: Uint8Array }, base: string) {
  const D = await import('./cheap-draw');
  const g = await runReader('graph', f.bytes, f.name);
  if (!g.nodes.length) throw new Error('no nodes in it');
  const { clip, laid, drawn, linked } = D.graphClip(base, g);
  // the counts are the file's own, not those of the first nodes and edges read
  const nodes = Math.max(g.totalNodes ?? 0, g.nodes.length), edges = Math.max(g.totalEdges ?? 0, g.edges.length);
  fact('Format', g.kind); fact('Nodes', nodes.toLocaleString('en-US')); fact('Edges', edges.toLocaleString('en-US')); fact('Direction', g.directed ? 'directed (arrows)' : 'undirected');
  fact('Layout', laid === 'file' ? 'the positions saved in the file' : laid === 'spring' ? 'laid out by PDFBrick (spring layout)' : 'a circle (too many nodes for a spring layout)');
  if (drawn < nodes) left(`${(nodes - drawn).toLocaleString('en-US')} nodes after the first ${drawn}, and their edges`);
  if (g.more) note(`The file holds ${g.more + 1} graphs; they are drawn together on one page.`);
  left('styles of nodes and edges, and attributes other than name and group');
  await drawClip(clip, '');
  // edges are counted as drawn, and the ones that were not are listed
  if (linked < edges) left(`${(edges - linked).toLocaleString('en-US')} edges that join nodes not drawn, or past the first 4,000 links`);
  if (g.cut) cutShort(f, `the file is cut short (it ends inside <${g.cut}>), so nodes and edges after the cut are missing`);
  into('A drawing'); came(`${drawn} nodes`, `${linked} edges`);
  toast(`${g.kind} graph: ${drawn} node${drawn === 1 ? '' : 's'} and ${linked} edge${linked === 1 ? '' : 's'} opened in Draw as boxes and links you can move.`);
}

async function openOpml(f: { name: string; bytes: Uint8Array }, base: string) {
  const { styleHtml } = await import('../office/markdown'), C = await import('./cheap');
  const o = await runReader('opml', f.bytes, f.name);
  type O = (typeof o.items)[number];
  const list = (xs: O[]): string => (xs.length ? `<ul>${xs.map(x => `<li>${x.url ? `${esc(x.text || x.url)} <span style="color:#5B6270">(${esc(x.url)}${x.site ? `, website ${esc(x.site)}` : ''})</span>` : esc(x.text)}${x.note ? `<br><span style="color:#5B6270">${esc(x.note)}</span>` : ''}${list(x.kids)}</li>`).join('')}</ul>` : '');
  fact('Title', o.title); fact('Items', o.count);
  if (o.cut) left(`${o.cut} item${o.cut === 1 ? '' : 's'} nested more than ${C.OPML_DEPTH} levels deep`);
  if (o.unclosed) cutShort(f, `the file is cut short (it ends inside <${o.unclosed}>), so items after the cut are missing`);
  await doc(base, await styleHtml(`<h1>${esc(o.title)}</h1>${list(o.items)}`), `${o.title}: ${o.count} outline item${o.count === 1 ? '' : 's'} opened as a document with nested lists.`);
}

async function openGedcom(f: { name: string; bytes: Uint8Array }, base: string) {
  const C = await import('./cheap'), D = await import('./cheap-draw'), io = await import('../office/sheet-io');
  const g = await runReader('gedcom', f.bytes, f.name);
  const { people, families } = C.gedcomRows(g);
  const mk = (name: string, rows: string[][], widths: number[]) => {
    const s = io.newSheet(name);
    rows.forEach((r, ri) => r.forEach((v, ci) => { if (v) s.cells.set(io.key(ri, ci), v); if (v.startsWith('=')) s.styles.set(io.key(ri, ci), { fmt: 'text' }); }));
    rows[0].forEach((_, ci) => s.styles.set(io.key(0, ci), { ...s.styles.get(io.key(0, ci)), b: true })); widths.forEach((w, c) => s.colW.set(c, w)); s.freeze = true;
    return s;
  };
  const { clip, drawn } = D.treeClip(`${base} family tree`, g);
  (await import('../office/sheet')).openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: base, book: [mk('People', people, [70, 200, 50, 110, 180, 110, 160, 160, 220]), mk('Families', families, [70, 180, 180, 110, 360])] });
  // the sheets are open by now: a tree that cannot be drawn is said, and the file still counts as opened
  let tree = true;
  try { await drawClip(clip, ''); } catch (e) { tree = false; left(`the tree drawing (it could not be made: ${friendly(e)})`); }
  fact('Made with', g.source); fact('People', g.people.length); fact('Families', g.families.length);
  if (drawn < g.people.length) left(`${g.people.length - drawn} people from the tree drawing (all of them are in the sheet)`);
  left('sources, notes, pictures and events other than birth, death and marriage');
  if (g.cut) cutShort(f, 'the file is cut short (it has no 0 TRLR end line), so people and families after the cut are missing');
  note('Family trees name living people: share the file and the sheet with care.');
  into('Sheets (People and Families) and a drawing (the tree)'); came(`${g.people.length} people`, `${g.families.length} families`);
  toast(`${g.people.length} people in ${g.families.length} famil${g.families.length === 1 ? 'y' : 'ies'} opened in Sheets${tree ? ', with the tree drawn behind it' : '; the tree could not be drawn'}.`, tree ? 'ok' : 'bad');
}

async function openCbz(f: { name: string; bytes: Uint8Array }, base: string) {
  const c = await runReader('cbz', f.bytes, f.name);
  const { PDFDocument } = await import('pdf-lib');
  const { embedPicture, drawPicture } = await import('../tools/convert/images-to-pdf');
  const pdf = await PDFDocument.create();
  const bad: string[] = [];
  for (const p of c.pages) {
    try {
      const pic = await embedPicture(pdf, p.name, p.bytes);
      // a picture at 96 dpi, upright as its EXIF orientation says, held to at most 20 inches on its long side
      const k = Math.min(0.75, 1440 / Math.max(pic.w, pic.h)), w = pic.w * k, h = pic.h * k;
      drawPicture(pdf.addPage([w, h]), pic, 0, 0, w, h);
    } catch { bad.push(p.name.split('/').pop()!); }
  }
  if (!pdf.getPageCount()) throw new Error('none of its pictures could be read');
  if (c.title) pdf.setTitle(c.title);
  fact('Title', c.title); fact('Pages', pdf.getPageCount());
  if (bad.length) left(`${bad.length} pictures that could not be read (${bad.slice(0, 5).join(', ')})`);
  if (c.skipped.length) left(`other files in the archive (${c.skipped.slice(0, 6).join(', ')})`);
  const { openFiles } = await import('../app/actions');
  await openFiles([{ name: `${base}.pdf`, bytes: await pdf.save() }]);
  into('A PDF'); came(`${pdf.getPageCount()} pages, in name order`);
  toast(`${c.title || base}: ${pdf.getPageCount()} pages opened as a PDF${bad.length ? `; ${bad.length} picture${bad.length === 1 ? '' : 's'} could not be read` : ''}.`);
}

async function openCamt(f: { name: string; bytes: Uint8Array }, base: string) {
  const c = await runReader('camt', f.bytes, f.name);
  fact('Account', c.account); fact('Statements', c.statements); fact('Period', [c.from, c.to].filter(Boolean).join(' to '));
  if (c.accounts.length > 1) note(`The file holds statements for ${c.accounts.length} accounts (${c.accounts.join(', ')}); each row says its account, and balances are not added across them.`);
  if (c.currencies.length > 1) note(`The amounts are in ${c.currencies.length} currencies (${c.currencies.join(', ')}); each row says its currency, so total them per currency.`);
  if (c.info) left(`${c.info} entr${c.info === 1 ? 'y' : 'ies'} marked for information only (never booked)`);
  if (c.noAmount) left(`${c.noAmount} entr${c.noAmount === 1 ? 'y' : 'ies'} with no amount, or no credit or debit mark, in the file (they were not guessed)`);
  if (c.opening !== null) fact('Opening balance', c.opening.toFixed(2)); if (c.closing !== null) fact('Closing balance', c.closing.toFixed(2));
  if (c.pending) left(`${c.pending} entries not yet booked (pending)`);
  left('the full account number (only its last four characters are shown)');
  if (c.opening !== null && c.closing !== null && c.statements === 1) {
    const net = c.rows.slice(1).reduce((a, r) => a + Number(r[2]), 0), off = Math.round((c.opening + net - c.closing) * 100) / 100;
    note(off ? `Opening balance plus the booked entries is ${(c.opening + net).toFixed(2)}, ${Math.abs(off).toFixed(2)} ${off > 0 ? 'more' : 'less'} than the closing balance: entries may be missing from the file.` : 'Opening balance plus the booked entries matches the closing balance.');
  }
  await money(base, c.rows, c.currency);
}
