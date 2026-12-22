// Opening the kinds of file added in 1.1: diagrams from other drawing tools (draw.io, Excalidraw, SVG, Mermaid) as
// editable drawings, web pages in Web Studio, text and code files, RTF and OpenDocument as documents or sheets, and
// the picture kinds a PDF cannot hold as they are (WebP, GIF, BMP, AVIF) as PNG pages. Each says what came in and
// what did not, in the file's import note, like every other import.
import { t, tn } from '../i18n/i18n';
import { toast } from '../app/dom';
import { TEXT_EXTS } from './documents';

type F = { name: string; bytes: Uint8Array; path?: string; stamp?: string };
/* (a Dockerfile has no ending: its name says what it is) */
const ext = (n: string) => /\.([^.]+)$/.exec(n.toLowerCase())?.[1] ?? (/^dockerfile$/i.test(n) ? 'dockerfile' : '');
const MORE_PICTURES = /\.(webp|gif|bmp|avif|ico)$/i;
const base = (n: string) => n.replace(/\.drawio\.(png|svg)$/i, '').replace(/\.[^.]+$/, '');

/** True when this file is one of these kinds (so the opener hands it here). */
export function isMore(name: string, bytes: Uint8Array): boolean {
  const e = ext(name);
  return /\.(drawio|dio)$/i.test(name) || /\.drawio\.(png|svg)$/i.test(name) || ['excalidraw', 'svg', 'mmd', 'mermaid', 'html', 'htm', 'xhtml', 'rtf', 'odt', 'ods', 'odp'].includes(e)
    || TEXT_EXTS.includes(e) || MORE_PICTURES.test(name) || (e === 'xml' && /<mxfile\b|<mxGraphModel\b/.test(new TextDecoder().decode(bytes.subarray(0, 4000))));
}

/** Opens it; false when it could not be (said why). */
export async function openMore(f: F): Promise<boolean> {
  const e = ext(f.name);
  const P = await import('./passport');
  // a reader's own words are kept; a slip inside a damaged or deeply nested file is said plainly, as every other
  // opener says it (never the engine's own message)
  const fail = async (err: unknown) => { const { friendly } = await import('./open'); toast(t('{name} could not be opened: {reason}.', { name: f.name, reason: friendly(err) }), 'bad'); return false; };
  try {
    /* OpenDocument slides: made into a PDF by Office or LibreOffice on the PC, as Word or PowerPoint to PDF does */
    if (e === 'odp') {
      const out = await (await import('../office/own-pdf')).toPdf(f.name, f.bytes);
      const { openFiles } = await import('../app/actions');
      const made = (await openFiles([{ name: `${base(f.name)}.pdf`, bytes: out.bytes }])).length > 0;
      if (made && out.note) toast(out.note, out.warn ? 'bad' : undefined);
      return made;
    }
    /* diagrams: as many pages as the file has, each an editable drawing */
    const D = await import('./diagrams');
    const asDrawing = async (pages: import('./diagrams').DiagramPage[], kind: string) => {
      await (await import('../office/newfile')).openDrawingPages(`${base(f.name)}.pdf`, pages);
      const rep = P.newPassport(f, kind), shapes = pages.reduce((n, p) => n + p.page.boxes.length, 0), lines = pages.reduce((n, p) => n + p.page.links.length + p.page.ink.length, 0), skipped = pages.reduce((n, p) => n + p.skipped, 0);
      rep.into = t('A drawing'); rep.imported.push(tn(pages.length, '{n} page', '{n} pages'), t('{shapes} shapes and {links} lines', { shapes, links: lines }));
      const lost = pages[0]?.lost; if (lost) rep.left.push(tn(lost, '{n} page that could not be read', '{n} pages that could not be read'));
      if (skipped) rep.left.push(tn(skipped, '{n} item with no match here, drawn as its nearest shape or left out', '{n} items with no match here, drawn as their nearest shapes or left out'));
      P.keepPassport(rep);
      return true;
    };
    const mx = /\.(drawio|dio|xml)$/i.test(f.name) || /\.drawio\.(png|svg)$/i.test(f.name) || e === 'svg' ? D.mxfileOf(f.bytes) : null;
    if (mx) return await asDrawing(D.readDrawio(mx), t('draw.io diagram'));
    /* a picture named as draw.io names them, saved without its diagram: the picture */
    if (/\.drawio\.png$/i.test(f.name)) return (await (await import('../app/actions')).openFiles([{ name: `${base(f.name)}.png`, bytes: f.bytes }])).length > 0;
    if (/\.(drawio|dio)$/i.test(f.name)) throw new Error(t('it holds no diagram'));
    if (e === 'excalidraw') return await asDrawing(D.readExcalidraw(new TextDecoder().decode(f.bytes)), t('Excalidraw drawing'));
    if (e === 'svg') return await asDrawing(D.readSvgShapes(new TextDecoder().decode(f.bytes)), t('SVG picture'));
    if (e === 'mmd' || e === 'mermaid') return await asDrawing(await D.readMermaid(new TextDecoder().decode(f.bytes)), t('Mermaid flowchart'));
    /* a web page opens in Web Studio, to change as it looks or as code; Open as document there makes it a document */
    if (e === 'html' || e === 'htm' || e === 'xhtml') { await (await import('../web/studio')).editFile(f); return true; }
    const NF = await import('../office/newfile'), Doc = await import('./documents');
    const left: import('./documents').LeftOut = {};
    const lost = () => [...(left.pictures ? [t('Pictures')] : []), ...(left.tables ? [t('Tables (their text came in)')] : []), ...(left.notes ? [t('Footnotes and endnotes')] : []), ...(left.comments ? [t('Comments')] : []), ...(left.cut ? [t('the rest of the document (it is very long)')] : []), t('Fonts, sizes and colours')];
    if (e === 'rtf') { await NF.newDocument(undefined, Doc.rtfToHtml(new TextDecoder('windows-1252').decode(f.bytes), left), `${base(f.name)}.pdf`); note(P, f, t('RTF document'), t('A Write document'), lost()); return true; }
    if (e === 'odt') { await NF.newDocument(undefined, await Doc.odtToHtml(f.bytes, left), `${base(f.name)}.pdf`); note(P, f, t('OpenDocument text'), t('A Write document'), lost()); return true; }
    if (e === 'ods') {
      const sheets = (await Doc.odsToRows(f.bytes, left)).filter(s => s.rows.length);
      if (!sheets.length) throw new Error(t('it has no cells'));
      const { newSheet, key } = await import('../office/sheet-io');
      const book = sheets.map(s => { const sh = newSheet(s.name.slice(0, 31)); if (s.hidden) sh.hidden = true; s.rows.forEach((r, i) => r.forEach((v, j) => { if (v) sh.cells.set(key(i, j), v); if (v.startsWith('=')) sh.styles.set(key(i, j), { fmt: 'text' }); })); return sh; });
      (await import('../office/sheet')).openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: base(f.name), book });
      note(P, f, t('OpenDocument spreadsheet'), t('Sheets'), [t('Formulas (their results came in), formatting and charts'), ...(left.comments ? [t('Comments')] : []), ...(left.cut ? [t('rows, columns or sheets past the import limit')] : [])]);
      return true;
    }
    if (MORE_PICTURES.test(f.name)) {
      const png = await toPng(f.bytes);
      const { openFiles } = await import('../app/actions');
      return (await openFiles([{ name: `${base(f.name)}.png`, bytes: png }])).length > 0;
    }
    /* code, configs and plain text open in the code view: exactly as written, saved back as the same file */
    if (TEXT_EXTS.includes(e)) { await (await import('../code/editor')).openCode(f); return true; }
  } catch (err) { return fail(err); }
  return false;
}
function note(P: typeof import('./passport'), f: F, kind: string, into: string, left: string[]) { const rep = P.newPassport(f, kind); rep.into = into; rep.left.push(...left); P.keepPassport(rep); }

