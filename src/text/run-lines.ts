// A PDF page's lines from its runs read letter by letter (engine/char-runs.ts), and their text: the part of pdf-lines.ts
// without a window, so the kit (kit/) reads a PDF with the very same code.
import { readingOrder, marginWays, isBold, type CharRun, type PageRuns } from '../engine/char-runs';
import { mendPage } from './repair';
import type { PdfTextRun } from '@embedpdf/models';
import type { FontFamily } from './fonts';

export interface Line { text: string; x: number; y: number; w: number; h: number; size: number; family: string; bold: boolean; italic: boolean; color: string;
  /** the baseline (from the top), when read letter by letter; rtl: the line reads right to left */
  base?: number; rtl?: boolean;
  /** letters the file could not name (read letter by letter) */ unmapped?: number;
  /** the line's text cannot be trusted: read it by eye */ eye?: boolean;
  /** where the page draws it, counted from the first (read letter by letter) */ n?: number;
  /** written over the page: an answer in a field, a note in a box */ over?: true }

/* scripts whose letters join into clusters (the Indic ones, Thai, Lao, Myanmar, Khmer, Arabic, Hebrew) */
export const COMPLEX = /[\u0590-\u06FF\u0900-\u0DFF\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF]/;
/* Chinese and Japanese letters and punctuation: no space between them for a gap (Korean spaces its words) */
const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
export const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
/* (PDFium gives a mark of its own (U+0002, U+FFFE) for the hyphen of a word broken at a line's end: the line shows a
   hyphen, and so does its copy) */
export const endHyphen = (t: string) => t.replace(/[\u0002\uFFFE](?=\s*$)/, '-').replace(/[\u0002\uFFFE]/g, '');

/* a run's look as a line */
export function lookOf(r: PdfTextRun): Line {
  const fam = mapFont(r.font.familyName || r.font.name, r.font.monospaced), c = r.color;
  const bold = isBold(r.font.name, r.font.weight);
  return { text: r.text, x: r.rect.origin.x, y: r.rect.origin.y, w: r.rect.size.width, h: r.rect.size.height, size: r.fontSize, family: fam, bold, italic: r.font.italic || /italic|oblique/i.test(r.font.name), color: `#${[c.red, c.green, c.blue].map(v => v.toString(16).padStart(2, '0')).join('')}` };
}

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
    return { ...look, text: text.trim() ? text.replace(/\s+$/, '').replace(/^\s+/, '') : text, x: l.x, w: l.x2 - l.x, y: l.top, h: l.bottom - l.top, size: l.size, base: bases[Math.floor(bases.length / 2)], rtl, n: l.parts[0].n, ...(l.parts.every(p => p.r.over) ? { over: true as const } : {}), unmapped: l.parts.reduce((n, p) => n + p.r.unmapped, 0) };
  /* (top to bottom; a row's cells, on one baseline, left to right) */
  }).sort((a, b) => (Math.abs((a.base ?? a.y) - (b.base ?? b.y)) < Math.min(a.size, b.size) * 0.3 ? a.x - b.x : a.y - b.y));
  /* (an Indic page written in drawing order: in reading order, repair.ts; a line that cannot be put so for sure is
     read by eye when edited) */
  const mended = mendPage(out.map(l => endHyphen(l.text)));
  out.forEach((l, i) => { l.text = mended.lines[i]; if (mended.left.has(i)) l.eye = true; });
  return out;
}

/** The lines of a page (linesOf) as its text reads: from the top down, the cells of a table's row on one line; and where
 *  pieces side by side are not drawn one after the other (columns of text, a box beside the text), each as the page
 *  draws it, so words of two columns are never mixed. */
