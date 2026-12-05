// The letters each glyph on a page stands for, from the font itself, for a PDF whose own table (ToUnicode) gives the
// wrong letters or none: Word with Vrinda gives "পরর" for "পরে", XeLaTeX gives "¥" for a Tamil shape it cannot name.
// The page's content is read for the glyphs it draws (which font, which glyph, where); each glyph's letters come from
// the font's own character map, and for shapes made of several letters (a conjunct, a reph, a ligature) from its
// substitution table (GSUB), followed back from the shapes to the letters they are made of. The font is the one the
// file carries, or, when the file's copy has lost those tables (as XeLaTeX's do), PDFBrick's own copy of the same
// font, used only when its glyph widths agree with the file's for every glyph drawn.
import { PDFDocument, PDFDict, PDFName, PDFArray, PDFNumber, PDFRef, PDFRawStream, PDFStream, decodePDFRawStream } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

/** A glyph drawn on a page: its origin in the page's space (points, from the shown box's bottom left), its font, and
 *  its code in that font. */
export type Glyph = { x: number; y: number; code: number; font: FontInfo };
type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];

/** A font as drawn: codes of two bytes (Identity-H), the glyph for each code, widths, and its program. */
export type FontInfo = { name: string; twoByte: boolean; gidOf: (code: number) => number; width: (code: number) => number; program: Uint8Array | null; widths: Map<number, number>; letters?: Promise<Map<number, string> | null>;
  /** how many letters the file's own table gives for a code (PDFium gives that many for the glyph; 1 with none) */
  given: (code: number) => number };

const look = (doc: PDFDocument, o: unknown) => (o instanceof PDFRef ? doc.context.lookup(o) : o);
const dict = (doc: PDFDocument, o: unknown) => { const v = look(doc, o); return v instanceof PDFDict ? v : v instanceof PDFStream ? v.dict : undefined; };
const num = (doc: PDFDocument, o: unknown) => { const v = look(doc, o); return v instanceof PDFNumber ? v.asNumber() : undefined; };
const bytesOf = (doc: PDFDocument, o: unknown): Uint8Array | null => {
  const v = look(doc, o);
  if (v instanceof PDFRawStream) { try { return decodePDFRawStream(v).decode(); } catch { return null; } }
  if (v instanceof PDFStream) { try { return (v as unknown as { getContents(): Uint8Array }).getContents(); } catch { return null; } }
  return null;
};

/** The font a page's content names, read once. Only fonts whose codes name glyphs plainly: a Type0 font with
 *  Identity-H codes (what Word, XeLaTeX and most writers use for scripts beyond Latin); null for others. */
