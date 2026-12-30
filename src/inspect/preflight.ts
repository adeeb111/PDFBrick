/* Preflight: whether a PDF is ready for print, for archiving (PDF/A) or for screens, before it is sent. The pages'
   content is followed (where each picture is placed and at what size, the colours drawn, line widths, transparency)
   and the file's own parts are looked at (fonts, metadata, colour profile, page boxes, scripts, attachments).
   Read only: nothing is changed. */
import { PDFDocument, PDFDict, PDFArray, PDFName, PDFRef, PDFRawStream, PDFNumber, PDFStream, type PDFObject, type PDFPage } from 'pdf-lib';
import { fontsOf, bare } from './font-doctor';
import { decodeCapped } from './stream';
import { xfaParts } from '../forms/xfa';
import { userUnit, visibleBox } from '../core/page-size';

export type Profile = 'print' | 'archive' | 'screen';
export type Level = 'ok' | 'info' | 'warn' | 'fail';
export interface Check { id: string; level: Level; pages: number[]; n?: number; worst?: number }

type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const ID: M = [1, 0, 0, 1, 0, 0];
/* the most of a page's content followed */
const MOST = 16 << 20;

/** What the pages draw: pictures with their resolution as placed, colours, thin lines, transparency, the fonts whose
 *  text shows (not only the invisible text over a scan), and each picture's pages. */
export interface Drawn { lowRes: { page: number; dpi: number }[]; highRes: { page: number; dpi: number }[]; rgb: Set<number>; cmyk: Set<number>; spot: Set<number>; gray: Set<number>; thin: Set<number>; transparent: Set<number>; shownFonts: Set<string>; pictures: Map<string, Set<number>>; /** some content was too large to read whole */ cut?: boolean }

