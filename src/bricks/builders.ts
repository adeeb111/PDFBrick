// Reading any file into its contents, and the bricks that build from them: Make PDFs (each file becomes a PDF) and
// Combine into (the whole basket becomes one web page, PDF, Word document or workbook). They reuse what PDFBrick's
// studios already do: Write reads and writes Word, Sheets reads and writes Excel and works out formulas, Rebuild turns
// PDF pages into text and tables. Scripts and active content are taken out of anything read, never run.
import { register, type BrickCtx } from './registry';
import { byName, kindOf, READABLE } from './kinds';
import type { Item, Kind, Params } from './types';

/** One file's contents, ready to build from. */
export interface Section { title: string; html: string; tables: string[][][]; source: Item; losses: string[] }

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const base = (n: string) => n.replace(/\.[^.]+$/, '');
const tableHtml = (rows: string[][]) => `<table>${rows.map((r, i) => `<tr>${r.map(c => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join('')}</tr>`).join('')}</table>`;
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };
function dataUrl(name: string, b: Uint8Array) {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return `data:${MIME[(name.split('.').pop() ?? '').toLowerCase()] ?? 'application/octet-stream'};base64,${btoa(s)}`;
}

/** Nothing in a built page reaches the network: pictures and media from elsewhere are dropped (the page also forbids
 *  it in its own security policy). Links stay as links: they go nowhere until someone clicks them. */
