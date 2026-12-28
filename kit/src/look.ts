// A closer look at a file whose kind is known (identify.ts): its pages, slides or sheets where they can be counted without
// reading all of it, and what to warn of, put in `found`: 'macros', 'locked', 'drm', 'limited' and 'cut'.
import { strFromU8 } from 'fflate';
import { zipDirectory } from '../../src/formats/registry';
import { jpegEnded } from '../../src/formats/photo-meta';

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(Math.max(0, at), Math.max(0, at) + n));
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const num = (s: string | undefined) => (s && Number(s) > 0 ? Number(s) : undefined);

export async function look(kind: string, b: Uint8Array, found: Set<string>): Promise<number | undefined> {
  if (kind === 'pdf') return pdf(b, found);
  if (b[0] === 0x50 && b[1] === 0x4b) return zip(kind, b, found);
  if (b[0] === 0xd0 && b[1] === 0xcf) return found.has('locked') || found.has('cut') ? undefined : old(kind, b, found);
  if (kind === 'mobi') { const v = view(b), at = v.getUint32(78); if (v.getUint16(at + 12)) found.add('drm'); return undefined; }
  if (ended(kind, b) === false) found.add('cut');
  return kind === 'tiff' ? (await import('../../src/formats/tiff')).tiffPages(b) || undefined : undefined;
}

async function pdf(b: Uint8Array, found: Set<string>) {
  if (!/%%EOF|startxref/.test(ascii(b, b.length - 4096, 4096))) found.add('cut');
  const locked = (await import('../../src/search/marks')).pdfLocked(b);
  try { const n = await (await import('./pdf')).pdfPageCount(b); if (locked) found.add('limited'); return n; }
  catch (e) { if (locked && ((e as { code?: string }).code === 'locked' || /password|encrypt/i.test(String((e as Error)?.message)))) found.add('locked'); return undefined; }
}

async function zip(kind: string, b: Uint8Array, found: Set<string>) {
  const dir = zipDirectory(b); if (!dir) return undefined; const { names } = dir;
  if (dir.locked) found.add('locked');
  if (names.some(n => /(^|\/)vbaProject\.bin$/i.test(n) || /^(Basic\/[^/]+\/.+\.xml|Scripts\/.+)$/.test(n))) found.add('macros');
  /* (only a small part is unpacked, and never one that grows past a few megabytes) */
  const { safeUnzip } = await import('../../src/formats/zip'), part = (name: string) => { const p = names.includes(name) && safeUnzip(b, { want: n => n === name, maxEntry: 8 * 1024 * 1024 })[name]; return p ? strFromU8(p) : ''; };
  if (kind === 'docx') return num(/<Pages>(\d+)<\/Pages>/.exec(part('docProps/app.xml'))?.[1]);
  if (kind === 'pptx') return part('ppt/presentation.xml').match(/<p:sldId\b/g)?.length;
  if (kind === 'xlsx') return part('xl/workbook.xml').match(/<(?:\w+:)?sheet\b/g)?.length;
  if (kind === 'epub') { if ((await import('../../src/formats/epub-book')).bookLocked(part('META-INF/encryption.xml'))) found.add('drm'); return undefined; }
  if (kind === 'cbz') return names.filter(n => /\.(jpe?g|png|gif|webp|bmp)$/i.test(n)).length;
  if (kind === 'vsdx') return names.filter(n => /^visio\/pages\/page\d+\.xml$/.test(n)).length;
  if (/^od[a-z]$/.test(kind)) {
    if (/encryption-data/.test(part('META-INF/manifest.xml'))) { found.add('locked'); return undefined; }
    if (!/^od[tsp]$/.test(kind)) return undefined;
    if (kind !== 'odp') return num(new RegExp(`meta:${kind === 'ods' ? 'table' : 'page'}-count="(\\d+)"`).exec(part('meta.xml'))?.[1]);
    return part('content.xml').match(/<draw:page\b/g)?.length;
  }
  return undefined;
}

/** A file of Office 97 to 2003: its password, and the count its own summary keeps ([MS-OLEPS]). */
async function old(kind: string, b: Uint8Array, found: Set<string>) {
  const { rootStreams } = await import('../../src/tools/convert/office-doc'), SUM = '\x05SummaryInformation';
  const st = rootStreams(b, ['WordDocument', 'Workbook', 'Book', 'Current User', SUM]), w = st.get('WordDocument'), x = st.get('Workbook') ?? st.get('Book'), u = st.get('Current User');
  if (kind === 'doc' && w && view(w).getUint16(0x0a, true) & 0x100) found.add('locked');
  if (kind === 'ppt' && u && view(u).getUint32(12, true) === 0xf3d1c4df) found.add('locked');
  if (kind === 'xls' && x) {
    let sheets = 0; const v = view(x);
    for (let o = 0, n = 0; o + 4 <= x.length && n < 5000; n++) { const id = v.getUint16(o, true); if (id === 0x2f) found.add('locked'); if (id === 0x85) sheets++; if (id === 0x0a) break; o += 4 + v.getUint16(o + 2, true); }
    return sheets;
  }
  if (found.has('locked')) return undefined;
  if (kind === 'ppt') return (await import('../../src/office/ppt-records')).pptWords(b).slides.length;
  const s = kind === 'doc' ? st.get(SUM) : undefined; if (!s) return undefined;
  const v = view(s), at = v.getUint32(44, true), PAGES = 0x0e;
  for (let i = 0; i < Math.min(200, v.getUint32(at + 4, true)); i++) if (v.getUint32(at + 8 + i * 8, true) === PAGES) { const n = v.getUint32(at + v.getUint32(at + 12 + i * 8, true) + 4, true); return n > 0 && n < 100_000 ? n : undefined; }
  return undefined;
}

/** Whether a picture, sound or video has its end; undefined when its kind does not say. */
export function ended(kind: string, b: Uint8Array): boolean | undefined {
  const v = view(b), n = b.length;
  if (kind === 'png') { for (let i = 8; i + 12 <= n;) { const end = i + 12 + v.getUint32(i); if (end > n) return false; if (ascii(b, i + 4, 4) === 'IEND') return true; i = end; } return false; }
  if (kind === 'jpeg') return jpegEnded(b);
  if (kind === 'gif') return b.subarray(-64).includes(0x3b);
  if (/^(webp|wav|avi)$/.test(kind)) { const said = v.getUint32(4, true); return said === 0xffffffff || said + 8 <= n + 1; }
  if (kind === 'bmp') { const said = v.getUint32(2, true); return said <= n || said > 0x7fffffff; }
  if (ascii(b, 4, 4) === 'ftyp') {
    for (let o = 0, k = 0; k < 10_000; k++) { if (o === n) return true; if (o + 8 > n) return false; let size = v.getUint32(o); if (size === 1) { if (o + 16 > n) return false; size = v.getUint32(o + 8) * 2 ** 32 + v.getUint32(o + 12); } if (!size) return true; if (size < 8) return undefined; o += size; if (o > n) return false; }
  }
  if (kind === 'rtf') return /\}[\s\0]*$/.test(ascii(b, n - 64, 64));
  return undefined;
}
