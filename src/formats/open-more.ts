// Opening the kinds of file added in 1.1: diagrams from other drawing tools (draw.io, Excalidraw, SVG, Mermaid) as
// editable drawings, web pages in Web Studio, text and code files, RTF and OpenDocument as documents or sheets, and
// the picture kinds a PDF cannot hold as they are (WebP, GIF, BMP, AVIF) as PNG pages. Each says what came in and
// what did not, in the file's import note, like every other import.
import { t, tn } from '../i18n/i18n';
import { toast } from '../app/dom';
import { TEXT_EXTS } from './documents';

type F = { name: string; bytes: Uint8Array; path?: string; stamp?: string };
const ext = (n: string) => /\.([^.]+)$/.exec(n.toLowerCase())?.[1] ?? '';
export const MORE_PICTURES = /\.(webp|gif|bmp|avif|ico)$/i;
const base = (n: string) => n.replace(/\.drawio\.(png|svg)$/i, '').replace(/\.[^.]+$/, '');

/** True when this file is one of these kinds (so the opener hands it here). */
export function isMore(name: string, bytes: Uint8Array): boolean {
  const e = ext(name);
  return /\.(drawio|dio)$/i.test(name) || /\.drawio\.(png|svg)$/i.test(name) || ['excalidraw', 'svg', 'mmd', 'mermaid', 'html', 'htm', 'xhtml', 'rtf', 'odt', 'ods'].includes(e)
    || TEXT_EXTS.includes(e) || MORE_PICTURES.test(name) || (e === 'xml' && /<mxfile\b|<mxGraphModel\b/.test(new TextDecoder().decode(bytes.subarray(0, 4000))));
}

/** Opens it; false when it could not be (said why). */
export async function openMore(f: F): Promise<boolean> {
  const e = ext(f.name);
  const P = await import('./passport');
  const fail = (err: unknown) => { toast(t('{name} could not be opened: {reason}.', { name: f.name, reason: (err as Error)?.message ?? String(err) }), 'bad'); return false; };
  try {
    /* diagrams: as many pages as the file has, each an editable drawing */
    const D = await import('./diagrams');
    const asDrawing = async (pages: import('./diagrams').DiagramPage[], kind: string) => {
      await (await import('../office/newfile')).openDrawingPages(`${base(f.name)}.pdf`, pages);
      const rep = P.newPassport(f, kind), shapes = pages.reduce((n, p) => n + p.page.boxes.length, 0), lines = pages.reduce((n, p) => n + p.page.links.length + p.page.ink.length, 0), skipped = pages.reduce((n, p) => n + p.skipped, 0);
      rep.into = t('A drawing'); rep.imported.push(tn(pages.length, '{n} page', '{n} pages'), t('{shapes} shapes and {links} lines', { shapes, links: lines }));
      if (skipped) rep.left.push(tn(skipped, '{n} item with no match here, drawn as its nearest shape or left out', '{n} items with no match here, drawn as their nearest shapes or left out'));
      P.keepPassport(rep);
      return true;
    };
    const mx = /\.(drawio|dio|xml)$/i.test(f.name) || /\.drawio\.(png|svg)$/i.test(f.name) || e === 'svg' ? D.mxfileOf(f.bytes) : null;
    if (mx) return await asDrawing(D.readDrawio(mx), t('draw.io diagram'));
    if (/\.(drawio|dio)$/i.test(f.name) || /\.drawio\.png$/i.test(f.name)) throw new Error(t('it holds no diagram'));
    if (e === 'excalidraw') return await asDrawing(D.readExcalidraw(new TextDecoder().decode(f.bytes)), t('Excalidraw drawing'));
    if (e === 'svg') return await asDrawing(D.readSvgShapes(new TextDecoder().decode(f.bytes)), t('SVG picture'));
    if (e === 'mmd' || e === 'mermaid') return await asDrawing(await D.readMermaid(new TextDecoder().decode(f.bytes)), t('Mermaid flowchart'));
    /* a web page opens in Web Studio, to change as it looks or as code; Open as document there makes it a document */
    if (e === 'html' || e === 'htm' || e === 'xhtml') { await (await import('../web/studio')).editFile(f); return true; }
    const NF = await import('../office/newfile'), Doc = await import('./documents');
    if (e === 'rtf') { await NF.newDocument(undefined, Doc.rtfToHtml(new TextDecoder('windows-1252').decode(f.bytes)), `${base(f.name)}.pdf`); note(P, f, t('RTF document'), t('A Write document')); return true; }
    if (e === 'odt') { await NF.newDocument(undefined, await Doc.odtToHtml(f.bytes), `${base(f.name)}.pdf`); note(P, f, t('OpenDocument text'), t('A Write document')); return true; }
    if (e === 'ods') {
      const sheets = (await Doc.odsToRows(f.bytes)).filter(s => s.rows.length);
      if (!sheets.length) throw new Error(t('it has no cells'));
      const { newSheet, key } = await import('../office/sheet-io');
      const book = sheets.map(s => { const sh = newSheet(s.name.slice(0, 31)); s.rows.forEach((r, i) => r.forEach((v, j) => { if (v) sh.cells.set(key(i, j), v); })); return sh; });
      (await import('../office/sheet')).openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: base(f.name), book });
      note(P, f, t('OpenDocument spreadsheet'), t('Sheets'));
      return true;
    }
    if (MORE_PICTURES.test(f.name)) {
      const png = await toPng(f.bytes);
      const { openFiles } = await import('../app/actions');
      return (await openFiles([{ name: `${base(f.name)}.png`, bytes: png }])).length > 0;
    }
    if (TEXT_EXTS.includes(e)) {
      const { readText } = await import('./registry');
      await NF.newDocument(undefined, Doc.textToHtml(readText(f.bytes).text, f.name), `${f.name}.pdf`);
      note(P, f, t('Text file'), t('A Write document'));
      return true;
    }
  } catch (err) { return fail(err); }
  return false;
}
function note(P: typeof import('./passport'), f: F, kind: string, into: string) { const rep = P.newPassport(f, kind); rep.into = into; P.keepPassport(rep); }

/** A picture the browser can show (WebP, GIF's first frame, BMP, AVIF, ICO) as PNG bytes. */
async function toPng(bytes: Uint8Array): Promise<Uint8Array> {
  const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error(t('the picture could not be read'));
  return new Uint8Array(await blob.arrayBuffer());
}