export function fontInfo(doc: PDFDocument, fd: PDFDict, simple = false): FontInfo | null {
  const sub = fd.get(PDFName.of('Subtype'))?.toString(), enc = look(doc, fd.get(PDFName.of('Encoding')))?.toString();
  /* (a font of one-byte codes with its widths given, when asked: enough to place its glyphs) */
  if (simple && (sub === '/TrueType' || sub === '/Type1' || sub === '/MMType1' || sub === '/Type3')) {
    const ws = look(doc, fd.get(PDFName.of('Widths'))), first = num(doc, fd.get(PDFName.of('FirstChar'))) ?? 0;
    if (!(ws instanceof PDFArray)) return null;
    /* (a Type3 font's widths are in its own glyph space: its matrix turns them into thousandths of the size) */
    const fm = look(doc, fd.get(PDFName.of('FontMatrix'))), k = sub === '/Type3' ? (fm instanceof PDFArray ? (num(doc, fm.get(0)) ?? 0.001) * 1000 : 1) : 1;
    const desc = dict(doc, fd.get(PDFName.of('FontDescriptor'))), miss = desc ? num(doc, desc.get(PDFName.of('MissingWidth'))) ?? 0 : 0;
    const widths = new Map<number, number>(); ws.asArray().forEach((w, i) => widths.set(first + i, (num(doc, w) ?? miss) * k));
    return { name: (look(doc, fd.get(PDFName.of('BaseFont')))?.toString() ?? '').replace(/^\/([A-Z]{6}\+)?/, ''), twoByte: false, gidOf: c => c, width: c => widths.get(c) ?? miss, program: null, widths, given: () => 1 };
  }
  if (sub !== '/Type0' || enc !== '/Identity-H') return null;
  const descs = look(doc, fd.get(PDFName.of('DescendantFonts')));
  const d = dict(doc, descs instanceof PDFArray ? descs.get(0) : undefined);
  if (!d) return null;
  const c2g = look(doc, d.get(PDFName.of('CIDToGIDMap')));
  const map = c2g instanceof PDFStream ? bytesOf(doc, c2g) : null;
  const gidOf = map ? (c: number) => (2 * c + 1 < map.length ? (map[2 * c] << 8) | map[2 * c + 1] : 0) : (c: number) => c;
  const widths = new Map<number, number>(), dw = num(doc, d.get(PDFName.of('DW'))) ?? 1000;
  const W = look(doc, d.get(PDFName.of('W')));
  if (W instanceof PDFArray) {
    const a = W.asArray();
    for (let i = 0; i < a.length;) {
      const c = num(doc, a[i]) ?? 0, nx = look(doc, a[i + 1]);
      if (nx instanceof PDFArray) { nx.asArray().forEach((w, k) => widths.set(c + k, num(doc, w) ?? dw)); i += 2; }
      else { const e = num(doc, nx) ?? c, w = num(doc, a[i + 2]) ?? dw; for (let k = c; k <= e && k - c < 65536; k++) widths.set(k, w); i += 3; }
    }
  }
  const desc = dict(doc, d.get(PDFName.of('FontDescriptor')));
  const program = desc ? bytesOf(doc, desc.get(PDFName.of('FontFile2'))) : null;
  const name = (look(doc, fd.get(PDFName.of('BaseFont')))?.toString() ?? '').replace(/^\/([A-Z]{6}\+)?/, '');
  const told = toUnicode(new TextDecoder('latin1').decode(bytesOf(doc, fd.get(PDFName.of('ToUnicode'))) ?? new Uint8Array()));
  return { name, twoByte: true, gidOf, width: c => widths.get(c) ?? dw, program, widths, given: c => Math.max(1, told.get(c) ?? 1) };
}

/* a ToUnicode table: how many letters it gives each code */
function toUnicode(src: string): Map<number, number> {
  const out = new Map<number, number>(), hex = (h: string) => parseInt(h, 16), len = (h: string) => [...String.fromCharCode(...(h.match(/.{1,4}/g) ?? []).map(hex))].length;
  for (const block of src.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) out.set(hex(m[1]), len(m[2]));
  for (const block of src.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)) {
    const a = hex(m[1]), b = hex(m[2]);
    if (m[3].startsWith('[')) [...m[3].matchAll(/<([0-9a-fA-F]*)>/g)].forEach((d, k) => out.set(a + k, len(d[1])));
    else for (let c = a; c <= b && c - a < 65536; c++) out.set(c, len(m[3].slice(1, -1)));
  }
  return out;
}

/* a content stream's tokens, strings and arrays included */
type Tok = { t: 'num'; v: number } | { t: 'name'; v: string } | { t: 'op'; v: string } | { t: 'str'; v: number[] } | { t: '['; } | { t: ']' };
function* tokens(s: string): Generator<Tok> {
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i];
    if (c === '%') { while (i < n && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
    if (c <= ' ') { i++; continue; }
    if (c === '(') {
      const out: number[] = []; let depth = 1; i++;
      while (i < n && depth) {
        const ch = s[i];
        if (ch === '\\') {
          const e = s[i + 1]; i += 2;
          if (e >= '0' && e <= '7') { let o = e; while (o.length < 3 && s[i] >= '0' && s[i] <= '7') o += s[i++]; out.push(parseInt(o, 8) & 255); }
          else if (e === '\r') { if (s[i] === '\n') i++; }
          else if (e !== '\n') out.push(({ n: 10, r: 13, t: 9, b: 8, f: 12 } as Record<string, number>)[e] ?? e.charCodeAt(0));
          continue;
        }
        if (ch === '(') depth++; else if (ch === ')') { depth--; if (!depth) { i++; break; } }
        out.push(ch.charCodeAt(0) & 255); i++;
      }
      yield { t: 'str', v: out }; continue;
    }
    if (c === '<' && s[i + 1] === '<') { i += 2; continue; }
    if (c === '>' && s[i + 1] === '>') { i += 2; continue; }
    if (c === '<') {
      let j = i + 1, h = '';
      while (j < n && s[j] !== '>') { if (/[0-9a-fA-F]/.test(s[j])) h += s[j]; j++; }
      if (h.length % 2) h += '0';
      const out: number[] = []; for (let k = 0; k < h.length; k += 2) out.push(parseInt(h.slice(k, k + 2), 16));
      i = j + 1; yield { t: 'str', v: out }; continue;
    }
    if (c === '[') { i++; yield { t: '[' }; continue; }
    if (c === ']') { i++; yield { t: ']' }; continue; }
    if (c === '{' || c === '}' || c === ')' || c === '>') { i++; continue; }
    if (c === '/') { let j = i + 1; while (j < n && !/[\s/[\]<>(){}%]/.test(s[j])) j++; yield { t: 'name', v: s.slice(i + 1, j) }; i = j; continue; }
    let j = i; while (j < n && !/[\s/[\]<>(){}%]/.test(s[j])) j++;
    const w = s.slice(i, j); i = j;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) { yield { t: 'num', v: parseFloat(w) }; continue; }
    /* (an inline picture's data is skipped) */
    if (w === 'ID') { const m = /\sEI(?=[\s%/[\]<>(){}]|$)/g; m.lastIndex = i; const f = m.exec(s); i = f ? f.index + 3 : n; continue; }
    yield { t: 'op', v: w };
  }
}

