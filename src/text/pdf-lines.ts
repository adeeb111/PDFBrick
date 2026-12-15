// The PDF's own text as lines (runs on one line joined), and an editable copy of a line: a cover over the original
// and a text frame in the closest font on top. Used by Edit PDF text and by Document Factory on a plain PDF.
import { renderer } from '../app/state';
import type { Renderer } from '../engine/pdfium';
import { readingOrder, marginWays, isBold, shownBox, type CharRun, type PageRuns } from '../engine/text-chars';
import { mendPage } from './repair';
import type { PdfTextRun } from '@embedpdf/models';
import { esc } from '../app/dom';
import { cssStack, listFamilies, type FontFamily } from './fonts';
import { uid } from '../draw/model';

export interface Line { text: string; x: number; y: number; w: number; h: number; size: number; family: string; bold: boolean; italic: boolean; color: string;
  /** the baseline (from the top), when read letter by letter; rtl: the line reads right to left */
  base?: number; rtl?: boolean;
  /** letters the file could not name (read letter by letter) */ unmapped?: number;
  /** the line's text cannot be trusted: read it by eye */ eye?: boolean }

/* scripts whose letters join into clusters (the Indic ones, Thai, Lao, Myanmar, Khmer, Arabic, Hebrew) */
const COMPLEX = /[\u0590-\u06FF\u0900-\u0DFF\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF]/;
/* Chinese and Japanese letters and punctuation: no space between them for a gap (Korean spaces its words) */
const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
/** The text lines of one page of a loaded document, in page points (top-left origin). */
export async function pageLines(docKey: string, page: number, r: Renderer = renderer): Promise<Line[]> {
  /* the letters read one by one when the file can be (text-chars.ts); else the page engine's own runs */
  const file = r.fileOf(docKey);
  const exact = file ? await (await import('../engine/text-chars')).charRunsOf(file.key, file.bytes, page) : null;
  if (exact) {
    const ls = linesOf(exact), turn = exact.turn;
    /* (a turned page: each line's box where it shows) */
    if (turn) for (const l of ls) Object.assign(l, shownBox(l, turn), { base: undefined });
    return ls;
  }
  const runs = await r.textRuns(docKey, page);
  const lines: Line[] = [];
  /* (the run before: a space at its end is the engine's own when it is not a run of its own) */
  let prev = '', sawSpace = false, prevRun: { text: string; x: number; y: number } | null = null;
  for (const r of runs) {
    if (!r.text.trim()) { sawSpace = true; continue; }
    /* (a piece the engine gives twice, at the same place: once) */
    if (prevRun && prevRun.text === r.text && Math.abs(prevRun.x - r.rect.origin.x) < 1.5 && Math.abs(prevRun.y - r.rect.origin.y) < 1.5) continue;
    prevRun = { text: r.text, x: r.rect.origin.x, y: r.rect.origin.y };
    const run = lookOf(r);
    const last = lines[lines.length - 1];
    /* runs on the same line with the same size join into one line (right to left too, for Arabic and Hebrew) */
    /* (numbers and marks in a right-to-left line go with it) */
    const rtl = !!last && RTL.test(last.text) && (RTL.test(run.text) || /^[\d\s\p{P}\p{S}]+$/u.test(run.text));
    const near = !!last && (rtl ? last.x - (run.x + run.w) < run.size * 1.5 && run.x + run.w <= last.x + last.w + 1 : run.x - (last.x + last.w) < run.size * 1.5 && run.x >= last.x);
    const sameLine = !!last && Math.abs(last.y + last.h / 2 - (run.y + run.h / 2)) < Math.max(run.size, last.size) * 0.45;
    if (last && near && sameLine && Math.abs(last.size - run.size) < 0.6) {
      const gap = rtl ? last.x - (run.x + run.w) : run.x - (last.x + last.w);
      /* a script whose letters join (Bangla, Hindi, Arabic, Thai…): the engine cuts its words into pieces and puts a
         space after some of them; a space between two pieces of one word is taken out, and none is added for the
         small gaps between them */
      const joined = COMPLEX.test(last.text.trimEnd().slice(-1)) && COMPLEX.test(run.text.charAt(0));
      if (joined) {
        /* (a space the file has is in the piece's width, so the next piece starts where it ends, give or take the
           point the engine rounds to; the engine's own space leaves a gap) */
        if (/\S $/.test(prev) && gap > Math.max(1.2, run.size * 0.06) && gap < run.size * 0.2) last.text = last.text.slice(0, -1);
        /* (a word's gap, wider than between pieces: a space, the file's or not) */
        last.text += ((sawSpace || gap >= run.size * 0.25) && !last.text.endsWith(' ') ? ' ' : '') + run.text;
      } else last.text += (gap > run.size * 0.15 && !last.text.endsWith(' ') && !run.text.startsWith(' ') ? ' ' : '') + run.text;
      /* (the line's box: from the highest piece's top to the lowest one's bottom) */
      const top = Math.min(last.y, run.y), bottom = Math.max(last.y + last.h, run.y + run.h), left = Math.min(last.x, run.x), right = Math.max(last.x + last.w, run.x + run.w);
      last.x = left; last.w = right - left; last.y = top; last.h = bottom - top;
    } else lines.push(run);
    prev = r.text; sawSpace = false;
  }
  /* a page whose text is drawn scaled down (Chrome prints at three quarters): its sizes are as high as the lines'
     boxes, where a true size is well under the box; the size seen is three quarters */
  const ratios = lines.filter(l => l.h > 0).map(l => l.size / l.h).sort((p, q) => p - q), mid = ratios[Math.floor(ratios.length / 2)];
  if (mid > 1.1) for (const l of lines) l.size = +(l.size * 0.75).toFixed(2);
  const mended = mendPage(lines.map(l => endHyphen(l.text)));
  lines.forEach((l, i) => { l.text = mended.lines[i]; if (mended.left.has(i)) l.eye = true; });
  return lines;
}

