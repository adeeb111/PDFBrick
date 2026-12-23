// An Excel 97-2003 workbook (.xls) as an .xlsx: its sheets, cells, formulas, formats, colours, widths, joined cells,
// links and notes. Read from the file's own records as Microsoft describes them ([MS-XLS]). A formula that cannot be
// written out keeps what it last gave; its charts and pictures are in old-xls-draw.ts. Macros are left out, and all that is left out is said.
import { zipSync, strToU8 } from 'fflate';
import { rootStreams } from '../tools/convert/office-doc';
import { Locked, type Old } from './old-office';
import { imageDefault } from './metafile';
import { chartPart, pictureStore, sheetDrawing, type Seen, type Tools } from './old-xls-draw';

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = (c: number) => { let s = ''; for (let n = c + 1; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const ref = (r: number, c: number) => `${col(c)}${r + 1}`;

/** The functions by their number in a formula, with how many values they take when that is fixed ([MS-XLS] 2.5.198.17). */
const FTAB = new Map('0:COUNT 1:IF 2:ISNA:1 3:ISERROR:1 4:SUM 5:AVERAGE 6:MIN 7:MAX 8:ROW 9:COLUMN 10:NA:0 11:NPV 12:STDEV 13:DOLLAR 14:FIXED 15:SIN:1 16:COS:1 17:TAN:1 18:ATAN:1 19:PI:0 20:SQRT:1 21:EXP:1 22:LN:1 23:LOG10:1 24:ABS:1 25:INT:1 26:SIGN:1 27:ROUND:2 28:LOOKUP 29:INDEX 30:REPT:2 31:MID:3 32:LEN:1 33:VALUE:1 34:TRUE:0 35:FALSE:0 36:AND 37:OR 38:NOT:1 39:MOD:2 40:DCOUNT:3 41:DSUM:3 42:DAVERAGE:3 43:DMIN:3 44:DMAX:3 45:DSTDEV:3 46:VAR 47:DVAR:3 48:TEXT:2 49:LINEST 50:TREND 51:LOGEST 52:GROWTH 56:PV 57:FV 58:NPER 59:PMT 60:RATE 61:MIRR:3 62:IRR 63:RAND:0 64:MATCH 65:DATE:3 66:TIME:3 67:DAY:1 68:MONTH:1 69:YEAR:1 70:WEEKDAY 71:HOUR:1 72:MINUTE:1 73:SECOND:1 74:NOW:0 75:AREAS:1 76:ROWS:1 77:COLUMNS:1 78:OFFSET 82:SEARCH 83:TRANSPOSE:1 86:TYPE:1 92:SERIESSUM:4 97:ATAN2:2 98:ASIN:1 99:ACOS:1 100:CHOOSE 101:HLOOKUP 102:VLOOKUP 105:ISREF:1 109:LOG 111:CHAR:1 112:LOWER:1 113:UPPER:1 114:PROPER:1 115:LEFT 116:RIGHT 117:EXACT:2 118:TRIM:1 119:REPLACE:4 120:SUBSTITUTE 121:CODE:1 124:FIND 125:CELL 126:ISERR:1 127:ISTEXT:1 128:ISNUMBER:1 129:ISBLANK:1 130:T:1 131:N:1 140:DATEVALUE:1 141:TIMEVALUE:1 142:SLN:3 143:SYD:4 144:DDB 148:INDIRECT 162:CLEAN:1 163:MDETERM:1 164:MINVERSE:1 165:MMULT:2 167:IPMT 168:PPMT 169:COUNTA 183:PRODUCT 184:FACT:1 189:DPRODUCT:3 190:ISNONTEXT:1 193:STDEVP 194:VARP 195:DSTDEVP:3 196:DVARP:3 197:TRUNC 198:ISLOGICAL:1 199:DCOUNTA:3 204:USDOLLAR 205:FINDB 206:SEARCHB 207:REPLACEB:4 208:LEFTB 209:RIGHTB 210:MIDB:3 211:LENB:1 212:ROUNDUP:2 213:ROUNDDOWN:2 214:ASC:1 215:DBCS:1 216:RANK 219:ADDRESS 220:DAYS360 221:TODAY:0 222:VDB 227:MEDIAN 228:SUMPRODUCT 229:SINH:1 230:COSH:1 231:TANH:1 232:ASINH:1 233:ACOSH:1 234:ATANH:1 235:DGET:3 244:INFO:1 247:DB 252:FREQUENCY:2 261:ERROR.TYPE:1 269:AVEDEV 270:BETADIST 271:GAMMALN:1 272:BETAINV 273:BINOMDIST:4 274:CHIDIST:2 275:CHIINV:2 276:COMBIN:2 277:CONFIDENCE:3 278:CRITBINOM:3 279:EVEN:1 280:EXPONDIST:3 281:FDIST:3 282:FINV:3 283:FISHER:1 284:FISHERINV:1 285:FLOOR:2 286:GAMMADIST:4 287:GAMMAINV:3 288:CEILING:2 289:HYPGEOMDIST:4 290:LOGNORMDIST:3 291:LOGINV:3 292:NEGBINOMDIST:3 293:NORMDIST:4 294:NORMSDIST:1 295:NORMINV:3 296:NORMSINV:1 297:STANDARDIZE:3 298:ODD:1 299:PERMUT:2 300:POISSON:3 301:TDIST:3 302:WEIBULL:4 303:SUMXMY2:2 304:SUMX2MY2:2 305:SUMX2PY2:2 306:CHITEST:2 307:CORREL:2 308:COVAR:2 309:FORECAST:3 310:FTEST:2 311:INTERCEPT:2 312:PEARSON:2 313:RSQ:2 314:STEYX:2 315:SLOPE:2 316:TTEST:4 317:PROB 318:DEVSQ 319:GEOMEAN 320:HARMEAN 321:SUMSQ 322:KURT 323:SKEW 324:ZTEST 325:LARGE:2 326:SMALL:2 327:QUARTILE:2 328:PERCENTILE:2 329:PERCENTRANK 330:MODE 331:TRIMMEAN:2 332:TINV:2 336:CONCATENATE 337:POWER:2 342:RADIANS:1 343:DEGREES:1 344:SUBTOTAL 345:SUMIF 346:COUNTIF:2 347:COUNTBLANK:1 350:ISPMT:4 351:DATEDIF:3 352:DATESTRING:1 353:NUMBERSTRING:2 354:ROMAN 358:GETPIVOTDATA:2 359:HYPERLINK 360:PHONETIC:1 361:AVERAGEA 362:MAXA 363:MINA 364:STDEVPA 365:VARPA 366:STDEVA 367:VARA 368:BAHTTEXT:1 369:THAIDAYOFWEEK:1 370:THAIDIGIT:1 371:THAIMONTHOFYEAR:1 372:THAINUMSOUND:1 373:THAINUMSTRING:1 374:THAISTRINGLENGTH:1 375:ISTHAIDIGIT:1 376:ROUNDBAHTDOWN:1 377:ROUNDBAHTUP:1 378:THAIYEAR:1 379:RTD'.split(' ').map(s => { const [n, name, k] = s.split(':'); return [Number(n), { name, k: k === undefined ? null : Number(k) }]; }));
const ERR: Record<number, string> = { 0: '#NULL!', 7: '#DIV/0!', 15: '#VALUE!', 23: '#REF!', 29: '#NAME?', 36: '#NUM!', 42: '#N/A' };
/** The colours a file has when it brings none of its own: 8 to 63. */
const PALETTE = '000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333'.split(' ');
const LINES = ['', 'thin', 'medium', 'dashed', 'dotted', 'thick', 'double', 'hair', 'mediumDashed', 'dashDot', 'mediumDashDot', 'dashDotDot', 'mediumDashDotDot', 'slantDashDot'];

class Rec { constructor(readonly id: number, readonly b: Uint8Array, readonly at: number, /** where each continuation starts */ readonly cuts: number[]) { this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); } readonly v: DataView; }
/** The records of a stream; what goes on in CONTINUE records is put together. */
function records(b: Uint8Array): Rec[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out: Rec[] = [];
  for (let o = 0; o + 4 <= b.length;) {
    const id = v.getUint16(o, true), n = v.getUint16(o + 2, true), at = o; if (!id && !n) break; if (o + 4 + n > b.length) break;
    const parts = [b.subarray(o + 4, o + 4 + n)]; o += 4 + n;
    if (id === 0xfc || id === 0x207 || id === 0x1b6) while (o + 4 <= b.length && v.getUint16(o, true) === 0x3c && o + 4 + v.getUint16(o + 2, true) <= b.length) { const k = v.getUint16(o + 2, true); parts.push(b.subarray(o + 4, o + 4 + k)); o += 4 + k; if (id === 0x1b6 && parts.length > 2) break; }
    const cuts: number[] = []; let size = 0; for (const p of parts) { size += p.length; cuts.push(size); }
    let all = parts[0]; if (parts.length > 1) { all = new Uint8Array(size); let q = 0; for (const p of parts) { all.set(p, q); q += p.length; } }
    out.push(new Rec(id, all, at, cuts));
  }
  return out;
}
const latin = (b: Uint8Array) => new TextDecoder('windows-1252').decode(b), wide = (b: Uint8Array) => new TextDecoder('utf-16le').decode(b);
/** A text of `n` letters at `o` (its flags first): the text, and where it ends. In the list of shared texts, a text that
 *  goes on in the next record has its flags again there. */
function textAt(r: Rec, o: number, n: number, shared = false): { s: string; end: number } {
  let f = r.b[o++], rich = 0, far = 0; if (o > r.b.length) throw new Error('cut');
  if (f & 8) { rich = r.v.getUint16(o, true); o += 2; } if (f & 4) { far = r.v.getUint32(o, true); o += 4; }
  let s = '', left = n; const chars = (a: number, k: number) => { let t = ''; for (let i = 0; i < k; i++) t += String.fromCharCode(f & 1 ? r.v.getUint16(a + i * 2, true) : r.b[a + i]); return t; };
  /* (its first letter opens the next record) */
  if (shared && left && r.cuts.includes(o) && o < r.b.length) f = r.b[o++];
  while (left > 0) {
    const stop = shared ? r.cuts.find(c => c > o) ?? r.b.length : r.b.length, w = f & 1 ? 2 : 1, k = Math.min(left, Math.floor((stop - o) / w)); if (k <= 0 && !shared) break;
    s += chars(o, k); o += k * w; left -= k;
    if (left > 0) { if (!shared || o >= r.b.length) break; if (k > 0 || !r.cuts.includes(o)) f = r.b[o++]; }
  }
  return { s, end: o + rich * 4 + far };
}
const rk = (v: number) => { const n = v & 2 ? v >> 2 : (() => { const d = new DataView(new ArrayBuffer(8)); d.setInt32(0, v & ~3); return d.getFloat64(0); })(); return v & 1 ? n / 100 : n; };

interface Names { sheets: string[]; names: string[]; /** the sheet a name is for alone (counted from 1; 0: the whole workbook) */ only: number[]; /** each sheet pair a formula names: [book, first, last] */ ext: [number, number, number][]; books: ('self' | 'addin' | 'other')[]; extNames: string[][] }
class NotHere extends Error {}
/** A formula's tokens written out. `at`: its cell, for a formula shared by several. */
function formula(b: Uint8Array, extra: Uint8Array, N: Names, at: { r: number; c: number }): string {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), x = new DataView(extra.buffer, extra.byteOffset, extra.byteLength), st: string[] = []; let o = 0, more = 0;
  const pop = () => { const s = st.pop(); if (s === undefined) throw new NotHere(); return s; }, two = (op: string) => { const q = pop(), p = pop(); st.push(`${p}${op}${q}`); };
  const cellOf = (r: number, c: number) => `${c & 0x4000 ? '' : '$'}${col(c & 0xff)}${c & 0x8000 ? '' : '$'}${r + 1}`;
  /* (in a shared formula a place is written as so many rows and columns away) */
  const near = (r: number, c: number) => { const cc = c & 0x4000 ? (at.c + ((c & 0xff) << 24 >> 24)) & 0xff : c & 0xff, rr = c & 0x8000 ? (at.r + (r << 16 >> 16)) & 0xffff : r; return `${c & 0x4000 ? '' : '$'}${col(cc)}${c & 0x8000 ? '' : '$'}${rr + 1}`; };
  const area = (r1: number, r2: number, c1: number, c2: number, f = cellOf) => { if (f === cellOf) { if (r1 === 0 && r2 === 0xffff) { const p = (c: number) => `${c & 0x4000 ? '' : '$'}${col(c & 0xff)}`; return `${p(c1)}:${p(c2)}`; } if (!(c1 & 0xff) && (c2 & 0xff) === 0xff) { const p = (r: number, c: number) => `${c & 0x8000 ? '' : '$'}${r + 1}`; return `${p(r1, c1)}:${p(r2, c2)}`; } } return `${f(r1, c1)}:${f(r2, c2)}`; };
  const place = (i: number) => { const e = N.ext[i]; if (!e || N.books[e[0]] !== 'self') throw new NotHere(); if (e[1] === 0xffff || e[1] >= N.sheets.length || e[2] >= N.sheets.length) return '#REF!'; return sheet(e[1], e[2]); };
  const sheet = (i: number, j: number) => { const q = (s: string) => s.replace(/'/g, "''"), a = N.sheets[i], z = N.sheets[j], s = a === z ? q(a) : `${q(a)}:${q(z)}`; return `${/^[A-Za-z_][\w.]*$/.test(s) && !/^[A-Za-z]{1,3}\d+$|^[rc]$/i.test(s) ? s : `'${s}'`}!`; };
  const call = (n: number, k: number) => { if (n === 255) { const l = Array.from({ length: k - 1 }, pop).reverse(), f = pop(); st.push(`${f}(${l.join(',')})`); return; } const f = FTAB.get(n); if (!f) throw new NotHere(); st.push(`${f.name}(${Array.from({ length: k }, pop).reverse().join(',')})`); };
  while (o < b.length) {
    const p = b[o++], id = p < 0x20 ? p : (p & 0x1f) | 0x20;
    if (id >= 3 && id <= 0x0e) two(['+', '-', '*', '/', '^', '&', '<', '<=', '=', '>=', '>', '<>'][id - 3]);
    else if (id === 0x0f) two(' '); else if (id === 0x10) two(','); else if (id === 0x11) two(':');
    else if (id === 0x12) st.push(`+${pop()}`); else if (id === 0x13) st.push(`-${pop()}`); else if (id === 0x14) st.push(`${pop()}%`); else if (id === 0x15) st.push(`(${pop()})`); else if (id === 0x16) st.push('');
    else if (id === 0x17) { const n = b[o], f = b[o + 1], s = f & 1 ? wide(b.subarray(o + 2, o + 2 + n * 2)) : latin(b.subarray(o + 2, o + 2 + n)); o += 2 + n * (f & 1 ? 2 : 1); st.push(`"${s.replace(/"/g, '""')}"`); }
    else if (id === 0x19) { const f = b[o], w = v.getUint16(o + 1, true); o += 3; if (f & 4) o += (w + 1) * 2; else if (f & 0x10) st.push(`SUM(${pop()})`); }
    else if (id === 0x1c) st.push(ERR[b[o++]] ?? '#N/A'); else if (id === 0x1d) st.push(b[o++] ? 'TRUE' : 'FALSE'); else if (id === 0x1e) { st.push(String(v.getUint16(o, true))); o += 2; } else if (id === 0x1f) { st.push(String(v.getFloat64(o, true))); o += 8; }
    else if (id === 0x20) {
      o += 7; if (more + 3 > extra.length) throw new NotHere(); const cols = extra[more] + 1, rows = x.getUint16(more + 1, true) + 1; more += 3; const l: string[] = [];
      for (let r = 0; r < rows; r++) { const q: string[] = []; for (let c = 0; c < cols; c++) { if (more >= extra.length) throw new NotHere(); const t = extra[more++]; if (t === 1) { q.push(String(x.getFloat64(more, true))); more += 8; } else if (t === 2) { const n = x.getUint16(more, true), f = extra[more + 2]; q.push(`"${(f & 1 ? wide(extra.subarray(more + 3, more + 3 + 2 * n)) : latin(extra.subarray(more + 3, more + 3 + n))).replace(/"/g, '""')}"`); more += 3 + n * (f & 1 ? 2 : 1); } else { q.push(t === 4 ? (extra[more] ? 'TRUE' : 'FALSE') : t === 16 ? ERR[extra[more]] ?? '#N/A' : ''); more += 8; } } l.push(q.join(',')); }
      st.push(`{${l.join(';')}}`);
    } else if (id === 0x21) { const n = v.getUint16(o, true), f = FTAB.get(n); o += 2; if (!f || f.k === null) throw new NotHere(); call(n, f.k); }
    else if (id === 0x22) { const k = b[o] & 0x7f, n = v.getUint16(o + 1, true); o += 3; if (n & 0x8000) throw new NotHere(); call(n, k); }
    else if (id === 0x23) { const n = N.names[v.getUint16(o, true) - 1]; o += 4; if (!n) throw new NotHere(); st.push(n); }
    else if (id === 0x24) { st.push(cellOf(v.getUint16(o, true), v.getUint16(o + 2, true))); o += 4; }
    else if (id === 0x25) { st.push(area(v.getUint16(o, true), v.getUint16(o + 2, true), v.getUint16(o + 4, true), v.getUint16(o + 6, true))); o += 8; }
    else if (id === 0x26 || id === 0x27 || id === 0x28) o += 6; else if (id === 0x29) o += 2;
    else if (id === 0x2a) { o += 4; st.push('#REF!'); } else if (id === 0x2b) { o += 8; st.push('#REF!'); }
    else if (id === 0x2c) { st.push(near(v.getUint16(o, true), v.getUint16(o + 2, true))); o += 4; }
    else if (id === 0x2d) { st.push(area(v.getUint16(o, true), v.getUint16(o + 2, true), v.getUint16(o + 4, true), v.getUint16(o + 6, true), near)); o += 8; }
    else if (id === 0x39) { const e = N.ext[v.getUint16(o, true)], n = v.getUint16(o + 2, true); o += 6; const s = e && (N.books[e[0]] === 'self' ? N.names[n - 1] && (N.only[n - 1] && N.only[n - 1] <= N.sheets.length ? sheet(N.only[n - 1] - 1, N.only[n - 1] - 1) : '') + N.names[n - 1] : N.books[e[0]] === 'addin' ? N.extNames[e[0]]?.[n - 1] : undefined); if (!s) throw new NotHere(); st.push(s); }
    else if (id === 0x3a) { st.push(place(v.getUint16(o, true)) + cellOf(v.getUint16(o + 2, true), v.getUint16(o + 4, true))); o += 6; }
    else if (id === 0x3b) { st.push(place(v.getUint16(o, true)) + area(v.getUint16(o + 2, true), v.getUint16(o + 4, true), v.getUint16(o + 6, true), v.getUint16(o + 8, true))); o += 10; }
    else if (id === 0x3c) { o += 6; st.push('#REF!'); } else if (id === 0x3d) { o += 10; st.push('#REF!'); }
    else throw new NotHere();
  }
  if (st.length !== 1) throw new NotHere(); return st[0].replace(/#REF!(?:#REF!|\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)/g, '#REF!');
}

export function readXls(bytes: Uint8Array): Old {
  const st = rootStreams(bytes, ['Workbook', 'Book']), wb = st.get('Workbook') ?? st.get('Book'); if (!wb) throw new Error('it holds no workbook');
  const all = records(wb), left = new Set<string>(); if (all[0]?.id !== 0x809 || all[0].v.getUint16(0, true) !== 0x600) throw new Error('it was saved by Excel 95 or older');
  const fonts: string[] = [], formats = new Map<number, string>(), xfs: Rec[] = [], sst: string[] = [], N: Names = { sheets: [], names: [], only: [], ext: [], books: [], extNames: [] }, bounds: { at: number; name: string; hide: number; kind: number }[] = [], palette = [...PALETTE], defined: { name: string; r: Rec; rgce: Uint8Array; extra: Uint8Array; sheet: number; hide: boolean }[] = []; let d1904 = false, tab = 0, i = 1;
  /* (0 to 7 are fixed colours, 64 and 65 the window's words and paper) */
  const colour = (n: number) => (n < 8 ? PALETTE[n] : n < 64 ? palette[n - 8] : undefined);
  const fontRecs: Rec[] = [], group: Uint8Array[] = []; let grouping = false;
  for (; i < all.length && all[i].id !== 0x0a; i++) {
    const r = all[i];
    if (r.id === 0x2f) throw new Locked();
    if (r.id === 0x3d && r.b.length >= 12) tab = r.v.getUint16(10, true);
    if (r.id === 0x22) d1904 = r.v.getUint16(0, true) === 1;
    if (r.id === 0x85) { const n = r.b[6], t = textAt(r, 7, n); bounds.push({ at: r.v.getUint32(0, true), name: t.s, hide: r.b[4] & 3, kind: r.b[5] }); }
    if (r.id === 0x31) fontRecs.push(r); if (r.id === 0x41e) formats.set(r.v.getUint16(0, true), textAt(r, 4, r.v.getUint16(2, true)).s); if (r.id === 0xe0) xfs.push(r);
    if (r.id === 0x92) { const n = r.v.getUint16(0, true); for (let k = 0; k < n && k < 56 && 2 + k * 4 + 3 <= r.b.length; k++) palette[k] = [0, 1, 2].map(q => r.b[2 + k * 4 + q].toString(16).padStart(2, '0')).join('').toUpperCase(); }
    if (r.id === 0xfc) { const n = r.v.getUint32(4, true); let o = 8; try { for (let k = 0; k < n && o + 3 <= r.b.length; k++) { const t = textAt(r, o + 2, r.v.getUint16(o, true), true); sst.push(t.s); o = t.end; } } catch { left.add('some texts (the file is damaged)'); } }
    if (r.id === 0x1ae) { N.books.push(r.b.length === 4 ? (r.v.getUint16(2, true) === 0x401 ? 'self' : 'addin') : 'other'); N.extNames.push([]); }
    if (r.id === 0x23 && N.extNames.length) { try { N.extNames[N.extNames.length - 1].push(textAt(r, 7, r.b[6]).s); } catch { N.extNames[N.extNames.length - 1].push(''); } }
    if (r.id === 0x17) { const n = r.v.getUint16(0, true); for (let k = 0; k < n && 8 + k * 6 <= r.b.length; k++) N.ext.push([r.v.getUint16(2 + k * 6, true), r.v.getUint16(4 + k * 6, true), r.v.getUint16(6 + k * 6, true)]); }
    if (r.id === 0x18) { const f = r.v.getUint16(0, true), n = r.b[3], cce = r.v.getUint16(4, true), t = textAt(r, 14, n), built = ['Consolidate_Area', 'Auto_Open', 'Auto_Close', 'Extract', 'Database', 'Criteria', 'Print_Area', 'Print_Titles', 'Recorder', 'Data_Form', 'Auto_Activate', 'Auto_Deactivate', 'Sheet_Title', '_FilterDatabase'][t.s.charCodeAt(0)], name = f & 0x20 ? `_xlnm.${built ?? 'Name'}` : t.s; N.names.push(name); N.only.push(r.v.getUint16(8, true)); defined.push({ name, r, rgce: r.b.subarray(t.end, t.end + cce), extra: r.b.subarray(t.end + cce), sheet: r.v.getUint16(8, true), hide: !!(f & 1) }); if (f & 0x0e) left.add('macros'); }
    if (r.id === 0xd3) left.add('macros'); if (r.id === 0xeb || (r.id === 0x3c && grouping)) group.push(r.b); grouping = r.id === 0xeb || (r.id === 0x3c && grouping);
  }
  /* (a name that today's Excel would refuse, too long or with one of its signs, is made one it takes) */
  const named = new Set<string>(); for (const b of bounds) { const base = b.name.replace(/[[\]:*?/\\\0-\x1f]/g, '_').slice(0, 31) || 'Sheet'; b.name = base; for (let k = 2; named.has(b.name.toLowerCase()); k++) b.name = `${base.slice(0, 27)} ${k}`; named.add(b.name.toLowerCase()); }
  N.sheets = bounds.map(b => b.name);
  for (const r of fontRecs) { const c = colour(r.v.getUint16(4, true)), f = r.v.getUint16(2, true), u = r.b[10], sup = r.v.getUint16(8, true); fonts.push(`<font>${r.v.getUint16(6, true) >= 600 ? '<b/>' : ''}${f & 2 ? '<i/>' : ''}${f & 8 ? '<strike/>' : ''}${u ? `<u${(u & 3) === 2 ? ' val="double"' : ''}/>` : ''}${sup ? `<vertAlign val="${sup === 1 ? 'superscript' : 'subscript'}"/>` : ''}<sz val="${r.v.getUint16(0, true) / 20}"/>${c ? `<color rgb="FF${c}"/>` : ''}<name val="${esc(textAt(r, 15, r.b[14]).s)}"/></font>`); }
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], borders: string[] = [], cellXfs: string[] = [], index = (l: string[], s: string) => { const k = l.indexOf(s); return k < 0 ? l.push(s) - 1 : k; };
  for (const r of xfs) {
    if (r.b.length < 20) { cellXfs.push('<xf/>'); continue; }
    const f = r.v.getUint16(0, true), num = (n => (n < 164 || formats.has(n) ? n : 0))(r.v.getUint16(2, true)), al = r.b[6], turn = r.b[7], ind = r.b[8], b1 = r.v.getUint32(10, true), b2 = r.v.getUint32(14, true), pat = r.v.getUint16(18, true), lock = r.v.getUint16(4, true);
    const side = (tag: string, k: number, c: number) => (LINES[k] ? `<${tag} style="${LINES[k]}">${colour(c) ? `<color rgb="FF${colour(c)}"/>` : '<color auto="1"/>'}</${tag}>` : `<${tag}/>`);
    const bd = index(borders, `<border>${side('left', b1 & 15, (b1 >> 16) & 127)}${side('right', (b1 >> 4) & 15, (b1 >> 23) & 127)}${side('top', (b1 >> 8) & 15, b2 & 127)}${side('bottom', (b1 >> 12) & 15, (b2 >> 7) & 127)}<diagonal/></border>`);
    const p = (b2 >>> 26) & 63, fg = colour(pat & 127) ?? ((pat & 127) === 65 ? 'FFFFFF' : '000000'), bg = colour((pat >> 7) & 127), fl = p ? index(fills, `<fill><patternFill patternType="${p === 1 ? 'solid' : ['', '', 'mediumGray', 'darkGray', 'lightGray', 'darkHorizontal', 'darkVertical', 'darkDown', 'darkUp', 'darkGrid', 'darkTrellis', 'lightHorizontal', 'lightVertical', 'lightDown', 'lightUp', 'lightGrid', 'lightTrellis', 'gray125', 'gray0625'][p] || 'solid'}"><fgColor rgb="FF${fg}"/>${bg ? `<bgColor rgb="FF${bg}"/>` : ''}</patternFill></fill>`) : 0;
    const h = ['', 'left', 'center', 'right', 'fill', 'justify', 'centerContinuous', 'distributed'][al & 7], ve = ['top', 'center', '', 'justify', 'distributed'][(al >> 4) & 7], ali = [h ? `horizontal="${h}"` : '', ve ? `vertical="${ve}"` : '', al & 8 ? 'wrapText="1"' : '', turn ? `textRotation="${turn}"` : '', ind & 15 ? `indent="${ind & 15}"` : ''].filter(Boolean).join(' ');
    /* (font number 4 is never used in the file: those after it are one lower) */
    const ft = Math.max(0, Math.min(fonts.length - 1, f > 4 ? f - 1 : f));
    cellXfs.push(`<xf numFmtId="${num}" fontId="${ft}" fillId="${fl}" borderId="${bd}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${ali || !(lock & 1) ? ' applyAlignment="1" applyProtection="1"' : ''}>${ali ? `<alignment ${ali}/>` : ''}${lock & 1 ? '' : '<protection locked="0"/>'}</xf>`);
  }
  const starts = new Map(all.map((r, k) => [r.at, k])), files: Record<string, Uint8Array> = {}, HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const drawTools: Tools = { esc, text: (q, o, len) => textAt(q as Rec, o, len).s, formula: b => formula(b, new Uint8Array(0), N, { r: 0, c: 0 }), rk };
  const store = pictureStore(group), exts = new Set<string>();
  let kept = 0, sheets = 0; const list: string[] = [], rels: string[] = [], types: string[] = [], map = new Map<number, number>();
  /* (a workbook whose sheets are all hidden does not open: the only one shown may have been a chart) */
  const cells = bounds.filter(b => b.kind === 0); if (cells.length && !cells.some(b => !b.hide)) cells[0].hide = 0;
  bounds.forEach((bd, bi) => {
    if (bd.kind !== 0 && bd.kind !== 2) { left.add('macro sheets'); return; }
    let k = starts.get(bd.at); if (k === undefined || !starts.delete(bd.at)) { left.add(`the sheet ${bd.name} (it could not be found in the file)`); return; }
    const rows = new Map<number, Map<number, string>>(), rowH = new Map<number, string>(), cols: string[] = [], merges: string[] = [], links: string[] = [], edge = [0.75, 0.75, 1, 1, 0.5, 0.5], shared: { /** the cell whose formula it is */ r: number; c: number; r1: number; r2: number; c1: number; c2: number; rgce: Uint8Array; extra: Uint8Array; array: boolean }[] = [], waiting: { r: number; c: number; xf: number; v: string; t: string; rgce: Uint8Array; extra: Uint8Array }[] = [], sheetRels: string[] = [], notes: { r: number; c: number; id: number; who: string }[] = [], txo = new Map<number, string>(); let pane = '', frozen = false, grid = true, base = 8.43, high = 15, usual = '', wideAll = 0, page = '', fit = false, deep = 0, head = '', foot = '', obj = 0, asText: (typeof waiting)[number] | null = null, prot = false;
    const put = (r: number, c: number, xml: string) => { if (c > 255) { left.add('some cells (the file is damaged)'); return; } let q = rows.get(r); if (!q) rows.set(r, (q = new Map())); q.set(c, xml); }, S = (xf: number) => (xf > 0 && xf < cellXfs.length ? ` s="${xf}"` : '');
    const num = (r: number, c: number, xf: number, n: number) => put(r, c, Number.isFinite(n) ? `<c r="${ref(r, c)}"${S(xf)}><v>${n}</v></c>` : `<c r="${ref(r, c)}"${S(xf)} t="e"><v>#NUM!</v></c>`), str = (r: number, c: number, xf: number, long: string) => { const s = long.slice(0, 32767); put(r, c, `<c r="${ref(r, c)}"${S(xf)} t="inlineStr"><is><t xml:space="preserve">${esc(s)}</t></is></c>`); };
    const seen: Seen = { bytes: [], objects: [] }, colPx = new Map<number, number>(), rowPx = new Map<number, number>(); let drawn = 0, chart: Rec[] | null = null, isDrawing = false;
    /* (a sheet that is one chart becomes a sheet with that chart on it) */ if (bd.kind === 2) { const recs: Rec[] = []; for (k++; k < all.length && all[k].id !== 0x0a; k++) recs.push(all[k]); if (!chartPart(recs, drawTools)) { left.add('chart sheets'); return; } seen.objects.push({ at: -1, kind: 5, chart: recs }); }
    for (k++; bd.kind === 0 && k < all.length; k++) {
      const x = all[k], v = x.v;
      if (x.id === 0x809) { deep++; if (v.getUint16(2, true) === 0x20 && deep === 1) { chart = []; const o = seen.objects.at(-1); if (o?.kind === 5 && !o.chart) o.chart = chart; } continue; } if (x.id === 0x0a) { if (!deep) break; if (!--deep) chart = null; continue; } if (deep) { if (deep === 1) chart?.push(x); continue; }
      /* (a long drawing goes on in the records after it) */ if (x.id === 0xec || (x.id === 0x3c && isDrawing)) { seen.bytes.push(x.b); drawn += x.b.length; isDrawing = true; continue; } isDrawing = false;
      try {
        const r = x.b.length >= 6 ? v.getUint16(0, true) : 0, c = x.b.length >= 6 ? v.getUint16(2, true) : 0, xf = x.b.length >= 6 ? v.getUint16(4, true) : 0;
        if (x.id === 0xfd) str(r, c, xf, sst[v.getUint32(6, true)] ?? ''); else if (x.id === 0x203) num(r, c, xf, v.getFloat64(6, true)); else if (x.id === 0x27e) num(r, c, xf, rk(v.getInt32(6, true)));
        else if (x.id === 0xbd) for (let q = 0; 4 + q * 6 + 6 <= x.b.length - 2; q++) num(r, c + q, v.getUint16(4 + q * 6, true), rk(v.getInt32(6 + q * 6, true)));
        else if (x.id === 0x201) put(r, c, `<c r="${ref(r, c)}"${S(xf)}/>`); else if (x.id === 0xbe) for (let q = 0; 4 + q * 2 + 2 <= x.b.length - 2; q++) put(r, c + q, `<c r="${ref(r, c + q)}"${S(v.getUint16(4 + q * 2, true))}/>`);
        else if (x.id === 0x205) put(r, c, x.b[7] ? `<c r="${ref(r, c)}"${S(xf)} t="e"><v>${ERR[x.b[6]] ?? '#N/A'}</v></c>` : `<c r="${ref(r, c)}"${S(xf)} t="b"><v>${x.b[6] ? 1 : 0}</v></c>`);
        else if (x.id === 0x204 || x.id === 0xd6) str(r, c, xf, textAt(x, 8, v.getUint16(6, true)).s);
        else if (x.id === 0x06) {
          const q = { r, c, xf, v: '', t: '', rgce: x.b.subarray(22, 22 + v.getUint16(20, true)), extra: x.b.subarray(22 + v.getUint16(20, true)) };
          if (v.getUint16(12, true) === 0xffff) { const kind = x.b[6]; if (kind === 0) { q.t = 'str'; asText = q; } else if (kind === 1) { q.t = 'b'; q.v = x.b[8] ? '1' : '0'; } else if (kind === 2) { q.t = 'e'; q.v = ERR[x.b[8]] ?? '#N/A'; } else q.t = 'str'; } else { const n = v.getFloat64(6, true); q.v = Number.isFinite(n) ? String(n) : '#NUM!'; if (!Number.isFinite(n)) q.t = 'e'; }
          waiting.push(q);
        } else if (x.id === 0x207) { if (asText) { asText.v = textAt(x, 2, v.getUint16(0, true), true).s; asText = null; } }
        else if (x.id === 0x4bc || x.id === 0x221) { const arr = x.id === 0x221, o = arr ? 14 : 10, n = v.getUint16(o - 2, true); const q = waiting[waiting.length - 1]; shared.push({ r: q?.r ?? -1, c: q?.c ?? -1, r1: r, r2: c, c1: x.b[4], c2: x.b[5], rgce: x.b.subarray(o, o + n), extra: x.b.subarray(o + n), array: arr }); }
        else if (x.id === 0x208) { const h = v.getUint16(6, true), f = v.getUint16(12, true); if (f & 0x40 || !(h & 0x8000)) rowPx.set(r, f & 0x20 ? 0 : (h & 0x7fff) / 15); const look = f & 0x80 && x.b.length >= 16 ? S(v.getUint16(14, true) & 0xfff) : ''; if (f & 0x60 || look) rowH.set(r, `${look ? `${look} customFormat="1"` : ''}${h & 0x8000 || !(f & 0x60) ? '' : ` ht="${(h & 0x7fff) / 20}"${f & 0x40 ? ' customHeight="1"' : ''}`}${f & 0x20 ? ' hidden="1"' : ''}`); }
        else if (x.id === 0x7d) { const a = r, z = Math.min(c, 255), f = v.getUint16(8, true); if (a <= z) for (let q = a; q <= z; q++) colPx.set(q, f & 1 ? 0 : (xf / 256) * 7 + 5); if (a <= z) cols.push(`<col min="${a + 1}" max="${z + 1}" width="${Math.round((xf / 256) * 100) / 100}" customWidth="1"${f & 1 ? ' hidden="1"' : ''}${S(v.getUint16(6, true)).replace(' s=', ' style=')}/>`); }
        else if (x.id === 0x225) { const f = v.getUint16(0, true); high = v.getUint16(2, true) / 20; usual = `${f & 1 ? ' customHeight="1"' : ''}${f & 2 ? ' zeroHeight="1"' : ''}`; } else if (x.id === 0x99) wideAll = v.getUint16(0, true) / 256;
        else if (x.id === 0x14 || x.id === 0x15) { if (x.b.length > 3) { const s = textAt(x, 2, v.getUint16(0, true)).s; if (x.id === 0x14) head = s; else foot = s; } } else if (x.id >= 0x26 && x.id <= 0x29) edge[x.id - 0x26] = Math.min(49, Math.max(0, v.getFloat64(0, true) || 0)); else if (x.id === 0x81) fit = !!(v.getUint16(0, true) & 0x100);
        else if (x.id === 0xa1) { const f = v.getUint16(10, true); if (x.b.length >= 32) [16, 24].forEach((o, i) => { edge[4 + i] = Math.min(49, Math.max(0, v.getFloat64(o, true) || 0)); }); const scale = v.getUint16(2, true); page = `${f & 4 ? '' : `${v.getUint16(0, true) < 119 ? ` paperSize="${v.getUint16(0, true) || 1}"` : ''}${scale >= 10 && scale <= 400 && scale !== 100 ? ` scale="${scale}"` : ''}`}${f & 0x80 ? ` firstPageNumber="${v.getUint16(4, true)}" useFirstPageNumber="1"` : ''}${fit ? ` fitToWidth="${v.getUint16(6, true)}" fitToHeight="${v.getUint16(8, true)}"` : ''}${f & 0x44 ? '' : ` orientation="${f & 2 ? 'portrait' : 'landscape'}"`}`; }
        else if (x.id === 0x55) base = v.getUint16(0, true); else if (x.id === 0xe5) { const n = v.getUint16(0, true); for (let q = 0; q < n && 2 + q * 8 + 8 <= x.b.length; q++) { const [a, z, l, m] = [0, 2, 4, 6].map(d => v.getUint16(2 + q * 8 + d, true)); if (z >= a && m >= l && (z > a || m > l)) merges.push(`<mergeCell ref="${ref(a, l)}:${ref(z, m)}"/>`); } }
        else if (x.id === 0x23e) { const f = r; frozen = !!(f & 8); grid = !!(f & 2); } else if (x.id === 0x41) { const cx = r, ry = c; if (frozen && (cx || ry)) pane = `<pane${cx ? ` xSplit="${cx}"` : ''}${ry ? ` ySplit="${ry}"` : ''} topLeftCell="${ref(ry, cx)}" activePane="${cx && ry ? 'bottomRight' : ry ? 'bottomLeft' : 'topRight'}" state="frozen"/>`; }
        else if (x.id === 0x12) prot = prot || r === 1 || v.getUint16(0, true) === 1;
        else if (x.id === 0x1b8) { const l = linkOf(x); if (l) { const at = `${ref(r, xf)}${r === c && xf === v.getUint16(6, true) ? '' : `:${ref(c, v.getUint16(6, true))}`}`; if (l.url) { sheetRels.push(`<Relationship Id="rId${sheetRels.length + 1}" Type="${R}/hyperlink" Target="${esc(l.url)}" TargetMode="External"/>`); links.push(`<hyperlink ref="${at}" r:id="rId${sheetRels.length}"${l.place ? ` location="${esc(l.place)}"` : ''}/>`); } else if (l.place) links.push(`<hyperlink ref="${at}" location="${esc(l.place)}"/>`); } }
        else if (x.id === 0x5d) { obj = v.getUint16(6, true); const kind = v.getUint16(4, true); if (kind === 8 || kind === 5) seen.objects.push({ at: drawn, kind }); else if (kind !== 0x19) left.add('drawn shapes and buttons'); }
        else if (x.id === 0x1b6) { const n = v.getUint16(10, true); if (n && x.cuts.length > 1) { const f = x.b[x.cuts[0]]; txo.set(obj, f & 1 ? wide(x.b.subarray(x.cuts[0] + 1, x.cuts[0] + 1 + n * 2)) : latin(x.b.subarray(x.cuts[0] + 1, x.cuts[0] + 1 + n))); } }
        else if (x.id === 0x1c) { let who = ''; try { who = textAt(x, 10, v.getUint16(8, true)).s; } catch { /* no name */ } notes.push({ r, c, id: v.getUint16(6, true), who }); }
        else if (x.id === 0x1b2 || x.id === 0x1be) left.add('drop-down lists and input rules'); else if (x.id === 0x1b0) left.add('conditional formats'); else if (x.id === 0xb0) left.add('pivot tables (their cells stay)'); else if (x.id === 0x9d) left.add('filters');
      } catch { /* (one record that is cut off: the others are read) */ left.add('some cells (the file is damaged)'); }
    }
    for (const q of waiting) {
      let f = '', attr = ''; const at = new DataView(q.rgce.buffer, q.rgce.byteOffset, q.rgce.byteLength), g = q.rgce[0] === 1 && q.rgce.length >= 5 ? shared.find(s => s.r === at.getUint16(1, true) && s.c === at.getUint16(3, true)) ?? shared.find(s => q.r >= s.r1 && q.r <= s.r2 && q.c >= s.c1 && q.c <= s.c2) : undefined;
      try {
        if (q.rgce[0] === 2) throw new NotHere();
        if (g?.array) { if (q.r === g.r1 && q.c === g.c1) { f = formula(g.rgce, g.extra, N, q); attr = ` t="array" ref="${ref(g.r1, g.c1)}:${ref(g.r2, g.c2)}"`; } } else f = formula(g ? g.rgce : q.rgce, g ? g.extra : q.extra, N, q);
      } catch { kept++; }
      put(q.r, q.c, `<c r="${ref(q.r, q.c)}"${S(q.xf)}${q.t ? ` t="${q.t}"` : ''}>${f ? `<f${attr}>${esc(f)}</f>` : ''}${q.v !== '' ? `<v>${esc(q.v)}</v>` : ''}</c>`);
    }
    const n = ++sheets; map.set(bi, n - 1); let extra = '';
    if (notes.length) {
      const l = notes.filter(q => txo.has(q.id)); if (l.length) {
        const who = [...new Set(l.map(q => q.who))]; files[`xl/comments${n}.xml`] = strToU8(`${HEAD}<comments xmlns="${NS}"><authors>${who.map(w => `<author>${esc(w)}</author>`).join('')}</authors><commentList>${l.map(q => `<comment ref="${ref(q.r, q.c)}" authorId="${who.indexOf(q.who)}"><text><r><t xml:space="preserve">${esc(txo.get(q.id)!)}</t></r></text></comment>`).join('')}</commentList></comments>`);
        files[`xl/drawings/vmlDrawing${n}.vml`] = strToU8(`<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><v:shapetype id="_x0000_t202" coordsize="21600,21600" o:spt="202" path="m,l,21600r21600,l21600,xe"/>${l.map((q, j) => `<v:shape id="_x0000_s${1025 + j}" type="#_x0000_t202" style="position:absolute;visibility:hidden" fillcolor="#ffffe1"><x:ClientData ObjectType="Note"><x:Anchor>${q.c + 1},15,${q.r},2,${q.c + 3},15,${q.r + 4},4</x:Anchor><x:AutoFill>False</x:AutoFill><x:Row>${q.r}</x:Row><x:Column>${q.c}</x:Column></x:ClientData></v:shape>`).join('')}</xml>`);
        sheetRels.push(`<Relationship Id="rIdC" Type="${R}/comments" Target="../comments${n}.xml"/>`, `<Relationship Id="rIdV" Type="${R}/vmlDrawing" Target="../drawings/vmlDrawing${n}.vml"/>`); extra = '<legacyDrawing r:id="rIdV"/>'; types.push(`<Override PartName="/xl/comments${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/>`);
      }
    }
    for (const r of rowH.keys()) if (!rows.has(r)) rows.set(r, new Map());
    const dr = sheetDrawing(n, seen, store, files, drawTools, { w: c => colPx.get(c) ?? base * 7 + 5, h: r => rowPx.get(r) ?? 17 }, left);
    if (dr.made) { sheetRels.push(`<Relationship Id="rIdD" Type="${R}/drawing" Target="../drawings/drawing${n}.xml"/>`); extra = `<drawing r:id="rIdD"/>${extra}`; types.push(...dr.types); dr.exts.forEach(e => exts.add(e)); }
    const data = [...rows].sort((a, z) => a[0] - z[0]).map(([r, m]) => `<row r="${r + 1}"${rowH.get(r) ?? ''}>${[...m].sort((a, z) => a[0] - z[0]).map(q => q[1]).join('')}</row>`).join('');
    files[`xl/worksheets/sheet${n}.xml`] = strToU8(`${HEAD}<worksheet xmlns="${NS}" xmlns:r="${R}">${fit ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : ''}<sheetViews><sheetView${grid ? '' : ' showGridLines="0"'} workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr${base !== 8.43 ? ` baseColWidth="${base}"` : ''} ${wideAll ? ` defaultColWidth="${wideAll}"` : ''} defaultRowHeight="${high}"${usual}/>${cols.length ? `<cols>${cols.join('')}</cols>` : ''}<sheetData>${data}</sheetData>${prot ? '<sheetProtection sheet="1"/>' : ''}${merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''}${links.length ? `<hyperlinks>${links.join('')}</hyperlinks>` : ''}<pageMargins left="${edge[0]}" right="${edge[1]}" top="${edge[2]}" bottom="${edge[3]}" header="${edge[4]}" footer="${edge[5]}"/>${page ? `<pageSetup${page}/>` : ''}${head || foot ? `<headerFooter>${head ? `<oddHeader>${esc(head)}</oddHeader>` : ''}${foot ? `<oddFooter>${esc(foot)}</oddFooter>` : ''}</headerFooter>` : ''}${extra}</worksheet>`);
    if (sheetRels.length) files[`xl/worksheets/_rels/sheet${n}.xml.rels`] = strToU8(`${HEAD}<Relationships xmlns="${PR}">${sheetRels.join('')}</Relationships>`);
    list.push(`<sheet name="${esc(bd.name)}" sheetId="${n}"${bd.hide ? ` state="${bd.hide === 2 ? 'veryHidden' : 'hidden'}"` : ''} r:id="rId${n}"/>`); rels.push(`<Relationship Id="rId${n}" Type="${R}/worksheet" Target="worksheets/sheet${n}.xml"/>`); types.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
  });
  if (!sheets) throw new Error('it holds no sheet with cells');
  if (kept) left.add(`${kept} ${kept === 1 ? 'formula' : 'formulas'} (${kept === 1 ? 'its cell keeps' : 'their cells keep'} the last value)`);
  const seen = new Set<string>(), dn = defined.flatMap(d => { if (!d.rgce.length || !/^(_xlnm\.(Print_Area|Print_Titles)|[\p{L}_\\][\p{L}\p{N}_.\\?]*)$/u.test(d.name)) return []; const at = d.sheet ? map.get(d.sheet - 1) : undefined, id = `${at ?? ''}!${d.name.toLowerCase()}`; if ((d.sheet && at === undefined) || seen.has(id)) return []; try { const f = formula(d.rgce, d.extra, N, { r: 0, c: 0 }); seen.add(id); return [`<definedName name="${esc(d.name)}"${at === undefined ? '' : ` localSheetId="${at}"`}${d.hide ? ' hidden="1"' : ''}>${esc(f)}</definedName>`]; } catch { return []; } });
  files['xl/workbook.xml'] = strToU8(`${HEAD}<workbook xmlns="${NS}" xmlns:r="${R}">${d1904 ? '<workbookPr date1904="1"/>' : ''}${map.get(tab) && !bounds[tab].hide ? `<bookViews><workbookView activeTab="${map.get(tab)}"/></bookViews>` : ''}<sheets>${list.join('')}</sheets>${dn.length ? `<definedNames>${dn.join('')}</definedNames>` : ''}</workbook>`);
  rels.push(`<Relationship Id="rIdS" Type="${R}/styles" Target="styles.xml"/>`); files['xl/_rels/workbook.xml.rels'] = strToU8(`${HEAD}<Relationships xmlns="${PR}">${rels.join('')}</Relationships>`);
  files['xl/styles.xml'] = strToU8(`${HEAD}<styleSheet xmlns="${NS}">${formats.size ? `<numFmts count="${formats.size}">${[...formats].map(([n, s]) => `<numFmt numFmtId="${n}" formatCode="${esc(s)}"/>`).join('')}</numFmts>` : ''}<fonts count="${Math.max(1, fonts.length)}">${fonts.join('') || '<font><sz val="10"/><name val="Arial"/></font>'}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${Math.max(1, borders.length)}">${borders.join('') || '<border><left/><right/><top/><bottom/><diagonal/></border>'}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${Math.max(1, cellXfs.length)}">${cellXfs.join('') || '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  files['_rels/.rels'] = strToU8(`${HEAD}<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  files['[Content_Types].xml'] = strToU8(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/>${[...exts].map(imageDefault).join('')}<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${types.join('')}</Types>`);
  return { bytes: zipSync(files), left: [...left] };
}

/** Where a link in a cell goes: an address, or a place in the workbook. An address that is no web or mail address is left out. */
function linkOf(x: Rec): { url?: string; place?: string } | null {
  const v = x.v; let o = 8 + 16; const flags = v.getUint32(o + 4, true); o += 8;
  const s = () => { const n = v.getUint32(o, true); o += 4; const t = wide(x.b.subarray(o, o + n * 2)); o += n * 2; return t.replace(/\0+$/, ''); };
  if (flags & 0x10) s(); if (flags & 0x80) s(); let url: string | undefined;
  if (flags & 0x100) url = s(); else if (flags & 1) { const id = x.b[o]; o += 16; if (id === 0xe0) { const n = v.getUint32(o, true); o += 4; url = wide(x.b.subarray(o, o + n)).split('\0')[0]; o += n; } else return null; }
  const place = flags & 8 ? s() : undefined;
  if (url !== undefined && !/^(https?|mailto):/i.test(url)) return null;
  return { url, place };
}
