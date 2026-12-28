// A Word 97-2003 document (.doc) as a .docx: its text with its styles and look, lists, tables, links and other fields,
// foot and end notes, headers and footers, tracked changes, page size and pictures standing in the text. Read from the
// file's own tables as Microsoft describes them ([MS-DOC]). Each property is written as the one of today's format that
// says the same, so styles stay styles. What is not carried over (text boxes, drawings, comments) is said.
import { zipSync, strToU8 } from 'fflate';
import { rootStreams } from '../tools/convert/office-doc';
import { Locked, type Old } from './old-locked';
import { bareWmf, blipFile, imageDefault } from './metafile';

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ICO = ['auto', '000000', '0000FF', '00FFFF', '00FF00', 'FF00FF', 'FF0000', 'FFFF00', 'FFFFFF', '000080', '008080', '008000', '800080', '800000', '808000', '808080', 'C0C0C0'];
const MARK = ['none', 'black', 'blue', 'cyan', 'green', 'magenta', 'red', 'yellow', 'white', 'darkBlue', 'darkCyan', 'darkGreen', 'darkMagenta', 'darkRed', 'darkYellow', 'darkGray', 'lightGray'];
const UL = ['none', 'single', 'words', 'double', 'dotted', '', 'thick', 'dash', '', 'dotDash', 'dotDotDash', 'wave'], JC = ['left', 'center', 'right', 'both', 'distribute'];
const NFC: Record<number, string> = { 0: 'decimal', 1: 'upperRoman', 2: 'lowerRoman', 3: 'upperLetter', 4: 'lowerLetter', 5: 'ordinal', 6: 'cardinalText', 7: 'ordinalText', 22: 'decimalZero', 23: 'bullet', 255: 'none' };
const NAMES: Record<number, string> = { 0: 'Normal', 1: 'heading 1', 2: 'heading 2', 3: 'heading 3', 4: 'heading 4', 5: 'heading 5', 6: 'heading 6', 7: 'heading 7', 8: 'heading 8', 9: 'heading 9', 62: 'Title', 74: 'Subtitle' };

const NONE = new Uint8Array(0);
/** A single property a quick save kept in the piece's own two bytes: its short number, then its value. */
const SHORT: Record<number, number> = { 0x05: 0x2403, 0x07: 0x2405, 0x08: 0x2406, 0x09: 0x2407, 0x0c: 0x260a, 0x18: 0x2416, 0x19: 0x2417, 0x25: 0x2431, 0x41: 0x0800, 0x42: 0x0801, 0x55: 0x0835, 0x56: 0x0836, 0x57: 0x0837, 0x58: 0x0838, 0x59: 0x0839, 0x5a: 0x083a, 0x5b: 0x083b, 0x5c: 0x083c, 0x5e: 0x2a3e, 0x62: 0x2a42, 0x68: 0x2a48, 0x73: 0x2a53 };
const ONE = (prm: number) => { const id = SHORT[(prm >> 1) & 127]; return id ? new Uint8Array([id & 255, id >> 8, prm >> 8]) : NONE; };
const both = (a: Uint8Array, b: Uint8Array) => { if (!b.length) return a; const x = new Uint8Array(a.length + b.length); x.set(a); x.set(b, a.length); return x; };
type Sprm = [number, number, DataView];
/** A list of properties, taken apart: which, its first value, and all of it. */
function sprms(b: Uint8Array): Sprm[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out: Sprm[] = [];
  for (let o = 0; o + 2 < b.length;) {
    const id = v.getUint16(o, true), k = id >> 13; o += 2; let n = [1, 1, 2, 4, 2, 2, 0, 3][k];
    if (k === 6) { if (id === 0xd608) { n = v.getUint16(o, true) - 1; o += 2; } else if (id === 0xc615 && b[o] === 255) { const d = b[o + 1], a = b[o + 2 + d * 4]; n = 2 + d * 4 + a * 3; o += 1; } else n = b[o++]; }
    if (n < 0 || o + n > b.length) break; const d = new DataView(b.buffer, b.byteOffset + o, n); o += n;
    out.push([id, n === 1 ? d.getUint8(0) : n === 2 ? d.getUint16(0, true) : n >= 4 ? d.getUint32(0, true) : 0, d]);
  }
  return out;
}
interface Row { from: number; head: string; cells: { from: number; to: number; look: string; xml: string }[] }
const short = (n: number) => (n << 16) >> 16;

