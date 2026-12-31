// Files from other kinds of work, each opened as something PDFBrick edits. Every kind belongs to a pack; opening such a
// file turns its pack on (the toast says how to turn it off), since opening it says what work it is.
import { esc, toast } from '../app/dom';
import { t, tn, currentLang } from '../i18n/i18n';
import type { Prefs } from '../ui/settings';
import * as P from './parse';
import { newPassport, keepPassport, type Passport } from './passport';
import { routeOf, formatOf, decodeText } from './registry';
import { kit } from '../core/kit';
import { runReader } from './run-reader';
import { unzipError } from './zip';

type Pack = 'packOffice' | 'packFinance' | 'packMaps' | 'packResearch' | 'packMedia' | 'packDev' | 'packNetwork';
const KINDS: { re: RegExp; kind: () => string; pack: Pack; open: (f: { name: string; bytes: Uint8Array }, base: string) => Promise<void> }[] = [
  { re: /\.ics$/i, kind: () => t('Calendar (iCalendar)'), pack: 'packOffice', open: async (f, b) => { left(t('repeats beyond the first date (the Repeats column says which events repeat), reminders, attendees and time zones')); const c = await runReader('ics', f.bytes, f.name); cutShort(f, c.cut); await sheet(t('{name} calendar', { name: b }), c.rows, EVENTS); } },
  { re: /\.vcf$/i, kind: () => t('Contacts (vCard)'), pack: 'packOffice', open: async (f, b) => { left(t('photos, and notes past their first 300 characters')); const c = await runReader('vcf', f.bytes, f.name); cutShort(f, c.cut); await sheet(t('{name} contacts', { name: b }), c.rows, CONTACTS); } },
  { re: /\.epub$/i, kind: () => t('EPUB ebook'), pack: 'packOffice', open: openEpub },
  { re: /\.(ofx|qfx)$/i, kind: () => t('Bank statement (OFX)'), pack: 'packFinance', open: async (f, b) => { const { rows, currency } = await runReader('ofx', f.bytes, f.name); await money(b, rows, currency); } },
  { re: /\.qif$/i, kind: () => t('Bank statement (QIF)'), pack: 'packFinance', open: async (f, b) => money(b, await runReader('qif', f.bytes, f.name), '') },
  { re: /\.(gpx|kml|geojson)$/i, kind: () => t('Map (GPX, KML or GeoJSON)'), pack: 'packMaps', open: openMap },
  { re: /\.(bib|ris)$/i, kind: () => t('References (BibTeX or RIS)'), pack: 'packResearch', open: openRefs },
  { re: /\.(fasta|fa|fna|faa|ffn)$/i, kind: () => t('Sequences (FASTA)'), pack: 'packResearch', open: async (f, b) => sheet(t('{name} sequences', { name: b }), await runReader('fasta', f.bytes, f.name), SEQUENCES) },
  { re: /\.(srt|vtt)$/i, kind: () => t('Subtitles'), pack: 'packMedia', open: openSubtitles },
  { re: /\.(stl|obj|glb)$/i, kind: () => t('3D model'), pack: 'packMedia', open: open3d },
  { re: /\.dxf$/i, kind: () => t('CAD drawing (DXF)'), pack: 'packMedia', open: openDxf },
  { re: /\.(dcm|dicom)$/i, kind: () => t('Medical image (DICOM)'), pack: 'packMedia', open: openDicom },
  { re: /\.ipynb$/i, kind: () => t('Jupyter notebook'), pack: 'packDev', open: openNotebook },
  { re: /\.parquet$/i, kind: () => t('Parquet data'), pack: 'packDev', open: openParquet },
  { re: /\.(eml|mbox)$/i, kind: () => t('Mail'), pack: 'packOffice', open: openMail },
  { re: /\.(x?html?|mht(ml)?)$/i, kind: () => t('Web page'), pack: 'packOffice', open: openWebPage },
  { re: /\.(heic|heif|hif)$/i, kind: () => t('iPhone photo (HEIC)'), pack: 'packMedia', open: openPhotoFile },
  { re: /\.tiff?$/i, kind: () => t('Picture (TIFF)'), pack: 'packMedia', open: openPhotoFile },
  { re: /\.(psd|psb)$/i, kind: () => t('Photoshop picture'), pack: 'packMedia', open: openPhotoFile },
  { re: /\.(cr2|cr3|nef|nrw|arw|srf|sr2|dng|orf|rw2|raf|pef|srw|3fr|iiq|erf|kdc|mrw|x3f)$/i, kind: () => t('Camera RAW photo'), pack: 'packMedia', open: openPhotoFile },
  { re: /\.(sav|zsav|dta)$/i, kind: () => t('Statistics data (SPSS or Stata)'), pack: 'packResearch', open: openStats },
  { re: /\.(mobi|azw|azw3|prc)$/i, kind: () => t('MOBI ebook'), pack: 'packOffice', open: openMobi },
  { re: /\.(sqlite3?|db3)$/i, kind: () => t('SQLite database'), pack: 'packOffice', open: async f => { into(t('Database')); const D = await import('../workspaces/database'); D.openDatabase(); await D.importFile(f); } },
  { re: /\.har$/i, kind: () => t('Browser network log (HAR)'), pack: 'packNetwork', open: openHar },
  { re: /\.(graphml|gexf)$/i, kind: () => t('Graph (GraphML or GEXF)'), pack: 'packDev', open: openGraph },
  { re: /\.opml$/i, kind: () => t('Outline (OPML)'), pack: 'packOffice', open: openOpml },
  { re: /\.ged$/i, kind: () => t('Family tree (GEDCOM)'), pack: 'packOffice', open: openGedcom },
  { re: /\.cbz$/i, kind: () => t('Comic book (CBZ)'), pack: 'packMedia', open: openCbz },
  { re: /\.(camt|camt053)$/i, kind: () => t('Bank statement (CAMT.053)'), pack: 'packFinance', open: openCamt },
];
export const SPECIAL = { test: (name: string) => routeOf(name) === 'special' };
export const PACK_NAMES: Record<Pack, string> = { packOffice: 'Office and everyday', packFinance: 'Finance', packMaps: 'Maps', packResearch: 'Research and science', packMedia: 'Media, 3D and scans', packDev: 'Developer', packNetwork: 'Network' };