/* tokens of a content stream: numbers, names, operators; strings, dictionaries and inline pictures skipped whole */
function tokens(s: string): string[] {
  const out: string[] = [];
  let i = 0;
  const n = s.length, stop = /[\s/[\]()<>{}%]/;
  while (i < n) {
    const c = s.charCodeAt(i);
    if (c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0) { i++; continue; }
    const ch = s[i];
    if (ch === '%') { while (i < n && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
    if (ch === '(') { let depth = 0; while (i < n) { const x = s[i]; if (x === '\\') { i += 2; continue; } if (x === '(') depth++; else if (x === ')' && --depth === 0) { i++; break; } i++; } out.push('()'); continue; }
    if (ch === '<' && s[i + 1] === '<') { let depth = 0; while (i < n) { if (s[i] === '(') { let d = 0; while (i < n) { const x = s[i]; if (x === '\\') { i += 2; continue; } if (x === '(') d++; else if (x === ')' && --d === 0) { i++; break; } i++; } continue; } if (s[i] === '<' && s[i + 1] === '<') { depth++; i += 2; } else if (s[i] === '>' && s[i + 1] === '>') { depth--; i += 2; if (!depth) break; } else i++; } out.push('<<>>'); continue; }
    if (ch === '<') { const e = s.indexOf('>', i); i = e < 0 ? n : e + 1; out.push('<>'); continue; }
    if (ch === '[' || ch === ']' || ch === '{' || ch === '}') { i++; out.push(ch); continue; }
    let j = i + 1;
    while (j < n && !stop.test(s[j])) j++;
    const tok = s.slice(i, j); i = j;
    /* an inline picture: its data up to EI is not content */
    if (tok === 'ID') { /* (the two letters can be in the data too: what follows the real end is plain content) */ const re = /\sEI(?=\s[\s\x20-\x7e]{0,12}(?:[\s\x20-\x7e]|$)|\s*$)/g; re.lastIndex = i; const e = re.exec(s); i = e ? e.index + 3 : n; out.push('EI'); continue; }
    out.push(tok);
  }
  return out;
}

export async function drawnOf(doc: PDFDocument, pageLimit = Infinity): Promise<Drawn> {
  const ctx = doc.context, out: Drawn = { lowRes: [], highRes: [], rgb: new Set(), cmyk: new Set(), spot: new Set(), gray: new Set(), thin: new Set(), transparent: new Set(), shownFonts: new Set(), pictures: new Map() };
  const look = (o: PDFObject | undefined) => (o instanceof PDFRef ? ctx.lookup(o) : o);
  const dict = (o: PDFObject | undefined) => { const v = look(o); return v instanceof PDFDict ? v : v instanceof PDFStream ? v.dict : undefined; };
  const num = (o: PDFObject | undefined) => { const v = look(o); return v instanceof PDFNumber ? v.asNumber() : 0; };
  const csKind = (o: PDFObject | undefined, res: PDFDict | undefined, depth = 0): string => {
    let v = look(o);
    if (v instanceof PDFName) { const n = v.toString(); if (/^\/(DeviceRGB|CalRGB|RGB)$/.test(n)) return 'rgb'; if (/^\/(DeviceCMYK|CMYK)$/.test(n)) return 'cmyk'; if (/^\/(DeviceGray|CalGray|G)$/.test(n)) return 'gray'; if (n === '/Pattern') return 'pattern'; const named = dict(res?.get(PDFName.of('ColorSpace')))?.get(PDFName.of(n.slice(1))); if (named && depth < 4) return csKind(named, res, depth + 1); return ''; }
    if (v instanceof PDFArray && depth < 4) {
      const head = v.get(0)?.toString();
      if (head === '/ICCBased') { const st = look(v.get(1)); const ncomp = st instanceof PDFStream ? num(st.dict.get(PDFName.of('N'))) : 0; return ncomp === 4 ? 'cmyk' : ncomp === 1 ? 'gray' : 'rgb'; }
      if (head === '/Separation' || head === '/DeviceN') { const nm = v.get(1)?.toString(); return nm === '/All' || nm === '/None' ? '' : 'spot'; }
      /* (Lab is turned into ink like RGB is) */
      if (head === '/Lab') return 'rgb';
      if (head === '/Pattern') return 'pattern';
      if (head === '/Indexed') return csKind(v.get(1), res, depth + 1);
      v = v.get(0);
      return csKind(v, res, depth + 1);
    }
    return '';
  };
  const add = (k: string, page: number) => { if (k === 'rgb') out.rgb.add(page); else if (k === 'cmyk') out.cmyk.add(page); else if (k === 'spot') out.spot.add(page); else if (k === 'gray') out.gray.add(page); };
  /* a font's name as Font Doctor lists it, by its name in a page's resources */
  const fontName = (res: PDFDict | undefined, n: string) => {
    const f = dict(dict(res?.get(PDFName.of('Font')))?.get(PDFName.of(n)));
    if (!f) return '';
    let named = f.get(PDFName.of('BaseFont'));
    const desc = look(f.get(PDFName.of('DescendantFonts')));
    if (desc instanceof PDFArray) { const c = dict(desc.get(0)); named = c?.get(PDFName.of('BaseFont')) ?? named; }
    return bare(named instanceof PDFName ? named.decodeText() : '');
  };
  /* a form's tokens are read once, however many times it is drawn; drawn again at the same size on the same page,
     it is not followed again (it can only find the same) */
  const formTokens = new Map<string, string[]>(), followed = new Set<string>();

  /* how sharp a picture is where it is placed (one too small to judge by eye is left out) */
  const placed = (W: number, H: number, m: M, page: number) => {
    const wpt = Math.hypot(m[0], m[1]), hpt = Math.hypot(m[2], m[3]);
    if (!(W && H && wpt > 18 && hpt > 18)) return;
    const dpi = Math.round(Math.min(W / (wpt / 72), H / (hpt / 72)));
    if (dpi < 200) out.lowRes.push({ page, dpi }); else if (dpi > 600) out.highRes.push({ page, dpi });
  };

  /* what a pattern or a shading is painted with */
  const painted = (o: PDFObject | undefined, res: PDFDict | undefined, g: G, page: number, depth: number) => {
    const p = look(o), d = p instanceof PDFStream ? p.dict : p;
    if (!(d instanceof PDFDict) || depth >= 4) return;
    const sh = dict(d.get(PDFName.of('Shading'))) ?? (d.get(PDFName.of('ShadingType')) ? d : undefined);
    if (sh) { add(csKind(sh.get(PDFName.of('ColorSpace')), res), page); return; }
    /* (an uncoloured pattern takes the colour it is painted in, so each colour is looked at) */
    const key = `${o instanceof PDFRef ? o.toString() : ''}|${page}|pattern|${g.fill}|${g.line}`;
    if (!(p instanceof PDFRawStream) || (o instanceof PDFRef && followed.has(key))) return;
    followed.add(key);
    /* (its colours only: the size it is drawn at is the pattern's own) */
    try { const c = decodeCapped(p, MOST); walk(tokens(new TextDecoder('latin1').decode(c.bytes)), dict(d.get(PDFName.of('Resources'))) ?? res, { ...g, m: ID }, page, depth + 1); } catch { out.cut = true; }
  };

  type G = { m: M; lw: number; tr: number; font: string; fill: string; line: string };
  /* (a form drawn on a page starts with the line width, font and text mode set before it) */
  const walk = (toks: string[], res: PDFDict | undefined, from: G, page: number, depth: number) => {
    const stack: G[] = [];
    let g: G = { ...from };
    const args: string[] = [];
    /* the boxes of the path being made, by their thinner side as it shows */
    let boxes: number[] = [];
    for (const tok of toks) {
      const c0 = tok.charCodeAt(0);
      if ((c0 >= 48 && c0 <= 57) || c0 === 45 || c0 === 43 || c0 === 46 || c0 === 47 || tok === '()' || tok === '<>' || tok === '<<>>' || tok === '[' || tok === ']' || tok === 'true' || tok === 'false' || tok === 'null') { args.push(tok); if (args.length > 64) args.shift(); continue; }
      const last = (k: number) => args.slice(-k).map(Number);
      const m = g.m;
      switch (tok) {
        case 'q': stack.push({ ...g }); break;
        case 'Q': g = stack.pop() ?? { ...from }; break;
        case 'cm': if (args.length >= 6) g.m = mul(last(6) as M, m); break;
        case 're': { const [, , w, h] = last(4), a = Math.abs(w) * Math.hypot(m[0], m[1]), b = Math.abs(h) * Math.hypot(m[2], m[3]); if (args.length >= 4 && Math.max(a, b) > 5) boxes.push(Math.min(a, b)); break; }
        /* a rule drawn as a thin box, as word processors draw theirs */
        case 'f': case 'F': case 'f*': if (boxes.some(b => b < 0.25)) out.thin.add(page); boxes = []; break;
        case 'n': boxes = []; break;
        case 'w': g.lw = last(1)[0] || 0; break;
        /* a line drawn: its width as it shows, 0 being the thinnest the printer can make */
        case 'S': case 's': case 'B': case 'B*': case 'b': case 'b*': { boxes = []; const shown = g.lw * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); if (g.lw === 0 || shown < 0.25) out.thin.add(page); break; }
        /* black, grey and white in RGB print as they should: only real colours are counted */
        case 'rg': case 'RG': { const [r, gg, b] = last(3); if (!(r === gg && gg === b)) out.rgb.add(page); else out.gray.add(page); break; }
        case 'k': case 'K': if (last(4).some(v => v !== 0)) out.cmyk.add(page); break;
        case 'g': case 'G': out.gray.add(page); break;
        /* a colour space counts when a colour of it is set, not when it is only named */
        case 'cs': g.fill = csKind(PDFName.of((args[args.length - 1] ?? '/').slice(1)), res); break;
        case 'CS': g.line = csKind(PDFName.of((args[args.length - 1] ?? '/').slice(1)), res); break;
        case 'sc': case 'scn': case 'SC': case 'SCN': {
          const k = tok[0] === 's' ? g.fill : g.line, name = args[args.length - 1] ?? '';
          if (name.startsWith('/')) painted(dict(res?.get(PDFName.of('Pattern')))?.get(PDFName.of(name.slice(1))), res, g, page, depth);
          else if (k === 'rgb' && args.length >= 3 && last(3).every(v => v === last(1)[0])) out.gray.add(page);
          else add(k, page);
          break;
        }
        case 'sh': painted(dict(res?.get(PDFName.of('Shading')))?.get(PDFName.of((args[args.length - 1] ?? '/').slice(1))), res, g, page, depth); break;
        case 'Tr': g.tr = last(1)[0] || 0; break;
        case 'Tf': g.font = fontName(res, (args[args.length - 2] ?? '/').slice(1)); break;
        case 'Tj': case 'TJ': case "'": case '"': if (g.tr !== 3 && g.tr !== 7 && g.font) out.shownFonts.add(g.font); break;
        case 'gs': {
          const gs = dict(dict(res?.get(PDFName.of('ExtGState')))?.get(PDFName.of((args[args.length - 1] ?? '/').slice(1))));
          if (gs?.get(PDFName.of('LW'))) g.lw = num(gs.get(PDFName.of('LW')));
          if (gs && ((gs.get(PDFName.of('CA')) && num(gs.get(PDFName.of('CA'))) < 1) || (gs.get(PDFName.of('ca')) && num(gs.get(PDFName.of('ca'))) < 1) || (gs.get(PDFName.of('SMask')) && gs.get(PDFName.of('SMask'))?.toString() !== '/None') || (gs.get(PDFName.of('BM')) && !/^\/(Normal|Compatible)$/.test(gs.get(PDFName.of('BM'))!.toString())))) out.transparent.add(page);
          break;
        }
        /* a picture written in the content itself: its settings are the names and values before its data */
        case 'EI': {
          const of = (...keys: string[]) => { const i = args.findIndex(a => keys.includes(a)); return i < 0 ? '' : args[i + 1] === '[' ? args[i + 2] + ' ' + args[i + 3] : args[i + 1] ?? ''; };
          if (of('/IM', '/ImageMask') === 'true') break;
          placed(Number(of('/W', '/Width')), Number(of('/H', '/Height')), m, page);
          const cs = of('/CS', '/ColorSpace').replace(/^\/(I|Indexed) /, '').split(' ')[0];
          if (cs) add(csKind(PDFName.of(cs.slice(1)), res), page);
          break;
        }
        case 'Do': {
          const name = (args[args.length - 1] ?? '/').slice(1), ref = dict(res?.get(PDFName.of('XObject')))?.get(PDFName.of(name)), x = look(ref);
          if (!(x instanceof PDFStream)) break;
          const sub = x.dict.get(PDFName.of('Subtype'))?.toString(), key = ref instanceof PDFRef ? ref.toString() : '';
          if (sub === '/Image') {
            if (key) out.pictures.set(key, (out.pictures.get(key) ?? new Set()).add(page));
            if (x.dict.get(PDFName.of('ImageMask'))?.toString() === 'true') break;
            const W = num(x.dict.get(PDFName.of('Width'))), H = num(x.dict.get(PDFName.of('Height')));
            placed(W, H, m, page);
            add(csKind(x.dict.get(PDFName.of('ColorSpace')), res), page);
            if (x.dict.get(PDFName.of('SMask'))) out.transparent.add(page);
          } else if (sub === '/Form' && (depth >= 4 || (x instanceof PDFRawStream && x.contents.length >= MOST))) out.cut = true;
          else if (sub === '/Form' && x instanceof PDFRawStream && x.contents.length < MOST) {
            const fm = x.dict.get(PDFName.of('Matrix')), mm = fm instanceof PDFArray && fm.size() === 6 ? fm.asArray().map(v => num(v)) as M : ID;
            const at = mul(mm, m), seenKey = `${key}|${page}|${at.slice(0, 4).map(v => v.toFixed(2)).join(',')}|${g.lw}|${g.tr}|${g.font}|${g.fill}|${g.line}`;
            if (key && followed.has(seenKey)) break;
            followed.add(seenKey);
            const fres = dict(x.dict.get(PDFName.of('Resources'))) ?? res;
            if (x.dict.get(PDFName.of('Group'))) { const gr = dict(x.dict.get(PDFName.of('Group'))); if (gr?.get(PDFName.of('S'))?.toString() === '/Transparency') out.transparent.add(page); }
            let toks = key ? formTokens.get(key) : undefined;
            if (!toks) { try { const d = decodeCapped(x, MOST); if (d.cut) out.cut = true; toks = tokens(new TextDecoder('latin1').decode(d.bytes)); } catch { toks = []; out.cut = true; } if (key) formTokens.set(key, toks); }
            walk(toks, fres, { ...g, m: at }, page, depth + 1);
          }
          break;
        }
      }
      args.length = 0;
    }
  };

  const pages = doc.getPages();
  /* (a form field's look without resources of its own uses the form's) */
  const formRes = dict(dict(doc.catalog.get(PDFName.of('AcroForm')))?.get(PDFName.of('DR')));
  for (let i = 0; i < Math.min(pages.length, pageLimit); i++) {
    const p = pages[i], c = p.node.get(PDFName.of('Contents')), res = dict(p.node.get(PDFName.of('Resources'))) ?? dict(p.node.getInheritableAttribute(PDFName.of('Resources')));
    const parts = c instanceof PDFArray ? c.asArray() : c ? [c] : [];
    let text = '';
    for (const part of parts) { const s = look(part); if (s instanceof PDFRawStream) { try { const d = decodeCapped(s, MOST - text.length); if (d.cut) out.cut = true; text += new TextDecoder('latin1').decode(d.bytes) + '\n'; } catch { out.cut = true; } } }
    walk(tokens(text), res, { m: ID, lw: 1, tr: 0, font: '', fill: 'gray', line: 'gray' }, i + 1, 0);
    /* what the page's comments and form fields show (their look, printed with the page): its fonts, pictures and
       colours count as the page's own; one hidden or not printed is not drawn */
    const an = look(p.node.get(PDFName.of('Annots')));
    for (const a of an instanceof PDFArray ? an.asArray() : []) {
      const d = dict(a), ap = dict(d?.get(PDFName.of('AP'))), f = num(d?.get(PDFName.of('F')));
      if (!d || !ap || f & 2 || f & 32 || d.get(PDFName.of('Subtype'))?.toString() === '/Popup') continue;
      /* the look shown now: the one stream, or the one the field's state names */
      let x = look(ap.get(PDFName.of('N')));
      if (x instanceof PDFDict && !(x instanceof PDFStream)) { const as = d.get(PDFName.of('AS')); x = as instanceof PDFName ? look(x.get(as)) : undefined; }
      if (!(x instanceof PDFRawStream) || x.contents.length >= MOST) continue;
      /* (placed as the standard says: its box, through its matrix, fitted to the comment's rectangle) */
      const arr = (k: string) => { const v = look(x.dict.get(PDFName.of(k))); return v instanceof PDFArray ? v.asArray().map(num) : []; };
      const fm = arr('Matrix').length === 6 ? arr('Matrix') as M : ID, bb = arr('BBox'), rect = look(d.get(PDFName.of('Rect')));
      const r = rect instanceof PDFArray ? rect.asArray().map(num) : [];
      let at: M = fm;
      if (bb.length === 4 && r.length === 4) {
        const xs: number[] = [], ys: number[] = [];
        for (const [px, py] of [[bb[0], bb[1]], [bb[2], bb[1]], [bb[0], bb[3]], [bb[2], bb[3]]]) { xs.push(px * fm[0] + py * fm[2] + fm[4]); ys.push(px * fm[1] + py * fm[3] + fm[5]); }
        const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys), rw = Math.abs(r[2] - r[0]), rh = Math.abs(r[3] - r[1]);
        const sx = w ? rw / w : 1, sy = h ? rh / h : 1;
        at = mul(fm, [sx, 0, 0, sy, Math.min(r[0], r[2]) - Math.min(...xs) * sx, Math.min(r[1], r[3]) - Math.min(...ys) * sy]);
      }
      try {
        const c = decodeCapped(x, MOST); if (c.cut) out.cut = true;
        walk(tokens(new TextDecoder('latin1').decode(c.bytes)), dict(x.dict.get(PDFName.of('Resources'))) ?? formRes ?? res, { m: at, lw: 1, tr: 0, font: '', fill: 'gray', line: 'gray' }, i + 1, 1);
      } catch { out.cut = true; }
    }
    const grp = dict(p.node.get(PDFName.of('Group'))); if (grp?.get(PDFName.of('S'))?.toString() === '/Transparency') out.transparent.add(i + 1);
  }
  return out;
}

