// Pages that may show words no search finds, since nothing on them says so as text: scans, letters whose font does not say
// what they are, stamps. Redact names them (the window) or asks first (a redaction with no window).
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFStream, PDFString, type PDFPage } from 'pdf-lib';
import { shownSize, userUnit } from '../core/page-size';
import { tn } from '../i18n/i18n';

const N = (k: string) => PDFName.of(k), dict = (o: unknown) => (o instanceof PDFDict ? o : o instanceof PDFStream ? o.dict : undefined);
/** A font whose letters cannot be told: only glyph numbers, or names like /g12, with no list of what they stand for. */
function unread(f: PDFDict): boolean {
  if (f.has(N('ToUnicode'))) return false;
  const kind = f.get(N('Subtype'))?.toString(), enc = f.lookup(N('Encoding')), diff = dict(enc)?.lookup(N('Differences'));
  if (kind === '/Type0') {
    const down = f.lookup(N('DescendantFonts')), info = dict(dict(down instanceof PDFArray ? down.lookup(0) : undefined)?.lookup(N('CIDSystemInfo')))?.lookup(N('Ordering'));
    return /Identity/.test(String(enc)) && !/^(GB1|CNS1|Japan1|Korea1|KR)$/.test(info instanceof PDFString || info instanceof PDFHexString ? info.decodeText() : '');
  }
  const names = diff instanceof PDFArray ? diff.asArray().filter((x): x is PDFName => x instanceof PDFName).map(x => x.decodeText()).filter(x => x !== '.notdef') : [];
  return names.filter(x => /^(g|c|cid|glyph|a|x|index)\d+$/i.test(x)).length > names.length / 2;
}
/** Whether any font a page's list, or a drawing in it, gives passes the test. */
function anyFont(res: unknown, test: (f: PDFDict) => boolean, seen = new Set<unknown>()): boolean {
  const r = dict(res); if (!r || seen.has(r)) return false;
  seen.add(r);
  const each = (k: string) => { const d = r.lookup(N(k)); return d instanceof PDFDict ? d.keys().map(x => dict(d.lookup(x))).filter((x): x is PDFDict => !!x) : []; };
  return each('Font').some(test) || each('XObject').some(x => anyFont(x.lookup(N('Resources')), test, seen));
}
/** A stamp or a typed comment that draws letters none of the places looked in holds: there is no text of it but its look. */
function drawnOnly(page: PDFPage): boolean {
  const l = page.node.lookup(N('Annots')); if (!(l instanceof PDFArray)) return false;
  return l.asArray().some((_, i) => {
    const a = dict(l.lookup(i)), said = a?.lookup(N('Contents')), look = dict(a?.lookup(N('AP')))?.lookup(N('N'));
    if (!a || ['/Widget', '/Link', '/Popup'].includes(String(a.get(N('Subtype')))) || ((said instanceof PDFString || said instanceof PDFHexString) && said.decodeText().trim())) return false;
    return anyFont(dict(look)?.lookup(N('Resources')), f => f.get(N('Subtype'))?.toString() === '/Type0' || unread(f));
  });
}
/** Pages (from 1) that may show the words where nothing read here says so: no text at all, a line or two on a page that is
 *  mostly a picture (a scan with a page number typed under it), or letters whose font does not say what they are. */
export async function maybeUnread(texts: string[], bytes: Uint8Array): Promise<number[]> {
  const { scanPage } = await import('../core/content'), doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return texts.flatMap((x, i) => {
    if (!x.trim()) return [i + 1];
    try {
      const page = doc.getPage(i);
      if (anyFont(page.node.Resources(), unread) || drawnOnly(page)) return [i + 1];
      if (x.trim().length >= 200) return [];
      /* (the page as it shows, its crop box, in the page's own units, as the pictures' boxes are; of a picture, the part
         that shows) */
      const s = scanPage(doc, page), u = userUnit(page), { w, h } = shownSize(page), W = w / u, H = h / u;
      const seen = (at: number, size: number, most: number) => Math.max(0, Math.min(at + size, most) - Math.max(at, 0));
      return s.cut > 0 || s.images.reduce((n, m) => n + seen(m.x, m.w, W) * seen(m.y, m.h, H), 0) > W * H * 0.4 ? [i + 1] : [];
    } catch { return [i + 1]; }
  });
}
/** Those pages in one line, for whoever has to look at them. */
export const unreadSaid = (l: number[]) => tn(l.length, 'Page {pages} shows something that could not be read as text (a scan, say): look for the words there yourself.', 'Pages {pages} show something that could not be read as text (scans, say): look for the words there yourself.', { pages: `${l.slice(0, 8).join(', ')}${l.length > 8 ? '…' : ''}` });