const txt = (f: { bytes: Uint8Array }) => decodeText(f.bytes);
/** A count in the chosen language's way of writing numbers. */
const num = (n: number) => n.toLocaleString(currentLang());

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
  if (/maximum call stack|too much recursion/i.test(m)) { console.warn('[PDFBrick reader]', e); return t('it is nested too deeply to open here'); }
  // the unzip library's words (invalid distance, unexpected EOF) carry a number code
  if (typeof (e as { code?: unknown })?.code === 'number' && /^(unexpected EOF|invalid |unknown compression)/.test(m)) return unzipError(e).message;
  if (e instanceof RangeError || e instanceof TypeError || /out of (range|bounds)|offset|undefined|null|is not a function|Invalid array length/i.test(m)) {
    // the person sees a plain sentence; the real error stays in the console, so a bug in a reader can still be found
    console.warn('[PDFBrick reader]', e);
    return t('the file looks damaged or cut short');
  }
  // a reader's message is in English when it was read in the reader worker (which has no language): it is shown in
  // the chosen language when it is one of the listed sentences
  const said = t(m);
  return said.length > 200 ? `${said.slice(0, 200)}…` : said;
}

/** A file whose contents are not what its name says is refused with what it really looks like (a .pdf named .ofx). */
export async function checkContents(f: { name: string; bytes: Uint8Array }): Promise<void> {
  const fmt = formatOf(f.name), is = await kit.identify(f.name, f.bytes, { quick: true });
  /* (an empty file is said to be empty by whoever reads it, but where a start is asked for it has none) */
  if (!fmt || (is.ok ? is.fits : !fmt.magic && !fmt.starts)) return;
  /* (named only when its first bytes say it: the root of an XML file is told while opening, in trueName) */
  const found = is.ok && is.opensAs ? formatOf(`x.${is.opensAs}`) : undefined, real = found?.magic ? found : undefined;
  throw new Error(real && real.id !== fmt.id ? t('its contents are not {format}; it looks like {real} with the wrong name. Rename it to .{ext} and open it again', { format: fmt.name, real: real.name, ext: real.exts[0] }) : t('its contents are not {format} (it may be misnamed or damaged)', { format: fmt.name }));
}

// one file is read at a time: each read has its own Cancel, and big files are not held in memory side by side
let queue: Promise<void> = Promise.resolve();
/** Opens one file of a pack's kind, after those asked for before it; false when it could not be read (which was said). */
export function openSpecial(f: { name: string; bytes: Uint8Array }): Promise<boolean> {
  const run = queue.then(() => openOne(f));
  queue = run.then(() => {}, () => {});
  return run;
}

async function openOne(f: { name: string; bytes: Uint8Array }): Promise<boolean> {
  const k = KINDS.find(x => x.re.test(f.name));
  if (!k) return false;
  R = newPassport(f, k.kind());
  const rep = R;
  // a big file shows what is being read, and can be stopped (the worker is ended; nothing is opened)
  const { progress, Cancelled } = await import('../app/progress');
  const { readingWith } = await import('./run-reader');
  const pg = progress(t('Reading {name}…', { name: f.name }));
  readingWith(pg.signal);
  try {
    if (f.bytes.length > MAX_FILE) throw new Error(t('it is bigger than 512 MB, too big to open here'));
    if (!f.bytes.length) throw new Error(t('the file is empty'));
    await checkContents(f);
    // the pack is turned on only for a file that is really of its kind
    await turnOn(k.pack);
    await k.open(f, f.name.replace(/\.[^.]+$/, ''));
  } catch (e) {
    if (e instanceof Cancelled) { rep.failed = t('stopped before it was read'); toast(t('Stopped reading {name}.', { name: f.name })); }
    else { rep.failed = friendly(e); toast(t('{name} could not be read: {why}.', { name: f.name, why: rep.failed }), 'bad'); }
  }
  finally { pg.done(); readingWith(undefined); R = null; keepPassport(rep); }
  return !rep.failed;
}

