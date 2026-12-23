// Whether the words an answer quotes can be seen on their page. A file can hold words nobody sees: white on white, drawn
// invisible, under a box, or off the page. The page is drawn and looked at where the words are: where nothing stands
// out, they are not seen, however the file hides them. Invisible words over a scan are its search layer (OCR), and the
// scan shows them.
import type { Cite, Reply } from './chat';

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Box { x: number; y: number; w: number; h: number }
/** Words on a page with their box, in points from the top left of the page as shown. */
export interface Piece { text: string; box: Box }

/** True when nothing stands out inside the box (one flat colour), or it lies outside the page. `scale`: pixels a point. */
export function blankAt(px: Pixels, b: Box, scale: number): boolean {
  /* (the middle of the line's height: the line above or below may reach into its box) */
  const x0 = Math.max(0, Math.floor(b.x * scale)), x1 = Math.min(px.width, Math.ceil((b.x + b.w) * scale));
  const y0 = Math.max(0, Math.floor((b.y + b.h * 0.25) * scale)), y1 = Math.min(px.height, Math.ceil((b.y + b.h * 0.8) * scale));
  if (x1 - x0 < 1 || y1 - y0 < 1) return true;
  const lo = [255, 255, 255], hi = [0, 0, 0];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * px.width + x) * 4;
    for (let c = 0; c < 3; c++) { const v = px.data[i + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
  }
  return Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < 14;
}

const letters = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** The words of the quote that cannot be seen: pieces not seen, that the quote holds and no piece in view says too. */
export function unseenIn(quote: string, pieces: Piece[], hidden: (p: Piece) => boolean): string[] {
  const q = letters(quote), out: string[] = [];
  if (!q) return out;
  const near = pieces.filter(p => { const t = letters(p.text); return t.length >= 2 && (q.includes(t) || (q.length >= 4 && t.includes(q))); });
  if (!near.length) return out;
  const off = near.filter(hidden);
  if (!off.length) return out;
  const seen = pieces.filter(p => !off.includes(p) && !hidden(p)).map(p => letters(p.text)).join('');
  for (const p of off) if (!seen.includes(letters(p.text))) out.push(p.text.trim());
  return out;
}

/** The places a reply quotes: its words, where they are from, and how to mark them. */
interface Quoted { path: string; name: string; page: number; quote: string; mark(): void }
function quoted(r: Reply): Quoted[] {
  const out: Quoted[] = [];
  const add = (c: Cite, quote?: string) => { const q = c.quote ?? quote; if (q && c.page && !/^(pack|pin):/.test(c.path)) out.push({ path: c.path, name: c.name, page: c.page, quote: q, mark: () => { c.hidden = 'unseen'; } }); };
  if (r.kind === 'multi') return r.parts.flatMap(x => quoted(x.reply));
  if (r.kind === 'answer') { const lines = r.text.split('\n'); r.cites.forEach((c, i) => add(c, r.cites.length === 1 ? r.text : lines[i])); }
  else if (r.kind === 'sum') r.rows.forEach(c => add(c, c.amount));
  else if (r.kind === 'steps') r.cites.forEach((c, i) => add(c, r.steps[i]));
  else if (r.kind === 'summary') for (const l of r.lines) out.push({ path: r.path ?? 'open:', name: r.file ?? '', page: l.page, quote: l.text, mark: () => { l.unseen = true; } });
  return out;
}

/** The pages with words are read and drawn here (chat-ui.ts gives the app's; a test gives its own). */
export interface PageLook { pieces: Piece[]; px: Pixels; scale: number; /** a picture covers the page: words drawn invisible are its search layer */ scan: boolean }
/** Marks what a reply quotes and a reader cannot see. `look`: a page of a file, drawn; null when it cannot be. */
export async function markUnseen(r: Reply, look: (path: string, name: string, page: number) => Promise<PageLook | null>): Promise<number> {
  const pages = new Map<string, Promise<PageLook | null>>();
  let n = 0;
  for (const x of quoted(r).slice(0, 30)) {
    const key = `${x.path}\u0000${x.name}\u0000${x.page}`;
    if (!pages.has(key)) { if (pages.size >= 8) continue; pages.set(key, look(x.path, x.name, x.page).catch(() => null)); }
    const p = await pages.get(key);
    if (!p || p.scan) continue;
    if (unseenIn(x.quote, p.pieces, y => blankAt(p.px, y.box, p.scale)).length) { x.mark(); n++; }
  }
  return n;
}

/** A page of a PDF as it shows, with its words: turned as the page is, inside its crop box. */
export async function lookAt(bytes: Uint8Array, page: number): Promise<PageLook | null> {
  if (String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') return null;
  const [{ charRunsOf, closeChars }, { renderer }] = await Promise.all([import('../engine/text-chars'), import('../app/state')]);
  const key = `seen:${crypto.randomUUID()}`, scale = 2;
  try {
    const runs = await charRunsOf(key, bytes, page - 1);
    if (!runs?.length) return null;
    const px = await renderer.withDoc(bytes, (e, d) => renderer.pixels(e, d, page - 1, scale));
    const t = runs.turn, rot = ((t?.rot ?? 0) % 4 + 4) % 4;
    const pieces = runs.map(r => {
      const { x, y } = r.rect.origin, { width: w, height: h } = r.rect.size;
      const box = !t || rot === 0 ? { x, y, w, h } : rot === 1 ? { x: t.h - y - h, y: x, w: h, h: w } : rot === 2 ? { x: t.w - x - w, y: t.h - y - h, w, h } : { x: y, y: t.w - x - w, w: h, h: w };
      return { text: r.text, box };
    });
    const look: PageLook = { pieces, px, scale, scan: false };
    /* (the file is read a second time only when something on the page is not seen) */
    if (pieces.some(p => p.text.trim().length > 1 && blankAt(px, p.box, scale))) look.scan = await overScan(bytes, page);
    return look;
  } finally { closeChars(key); }
}
/** Invisible words with a picture over the page: a scan's search layer. */
async function overScan(bytes: Uint8Array, page: number): Promise<boolean> {
  const [{ PDFDocument }, { scanPage }, { visibleBox }] = await Promise.all([import('pdf-lib'), import('../core/content'), import('../core/page-size')]);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }), p = doc.getPages()[page - 1];
  if (!p) return false;
  const s = scanPage(doc, p), b = visibleBox(p), shown = p.getRotation().angle % 180 ? b.height : b.width;
  return s.invisibleText > 0 && s.images.some(im => im.w > shown * 0.8);
}