/* (PDFium gives a mark of its own (U+0002, U+FFFE) for the hyphen of a word broken at a line's end: the line shows a
   hyphen, and so does its copy) */
const endHyphen = (t: string) => t.replace(/[\u0002\uFFFE](?=\s*$)/, '-').replace(/[\u0002\uFFFE]/g, '');

/* a run's look as a line */
function lookOf(r: PdfTextRun): Line {
  const fam = mapFont(r.font.familyName || r.font.name, r.font.monospaced), c = r.color;
  const bold = isBold(r.font.name, r.font.weight);
  return { text: r.text, x: r.rect.origin.x, y: r.rect.origin.y, w: r.rect.size.width, h: r.rect.size.height, size: r.fontSize, family: fam, bold, italic: r.font.italic || /italic|oblique/i.test(r.font.name), color: `#${[c.red, c.green, c.blue].map(v => v.toString(16).padStart(2, '0')).join('')}` };
}

export { shownBox };

/** Lines from runs read letter by letter: runs on one baseline, near each other, in one size (or a smaller one inside
 *  the line's height: a footnote mark, an exponent), are a line; its text in reading order (text-chars.ts), with the
 *  page's own spaces, or a word's gap where the page has none and the script is written with spaces. */
export function linesOf(runs: CharRun[]): Line[] {
  type P = { r: CharRun; at: Line; n: number };
  type L = { parts: P[]; lo: number; hi: number; size: number; x: number; x2: number; top: number; bottom: number; letters: number; rtl: boolean };
  const ls: L[] = [], tolOf = (t: string, size: number) => Math.max(size, 1) * (RTL.test(t) ? 0.6 : 0.3);
  const letters = (t: string) => t.replace(/\s/g, '').length;
  /* near in place: within a few letters' width (a justified line's word gaps are wide, PDFium gives a Tamil vowel
     sign less width than it takes); a column's gap is found after, by the lines around it */
  const near = (q: L, x: number, x2: number, size: number) => Math.max(x - q.x2, q.x - x2) <= size * 3;
  /* on one baseline (a band, for Urdu's slanting words, no taller than most of a letter) and in one size */
  const fits = (q: L, lo: number, hi: number, size: number, top: number, bottom: number, tol: number) => {
    const band = Math.max(q.hi, hi) - Math.min(q.lo, lo) <= Math.max(q.size, size) * (q.rtl ? 1.6 : 0.9);
    if (Math.abs(q.size - size) < 0.6) return band && lo > q.lo - tol && hi < q.hi + tol;
    /* (a smaller piece inside the line's height: a raised or lowered mark) */
    return size < q.size * 0.85 && (top + bottom) / 2 > q.top - q.size * 0.2 && (top + bottom) / 2 < q.bottom + q.size * 0.2;
  };
  runs.forEach((r, n) => {
    if (!r.text.trim()) return;
    const at = lookOf(r);
    const l = ls.slice(-4).reverse().find(q => fits(q, r.base, r.base, r.fontSize, at.y, at.y + at.h, tolOf(r.text, r.fontSize)) && near(q, at.x, at.x + at.w, r.fontSize));
    if (l) {
      l.parts.push({ r, at, n }); l.x = Math.min(l.x, at.x); l.x2 = Math.max(l.x2, at.x + at.w); l.top = Math.min(l.top, at.y); l.bottom = Math.max(l.bottom, at.y + at.h); l.letters += letters(r.text);
      if (Math.abs(r.fontSize - l.size) < 0.6) { l.lo = Math.min(l.lo, r.base); l.hi = Math.max(l.hi, r.base); }
    } else ls.push({ parts: [{ r, at, n }], lo: r.base, hi: r.base, size: r.fontSize, x: at.x, x2: at.x + at.w, top: at.y, bottom: at.y + at.h, letters: letters(r.text), rtl: RTL.test(r.text) });
  });
  /* pieces of one line read apart (Chrome draws an Arabic line's words in its own order): together again; lines in
     baseline order, each set against the next few only */
  for (let pass = 0, merged = true; merged && pass < 4; pass++) {
    merged = false;
    ls.sort((a, b) => a.lo - b.lo);
    for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length && ls[j].lo <= ls[i].hi + ls[i].size; j++) {
      const a = ls[i], b = ls[j], big = b.size > a.size + 0.6, [m, o] = big ? [b, a] : [a, b];
      const t = tolOf(o.parts[0].r.text, o.size);
      if (!fits(m, o.lo, o.hi, o.size, o.top, o.bottom, t) || !near(m, o.x, o.x2, o.size)) continue;
      m.parts = [...m.parts, ...o.parts].sort((p, q) => p.n - q.n);
      if (Math.abs(m.size - o.size) < 0.6) { m.lo = Math.min(m.lo, o.lo); m.hi = Math.max(m.hi, o.hi); }
      m.x = Math.min(m.x, o.x); m.x2 = Math.max(m.x2, o.x2); m.top = Math.min(m.top, o.top); m.bottom = Math.max(m.bottom, o.bottom); m.letters += o.letters;
      ls.splice(ls.indexOf(o), 1); merged = true;
      if (o === a) { i--; break; } else j--;
    }
  }
  /* a line split where it crosses a column's gap: a gap wider than most of a letter that most of the lines around it,
     in the same size, have too (between a page's columns, or a table's) */
  const gapsOf = (l: L) => {
    const ps = [...l.parts].sort((a, b) => a.at.x - b.at.x), out: { at: number; from: number; to: number }[] = [];
    let reach = -Infinity;
    /* (not after a word's own space, unless wide: Chrome gives a joined cluster's letters a part of its glyphs only,
       which opens gaps between Malayalam or Kannada words that are no column's) */
    /* (nor inside Thai, Lao, Khmer or Burmese, written unspaced, where Chrome's boxes leave gaps up to an em) */
    const unspaced = (a: string, b: string) => UNSPACED.test(a.trimEnd().slice(-1)) && UNSPACED.test(b.charAt(0));
    ps.forEach((p, i) => { if (i && p.at.x - reach > l.size * (unspaced(ps[i - 1].r.text, p.r.text) ? 4 : 0.8) && !(/\s$/.test(ps[i - 1].r.text) && INDIC_END.test(ps[i - 1].r.text.trimEnd().slice(-1)) && INDIC_END.test(p.r.text.charAt(0)) && p.at.x - reach < l.size * 2.5)) out.push({ at: i, from: reach, to: p.at.x }); reach = Math.max(reach, p.at.x + p.at.w); });
    return { ps, out };
  };
  const covers = (l: L, x: number) => l.parts.some(p => p.at.x <= x && p.at.x + p.at.w >= x);
  /* (and where a rule drawn up the page stands between two pieces: a table's column line, however close the cells) */
  const rules = (runs as PageRuns).rules ?? [];
  const ruled = (l: L) => {
    const ps = [...l.parts].sort((a, b) => a.at.x - b.at.x), mid = (l.top + l.bottom) / 2, at: number[] = [];
    let reach = -Infinity;
    ps.forEach((p, i) => {
      if (i && rules.some(r => r.x > reach - 1 && r.x < p.at.x + 1 && r.top <= mid && r.bottom >= mid)) at.push(i);
      reach = Math.max(reach, p.at.x + p.at.w);
    });
    return at;
  };
  for (const l of [...ls]) {
    const { ps, out } = gapsOf(l), byRule = rules.length ? ruled(l) : [];
    const cuts = byRule.map(at => ({ at })).concat(out.filter(g => !byRule.includes(g.at)).filter(g => {
      const mid = (g.from + g.to) / 2;
      /* (the lines near it, up and down and either side: most clear of ink there, and some starting just after it, as a
         column's or a cell's lines do) */
      const around = ls.filter(o => o !== l && Math.abs(o.size - l.size) < 0.6 && Math.abs(o.lo - l.lo) < l.size * 8 && o.x < mid + l.size * 10 && o.x2 > mid - l.size * 10);
      const clear = around.filter(o => !covers(o, mid));
      const start = clear.filter(o => o.parts.some(p => p.at.x > mid && p.at.x < g.to + l.size * 2 && !o.parts.some(q => q.at.x < p.at.x && q.at.x + q.at.w > mid)));
      return clear.length >= 2 && clear.length >= around.length * 0.6 && start.length >= 1;
    }));
    if (!cuts.length) continue;
    const at = new Set(cuts.map(c => c.at)), groups: P[][] = [[]];
    ps.forEach((p, i) => { if (at.has(i)) groups.push([]); groups[groups.length - 1].push(p); });
    ls.splice(ls.indexOf(l), 1, ...groups.map(g => {
      const parts = g.sort((a, b) => a.n - b.n), main = parts.filter(p => Math.abs(p.r.fontSize - l.size) < 0.6), bs = (main.length ? main : parts).map(p => p.r.base);
      return { parts, lo: Math.min(...bs), hi: Math.max(...bs), size: l.size, x: Math.min(...parts.map(p => p.at.x)), x2: Math.max(...parts.map(p => p.at.x + p.at.w)), top: Math.min(...parts.map(p => p.at.y)), bottom: Math.max(...parts.map(p => p.at.y + p.at.h)), letters: parts.reduce((n, p) => n + letters(p.r.text), 0), rtl: l.rtl };
    }));
  }
  /* the page's margins: a line mixing both ways reads the way of the margin it keeps */
  const marg = ls.map(l => ({ x: l.x, x2: l.x2, size: l.size, text: l.parts.map(p => p.r.text).join('') })), way = marginWays(marg);
  const ways = new Map(ls.map((l, i) => [l, way(marg[i])]));
  const out = ls.map(l => {
    const { order, rtl } = readingOrder(l.parts.map(p => Object.assign(p.r, { at: p.at })), ways.get(l));
    let text = '';
    order.forEach(({ r, text: t0, gap, start }, i) => {
      let t = t0;
      if (i) {
        const end = text.trimEnd().slice(-1), joined = COMPLEX.test(end) && COMPLEX.test(t.charAt(0)), cjk = CJK.test(end) || CJK.test(t.charAt(0));
        /* (the page's own spaces where it has them; between stretches, or across a space's width, a word's gap; never
           before a closing stop or comma close by) */
        const stop = /^\s*[.,:;!?،؛۔)\]}%٪‰°]/.test(t) && gap < r.fontSize * 0.6, digits = /[\p{Nd}.,]$/u.test(end) && /^\p{Nd}/u.test(t);
        const space = !cjk && !stop && (!joined || RTL.test(end)) && gap > r.fontSize * (digits ? 0.6 : joined ? (start ? 0.25 : 0.3) : start ? 0.15 : 0.2) && (!r.spaced || start || gap > r.fontSize * (digits ? 0.6 : 0.3));
        if (space && !text.endsWith(' ') && !t.startsWith(' ')) text += ' ';
        /* (a space drawn on the far side of a Latin word that touches the next piece of it is not between them: a
           right-to-left line PDFBrick writes draws "X1" so) */
        if (rtl && text.endsWith(' ') && gap < r.fontSize * 0.1 && gap > -r.fontSize * 0.5 && /[A-Za-z0-9]$/.test(text.trimEnd()) && /^[A-Za-z0-9]/.test(t)) text = text.trimEnd();
        /* (a space LibreOffice draws before a right-to-left line's stop that sits right after the word: not the text's;
           French spaces before its stops are kept) */
        if (stop && rtl && gap < r.fontSize * 0.3) { text = text.trimEnd(); t = t.trimStart(); }
        /* (one space where two pieces each bring one, at the turn between two ways) */
        if (text.endsWith(' ') && t.startsWith(' ')) t = t.trimStart();
      }
      text += t;
    });
    /* the look of the line's main size; its baseline, the middle of its pieces' */
    const main = l.parts.filter(p => Math.abs(p.r.fontSize - l.size) < 0.6), bases = main.map(p => p.r.base).sort((a, b) => a - b);
    const look = (main[0] ?? l.parts[0]).at;
    return { ...look, text: text.trim() ? text.replace(/\s+$/, '').replace(/^\s+/, '') : text, x: l.x, w: l.x2 - l.x, y: l.top, h: l.bottom - l.top, size: l.size, base: bases[Math.floor(bases.length / 2)], rtl, unmapped: l.parts.reduce((n, p) => n + p.r.unmapped, 0) };
  /* (top to bottom; a row's cells, on one baseline, left to right) */
  }).sort((a, b) => (Math.abs((a.base ?? a.y) - (b.base ?? b.y)) < Math.min(a.size, b.size) * 0.3 ? a.x - b.x : a.y - b.y));
  /* (an Indic page written in drawing order: in reading order, repair.ts; a line that cannot be put so for sure is
     read by eye when edited) */
  const mended = mendPage(out.map(l => endHyphen(l.text)));
  out.forEach((l, i) => { l.text = mended.lines[i]; if (mended.left.has(i)) l.eye = true; });
  return out;
}

