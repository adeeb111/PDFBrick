// A .brick project file checked before anything in it is used: its size and parts before unpacking (no zip bombs),
// and its contents list (manifest) field by field. Kept apart from the project engine so it can be tested alone.
import { unzipSync, zipSync, strFromU8 } from 'fflate';
import { t } from '../i18n/i18n';

export const MAX_ENTRY = 256 * 1024 * 1024;
const MAX_TOTAL = 1024 * 1024 * 1024, MAX_DOCS = 100, MAX_BOOKS = 50;
/** Longest names kept (a Windows file name is at most 255 characters). */
const MAX_NAME = 255;

/** What is wrong with a project file, or null: names, counts and the declared unpacked sizes, before unpacking. */
export function checkArchive(bytes: Uint8Array): string | null {
  let total = 0, count = 0, bad: string | null = null; const names = new Set<string>();
  try {
    unzipSync(bytes, { filter: f => {
      /* (more entries than fit in the file, 46 bytes each at least: a lying directory, not walked for hours) */
      if (++count * 46 > bytes.length) throw new Error('not a zip');
      total += f.originalSize;
      if (names.has(f.name)) bad = t('it holds two parts with one name'); names.add(f.name);
      if (count > MAX_DOCS + MAX_BOOKS + 8) bad = t('it holds too many parts');
      else if (f.originalSize > MAX_ENTRY) bad = t('one of its parts is larger than 256 MB');
      else if (total > MAX_TOTAL) bad = t('it unpacks to more than 1 GB');
      // a tiny part claiming a huge size: a zip bomb, not a project. Documents are left out: a real PDF can pack that
      // tightly (a blank page scanned without compression), and their size is held by the limits above
      else if (!/^docs\/\d+\.pdf$/.test(f.name) && f.originalSize > 1024 * 1024 && f.size > 0 && f.originalSize / f.size > 1000) bad = t('one of its parts is packed suspiciously tightly');
      return false;
    } });
  } catch { return t('it is not a zip file'); }
  return bad;
}

type Manifest = { app: string; kind: 'project'; v: number; name: string; docs: { file: string; name: string }[]; books: { id: string; name: string; file: string }[]; story: string };
/** The manifest as this version reads it: right kind, a version it knows, and every list and name the right type. */
export function readManifest(raw: unknown): Manifest | string {
  if (!raw || typeof raw !== 'object') return t('its contents list is missing');
  const m = raw as Record<string, unknown>;
  if (m.kind !== 'project') return t('it is not a PDFBrick project');
  if (m.app !== undefined && m.app !== 'PDFBrick') return t('it was made by another program');
  // version 1 only when the field is absent: "2", null or 1.5 are not versions
  const v = m.v === undefined ? 1 : m.v;
  if (typeof v !== 'number') return t('its version is not valid');
  if (!Number.isInteger(v) || v < 1) return t('its version is not valid');
  if (v > 1) return t('it was saved by a newer PDFBrick (project version {v}); update PDFBrick to open it', { v });
  const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : null);
  const nameOf = (x: unknown) => (typeof x === 'string' ? cutName(x, MAX_NAME) : null);
  const docs = Array.isArray(m.docs) ? m.docs : m.docs === undefined ? [] : null;
  const books = Array.isArray(m.books) ? m.books : m.books === undefined ? [] : null;
  if (!docs || !books) return t('its contents list is damaged');
  if (docs.length > MAX_DOCS || books.length > MAX_BOOKS) return t('it lists too many files');
  const out: Manifest = { app: 'PDFBrick', kind: 'project', v, name: nameOf(m.name) ?? '', docs: [], books: [], story: str(m.story, 40) ?? '' };
  const seen = new Set<string>();
  for (const d of docs) {
    const file = str((d as Record<string, unknown>)?.file, 40), name = nameOf((d as Record<string, unknown>)?.name);
    if (!file || !/^docs\/\d+\.pdf$/.test(file)) return t('a file in its list is not valid');
    // the same part listed twice is a damaged list (it would open twice)
    if (seen.has(file)) return t('its contents list names a file twice');
    seen.add(file); out.docs.push({ file, name: name || 'Document.pdf' });
  }
  for (const b of books) {
    const r = b as Record<string, unknown>, file = str(r?.file, 80), id = str(r?.id, 40)?.replace(/[^\w-]/g, '');
    if (!file || !/^books\/[\w-]+\.json$/.test(file) || !id) return t('a workbook in its list is not valid');
    // two workbooks with one id or one file would overwrite each other on the next save
    if (seen.has(file) || seen.has(`id:${id}`)) return t('its contents list names a workbook twice');
    seen.add(file); seen.add(`id:${id}`);
    out.books.push({ id, name: nameOf(r.name) || 'Workbook', file });
  }
  if (out.story && out.story !== 'story.json') return t('its story entry is not valid');
  return out;
}

