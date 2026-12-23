// Turns Word-style text boxes into positioned, shaped words for the PDF. The browser lays the
// text out (wrapping, alignment, tables, lists, bidi); we read where every word landed and write
// that word with the same font file, so the PDF matches the screen.
import type { DPage, DFrame } from '../draw/model';
import type { Prim } from '../draw/display';
import { toPrims } from '../draw/display';
import { facesFor, faceFor, installFontFaces, defaultFamily, cssStack, type LoadedFace } from './fonts';
import { emptyLayout, textKey, type TextLayout, type TextRun } from '../draw/pdf';
import { bidiRuns } from './embed';

/** The lines under and through an element's words. They are not inherited, yet they show on everything inside: a tracked
 *  deletion round words with a font of their own was struck through on screen and plain in the PDF. */
export function decoOf(el: Element, box: Element, seen = new Map<Element, string>()): string {
  const had = seen.get(el); if (had !== undefined) return had;
  const cs = getComputedStyle(el), up = el === box || !el.parentElement || /^inline-(block|flex|grid|table)$/.test(cs.display) ? '' : decoOf(el.parentElement, box, seen);
  const own = cs.textDecorationLine || cs.textDecoration || '', out = `${up} ${own}`.trim(); seen.set(el, out);
  return out;
}

/** Lays out every text box on the given pages, and picks an embedded font for every drawing's text. */
export async function layoutPages(pages: Map<number, DPage>): Promise<TextLayout> {
  installFontFaces();
  const out = emptyLayout();
  const addFont = (f: LoadedFace) => { if (!out.fonts.has(f.key)) out.fonts.set(f.key, { bytes: f.bytes, fakeBold: f.fakeBold, fakeItalic: f.fakeItalic }); return f.key; };
  for (const dp of pages.values()) {
    for (const f of dp.frames) out.frames.set(f.id, await layoutFrame(f, addFont));
    // TopoDraw text gets an embedded Noto font, Latin text too: the standard PDF fonts (Helvetica, Courier) are not
    // in the file, which PDF/A does not allow. It is also the font the drawing measured its words with
    /* the line cut into pieces of one direction (the bidi rules), and each of those into pieces one font has all the
       letters of: Arabic beside Hebrew, or Chinese in a Latin line, each in its own font rather than the whole line in
       one font that lacks some of them (R5B-08). NFC first: e and a separate accent become é, which the font has */
    for (const p of toPrims(dp)) if (p.t === 'text' && p.s && !out.textRuns.has(textKey(p))) {
      const runs: TextRun[] = [], s = p.s.normalize('NFC');
      for (const r of bidiRuns(s)) {
        const parts = await facesFor(r.s, p.mono ? 'Noto Sans Mono' : 'Noto Sans', !!p.bold, false);
        for (const q of r.rtl ? parts.reverse() : parts) runs.push({ s: q.s, font: addFont(q.face), rtl: r.rtl });
      }
      if (runs.length) out.textRuns.set(textKey(p), runs);
    }
  }
  return out;
}

/** Waits until a picture in the page has its size (at most 10 seconds), and gives it that size for sure. */
async function pictureReady(im: HTMLImageElement): Promise<void> {
  if (!im.complete) await new Promise<void>(done => { const end = () => { clearTimeout(late); done(); }, late = setTimeout(end, 10_000); im.addEventListener('load', end, { once: true }); im.addEventListener('error', end, { once: true }); });
  await im.decode?.().catch(() => undefined);
  if (im.naturalWidth && im.naturalHeight && !im.style.height) im.style.aspectRatio = `${im.naturalWidth} / ${im.naturalHeight}`;
}