const streamText = (doc: PDFDocument, o: unknown): string => {
  const v = look(doc, o);
  if (v instanceof PDFArray) return v.asArray().map(x => streamText(doc, x)).join('\n');
  const b = bytesOf(doc, v);
  return b ? new TextDecoder('latin1').decode(b) : '';
};

/** The glyphs a page draws in fonts that can be followed (fontInfo), with where each starts. */
export function pageGlyphs(doc: PDFDocument, index: number, fonts = new Map<PDFDict, FontInfo | null>()): Glyph[] {
  const page = doc.getPage(index), out: Glyph[] = [];
  const box = page.getCropBox(), shift: M = [1, 0, 0, 1, -box.x, -box.y];
  const fontOf = (res: PDFDict | undefined, name: string) => {
    const fd = dict(doc, dict(doc, res?.get(PDFName.of('Font')))?.get(PDFName.of(name)));
    if (!fd) return null;
    if (!fonts.has(fd)) { let f: FontInfo | null = null; try { f = fontInfo(doc, fd); } catch { f = null; } fonts.set(fd, f); }
    return fonts.get(fd)!;
  };
  const run = (src: string, res: PDFDict | undefined, ctm0: M, depth: number) => {
    let ctm = ctm0, tm: M = [1, 0, 0, 1, 0, 0], tlm: M = [1, 0, 0, 1, 0, 0];
    let font: FontInfo | null = null, size = 0, tc = 0, tw = 0, th = 1, tl = 0, rise = 0;
    const stack: { ctm: M; font: FontInfo | null; size: number; tc: number; tw: number; th: number; tl: number; rise: number }[] = [];
    let args: (number | string | number[] | (number | number[])[])[] = [], arr: (number | number[])[] | null = null;
    const show = (codes: number[]) => {
      const f = font;
      for (let k = 0; k < codes.length; k += f?.twoByte ? 2 : 1) {
        const code = f?.twoByte ? (codes[k] << 8) | (codes[k + 1] ?? 0) : codes[k];
        const at = mul(mul([size * th, 0, 0, size, 0, rise], tm), ctm);
        if (f) out.push({ x: at[4], y: at[5], code, font: f });
        const w = (f ? f.width(code) : 0) / 1000;
        const adv = (w * size + tc + (!f?.twoByte && code === 32 ? tw : 0)) * th;
        tm = mul([1, 0, 0, 1, adv, 0], tm);
      }
    };
    for (const tk of tokens(src)) {
      if (tk.t === '[') { arr = []; continue; }
      if (tk.t === ']') { if (arr) args.push(arr); arr = null; continue; }
      if (arr) { if (tk.t === 'num') arr.push(tk.v); else if (tk.t === 'str') arr.push(tk.v); continue; }
      if (tk.t !== 'op') { args.push(tk.t === 'name' ? tk.v : tk.v as number | number[]); continue; }
      const op = tk.v, a = args; args = [];
      const n = (k: number) => (typeof a[a.length - k] === 'number' ? a[a.length - k] as number : 0);
      switch (op) {
        case 'q': stack.push({ ctm, font, size, tc, tw, th, tl, rise }); break;
        case 'Q': { const s = stack.pop(); if (s) ({ ctm, font, size, tc, tw, th, tl, rise } = s); break; }
        case 'cm': ctm = mul([n(6), n(5), n(4), n(3), n(2), n(1)], ctm); break;
        case 'BT': tm = [1, 0, 0, 1, 0, 0]; tlm = tm; break;
        case 'Tf': font = typeof a[a.length - 2] === 'string' ? fontOf(res, a[a.length - 2] as string) : null; size = n(1); break;
        case 'Tc': tc = n(1); break;
        case 'Tw': tw = n(1); break;
        case 'Tz': th = n(1) / 100; break;
        case 'TL': tl = n(1); break;
        case 'Ts': rise = n(1); break;
        case 'Td': tlm = mul([1, 0, 0, 1, n(2), n(1)], tlm); tm = tlm; break;
        case 'TD': tl = -n(1); tlm = mul([1, 0, 0, 1, n(2), n(1)], tlm); tm = tlm; break;
        case 'Tm': tlm = [n(6), n(5), n(4), n(3), n(2), n(1)]; tm = tlm; break;
        case 'T*': tlm = mul([1, 0, 0, 1, 0, -tl], tlm); tm = tlm; break;
        case 'Tj': { const s = a[a.length - 1]; if (Array.isArray(s)) show(s as number[]); break; }
        case "'": case '"': {
          if (op === '"') { tw = n(3); tc = n(2); }
          tlm = mul([1, 0, 0, 1, 0, -tl], tlm); tm = tlm;
          const s = a[a.length - 1]; if (Array.isArray(s)) show(s as number[]); break;
        }
        case 'TJ': {
          const parts = a[a.length - 1];
          if (Array.isArray(parts)) for (const p of parts as (number | number[])[]) {
            if (typeof p === 'number') tm = mul([1, 0, 0, 1, (-p / 1000) * size * th, 0], tm); else show(p);
          }
          break;
        }
        case 'Do': {
          const nm = a[a.length - 1];
          if (typeof nm !== 'string' || depth > 3) break;
          const xs = look(doc, dict(doc, res?.get(PDFName.of('XObject')))?.get(PDFName.of(nm)));
          if (!(xs instanceof PDFStream) || xs.dict.get(PDFName.of('Subtype'))?.toString() !== '/Form') break;
          const mx = look(doc, xs.dict.get(PDFName.of('Matrix')));
          const m = mx instanceof PDFArray ? mx.asArray().map(v => num(doc, v) ?? 0) as M : [1, 0, 0, 1, 0, 0] as M;
          run(streamText(doc, xs), dict(doc, xs.dict.get(PDFName.of('Resources'))) ?? res, mul(m, ctm), depth + 1);
          break;
        }
      }
    }
  };
  run(streamText(doc, page.node.get(PDFName.of('Contents'))), page.node.Resources(), shift, 0);
  return out;
}

