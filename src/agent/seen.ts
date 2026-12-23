// Whether the words an answer quotes can be seen on their page. A file can hold words nobody sees: white on white, drawn
// invisible, under a box, or off the page. The page is drawn and looked at where the words are: where nothing stands
// out, they are not seen, however the file hides them. Words drawn without ink over a picture are its search layer
// (OCR), and the picture shows them; without a picture under those very words they are hidden.
import type { Cite, Reply } from './chat';

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Box { x: number; y: number; w: number; h: number }
/** Words on a page with their box, in points from the top left of the page as shown. */
export interface Piece { text: string; box: Box; /** drawn without ink, with a picture under it: a scan's search layer */ layer?: boolean }

/* how far apart two shades must be to count as something there: grey 0.95 on white (13) can be read, 0.98 cannot */
const BLANK = 9;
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
  return Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < BLANK;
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
export interface PageLook { pieces: Piece[]; px: Pixels; scale: number }
/** Marks what a reply quotes and a reader cannot see. `look`: a page of a file, drawn; null when it cannot be. */
export async function markUnseen(r: Reply, look: (path: string, name: string, page: number) => Promise<PageLook | null>): Promise<number> {
  const pages = new Map<string, Promise<PageLook | null>>();
  let n = 0;
  for (const x of quoted(r).slice(0, 30)) {
    const key = `${x.path}\u0000${x.name}\u0000${x.page}`;
    if (!pages.has(key)) { if (pages.size >= 8) continue; pages.set(key, look(x.path, x.name, x.page).catch(() => null)); }
    const p = await pages.get(key);
    if (!p) continue;
    if (unseenIn(x.quote, p.pieces, y => !y.layer && blankAt(p.px, y.box, p.scale)).length) { x.mark(); n++; }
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
    const pieces: Piece[] = runs.map(r => {
      const { x, y } = r.rect.origin, { width: w, height: h } = r.rect.size;
      const box = !t || rot === 0 ? { x, y, w, h } : rot === 1 ? { x: t.h - y - h, y: x, w: h, h: w } : rot === 2 ? { x: t.w - x - w, y: t.h - y - h, w, h } : { x: y, y: t.w - x - w, w: h, h: w };
      return { text: r.text, box };
    });
    const look: PageLook = { pieces, px, scale };
    /* (the file is read a second time only when something on the page is not seen) */
    const blank = pieces.filter(p => p.text.trim() && blankAt(px, p.box, scale));
    if (blank.length) await markLayer(bytes, page, blank);
    return look;
  } finally { closeChars(key); }
}
/** Marks the pieces that are a scan's search layer: drawn without ink, and over a picture. */
async function markLayer(bytes: Uint8Array, page: number, pieces: Piece[]): Promise<void> {
  const [{ PDFDocument }, { scanPage }, { textStarts }] = await Promise.all([import('pdf-lib'), import('../core/content'), import('./text-starts')]);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }), p = doc.getPages()[page - 1];
  if (!p) return;
  const { images, invisibleText } = scanPage(doc, p);
  if (!invisibleText || !images.length) return;
  const starts = textStarts(doc, p);
  for (const x of pieces) {
    const cx = x.box.x + x.box.w / 2, cy = x.box.y + x.box.h / 2;
    x.layer = images.some(im => cx >= im.x && cx <= im.x + im.w && cy >= im.y && cy <= im.y + im.h) && withoutInk(x.box, starts);
  }
}
/** Where a piece of text starts on the page as shown, which way it runs, and whether it is drawn without ink. */
export interface TextStart { x: number; y: number; dx: number; dy: number; none: boolean }
/** Whether the words in a box are drawn without ink: the text that starts nearest before their middle, on their line,
 *  says so. Where inked text starts at the same place, they are not. */
export function withoutInk(b: Box, starts: TextStart[]): boolean {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  let best = Infinity, none = false;
  for (const s of starts) {
    const vx = cx - s.x, vy = cy - s.y, along = vx * s.dx + vy * s.dy, up = vx * s.dy - vy * s.dx;
    const thick = Math.abs(s.dx) * b.h + Math.abs(s.dy) * b.w;
    if (along < -1 || up < -0.4 * thick || up > 1.1 * thick) continue;
    if (along < best - 0.5) { best = along; none = s.none; } else if (along < best + 0.5) { none &&= s.none; best = Math.min(best, along); }
  }
  return none;
}
