// A PDF page's text as runs built letter by letter (text.worker.ts), for editing a PDF's text and for turning a PDF
// into Word or PowerPoint. Against the page engine's own runs: the spaces PDFium makes up inside a joined script's
// words (Bangla, Hindi, Thai…) are left out, a piece the file draws twice (Chrome's /ActualText) once, the true size
// (Chrome draws at three quarters), boxes to a fraction of a point, and each run's font by its own weight and name.
import type { PdfTextRun } from '@embedpdf/models';
import type { Char, FontRef, PageChars } from './text.worker';

/** A text run as the page engine gives it, built from the letters: its spaces are the file's (or a word's gap). */
/** base: the baseline (from the top); spaced: the page writes its own spaces between words. */
export type CharRun = PdfTextRun & { exact: true; unmapped: number; base: number; spaced: boolean };

let worker: Worker | null = null, seq = 0;
const waiting = new Map<number, (r: { page?: PageChars; fonts?: FontRef[]; error?: string }) => void>();
function ask(key: string, page: number, bytes?: Uint8Array): Promise<{ page?: PageChars; fonts?: FontRef[]; error?: string }> {
  if (!worker) {
    worker = new Worker(new URL('./text.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = e => { const f = waiting.get(e.data.id); waiting.delete(e.data.id); f?.(e.data); };
    worker.onerror = () => { for (const f of waiting.values()) f({ error: 'stopped' }); waiting.clear(); worker?.terminate(); worker = null; };
  }
  const id = ++seq;
  return new Promise(res => { waiting.set(id, res); worker!.postMessage({ id, key, page, bytes: bytes?.slice() }); });
}

/** The runs of one page of a file (by a key naming that file's revision), or null when they cannot be read this way
 *  (the page engine's own runs are used then). */
export async function charRunsOf(key: string, bytes: Uint8Array, page: number): Promise<CharRun[] | null> {
  if (typeof Worker === 'undefined') return null;
  try {
    let r = await ask(key, page);
    if (r.error === 'need the file') r = await ask(key, page, bytes);
    if (r.error || !r.page) return null;
    /* (a turned page: its letters' boxes are the page's own, not as shown) */
    if (r.page.rot) return null;
    return buildRuns(r.page, r.fonts ?? []);
  } catch { return null; }
}

/* scripts whose letters join into clusters (Indic, Thai, Lao, Myanmar, Khmer, Arabic, Hebrew, Syriac, Thaana) */
const JOINED = /[֐-ࣿऀ-෿฀-໿က-႟ក-៿]/;
/* Chinese and Japanese, and their punctuation: written without spaces made up between letters (not Korean: it
   spaces its words) */
const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
/* a script, roughly: Arabic's blocks as one, otherwise its block of 128 */
const scriptOf = (u: number) => u >= 0x600 && u < 0x900 ? 0x600 : u >> 7;
const isSpace = (u: number) => u === 32 || u === 0xA0 || u === 9;

/** The runs of a page from its letters: one run for each piece of one text object on one line, in one font. */
export function buildRuns(pc: NonNullable<PageChars>, fonts: FontRef[]): CharRun[] {
  /* (a letter with no text object is one PDFium made up too, as Chrome's Arabic shows: flagged or not) */
  const cs = pc.chars.map(c => c.obj === 0 && !c.gen ? { ...c, gen: 1 as const } : c);
  /* whether the page has spaces of its own (then no space is added for a gap) */
  const spaced = cs.some(c => !c.gen && c.u === 32);
  /* whether the file writes its own spaces between words in a joined script (Chrome, Word, LibreOffice do) */
  /* (by script: XeLaTeX writes none in Hindi though Hebrew on the same page has its own) */
  const ownSpaces = new Set<number>();
  cs.forEach((c, i) => {
    if (!c.gen && isSpace(c.u) && i > 0 && i + 1 < cs.length && JOINED.test(String.fromCodePoint(cs[i - 1].u)) && JOINED.test(String.fromCodePoint(cs[i + 1].u))) ownSpaces.add(scriptOf(cs[i - 1].u)).add(scriptOf(cs[i + 1].u));
  });
  const keep = cs.map((c, i) => {
    if (c.u === 13 || c.u === 10 || c.u === 0 || c.u === 0xFFFE && !c.gen) return false;
    if (!(c.gen && isSpace(c.u))) return true;
    /* a space PDFium made up: kept between words (a gap of a sixth of the size or more), or where either side is
       not a joined script; not inside a Bangla, Hindi or Thai word */
    let p = i - 1; while (p >= 0 && (isSpace(cs[p].u) || cs[p].u === 13 || cs[p].u === 10)) p--;
    let n = i + 1; while (n < cs.length && (isSpace(cs[n].u) || cs[n].u === 13 || cs[n].u === 10)) n++;
    if (p < 0 || n >= cs.length) return false;
    const a = cs[p], b = cs[n], size = Math.max(a.size, b.size, 1);
    const tight = [a, b].some(x => JOINED.test(String.fromCodePoint(x.u)) || CJK.test(String.fromCodePoint(x.u)));
    /* (a file that writes its own spaces in these scripts has none missing: PDFium's are all made up) */
    if (tight && (ownSpaces.has(scriptOf(a.u)) || ownSpaces.has(scriptOf(b.u)))) return false;
    const gap = b.l >= a.r ? b.l - a.r : a.l - b.r;
    return gap >= size * (tight ? 0.18 : 0.15);
  });
  type Piece = { text: string; l: number; r: number; b: number; t: number; sizes: number[]; font: number; obj: number; unmapped: number; oy: number; ys: number[] };
  const pieces: Piece[] = [];
  let cur: Piece | null = null, lastY = NaN, last: Char | null = null;
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (c.u === 13 || c.u === 10) { cur = null; last = null; continue; }
    if (!keep[i]) continue;
    const ch = String.fromCodePoint(c.u), box = c.r > c.l || c.t > c.b;
    /* (a made-up space goes with the piece before it) */
    const own = !(c.gen && isSpace(c.u));
    const newLine = own && box && !isNaN(lastY) && Math.abs(c.oy - lastY) > Math.max(1, c.size * 0.5);
    /* (a letter far from the one before, either side, starts a piece of its own: LibreOffice draws an Arabic line's
       closing stop at its far left in the middle of the line's letters) */
    const far = own && box && !!last && !isSpace(c.u) && Math.min(Math.abs(c.l - last.r), Math.abs(last.l - c.r)) > Math.max(c.size, 1) * 3;
    if (!cur || (own && (c.obj !== cur.obj || c.font !== cur.font)) || newLine || far) {
      cur = { text: '', l: Infinity, r: -Infinity, b: Infinity, t: -Infinity, sizes: [], font: c.font, obj: c.obj, unmapped: 0, oy: c.oy, ys: [] };
      pieces.push(cur);
    }
    cur.text += ch;
    if (box && own) { cur.l = Math.min(cur.l, c.l); cur.r = Math.max(cur.r, c.r); cur.b = Math.min(cur.b, c.b); cur.t = Math.max(cur.t, c.t); cur.sizes.push(c.size); cur.ys.push(c.oy); lastY = c.oy; if (!isSpace(c.u)) last = c; }
    if (c.err) cur.unmapped++;
  }
  /* a piece drawn twice at the same place (Chrome's ActualText marks): once */
  const out: Piece[] = [];
  for (const p of pieces) {
    if (!p.text.trim() || !isFinite(p.l)) { if (out.length && p.text.trim() === '' && !out[out.length - 1].text.endsWith(' ')) out[out.length - 1].text += ' '; continue; }
    /* (Chrome draws a joined cluster's marks as a small glyph of their own, above, carrying the cluster's letters again:
       the same letters, across inside a piece just before; or a small glyph mostly across one, as Thai's marks) */
    const txt = p.text.trim(), twin = out.slice(-3).find(q => (q.text.trim() === txt || q.text.trim().endsWith(txt)) && (overlap(p, q) > 0.5 || across(p, q) > 0.7 || (p.t - p.b < (q.t - q.b) * 0.5 && across(p, q) > 0.4)));
    if (twin) continue;
    out.push(p);
  }
  return out.map(p => {
    const f = fonts[p.font] ?? { name: '', weight: 400, italic: false, mono: false, color: [0, 0, 0] as [number, number, number] };
    const name = f.name.replace(/^[A-Z]{6}\+/, '');
    const size = p.sizes.length ? p.sizes.sort((a, b) => a - b)[Math.floor(p.sizes.length / 2)] : 0;
    return {
      text: p.text, rect: { origin: { x: p.l, y: pc.h - p.t }, size: { width: p.r - p.l, height: p.t - p.b } },
      font: { name, familyName: name.replace(/[,-](Bold|Italic|BoldItalic|Regular|Oblique|BoldOblique|Semibold|Light|Medium).*$/i, ''), weight: f.weight, italic: f.italic, monospaced: f.mono } as never,
      fontSize: +size.toFixed(2), color: { red: f.color[0], green: f.color[1], blue: f.color[2], alpha: 255 } as never,
      charIndex: 0, charCount: p.text.length, exact: true as const, unmapped: p.unmapped,
      base: pc.h - (p.ys.length ? p.ys.sort((a, b) => a - b)[Math.floor(p.ys.length / 2)] : p.b), spaced,
    };
  });
}

/* how much of a box's width lies within another's */
function across(a: { l: number; r: number }, b: { l: number; r: number }) {
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), aw = a.r - a.l;
  return aw > 0 && w > 0 ? w / aw : 0;
}