type Lz<T> = T[] | { toArray(): T[] };
/* (a name without its number names a variant only in a script that joins: "ivowelsign3tamil", not a Dingbat's "a12") */
const joinedOnly = (t?: string) => (t && /[\u0590-\u0DFF\u0E00-\u0EFF]/.test(t) ? t : undefined);
type Cov = { version: number; glyphs?: Lz<number>; rangeRecords?: Lz<{ start: number; end: number }> };
/* (fontkit reads a table's arrays lazily) */
const arr = <T>(x: T[] | { toArray(): T[] } | undefined): T[] => !x ? [] : Array.isArray(x) ? x : x.toArray();
const covered = (c: Cov | undefined): number[] => !c ? [] : c.version === 1 ? arr(c.glyphs) : arr(c.rangeRecords).flatMap(r => Array.from({ length: r.end - r.start + 1 }, (_, k) => r.start + k));
type Sub = { substFormat?: number; coverage?: Cov; deltaGlyphID?: number; substitute?: Lz<number>; sequences?: Lz<Lz<number>>; ligatureSets?: Lz<Lz<{ glyph: number; components: Lz<number> }>>; lookupType?: number; extension?: Sub };
type Lookup = { lookupType: number; subTables: Lz<Sub> };
type Fk = { characterSet: number[]; glyphForCodePoint(c: number): { id: number }; getGlyph(g: number): { name?: string }; numGlyphs: number; GSUB?: { lookupList?: Lookup[] | { toArray(): Lookup[] } } };