export function linesRead(lines: Line[]): string[] {
  if (lines.some(l => l.over)) lines = answered(lines);
  const drawn = [...lines].sort((a, b) => (a.n ?? 0) - (b.n ?? 0)), at = new Map(drawn.map((l, i) => [l, i])), mid = (l: Line) => l.y + l.h / 2, down = [...lines].sort((a, b) => mid(a) - mid(b) || a.x - b.x);
  const beside = (a: Line, b: Line) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > Math.min(a.h, b.h) * 0.3 && (a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1);
  const row = (a: Line, b: Line) => Math.abs(mid(a) - mid(b)) < Math.max(a.h, b.h) * 0.4;
  /* the stretches (from one line drawn to another) read as they are drawn */
  const kept: [number, number][] = [];
  const tall = lines.reduce((h, l) => Math.max(h, l.h), 0);
  down.forEach((a, i) => { for (let j = i + 1; j < down.length && mid(down[j]) - mid(a) < tall; j++) {
    if (!beside(a, down[j])) continue;
    const from = Math.min(at.get(a)!, at.get(down[j])!), to = Math.max(at.get(a)!, at.get(down[j])!);
    if (to - from > 40 || drawn.slice(from + 1, to).some(l => !row(l, a) && !row(l, down[j]))) kept.push([from, to]);
  } });
  kept.sort((a, b) => a[0] - b[0]);
  const zones: [number, number][] = []; for (const [f, t] of kept) { const z = zones.at(-1); if (z && f <= z[1]) z[1] = Math.max(z[1], t); else zones.push([f, t]); }
  const zoneOf = (l: Line) => zones.findIndex(([f, t]) => at.get(l)! >= f && at.get(l)! <= t);
  const out: string[] = [], rows = (ls: Line[], sorted: boolean) => { for (let i = 0; i < ls.length;) { let j = i + 1; while (j < ls.length && (sorted ? Math.abs(mid(ls[j]) - mid(ls[i])) < Math.max(ls[j].h, ls[i].h) * 0.4 : row(ls[j - 1], ls[j]))) j++; const cells = ls.slice(i, j); if (sorted) { const rtl = cells.filter(c => RTL.test(c.text)).length * 2 > cells.length; cells.sort((a, b) => (rtl ? b.x - a.x : a.x - b.x)); } out.push(cells.map(c => c.text.trim()).join(' ')); i = j; } };
  const done = new Set<number>(); let open: Line[] = [];
  for (const l of down) {
    const z = zones.length ? zoneOf(l) : -1; if (z < 0) { open.push(l); continue; } if (done.has(z)) continue;
    done.add(z); rows(open, true); open = []; rows(drawn.slice(zones[z][0], zones[z][1] + 1), false);
  }
  rows(open, true); return out;
}
/* what is written over the page (drawn last, after everything) put where it stands: after the words it follows on its line
   ("Name:"), else before those it is in front of, else as a line of its own after the words beside it or above it */
function answered(lines: Line[]): Line[] {
  const mid = (l: Line) => l.y + l.h / 2, own = lines.filter(l => !l.over).map(l => ({ ...l })), left: Line[] = [], added: Line[] = [];
  if (!own.length) return lines;
  /* (in the order they stand, so two answers after one word keep theirs) */
  for (const o of lines.filter(l => l.over).sort((a, b) => a.x - b.x)) {
    const on = own.filter(l => Math.abs(mid(l) - mid(o)) < Math.max(l.h, o.h) * 0.6), before = on.filter(l => l.x + l.w <= o.x + 2).sort((a, b) => b.x + b.w - a.x - a.w)[0], after = on.filter(l => l.x >= o.x + o.w - 2).sort((a, b) => a.x - b.x)[0];
    if (before) before.text = `${before.text.trimEnd()} ${o.text.trim()}`; else if (after) after.text = `${o.text.trim()} ${after.text.trimStart()}`; else left.push(o);
  }
  left.sort((a, b) => a.y - b.y || a.x - b.x).forEach((o, i) => {
    const beside = own.filter(l => l.x + l.w <= o.x + 2 && l.y < o.y + o.h * 1.5 && l.y + l.h > o.y - o.h * 1.5).sort((a, b) => Math.abs(mid(a) - mid(o)) - Math.abs(mid(b) - mid(o)))[0], above = beside ?? own.filter(l => mid(l) < mid(o)).sort((a, b) => mid(b) - mid(a))[0];
    added.push({ ...o, n: (above?.n ?? -1) + (i + 1) / (left.length + 2) });
  });
  return [...own, ...added];
}
/** The lines as text: one line each, a space between pieces of one line that sit side by side. */
export function linesText(lines: Line[]): string { return linesPlaced(lines).text; }
/** The same, with where each line's words start in it. */
export function linesPlaced(lines: Line[]): { text: string; at: Map<Line, number> } {
  const rows: Line[][] = [];
  for (const l of [...lines].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2) || a.x - b.x)) {
    const row = rows[rows.length - 1], mid = l.y + l.h / 2;
    if (row && Math.abs(row[0].y + row[0].h / 2 - mid) < Math.max(row[0].h, l.h) * 0.4) row.push(l); else rows.push([l]);
  }
  const at = new Map<Line, number>();
  let text = '';
  rows.forEach((r, k) => r.sort((a, b) => a.x - b.x).forEach((l, j) => { text += j ? ' ' : k ? '\n' : ''; at.set(l, text.length); text += l.text.trim(); }));
  return { text, at };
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
/** The font families found so far (bundled and installed): the app says which (pdf-lines.ts); none in the kit. */
export const knownFamilies = () => familiesCache;
export const useFamilies = (f: FontFamily[]) => { familiesCache = f; };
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