/* the 14 fonts every reader has (Arial and Times New Roman are not among them: a PC without them shows a stand-in) */
const STANDARD = /^(Helvetica|Times|Courier|Symbol|ZapfDingbats)(,|-|$)/i;

/* what the pages draw is the same for every profile: worked out once a file */
const drawnCache = new WeakMap<Uint8Array, Promise<{ doc: PDFDocument; drawn: Drawn | null }>>();

/** The checks for a profile, worst first. */
export async function preflight(bytes: Uint8Array, profile: Profile): Promise<{ checks: Check[]; pages: number; fonts: string[] }> {
  let got = drawnCache.get(bytes);
  if (!got) {
    got = (async () => {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true, throwOnInvalidObject: false });
      /* an encrypted file's pages cannot be read here: nothing is said about them rather than "fine" */
      return { doc, drawn: doc.isEncrypted ? null : await drawnOf(doc) };
    })();
    drawnCache.set(bytes, got);
  }
  const { doc, drawn } = await got, fonts = await fontsOf(bytes);
  const ctx = doc.context, cat = doc.catalog, n = doc.getPageCount();
  const checks: Check[] = [];
  const add = (id: string, level: Level, pages: number[] = [], extra: Partial<Check> = {}) => checks.push({ id, level, pages: [...new Set(pages)].sort((a, b) => a - b), ...extra });

  /* what the objects hold, read as the file's own objects (packed in object streams too), not its raw bytes */
  let js = false, lzw = false, files = false;
  /* (a link's action is mostly written inside the link: dictionaries in others are looked at too) */
  const scripted = (o: unknown, depth = 0): boolean => depth < 60 && (o instanceof PDFDict ? o.get(PDFName.of('S'))?.toString() === '/JavaScript' || o.has(PDFName.of('JS')) || o.values().some(v => scripted(v, depth + 1)) : o instanceof PDFArray && o.asArray().some(v => scripted(v, depth + 1)));
  for (const [, o] of ctx.enumerateIndirectObjects()) {
    js ||= scripted(o instanceof PDFStream ? o.dict : o);
    const d = o instanceof PDFDict ? o : o instanceof PDFStream ? o.dict : null;
    if (!d) continue;
    if (d.lookup(PDFName.of('EF')) instanceof PDFDict || d.get(PDFName.of('Subtype'))?.toString() === '/FileAttachment') files = true;
    const f = d.lookup(PDFName.of('Filter')); if (f && /LZWDecode/.test(f.toString())) lzw = true;
  }
  if (dict(cat, 'Names', 'JavaScript')) js = true;
  /* an XFA form's scripts are in its XML */
  const xfa = !!dict(cat, 'AcroForm', 'XFA');
  if (xfa && !js && !doc.isEncrypted) { try { js = [...xfaParts(doc).values()].some(x => /<(?:[\w.-]+:)?script\b/i.test(x)); } catch { /* (one that cannot be read may hold scripts: not passed as having none) */ js = true; } }
  const meta = cat.lookup(PDFName.of('Metadata'));
  let xmp = '';
  if (meta instanceof PDFRawStream) { try { xmp = new TextDecoder().decode(decodeCapped(meta, 32 << 20).bytes); } catch { /* not readable */ } }

  /* fonts: not in the file, the standard 14 apart except for archiving; a font that only draws invisible text (the
     text layer over a scan) needs no file */
  const missing = [...fonts].filter(([name, f]) => !f.embedded && (!drawn || drawn.shownFonts.has(name)) && (profile === 'archive' || !(f.standard || STANDARD.test(name)))).map(([name]) => name);
  add('fonts', missing.length ? (profile === 'screen' ? 'warn' : 'fail') : 'ok', [], { n: missing.length });
  if (!drawn) add('unread', 'warn');
  else if (drawn.cut) add('partly', 'info');
  /* pictures as placed */
  if (drawn && profile !== 'archive') {
    const low = drawn.lowRes.filter(r => (profile === 'print' ? r.dpi < 200 : r.dpi < 96));
    const worst = Math.min(...low.map(r => r.dpi));
    add(profile === 'print' ? 'lowres' : 'lowscreen', !low.length ? 'ok' : profile === 'print' && worst < 120 ? 'fail' : 'warn', low.map(r => r.page), { n: low.length, worst: low.length ? worst : undefined });
    if (profile === 'screen' && drawn.highRes.length) add('highres', 'info', drawn.highRes.map(r => r.page), { n: drawn.highRes.length });
  }
  /* colour */
  const intents = cat.lookup(PDFName.of('OutputIntents'));
  /* (an empty list, or an entry that names neither a profile nor a printing condition, says nothing of the colours) */
  const intent = intents instanceof PDFArray && intents.asArray().map(o => ctx.lookup(o)).some(o => o instanceof PDFDict && (o.lookup(PDFName.of('DestOutputProfile')) instanceof PDFStream || !!o.lookup(PDFName.of('OutputConditionIdentifier'))));
  if (profile === 'print') {
    if (drawn) {
      add('rgb', drawn.rgb.size ? 'warn' : 'ok', [...drawn.rgb]);
      if (drawn.spot.size) add('spot', 'info', [...drawn.spot]);
      add('thin', drawn.thin.size ? 'warn' : 'ok', [...drawn.thin]);
      if (drawn.transparent.size) add('transparency', 'info', [...drawn.transparent]);
    }
    /* (a box of no size, or one that is not four numbers, is none) */
    const trimmed = (p: PDFPage) => { const b = p.node.lookup(PDFName.of('TrimBox')), v = b instanceof PDFArray && b.size() === 4 ? b.asArray().map(o => { const x = ctx.lookup(o); return x instanceof PDFNumber ? x.asNumber() : NaN; }) : []; return Math.abs(v[2] - v[0]) > 0 && Math.abs(v[3] - v[1]) > 0; };
    const pages = doc.getPages(), noTrim = pages.map((p, i) => (trimmed(p) ? 0 : i + 1)).filter(Boolean);
    add('trim', noTrim.length ? 'info' : 'ok', noTrim.length === n ? [] : noTrim);
    /* cut to size, with nothing past the cut: colour up to the edge can leave a white line */
    const noBleed = pages.map((p, i) => (trimmed(p) && !p.node.get(PDFName.of('BleedBox')) ? i + 1 : 0)).filter(Boolean);
    if (noBleed.length) add('bleed', 'info', noBleed.length === n ? [] : noBleed);
    /* sizes: a landscape page of the same paper is the same size; the pages unlike most are named */
    /* (the size a page shows and prints at is its crop box, in its user units) */
    /* (a damaged page with no readable box has a size of its own, '?', rather than stopping the whole check) */
    const sizes = pages.map(p => { try { const z = visibleBox(p), u = userUnit(p); return [Math.round(z.width * u), Math.round(z.height * u)].sort((a, b) => a - b).join('x'); } catch { return '?'; } });
    const size = (i: number) => sizes[i];
    const count = new Map<string, number>(); pages.forEach((_, i) => count.set(size(i), (count.get(size(i)) ?? 0) + 1));
    if (count.size > 1) { const main = [...count].sort((a, b) => b[1] - a[1])[0][0]; add('sizes', 'warn', pages.map((_, i) => (size(i) === main ? 0 : i + 1)).filter(Boolean), { n: count.size }); }
  }
  if (profile === 'archive') {
    const device = !drawn || drawn.rgb.size || drawn.cmyk.size || drawn.gray.size || drawn.spot.size;
    add('intent', intent ? 'ok' : device ? 'fail' : 'warn');
    add('pdfaid', /pdfaid:part\s*(?:=\s*["']|>)\s*[1-4]\s*["'<]/.test(xmp.replace(/<!--[\s\S]*?-->/g, '')) ? 'ok' : 'warn');
    add('lzw', lzw ? 'fail' : 'ok');
    if (xfa) add('xfa', 'fail');
    if (files || dict(cat, 'Names', 'EmbeddedFiles')) add('attachments', 'warn');
  }
  /* for every use: encryption, scripts, comments that may not show */
  if (ctx.trailerInfo.Encrypt) add('encrypted', profile === 'archive' ? 'fail' : 'warn');
  if (js) add('scripts', profile === 'screen' ? 'info' : 'fail');
  const noLook: number[] = [];
  doc.getPages().forEach((p, i) => {
    const an = p.node.lookup(PDFName.of('Annots'));
    if (!(an instanceof PDFArray)) return;
    for (const a of an.asArray()) {
      const d = ctx.lookup(a);
      if (!(d instanceof PDFDict) || /^\/(Link|Popup)$/.test(d.get(PDFName.of('Subtype'))?.toString() ?? '') || d.get(PDFName.of('AP'))) continue;
      /* (one that never shows, hidden or of no size, needs no look) */
      const flags = d.lookup(PDFName.of('F')), r = d.lookup(PDFName.of('Rect'));
      const f = flags instanceof PDFNumber ? flags.asNumber() : 0, rect = r instanceof PDFArray ? r.asArray().map(x => (x instanceof PDFNumber ? x.asNumber() : 0)) : [0, 0, 0, 0];
      if (f & 2 || f & 32 || Math.abs(rect[2] - rect[0]) < 1 || Math.abs(rect[3] - rect[1]) < 1) continue;
      noLook.push(i + 1);
    }
  });
  if (noLook.length && profile !== 'screen') add('appearance', profile === 'archive' ? 'fail' : 'warn', noLook);
  const order: Record<Level, number> = { fail: 0, warn: 1, info: 2, ok: 3 };
  checks.sort((a, b) => order[a.level] - order[b.level]);
  return { checks, pages: n, fonts: missing };

  function dict(d: PDFDict, ...path: string[]): PDFObject | undefined {
    let o: PDFObject | undefined = d;
    for (const k of path) { const v: PDFObject | undefined = o instanceof PDFDict ? o.lookup(PDFName.of(k)) : undefined; if (!v) return undefined; o = v; }
    return o;
  }
}