export function readDoc(bytes: Uint8Array): Old {
  const st = rootStreams(bytes, ['WordDocument', '0Table', '1Table', 'Data']), w = st.get('WordDocument'); if (!w || w.length < 0x200) throw new Error('it holds no document');
  const v = new DataView(w.buffer, w.byteOffset, w.byteLength); if (v.getUint16(0, true) !== 0xa5ec || v.getUint16(2, true) < 0xc1) throw new Error('it was saved by Word 95 or older');
  const flags = v.getUint16(0x0a, true); if (flags & 0x100) throw new Locked();
  const T = st.get(flags & 0x200 ? '1Table' : '0Table'); if (!T) throw new RangeError(); const tv = new DataView(T.buffer, T.byteOffset, T.byteLength), data = st.get('Data') ?? new Uint8Array(0), left = new Set<string>();
  const part = (i: number): Uint8Array => { const o = 0x9a + i * 8, fc = v.getUint32(o, true), n = v.getUint32(o + 4, true); return n && fc + n <= T.length ? T.subarray(fc, fc + n) : new Uint8Array(0); }, view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength), wide = (b: Uint8Array) => new TextDecoder('utf-16le', { ignoreBOM: true }).decode(b);
  const [ccpText, ccpFtn, ccpHdd, ccpMcr, ccpAtn, ccpTxbx] = [0x4c, 0x50, 0x54, 0x58, 0x5c, 0x64].map(o => v.getUint32(o, true));

  // ---- the text, piece by piece, and where in the file each letter stands
  const clx = part(33), cv = view(clx); const prc: Uint8Array[] = []; let o = 0; while (o < clx.length && clx[o] === 1) { const n = cv.getUint16(o + 1, true); prc.push(clx.slice(o + 3, o + 3 + n)); o += 3 + n; } if (clx[o] !== 2) throw new RangeError();
  const np = (cv.getUint32(o + 1, true) - 4) / 12, pcs = o + 5, all: string[] = [], pieces: { cp: number; end: number; fc: number; w: number; /** what a quick save changed in its look */ more: Uint8Array }[] = [];
  /* (the pieces say each letter once: more of them than the file has room for is no document) */
  if (np > 0 && cv.getUint32(pcs + Math.floor(np) * 4, true) > w.length) throw new RangeError();
  for (let i = 0; i < np; i++) { const cp = cv.getUint32(pcs + i * 4, true), end = cv.getUint32(pcs + i * 4 + 4, true), f = cv.getUint32(pcs + (np + 1) * 4 + i * 8 + 2, true), small = !!(f & 0x40000000), fc = small ? (f & 0x3fffffff) >> 1 : f & 0x3fffffff, n = end - cp; if (n < 0 || fc + n * (small ? 1 : 2) > w.length) throw new RangeError(); const prm = cv.getUint16(pcs + (np + 1) * 4 + i * 8 + 6, true); pieces.push({ cp, end, fc, w: small ? 1 : 2, more: prm & 1 ? prc[prm >> 1] ?? NONE : prm ? ONE(prm) : NONE }); all.push(small ? new TextDecoder('windows-1252').decode(w.subarray(fc, fc + n)) : wide(w.subarray(fc, fc + n * 2))); }
  const text = all.join('');
  /* the runs of letters with one look, and the paragraphs, by where they stand in the file; then by letter */
  const runs = (i: number, para: boolean) => {
    const p = part(i), pv = view(p), n = Math.max(0, (p.length - 4) / 8), out: { a: number; z: number; b: Uint8Array; style: number }[] = [], seen = new Set<number>();
    for (let k = 0; k < n; k++) { const at: number = (pv.getUint32((n + 1) * 4 + k * 4, true) & 0x3fffff) * 512; if (at + 512 > w.length || seen.has(at)) continue; seen.add(at); const c: number = w[at + 511];
      for (let j = 0; j < c; j++) { const a = v.getUint32(at + j * 4, true), z = v.getUint32(at + j * 4 + 4, true), r = at + (c + 1) * 4 + j * (para ? 13 : 1), q = at + w[r] * 2; let b = new Uint8Array(0), style = 0; if (w[r]) { if (!para) b = w.slice(q + 1, q + 1 + w[q]); else { const n0 = w[q], s = n0 ? q + 1 : q + 2, len = n0 ? n0 * 2 - 1 : w[q + 1] * 2; style = v.getUint16(s, true); b = w.slice(s + 2, s + len); } } out.push({ a, z, b, style }); } }
    return out.sort((x, y) => x.a - y.a);
  };
  const chp = runs(12, false), pap = runs(13, true);
  const pieceOf = (cp: number) => { let a = 0, z = pieces.length - 1; while (a < z) { const m = (a + z + 1) >> 1; if (pieces[m].cp <= cp) a = m; else z = m - 1; } return pieces[a]; }, fcOf = (cp: number) => { const p = pieceOf(cp); return p.fc + (cp - p.cp) * p.w; };
  const inRun = <X extends { a: number; z: number }>(l: X[], fc: number): X | undefined => { let a = 0, z = l.length - 1; while (a < z) { const m = (a + z + 1) >> 1; if (l[m].a <= fc) a = m; else z = m - 1; } const r = l[a]; return r && fc >= r.a && fc < r.z ? r : undefined; };

  // ---- fonts, styles, lists
  const ff = part(15), fonts: string[] = []; if (ff.length > 4) { let q = 4; const fv = view(ff); for (let n = fv.getUint16(0, true); n > 0 && q < ff.length; n--) { const len = ff[q], b = ff.subarray(q + 1 + 39, q + 1 + len); fonts.push(wide(b.subarray(0, b.length & ~1)).split('\0')[0]); q += len + 1; } }
  const colour = (n: number) => ((n >>> 24) & 0xff ? 'auto' : [n & 255, (n >> 8) & 255, (n >> 16) & 255].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase());
  /** Which of these each style has on, by its number: a text may say "as its style" or "not as its style". */
  const styleOn = new Map<number, Set<string>>();
  const rPr = (b: Uint8Array, style = -1): { xml: string; on: Set<string>; sym?: [number, number]; ins?: boolean; del?: boolean; spec?: boolean; pic?: number; when?: number; who?: number; /** who took it out, and when */ when2?: number; who2?: number; data?: boolean } => {
    const g = new Map<string, string>(), base = styleOn.get(style), out: ReturnType<typeof rPr> = { xml: '', on: new Set(base) }, tog = (k: string, n: number) => { if (n === 0x80) { g.delete(k); if (base?.has(k)) out.on.add(k); else out.on.delete(k); return; } const on = n === 0x81 ? !base?.has(k) : !!n; g.set(k, `<w:${k}${on ? '' : ' w:val="0"'}/>`); if (on) out.on.add(k); else out.on.delete(k); }; let f = '', f2 = '', sty = '';
    for (const [id, n, d] of sprms(b)) switch (id) {
      case 0x0800: out.del = !!n; break; case 0x0801: out.ins = !!n; break; case 0x4804: case 0x4863: if (id === 0x4863) out.who2 = n; else out.who = n; break; case 0x6805: out.when = n; break; case 0x6864: out.when2 = n; break;
      case 0x0835: tog('b', n); break; case 0x0836: tog('i', n); break; case 0x0837: tog('strike', n); break; case 0x2a53: tog('dstrike', n); break; case 0x083a: tog('smallCaps', n); break; case 0x083b: tog('caps', n); break; case 0x083c: tog('vanish', n); break; case 0x0838: tog('outline', n); break; case 0x0839: tog('shadow', n); break;
      case 0x2a3e: g.set('u', `<w:u w:val="${UL[n] || 'single'}"/>`); break; case 0x2a42: g.set('color', `<w:color w:val="${ICO[n] ?? 'auto'}"/>`); break; case 0x6870: g.set('color', `<w:color w:val="${colour(n)}"/>`); break;
      case 0x4a43: g.set('sz', `<w:sz w:val="${n}"/>`); break; case 0x2a48: g.set('vertAlign', `<w:vertAlign w:val="${['baseline', 'superscript', 'subscript'][n] ?? 'baseline'}"/>`); break; case 0x4845: if (short(n)) g.set('position', `<w:position w:val="${short(n)}"/>`); break; case 0x8840: if (short(n)) g.set('spacing', `<w:spacing w:val="${short(n)}"/>`); break;
      case 0x2a0c: g.set('highlight', `<w:highlight w:val="${MARK[n] ?? 'none'}"/>`); break; case 0x4a4f: f = fonts[n] ?? ''; break; case 0x4a50: f2 = fonts[n] ?? ''; break; case 0x4a30: sty = n === 10 ? '' : `<w:rStyle w:val="S${n}"/>`; break; case 0xca71: if (d.byteLength >= 10 && !(d.getUint32(4, true) >>> 24)) g.set('shd', `<w:shd w:val="clear" w:color="auto" w:fill="${colour(d.getUint32(4, true))}"/>`); break;
      case 0x0855: out.spec = !!n; break; case 0x6a09: out.sym = [n & 0xffff, n >>> 16]; break; case 0x6a03: out.pic = n; break; case 0x0806: out.data = !!n; break;
      default: break;
    }
    const at = ['b', 'i', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'vanish', 'color', 'spacing', 'position', 'sz', 'highlight', 'u', 'shd', 'vertAlign'];
    out.xml = `${sty}${f || f2 ? `<w:rFonts${f ? ` w:ascii="${esc(f)}" w:hAnsi="${esc(f)}" w:cs="${esc(f)}"` : ''}${f2 ? ` w:eastAsia="${esc(f2)}"` : ''}/>` : ''}${at.map(k => g.get(k) ?? '').join('')}`; return out;
  };
  interface Par { xml: string; style: number; table: boolean; end: boolean; deep: number; row: Uint8Array | null; inner: boolean; innerEnd: boolean }
  const pPr = (style: number, b: Uint8Array, own = true): Par => {
    const out: Par = { xml: '', style, table: false, end: false, deep: 0, row: null, inner: false, innerEnd: false }, g = new Map<string, string>(), ind = new Map<string, number>(), sp = new Map<string, string>(); let ilvl = 0, ilfo = -1; const on = (k: string, n: number) => g.set(k, `<w:${k}${n ? '' : ' w:val="0"'}/>`);
    for (const [id, n, d] of sprms(b)) switch (id) {
      case 0x4600: style = out.style = n; break; case 0x2416: out.table = !!n; break; case 0x2417: out.end = !!n; break; case 0x6649: out.deep = n; if (n) out.table = true; break; case 0x244b: out.inner = !!n; break; case 0x244c: out.innerEnd = !!n; break; case 0xd608: out.row = b; break;
      case 0x2403: if (!g.has('jc')) g.set('jc', `<w:jc w:val="${JC[n] ?? 'left'}"/>`); break; case 0x2461: g.set('jc', `<w:jc w:val="${JC[n] ?? 'left'}"/>`); break; case 0x2405: on('keepLines', n); break; case 0x2406: on('keepNext', n); break; case 0x2407: on('pageBreakBefore', n); break; case 0x2431: on('widowControl', n); break; case 0x2441: on('bidi', n); break; case 0x246d: on('contextualSpacing', n); break;
      case 0x840f: case 0x845e: ind.set('left', short(n)); break; case 0x840e: case 0x845d: ind.set('right', short(n)); break; case 0x8411: case 0x8460: ind.set('first', short(n)); break;
      case 0x6412: { const l = d.getInt16(0, true), m = d.getInt16(2, true); sp.set('line', `w:line="${Math.abs(l)}" w:lineRule="${m ? 'auto' : l < 0 ? 'exact' : 'atLeast'}"`); break; } case 0xa413: sp.set('before', `w:before="${n}"`); break; case 0xa414: sp.set('after', `w:after="${n}"`); break; case 0x245b: sp.set('ba', `w:beforeAutospacing="${n}"`); break; case 0x245c: sp.set('aa', `w:afterAutospacing="${n}"`); break;
      case 0x260a: ilvl = n; break; case 0x460b: ilfo = short(n); break; case 0x2640: if (n < 9) g.set('outlineLvl', `<w:outlineLvl w:val="${n}"/>`); break;
      case 0xc64d: if (d.byteLength >= 10 && !(d.getUint32(4, true) >>> 24)) g.set('shd', `<w:shd w:val="clear" w:color="auto" w:fill="${colour(d.getUint32(4, true))}"/>`); break;
      case 0xc60d: case 0xc615: { try { let q = 0; const tabs: string[] = [], del = d.getUint8(q++); for (let i = 0; i < del; i++) tabs.push(`<w:tab w:val="clear" w:pos="${d.getInt16(q + i * 2, true)}"/>`); q += del * (id === 0xc615 ? 4 : 2); const add = d.getUint8(q++); for (let i = 0; i < add; i++) { const t = d.getUint8(q + add * 2 + i); tabs.push(`<w:tab w:val="${['left', 'center', 'right', 'decimal', 'bar'][t & 7] ?? 'left'}"${['', ' w:leader="dot"', ' w:leader="hyphen"', ' w:leader="underscore"'][(t >> 3) & 7] ?? ''} w:pos="${d.getInt16(q + i * 2, true)}"/>`); } if (tabs.length) g.set('tabs', `<w:tabs>${tabs.join('')}</w:tabs>`); } catch { /* cut off */ } break; }
      case 0x6424: case 0x6425: case 0x6426: case 0x6427: case 0xc64e: case 0xc64f: case 0xc650: case 0xc651: { const s = ['top', 'left', 'bottom', 'right'][(id & 0xff) - ((id & 0xff) >= 0x4e ? 0x4e : 0x24)], old = d.byteLength === 4, type = d.getUint8(old ? 1 : 5), size = d.getUint8(old ? 0 : 4); if (type && type !== 255) g.set(`b${s}`, `<w:${s} w:val="${type === 3 ? 'double' : type === 6 ? 'dotted' : type === 7 ? 'dashed' : 'single'}" w:sz="${size}" w:space="${d.getUint8(old ? 3 : 6) & 31}" w:color="${old ? ICO[d.getUint8(2)] ?? 'auto' : colour(d.getUint32(0, true))}"/>`); break; }
      default: break;
    }
    const f = ind.get('first'), bd = ['top', 'left', 'bottom', 'right'].map(s => g.get(`b${s}`) ?? '').join('');
    out.xml = `${own && style && style !== 0xfff ? `<w:pStyle w:val="S${style}"/>` : ''}${g.get('keepNext') ?? ''}${g.get('keepLines') ?? ''}${g.get('pageBreakBefore') ?? ''}${g.get('widowControl') ?? ''}${ilfo > 0 && ilfo < 2047 ? `<w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${ilfo}"/></w:numPr>` : ilfo === 0 ? '<w:numPr><w:numId w:val="0"/></w:numPr>' : ''}${bd ? `<w:pBdr>${bd}</w:pBdr>` : ''}${g.get('shd') ?? ''}${g.get('tabs') ?? ''}${g.get('bidi') ?? ''}${sp.size ? `<w:spacing ${[...sp.values()].join(' ')}/>` : ''}${ind.size ? `<w:ind${ind.has('left') ? ` w:left="${ind.get('left')}"` : ''}${ind.has('right') ? ` w:right="${ind.get('right')}"` : ''}${f === undefined ? '' : f < 0 ? ` w:hanging="${-f}"` : ` w:firstLine="${f}"`}/>` : ''}${g.get('contextualSpacing') ?? ''}${g.get('jc') ?? ''}${g.get('outlineLvl') ?? ''}`;
    return out;
  };
  const sh = part(1), sv = view(sh), styles: string[] = [];
  if (sh.length > 20) try {
    const head = sv.getUint16(0, true), n = sv.getUint16(2, true), base = sv.getUint16(4, true); let q = 2 + head;
    if (head >= 18) { const f = fonts[sv.getUint16(14, true)]; if (f) styles.push(`<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${esc(f)}" w:hAnsi="${esc(f)}" w:cs="${esc(f)}"/><w:sz w:val="20"/></w:rPr></w:rPrDefault></w:docDefaults>`); }
    for (let i = 0; i < n && q + 2 <= sh.length; i++) {
      const len = sv.getUint16(q, true), at = q + 2; q = at + len; if (!len) continue;
      const sti = sv.getUint16(at, true) & 0xfff, two = sv.getUint16(at + 2, true), kind = two & 15, from = two >> 4, three = sv.getUint16(at + 4, true), ups = three & 15, next = three >> 4; let k = at + base; const nl = sv.getUint16(k, true), name = wide(sh.subarray(k + 2, k + 2 + nl * 2)).split(',')[0]; k += 2 + nl * 2 + 2; if ((k - at) & 1) k++;
      const upx: Uint8Array[] = []; for (let u = 0; u < ups && k + 2 <= q; u++) { const m = sv.getUint16(k, true); upx.push(sh.subarray(k + 2, k + 2 + m)); k += 2 + m; if ((k - at) & 1) k++; }
      if (kind !== 1 && kind !== 2) continue; const pp = kind === 1 && upx[0]?.length >= 2 ? pPr(i, upx[0].slice(2), false).xml : '', rr = upx[kind === 1 ? 1 : 0] ? rPr(upx[kind === 1 ? 1 : 0].slice(), from) : undefined, rp = rr?.xml ?? ''; styleOn.set(i, rr?.on ?? styleOn.get(from) ?? new Set());
      styles.push(`<w:style w:type="${kind === 1 ? 'paragraph' : 'character'}"${sti === 0 && kind === 1 ? ' w:default="1"' : ''} w:styleId="S${i}"><w:name w:val="${esc(NAMES[sti] ?? name)}"/>${from !== 0xfff && from !== i ? `<w:basedOn w:val="S${from}"/>` : ''}${kind === 1 && next !== i && next !== 0xfff ? `<w:next w:val="S${next}"/>` : ''}${pp ? `<w:pPr>${pp}</w:pPr>` : ''}${rp ? `<w:rPr>${rp}</w:rPr>` : ''}</w:style>`);
    }
  } catch { left.add('some styles (the file is damaged)'); }
  const nums: string[] = [], abst: string[] = [];
  try {
    const fcL = v.getUint32(0x9a + 73 * 8, true), nL = v.getUint32(0x9a + 73 * 8 + 4, true);
    if (nL) {
      const n = tv.getUint16(fcL, true), ids: number[] = []; let q = fcL + 2 + n * 28;
      for (let i = 0; i < n; i++) {
        const at = fcL + 2 + i * 28, one = T[at + 26] & 1; ids.push(tv.getInt32(at, true)); const l: string[] = [];
        for (let k = 0; k < (one ? 1 : 9); k++) { const start = tv.getUint32(q, true), nfc = T[q + 4], jc = T[q + 5] & 3, follow = T[q + 15], c = T[q + 24], p = T[q + 25]; q += 28; const pp = pPr(0, T.slice(q, q + p), false).xml, rp = rPr(T.slice(q + p, q + p + c)).xml; q += p + c; const m = tv.getUint16(q, true), s = [...wide(T.subarray(q + 2, q + 2 + m * 2))].map(x => (x.charCodeAt(0) < 9 ? `%${x.charCodeAt(0) + 1}` : x)).join(''); q += 2 + m * 2;
          l.push(`<w:lvl w:ilvl="${k}"><w:start w:val="${start}"/><w:numFmt w:val="${NFC[nfc] ?? 'decimal'}"/>${follow ? `<w:suff w:val="${follow === 1 ? 'space' : 'nothing'}"/>` : ''}<w:lvlText w:val="${esc(s)}"/><w:lvlJc w:val="${JC[jc] ?? 'left'}"/>${pp ? `<w:pPr>${pp}</w:pPr>` : ''}${rp ? `<w:rPr>${rp}</w:rPr>` : ''}</w:lvl>`); }
        abst.push(`<w:abstractNum w:abstractNumId="${i}"><w:multiLevelType w:val="${one ? 'singleLevel' : 'multilevel'}"/>${l.join('')}</w:abstractNum>`);
      }
      const lf = part(74), lv = view(lf), k = lf.length > 4 ? lv.getUint32(0, true) : 0; let at = v.getUint32(0x9a + 74 * 8, true) + 4 + k * 16;
      for (let i = 0; i < k && 4 + i * 16 + 16 <= lf.length; i++) { at += 4; const x = ids.indexOf(lv.getInt32(4 + i * 16, true)); let over = '';
        /* (a list that starts again: the levels it counts anew stand after the table) */
        for (let c = lf[4 + i * 16 + 12]; c > 0 && at >= 0; c--) { if (at + 8 > T.length) { at = -1; break; } const start = tv.getInt32(at, true), f = tv.getUint32(at + 4, true); at += 8; if (f & 0x20) { if (at + 28 > T.length) { at = -1; break; } at += 28 + T[at + 24] + T[at + 25]; at += 2 + tv.getUint16(at, true) * 2; } if (f & 0x10 && (f & 15) < 9 && start >= 0 && start < 32768) over += `<w:lvlOverride w:ilvl="${f & 15}"><w:startOverride w:val="${start}"/></w:lvlOverride>`; }
        if (x >= 0) nums.push(`<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${x}"/>${over}</w:num>`); }
    }
  } catch { left.add('some numbered lists (the file is damaged)'); }

  // ---- the body: paragraphs, rows, fields, notes, pictures
  const files: Record<string, Uint8Array> = {}, rels: string[] = [], R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', rel = (type: string, to: string, out = false) => { rels.push(`<Relationship Id="rId${rels.length + 1}" Type="${R}/${type}" Target="${esc(to)}"${out ? ' TargetMode="External"' : ''}/>`); return `rId${rels.length}`; }, kinds = new Set<string>(); let pics = 0;
  const authors: string[] = []; { const a = part(51), av = view(a); if (a.length > 6) { let q = 6; for (let n = av.getUint16(2, true); n > 0 && q + 2 <= a.length; n--) { const m = av.getUint16(q, true); authors.push(wide(a.subarray(q + 2, q + 2 + m * 2))); q += 2 + m * 2; } } }
  const when = (n: number) => { const d = [((n >>> 20) & 511) + 1900, (n >>> 16) & 15, (n >>> 11) & 31, (n >>> 6) & 31, n & 63]; return d[1] && d[2] ? ` w:date="${d[0]}-${d.slice(1, 3).map(x => String(x).padStart(2, '0')).join('-')}T${d.slice(3).map(x => String(x).padStart(2, '0')).join(':')}:00Z"` : ''; };
  /** Who made a tracked change, and when. */
  const mark = (C: ReturnType<typeof rPr>, t: 'ins' | 'del') => { const who = t === 'del' ? C.who2 ?? C.who : C.who, at = t === 'del' ? C.when2 ?? C.when : C.when; return ` w:id="${++rev}" w:author="${esc(authors[who ?? 0] ?? '')}"${at ? when(at) : ''}`; };
  const picture = (at: number): string => {
    const pv = view(data); if (at + 68 > data.length) return ''; const size = pv.getUint32(at, true), hd = pv.getUint16(at + 4, true), mm = pv.getInt16(at + 6, true), dx = pv.getInt16(at + 28, true) * (pv.getUint16(at + 32, true) || 1000) / 1000, dy = pv.getInt16(at + 30, true) * (pv.getUint16(at + 34, true) || 1000) / 1000, end = Math.min(data.length, at + size);
    let q = at + hd; if (mm === 0x66) q += 1 + data[q];
    /* (a drawing from before Word 97 stands there bare) */ const bare = mm > 0 && mm <= 8 ? bareWmf(data.slice(q, end), dx / 15) : null;
    let got: { b: Uint8Array; ext: string } | null = bare ? { b: bare, ext: 'wmf' } : null; const walk = (a: number, z: number, deep: number) => { for (let k = a; k + 8 <= z && !got;) { const vi = pv.getUint16(k, true), type = pv.getUint16(k + 2, true), n = pv.getUint32(k + 4, true), e = k + 8 + n; if (e > z) return; if (type >= 0xf01a && type <= 0xf02a) { got = blipFile(type, vi >> 4, data.subarray(k + 8, e)); if (!got) return; } else if (type === 0xf007 && n > 36) walk(k + 8 + 36 + data[k + 8 + 33], e, deep + 1); else if ((vi & 15) === 15 && deep < 9) walk(k + 8, e, deep + 1); k = e; } }; if (mm === 0x64 || mm === 0x66) walk(q, end, 0);
    const g = got as { b: Uint8Array; ext: string } | null; if (!g) { left.add('pictures of a kind that is not read'); return ''; } const n = ++pics, name = `media/image${n}.${g.ext}`; files[`word/${name}`] = g.b; kinds.add(g.ext); const id = rel('image', name), cx = Math.max(1, Math.round(dx * 635)), cy = Math.max(1, Math.round(dy * 635));
    return `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="Picture ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
  };
  /* where the notes stand in the text, and where each one's own words are */
  const marks = (i: number) => { const p = part(i), pv = view(p), n = p.length > 4 ? Math.floor((p.length - 4) / 6) : 0; return Array.from({ length: n }, (_, k) => pv.getUint32(k * 4, true)); }, ends = (i: number) => { const p = part(i), pv = view(p); return Array.from({ length: Math.floor(p.length / 4) }, (_, k) => pv.getUint32(k * 4, true)); };
  const ftn = new Map(marks(2).map((c, i) => [c, i + 1])), edn = new Map(marks(46).map((c, i) => [c, i + 1])); let rev = 0;

  const sectAt = new Map<number, string>(), heads: string[] = [];
  /** The text from `a` to `z` as paragraphs and tables. */
  const story = (a: number, z: number, main = false, own?: string): string => {
    /* (a damaged file may say that it goes on for billions of letters) */ z = Math.min(z, text.length);
    let out = '', row: { xml: string }[] = [], cell = '', rowsNow: Row[] = []; const field: { instr: string; link: boolean; sep: boolean }[] = []; 
    /* (its rows may have their cells at places of their own: the columns are all the places where one starts or ends) */
    const closeTable = () => { if (rowsNow.length) { const at: number[] = []; for (const x of rowsNow.flatMap(r => [r.from, ...r.cells.map(c => c.to)]).sort((p, q) => p - q)) if (!at.length || x - at[at.length - 1] > 14) at.push(x); const near = (x: number) => at.reduce((b, y, i) => (Math.abs(y - x) < Math.abs(at[b] - x) ? i : b), 0), n = at.length - 1; out += `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${at.slice(1).map((x, i) => `<w:gridCol w:w="${x - at[i]}"/>`).join('')}</w:tblGrid>${rowsNow.map(r => { let k = near(r.from); const lead = k ? `<w:gridBefore w:val="${k}"/>` : '', cells = r.cells.map(c => { const z = Math.max(k + 1, near(c.to)), span = z - k; k = z; return `<w:tc><w:tcPr><w:tcW w:w="${Math.max(20, c.to - c.from)}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${c.look}</w:tcPr>${c.xml}</w:tc>`; }).join(''); return `<w:tr>${lead || r.head || k < n ? `<w:trPr>${lead}${k < n ? `<w:gridAfter w:val="${n - k}"/>` : ''}${r.head}</w:trPr>` : ''}${cells}</w:tr>`; }).join('')}</w:tbl>`; rowsNow = []; } };
    for (let i = a; i < z;) {
      let e = i; while (e < z && text[e] !== '\r' && text[e] !== '\x07' && text[e] !== '\f') e++; const stop = text[e] ?? '\r', fc = fcOf(Math.min(e, z - 1)), pr = inRun(pap, fc), end = pieceOf(Math.min(e, z - 1)), P = pPr(pr?.style ?? 0, both(big(pr?.b ?? NONE), end.more));
      let xml = '';
      if (P.end && stop === '\x07') { /* the end of a row: how its cells stand is told here */
        if (row.length) rowsNow.push(rowOf(P.row, row.map(c => c.xml))); row = []; cell = ''; i = e + 1; continue;
      }
      /* the runs of the paragraph */
      for (let k = i; k < e;) {
        const f: number = fcOf(k), c: (typeof chp)[number] | undefined = inRun(chp, f), p = pieceOf(k), till: number = Math.min(e, p.end, c ? k + Math.ceil((c.z - f) / p.w) : k + 1), C: ReturnType<typeof rPr> = rPr(both(c?.b ?? NONE, p.more), P.style), rp: string = C.xml ? `<w:rPr>${C.xml}</w:rPr>` : ''; let s = '', body = '';
        const flush = () => { if (!s) return; const inInstr = field.length && !field[field.length - 1].sep; if (inInstr) field[field.length - 1].instr += s; if (inInstr && field[field.length - 1].link) { s = ''; return; } const tag = inInstr ? 'w:instrText' : C.del ? 'w:delText' : 'w:t'; body += `<w:r>${rp}<${tag} xml:space="preserve">${esc(s)}</${tag}></w:r>`; s = ''; };
        for (let q = k; q < Math.max(till, k + 1); q++) {
          const ch = text[q], n = ch.charCodeAt(0);
          if (n === 0x13) { flush(); let d = 1, y = q + 1; while (y < z && y - q < 4000 && d && !(d === 1 && text[y] === '\x14')) { if (text[y] === '\x13') d++; if (text[y] === '\x15') d--; y++; } const instr = text.slice(q + 1, y), shown = /^\s*(EMBED|INCLUDEPICTURE|SHAPE)\b/i.test(instr), link = shown || (/^\s*HYPERLINK\b/i.test(instr) && !/[\x13]/.test(instr)); if (/^\s*EMBED\b/i.test(instr)) left.add('objects of other programs (their picture stays)');
            /* (a field that only shows a picture is written as the picture) */ field.push({ instr: shown ? 'N' : '', link, sep: false }); if (shown) { /* nothing around it */ } else if (!link) body += `<w:r>${rp}<w:fldChar w:fldCharType="begin"/></w:r>`; else { const u = /^\s*HYPERLINK\s+(?:"([^"]*)"|([^\s\\]\S*))?/i.exec(instr), at = /\\l\s+"([^"]*)"/i.exec(instr)?.[1], to = u?.[1] ?? u?.[2] ?? '', ok = /^(https?|mailto|ftp):/i.test(to); body += ok || (!to && at) ? `<w:hyperlink${ok ? ` r:id="${rel('hyperlink', to, true)}"` : ''}${at ? ` w:anchor="${esc(at)}"` : ''}>` : '<w:smartTag w:element="x">'; field[field.length - 1].instr = ok || (!to && at) ? 'H' : 'S'; } }
          else if (n === 0x14) { flush(); const F = field[field.length - 1]; if (F) { F.sep = true; if (!F.link) body += `<w:r>${rp}<w:fldChar w:fldCharType="separate"/></w:r>`; } }
          else if (n === 0x15) { flush(); const F = field.pop(); if (F) body += F.link ? (F.instr[0] === 'N' ? '' : F.instr[0] === 'H' ? '</w:hyperlink>' : '</w:smartTag>') : `<w:r>${rp}<w:fldChar w:fldCharType="end"/></w:r>`; }
          else if (n === 0x02 && (ftn.has(q) || edn.has(q)) && main) { flush(); const en = !ftn.has(q); body += `<w:r><w:rPr>${C.xml}${/vertAlign/.test(C.xml) ? '' : '<w:vertAlign w:val="superscript"/>'}</w:rPr><w:${en ? 'end' : 'foot'}noteReference w:id="${en ? edn.get(q) : ftn.get(q)}"/></w:r>`; }
          else if (n === 0x02 && own) { flush(); body += `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:${own}Ref/></w:r>`; }
          else if (n === 0x01) { flush(); if (C.pic !== undefined && !C.data) { const x = picture(C.pic); if (x) body += `<w:r>${rp}${x}</w:r>`; } }
          else if (n === 0x08) { flush(); left.add('drawings and text boxes'); } else if (n === 0x05) flush(); else if (n === 0x09) { flush(); body += `<w:r>${rp}<w:tab/></w:r>`; } else if (n === 0x0b) { flush(); body += `<w:r>${rp}<w:br/></w:r>`; } else if (n === 0x0e) { flush(); body += `<w:r>${rp}<w:br w:type="column"/></w:r>`; }
          else if (n === 0x28 && C.sym) { flush(); body += `<w:r>${rp}<w:sym w:font="${esc(fonts[C.sym[0]] ?? 'Symbol')}" w:char="${C.sym[1].toString(16).toUpperCase().padStart(4, '0')}"/></w:r>`; }
          else if (n === 0x1e) s += '\u2011'; else if (n === 0x1f) s += '\u00ad'; else if (n >= 0x20) s += ch;
        }
        flush();
        if (body && (C.ins || C.del) && !/<\/?w:(hyperlink|smartTag)/.test(body)) for (const t of ['del', 'ins'] as const) if (C[t]) body = `<w:${t}${mark(C, t)}>${body}</w:${t}>`;
        xml += body; k = Math.max(till, k + 1);
      }
      const sec = main && stop === '\f' ? sectAt.get(e + 1) : undefined; if (stop === '\f' && !sec) xml += '<w:r><w:br w:type="page"/></w:r>';
      /* (a link's or a field's end in another paragraph: closed here, or the file would not open) */
      for (const F of [...field].reverse()) if (F.link) { xml += F.instr[0] === 'H' ? '</w:hyperlink>' : '</w:smartTag>'; field.splice(field.indexOf(F), 1); }
      /* (the paragraph's own end has a look too: how high an empty line is, and whether it was put in or taken out) */
      const M = rPr(both(inRun(chp, fc)?.b ?? NONE, end.more), P.style), last = `${M.ins ? `<w:ins${mark(M, 'ins')}/>` : ''}${M.del ? `<w:del${mark(M, 'del')}/>` : ''}${M.xml}`;
      const para = `<w:p>${P.xml || sec || last ? `<w:pPr>${P.xml}${last ? `<w:rPr>${last}</w:rPr>` : ''}${sec ?? ''}</w:pPr>` : ''}${xml.replace(/<w:smartTag w:element="x">|<\/w:smartTag>/g, '')}</w:p>`;
      if (P.table && P.deep <= 1 && !P.inner) { cell += para; if (stop === '\x07') { row.push({ xml: cell }); cell = ''; } }
      else if (P.table) { cell += P.innerEnd ? '' : para; if (P.deep > 1) left.add('tables inside tables (their text stays, one line a cell)'); }
      else { const loose = row.map(c => c.xml).join('') + cell; row = []; cell = ''; closeTable(); out += loose; out += para; }
      i = e + 1;
    }
    closeTable(); return out + row.map(c => c.xml).join('') + cell;
  };
  /** Large tables keep their row's properties in the Data stream: put in their place. */
  function big(b: Uint8Array): Uint8Array { for (const [id, n] of sprms(b)) if ((id === 0x6646 || id === 0x6645) && n + 2 <= data.length) { const len = data[n] | (data[n + 1] << 8), x = new Uint8Array(b.length + len); x.set(b); x.set(data.subarray(n + 2, n + 2 + len), b.length); return x; } return b; }
  function rowOf(b: Uint8Array | null, cells: string[]): Row {
    let edge: number[] = [], tc: { h: number; v: number }[] = [], head = '', shd: (string | undefined)[] = []; const all4: string[] = [];
    for (const [id, n, d] of b ? sprms(b) : []) try {
      if (id === 0xd608) { const m = d.getUint8(0); edge = Array.from({ length: m + 1 }, (_, i) => d.getInt16(1 + i * 2, true)); const at = 1 + (m + 1) * 2; tc = Array.from({ length: m }, (_, i) => { const q = at + i * 20; if (q + 20 > d.byteLength) return { h: 0, v: 0 }; const f = d.getUint16(q, true), sides = [4, 8, 12, 16].map((o2, k) => { const sz = d.getUint8(q + o2), ty = d.getUint8(q + o2 + 1); return ty && ty !== 255 ? `<w:${['top', 'left', 'bottom', 'right'][k]} w:val="${ty === 3 ? 'double' : ty === 6 ? 'dotted' : ty === 7 ? 'dashed' : 'single'}" w:sz="${sz}" w:color="${ICO[d.getUint8(q + o2 + 2)] ?? 'auto'}"/>` : ''; }).join(''); all4[i] = sides; return { h: f & 3, v: (f >> 5) & 3 }; }); }
      if (id === 0x3404 && n) head = '<w:tblHeader/>'; if (id === 0xd612) shd = Array.from({ length: Math.floor(d.byteLength / 10) }, (_, i) => (d.getUint32(i * 10 + 4, true) >>> 24 ? undefined : colour(d.getUint32(i * 10 + 4, true)))); if (id === 0xd605 || id === 0xd613) { const old = id === 0xd605, w0 = old ? 4 : 8; for (let k = 0; k < 6 && (k + 1) * w0 <= d.byteLength; k++) { const ty = d.getUint8(k * w0 + (old ? 1 : 5)); if (ty && ty !== 255) for (let c = 0; c < cells.length; c++) { const s = ['top', 'left', 'bottom', 'right', 'bottom', 'right'][k]; if ((k === 1 && c) || (k === 3 && c < cells.length - 1) || (k === 4) || (k === 5 && c === cells.length - 1)) continue; if (!(all4[c] ?? '').includes(`<w:${s} `)) all4[c] = `${all4[c] ?? ''}<w:${s} w:val="single" w:sz="${d.getUint8(k * w0 + (old ? 0 : 4)) || 4}" w:color="auto"/>`; } } }
    } catch { /* (a row's look that is cut off: its cells stay) */ }
    const n = cells.length, out: Row['cells'] = [], side = (s: string) => ['top', 'left', 'bottom', 'right'].map(k => new RegExp(`<w:${k} [^>]*/>`).exec(s)?.[0] ?? '').join(''); let at = edge[0] ?? 0; const from = at;
    for (let i = 0; i < n; i++) { const vm = tc[i]?.v ?? 0, sh1 = shd[i], look = `${vm & 1 ? `<w:vMerge${vm & 2 ? ' w:val="restart"' : ''}/>` : ''}${all4[i] ? `<w:tcBorders>${side(all4[i])}</w:tcBorders>` : ''}${sh1 ? `<w:shd w:val="clear" w:color="auto" w:fill="${sh1}"/>` : ''}`, xml = cells[i], start = at; at = Math.max(at + 20, edge[i + 1] ?? at + 1500); while ((tc[i]?.h ?? 0) & 1 && tc[i + 1]?.h === 2 && i + 1 < n) { i++; at = Math.max(at, edge[i + 1] ?? at); } out.push({ from: start, to: at, look, xml }); }
    return { from, head, cells: out };
  }

  // ---- sections, with the first one's headers and footers
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const types: string[] = [], over = (p: string, t: string) => types.push(`<Override PartName="/word/${p}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml"/>`), relParts = new Map<string, string[]>();
  /** A part of its own: its links and pictures are counted for it alone. */
  const own = (name: string, make: () => string) => { const keep = rels.splice(0); files[`word/${name}`] = strToU8(HEAD + make()); relParts.set(name, rels.splice(0)); rels.push(...keep); };
  const hd = ends(11), hb = ccpText + ccpFtn, facing = !!((part(31)[0] ?? 0) & 1), had = new Set<string>(), sed = part(6), sdv = view(sed), ns = sed.length > 4 ? Math.floor((sed.length - 4) / 16) : 0; let last = '';
  for (let i = 0; i < ns; i++) {
    const end = sdv.getUint32((i + 1) * 4, true), fc = sdv.getUint32((ns + 1) * 4 + i * 12 + 2, true); let pw = 12240, ph = 15840, land = false, m = [1440, 1440, 1440, 1440], cols = 1, type = 2, title = false, hh = 720, fh = 720, start = 0, again = false, nfc = 0, gap = 720, gut = 0;
    if (fc !== 0xffffffff && fc + 2 <= w.length) for (const [id, n] of sprms(w.slice(fc + 2, fc + 2 + v.getUint16(fc, true)))) { if (id === 0xb01f) pw = n; if (id === 0xb020) ph = n; if (id === 0x301d) land = n === 2; if (id === 0xb021) m[3] = n; if (id === 0xb022) m[1] = n; if (id === 0x9023) m[0] = Math.abs(short(n)); if (id === 0x9024) m[2] = Math.abs(short(n)); if (id === 0x500b) cols = n + 1; if (id === 0x3009) type = n; if (id === 0x300a) title = !!n; if (id === 0xb017) hh = n; if (id === 0xb018) fh = n; if (id === 0x501c || id === 0x7044) start = n; if (id === 0x3011) again = !!n; if (id === 0x300e) nfc = n; if (id === 0x900c) gap = n; if (id === 0xb025) gut = n; }
    /* stories of a section: even and odd header, even and odd footer, first header and footer */
    const refs = [['header', 'even', 0], ['footer', 'even', 2], ['header', 'default', 1], ['footer', 'default', 3], ['header', 'first', 4], ['footer', 'first', 5]].map(([k, t, j]) => { const x = 6 + i * 6 + (j as number), a = hd[x], z = hd[x + 1]; if (a === undefined || z === undefined || z - a < 2 || (t === 'first' && !title) || (t === 'even' && !facing)) return ''; /* (an empty one hides that of the section before it; with none before it, it is nothing) */ if (text.slice(hb + a, hb + z).trim()) had.add(`${k}${t}`); else if (!had.has(`${k}${t}`)) return ''; const name = `${k}${heads.length + 1}.xml`; heads.push(name); own(name, () => `<w:${k === 'header' ? 'hdr' : 'ftr'} ${NS}>${story(hb + a, hb + z - 1)}</w:${k === 'header' ? 'hdr' : 'ftr'}>`); over(name, String(k)); return `<w:${k}Reference w:type="${t}" r:id="${rel(String(k), name)}"/>`; }).join('');
    const xml = `<w:sectPr>${refs}<w:type w:val="${['continuous', 'nextColumn', 'nextPage', 'evenPage', 'oddPage'][type] ?? 'nextPage'}"/><w:pgSz w:w="${pw}" w:h="${ph}"${land ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${m[0]}" w:right="${m[1]}" w:bottom="${m[2]}" w:left="${m[3]}" w:header="${hh}" w:footer="${fh}" w:gutter="${gut}"/>${again || nfc ? `<w:pgNumType${NFC[nfc] && nfc ? ` w:fmt="${NFC[nfc]}"` : ''}${again ? ` w:start="${start}"` : ''}/>` : ''}${cols > 1 ? `<w:cols w:num="${cols}" w:space="${gap}"/>` : ''}${title ? '<w:titlePg/>' : ''}</w:sectPr>`;
    if (i < ns - 1) sectAt.set(end, xml); last = xml;
  }
  const body = story(0, ccpText, true); if (ccpAtn) left.add('comments'); if (ccpTxbx) left.add('drawings and text boxes');
  const notes = (kind: 'foot' | 'end', i: number, at: number, map: Map<number, number>) => { if (!map.size) return; const e = ends(i); own(`${kind}notes.xml`, () => `<w:${kind}notes ${NS}><w:${kind}note w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:${kind}note><w:${kind}note w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:${kind}note>${[...map.values()].map(n => `<w:${kind}note w:id="${n}">${story(at + (e[n - 1] ?? 0), at + (e[n] ?? e[n - 1] ?? 0), false, `${kind}note`) || '<w:p/>'}</w:${kind}note>`).join('')}</w:${kind}notes>`); over(`${kind}notes.xml`, `${kind}notes`); rel(`${kind}notes`, `${kind}notes.xml`); };
  notes('foot', 3, ccpText, ftn); notes('end', 47, ccpText + ccpFtn + ccpHdd + ccpMcr + ccpAtn, edn);
  files['word/document.xml'] = strToU8(`${HEAD}<w:document ${NS}><w:body>${body || '<w:p/>'}${last}</w:body></w:document>`);
  files['word/styles.xml'] = strToU8(`${HEAD}<w:styles ${NS}>${styles.join('')}</w:styles>`); rel('styles', 'styles.xml'); over('styles.xml', 'styles');
  if (nums.length) { files['word/numbering.xml'] = strToU8(`${HEAD}<w:numbering ${NS}>${abst.join('')}${nums.join('')}</w:numbering>`); rel('numbering', 'numbering.xml'); over('numbering.xml', 'numbering'); }
  if (facing) { files['word/settings.xml'] = strToU8(`${HEAD}<w:settings ${NS}><w:evenAndOddHeaders/></w:settings>`); rel('settings', 'settings.xml'); over('settings.xml', 'settings'); }
  relParts.set('document.xml', rels); for (const [n, l] of relParts) if (l.length) files[`word/_rels/${n}.rels`] = strToU8(`${HEAD}<Relationships xmlns="${PR}">${l.join('')}</Relationships>`);
  files['_rels/.rels'] = strToU8(`${HEAD}<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`);
  files['[Content_Types].xml'] = strToU8(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...kinds].map(imageDefault).join('')}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${types.join('')}</Types>`);
  return { bytes: zipSync(files), left: [...left] };
}
