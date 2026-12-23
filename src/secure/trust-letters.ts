// Whether the letters a page's text gives are the ones it shows. A font's own table (ToUnicode) can leave out codes the
// page draws, or give other letters for them, and words can be drawn where the text is not read at all: a pattern that
// fills a shape, a soft mask, drawings nested very deep. A word there is on the page and no search finds it.
import { PDFArray, PDFDict, PDFName, PDFStream, type PDFDocument, type PDFPage } from 'pdf-lib';
import { inlineImageEnd } from '../core/inline-image';
import { fontInfo, look, dict, bytesOf, num, type FontInfo } from '../text/glyph-map';
import { unicodeTable } from '../text/tounicode';
import fontkit from '../text/fontkit';

const N = (k: string) => PDFName.of(k), latin = (b: Uint8Array | null) => (b ? new TextDecoder('latin1').decode(b) : '');
/** As deep as the engine reads the text of drawings inside one another, with some room. */
const DEEP = 20;

type Tok = { t: 'num'; v: number } | { t: 'name' | 'op'; v: string } | { t: 'str'; v: number[] };
/** The content as numbers, names, strings and operators. Every page of a file is read for this (a drawn page is half a
 *  megabyte), so it is quicker, and tells less, than the reader the glyphs are placed with (text/glyph-map.ts). */
function* tokens(s: string): Generator<Tok> {
  const next = /[\s\0]*(?:%[^\r\n]*|\/([^\s\0/[\]<>(){}%]*)|<<|<([^>]*)>|(\()|([-+.\d][.\d]*(?=[\s\0/[\]<>(){}%]|$))|([^\s\0/[\]<>(){}%]+)|[\])}>[{])/y;
  for (let m = next.exec(s); m; m = next.exec(s)) {
    if (m[4] !== undefined) yield { t: 'num', v: parseFloat(m[4]) };
    else if (m[1] !== undefined) yield { t: 'name', v: m[1] };
    else if (m[2] !== undefined) { const h = m[2].replace(/[^0-9a-fA-F]/g, ''), v: number[] = []; for (let k = 0; k < h.length; k += 2) v.push(parseInt(h.slice(k, k + 2).padEnd(2, '0'), 16)); yield { t: 'str', v }; }
    else if (m[3]) {
      const v: number[] = []; let i = next.lastIndex, depth = 1;
      for (; i < s.length; i++) {
        let c = s.charCodeAt(i);
        if (c === 92) {
          const o = /^[0-7]{1,3}/.exec(s.slice(i + 1, i + 4))?.[0];
          if (o) { v.push(parseInt(o, 8) & 255); i += o.length; continue; }
          c = s.charCodeAt(++i); if (c === 13 || c === 10) { if (c === 13 && s.charCodeAt(i + 1) === 10) i++; continue; }
          v.push(({ 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 } as Record<number, number>)[c] ?? c); continue;
        }
        if (c === 40) depth++; else if (c === 41 && !--depth) break;
        v.push(c & 255);
      }
      next.lastIndex = i + 1; yield { t: 'str', v };
    } else if (m[5] === 'BI') next.lastIndex = Math.max(next.lastIndex, inlineImageEnd(s, next.lastIndex));
    else if (m[5]) yield { t: 'op', v: m[5] };
  }
}

/** Characters that stand for no letter: a private code, "not known", a control code. One beside a letter or another of them
 *  is a part of a word; one alone is a bullet (Word writes those with a private code). */
export const oddLetters = (x: string): boolean => {
  const odd = '[\\ue000-\\uf8ff\\ufffd\\u0001-\\u0008\\u000b\\u000e-\\u001f\\u007f-\\u009f]';
  return new RegExp(`${odd}{2}|[\\p{L}\\p{N}]${odd}|${odd}(?<![\\uf020-\\uf0ff])[\\p{L}\\p{N}]`, 'u').test(x);
};

/** `deep`: how many drawings down the deepest words are, 0 when there are none. */
type Drawn = { fonts: Map<PDFDict, Set<number>>; unseen: boolean; deep: number };
/** The codes each font draws on a page, and whether words are drawn where the page's text is not read. `forms`: reused
 *  parts already looked at (a page can draw the same one hundreds of times). */