/** Turns a pack on the first time one of its files is opened, and says so once. */
export async function turnOn(pack: keyof Prefs) {
  const { state } = await import('../app/state');
  if ((state.prefs as unknown as Record<string, string>)[pack] === 'on') return;
  const { applyPrefs, savePrefs } = await import('../ui/settings');
  state.prefs = { ...state.prefs, [pack]: 'on' };
  applyPrefs(state.prefs); savePrefs(state.prefs);
  const name = (PACK_NAMES as Record<string, string>)[pack];
  setTimeout(() => toast(name ? t('Turned on the {pack} pack for this kind of file. Settings ▸ Packs for your work turns it off.', { pack: t(name) }) : t('Turned on the pack for this kind of file. Settings ▸ Packs for your work turns it off.')), 600);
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
function cutShort(f: { name: string }, said: string) {
  if (!said) return;
  // (a reader's words come from the reader worker in English, and are shown in the chosen language when listed)
  const why = t(said);
  left(why.replace(/^the file is cut short: /, 'whatever came after the cut: '));
  setTimeout(() => toast(t('{name}: {why}.', { name: f.name, why }), 'bad'), 400);
}

/** A huge file opens its first rows, and says so, rather than holding the window for a minute. */
function capRows(name: string, rows: P.Rows, what: What): P.Rows {
  const total = rows.length - 1;
  if (total <= SHEET_ROWS) return rows;
  left(what.after(total - SHEET_ROWS, num(SHEET_ROWS)));
  setTimeout(() => toast(what.firstOf(name, num(SHEET_ROWS), num(total)), 'bad'), 400);
  return rows.slice(0, SHEET_ROWS + 1);
}

/** What a sheet's rows are, in whole sentences (each language words its own counts): none in the file, how many came
 *  in, the toast, and the passport and toast lines when only the first rows open. */
interface What { none: () => string; came: (n: number) => string; opened: (n: number) => string; after: (n: number, first: string) => string; firstOf: (name: string, first: string, total: string) => string }
const EVENTS: What = {
  none: () => t('no events in it'), came: n => tn(n, '{n} event', '{n} events', { n: num(n) }),
  opened: n => tn(n, '{n} event opened in Sheets.', '{n} events opened in Sheets.', { n: num(n) }),
  after: (n, first) => tn(n, '{n} event after the first {first}', '{n} events after the first {first}', { n: num(n), first }),
  firstOf: (name, first, total) => t('{name}: the first {first} of {total} events opened.', { name, first, total }),
};
const CONTACTS: What = {
  none: () => t('no contacts in it'), came: n => tn(n, '{n} contact', '{n} contacts', { n: num(n) }),
  opened: n => tn(n, '{n} contact opened in Sheets.', '{n} contacts opened in Sheets.', { n: num(n) }),
  after: (n, first) => tn(n, '{n} contact after the first {first}', '{n} contacts after the first {first}', { n: num(n), first }),
  firstOf: (name, first, total) => t('{name}: the first {first} of {total} contacts opened.', { name, first, total }),
};
const SEQUENCES: What = {
  none: () => t('no sequences in it'), came: n => tn(n, '{n} sequence', '{n} sequences', { n: num(n) }),
  opened: n => tn(n, '{n} sequence opened in Sheets.', '{n} sequences opened in Sheets.', { n: num(n) }),
  after: (n, first) => tn(n, '{n} sequence after the first {first}', '{n} sequences after the first {first}', { n: num(n), first }),
  firstOf: (name, first, total) => t('{name}: the first {first} of {total} sequences opened.', { name, first, total }),
};
const TRANSACTIONS: What = {
  none: () => t('no transactions in it'), came: n => tn(n, '{n} transaction', '{n} transactions', { n: num(n) }),
  opened: n => tn(n, '{n} transaction opened in Sheets.', '{n} transactions opened in Sheets.', { n: num(n) }),
  after: (n, first) => tn(n, '{n} transaction after the first {first}', '{n} transactions after the first {first}', { n: num(n), first }),
  firstOf: (name, first, total) => t('{name}: the first {first} of {total} transactions opened.', { name, first, total }),
};
const REQUESTS: What = {
  none: () => t('no requests in it'), came: n => tn(n, '{n} request', '{n} requests', { n: num(n) }),
  opened: n => tn(n, '{n} request opened in Sheets.', '{n} requests opened in Sheets.', { n: num(n) }),
  after: (n, first) => tn(n, '{n} request after the first {first}', '{n} requests after the first {first}', { n: num(n), first }),
  firstOf: (name, first, total) => t('{name}: the first {first} of {total} requests opened.', { name, first, total }),
};
/** Messages from an mbox; when only the first of them could be read, every line says so. */
const messagesOf = (total: number): What => ({
  none: () => t('no messages in it'),
  came: n => total > n ? tn(n, '{n} message (the first {n} of {total})', '{n} messages (the first {n} of {total})', { n: num(n), total: num(total) }) : tn(n, '{n} message', '{n} messages', { n: num(n) }),
  opened: n => total > n ? tn(n, '{n} message (the first {n} of {total}) opened in Sheets.', '{n} messages (the first {n} of {total}) opened in Sheets.', { n: num(n), total: num(total) }) : tn(n, '{n} message opened in Sheets.', '{n} messages opened in Sheets.', { n: num(n) }),
  after: (n, first) => tn(n, '{n} message after the first {first}', '{n} messages after the first {first}', { n: num(n), first }),
  firstOf: (name, first, all) => t('{name}: the first {first} of {total} messages opened.', { name, first, total: all }),
});

async function sheet(name: string, rows: P.Rows, what: What, count = rows.length - 1, ours = rows.length, money?: number) {
  if (rows.length < 2) throw new Error(what.none());
  if (ours === rows.length && rows.length > SHEET_ROWS + 1) { rows = capRows(name, rows, what); ours = rows.length; count = Math.min(count, SHEET_ROWS); }
  await openRows(name, rows, ours, money);
  into(t('Sheets')); came(what.came(count), tn(rows[0].length, '{n} column: {names}', '{n} columns: {names}', { names: rows[0].slice(0, 12).join(', ') }));
  toast(what.opened(count));
}

async function money(base: string, rows: P.Rows, currency: string) {
  if (rows.length < 2) throw new Error(t('no transactions in it'));
  rows = capRows(t('{name} transactions', { name: base }), rows, TRANSACTIONS);
  // the money in and out, as formulas so they stay right when rows are changed
  const n = rows.length, col = 'C', count = n - 1, ci = rows[0].indexOf('Currency');
  const ccys = ci < 0 ? [] : [...new Set(rows.slice(1).map(r => r[ci]).filter(Boolean))];
  rows.push([]);
  if (ccys.length > 1) {
    // amounts in different currencies are never added together: one set of totals per currency
    const cc = String.fromCharCode(65 + ci), range = `${col}2:${col}${n}`, cur = `${cc}2:${cc}${n}`;
    for (const c of ccys) rows.push([t('Money in ({currency})', { currency: c }), '', `=SUMIFS(${range},${cur},"${c}",${range},">0")`], [t('Money out ({currency})', { currency: c }), '', `=SUMIFS(${range},${cur},"${c}",${range},"<0")`], [t('Net ({currency})', { currency: c }), '', `=SUMIFS(${range},${cur},"${c}")`]);
  } else {
    rows.push([t('Money in'), '', `=SUMIF(${col}2:${col}${n},">0")`], [t('Money out'), '', `=SUMIF(${col}2:${col}${n},"<0")`], [t('Net'), '', `=SUM(${col}2:${col}${n})`]);
    if (currency) rows.push([t('Currency'), '', currency]);
  }
  fact(t('Currency'), currency || ccys.join(', ')); note(t('Money in, money out and net are formulas, so they stay right when rows change.'));
  await sheet(t('{name} transactions', { name: base }), rows, TRANSACTIONS, count, n, 2);
}

async function doc(name: string, html: string, message: string) {
  const { newDocument } = await import('../office/newfile');
  await newDocument(undefined, html, `${name}.pdf`);
  into(t('A Write document')); came(message.replace(/\.$/, ''));
  toast(message);
}
const h = (tag: 'h1' | 'h2', text: string) => `<${tag} data-style="${tag}">${esc(text)}</${tag}>`;

async function openEpub(f: { name: string; bytes: Uint8Array }, base: string) {
  const { epubToHtml } = await import('./epub');
  const { styleHtml } = await import('../office/markdown');
  const b = epubToHtml(f.bytes);
  if (!b.html) throw new Error(t('no chapters with text'));
  fact(t('Title'), b.title); left(t('pictures')); if (b.cut) left(t('the rest of the book (it is very long)'));
  if (b.missing) left(tn(b.missing, '{n} chapter listed in the book but missing from the file', '{n} chapters listed in the book but missing from the file'));
  // (a book's web links stay links, as Markdown's do; links inside the book have no address to go to and become text)
  const opened = b.cut ? tn(b.chapters, '{title}: {n} chapter opened as a document (the first part; the book is very long). Pictures are left out.', '{title}: {n} chapters opened as a document (the first part; the book is very long). Pictures are left out.', { title: b.title })
    : tn(b.chapters, '{title}: {n} chapter opened as a document. Pictures are left out.', '{title}: {n} chapters opened as a document. Pictures are left out.', { title: b.title });
  await doc(base, await styleHtml(`<h1>${esc(b.title)}</h1>${b.html}`, true), b.missing ? `${opened} ${tn(b.missing, '{n} chapter is missing from the file.', '{n} chapters are missing from the file.')}` : opened);
}

/* a reference file fills Research (its sources, ready to cite in Write), and Research opens on them */
async function openRefs(f: { name: string; bytes: Uint8Array }, _base: string) {
  const { readRefs } = await import('../research/formats');
  if (!readRefs(decodeText(f.bytes)).length) throw new Error(t('no references in it'));
  const R = await import('../workspaces/research');
  await R.addFiles([f]);
  R.openResearch();
}

async function openSubtitles(f: { name: string; bytes: Uint8Array }, base: string) {
  const cues = await runReader('subtitles', f.bytes, f.name);
  left(t('styling and positions of the subtitles'));
  if (!cues.length) throw new Error(t('no subtitles in it'));
  const { styleHtml } = await import('../office/markdown');
  const rows = cues.map(c => `<tr><td style="white-space:nowrap;color:#5B6270">${esc(c.start)}</td><td>${esc(c.text).replace(/\n/g, "<br>")}</td></tr>`).join('');
  await doc(t('{name} transcript', { name: base }), await styleHtml(`${h('h1', t('{name} transcript', { name: base }))}<table><tr><th>${esc(t('Time'))}</th><th>${esc(t('Said'))}</th></tr>${rows}</table>`),
    tn(cues.length, '{n} line of subtitles opened as a transcript.', '{n} lines of subtitles opened as a transcript.'));
}

async function openMap(f: { name: string; bytes: Uint8Array }, base: string) {
  // GeoJSON is read in the reader worker; GPX and KML need the page's XML parser
  let shapes: P.Shape[], bad = 0, badShapes = 0;
  if (/\.geojson$/i.test(f.name)) ({ shapes, bad, badShapes } = await runReader('geojson', f.bytes, f.name));
  else { const t = txt(f); shapes = /\.gpx$/i.test(f.name) ? P.gpx(t) : P.kml(t); bad = P.badPoints; badShapes = P.badShapes; }
  if (!shapes.length) throw new Error(t('no places, routes or areas in it'));
  const { mapClip } = await import('./map');
  const { newBlankDrawing, placeClip } = await import('../workspaces/draw');
  await newBlankDrawing();
  const { clip, note: said } = mapClip(base, shapes);
  into(t('A drawing')); came(said.replace(/\.$/, '')); left(t('a background map (none offline)'));
  if (badShapes) left(tn(badShapes, '{n} shape whose coordinates could not be read; the rest of the map is drawn', '{n} shapes whose coordinates could not be read; the rest of the map is drawn'));
  if (bad) left(tn(bad, '{n} point that is not a real place (missing or impossible coordinates); the rest of each route or area is drawn', '{n} points that are not real places (missing or impossible coordinates); the rest of each route or area is drawn'));
  await placeClip(clip, said);
}

// ---------------------------------------------------------------- medium formats
async function open3d(f: { name: string; bytes: Uint8Array }, base: string) {
  const { view3d } = await import('./viewer');
  const m = await runReader('mesh', f.bytes, f.name);
  into(t('The 3D viewer (a picture can go into a drawing)')); came(tn(m.tri.length / 3, '{n} triangle', '{n} triangles', { n: num(m.tri.length / 3) })); left(t('materials, textures and colours of the model'));
  if (m.skipped) left(tn(m.skipped, '{n} triangle where the file is damaged', '{n} triangles where the file is damaged'));
  if (m.cut) left(t('whatever came after the point where the file is cut short (it has no endsolid line)'));
  if (m.skipped || m.cut) toast(m.cut ? t('{name}: the file is cut short, so part of the model may be missing.', { name: f.name }) : tn(m.skipped ?? 0, '{name}: {n} damaged triangle was left out.', '{name}: {n} damaged triangles were left out.', { name: f.name }), 'bad');
  if (m.notDrawn) { left(tn(m.notDrawn, '{n} part made of lines or points (only surfaces are drawn)', '{n} parts made of lines or points (only surfaces are drawn)')); toast(tn(m.notDrawn, '{name}: {n} part is made of lines or points, which the 3D viewer does not draw.', '{name}: {n} parts are made of lines or points, which the 3D viewer does not draw.', { name: f.name }), 'bad'); }
  await view3d(m, base);
}

async function openDxf(f: { name: string; bytes: Uint8Array }, base: string) {
  const d = await runReader('dxf', f.bytes, f.name);
  const { openDrawingPages } = await import('../office/newfile');
  await openDrawingPages(`${base}.pdf`, [{ w: d.w, h: d.h, page: d.page }]);
  const n = Object.values(d.counts).reduce((a, b) => a + b, 0) - d.skipped;
  into(t('A drawing')); came(t('{n} items on {layers} layers ({names})', { n, layers: d.layers.length, names: d.layers.slice(0, 10).join(', ') })); fact(t('Units'), d.units);
  Object.entries(d.counts).forEach(([t, c]) => fact(t, c));
  if (d.skipped) left(tn(d.skipped, '{n} item: hatching, dimensions, pictures or others not drawn', '{n} items: hatching, dimensions, pictures or others not drawn'));
  if (d.cut) { left(t('whatever came after the point where the file is cut short (it has no end marker)')); toast(t('{name} looks cut short: it has no end marker, so items at the end may be missing.', { name: f.name }), 'bad'); }
  if (d.damaged) left(tn(d.damaged, '{n} item with a coordinate that is not a number (the file is damaged there)', '{n} items with a coordinate that is not a number (the file is damaged there)'));
  if (d.turned) note(tn(d.turned, '{n} text is turned in the file and drawn level here.', '{n} texts are turned in the file and drawn level here.'));
  // (the sentence has three counts: the items, the layers and what was left out, each worded by its own count)
  const items = tn(n, '{n} item', '{n} items'), layers = tn(d.layers.length, '{n} layer', '{n} layers');
  const opened = d.units ? t('{name}: {items} on {layers} opened in Draw, fitted to the page (drawn in {units}).', { name: f.name, items, layers, units: d.units }) : t('{name}: {items} on {layers} opened in Draw, fitted to the page.', { name: f.name, items, layers });
  toast(d.skipped ? `${opened} ${tn(d.skipped, '{n} item (hatching, dimensions, pictures) was left out.', '{n} items (hatching, dimensions, pictures) were left out.')}` : opened);
}

async function openDicom(f: { name: string; bytes: Uint8Array }, base: string) {
  const { viewDicom } = await import('./viewer');
  const d = await runReader('dicom', f.bytes, f.name);
  into(t('The DICOM viewer (looking at, not diagnosis)')); came(tn(d.tags.length, '{n} field', '{n} fields'), d.image ? (d.image.frames > 1 ? t('a {w} × {h} picture, {frames} frames', { w: d.image.w, h: d.image.h, frames: d.image.frames }) : t('a {w} × {h} picture', { w: d.image.w, h: d.image.h })) : '');
  if (!d.image) left(t(d.why));
  if (d.cut) { left(t(d.cut)); toast(t('{name} is cut short: {why}.', { name: f.name, why: t(d.cut) }), 'bad'); }
  note(t('Patient details are hidden unless shown, and never go into the picture or the passport.'));
  await viewDicom(d, base);
}

async function openNotebook(f: { name: string; bytes: Uint8Array }, base: string) {
  const { notebookToHtml } = await import('./notebook');
  const nb = await notebookToHtml(txt(f), base);
  fact(t('Language'), nb.lang); note(t('Nothing in the notebook was run.'));
  if (nb.shown < nb.cells) left(tn(nb.cells - nb.shown, '{n} cell after the first {first}', '{n} cells after the first {first}', { first: nb.shown }));
  if (nb.otherLeft) left(tn(nb.otherLeft, '{n} output in a kind not shown here (a widget, LaTeX or the like)', '{n} outputs in kinds not shown here (widgets, LaTeX or the like)'));
  if (nb.svgLeft) left(tn(nb.svgLeft, '{n} SVG figure that could not be drawn here (the text written under it is shown)', '{n} SVG figures that could not be drawn here (the text written under them is shown)'));
  // cleaned once more as a whole, as EPUB is: nothing from the file reaches the page unchecked
  const { sanitizeHtml } = await import('../text/sanitize');
  const cells = nb.shown < nb.cells ? t('{title}: the first {shown} of {cells} cells opened as a document, {code} of them code', { title: nb.title, shown: nb.shown, cells: nb.cells, code: nb.code })
    : tn(nb.cells, '{title}: {n} cell opened as a document, {code} of them code', '{title}: {n} cells opened as a document, {code} of them code', { title: nb.title, code: nb.code });
  await doc(base, sanitizeHtml(nb.html), nb.pictures ? tn(nb.pictures, '{cells} and {n} picture. Nothing was run.', '{cells} and {n} pictures. Nothing was run.', { cells }) : t('{cells}. Nothing was run.', { cells }));
}

async function openParquet(f: { name: string; bytes: Uint8Array }, base: string) {
  const { MAX_ROWS } = await import('./parquet');
  const p = await runReader('parquet', f.bytes, f.name);
  if (p.rows.length < 2) throw new Error(t('no rows in it'));
  await openRows(base, p.rows);
  const rowsIn = Math.min(p.total, MAX_ROWS);
  into(t('Sheets')); came(tn(rowsIn, '{n} row', '{n} rows', { n: num(rowsIn) }), tn(p.columns, '{n} column: {names}', '{n} columns: {names}', { names: p.rows[0].slice(0, 12).join(', ') }));
  if (p.total > MAX_ROWS) left(tn(p.total - MAX_ROWS, '{n} row after the first {first}', '{n} rows after the first {first}', { n: num(p.total - MAX_ROWS), first: num(MAX_ROWS) }));
  toast(p.total > MAX_ROWS ? tn(p.columns, 'The first {first} of {total} rows opened in Sheets ({n} column).', 'The first {first} of {total} rows opened in Sheets ({n} columns).', { first: num(MAX_ROWS), total: num(p.total) }) : tn(p.columns, '{rows} and {n} column opened in Sheets.', '{rows} and {n} columns opened in Sheets.', { rows: tn(p.total, '{n} row', '{n} rows', { n: num(p.total) }) }));
}

async function openMail(f: { name: string; bytes: Uint8Array }, base: string) {
  const M = await import('./mail');
  const { styleHtml } = await import('../office/markdown');
  if (/\.eml$/i.test(f.name)) {
    const m = await runReader('eml', f.bytes, f.name);
    fact(t('Subject'), m.subject); fact(t('From'), m.from); fact(t('Date'), m.date); left(t('scripts, links and remote pictures'));
    if (m.attachments.length) left(t('the attachments themselves (listed by name: {names})', { names: m.attachments.map(a => a.name).join(', ') }));
    if (m.cut) cutShort(f, t('the message is cut short (its last part never ends), so text or attachments after the cut are missing'));
    await doc(base, await styleHtml(await M.mailHtml([m])), m.attachments.length ? tn(m.attachments.length, '{subject}: opened as a document, with its {n} attachment listed. Links and remote pictures are left out.', '{subject}: opened as a document, with its {n} attachments listed. Links and remote pictures are left out.', { subject: m.subject }) : t('{subject}: opened as a document. Links and remote pictures are left out.', { subject: m.subject }));
    return;
  }
  const { list, total } = await runReader('mbox', f.bytes, f.name);
  if (!list.length) throw new Error(t('no messages could be read'));
  list.sort((a, b) => (a.when?.getTime() ?? 0) - (b.when?.getTime() ?? 0));
  if (total > list.length) left(tn(total - list.length, '{n} message (damaged, or after the first {first})', '{n} messages (damaged, or after the first {first})', { first: M.MAX_MESSAGES })); left(t('scripts, links, remote pictures and attachments'));
  const cutMsgs = list.filter(m => m.cut).length;
  if (cutMsgs) cutShort(f, cutMsgs === 1 ? t('a message is cut short, so text or attachments after the cut are missing') : t('{n} messages are cut short, so text or attachments after the cut are missing', { n: cutMsgs }));
  // a message with no headers (an mbox cut just after a "From " line) is not shown as an empty one: it is left out, and said
  const damaged = Math.min(total, M.MAX_MESSAGES) - list.length;
  if (damaged > 0) setTimeout(() => toast(tn(damaged, '{name}: {n} message is damaged or cut short and was left out.', '{name}: {n} messages are damaged or cut short and were left out.', { name: f.name }), 'bad'), 400);
  if (list.length > 60) await sheet(t('{name} messages', { name: base }), M.mailRows(list), messagesOf(total), list.length);
  else await doc(base, await styleHtml(await M.mailHtml(list)), total > list.length
    ? tn(list.length, '{n} message (the first {n} of {total}) opened as a document, oldest first, with a list at the top.', '{n} messages (the first {n} of {total}) opened as a document, oldest first, with a list at the top.', { total })
    : tn(list.length, '{n} message opened as a document, oldest first, with a list at the top.', '{n} messages opened as a document, oldest first, with a list at the top.'));
}

/** A saved web page as a Write document. Read inertly (nothing on it runs, nothing is fetched): its menus and hidden
 *  parts are left out, its words, headings, lists, tables and links come in, and so do the pictures it carries
 *  inside the file; a picture kept elsewhere (next to it, or on the web) is named as left out. */
async function openWebPage(f: { name: string; bytes: Uint8Array }, base: string) {
  const { styleHtml } = await import('../office/markdown');
  const { pageDoc } = await import('./webpage-doc');
  const page = await runReader('webpage', f.bytes, f.name);
  const p = await pageDoc(page.html);
  if (!p.html) throw new Error(t('there is no text on the page'));
  fact(t('Title'), p.title);
  left(t('scripts, menus and how the page looked (its styles)'));
  if (p.away) left(tn(p.away, '{n} picture kept outside the file', '{n} pictures kept outside the file'));
  if (p.unshown) left(tn(p.unshown, '{n} picture in the file that could not be shown', '{n} pictures in the file that could not be shown'));
  if (p.drawings) left(tn(p.drawings, '{n} drawing made in the page itself (SVG)', '{n} drawings made in the page itself (SVG)'));
  if (page.single && page.inside) came(tn(page.inside, '{n} picture saved inside the page', '{n} pictures saved inside the page'));
  const name = base;
  const msg = p.away
    ? tn(p.away, '{name} opened as a document. {n} picture kept outside the file is left out; nothing on the page ran.', '{name} opened as a document. {n} pictures kept outside the file are left out; nothing on the page ran.', { name })
    : t('{name} opened as a document. Nothing on the page ran.', { name });
  await doc(base, await styleHtml(p.html, true), msg);
}

/** A photo in the picture viewer, with what it says about itself beside: an iPhone's (HEIC), the flattened picture of a
 *  Photoshop file, or the preview a camera keeps in a RAW file. The kit reads it. */
async function openPhotoFile(f: { name: string; bytes: Uint8Array }, base: string) {
  const { photoCanvas, photoError } = await import('../core/photo'), { readingSignal } = await import('./run-reader'), signal = readingSignal();
  const i = await kit.photoInfo(f.bytes, { signal }); if (!i.ok) throw photoError(i.error);
  /* (shown in a window: 16 million pixels are more than any screen has, and a large photo has 100) */
  const fits = i.width * i.height > 16_000_000 ? Math.floor(Math.sqrt(16_000_000 * i.width / i.height)) : undefined;
  let pic: import('../core/photo').OnCanvas | null = null, why = '';
  try { pic = await photoCanvas(f.bytes, fits, { signal }); } catch (e) { if (signal?.aborted || i.kind !== 'psd' && !(i.kind === 'raw' && !i.width)) throw e; why = i.kind === 'raw' ? t('This RAW file has no preview picture inside that can be shown.') : (e as Error).message; }
  const size = { w: i.width, h: i.height }, layers = i.details.Layers ? i.details.Layers.split('\n') : [], psd = i.kind === 'psd', raw = i.kind === 'raw';
  into(t('The picture viewer (it can go into a drawing)')); if (pic) came(psd ? t('the flattened picture, {w} × {h}', size) : raw ? t("the camera's preview picture, {w} × {h}", size) : t('the main picture, {w} × {h}', size));
  const facts: [string, string][] = psd ? [[t('Size'), `${i.width} × ${i.height}`], [t('Colour'), t('{mode}, {depth} bits', { mode: i.details.Colour, depth: i.details.Depth })], [t('Layers'), layers.length ? `${layers.length}: ${layers.slice(0, 40).join(', ')}${layers.length > 40 ? '…' : ''}` : t('none (one flat picture)')]]
    : [[t('File'), f.name], ...(i.width ? [[t('Size'), `${i.width} × ${i.height}`] as [string, string]] : []), ...Object.entries(i.details).filter(([k]) => !['Orientation', 'Width', 'Height'].includes(k))];
  if (psd) { came(tn(layers.length, '{n} layer name', '{n} layer names')); left(t('the layers as separate pictures, effects and text layers')); if (why) left(why); }
  else { facts.slice(1).forEach(([k, v]) => fact(k, v)); if (raw) left(t('the RAW sensor data itself (it is not developed here)')); else if (i.others) left(t('its other pictures (a burst, a depth map)')); if (i.gain) left(t('its extra brightness for HDR screens')); }
  const told = pic?.said ?? '';
  const { viewPicture } = await import('./viewer');
  await viewPicture(base, pic?.canvas ?? null, facts, psd ? t('The flattened picture Photoshop keeps in the file. Layers are listed but not edited here.') : raw ? t('The preview the camera saved inside the RAW file: what it showed on its own screen. It is not developed from the RAW data.') : t('The photo the right way up, in the colours of this screen. The file is not changed.') + (fits ? ` ${t('It is shown and saved smaller here: {w} × {h}.', { w: pic?.canvas.width ?? 0, h: pic?.canvas.height ?? 0 })}` : '') + (told ? ` ${told}` : ''), why);
}

async function openStats(f: { name: string; bytes: Uint8Array }, base: string) {
  const d = await runReader('stats', f.bytes, f.name);
  if (d.rows.length < 2) throw new Error(t('no cases in it'));
  const io = await import('../office/sheet-io');
  const data = io.newSheet(t('Data')), vars = io.newSheet(t('Variables'));
  // (text that starts with = is marked Text, so it is shown, never run as a formula)
  d.rows.forEach((r, ri) => r.forEach((v, ci) => { if (v !== '') data.cells.set(io.key(ri, ci), v); if (v.startsWith('=')) data.styles.set(io.key(ri, ci), { fmt: 'text' }); }));
  d.rows[0].forEach((_, ci) => data.styles.set(io.key(0, ci), { b: true }));
  data.freeze = true;
  const vrows = [[t('Variable'), t('Label'), t('Type'), t('Value labels')], ...d.vars.map(v => [v.name, v.label, v.type, v.values])];
  vrows.forEach((r, ri) => r.forEach((v, ci) => { if (v) vars.cells.set(io.key(ri, ci), v); if (v.startsWith('=')) vars.styles.set(io.key(ri, ci), { fmt: 'text' }); }));
  [0, 1, 2, 3].forEach(c => vars.styles.set(io.key(0, c), { b: true }));
  vars.colW.set(0, 140); vars.colW.set(1, 260); vars.colW.set(3, 360); vars.freeze = true;
  (await import('../office/sheet')).openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: base, book: [data, vars] });
  const shown = d.rows.length - 1;
  into(t('Sheets (a Data sheet and a Variables sheet)')); came(tn(shown, '{n} case', '{n} cases', { n: num(shown) }), tn(d.vars.length, '{n} variable with its label', '{n} variables with their labels')); fact(t('File label'), d.label);
  // a file cut short has fewer cases than its header claims: that is not the same as the 20,000 limit
  if (d.cut) { left(t('the file ends after {shown} of the {total} cases its header lists; the rest are not in the file', { shown: num(shown), total: num(d.total) })); toast(t('{name} is cut short: only {shown} of {total} cases are in it.', { name: f.name, shown: num(shown), total: num(d.total) }), 'bad'); }
  else if (d.partial) left(t('the last case: the file ends part-way through it'));
  else if (shown < d.total) left(tn(d.total - shown, '{n} case after the first {first}', '{n} cases after the first {first}', { n: num(d.total - shown), first: num(shown) }));
  toast(shown < d.total ? tn(d.vars.length, '{kind} data: the first {shown} of {total} cases and {n} variable opened in Sheets. Their labels are on the Variables sheet.', '{kind} data: the first {shown} of {total} cases and {n} variables opened in Sheets. Their labels are on the Variables sheet.', { kind: d.kind, shown: num(shown), total: num(d.total) })
    : tn(d.vars.length, '{kind} data: {cases} and {n} variable opened in Sheets. Their labels are on the Variables sheet.', '{kind} data: {cases} and {n} variables opened in Sheets. Their labels are on the Variables sheet.', { kind: d.kind, cases: tn(shown, '{n} case', '{n} cases', { n: num(shown) }) }));
}