/* where a font's baseline sits in a line as high as its size, as a share of the size: from the font's own measures */
let measure: CanvasRenderingContext2D | null | undefined;
function baselineAt(l: Line): number {
  if (measure === undefined) measure = typeof document === 'undefined' ? null : document.createElement('canvas').getContext?.('2d') ?? null;
  if (!measure) return 0.82;
  measure.font = `${l.italic ? 'italic ' : ''}${l.bold ? '700 ' : ''}100px ${cssStack(l.family)}`;
  const m = measure.measureText('x'), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent;
  return up > 0 && down >= 0 ? (100 - up - down) / 200 + up / 100 : 0.82;
}

/** A cover hiding the line and a text frame repeating it, ready to edit. */
export function lineCopy(l: Line, fill = '#FFFFFF') {
  const pad = l.size * 0.12;
  /* (the font names in single quotes: the style sits in a double-quoted attribute) */
  const style = `margin:0;line-height:1;font-family:${cssStack(l.family).replace(/"/g, "'")};font-size:${+l.size.toFixed(2)}px;color:${l.color};${l.bold ? 'font-weight:700;' : ''}${l.italic ? 'font-style:italic;' : ''}white-space:pre-wrap`;
  // with line-height 1 the baseline sits about 0.82 of the size below the top for most fonts
  /* (the baseline itself when read letter by letter: a line's box then fits its letters, without the font's descent) */
  const top = (l.base ?? l.y + l.h - l.size * 0.22) - l.size * baselineAt(l);
  /* (room to type more on the line; a right-to-left line grows to the left, from its right edge) */
  const w = Math.max(l.w * 1.3 + l.size * 2, 40), x = l.rtl ? l.x + l.w - w : l.x;
  return {
    cover: { id: uid('CV:'), x: l.x - pad, y: l.y - pad, w: l.w + 2 * pad, h: l.h + 2 * pad, fill, erase: true },
    frame: { id: uid('TF:'), x, y: top, w, h: 20, html: `<p data-style="pdf"${l.rtl ? ' dir="rtl"' : ''} style="${style}${l.rtl ? ';text-align:right' : ''}">${esc(l.text)}</p>` },
  };
}