function drawn(doc: PDFDocument, page: PDFPage, words: Map<unknown, boolean>, forms: Map<unknown, Drawn>): Drawn {
  const put = (to: Drawn, f: PDFDict, codes: Iterable<number>) => { const on = to.fonts.get(f) ?? new Set<number>(); for (const c of codes) on.add(c); to.fonts.set(f, on); };
  const named = (res: PDFDict | undefined, list: string, name: string) => look(doc, dict(doc, res?.get(N(list)))?.get(N(name)));
  const run = (src: string, res: PDFDict | undefined, chain: unknown[]): Drawn => {
    const out: Drawn = { fonts: new Map(), unseen: false, deep: 0 }, once = new Set<unknown>();
    let font: PDFDict | undefined, tr = 0, last = '', nums: number[] = [], strs: number[][] = [], said = false;
    const stack: [PDFDict | undefined, number][] = [], spans: boolean[] = [];
    for (const tk of tokens(src)) {
      if (tk.t === 'num') { nums.push(tk.v); continue; }
      if (tk.t === 'name') { last = tk.v.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))); if (last === 'ActualText') said = true; continue; }
      if (tk.t === 'str') { strs.push(tk.v); continue; }
      const op = tk.v;
      if (op === 'q') stack.push([font, tr]);
      else if (op === 'Q') { const s = stack.pop(); if (s) [font, tr] = s; }
      else if (op === 'Tf') font = dict(doc, named(res, 'Font', last));
      else if (op === 'Tr') tr = nums.at(-1) ?? 0;
      /* (letters inside a span that says its words are read as those) */
      else if (op === 'BDC') spans.push(said || !!dict(doc, named(res, 'Properties', last))?.has(N('ActualText')));
      else if (op === 'BMC') spans.push(false);
      else if (op === 'EMC') spans.pop();
      else if (op === 'Tj' || op === 'TJ' || op === "'" || op === '"') {
        out.deep ||= strs.some(s => s.length) ? 1 : 0;
        if (font && tr !== 3 && tr !== 7 && !spans.some(Boolean)) {
          const two = String(font.get(N('Subtype'))) === '/Type0', codes: number[] = [];
          for (const s of strs) for (let i = 0; i < s.length; i += two ? 2 : 1) codes.push(two ? (s[i] << 8) | (s[i + 1] ?? 0) : s[i]);
          put(out, font, codes);
        }
      } else if (op === 'gs') {
        const g = look(doc, dict(doc, dict(doc, named(res, 'ExtGState', last))?.get(N('SMask')))?.get(N('G')));
        if (g instanceof PDFStream && hasWords(doc, g, res, words)) out.unseen = true;
      } else if ((op === 'scn' || op === 'SCN') && last) {
        const p = named(res, 'Pattern', last);
        if (p instanceof PDFStream && hasWords(doc, p, res, words)) out.unseen = true;
      } else if (op === 'Do') {
        const x = named(res, 'XObject', last);
        if (x instanceof PDFStream && !once.has(x) && String(x.dict.get(N('Subtype'))) === '/Form' && !chain.includes(x) && chain.length < 200) {
          once.add(x);
          /* (one with no fonts of its own uses those of what draws it, so it is looked at each time) */
          const own = dict(doc, x.dict.get(N('Resources'))), d = forms.get(x) ?? run(latin(bytesOf(doc, x)), own ?? res, [...chain, x]);
          if (own) forms.set(x, d);
          for (const [f, c] of d.fonts) put(out, f, c);
          out.unseen ||= d.unseen; if (d.deep) out.deep = Math.max(out.deep, d.deep + 1);
        }
      }
      last = ''; if (nums.length) nums = []; if (strs.length) strs = []; said = false;
    }
    return out;
  };
  const c = look(doc, page.node.get(N('Contents')));
  const all = run((c instanceof PDFArray ? c.asArray() : c ? [c] : []).map(s => latin(bytesOf(doc, s))).join('\n'), page.node.Resources(), []);
  if (all.deep > DEEP) all.unseen = true;
  return all;
}
/** Whether a drawing writes words, in itself or in one it draws. */
function hasWords(doc: PDFDocument, s: PDFStream, above: PDFDict | undefined, known: Map<unknown, boolean>): boolean {
  if (known.has(s)) return known.get(s)!;
  known.set(s, false);
  const res = dict(doc, s.dict.get(N('Resources'))) ?? above; let last = '', yes = false, some = false;
  for (const tk of tokens(latin(bytesOf(doc, s)))) {
    if (tk.t === 'name') last = tk.v; else if (tk.t === 'str') some ||= tk.v.length > 0;
    if (tk.t !== 'op') continue;
    if (some && /^(Tj|TJ|'|")$/.test(tk.v)) yes = true;
    else if (tk.v === 'Do') { const x = look(doc, dict(doc, res?.get(N('XObject')))?.get(N(last))); if (x instanceof PDFStream && String(x.dict.get(N('Subtype'))) === '/Form') yes ||= hasWords(doc, x, res, known); }
    if (yes) break;
    some = false;
  }
  known.set(s, yes);
  return yes;
}

/** The glyphs of a TrueType program that draw nothing (a space). */
function blanks(p: Uint8Array): (gid: number) => boolean {
  try {
    const v = new DataView(p.buffer, p.byteOffset, p.byteLength), at: Record<string, number> = {};
    for (let i = 0; i < v.getUint16(4); i++) at[String.fromCharCode(...p.subarray(12 + 16 * i, 16 + 16 * i))] = v.getUint32(20 + 16 * i);
    const long = v.getUint16(at.head + 50) === 1, o = (g: number) => (long ? v.getUint32(at.loca + 4 * g) : v.getUint16(at.loca + 2 * g) * 2);
    return g => { try { return o(g) === o(g + 1); } catch { return true; } };
  } catch { return () => false; }
}

/* letters no upright type draws wide, and those none draws narrow: in one font an "m" is never narrower than an "i" */
const SLIM = 'ijl', FULL = 'mMW', MIDDLE = 'abdeghnopquABDGHKNOQRUVXY';
/** Whether the widths of a font's letters cannot be those of the letters its table gives. */
function widthsLie(wide: Map<string, number>): boolean {
  let wrong = 0;
  const more = (a: string, b: string) => { for (const x of a) for (const y of b) { const p = wide.get(x), q = wide.get(y); if (p && q && p > q * 1.15) wrong++; } };
  more(SLIM, MIDDLE + FULL); more(MIDDLE.slice(0, 11), FULL);
  return wrong > 1;
}

const plain = (s: string) => s.normalize('NFKC').toLowerCase();
/* (scripts whose letters join are written with shapes of their own, which a table names in many ways: not judged) */
const judged = (s: string) => /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}]$/u.test(s);