/** For each glyph of a font, the letters it stands for: from its character map, then through its substitutions (a
 *  shape put for another stands for the same letters; a shape put for several, for theirs together). */
export function lettersOfFont(program: Uint8Array): Map<number, string> {
  const f = (fontkit as unknown as { create(b: Uint8Array): Fk }).create(program), map = new Map<number, string>();
  for (const cp of f.characterSet ?? []) {
    const g = f.glyphForCodePoint(cp).id;
    /* (a glyph for several letters is named by its first, the plain one, not by a variant or a compatibility form) */
    if (g && (!map.has(g) || (cp < 0xF900 && map.get(g)!.codePointAt(0)! >= 0xF900))) map.set(g, String.fromCodePoint(cp));
  }
  /* (then by the glyph's name, where the font names its glyphs: "uni099509CD09B7" is those letters; "baphalabeng.alt4"
     or "ivowelsign3tamil" a variant of the glyph named without its ending or number) */
  const nameOf = (g: number) => { try { return f.getGlyph(g).name ?? ''; } catch { return ''; } };
  const byName = new Map<string, string>();
  for (const [g, t] of map) { const n = nameOf(g); if (n) byName.set(n, t); }
  for (let g = 1; g < f.numGlyphs; g++) {
    if (map.has(g)) continue;
    const n = nameOf(g).split('.')[0];
    if (!n) continue;
    const uni = /^uni((?:[0-9A-F]{4})+)$/.exec(n), u = /^u([0-9A-F]{4,6})$/.exec(n);
    const t = uni ? uni[1].match(/.{4}/g)!.map(h => String.fromCodePoint(parseInt(h, 16))).join('') : u ? String.fromCodePoint(parseInt(u[1], 16)) : byName.get(n) ?? joinedOnly(byName.get(n.replace(/\d+/g, '')));
    if (t) map.set(g, t);
  }
  const direct = new Set(map.keys()), unsure = new Set<number>();
  const raw = f.GSUB?.lookupList, list: Lookup[] = !raw ? [] : Array.isArray(raw) ? raw : raw.toArray();
  for (let pass = 0, grew = true; grew && pass < 8; pass++) {
    grew = false;
    /* (a shape reached from two different sets of letters stands for neither for sure: it is dropped) */
    const put = (g: number, s: string) => {
      if (!map.has(g)) { map.set(g, s); grew = true; }
      else if (map.get(g) !== s && !direct.has(g)) unsure.add(g);
    };
    for (const lk of list) for (let st of arr(lk.subTables)) {
      let type = lk.lookupType;
      if (type === 7 && st.extension) { type = st.lookupType ?? 0; st = st.extension; }
      const cov = covered(st.coverage), subs = arr(st.substitute), seqs = arr(st.sequences), ligs = arr(st.ligatureSets);
      if (type === 1) cov.forEach((g, k) => {
        const s = map.get(g); if (s === undefined) return;
        put(st.substFormat === 1 ? (g + (st.deltaGlyphID ?? 0)) & 0xFFFF : subs[k] ?? 0, s);
      });
      /* (a shape put as several: a vowel in two parts, each part one of its letters as split apart) */
      else if (type === 2) cov.forEach((g, k) => {
        const s = map.get(g), seq = arr(seqs[k]); if (s === undefined || !seq.length) return;
        const parts = [...s.normalize('NFD')];
        seq.forEach((o, q) => put(o, parts.length === seq.length ? parts[q] : q ? '' : s));
      });
      else if (type === 4) cov.forEach((g, k) => {
        const first = map.get(g); if (first === undefined) return;
        for (const lig of arr(ligs[k])) {
          const rest = arr(lig.components).map(c => map.get(c));
          if (rest.every(r => r !== undefined)) put(lig.glyph, first + rest.join(''));
        }
      });
    }
  }
  for (const g of unsure) map.delete(g);
  /* (a variant of a shape named only through the substitutions: "baphalabeng.alt4" is what "baphalabeng" is) */
  const named = new Map<string, string>();
  for (const [g, t] of map) { const n = nameOf(g); if (n && !named.has(n)) named.set(n, t); }
  for (let g = 1; g < f.numGlyphs; g++) {
    if (map.has(g) || unsure.has(g)) continue;
    const n = nameOf(g).split('.')[0], t = n ? named.get(n) ?? joinedOnly(named.get(n.replace(/\d+/g, ''))) : undefined;
    if (t) map.set(g, t);
  }
  return map;
}