/** The line of the page's own text at a point (page units), for a click on it in Edit; not one already covered by an
 *  editable copy (its copy is what is changed then). */
export function lineAt(lines: Line[], x: number, y: number, covers: { x: number; y: number; w: number; h: number }[] = []): Line | undefined {
  const inside = (r: { x: number; y: number; w: number; h: number }, px: number, py: number, pad = 0) => px >= r.x - pad && px <= r.x + r.w + pad && py >= r.y - pad && py <= r.y + r.h + pad;
  return lines.find(l => inside(l, x, y, 1) && !covers.some(c => inside(c, l.x + l.w / 2, l.y + l.h / 2)));
}

/** An editable copy of one line keeps to one line: its box grows to the right as it is typed into, up to the page's
 *  margin, rather than wrap (" edited" typed after "Beta3" went onto a second line, and the saved page had two lines).
 *  `ed` is the box's editable text, `pageW` the page's width. The box's width now, or 0 when it is not such a copy (a
 *  line typed right to left, or one the person has made into several lines with Enter, wraps as it is). */
export function growLine(ed: HTMLElement, pageW: number): number {
  const box = ed.closest<HTMLElement>('.ork-box'), p = ed.children.length === 1 ? ed.firstElementChild as HTMLElement : null;
  if (!box || !p || p.dataset.style !== 'pdf' || p.dir === 'rtl') return 0;
  const x = parseFloat(box.style.left) || 0, w = parseFloat(box.style.width) || box.offsetWidth;
  /* (its width on one line, measured unwrapped, with the room the box keeps round its text) */
  const was = p.style.whiteSpace;
  p.style.whiteSpace = 'pre';
  const need = p.scrollWidth + Math.max(0, w - p.clientWidth) + 2;
  p.style.whiteSpace = was;
  /* (the right margin as wide as the left one, at most half an inch) */
  const most = pageW - x - Math.min(Math.max(x, 0), 36);
  if (need <= w + 0.5 || most <= w) return w;
  const to = Math.min(need, most);
  box.style.width = `${to}px`;
  return to;
}