/** Renders a frame off screen at 1 px = 1 pt and returns its primitives in page points. */
export async function layoutFrame(f: DFrame, addFont: (f: LoadedFace) => string): Promise<Prim[]> {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-20000px;top:0;pointer-events:none;contain:layout paint';
  const box = document.createElement('div');
  /* (laying: the editor's own marks, such as a page break's dashed line and label, are not part of the page) */
  box.className = 'ork-frame laying';
  box.style.width = `${f.w}px`;
  box.style.fontFamily = cssStack(await defaultFamily()); /* same default as the editor */
  box.innerHTML = f.html;
  host.append(box); document.body.append(host);
  try {
    await document.fonts.ready;
    /* (a picture not read yet has no height: it was left out of the PDF, and what follows stood in its place) */
    await Promise.all([...box.querySelectorAll('img')].map(pictureReady));
    box.style.overflowWrap = 'break-word';
    // a word longer than the line (a long web address) is broken where it reaches the edge rather than run off the
    // page; a table wider than the text column (12 columns from Markdown) would run off the page: its columns share the
    // column's width and long words in its cells wrap
    for (const tb of box.querySelectorAll<HTMLElement>('table')) {
      if (tb.getBoundingClientRect().width <= f.w + 0.5) continue;
      tb.style.tableLayout = 'fixed'; tb.style.width = '100%';
      tb.querySelectorAll<HTMLElement>('td, th').forEach(c => { c.style.overflowWrap = 'anywhere'; c.style.wordBreak = 'break-word'; });
    }
    const o = box.getBoundingClientRect();
    const X = (x: number) => f.x + (x - o.left), Y = (y: number) => f.y + (y - o.top);
    const prims: Prim[] = [];
    if (f.fill) prims.push({ t: 'rect', id: f.id, x: f.x, y: f.y, w: f.w, h: o.height, r: 0, stroke: f.fill, fill: f.fill, sw: 0 });
    // 1. backgrounds and borders (cells, shaded paragraphs, highlights)
    for (const el of box.querySelectorAll<HTMLElement>('*')) {
      const cs = getComputedStyle(el);
      const bg = toHex(cs.backgroundColor);
      if (bg) for (const r of (cs.display === 'inline' ? [...el.getClientRects()] : [el.getBoundingClientRect()]))
        prims.push({ t: 'rect', id: f.id, x: X(r.left), y: Y(r.top), w: r.width, h: r.height, r: 0, stroke: bg, fill: bg, sw: 0 });
      if (cs.display !== 'inline') {
        const r = el.getBoundingClientRect();
        const side = (w: string, st: string, c: string, x: number, y: number, ww: number, hh: number) => {
          const px = parseFloat(w), color = toHex(c);
          if (px > 0 && st !== 'none' && st !== 'hidden' && color) prims.push({ t: 'rect', id: f.id, x, y, w: Math.max(ww, px), h: Math.max(hh, px), r: 0, stroke: color, fill: color, sw: 0 });
        };
        side(cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor, X(r.left), Y(r.top), r.width, 0);
        side(cs.borderBottomWidth, cs.borderBottomStyle, cs.borderBottomColor, X(r.left), Y(r.bottom) - parseFloat(cs.borderBottomWidth), r.width, 0);
        side(cs.borderLeftWidth, cs.borderLeftStyle, cs.borderLeftColor, X(r.left), Y(r.top), 0, r.height);
        side(cs.borderRightWidth, cs.borderRightStyle, cs.borderRightColor, X(r.right) - parseFloat(cs.borderRightWidth), Y(r.top), 0, r.height);
      }
      if (el.tagName === 'IMG') {
        const r = el.getBoundingClientRect(), src = (el as HTMLImageElement).getAttribute('src') || '';
        if (/^data:image\/(png|jpeg);base64,/.test(src)) prims.push({ t: 'image', id: f.id, x: X(r.left), y: Y(r.top), w: r.width, h: r.height, src });
      }
    }
    // tables whose heading row repeats on every page: where they are, with the row's height in the marker's name
    /* (data-repeat: how many rows at the top repeat; an invisible marker, never drawn) */
    for (const tb of box.querySelectorAll<HTMLTableElement>('table[data-repeat]')) { const n = Math.max(1, Math.min(10, Number(tb.dataset.repeat) || 0)); if (!Number(tb.dataset.repeat)) continue; const r = tb.getBoundingClientRect(), last = tb.rows[Math.min(n, tb.rows.length) - 1], h = last ? last.getBoundingClientRect().bottom - r.top : 0; if (h > 0) prims.push({ t: 'rect', id: `__rep:${h.toFixed(2)}`, x: X(r.left), y: Y(r.top), w: r.width, h: r.height, r: 0, stroke: '#FFFFFF', fill: null, sw: 0 }); }
    // forced page breaks (Word's Ctrl+Enter) are passed to pagination as zero-size markers
    for (const el of box.querySelectorAll<HTMLElement>('[data-break]')) { const r = el.getBoundingClientRect(); prims.push({ t: 'rect', id: '__break', x: X(r.left), y: Y(r.top), w: 0, h: 0, r: 0, stroke: '#FFFFFF', fill: null, sw: 0 }); }
    // footnote marks: zero-size markers too, so pagination knows which page each note's mark ends up on
    for (const el of box.querySelectorAll<HTMLElement>('sup[data-fn]')) { const r = el.getBoundingClientRect(); prims.push({ t: 'rect', id: `__fn:${el.dataset.fn}`, x: X(r.left), y: Y((r.top + r.bottom) / 2), w: 0, h: 0, r: 0, stroke: '#FFFFFF', fill: null, sw: 0 }); }
    /* page numbers in a document's own text: marked the same way, in order, so each can show the page it is on */
    if (f.flow || f.id.startsWith('SECT:')) box.querySelectorAll<HTMLElement>('[data-field]').forEach((el, k) => { const r = el.getBoundingClientRect(); prims.push({ t: 'rect', id: `__pf:${k}`, x: X(r.left), y: Y((r.top + r.bottom) / 2), w: 0, h: 0, r: 0, stroke: '#FFFFFF', fill: null, sw: 0 }); });
    // 2. list markers (they are not part of the text, so they are drawn here)
    for (const li of box.querySelectorAll('li')) {
      const marker = markerFor(li);
      const first = firstTextRect(li);
      if (!marker || !first) continue;
      const cs = getComputedStyle(li), size = parseFloat(cs.fontSize);
      const face = await faceFor(marker, firstFamily(cs.fontFamily), false, false);
      if (!face) continue;
      const w = (face.fk as unknown as { layout(s: string): { advanceWidth: number } }).layout(marker).advanceWidth / face.fk.unitsPerEm * size;
      const base = baseline(first.rect, face, first.size);
      prims.push({ t: 'run', id: f.id, x: markerX(cs.direction, X(first.lineLeft), X(first.lineRight), w, size), y: Y(base), s: marker, size, color: toHex(cs.color) || '#16181D', font: addFont(face) });
    }
    // 3. the words
    const seg = new Intl.Segmenter(undefined, { granularity: 'word' });
    // links keep their address (a link annotation goes over their words) and headings make the bookmarks
    const headed = new Set<Element>();
    const decos = new Map<Element, string>();
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
      const el = n.parentElement!;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const size0 = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight) >= 600, italic = cs.fontStyle !== 'normal';
      const color = toHex(cs.color) || '#16181D', family = firstFamily(cs.fontFamily);
      const spacing = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) || 0;
      const deco = decoOf(el, box, decos);
      const upper = cs.textTransform === 'uppercase', lower = cs.textTransform === 'lowercase';
      // small capitals: the PDF gets capitals a size smaller, as the page shows them
      const small = cs.fontVariantCaps === 'small-caps' || cs.fontVariant === 'small-caps';
      const text = n.data;
      const a = el.closest('a[href]'), href = a && /^(https?:|mailto:)/i.test(a.getAttribute('href') ?? '') ? a.getAttribute('href')! : undefined;
      const hd = el.closest('h1, h2, h3');
      // the first word of a heading carries it (once), with its whole text as the bookmark's title
      const mark = (w: number) => {
        const o: { href?: string; w?: number; outline?: { level: number; title: string; hid?: string } } = href ? { href, w } : {};
        if (hd && !headed.has(hd)) { headed.add(hd); const title = (hd.textContent ?? '').replace(/\s+/g, ' ').trim(); if (title) o.outline = { level: Number(hd.tagName[1]), title: title.slice(0, 200), ...((hd as HTMLElement).dataset.hid ? { hid: (hd as HTMLElement).dataset.hid } : {}) }; }
        return o;
      };
      for (const s of seg.segment(text)) {
        if (!s.segment.trim()) {
          /* a space between words is written too, as a space (invisible): a reader copying the text, or PDFBrick reading
             it back, finds the words apart by it, not by guessing from the gap (which a Bangla word's own gaps can
             match) */
          const range = document.createRange(); range.setStart(n, s.index); range.setEnd(n, s.index + s.segment.length);
          const r = [...range.getClientRects()].find(q => q.width > 0);
          if (!r || !/^[ \u00A0]+$/.test(s.segment)) continue;
          const face = await faceFor(' ', family, bold, italic);
          if (face) prims.push({ t: 'run', id: f.id, x: X(r.left), y: Y(baseline(r, face, size0)), s: ' ', size: size0, color, font: addFont(face), spacing: 0, fit: r.width });
          continue;
        }
        const range = document.createRange();
        range.setStart(n, s.index); range.setEnd(n, s.index + s.segment.length);
        const rects = [...range.getClientRects()].filter(r => r.width > 0);
        // a word split over two lines is written one character group per line
        const pieces = rects.length <= 1 ? [{ s: s.segment, r: rects[0] ?? range.getBoundingClientRect() }] : splitByLine(n, s.index, s.segment);
        for (const pc of pieces) {
          if (!pc.r || !pc.s.trim()) continue;
          const word = upper || small ? pc.s.toUpperCase() : lower ? pc.s.toLowerCase() : pc.s;
          const size = small && /\p{Ll}/u.test(pc.s) ? size0 * 0.8 : size0;
          // a word whose letters no single font has is written in runs, each in a font that has them
          if (pieces.length === 1 && word.length === pc.s.length) {
            const runs = await facesFor(word, family, bold, italic);
            if (runs.length > 1) {
              for (const ru of runs) {
                const rr = document.createRange(); rr.setStart(n, s.index + ru.at); rr.setEnd(n, s.index + ru.at + ru.s.length);
                const box = rr.getBoundingClientRect();
                prims.push({ t: 'run', id: f.id, x: X(box.left), y: Y(baseline(pc.r, ru.face, size)), s: ru.s, size, color, font: addFont(ru.face), spacing, fit: box.width, ...mark(box.width) });
              }
              const y = baseline(pc.r, runs[0].face, size);
              if (deco.includes('underline')) prims.push({ t: 'rect', id: f.id, x: X(pc.r.left), y: Y(y + size * 0.12), w: pc.r.width, h: Math.max(0.5, size * 0.06), r: 0, stroke: color, fill: color, sw: 0 });
              if (deco.includes('line-through')) prims.push({ t: 'rect', id: f.id, x: X(pc.r.left), y: Y(y - size * 0.3), w: pc.r.width, h: Math.max(0.5, size * 0.06), r: 0, stroke: color, fill: color, sw: 0 });
              continue;
            }
          }
          const face = await faceFor(word, family, bold, italic);
          if (!face) continue;
          const y = baseline(pc.r, face, size);
          prims.push({ t: 'run', id: f.id, x: X(pc.r.left), y: Y(y), s: word, size, color, font: addFont(face), spacing, fit: pc.r.width, ...mark(pc.r.width) });
          if (deco.includes('underline')) prims.push({ t: 'rect', id: f.id, x: X(pc.r.left), y: Y(y + size * 0.12), w: pc.r.width, h: Math.max(0.5, size * 0.06), r: 0, stroke: color, fill: color, sw: 0 });
          if (deco.includes('line-through')) prims.push({ t: 'rect', id: f.id, x: X(pc.r.left), y: Y(y - size * 0.3), w: pc.r.width, h: Math.max(0.5, size * 0.06), r: 0, stroke: color, fill: color, sw: 0 });
        }
      }
    }
    f.h = o.height;
    return prims;
  } finally { host.remove(); }
}

