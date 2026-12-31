// Reading any file into its contents, and the bricks that build from them: Make PDFs (each file becomes a PDF) and
// Combine into (the whole basket becomes one web page, PDF, Word document or workbook). They reuse what PDFBrick's
// studios already do: Write reads and writes Word, Sheets reads and writes Excel and works out formulas, Rebuild turns
// PDF pages into text and tables. Scripts and active content are taken out of anything read, never run.
import { register, type BrickCtx } from './registry';
import { byName, kindOf, READABLE } from './kinds';
import { plainWhy } from '../workflow/steps';
import { LIMITS, safeName } from './safe';
import { t, tn } from '../i18n/i18n';
import { StopRun, type Item, type Kind, type Params } from './types';

/** One file's contents, ready to build from. */
export interface Section { title: string; html: string; tables: string[][][]; source: Item; losses: string[] }

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const base = (n: string) => n.replace(/\.[^.]+$/, '');
const tableHtml = (rows: string[][]) => `<table>${rows.map((r, i) => `<tr>${r.map(c => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join('')}</tr>`).join('')}</table>`;
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };
/** What a picture is by its first bytes (a .jpg that is really a PNG shows too), or by its name. */
const mime = (name: string, b: Uint8Array) => (b[0] === 0xff && b[1] === 0xd8 ? MIME.jpg : b[0] === 0x89 ? MIME.png : b[0] === 0x47 ? MIME.gif : b[0] === 0x52 && b[8] === 0x57 ? MIME.webp : b[0] === 0x42 ? MIME.bmp : MIME[(name.split('.').pop() ?? '').toLowerCase()] ?? 'application/octet-stream');
function dataUrl(name: string, b: Uint8Array) {
  const out: string[] = [], step = 0x6000; /* whole groups of three bytes, so the pieces join */
  for (let i = 0; i < b.length; i += step) out.push(btoa(String.fromCharCode(...b.subarray(i, i + step))));
  return `data:${mime(name, b)};base64,${out.join('')}`;
}

/** Nothing in a built page reaches the network: pictures and media from elsewhere are dropped (the page also forbids
 *  it in its own security policy). Links stay as links: they go nowhere until someone clicks them. */