/* how much of the smaller of two boxes the other covers */
function overlap(a: { l: number; r: number; b: number; t: number }, b: { l: number; r: number; b: number; t: number }) {
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.t, b.t) - Math.max(a.b, b.b);
  if (w <= 0 || h <= 0) return 0;
  const small = Math.min((a.r - a.l) * (a.t - a.b), (b.r - b.l) * (b.t - b.b));
  return small > 0 ? (w * h) / small : 0;
}

type Placed = { rect: { origin: { x: number }; size: { width: number } }; fontSize: number };

/** One line's pieces in reading order, from the order they were read in: stretches drawn in reading order stay whole
 *  and go in place order, right first on a line mostly right to left. A stretch ends where the next piece starts back
 *  past it, or lands far off (Chrome draws an Arabic line's words in its own order; LibreOffice its closing stop amid
 *  its letters). With each piece, the gap before it and whether it starts a stretch. */
export function readingOrder<T extends Placed>(parts: T[], rtl: boolean): { r: T; gap: number; start: boolean }[] {
  const x = (p: T) => p.rect.origin.x, x2 = (p: T) => p.rect.origin.x + p.rect.size.width;
  const lead = (p: T) => rtl ? -x2(p) : x(p), segs: T[][] = [];
  for (const p of parts) {
    const s = segs[segs.length - 1], q = s?.[s.length - 1], apart = q ? Math.max(x(p) - x2(q), x(q) - x2(p)) : 0;
    if (s && q && lead(p) >= lead(q) - 1 && apart < p.fontSize * 3) s.push(p); else segs.push([p]);
  }
  segs.sort((a, b) => lead(a[0]) - lead(b[0]));
  const out: { r: T; gap: number; start: boolean }[] = [];
  segs.forEach((s, k) => s.forEach((p, i) => {
    /* (between stretches, from the whole stretch before: its pieces can overlap one another) */
    const prev = i ? [s[i - 1]] : k ? segs[k - 1] : [];
    const gap = !prev.length ? 0 : rtl ? Math.min(...prev.map(x)) - x2(p) : x(p) - Math.max(...prev.map(x2));
    out.push({ r: p, gap, start: !i && k > 0 });
  }));
  return out;
}

export type { Char };