async function openMobi(f: { name: string; bytes: Uint8Array }, base: string) {
  const { styleHtml } = await import('../office/markdown');
  const m = await runReader('mobi', f.bytes, f.name);
  fact(t('Title'), m.title); left(t('pictures')); if (m.cut) left(t('the rest of the book (it is very long)')); if (m.short) left(t('the end of the book (the file is cut short)'));
  await doc(base, await styleHtml(`<h1>${esc(m.title)}</h1>${m.html}`), m.cut ? t('{title} opened as a document (the first part; the book is very long). Pictures are left out.', { title: m.title }) : t('{title} opened as a document. Pictures are left out.', { title: m.title }));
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
  if (!h.entries.length) throw new Error(t('no requests in it'));
  const failed = h.entries.filter(e => !e.status || e.status >= 400).length, slow = [...h.entries].sort((a, b) => b.total - a.total)[0];
  const bytes = h.entries.reduce((a, e) => a + e.size, 0), hosts = new Set(h.entries.map(e => e.host)).size;
  fact(t('Recorded by'), h.creator); fact(t('Pages'), h.pages.join(', ')); fact(t('Requests'), h.total); fact(t('Failed (no answer or 4xx/5xx)'), failed);
  fact(t('Hosts'), hosts); fact(t('Downloaded'), `${(bytes / 1048576).toFixed(2)} MB`); fact(t('Slowest'), `${Math.round(slow.total)} ms: ${slow.host}${slow.path}`.slice(0, 120));
  left(...h.dropped.map(x => t(x)));
  if (h.total > h.entries.length) left(tn(h.total - h.entries.length, '{n} request after the first {first}', '{n} requests after the first {first}', { n: num(h.total - h.entries.length), first: num(C.HAR_MAX) }));
  if (h.entries.length > D.WATERFALL_MAX) note(t('The waterfall shows the first {n} requests; the sheet has them all.', { n: D.WATERFALL_MAX }));
  // the sheet first: if the drawing fails, the requests are open and the passport says what is missing
  await sheet(t('{name} requests', { name: base }), C.harRows(h), REQUESTS);
  await drawClip(D.harWaterfall(t('{name}: request waterfall', { name: base }), h), '');
  into(t('Sheets (every request) and a drawing (the waterfall)'));
  toast(failed ? tn(h.entries.length, '{n} request opened in Sheets, {failed} failed, with a waterfall drawing behind it.', '{n} requests opened in Sheets, {failed} failed, with a waterfall drawing behind it.', { n: num(h.entries.length), failed })
    : tn(h.entries.length, '{n} request opened in Sheets, with a waterfall drawing behind it.', '{n} requests opened in Sheets, with a waterfall drawing behind it.', { n: num(h.entries.length) }));
}