/** What is read once of a font: the letters its table gives, its glyphs that draw nothing, and its own list of letters by
 *  glyph, when the file's copy kept it. */
type Known = { info: FontInfo; told: Map<number, string>; none: (gid: number) => boolean; own: () => Map<number, Set<string>> };
function known(doc: PDFDocument, f: PDFDict): Known | null {
  let info: FontInfo | null = null; try { info = fontInfo(doc, f, true); } catch { /* not followed */ }
  const raw = bytesOf(doc, f.get(N('ToUnicode'))); if (!raw || !info) return null;
  const program = info.program; let own: Map<number, Set<string>> | undefined;
  return { info, told: unicodeTable(latin(raw)), none: program ? blanks(program) : () => false, own: () => {
    if (own) return own;
    own = new Map();
    if (program) try {
      const k = fontkit.create(program) as unknown as { characterSet: number[]; glyphForCodePoint(c: number): { id: number } };
      for (const c of k.characterSet) { const g = k.glyphForCodePoint(c).id; if (g) own.set(g, (own.get(g) ?? new Set()).add(plain(String.fromCodePoint(c)))); }
    } catch { /* (a copy without the list) */ }
    return own;
  } };
}

/** Why the letters a font gives for the codes drawn cannot be trusted, or ''. */
function doubt(doc: PDFDocument, f: PDFDict, used: Set<number>, { info, told, none, own }: Known): string {
  const wide = new Map<string, number>();
  for (const c of used) { const l = told.get(c); if (l && l.length === 1 && info.width(c)) wide.set(l, info.width(c)); }
  if (!/wingding|webding|symbol|dingbat|icon|emoji|awesome/i.test(info.name) && widthsLie(wide)) return 'widths';
  if (info.twoByte) {
    const bare = [...used].filter(c => info.gidOf(c) !== 0 && !(told.get(c) ?? '').replace(/[\0\ufffd\ue000-\uf8ff]/g, '') && !none(info.gidOf(c)));
    if (bare.length) return `codes ${bare.length}/${used.size}`;
    const has = own();
    for (const c of used) { const l = told.get(c) ?? '', is = has.get(info.gidOf(c)); if (is && judged(l) && [...is].every(judged) && !is.has(plain(l))) return 'cmap'; }
    return '';
  }
  /* a one-byte font names its letters: /A for a code the table calls B */
  const diff = look(doc, dict(doc, look(doc, f.get(N('Encoding'))))?.get(N('Differences'))); let at = 0, off = 0, same = 0;
  if (diff instanceof PDFArray) for (const x of diff.asArray()) {
    const v = look(doc, x), n = num(doc, x);
    if (n !== undefined) { at = n; continue; }
    if (v instanceof PDFName) { const nm = v.decodeText(), l = told.get(at); if (used.has(at) && l && judged(l) && /^[A-Za-z]$/.test(nm)) { if (plain(nm) === plain(l)) same++; else off++; } at++; }
  }
  return off > 1 && off > same ? 'names' : '';
}

/** For each page asked for by number (from 0), why its text may not be the words it shows, or ''. */
export function lettersInDoubt(doc: PDFDocument): (page: number) => string {
  const words = new Map<unknown, boolean>(), forms = new Map<unknown, Drawn>(), fonts = new Map<PDFDict, Known | null>(), said = new Map<PDFDict, Map<string, string>>();
  return i => {
    const d = drawn(doc, doc.getPage(i), words, forms);
    if (d.unseen) return 'unseen';
    for (const [f, codes] of d.fonts) {
      if (!fonts.has(f)) { fonts.set(f, known(doc, f)); said.set(f, new Map()); }
      const k = fonts.get(f), was = said.get(f)!; if (!k) continue;
      const key = [...codes].sort((a, b) => a - b).join(), why = was.get(key) ?? doubt(doc, f, codes, k);
      was.set(key, why);
      if (why) return why;
    }
    return '';
  };
}