export function noRemote(html: string): string {
  if (!/\b(src|srcset|poster|background|data)\s*=|url\(/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const el of doc.body.querySelectorAll('*')) {
    for (const a of ['src', 'srcset', 'poster', 'background', 'data']) { const v = el.getAttribute(a); if (v !== null && !/^data:/i.test(v.trim())) el.removeAttribute(a); }
    const st = el.getAttribute('style');
    if (st && /url\(/i.test(st)) el.setAttribute('style', st.replace(/url\((?!\s*['"]?data:)[^)]*\)/gi, 'none'));
  }
  doc.body.querySelectorAll('iframe,object,embed,link,script,base,meta').forEach(e => e.remove());
  return doc.body.innerHTML;
}

/** The workbook's sheets with each cell's shown value (formulas worked out). */
export async function sheetRows(name: string, bytes: Uint8Array): Promise<{ name: string; rows: string[][] }[]> {
  if (/\.(csv|tsv|txt)$/i.test(name)) {
    const { parseDelimited, guessSeparator } = await import('../office/delimited');
    const text = new TextDecoder().decode(bytes);
    return [{ name: base(name), rows: parseDelimited(text, guessSeparator(text, name)) }];
  }
  const [{ readXlsx, used, formulaCells }, { Calc, show }, { structured }] = await Promise.all([import('../office/sheet-io'), import('../office/formula'), import('../office/sheet-table')]);
  const book = readXlsx(bytes), at = (n: string) => book.find(b => b.name === n);
  // the same workbook model Sheets uses: Excel tables (Orders[Qty]), defined names, spills and number formats
  const calc = new Calc({
    raw: (sn, r, c) => at(sn)?.cells.get(`${r},${c}`) ?? '', sheets: () => book.map(b => b.name),
    formulas: sn => formulaCells(at(sn)), names: sn => at(sn)?.names,
    extent: sn => { const sh = at(sn); return sh ? used(sh) : { rows: 0, cols: 0 }; },
    plain: (f, sn, r, c) => structured(f, book.flatMap(b => (b.tables ?? []).map(t => ({ sheet: b.name, t }))), { sheet: sn, r, c }, (s2, r2, c2) => at(s2)?.cells.get(`${r2},${c2}`) ?? ''),
    text: (sn, r, c) => at(sn)?.styles.get(`${r},${c}`)?.fmt === 'text', fmt: (sn, r, c) => at(sn)?.styles.get(`${r},${c}`)?.fmt,
  });
  return book.filter(s => !s.hidden).map(s => {
    const u = used(s) as { rows: number; cols: number };
    const rows: string[][] = [];
    for (let r = 0; r < Math.min(u.rows, 100_000); r++) {
      const row: string[] = [];
      for (let c = 0; c < Math.min(u.cols, 500); c++) {
        const raw = s.cells.get(`${r},${c}`) ?? '';
        row.push(raw.startsWith('=') || calc.spilled(s.name, r, c) ? show(calc.value(s.name, r, c), calc.fmtAt(s.name, r, c)) : raw);
      }
      rows.push(row);
    }
    return { name: s.name, rows };
  });
}

export const SCREEN = 1920;
/** A picture made at most SCREEN pixels on its long side, for a web page (a phone photo goes from megabytes to a few
 *  hundred kilobytes). The original is never changed. Where the browser cannot redraw pictures (tests), it is kept. */
export async function shrinkPicture(name: string, b: Uint8Array): Promise<{ name: string; bytes: Uint8Array; shrunk: boolean }> {
  const { pictureSize } = await import('./limits');
  const s = pictureSize(b);
  if (!s || Math.max(s.w, s.h) <= SCREEN || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return { name, bytes: b, shrunk: false };
  try {
    const bmp = await createImageBitmap(new Blob([b as Uint8Array<ArrayBuffer>]), { imageOrientation: 'from-image' });
    const k = SCREEN / Math.max(bmp.width, bmp.height), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const cv = new OffscreenCanvas(w, h), g = cv.getContext('2d')!;
    g.drawImage(bmp, 0, 0, w, h); bmp.close();
    const png = /\.png$/i.test(name); /* a PNG may be see-through: it stays a PNG */
    const blob = await cv.convertToBlob(png ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.85 });
    return { name: png ? name : name.replace(/\.[^.]+$/, '.jpg'), bytes: new Uint8Array(await blob.arrayBuffer()), shrunk: true };
  } catch { return { name, bytes: b, shrunk: false }; }
}

/** A file's contents as HTML and tables. Needs the PDF renderer for PDFs and slides (desktop app and Studio). */
export async function readSection(it: Item, c: BrickCtx, o: { shrink?: boolean } = {}): Promise<Section> {
  const bytes = await it.read(), losses = [...it.losses], title = base(it.name);
  const { sanitizeHtml } = await import('../text/sanitize');
  switch (it.kind) {
    case 'image': {
      const pic = o.shrink ? await shrinkPicture(it.name, bytes) : { name: it.name, bytes, shrunk: false };
      return { title, html: `<figure><img src="${dataUrl(pic.name, pic.bytes)}" alt="${esc(title)}"><figcaption>${esc(title)}</figcaption></figure>`, tables: [], source: it, losses };
    }
    case 'word': {
      const { docxToHtml } = await import('../office/docx-io');
      const html = sanitizeHtml(docxToHtml(bytes).html, true);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const tables = [...doc.querySelectorAll('table')].map(t => [...t.rows].map(r => [...r.cells].map(x => x.textContent?.trim() ?? '')));
      return { title, html, tables, source: it, losses };
    }
    case 'sheet': {
      const sheets = await sheetRows(it.name, bytes);
      return { title, html: sheets.map(s => `${sheets.length > 1 ? `<h3>${esc(s.name)}</h3>` : ''}${tableHtml(s.rows)}`).join(''), tables: sheets.map(s => s.rows), source: it, losses };
    }
    case 'text': {
      const text = new TextDecoder().decode(bytes);
      if (/\.(md|markdown)$/i.test(it.name)) { const { markdownToHtml } = await import('../office/markdown'); return { title, html: sanitizeHtml(await markdownToHtml(text), true), tables: [], source: it, losses }; }
      return { title, html: `<pre>${esc(text)}</pre>`, tables: [], source: it, losses };
    }
    case 'html': {
      const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(new TextDecoder().decode(bytes))?.[1] ?? new TextDecoder().decode(bytes);
      return { title, html: sanitizeHtml(body, true), tables: [], source: it, losses };
    }
    case 'pdf': case 'slides': {
      if (!c.renderer) return { title, html: '', tables: [], source: it, losses: [...losses, `${it.name}: its pages are read in the PDFBrick app, not here`] };
      let pdf = bytes;
      if (it.kind === 'slides') pdf = (await (await import('../office/own-pdf')).toPdf(it.name, bytes)).bytes;
      const [{ extract }, { toMarkdown }, { markdownToHtml }] = await Promise.all([import('../rebuild/extract'), import('../rebuild/markdown'), import('../office/markdown')]);
      let d: Awaited<ReturnType<typeof extract>>;
      try { d = await extract(c.renderer, pdf, { pictures: true, pageImages: false }); }
      catch (e) { throw new Error(/password|encrypt/i.test(String((e as Error)?.message)) ? 'needs a password: remove it in PDFBrick first' : 'the PDF is damaged, or not really a PDF'); }
      const tables = d.pages.flatMap(p => p.blocks.filter(b => b.kind === 'table').map(b => (b as { rows: string[][] }).rows));
      const md = toMarkdown(d);
      if (!md.replace(/[\s-]/g, '')) losses.push(`${it.name}: no text found (a scan? add Make searchable (OCR) above)`);
      return { title, html: sanitizeHtml(await markdownToHtml(md), true), tables, source: it, losses };
    }
    default: throw new Error(`${it.name}: PDFBrick cannot read this kind of file`);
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
    sections.splice(i, j - i, { title: `Pictures (${run.length})`, html: `<div class="gallery">${run.map(s => s.html).join('')}</div>`, tables: [], source: run[0].source, losses: run.flatMap(s => s.losses) });
  }
}

export function webPage(title: string, sections: Section[]): string {
  const id = (i: number) => `s${i + 1}`;
  const nav = sections.length > 1 ? `<nav><ol>${sections.map((s, i) => `<li><a href="#${id(i)}">${esc(s.title)}</a></li>`).join('')}</ol></nav>` : '';
  return `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${esc(title)}</title><style>${CSS}</style></head>
<body><main><h1>${esc(title)}</h1>${nav}${sections.map((s, i) => `<section id="${id(i)}"><h2>${esc(s.title)}</h2>${s.html}</section>`).join('\n')}</main></body></html>\n`;
}

const ORDER = (p: Params) => (a: Item, b: Item) => (p.order === 'kind' ? a.kind.localeCompare(b.kind) || byName(a, b) : p.order === 'as-is' ? 0 : byName(a, b));
const cleanName = (s: unknown) => String(s || 'Combined').replace(/[\x00-\x1f]+/g, '').replace(/\s*[\\/:*?"<>|]+\s*/g, ' - ').replace(/^[\s.-]+|[\s.]+$/g, '').slice(0, 120) || 'Combined';
const EXT: Record<string, string> = { web: 'html', pdf: 'pdf', word: 'docx', sheet: 'xlsx' };
const TARGET_KIND: Record<string, Kind> = { web: 'html', pdf: 'pdf', word: 'word', sheet: 'sheet' };

function made(c: BrickCtx, name: string, kind: Kind, bytes: Uint8Array, from: Item[], losses: string[]): Item {
  return { id: c.id(), name, kind, size: bytes.length, read: async () => bytes, sources: from.flatMap(f => f.sources), losses };
}

/** Each file through `fn`; one that fails is set aside to Review (the rest go on), and when none is left the brick fails. */
async function eachOrReject<T>(items: Item[], c: BrickCtx, fn: (it: Item) => Promise<T>): Promise<{ it: Item; v: T }[]> {
  const ok: { it: Item; v: T }[] = [];
  for (const it of items) {
    try { ok.push({ it, v: await fn(it) }); }
    catch (e) { const why = (e as Error)?.message ?? String(e); if (c.reject && items.length > 1) c.reject(it, `${it.name}: ${why}`); else throw e; }
  }
  if (!ok.length) throw new Error('none of the files could be read');
  return ok;
}

async function combinePdf(items: Item[], p: Params, c: BrickCtx): Promise<{ bytes: Uint8Array; losses: string[] }> {
  const [{ PDFDocument }, { asPdf }] = await Promise.all([import('pdf-lib'), import('../workflow/inputs')]);
  const out = await PDFDocument.create(), marks: { title: string; page: number; level: number }[] = [], losses: string[] = [];
  const read = await eachOrReject(items, c, async it => {
    const pdf = await asPdf({ name: it.name, bytes: await it.read() });
    if (typeof pdf === 'string') throw new Error(pdf);
    return PDFDocument.load(pdf.bytes, { updateMetadata: false });
  });
  for (const { it, v: src } of read) {
    marks.push({ title: base(it.name), page: out.getPageCount(), level: 0 });
    (await out.copyPages(src, src.getPageIndices())).forEach(pg => out.addPage(pg));
    losses.push(...it.losses);
  }
  let bytes = await out.save();
  if (p.marks && marks.length > 1 && c.renderer) { const { writeMarks } = await import('../tools/_bookmarks'); bytes = await writeMarks(c.renderer, bytes, marks); }
  return { bytes, losses };
}

/** All tables into one workbook: a workbook's own sheets keep their formulas (references follow renamed sheets). */
async function combineSheet(items: Item[], c: BrickCtx, title: string): Promise<{ bytes: Uint8Array; losses: string[] }> {
  const [io, { renameRefs }] = await Promise.all([import('../office/sheet-io'), import('../office/formula')]);
  const book: import('../office/sheet-io').Sheet[] = [], losses: string[] = [];
  const unique = (want: string) => {
    let n = want.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet', k = 2;
    const taken = (x: string) => book.some(s => s.name.toLowerCase() === x.toLowerCase());
    while (taken(n)) n = `${want.slice(0, 26)} (${k++})`;
    return n;
  };
  const fromRows = (name: string, rows: string[][]) => {
    const s = io.newSheet(unique(name));
    rows.forEach((r, i) => r.forEach((v, j) => { if (v !== '') s.cells.set(`${i},${j}`, v.startsWith('=') ? `'${v}` : v); }));
    book.push(s);
  };
  await eachOrReject(items, c, async it => {
    const bytes = await it.read();
    if (it.kind === 'sheet' && /\.(xlsx|xlsm)$/i.test(it.name)) {
      const own = io.readXlsx(bytes), map = new Map<string, string>();
      for (const s of own) { const n = unique(own.length > 1 ? s.name : base(it.name)); map.set(s.name, n); s.name = n; book.push(s); }
      for (const s of own) for (const [k, v] of s.cells) if (v.startsWith('=')) s.cells.set(k, renameRefs(v, n => map.get(n)));
      losses.push(...it.losses);
    } else if (it.kind === 'sheet') {
      for (const s of await sheetRows(it.name, bytes)) fromRows(base(it.name), s.rows);
    } else {
      const sec = await readSection(it, c);
      if (!sec.tables.length) { losses.push(`${it.name}: has no tables, so it is not in the workbook`); return; }
      sec.tables.forEach((t, i) => fromRows(sec.tables.length > 1 ? `${base(it.name)} ${i + 1}` : base(it.name), t));
    }
  });
  if (!book.length) throw new Error('none of the files has a table to put in a workbook');
  return { bytes: io.writeXlsx(book, title), losses };
}

register({
  id: 'topdf', label: 'Make PDFs', takes: READABLE.filter(k => k !== 'pdf'), mode: 'each', defaults: {}, fields: () => [{ k: 'note', text: 'Each picture, document, sheet or text file becomes a PDF.' }],
  gives: () => 'pdf',
  async run(items, _p, c) {
    const { asPdf } = await import('../workflow/inputs');
    return Promise.all(items.map(async it => {
      const r = await asPdf({ name: it.name, bytes: await it.read() });
      if (typeof r === 'string') throw new Error(r);
      return made(c, r.name, 'pdf', r.bytes, [it], it.losses);
    }));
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
    let bytes: Uint8Array, losses: string[] = [], used = list.length;
    if (into === 'pdf') ({ bytes, losses } = await combinePdf(list, p, c));
    else if (into === 'sheet') ({ bytes, losses } = await combineSheet(list, c, name));
    else {
      const sections: Section[] = [];
      const read = await eachOrReject(list, c, it => readSection(it, c, { shrink: into === 'web' && !!p.shrink }));
      used = read.length;
      for (const { v: s } of read) { s.html = noRemote(s.html); sections.push(s); losses.push(...s.losses); }
      grouped(sections);
      if (into === 'word') {
        const { htmlToDocx, picturesForWord } = await import('../office/docx-io');
        const html = sections.map(s => `<h1>${esc(s.title)}</h1>${s.html}`).join('');
        bytes = htmlToDocx(await picturesForWord(html), { w: 595, h: 842, margin: 72 }, name);
      } else bytes = new TextEncoder().encode(webPage(name, sections));
    }
    c.log(`Combined ${used} file${used === 1 ? '' : 's'} into ${name}.${EXT[into]}`);
    const out = made(c, `${name}.${EXT[into]}`, TARGET_KIND[into], bytes, list, [...new Set(losses)]);
    // keep: the result is set aside (written, no later brick takes it) and the files go on, for another result
    if (p.keep) return [{ ...out, final: true }, ...items];
    return [out];
  },
});

/** Items from files: the app and the command line make these from what they read off disk. */
export function itemFromFile(name: string, size: number, read: () => Promise<Uint8Array>, id: string, head?: Uint8Array): Item {
  return { id, name, kind: kindOf(name, head), size, read, sources: [{ file: name }], losses: [] };
}