async function openGraph(f: { name: string; bytes: Uint8Array }, base: string) {
  const D = await import('./cheap-draw');
  const g = await runReader('graph', f.bytes, f.name);
  if (!g.nodes.length) throw new Error(t('no nodes in it'));
  const { clip, laid, drawn, linked } = D.graphClip(base, g);
  // the counts are the file's own, not those of the first nodes and edges read
  const nodes = Math.max(g.totalNodes ?? 0, g.nodes.length), edges = Math.max(g.totalEdges ?? 0, g.edges.length);
  fact(t('Format'), g.kind); fact(t('Nodes'), num(nodes)); fact(t('Edges'), num(edges)); fact(t('Direction'), g.directed ? t('directed (arrows)') : t('undirected'));
  fact(t('Layout'), laid === 'file' ? t('the positions saved in the file') : laid === 'spring' ? t('laid out by PDFBrick (spring layout)') : t('a circle (too many nodes for a spring layout)'));
  if (drawn < nodes) left(tn(nodes - drawn, '{n} node after the first {first}, and its edges', '{n} nodes after the first {first}, and their edges', { n: num(nodes - drawn), first: drawn }));
  if (g.more) note(t('The file holds {n} graphs; they are drawn together on one page.', { n: g.more + 1 }));
  left(t('styles of nodes and edges, and attributes other than name and group'));
  await drawClip(clip, '');
  // edges are counted as drawn, and the ones that were not are listed
  if (linked < edges) left(tn(edges - linked, '{n} edge that joins nodes not drawn, or past the first {first} links', '{n} edges that join nodes not drawn, or past the first {first} links', { n: num(edges - linked), first: num(4000) }));
  if (g.cut) cutShort(f, t('the file is cut short (it ends inside <{tag}>), so nodes and edges after the cut are missing', { tag: g.cut }));
  into(t('A drawing')); came(tn(drawn, '{n} node', '{n} nodes'), tn(linked, '{n} edge', '{n} edges'));
  toast(t('{kind} graph: {nodes} and {edges} opened in Draw as boxes and links you can move.', { kind: g.kind, nodes: tn(drawn, '{n} node', '{n} nodes'), edges: tn(linked, '{n} edge', '{n} edges') }));
}