/** The browser centres the font's ascent+descent box in the text rectangle; the baseline sits at the ascent. */
function baseline(r: DOMRect, face: LoadedFace, size: number) {
  const a = face.fk.ascent / face.fk.unitsPerEm, d = -face.fk.descent / face.fk.unitsPerEm;
  const content = (a + d) * size;
  return r.top + (r.height - content) / 2 + a * size;
}

function splitByLine(n: Text, start: number, word: string): { s: string; r: DOMRect }[] {
  const out: { s: string; r: DOMRect }[] = [];
  const g = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  for (const c of g.segment(word)) {
    const range = document.createRange(); range.setStart(n, start + c.index); range.setEnd(n, start + c.index + c.segment.length);
    const r = range.getBoundingClientRect(), last = out[out.length - 1];
    if (last && Math.abs(last.r.top - r.top) < 2) { last.s += c.segment; last.r = new DOMRect(last.r.left, last.r.top, r.right - last.r.left, last.r.height); }
    else out.push({ s: c.segment, r });
  }
  return out;
}

function firstTextRect(li: Element): { rect: DOMRect; size: number; lineLeft: number; lineRight: number } | null {
  const w = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
    if (!n.data.trim()) continue;
    // stop at nested lists: their markers are their own
    if (n.parentElement?.closest('li') !== li) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const r = range.getClientRects()[0];
    if (r) return { rect: r, size: parseFloat(getComputedStyle(n.parentElement!).fontSize), lineLeft: li.getBoundingClientRect().left, lineRight: li.getBoundingClientRect().right };
  }
  return null;
}