/** The most pixels a picture may have to be opened as PNG (a 108-megapixel phone photo still opens). */
const MAX_PIXELS = 120e6;
/** Width and height from the first bytes of a GIF, BMP, WebP or AVIF; null when they do not say. */
export function sizeOf(b: Uint8Array): { w: number; h: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), is = (at: number, s: string) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0)), u24 = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  if (b.length < 30) return null;
  if (is(0, 'GIF')) return { w: v.getUint16(6, true), h: v.getUint16(8, true) };
  if (is(0, 'BM')) return { w: Math.abs(v.getInt32(18, true)), h: Math.abs(v.getInt32(22, true)) };
  if (is(0, 'RIFF') && is(8, 'WEBP')) {
    if (is(12, 'VP8X')) return { w: 1 + u24(24), h: 1 + u24(27) };
    if (is(12, 'VP8L')) { const n = v.getUint32(21, true); return { w: 1 + (n & 0x3fff), h: 1 + ((n >>> 14) & 0x3fff) }; }
    return is(12, 'VP8 ') ? { w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff } : null;
  }
  /* ICO: the largest of its pictures (a PNG inside says its own size; 0 in the directory means 256) */
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) {
    let big: { w: number; h: number } | null = null;
    for (let k = 0, n = v.getUint16(4, true); k < n && 6 + 16 * k + 16 <= b.length; k++) {
      const e = 6 + 16 * k, at = v.getUint32(e + 12, true);
      const s = at + 24 <= b.length && b[at] === 0x89 && is(at + 1, 'PNG') ? { w: v.getUint32(at + 16), h: v.getUint32(at + 20) } : { w: b[e] || 256, h: b[e + 1] || 256 };
      if (!big || s.w * s.h > big.w * big.h) big = s;
    }
    return big;
  }
  /* AVIF: the largest size any of its parts gives */
  let best: { w: number; h: number } | null = null;
  if (is(4, 'ftyp')) for (let i = 8; i + 16 <= Math.min(b.length, 65536); i++) if (is(i, 'ispe')) { const w = v.getUint32(i + 8), h = v.getUint32(i + 12); if (!best || w * h > best.w * best.h) best = { w, h }; }
  return best;
}
/** A picture the browser can show (WebP, GIF's first frame, BMP, AVIF, ICO) as PNG bytes. */
async function toPng(bytes: Uint8Array): Promise<Uint8Array> {
  /* its size is read before it is drawn: past this the window can run out of memory */
  const s = sizeOf(bytes);
  if (s && s.w * s.h > MAX_PIXELS) throw new Error(t('the picture is too large ({w} × {h} pixels)', { w: s.w, h: s.h }));
  const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  bmp.close(); /* its decoded pixels let go now, not whenever the collector runs */
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error(t('the picture could not be read'));
  return new Uint8Array(await blob.arrayBuffer());
}