async function openOpml(f: { name: string; bytes: Uint8Array }, base: string) {
  const { styleHtml } = await import('../office/markdown'), C = await import('./cheap');
  const o = await runReader('opml', f.bytes, f.name);
  type O = (typeof o.items)[number];
  const list = (xs: O[]): string => (xs.length ? `<ul>${xs.map(x => `<li>${x.url ? `${esc(x.text || x.url)} <span style="color:#5B6270">(${esc(x.url)}${x.site ? `, ${esc(t('website {site}', { site: x.site }))}` : ''})</span>` : esc(x.text)}${x.note ? `<br><span style="color:#5B6270">${esc(x.note)}</span>` : ''}${list(x.kids)}</li>`).join('')}</ul>` : '');
  fact(t('Title'), o.title); fact(t('Items'), o.count);
  if (o.cut) left(tn(o.cut, '{n} item nested more than {depth} levels deep', '{n} items nested more than {depth} levels deep', { depth: C.OPML_DEPTH }));
  if (o.unclosed) cutShort(f, t('the file is cut short (it ends inside <{tag}>), so items after the cut are missing', { tag: o.unclosed }));
  await doc(base, await styleHtml(`<h1>${esc(o.title)}</h1>${list(o.items)}`), tn(o.count, '{title}: {n} outline item opened as a document with nested lists.', '{title}: {n} outline items opened as a document with nested lists.', { title: o.title }));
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
  const { clip, drawn } = D.treeClip(t('{name} family tree', { name: base }), g);
  (await import('../office/sheet')).openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: base, book: [mk(t('People'), people, [70, 200, 50, 110, 180, 110, 160, 160, 220]), mk(t('Families'), families, [70, 180, 180, 110, 360])] });
  // the sheets are open by now: a tree that cannot be drawn is said, and the file still counts as opened
  let tree = true;
  try { await drawClip(clip, ''); } catch (e) { tree = false; left(t('the tree drawing (it could not be made: {why})', { why: friendly(e) })); }
  fact(t('Made with'), g.source); fact(t('People'), g.people.length); fact(t('Families'), g.families.length);
  if (drawn < g.people.length) left(tn(g.people.length - drawn, '{n} person from the tree drawing (all of them are in the sheet)', '{n} people from the tree drawing (all of them are in the sheet)'));
  left(t('sources, notes, pictures and events other than birth, death and marriage'));
  if (g.cut) cutShort(f, t('the file is cut short (it has no 0 TRLR end line), so people and families after the cut are missing'));
  note(t('Family trees name living people: share the file and the sheet with care.'));
  into(t('Sheets (People and Families) and a drawing (the tree)')); came(tn(g.people.length, '{n} person', '{n} people'), tn(g.families.length, '{n} family', '{n} families'));
  const who = tn(g.people.length, '{n} person', '{n} people'), fams = tn(g.families.length, '{n} family', '{n} families');
  toast(tree ? t('{people} in {families} opened in Sheets, with the tree drawn behind it.', { people: who, families: fams }) : t('{people} in {families} opened in Sheets; the tree could not be drawn.', { people: who, families: fams }), tree ? 'ok' : 'bad');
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
  if (!pdf.getPageCount()) throw new Error(t('none of its pictures could be read'));
  if (c.title) pdf.setTitle(c.title);
  fact(t('Title'), c.title); fact(t('Pages'), pdf.getPageCount());
  if (bad.length) left(tn(bad.length, '{n} picture that could not be read ({names})', '{n} pictures that could not be read ({names})', { names: bad.slice(0, 5).join(', ') }));
  if (c.skipped.length) left(t('other files in the archive ({names})', { names: c.skipped.slice(0, 6).join(', ') }));
  const { openFiles } = await import('../app/actions');
  await openFiles([{ name: `${base}.pdf`, bytes: await pdf.save() }]);
  into(t('A PDF')); came(tn(pdf.getPageCount(), '{n} page, in name order', '{n} pages, in name order'));
  const opened = tn(pdf.getPageCount(), '{name}: {n} page opened as a PDF', '{name}: {n} pages opened as a PDF', { name: c.title || base });
  toast(bad.length ? tn(bad.length, '{opened}; {n} picture could not be read.', '{opened}; {n} pictures could not be read.', { opened }) : t('{opened}.', { opened }));
}