export function noRemote(html: string): string {
  if (!/\b(src|srcset|poster|background|data|href|action|formaction)\s*=|url\(|<(iframe|object|embed|link|script|base|meta)\b/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const el of doc.body.querySelectorAll('*')) {
    for (const a of ['src', 'srcset', 'poster', 'background', 'data']) { const v = el.getAttribute(a); if (v !== null && !/^data:/i.test(v.trim())) el.removeAttribute(a); }
    /* a link goes to a web page, an address or a place on this page, never to a script or a file */
    for (const a of ['href', 'xlink:href', 'action', 'formaction']) { const v = el.getAttribute(a); if (v !== null && !/^(https?:|mailto:|tel:|#)/i.test(v.replace(/[\x00-\x20]+/g, ''))) el.removeAttribute(a); }
    const st = el.getAttribute('style');
    if (st && /url\(/i.test(st)) el.setAttribute('style', st.replace(/url\((?!\s*['"]?data:)[^)]*\)/gi, 'none'));
  }
  doc.body.querySelectorAll('iframe,object,embed,link,script,base,meta').forEach(e => e.remove());
  return doc.body.innerHTML;
}

/** The most rows and columns of one sheet put into a page or a Word document (Sheets itself goes further). */
export const SHOWN = { rows: 100_000, cols: 500 };
const OLE = (b: Uint8Array) => b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
const old = (name: string) => new Error(/\.(doc|xls|ppt)$/i.test(name) ? t('an old Office format PDFBrick cannot read here: save it as .docx, .xlsx or .pptx first') : t('needs a password: remove it in Office first'));

/** The workbook's sheets with each cell's shown value (formulas worked out). What did not fit is said in `losses`. */
export async function sheetRows(name: string, bytes: Uint8Array, losses: string[] = []): Promise<{ name: string; rows: string[][] }[]> {
  const cut = (sheet: string, rows: number, cols: number) => {
    if (rows > SHOWN.rows) losses.push(tn(rows - SHOWN.rows, '{name}: the last {n} row of {sheet} is left out (at most {max} rows)', '{name}: the last {n} rows of {sheet} are left out (at most {max} rows)', { name, sheet, max: SHOWN.rows }));
    if (cols > SHOWN.cols) losses.push(tn(cols - SHOWN.cols, '{name}: the last {n} column of {sheet} is left out (at most {max} columns)', '{name}: the last {n} columns of {sheet} are left out (at most {max} columns)', { name, sheet, max: SHOWN.cols }));
  };
  const trim = (s: { name: string; rows: string[][] }) => { cut(s.name, s.rows.length, s.rows.reduce((m, r) => Math.max(m, r.length), 0)); return { name: s.name, rows: s.rows.slice(0, SHOWN.rows).map(r => (r.length > SHOWN.cols ? r.slice(0, SHOWN.cols) : r)) }; };
  if (/\.(csv|tsv|txt)$/i.test(name)) return [trim({ name: base(name), rows: (await import('../office/delimited')).readTable(bytes, name).rows })];
  /* what somebody hid is not sent on: hidden sheets, and hidden rows and columns, as in Excel's own PDF */
  const hiddenSheets = (n: number) => { if (n) losses.push(tn(n, '{name}: {n} hidden sheet is left out', '{name}: {n} hidden sheets are left out', { name })); };
  const unhidden = (sheet: string, hidR: Set<number>, hidC: Set<number>) => { const n = hidR.size + hidC.size; if (n) losses.push(tn(n, '{name}: {n} hidden row or column of {sheet} is left out', '{name}: {n} hidden rows and columns of {sheet} are left out', { name, sheet })); };
  if (/\.ods$/i.test(name)) {
    const all = await (await import('../formats/documents')).odsToRows(bytes);
    hiddenSheets(all.filter(s => s.hidden).length);
    return all.filter(s => !s.hidden).map(s => {
      const wide = s.rows.reduce((m, r) => Math.max(m, r.length), 0), hidR = new Set((s.hiddenRows ?? []).filter(r => r < s.rows.length)), hidC = new Set((s.hiddenCols ?? []).filter(c => c < wide));
      unhidden(s.name, hidR, hidC);
      return trim({ name: s.name, rows: s.rows.filter((_r, i) => !hidR.has(i)).map(r => r.filter((_v, c) => !hidC.has(c))) });
    });
  }
  if (OLE(bytes) || /\.xls$/i.test(name)) throw old(name);
  const [{ readXlsx }, { bookCalc, filled, shownText }] = await Promise.all([import('../office/sheet-io'), import('../office/book-calc')]);
  const book = readXlsx(bytes);
  const calc = bookCalc(() => book);
  hiddenSheets(book.filter(s => s.hidden).length);
  return book.filter(s => !s.hidden).map(s => {
    const u = filled(calc, s);
    cut(s.name, u.rows, u.cols);
    const hidR = new Set((s.hiddenRows ?? []).filter(r => r < u.rows)), hidC = new Set((s.hiddenCols ?? []).filter(c => c < u.cols));
    unhidden(s.name, hidR, hidC);
    const rows: string[][] = [];
    for (let r = 0; r < Math.min(u.rows, SHOWN.rows); r++) {
      if (hidR.has(r)) continue;
      const row: string[] = [];
      for (let c = 0; c < Math.min(u.cols, SHOWN.cols); c++) if (!hidC.has(c)) row.push(shownText(calc, s, r, c));
      rows.push(row);
    }
    return { name: s.name, rows };
  });
}

const SCREEN = 1920;
/** A GIF or WebP that moves: kept as it is. */
function moves(b: Uint8Array): boolean {
  if (b[0] === 0x52 && b[8] === 0x57) return b[15] === 0x58 && (b[20] & 2) !== 0;
  if (b[0] !== 0x47) return false;
  let n = 0;
  for (let i = 13; i + 8 < b.length; i++) if (b[i] === 0x21 && b[i + 1] === 0xf9 && b[i + 2] === 4 && b[i + 7] === 0 && ++n > 1) return true;
  return false;
}
/** A picture made at most SCREEN pixels on its long side, for a web page (a phone photo goes from megabytes to a few
 *  hundred kilobytes). The original is never changed. Where the browser cannot redraw pictures (tests), it is kept. */
async function shrinkPicture(name: string, b: Uint8Array): Promise<{ name: string; bytes: Uint8Array; shrunk: boolean }> {
  const { pictureSize } = await import('./limits');
  const s = pictureSize(b);
  if (!s || Math.max(s.w, s.h) <= SCREEN || moves(b) || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return { name, bytes: b, shrunk: false };
  try {
    const bmp = await createImageBitmap(new Blob([b as Uint8Array<ArrayBuffer>]), { imageOrientation: 'from-image' });
    const k = SCREEN / Math.max(bmp.width, bmp.height), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const cv = new OffscreenCanvas(w, h), g = cv.getContext('2d')!;
    g.drawImage(bmp, 0, 0, w, h); bmp.close();
    /* a PNG, GIF or WebP may be see-through: it becomes a kind that can be too */
    const kind = b[0] === 0x89 ? 'png' : b[0] === 0x47 || b[0] === 0x52 ? 'webp' : 'jpeg';
    const blob = await cv.convertToBlob({ type: `image/${kind}`, quality: 0.85 });
    return { name: name.replace(/\.[^.]+$/, () => `.${kind === 'jpeg' ? 'jpg' : kind}`), bytes: new Uint8Array(await blob.arrayBuffer()), shrunk: true };
  } catch { return { name, bytes: b, shrunk: false }; }
}

/** A file's contents as HTML and tables. Needs the PDF renderer for PDFs and slides (desktop app and Studio). */
async function readSection(it: Item, c: BrickCtx, o: { shrink?: boolean } = {}): Promise<Section> {
  const bytes = await it.read(), losses = [...it.losses], title = base(it.name);
  const [{ sanitizeHtml }, { readText }] = await Promise.all([import('../text/sanitize'), import('../formats/registry')]);
  const tablesIn = (html: string) => [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('table')].map(x => [...x.rows].map(r => [...r.cells].map(y => y.textContent?.trim() ?? '')));
  /** Text longer than this is refused rather than made into a page nothing can open. */
  const long = (s: string) => { if (s.length > 50_000_000) throw new Error(t('more than 50 million characters of text, too many for one page')); return s; };
  switch (it.kind) {
    case 'image': {
      const [{ pictureSize }, { cleanPicture }, { photoKind }] = await Promise.all([import('./limits'), import('../formats/photo-meta'), import('../formats/photo-kind')]);
      const kind = photoKind(bytes), one = kind && !['jpeg', 'png', 'webp', 'gif'].includes(kind) ? { name: it.name.replace(/(\.[^.]*)?$/, '.jpg'), bytes: await (await import('../core/photo')).photoJpeg(bytes, 4000, 0.92, s => { losses.push(s); }) } : { name: it.name, bytes };
      if (!pictureSize(one.bytes)) throw new Error(t('the picture is damaged, or not really a picture'));
      const pic = o.shrink ? await shrinkPicture(one.name, one.bytes) : { ...one, shrunk: false };
      return { title, html: `<figure><img src="${dataUrl(pic.name, cleanPicture(pic.bytes))}" alt="${esc(title)}"><figcaption>${esc(title)}</figcaption></figure>`, tables: [], source: it, losses };
    }
    case 'word': {
      if (OLE(bytes) || /\.doc$/i.test(it.name)) throw old(it.name);
      let html: string;
      if (/\.(rtf|odt)$/i.test(it.name)) {
        const Doc = await import('../formats/documents'), left: import('../formats/documents').LeftOut = {};
        html = /\.rtf$/i.test(it.name) ? Doc.rtfToHtml(new TextDecoder('windows-1252').decode(bytes), left) : await Doc.odtToHtml(bytes, left);
        if (left.pictures) losses.push(tn(left.pictures, '{name}: {n} picture is not read', '{name}: {n} pictures are not read', { name: it.name }));
        if (left.notes) losses.push(tn(left.notes, '{name}: {n} note is not read', '{name}: {n} notes are not read', { name: it.name }));
      } else { await (await import('../office/shown-pictures')).readyPictures(bytes); html = (await import('../office/docx-io')).docxToHtml(bytes).html; }
      html = sanitizeHtml(html, true);
      return { title, html, tables: tablesIn(html), source: it, losses };
    }
    case 'sheet': {
      const sheets = await sheetRows(it.name, bytes, losses);
      return { title, html: sheets.map(s => `${sheets.length > 1 ? `<h3>${esc(s.name)}</h3>` : ''}${tableHtml(s.rows)}`).join(''), tables: sheets.map(s => s.rows), source: it, losses };
    }
    case 'text': {
      const text = long(readText(bytes).text);
      if (/\.(md|markdown)$/i.test(it.name)) { const { markdownToHtml } = await import('../office/markdown'); return { title, html: sanitizeHtml(await markdownToHtml(text), true), tables: [], source: it, losses }; }
      return { title, html: `<pre>${esc(text)}</pre>`, tables: [], source: it, losses };
    }
    case 'html': {
      const text = long(readText(bytes).text), body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(text)?.[1] ?? text, html = sanitizeHtml(body, true);
      return { title, html, tables: tablesIn(html), source: it, losses };
    }
    case 'pdf': case 'slides': {
      /* never an empty part in the result that looks like the file */
      if (!c.renderer) throw new Error(t('its pages can only be read in the PDFBrick app'));
      let pdf = bytes;
      if (it.kind === 'slides') pdf = (await (await import('../office/own-pdf')).toPdf(it.name, bytes)).bytes;
      const [{ extract }, { toMarkdown }, { markdownToHtml }] = await Promise.all([import('../rebuild/extract'), import('../rebuild/markdown'), import('../office/markdown')]);
      let d: Awaited<ReturnType<typeof extract>>;
      try { d = await extract(c.renderer, pdf, { pictures: true, pageImages: false }, () => c.check?.()); }
      catch (e) { if (e instanceof StopRun) throw e; throw new Error(/password|encrypt/i.test(String((e as Error)?.message)) ? t('needs a password: remove it in PDFBrick first') : t('the PDF is damaged, or not really a PDF')); }
      const tables = d.pages.flatMap(p => p.blocks.filter(b => b.kind === 'table').map(b => (b as { rows: string[][] }).rows));
      const md = toMarkdown(d);
      if (!md.replace(/[\s-]/g, '')) losses.push(t('{name}: no text found (a scan? add Make searchable (OCR) above)', { name: it.name }));
      return { title, html: sanitizeHtml(await markdownToHtml(md), true), tables, source: it, losses };
    }
    default: throw new Error(t('PDFBrick cannot read this kind of file'));
  }
}

const CSS = `body{font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1B1C1F;background:#F7F7F8;margin:0}
main{max-width:860px;margin:0 auto;padding:40px 24px}h1{font-size:28px;margin:0 0 24px}h2{font-size:20px;margin:48px 0 12px;padding-top:16px;border-top:1px solid #E2E3E6}
nav ol{padding-left:20px}a{color:#2457C5}table{border-collapse:collapse;margin:12px 0;font-size:14px;display:block;overflow-x:auto}th,td{border:1px solid #E2E3E6;padding:6px 10px;text-align:left}th{background:#ECEDEF}
img{max-width:100%;height:auto;border-radius:6px}figure{margin:16px 0}.gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px}.gallery figure{margin:0}.gallery img{width:100%;aspect-ratio:4/3;object-fit:cover}figcaption{color:#686C75;font-size:13px}pre{white-space:pre-wrap;background:#fff;border:1px solid #E2E3E6;padding:12px;border-radius:6px;font-size:13px}
@media (prefers-color-scheme:dark){body{background:#151619;color:#ECEDEF}th{background:#24262B}th,td,h2{border-color:#33353B}a{color:#7FA6F5}pre{background:#1B1C1F;border-color:#33353B}}`;

/** Pictures next to each other become one gallery section, not a section each. */
export function grouped(sections: Section[]): void {
  for (let i = 0; i < sections.length; i++) {
    let j = i;
    while (j < sections.length && sections[j].source.kind === 'image') j++;
    if (j - i < 2) continue;
    const run = sections.slice(i, j);
    sections.splice(i, j - i, { title: t('Pictures ({n})', { n: run.length }), html: `<div class="gallery">${run.map(s => s.html).join('')}</div>`, tables: [], source: run[0].source, losses: run.flatMap(s => s.losses) });
  }
}

export function webPage(title: string, sections: Section[]): string {
  const id = (i: number) => `s${i + 1}`;
  const nav = sections.length > 1 ? `<nav><ol>${sections.map((s, i) => `<li><a href="#${id(i)}">${esc(s.title)}</a></li>`).join('')}</ol></nav>` : '';
  return `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${esc(title)}</title><style>${CSS}</style></head>
<body><main><h1>${esc(title)}</h1>${nav}${sections.map((s, i) => `<section id="${id(i)}"><h2>${esc(s.title)}</h2>${s.html}</section>`).join('\n')}</main></body></html>\n`;
}

const ORDER = (p: Params) => (a: Item, b: Item) => (p.order === 'kind' ? a.kind.localeCompare(b.kind) || byName(a, b) : p.order === 'as-is' ? 0 : byName(a, b));
const cleanName = (s: unknown) => safeName(String(s || 'Combined').replace(/\s*[\\/:*?"<>|]+\s*/g, ' - ').replace(/^[\s.-]+|[\s.]+$/g, '').slice(0, 120), 'Combined');
const EXT: Record<string, string> = { web: 'html', pdf: 'pdf', word: 'docx', sheet: 'xlsx' };
const TARGET_KIND: Record<string, Kind> = { web: 'html', pdf: 'pdf', word: 'word', sheet: 'sheet' };

function made(c: BrickCtx, name: string, kind: Kind, bytes: Uint8Array, from: Item[], losses: string[]): Item {
  return { id: c.id(), name, kind, size: bytes.length, read: async () => bytes, sources: from.flatMap(f => f.sources), losses };
}

/** Each file through `fn`; one that fails is set aside to Review (the rest go on), and when none is left the brick fails. */
async function eachOrReject<T>(items: Item[], c: BrickCtx, fn: (it: Item) => Promise<T>): Promise<{ it: Item; v: T }[]> {
  const ok: { it: Item; v: T }[] = [];
  for (const it of items) {
    c.check?.();
    try { ok.push({ it, v: await fn(it) }); }
    catch (e) { if (e instanceof StopRun || !c.reject || items.length < 2) throw e; const why = plainWhy(e); c.reject(it, why.startsWith(it.name) ? why : t('{name}: {why}', { name: it.name, why })); }
  }
  if (!ok.length) throw new Error(t('none of the files could be read'));
  return ok;
}

interface Combined { bytes: Uint8Array; losses: string[]; /** the files that are in the result */ used: Item[] }
async function combinePdf(items: Item[], p: Params, c: BrickCtx): Promise<Combined> {
  const [{ PDFDocument }, { asPdf }, { carryAlong, markLayers, readOutline, writeOutline }, { secureClean, CLEAN_DEFAULTS }, { notCarried }] = await Promise.all([import('pdf-lib'), import('../workflow/inputs'), import('../core/carry'), import('../secure/clean'), import('../core/carry-left')]);
  const out = await PDFDocument.create(), losses: string[] = [];
  let pages = 0;
  const read = await eachOrReject(items, c, async it => {
    const pdf = await asPdf({ name: it.name, bytes: await it.read() });
    if (typeof pdf === 'string') throw new Error(pdf);
    /* a page list that cannot be followed shows here, while only this file is at stake */
    const doc = await PDFDocument.load(pdf.bytes, { updateMetadata: false }), n = doc.getPages().length;
    if (!n) throw new Error(t('the PDF has no pages'));
    pages += n;
    if (pages > LIMITS.combinePages) throw new StopRun(t('together the files have more than {n} pages, the most one PDF is made of here', { n: LIMITS.combinePages }));
    return doc;
  });
  for (const { it, v: src } of read) {
    c.check?.();
    markLayers(src);
    const at = out.getPageCount(), lost = notCarried(src, it.name, 'nofiles'), own = readOutline(out), from = src.getPageIndices(), copied = await out.copyPages(src, from);
    copied.forEach(pg => out.addPage(pg));
    // its form fields, page labels and bookmarks come too, as in Merge
    carryAlong(src, out, from, copied, at);
    /* with a bookmark for each file, the file's own bookmarks sit under it */
    if (p.marks && read.length > 1) writeOutline(out, [...own, { title: base(it.name), page: at, view: [], open: false, kids: readOutline(out).slice(own.length) }]);
    losses.push(...it.losses, ...lost);
  }
  // files from anywhere: what runs by itself (scripts, programs to start, old thumbnails) is not passed on, and
  // neither are files attached inside them (a program or another PDF with its own scripts, carried by a comment)
  const none = Object.fromEntries(Object.keys(CLEAN_DEFAULTS).map(k => [k, false])) as unknown as typeof CLEAN_DEFAULTS;
  return { bytes: (await secureClean(await out.save(), { ...none, scripts: true, attachments: true })).out, losses, used: read.map(x => x.it) };
}

/** All tables into one workbook: a workbook's own sheets keep their formulas (references follow renamed sheets). */
async function combineSheet(items: Item[], c: BrickCtx, title: string): Promise<Combined> {
  const [io, { renameRefs }, { renameTables, outside }] = await Promise.all([import('../office/sheet-io'), import('../office/formula'), import('./workbook')]);
  const book: import('../office/sheet-io').Sheet[] = [], losses: string[] = [];
  const unique = (want: string) => {
    const fit = (s: string, n: number) => s.replace(/[\x00-\x1f\\/?*[\]:]/g, ' ').replace(/^[\s']+/, '').slice(0, n).replace(/[\ud800-\udbff]$/, '').replace(/[\s']+$/, ''), stem = fit(want, 31) || 'Sheet';
    const taken = (x: string) => /^history$/i.test(x) || book.some(s => s.name.toLowerCase() === x.toLowerCase());
    let n = stem;
    for (let k = 2; taken(n); k++) n = `${fit(stem, 31 - ` (${k})`.length)} (${k})`;
    return n;
  };
  const fromRows = (name: string, rows: string[][]) => {
    const s = io.newSheet(unique(name));
    rows.forEach((r, i) => r.forEach((v, j) => { if (v !== '') s.cells.set(`${i},${j}`, /^(=|'(?![=+\-@\t\r]))/.test(v) ? `'${v}` : v); }));
    book.push(s);
  };
  const take = async (it: Item) => {
    const bytes = await it.read();
    if (it.kind === 'sheet' && /\.(xlsx|xlsm)$/i.test(it.name)) {
      if (OLE(bytes)) throw old(it.name);
      const all = io.readXlsx(bytes), map = new Map<string, string>(), hidden = all.filter(s => s.hidden).length;
      // hidden sheets are not passed on, and nothing in the result reaches for another workbook or the web: a formula
      // that did is written as the value it had
      const { own, asValues, names } = await outside(all);
      if (!own.length) throw new Error(t('every sheet in it is hidden'));
      if (hidden) losses.push(tn(hidden, '{name}: {n} hidden sheet is left out', '{name}: {n} hidden sheets are left out', { name: it.name }));
      if (asValues) losses.push(tn(asValues, '{name}: {n} formula uses a hidden sheet, another workbook or the web, so its value is written', '{name}: {n} formulas use a hidden sheet, another workbook or the web, so their values are written', { name: it.name }));
      if (names) losses.push(tn(names, '{name}: {n} name for cells elsewhere is left out', '{name}: {n} names for cells elsewhere are left out', { name: it.name }));
      renameTables(own, book);
      for (const s of own) { const n = unique(own.length > 1 ? s.name : base(it.name)); map.set(s.name.toLowerCase(), n); s.name = n; s.from = undefined; book.push(s); }
      const to = (f: string) => renameRefs(f, n => map.get(n.toLowerCase()));
      for (const s of own) {
        /* a cell marked as text only looks like a formula: its words stay as they are */
        for (const [k, v] of s.cells) if (v.startsWith('=') && s.styles.get(k)?.fmt !== 'text') s.cells.set(k, to(v));
        if (s.names) for (const [n, v] of Object.entries(s.names)) s.names[n] = to(v);
        for (const pv of s.pivots ?? []) if (pv.source?.sheet) pv.source.sheet = map.get(pv.source.sheet.toLowerCase()) ?? pv.source.sheet;
      }
      losses.push(...it.losses);
    } else if (it.kind === 'sheet') {
      if (/\.(csv|tsv)$/i.test(it.name)) {
        const table = (await import('../office/delimited')).readTable(bytes, it.name);
        losses.push(...table.notes.map(n => t('{name}: {why}', { name: it.name, why: n })));
        fromRows(base(it.name), table.rows);
      } else { const sheets = await sheetRows(it.name, bytes, losses); for (const s of sheets) fromRows(sheets.length > 1 ? s.name : base(it.name), s.rows); }
    } else {
      const sec = await readSection(it, c);
      if (!sec.tables.length) throw new Error(t('it has no tables, so it is not in the workbook'));
      losses.push(...sec.losses);
      sec.tables.forEach((t, i) => fromRows(sec.tables.length > 1 ? `${base(it.name)} ${i + 1}` : base(it.name), t));
    }
  };
  /* (one that fails half way leaves nothing of itself in the workbook) */
  const read = await eachOrReject(items, c, async it => { const n = book.length, said = losses.length; try { await take(it); } catch (e) { book.length = n; losses.length = said; throw e; } });
  if (!book.length) throw new Error(t('none of the files has a table to put in a workbook'));
  /* worked out, so a formula whose answer spills (=SORT(A2:A9), =UNIQUE(…)) is written as a dynamic array, as Sheets
     saves it: without the mark Excel reads it as a formula of one value and shows only the first */
  const { bookCalc } = await import('../office/book-calc'), calc = bookCalc(() => book);
  const spill = (s: import('../office/sheet-io').Sheet, r: number, cc: number) => { const sp = calc.spillAt(s.name, r, cc); return sp ? { rows: sp.rows, cols: sp.cols, ...(sp.blocked ? { blocked: true } : {}) } : undefined; };
  return { bytes: io.writeXlsx(book, title, (s, r, cc) => calc.value(s.name, r, cc), spill), losses, used: read.map(x => x.it) };
}

register({
  id: 'topdf', label: 'Make PDFs', takes: READABLE.filter(k => k !== 'pdf'), mode: 'each', defaults: {}, fields: () => [{ k: 'note', text: 'Each picture, document, sheet or text file becomes a PDF.' }],
  gives: () => 'pdf',
  async run(items, _p, c) {
    const { asPdf } = await import('../workflow/inputs');
    const out: Item[] = [];
    for (const it of items) {
      c.check?.();
      const r = await asPdf({ name: it.name, bytes: await it.read() });
      if (typeof r === 'string') throw new Error(r);
      out.push(made(c, r.name, 'pdf', r.bytes, [it], it.losses));
    }
    return out;
  },
});

register({
  id: 'combine', label: 'Combine into', takes: READABLE, mode: 'all',
  defaults: { into: 'web', name: 'Combined', order: 'name', marks: true, shrink: true, keep: false },
  fields: p => [
    { k: 'select', id: 'into', label: 'Into', value: String(p.into), options: [['web', 'Web page (.html)'], ['pdf', 'PDF'], ['word', 'Word document (.docx)'], ['sheet', 'Workbook (.xlsx)']] },
    { k: 'text', id: 'name', label: 'File name', value: String(p.name) },
    { k: 'select', id: 'order', label: 'Order', value: String(p.order), options: [['name', 'By name'], ['kind', 'By kind of file'], ['as-is', 'As they are in the basket']] },
    { k: 'check', id: 'marks', label: 'A bookmark for each file (PDF)', value: !!p.marks },
    { k: 'check', id: 'shrink', label: 'Shrink pictures to screen size (web page; the originals are not changed)', value: !!p.shrink },
    { k: 'check', id: 'keep', label: 'Keep the files for the bricks below (to make more than one result)', value: !!p.keep },
  ],
  gives: p => TARGET_KIND[String(p.into)] ?? 'html',
  async run(items, p, c) {
    const list = [...items].sort(ORDER(p)), name = cleanName(p.name), into = String(p.into);
    if (!EXT[into]) throw new Error(t('Combine into does not know “{what}”', { what: into }));
    let bytes: Uint8Array, losses: string[] = [], used = list;
    if (list.reduce((n, x) => n + Math.max(0, x.size), 0) > LIMITS.combineBytes) throw new Error(t('together the files are larger than {mb} MB, the most one file is made of here', { mb: Math.round(LIMITS.combineBytes / 1048576) }));
    if (into === 'pdf') ({ bytes, losses, used } = await combinePdf(list, p, c));
    else if (into === 'sheet') ({ bytes, losses, used } = await combineSheet(list, c, name));
    else {
      const sections: Section[] = [];
      const read = await eachOrReject(list, c, it => readSection(it, c, { shrink: into === 'web' && !!p.shrink }));
      used = read.map(x => x.it);
      for (const { v: s } of read) { s.html = noRemote(s.html); sections.push(s); losses.push(...s.losses); }
      grouped(sections);
      if (into === 'word') {
        const { htmlToDocx, picturesForWord } = await import('../office/docx-io');
        const html = sections.map(s => `<h1>${esc(s.title)}</h1>${s.html}`).join('');
        bytes = htmlToDocx(await picturesForWord(html), { w: 595, h: 842, margin: 72 }, name);
      } else bytes = new TextEncoder().encode(webPage(name, sections));
    }
    c.log(tn(used.length, 'Combined {n} file into {name}', 'Combined {n} files into {name}', { name: `${name}.${EXT[into]}` }));
    losses = [...new Set(losses)];
    const out = made(c, `${name}.${EXT[into]}`, TARGET_KIND[into], bytes, used, losses);
    // keep: the result is set aside (written, no later brick takes it) and the files go on, for another result
    if (p.keep) return [{ ...out, final: true }, ...items];
    return [out];
  },
});

/** Items from files: the app and the command line make these from what they read off disk. */
export function itemFromFile(name: string, size: number, read: () => Promise<Uint8Array>, id: string, head?: Uint8Array): Item {
  return { id, name, kind: kindOf(name, head), size, read, sources: [{ file: name }], losses: [] };
}

/** Items for files named one by one. Two files of one name (from two folders) are told apart: the second is
 *  "a.pdf [2]" in the log and Review; what is made from it keeps its own name. */
export function itemsFrom(files: { name: string; size?: number; read(): Promise<Uint8Array>; head?: Uint8Array }[], id = 'f'): Item[] {
  const seen = new Set<string>();
  return files.map((f, i) => {
    let label = f.name;
    for (let n = 2; seen.has(label.toLowerCase()); n++) label = `${f.name} [${n}]`;
    seen.add(label.toLowerCase());
    return { ...itemFromFile(f.name, f.size ?? -1, f.read, `${id}${i}`, f.head), sources: [{ file: label }] };
  });
}