/** A name cut to `max` characters on a character boundary (never half an emoji), keeping its extension. */
export function cutName(s: string, max: number): string {
  if (s.length <= max) return s;
  const ext = /\.[^.\s]{1,10}$/.exec(s)?.[0] ?? '';
  let out = '';
  for (const ch of s.slice(0, s.length - ext.length)) { if (out.length + ch.length + ext.length > max) break; out += ch; }
  return out + ext;
}

let crcTable: Uint32Array | null = null;
/** CRC-32, the check value a zip keeps for each part. */
export function crc32(b: Uint8Array): number {
  const T = crcTable ??= (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Each part's check value, by name, from the archive's own directory at its end. */
function partCrcs(z: Uint8Array): Map<string, number> {
  const out = new Map<string, number>(), v = new DataView(z.buffer, z.byteOffset, z.byteLength);
  let e = -1;
  for (let i = z.length - 22; i >= Math.max(0, z.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) return out;
  let n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true);
  const dec = new TextDecoder();
  while (n-- > 0 && p + 46 <= z.length && v.getUint32(p, true) === 0x02014b50) {
    const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
    out.set(dec.decode(z.subarray(p + 46, p + 46 + nl)), v.getUint32(p + 16, true));
    p += 46 + nl + xl + cl;
  }
  return out;
}

/** The parts whose names match `want`, unpacked one at a time and each checked against its check value: a part that
 *  does not unpack, or unpacks to something else than was saved, is listed in `damaged` and the others still open.
 *  Throws only when the file is not a zip at all. */
export function unzipParts(bytes: Uint8Array, want: RegExp): { parts: Record<string, Uint8Array>; damaged: Set<string> } {
  const names = new Set<string>(), tooBig = new Set<string>();
  /* the same limits as checkArchive, here too, for a caller that did not check first: a part over 256 MB is not
     unpacked (it is listed as damaged), and an archive that would unpack to more than 1 GB is refused */
  let total = 0, seen = 0;
  unzipSync(bytes, { filter: f => {
    /* (more entries than fit in the file, 46 bytes each at least: a lying directory, not walked for hours) */
    if (++seen * 46 > bytes.length) throw new Error(t('it is not a zip file'));
    if (!want.test(f.name)) return false;
    if (f.originalSize > MAX_ENTRY) { tooBig.add(f.name); return false; }
    total += f.originalSize;
    if (total > MAX_TOTAL) throw new Error(t('it unpacks to more than 1 GB'));
    /* (unpacked once: a name that is there many times was unpacked as many times, each time all of them) */
    if (names.has(f.name)) { tooBig.add(f.name); return false; }
    names.add(f.name);
    return false;
  } });
  for (const n of tooBig) names.delete(n);
  const crcs = partCrcs(bytes), parts: Record<string, Uint8Array> = {}, damaged = new Set<string>(tooBig);
  for (const name of names) {
    try {
      const got = unzipSync(bytes, { filter: f => f.name === name })[name];
      if (!got || crcs.get(name) === undefined || crc32(got) !== crcs.get(name)) throw new Error('damaged');
      parts[name] = got;
    } catch { damaged.add(name); }
  }
  return { parts, damaged };
}

/** Packs a project and checks it the way opening will read it: limits, the contents list, and every part it names
 *  present in the archive's own directory. Only the contents list is unpacked again, never the documents. Runs in a
 *  worker when one is available (pack.worker.ts), so a big project does not hold up the window. */
export function packProject(files: Record<string, Uint8Array>): { zipped: Uint8Array } | { error: string } {
  const zipped = zipSync(files, { level: 6 });
  const bad = checkArchive(zipped);
  if (bad) return { error: bad };
  const names = new Set<string>();
  const back = unzipSync(zipped, { filter: f => { names.add(f.name); return f.name === 'manifest.json'; } });
  const m = back['manifest.json'] ? readManifest(JSON.parse(strFromU8(back['manifest.json']))) : 'it could not be packed';
  if (typeof m === 'string') return { error: m };
  const missing = [...m.docs.map(d => d.file), ...m.books.map(b => b.file), ...(m.story ? [m.story] : [])].find(f => !names.has(f));
  return missing ? { error: `${missing} did not pack` } : { zipped };
}

// ---------------------------------------------------------------- the project inside a PDF
/** The marker a project PDF carries in its document information (kept out of compressed streams, so it is found
 *  without reading the whole PDF). */
export const PROJECT_MARK = 'PDFBrickProject';

/** The cover title drawn by the app (any script, any emoji, wrapped): a PNG and its size in points, or null. */
export type CoverTitle = (title: string, maxWidth: number) => Promise<{ png: Uint8Array; w: number; h: number } | null>;

/** Lines of `text` that fit `max` points in a standard font: characters the font cannot write become ?, long words
 *  are broken, and anything past `maxLines` ends in an ellipsis. */
export function fitLines(text: string, font: { encodeText(t: string): unknown; widthOfTextAtSize(t: string, s: number): number }, size: number, max: number, maxLines = 4): string[] {
  const safe = [...text].map(ch => { try { font.encodeText(ch); return ch; } catch { return '?'; } }).join('');
  const w = (t: string) => font.widthOfTextAtSize(t, size), lines: string[] = [];
  let cur = '';
  for (const word of safe.split(/\s+/).filter(Boolean)) {
    let wd = word;
    while (w(wd) > max) {           /* a word wider than the page: broken where it fills the line */
      let k = wd.length; while (k > 1 && w(wd.slice(0, k)) > max) k--;
      if (cur) { lines.push(cur); cur = ''; }
      lines.push(wd.slice(0, k)); wd = wd.slice(k);
    }
    if (!cur) cur = wd; else if (w(`${cur} ${wd}`) <= max) cur += ` ${wd}`; else { lines.push(cur); cur = wd; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { let last = lines[maxLines - 1]; while (last && w(`${last}…`) > max) last = last.slice(0, -1); lines.splice(maxLines - 1, lines.length, `${last}…`); }
  return lines;
}

/** One PDF: every document's pages one after another (any PDF reader shows them), with the .brick attached. */
export async function projectPdf(name: string, brick: Uint8Array, docs: Uint8Array[], extra: string, cover?: CoverTitle, names: string[] = []): Promise<Uint8Array> {
  const { PDFDocument, PDFName, PDFString, PDFDict, PDFArray } = await lib();
  const out = await PDFDocument.create();
  // each file's own bookmarks under one for the file, and its attached files, so nothing is lost in the one PDF
  const marks: Mark[] = [], files: { name: string; bytes: Uint8Array; from: string }[] = [];
  for (const [di, d] of docs.entries()) {
    const src = await PDFDocument.load(d, { ignoreEncryption: true, updateMetadata: false });
    const first = out.getPageCount(), label = names[di]?.split('/').pop()?.replace(/\.[^.]+$/, '') || `File ${di + 1}`;
    const pageAt = new Map(src.getPages().map((pg, i) => [pg.ref.toString(), first + i]));
    try { marks.push({ title: label, page: first, kids: readOutline(src, pageAt) }); } catch { marks.push({ title: label, page: first, kids: [] }); }
    try { for (const f of readAttachments(src)) files.push({ ...f, from: label }); } catch { /* a damaged list of attachments: the pages still come */ }
    // form fields are drawn into the pages (filled values stay visible and print in any reader): fields of several
    // files cannot share one form safely (two files may both have a "Name" field). The fillable originals are in
    // the attached project, unchanged.
    try {
      const form = src.getForm();
      if (form.getFields().length) {
        const { flattenFields, refreshFields } = await import('../core/form-flatten');
        await refreshFields(src); flattenFields(src, 'screen');
        /* pdf-lib leaves the pages listing the fields it took away: those entries would be copied pointing at nothing */
        for (const pg of src.getPages()) {
          const an = pg.node.lookup(PDFName.of('Annots'));
          if (!(an instanceof PDFArray)) continue;
          const keep = an.asArray().filter(r => src.context.lookup(r) instanceof PDFDict);
          if (keep.length) pg.node.set(PDFName.of('Annots'), src.context.obj(keep)); else pg.node.delete(PDFName.of('Annots'));
        }
      }
    } catch { /* a form pdf-lib cannot read: the pages are copied as they are */ }
    // a link to a page of the same file is noted and taken off before copying (copying it would bring a second copy of
    // the page it points to, outside the joined PDF's pages), then pointed at that page's copy
    const links: { page: number; k: number; to: number; view: import('pdf-lib').PDFObject[] }[] = [];
    try {
      const dest = destReader(src, pageAt);
      src.getPages().forEach((pg, i) => {
        const annots = pg.node.Annots();
        for (let k = 0; annots && k < annots.size(); k++) {
          const a = annots.lookupMaybe(k, PDFDict);
          if (!a || a.lookup(PDFName.of('Subtype'))?.toString() !== '/Link') continue;
          const to = dest(a);
          if (!to.goTo) continue;
          if (to.aaKey) { const aa = a.lookup(PDFName.of('AA')); if (aa instanceof PDFDict) aa.delete(PDFName.of(to.aaKey)); }
          else { a.delete(PDFName.of('Dest')); a.delete(PDFName.of('A')); }
          if (to.page >= 0) links.push({ page: first + i, k, to: to.page, view: to.view });
        }
      });
    } catch { /* links that cannot be read are left as they are */ }
    const copied = await out.copyPages(src, src.getPageIndices());
    (await import('../core/page-scripts')).dropPageScripts(copied);
    copied.forEach(pp => out.addPage(pp));
    for (const l of links) {
      const a = out.getPage(l.page).node.Annots()?.lookupMaybe(l.k, PDFDict);
      a?.set(PDFName.of('Dest'), out.context.obj([out.getPage(l.to).ref, ...(l.view.length ? l.view : [PDFName.of('Fit')])]));
    }
  }
  // a project of workbooks only still needs a page: it says what is inside
  if (!out.getPageCount()) {
    const page = out.addPage([595, 842]), font = await out.embedFont('Helvetica'), M = 56, W = 595 - 2 * M;
    let y = 786;
    // the title in any script: drawn by the app with this computer's fonts when it can, else in Helvetica (wrapped,
    // with ? for what Helvetica cannot write) - never a failed export
    const pic = cover ? await cover(`${name}: a PDFBrick project`, W).catch(() => null) : null;
    if (pic) {
      const img = await out.embedPng(pic.png), k = Math.min(1, W / pic.w);
      y -= pic.h * k; page.drawImage(img, { x: M, y, width: pic.w * k, height: pic.h * k });
    } else for (const line of fitLines(`${name}: a PDFBrick project`, font, 18, W)) { y -= 24; page.drawText(line, { x: M, y, size: 18, font }); }
    y -= 14;
    for (const line of fitLines(`${extra}. Open this PDF in PDFBrick to work on them.`, font, 11, W, 3)) { y -= 16; page.drawText(line, { x: M, y, size: 11, font }); }
  }
  out.setTitle(name); out.setCreator('PDFBrick'); out.setProducer('PDFBrick');
  const what = /^0 workbooks?$/.test(extra) || !extra ? '' : extra.replace(/^0 workbooks and /, '');
  out.setSubject(`A PDFBrick project: open this PDF in PDFBrick to get ${what ? `its files and ${what}` : 'its files'} back.`);
  if (docs.length && out.getPageCount()) writeOutline(out, marks);
  const used = new Set<string>();
  for (const f of files) {
    let nm = `${f.from} - ${f.name}`.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').slice(0, 180), k = 2;
    while (used.has(nm.toLowerCase())) nm = nm.replace(/( \(\d+\))?(\.[^.]*)?$/, ` (${k++})$2`);
    used.add(nm.toLowerCase());
    await out.attach(f.bytes, nm, { description: `Attached to ${f.from}` });
  }
  // the attachment's name is a file name on Windows too
  await out.attach(brick, `${name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').trim() || 'Project'}.brick`, { mimeType: 'application/zip', description: 'The PDFBrick project (every file, workbook and the story)', creationDate: new Date(), modificationDate: new Date() });
  (out as unknown as { getInfoDict(): { set(k: unknown, v: unknown): void } }).getInfoDict().set(PDFName.of(PROJECT_MARK), PDFString.of('1'));
  return out.save({ useObjectStreams: false });
}

type Mark = { title: string; page: number; /** a web page it opens instead */ uri?: string; kids: Mark[] };
type PL = typeof import('pdf-lib');
let pl: PL | null = null;
let decodeWhole: typeof import('../inspect/stream').decodeWhole;
async function lib() { decodeWhole ??= (await import('../inspect/stream')).decodeWhole; return pl ??= await import('pdf-lib'); }


/** Reads where a bookmark or link goes: the page in the joined PDF (-1 when it goes nowhere in it), and the rest of its
 *  destination (how it is shown: /XYZ left top zoom, /Fit…). */
function destReader(src: import('pdf-lib').PDFDocument, pageAt: Map<string, number>) {
  const { PDFDict, PDFName, PDFArray, PDFRef, PDFNumber, PDFString, PDFHexString } = pl!;
  const named = (n: unknown): unknown => {
    // a named destination: looked up in /Dests (old style) or the /Names /Dests tree
    const key = n instanceof PDFString || n instanceof PDFHexString ? n.decodeText() : String(n).replace(/^\//, '');
    const old = src.catalog.lookup(PDFName.of('Dests')); if (old instanceof PDFDict) { const v = old.lookup(PDFName.of(key)); if (v) return v; }
    const names = src.catalog.lookup(PDFName.of('Names')), tree = names instanceof PDFDict ? names.lookup(PDFName.of('Dests')) : null;
    const walk = (node: unknown, depth: number): unknown => {
      if (!(node instanceof PDFDict) || depth > 20) return null;
      const arr = node.lookup(PDFName.of('Names'));
      if (arr instanceof PDFArray) for (let i = 0; i + 1 < arr.size(); i += 2) { const k = arr.lookup(i); if ((k instanceof PDFString || k instanceof PDFHexString) && k.decodeText() === key) return arr.lookup(i + 1); }
      const kids = node.lookup(PDFName.of('Kids'));
      if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) { const r = walk(kids.lookup(i), depth + 1); if (r) return r; }
      return null;
    };
    return walk(tree, 0);
  };
  return (it: import('pdf-lib').PDFDict): { page: number; view: import('pdf-lib').PDFObject[]; goTo: boolean; aaKey?: string } => {
    let d: unknown = it.lookup(PDFName.of('Dest')), goTo = !!d, aaKey: string | undefined;
    if (!d) { const a = it.lookup(PDFName.of('A')); if (a instanceof PDFDict && a.lookup(PDFName.of('S'))?.toString() === '/GoTo') { d = a.lookup(PDFName.of('D')); goTo = true; } }
    /* a link whose GoTo is one of its extra actions (on release, on press) */
    if (!d) {
      const aa = it.lookup(PDFName.of('AA'));
      if (aa instanceof PDFDict) for (const k of ['U', 'D']) { const a = aa.lookup(PDFName.of(k)); if (a instanceof PDFDict && a.lookup(PDFName.of('S'))?.toString() === '/GoTo') { d = a.lookup(PDFName.of('D')); goTo = true; aaKey = k; break; } }
    }
    /* a name is looked up; a destination written as a dictionary holds its own /D */
    if (d && !(d instanceof PDFArray) && !(d instanceof PDFDict)) d = named(d);
    if (d instanceof PDFDict) d = d.lookup(PDFName.of('D'));
    const p = d instanceof PDFArray ? d.get(0) : null;
    const view = d instanceof PDFArray ? d.asArray().slice(1).filter(x => !(x instanceof PDFRef)) : [];
    /* a page reference, or the page's number in its file */
    const n = p instanceof PDFNumber ? p.asNumber() : NaN, byNumber = Number.isInteger(n) && n >= 0 && n < src.getPageCount() ? src.getPage(n).ref : null;
    return { page: p instanceof PDFRef ? pageAt.get(p.toString()) ?? -1 : byNumber ? pageAt.get(byNumber.toString()) ?? -1 : -1, view, goTo, aaKey };
  };
}

/** A PDF's bookmarks with the page each goes to in the joined PDF (-1 when it goes nowhere in it). */
function readOutline(src: import('pdf-lib').PDFDocument, pageAt: Map<string, number>): Mark[] {
  const { PDFDict, PDFName, PDFString, PDFHexString } = pl!;
  const seen = new Set<unknown>(), dest = destReader(src, pageAt);
  const pageOf = (it: import('pdf-lib').PDFDict) => dest(it).page;
  const webOf = (it: import('pdf-lib').PDFDict) => { const a = it.lookup(PDFName.of('A')), u = a instanceof PDFDict && a.lookup(PDFName.of('S'))?.toString() === '/URI' ? a.lookup(PDFName.of('URI')) : null; return u instanceof PDFString || u instanceof PDFHexString ? { uri: u.decodeText() } : {}; };
  const list = (first: unknown, depth: number): Mark[] => {
    const out: Mark[] = [];
    for (let it = first, n = 0; it instanceof PDFDict && !seen.has(it) && n < 5000 && depth < 30; it = it.lookup(PDFName.of('Next')), n++) {
      seen.add(it);
      const t = it.lookup(PDFName.of('Title'));
      const m: Mark = { title: t instanceof PDFString || t instanceof PDFHexString ? t.decodeText() : '', page: pageOf(it), ...webOf(it), kids: list(it.lookup(PDFName.of('First')), depth + 1) };
      /* one that went somewhere that cannot be kept (another file, a menu command) and holds no others would open nothing */
      if (m.page < 0 && !m.uri && !m.kids.length && (it.has(PDFName.of('A')) || it.has(PDFName.of('Dest')))) continue;
      out.push(m);
    }
    return out;
  };
  const root = src.catalog.lookup(PDFName.of('Outlines'));
  return root instanceof PDFDict ? list(root.lookup(PDFName.of('First')), 0) : [];
}

/** The files attached to a PDF (its /EmbeddedFiles list), with their names. */
function readAttachments(src: import('pdf-lib').PDFDocument): { name: string; bytes: Uint8Array }[] {
  const { PDFDict, PDFName, PDFArray, PDFString, PDFHexString, PDFRawStream } = pl!;
  const names = src.catalog.lookup(PDFName.of('Names')), tree = names instanceof PDFDict ? names.lookup(PDFName.of('EmbeddedFiles')) : null;
  const out: { name: string; bytes: Uint8Array }[] = []; let left = MAX_TOTAL;
  const walk = (node: unknown, depth: number) => {
    if (!(node instanceof PDFDict) || depth > 20 || out.length >= 200) return;
    const arr = node.lookup(PDFName.of('Names'));
    if (arr instanceof PDFArray) for (let i = 0; i + 1 < arr.size(); i += 2) {
      const spec = arr.lookup(i + 1), k = arr.lookup(i);
      if (!(spec instanceof PDFDict)) continue;
      const ef = spec.lookup(PDFName.of('EF')), st = ef instanceof PDFDict ? ef.lookup(PDFName.of('F')) ?? ef.lookup(PDFName.of('UF')) : null;
      if (!(st instanceof PDFRawStream)) continue;
      const uf = spec.lookup(PDFName.of('UF')) ?? spec.lookup(PDFName.of('F')) ?? k;
      const nm = uf instanceof PDFString || uf instanceof PDFHexString ? uf.decodeText() : 'attachment';
      try { const b = decodeWhole(st, Math.min(MAX_ENTRY, left)); left -= b.length; out.push({ name: nm.split(/[\\/]/).pop() || 'attachment', bytes: b }); } catch { /* unreadable, or more than is unpacked here: left out */ }
    }
    const kids = node.lookup(PDFName.of('Kids'));
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(kids.lookup(i), depth + 1);
  };
  walk(tree, 0);
  return out;
}

const decodeURISafe = (u: string) => { try { return decodeURI(u); } catch { return u; } };
/** Writes bookmarks into a PDF made here (it has none of its own). */
function writeOutline(doc: import('pdf-lib').PDFDocument, marks: Mark[]) {
  const { PDFName, PDFHexString, PDFNumber, PDFString } = pl!;
  const ctx = doc.context, pages = doc.getPages();
  const root = ctx.obj({ Type: 'Outlines' }), rootRef = ctx.register(root);
  const build = (list: Mark[], parent: import('pdf-lib').PDFRef): { first?: import('pdf-lib').PDFRef; last?: import('pdf-lib').PDFRef; count: number } => {
    const refs = list.map(() => ctx.nextRef());
    let count = 0;
    list.forEach((m, i) => {
      const d = ctx.obj({});
      d.set(PDFName.of('Title'), PDFHexString.fromText(m.title || 'Untitled'));
      d.set(PDFName.of('Parent'), parent);
      if (i) d.set(PDFName.of('Prev'), refs[i - 1]);
      if (i < refs.length - 1) d.set(PDFName.of('Next'), refs[i + 1]);
      if (m.page >= 0 && pages[m.page]) d.set(PDFName.of('Dest'), ctx.obj([pages[m.page].ref, PDFName.of('Fit')]));
      else if (m.uri) d.set(PDFName.of('A'), ctx.obj({ S: 'URI', URI: PDFString.of(encodeURI(decodeURISafe(m.uri)).replace(/[()\\]/g, c => `%${c.charCodeAt(0).toString(16)}`)) }));
      const k = build(m.kids, refs[i]);
      /* closed: minus all the bookmarks below it, at every level */
      if (k.first) { d.set(PDFName.of('First'), k.first); d.set(PDFName.of('Last'), k.last!); d.set(PDFName.of('Count'), PDFNumber.of(-k.count)); }
      ctx.assign(refs[i], d);
      count += 1 + k.count;
    });
    return { first: refs[0], last: refs[refs.length - 1], count };
  };
  const top = build(marks, rootRef);
  if (!top.first) return;
  /* every bookmark is closed, so the file shows its top level */
  root.set(PDFName.of('First'), top.first); root.set(PDFName.of('Last'), top.last!); root.set(PDFName.of('Count'), PDFNumber.of(marks.length));
  doc.catalog.set(PDFName.of('Outlines'), rootRef);
}

/** Whether a PDF carries a PDFBrick project (the marker, searched in the raw bytes from the end, where it is). */
export function carriesProject(bytes: Uint8Array): boolean {
  const m = new TextEncoder().encode(`/${PROJECT_MARK}`);
  // the browser's own search finds each candidate (a byte-by-byte loop in script held a 100 MB file's opening for
  // seconds, with the window frozen)
  for (let i = bytes.length - m.length; i >= 0; i--) {
    i = bytes.lastIndexOf(m[0], i);
    if (i < 0) return false;
    let k = 1;
    while (k < m.length && bytes[i + k] === m[k]) k++;
    if (k === m.length) return true;
  }
  return false;
}

/** The .brick attached to a project PDF, checked as a project; `note` instead when it holds a project this version
 *  cannot open (a newer PDFBrick's), so the person is told why the PDF opens as a plain PDF; null when there is none. */
export async function projectInPdf(bytes: Uint8Array): Promise<{ name: string; bytes: Uint8Array } | { note: string } | null> {
  const { PDFDocument, PDFName, PDFDict, PDFArray, PDFRawStream, PDFHexString, PDFString } = await lib();
  let note: string | undefined;
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    // the attachments are a name tree: one list, or lists under Kids (as other programs write longer ones)
    const pairs: [unknown, unknown][] = [];
    const walk = (node: unknown, depth: number) => {
      if (!(node instanceof PDFDict) || depth > 20 || pairs.length > 1000) return;
      const arr = node.lookupMaybe(PDFName.of('Names'), PDFArray);
      if (arr) for (let i = 0; i + 1 < arr.size(); i += 2) pairs.push([arr.lookup(i), arr.lookup(i + 1)]);
      const kids = node.lookupMaybe(PDFName.of('Kids'), PDFArray);
      if (kids) for (let i = 0; i < kids.size(); i++) walk(kids.lookup(i), depth + 1);
    };
    walk(doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict)?.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict), 0);
    if (!pairs.length) return null;
    for (const [n, specRaw] of pairs) {
      const spec = specRaw instanceof PDFDict ? specRaw : undefined;
      const name = n instanceof PDFString || n instanceof PDFHexString ? n.decodeText() : '';
      if (!/\.brick$/i.test(name) || !spec) continue;
      const ef = spec.lookupMaybe(PDFName.of('EF'), PDFDict), stream = ef?.lookup(PDFName.of('F')) ?? ef?.lookup(PDFName.of('UF'));
      if (!(stream instanceof PDFRawStream)) continue;
      /* (a small file can unpack to gigabytes) */
      let brick: Uint8Array;
      try { brick = decodeWhole(stream, MAX_TOTAL); } catch { note ??= `it holds a project (${name}) that cannot be opened: it is damaged or too large. It opens here as a plain PDF.`; continue; }
      // a project only if it is one: a sound archive with a contents list this version reads (else the PDF opens
      // as a plain PDF, with no question)
      // a project that cannot be read here is noted (and the next attached one tried); the PDF then opens as a plain
      // PDF with the note saying why
      const bad = checkArchive(brick);
      if (bad) { note ??= `it holds a project (${name}) that cannot be opened: ${bad}. It opens here as a plain PDF.`; continue; }
      try {
        const inside = new Set<string>();
        const raw = unzipSync(brick, { filter: f => { inside.add(f.name); return f.name === 'manifest.json'; } })['manifest.json'];
        if (!raw) { note ??= `it holds a project (${name}) with no contents list. It opens here as a plain PDF.`; continue; }
        const m = readManifest(JSON.parse(strFromU8(raw)));
        if (typeof m === 'string') { const v = /project version (\d+)/.exec(m)?.[1]; note = v ? `it holds a project saved by a newer PDFBrick (project version ${v}). It opens here as a plain PDF; update PDFBrick to open the whole project.` : note ?? `it holds a project (${name}) that cannot be opened: ${m}. It opens here as a plain PDF.`; continue; }
        // every file its contents list names must be there, or opening it would lose some of the project
        const missing = [...m.docs.map(d => d.file), ...m.books.map(b => b.file), ...(m.story ? [m.story] : [])].filter(f => !inside.has(f));
        if (missing.length) { note ??= `it holds a project (${name}) with ${missing.length} of its files missing. It opens here as a plain PDF.`; continue; }
      } catch { note ??= `it holds a project (${name}) whose contents list is damaged. It opens here as a plain PDF.`; continue; }
      return { name, bytes: brick };
    }
  } catch { /* a damaged PDF: opened as a plain PDF */ }
  return note ? { note } : null;
}