async function openCamt(f: { name: string; bytes: Uint8Array }, base: string) {
  const c = await runReader('camt', f.bytes, f.name);
  fact(t('Account'), c.account); fact(t('Statements'), c.statements); fact(t('Period'), c.from && c.to ? t('{from} to {to}', { from: c.from, to: c.to }) : c.from || c.to);
  if (c.accounts.length > 1) note(t('The file holds statements for {n} accounts ({names}); each row says its account, and balances are not added across them.', { n: c.accounts.length, names: c.accounts.join(', ') }));
  if (c.currencies.length > 1) note(t('The amounts are in {n} currencies ({names}); each row says its currency, so total them per currency.', { n: c.currencies.length, names: c.currencies.join(', ') }));
  if (c.info) left(tn(c.info, '{n} entry marked for information only (never booked)', '{n} entries marked for information only (never booked)'));
  if (c.noAmount) left(tn(c.noAmount, '{n} entry with no amount, or no credit or debit mark, in the file (they were not guessed)', '{n} entries with no amount, or no credit or debit mark, in the file (they were not guessed)'));
  if (c.opening !== null) fact(t('Opening balance'), c.opening.toFixed(2)); if (c.closing !== null) fact(t('Closing balance'), c.closing.toFixed(2));
  if (c.pending) left(tn(c.pending, '{n} entry not yet booked (pending)', '{n} entries not yet booked (pending)'));
  left(t('the full account number (only its last four characters are shown)'));
  if (c.opening !== null && c.closing !== null && c.statements === 1) {
    const net = c.rows.slice(1).reduce((a, r) => a + Number(r[2]), 0), off = Math.round((c.opening + net - c.closing) * 100) / 100;
    const sum = (c.opening + net).toFixed(2), by = Math.abs(off).toFixed(2);
    note(!off ? t('Opening balance plus the booked entries matches the closing balance.') : off > 0 ? t('Opening balance plus the booked entries is {sum}, {by} more than the closing balance: entries may be missing from the file.', { sum, by }) : t('Opening balance plus the booked entries is {sum}, {by} less than the closing balance: entries may be missing from the file.', { sum, by }));
  }
  await money(base, c.rows, c.currency);
}