/* PDFBrick's own fonts, by the names files give them */
const OWN: [RegExp, string][] = [
  [/^NotoSansDevanagari-Bold/, 'NotoSansDevanagari_700Bold'], [/^NotoSansDevanagari/, 'NotoSansDevanagari_400Regular'],
  [/^NotoSansBengali-Bold/, 'NotoSansBengali_700Bold'], [/^NotoSansBengali/, 'NotoSansBengali_400Regular'],
  [/^NotoSansArabic-Bold/, 'NotoSansArabic_700Bold'], [/^NotoSansArabic/, 'NotoSansArabic_400Regular'],
  [/^NotoSansTamil-Bold/, 'NotoSansTamil_700Bold'], [/^NotoSansTamil/, 'NotoSansTamil_400Regular'],
  [/^NotoSansTelugu-Bold/, 'NotoSansTelugu_700Bold'], [/^NotoSansTelugu/, 'NotoSansTelugu_400Regular'],
  [/^NotoSansGurmukhi-Bold/, 'NotoSansGurmukhi_700Bold'], [/^NotoSansGurmukhi/, 'NotoSansGurmukhi_400Regular'],
  [/^NotoSansThai-Bold/, 'NotoSansThai_700Bold'], [/^NotoSansThai/, 'NotoSansThai_400Regular'],
  [/^NotoSansHebrew-Bold/, 'NotoSansHebrew_700Bold'], [/^NotoSansHebrew/, 'NotoSansHebrew_400Regular'],
  [/^NotoNastaliqUrdu-Bold/, 'NotoNastaliqUrdu_700Bold'], [/^NotoNastaliqUrdu/, 'NotoNastaliqUrdu_400Regular'],
];
type Fetch = (file: string) => Promise<Uint8Array | null>;
const ownFetch: Fetch = async file => {
  try { const r = await fetch(new URL(`./fonts/${file}.ttf`, location.href).href); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; } catch { return null; }
};

/* the advance of each glyph of a font, in thousandths of its size */
function advances(program: Uint8Array): (gid: number) => number {
  const f = (fontkit as unknown as { create(b: Uint8Array): { unitsPerEm: number; getGlyph(g: number): { advanceWidth: number } } }).create(program);
  return g => { try { return (f.getGlyph(g).advanceWidth * 1000) / f.unitsPerEm; } catch { return NaN; } };
}

/** The letters each code of a font stands for, or null when they cannot be known: from the file's own font when it
 *  keeps its character map, else from PDFBrick's copy of the same font when every glyph drawn has the file's width in
 *  it (codes there are the font's own glyph numbers). */
export function lettersOfCodes(f: FontInfo, own: Fetch = ownFetch): Promise<Map<number, string> | null> {
  return f.letters ??= (async () => {
    const out = new Map<number, string>();
    if (f.program) {
      try {
        const m = lettersOfFont(f.program);
        for (const code of f.widths.keys()) { const s = m.get(f.gidOf(code)); if (s) out.set(code, s); }
      } catch { /* a program fontkit cannot read */ }
      if (out.size >= f.widths.size * 0.9) return out;
    }
    const file = OWN.find(([re]) => re.test(f.name))?.[1];
    const bytes = file ? await own(file) : null;
    if (!bytes) return out.size ? out : null;
    try {
      const adv = advances(bytes), used = [...f.widths.keys()];
      if (!used.length || used.filter(c => Math.abs(adv(c) - f.width(c)) < 1.5).length < used.length * 0.98) return out.size ? out : null;
      const m = lettersOfFont(bytes);
      for (const c of used) { const s = m.get(c); if (s && !out.has(c)) out.set(c, s); }
      return out;
    } catch { return out.size ? out : null; }
  })();
}

/** Opens a file's bytes for reading glyphs, kept for the last few files. */
const docs = new Map<string, Promise<PDFDocument>>();
export function glyphDoc(key: string, bytes: Uint8Array): Promise<PDFDocument> {
  let d = docs.get(key);
  if (!d) {
    d = PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    docs.set(key, d);
    if (docs.size > 2) docs.delete(docs.keys().next().value!);
  }
  return d;
}