const FONT_ALIASES: Record<string, string> = {
  arialmt: 'Arial', arial: 'Arial', helvetica: 'Arial', helveticaneue: 'Arial', timesnewromanpsmt: 'Times New Roman', timesnewroman: 'Times New Roman', times: 'Times New Roman', 'times-roman': 'Times New Roman',
  courier: 'Courier New', couriernewpsmt: 'Courier New', calibri: 'Calibri', cambria: 'Cambria', verdana: 'Verdana', tahoma: 'Tahoma', georgia: 'Georgia', segoeui: 'Segoe UI', consolas: 'Consolas',
  /* (fonts made to the same letter widths: LibreOffice's, ChromeOS's, Ghostscript's; an edited line then stays as wide) */
  liberationserif: 'Times New Roman', tinos: 'Times New Roman', nimbusroman: 'Times New Roman', nimbusromno9l: 'Times New Roman',
  liberationsans: 'Arial', arimo: 'Arial', nimbussans: 'Arial', nimbussansl: 'Arial',
  liberationmono: 'Courier New', cousine: 'Courier New', nimbusmono: 'Courier New', nimbusmonops: 'Courier New',
  nimbussanl: 'Arial', nimbusmonl: 'Courier New', couriernew: 'Courier New',
};
/* (and the other way: where the PC has no Microsoft font, its same-width twin) */
const TWINS: Record<string, string[]> = { 'Times New Roman': ['Liberation Serif', 'Tinos', 'Nimbus Roman'], Arial: ['Liberation Sans', 'Arimo', 'Nimbus Sans'], 'Courier New': ['Liberation Mono', 'Cousine', 'Nimbus Mono PS'] };
let familiesCache: FontFamily[] = [];
/** The font families found so far (bundled and installed). */
export const knownFamilies = () => familiesCache;
void listFamilies().then(f => { familiesCache = f; }).catch(() => {});
const UNSPACED = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF]/, INDIC_END = /[\u0900-\u0DFF]/;
export function mapFont(name: string, mono: boolean): string {
  /* (Ghostscript's older names end in "-Regu", "-Medi", "-ReguItal") */
  const clean = name.replace(/^[A-Z]{6}\+/, '').replace(/[,-](Bold|Italic|BoldItalic|Regular|Oblique|BoldOblique|Semibold|Light|Regu|Medi|Bold?Ital|ReguItal|MediItal).*$/i, '').replace(/(MT|PSMT)$/, '').replace(/(?<![Mm]ono)PS$/, '').trim();
  const key = clean.toLowerCase().replace(/[\s_]/g, '');
  const want = FONT_ALIASES[key] ?? clean;
  /* (the font itself when the PC has it, else its same-width twin) */
  const hit = familiesCache.find(f => f.family.toLowerCase().replace(/\s/g, '') === key) ?? familiesCache.find(f => f.family.toLowerCase() === want.toLowerCase());
  if (hit) return hit.family;
  const twin = (TWINS[want] ?? []).map(t => familiesCache.find(f => f.family.toLowerCase() === t.toLowerCase())).find(Boolean);
  if (twin) return twin.family;
  /* (the kind by the font it stands for too: Tinos is a serif) */
  return mono || want === 'Courier New' ? 'Noto Sans Mono' : /times|serif|roman|garamond|georgia|cambria|minion|book/i.test(`${clean} ${want}`) ? 'Noto Serif' : 'Noto Sans';
}