const BULLETS = ['•', '◦', '▪'];
function markerFor(li: HTMLLIElement): string {
  const list = li.parentElement;
  if (!list) return '';
  const type = getComputedStyle(li).listStyleType;
  if (type === 'none') return '';
  if (list.tagName === 'UL') { let depth = 0; for (let p = list.parentElement; p; p = p.parentElement) if (p.tagName === 'UL' || p.tagName === 'OL') depth++; return type === 'circle' ? '◦' : type === 'square' ? '▪' : BULLETS[depth % 3]; }
  const roman = (k: number) => { const v: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]; let s = ''; for (const [a, r] of v) while (k >= a) { s += r; k -= a; } return s; };
  const alpha = (k: number) => { let s = ''; while (k > 0) { k--; s = String.fromCharCode(97 + (k % 26)) + s; k = Math.floor(k / 26); } return s; };
  const numbered = (item: Element, list: HTMLElement, type: string) => {
    const n = [...list.children].filter(c => c.tagName === 'LI').indexOf(item) + (Number(list.getAttribute('start')) || 1);
    return type === 'lower-alpha' || type === 'lower-latin' ? alpha(n) : type === 'upper-alpha' || type === 'upper-latin' ? alpha(n).toUpperCase()
      : type === 'lower-roman' ? roman(n) : type === 'upper-roman' ? roman(n).toUpperCase() : String(n);
  };
  const body = numbered(li, list, type), own = list.dataset.lvt;
  if (!own?.includes('%n')) return `${body}.`;
  /* (a list that writes its numbers another way: (1), Article 1; or with those of the levels above, %1 the outermost: 1.1) */
  const ups: string[] = []; if (/%[1-9]/.test(own)) for (let i = list.closest<HTMLElement>('li'); i; i = i.parentElement?.closest<HTMLElement>('li') ?? null) if (i.parentElement) ups.unshift(numbered(i, i.parentElement, getComputedStyle(i.parentElement).listStyleType));
  return own.replace(/%([1-9n])/g, (_m, k: string) => (k === 'n' ? body : ups[Number(k) - 1] ?? ''));
}

const firstFamily = (stack: string) => stack.split(',')[0].trim().replace(/^["']|["']$/g, '');

/** Where a list marker starts: left of the item, or right of it in a right-to-left list. */
export const markerX = (dir: string, left: number, right: number, w: number, size: number) => (dir === 'rtl' ? right + size * 0.45 : left - w - size * 0.45);
export function toHex(c: string): string | null {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)/.exec(c);
  if (!m) return null;
  if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
  /* a see-through colour is drawn as it looks on the white page: mixed with white by its alpha */
  const a = m[4] === undefined ? 1 : Math.min(1, m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]));
  return '#' + [m[1], m[2], m[3]].map(v => Math.round(Math.min(255, Number(v)) * a + 255 * (1 - a)).toString(16).padStart(2, '0')).join('');
}
