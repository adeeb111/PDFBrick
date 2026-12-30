// Windows' own drawings, WMF and EMF, as SVG: the pictures older Office files are full of (clip art, equations, the
// picture of an embedded object). Read from Microsoft's published descriptions ([MS-WMF], [MS-EMF], [MS-ODRAW]); the
// file is only read, nothing in it runs. A drawing whose content is only EMF+ records is not read, and says so by null.
import { gunzipUpTo, unzlibUpTo } from '../formats/unzlib';

const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8190) s += btoa(String.fromCharCode(...b.subarray(i, i + 8190))); return s; };
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
const rgb = (n: number) => `#${[n & 255, (n >> 8) & 255, (n >> 16) & 255].map(x => x.toString(16).padStart(2, '0')).join('')}`;
const r2 = (n: number) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);

/** A bitmap without its file header (a DIB) as a .bmp file. */
export function dibToBmp(dib: Uint8Array, pixels?: Uint8Array): Uint8Array | null {
  if (dib.length < 12) return null;
  const v = new DataView(dib.buffer, dib.byteOffset, dib.length), hd = v.getUint32(0, true); let colours = 0;
  if (hd === 12) { const bits = v.getUint16(10, true); colours = bits <= 8 ? 3 * (1 << bits) : 0; }
  else if (hd >= 40 && hd <= dib.length) { const bits = v.getUint16(14, true), comp = v.getUint32(16, true), used = v.getUint32(32, true); colours = 4 * (used || (bits <= 8 ? 1 << bits : 0)) + (hd === 40 && comp === 3 ? 12 : 0); }
  else return null;
  const start = hd + colours; if (start > dib.length || colours > 5000) return null;
  const head = dib.subarray(0, pixels ? start : dib.length), px = pixels ?? new Uint8Array(0), out = new Uint8Array(14 + head.length + px.length), o = new DataView(out.buffer);
  out[0] = 0x42; out[1] = 0x4d; o.setUint32(2, out.length, true); o.setUint32(10, 14 + start, true); out.set(head, 14); out.set(px, 14 + head.length); return out;
}

/** A 32-bit .bmp whose fourth byte says how solid each point is (colours already dimmed by it), so that browsers see it. */
function seeThrough(bmp: Uint8Array): Uint8Array {
  const v = new DataView(bmp.buffer, bmp.byteOffset, bmp.length); if (v.getUint16(28, true) !== 32) return bmp; const px = bmp.subarray(v.getUint32(10, true)), out = new Uint8Array(122 + px.length), o = new DataView(out.buffer);
  out.set(bmp.subarray(0, 54)); out.set(px, 122); o.setUint32(2, out.length, true); o.setUint32(10, 122, true); o.setUint32(14, 108, true); o.setUint32(30, 3, true); o.setUint32(46, 0, true); o.setUint32(50, 0, true); [0xff0000, 0xff00, 0xff, 0xff000000].forEach((m, k) => o.setUint32(54 + k * 4, m, true)); o.setUint32(70, 0x73524742, true);
  for (let k = 122; k + 3 < out.length; k += 4) { const a = out[k + 3]; if (a && a < 255) for (let c = 0; c < 3; c++) out[k + c] = Math.min(255, Math.round((out[k + c] * 255) / a)); } return out;
}

type M = [number, number, number, number, number, number];
/** `b` first, then `a`. */
const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
interface Pen { c: number; w: number; style: number; thin: boolean }
interface Font { h: number; bold: boolean; italic: boolean; under: boolean; strike: boolean; face: string; turn: number}
type Thing = { pen: Pen | null } | { brush: string | null } | { font: Font } | { other: true };
interface State { wo: [number, number]; we: [number, number]; vo: [number, number]; ve: [number, number]; world: M; pen: Pen | null; brush: string | null; font: Font; ink: number; paper: number; clear: boolean; align: number; even: boolean; at: [number, number]; clip: string }
const FONT: Font = { h: 12, bold: false, italic: false, under: false, strike: false, face: 'Arial', turn: 0 };
/** GDI's own pens, brushes and fonts, by number. */
const stock = (n: number): Thing => { n &= 0xff; const g = [0xffffff, 0xc0c0c0, 0x808080, 0x404040, 0]; return n <= 4 ? { brush: rgb(g[n]) } : n === 5 ? { brush: null } : n === 6 || n === 7 ? { pen: { c: n === 6 ? 0xffffff : 0, w: 1, style: 0, thin: true } } : n === 8 ? { pen: null } : n >= 10 && n <= 17 ? { font: FONT } : { other: true }; };
/** A hatched or patterned brush is painted in a lighter tone of its colour. */
const lighter = (c: number) => { const f = (x: number) => Math.round(255 - (255 - x) * 0.45); return rgb(f(c & 255) | (f((c >> 8) & 255) << 8) | (f((c >> 16) & 255) << 16)); };

class Drawing {
  out: string[] = []; defs: string[] = []; drew = 0; things = new Map<number, Thing>(); saved: State[] = []; path: string | null = null; open = false; size = 0;
  s: State = { wo: [0, 0], we: [1, 1], vo: [0, 0], ve: [1, 1], world: [1, 0, 0, 1, 0, 0], pen: { c: 0, w: 1, style: 0, thin: true }, brush: '#ffffff', font: FONT, ink: 0, paper: 0xffffff, clear: false, align: 0, even: true, at: [0, 0], clip: '' };
  put(x: string) { if ((this.size += x.length) > 24_000_000) throw new Error('large'); this.out.push(x); this.drew++; }
  m(): M { const { wo, we, vo, ve, world } = this.s, sx = ve[0] / (we[0] || 1), sy = ve[1] / (we[1] || 1); return mul([sx, 0, 0, sy, vo[0] - wo[0] * sx, vo[1] - wo[1] * sy], world); }
  p(x: number, y: number): [number, number] { const m = this.m(); return [r2(m[0] * x + m[2] * y + m[4]), r2(m[1] * x + m[3] * y + m[5])]; }
  scale() { const m = this.m(); return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1; }
  stroke() { const n = this.s.pen; if (!n) return ' stroke="none"'; const w = Math.max(n.thin ? 0 : 0.5, r2(n.w * this.scale())), d = [[], [6, 3], [2, 2], [6, 2, 2, 2], [6, 2, 2, 2, 2, 2]][n.style & 15] ?? []; const cap = (n.style >> 8) & 15, join = (n.style >> 12) & 15;
    return ` stroke="${rgb(n.c)}" ${w < 1 ? 'stroke-width="1" vector-effect="non-scaling-stroke"' : `stroke-width="${w}"`}${d.length ? ` stroke-dasharray="${d.map(x => r2(x * Math.max(1, w))).join(' ')}"` : ''} stroke-linecap="${['round', 'square', 'butt'][cap] ?? 'round'}" stroke-linejoin="${['round', 'bevel', 'miter'][join] ?? 'round'}"`; }
  fill() { return this.s.brush ? ` fill="${this.s.brush}"${this.s.even ? ' fill-rule="evenodd"' : ''}` : ' fill="none"'; }
  shape(d: string, fill: boolean, line = true) { if (!d) return; if (this.path !== null) { this.path += d; return; } if ((!fill || !this.s.brush) && (!line || !this.s.pen)) return; this.put(`<path d="${d}"${fill ? this.fill() : ' fill="none"'}${line ? this.stroke() : ' stroke="none"'}${this.s.clip}/>`); }
  poly(pts: [number, number][], close: boolean) { return pts.length < 2 ? '' : `M${pts.map(q => this.p(...q).join(' ')).join('L')}${close ? 'Z' : ''}`; }
  bezier(pts: [number, number][], from?: [number, number]) { const l = from ? [from, ...pts] : pts; if (l.length < 4) return ''; let d = `M${this.p(...l[0]).join(' ')}`; for (let i = 1; i + 2 < l.length; i += 3) d += `C${[l[i], l[i + 1], l[i + 2]].map(q => this.p(...q).join(' ')).join(' ')}`; return d; }
  rect(l: number, t: number, r: number, b: number) { return this.poly([[l, t], [r, t], [r, b], [l, b]], true); }
  /** An ellipse, or the part of one from one point round to another (against the clock, as GDI draws). */
  round(l: number, t: number, r: number, b: number, part?: { a: [number, number]; z: [number, number]; how: 'arc' | 'pie' | 'chord' }) {
    const cx = (l + r) / 2, cy = (t + b) / 2, rx = Math.abs(r - l) / 2, ry = Math.abs(b - t) / 2; if (!rx || !ry) return ''; let from = 0, sweep = -2 * Math.PI;
    if (part) { const ang = (q: [number, number]) => Math.atan2((q[1] - cy) / ry, (q[0] - cx) / rx); from = ang(part.a); sweep = ang(part.z) - from; const flip = this.m(); const back = flip[0] * flip[3] - flip[1] * flip[2] < 0; if (!back) { while (sweep >= 0) sweep -= 2 * Math.PI; } else while (sweep <= 0) sweep += 2 * Math.PI; }
    const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9)), st = sweep / n, k = (4 / 3) * Math.tan(st / 4), at = (a: number): [number, number] => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)], l2: [number, number][] = [at(from)];
    for (let i = 0; i < n; i++) { const a = from + i * st, z = a + st, p = at(a), q = at(z); l2.push([p[0] - k * rx * Math.sin(a), p[1] + k * ry * Math.cos(a)], [q[0] + k * rx * Math.sin(z), q[1] - k * ry * Math.cos(z)], q); }
    const d = this.bezier(l2); return !part ? `${d}Z` : part.how === 'arc' ? d : part.how === 'chord' ? `${d}Z` : `${d}L${this.p(cx, cy).join(' ')}Z`;
  }
  roundRect(l: number, t: number, r: number, b: number, w: number, h: number) {
    const x = Math.min(Math.abs(w) / 2, Math.abs(r - l) / 2), y = Math.min(Math.abs(h) / 2, Math.abs(b - t) / 2), k = 0.5523; if (!x || !y) return this.rect(l, t, r, b); [l, r] = [Math.min(l, r), Math.max(l, r)]; [t, b] = [Math.min(t, b), Math.max(t, b)];
    const P = (a: number, c: number) => this.p(a, c).join(' '), C = (...q: number[]) => `C${P(q[0], q[1])} ${P(q[2], q[3])} ${P(q[4], q[5])}`;
    return `M${P(l + x, t)}L${P(r - x, t)}${C(r - x + k * x, t, r, t + y - k * y, r, t + y)}L${P(r, b - y)}${C(r, b - y + k * y, r - x + k * x, b, r - x, b)}L${P(l + x, b)}${C(l + x - k * x, b, l, b - y + k * y, l, b - y)}L${P(l, t + y)}${C(l, t + y - k * y, l + x - k * x, t, l + x, t)}Z`;
  }
  clipTo(d: string, fresh = false) { if (!d) { this.s.clip = ''; return; } const id = `c${this.defs.length}`; if (this.defs.length > 20000) return; this.defs.push(`<clipPath id="${id}"${fresh ? '' : this.s.clip}><path d="${d}"${this.s.even ? ' clip-rule="evenodd"' : ''}/></clipPath>`); this.s.clip = ` clip-path="url(#${id})"`; }
  text(x: number, y: number, s: string, dx: number[] | null) {
    if (this.path !== null) return; const f = this.s.font, al = this.s.align; if (al & 1) { [x, y] = this.s.at; /* (text that goes on where the last ended) */ this.s.at = [x + (dx ? dx.reduce((a, c) => a + c, 0) : s.length * Math.abs(f.h) * 0.5), y]; }
    const m = this.m(), hx = Math.hypot(m[0], m[1]), k = Math.hypot(m[2], m[3]) || 1, size = Math.max(1, Math.abs(f.h) * k * (f.h > 0 ? 0.87 : 1)), turn = -f.turn / 10 + (Math.atan2(m[1], m[0]) * 180) / Math.PI * (m[0] < 0 ? 0 : 1);
    if (!s.trim()) return; const [px, py] = this.p(x, y), wide = dx ? dx.reduce((a, c) => a + c, 0) * hx : 0, h = al & 6, v = al & 24, base = v === 24 ? 0 : v === 8 ? -0.21 * size : 0.9 * size;
    /* (turned text drops below its point across its own line) */
    const a = (turn * Math.PI) / 180, X = r2(px - Math.sin(a) * base), Y = r2(py + Math.cos(a) * base), face = f.face.replace(/[^\w .\-\u00c0-\uffff]/g, '') || 'Arial', gen = /times|roman|serif|georgia|garamond|cambria|symbol/i.test(face) && !/sans/i.test(face) ? 'serif' : /courier|mono|consol/i.test(face) ? 'monospace' : 'sans-serif';
    /* each letter stands where the file puts it (formulas are drawn so); joined scripts are kept whole and fitted */
    const each = dx && dx.length === s.length && s.length > 1 && !/[\u0590-\u08ff\u0900-\u0dff]/.test(s), len = !each && wide > 0 && s.length > 1 ? ` textLength="${r2(wide)}" lengthAdjust="spacingAndGlyphs"` : ''; let sum = X - (each ? (h === 6 ? wide / 2 : h === 2 ? wide : 0) : 0); const xs = each ? dx!.map(q => { const o = r2(sum); sum += q * hx; return o; }).join(' ') : X;
    this.put(`<text x="${xs}" y="${Y}" font-family="${esc(face)}, ${gen}" font-size="${r2(size)}" fill="${rgb(this.s.ink)}"${f.bold ? ' font-weight="bold"' : ''}${f.italic ? ' font-style="italic"' : ''}${f.under || f.strike ? ` text-decoration="${[f.under && 'underline', f.strike && 'line-through'].filter(Boolean).join(' ')}"` : ''}${each ? '' : h === 6 ? ' text-anchor="middle"' : h === 2 ? ' text-anchor="end"' : ''}${Math.abs(turn) > 0.01 ? ` transform="rotate(${r2(turn)} ${X} ${Y})"` : ''}${len} xml:space="preserve"${this.s.clip}>${esc(s)}</text>`);
  }
  image(bmp: Uint8Array | null, x: number, y: number, w: number, h: number, cut?: [number, number, number, number], rop = 0) {
    if (!bmp || !w || !h) return; const v = new DataView(bmp.buffer, bmp.byteOffset), hd = v.getUint32(14, true), W = hd === 12 ? v.getUint16(18, true) : Math.abs(v.getInt32(18, true)), H = hd === 12 ? v.getUint16(20, true) : Math.abs(v.getInt32(22, true)); if (!W || !H) return;
    let c = cut ?? [0, 0, W, H]; if (c[2] <= 0 || c[3] <= 0) c = [0, 0, W, H]; const m = this.m(), whole = c[0] <= 0 && c[1] <= 0 && c[2] >= W && c[3] >= H, href = `data:image/bmp;base64,${b64(bmp)}`;
    const t = `transform="matrix(${mul(m, [w / c[2], 0, 0, h / c[3], x, y]).map(q => Math.round(q * 1e6) / 1e6).join(' ')})"`, im = `<image x="${whole ? 0 : -c[0]}" y="${whole ? 0 : -c[1]}" width="${W}" height="${H}" preserveAspectRatio="none" href="${href}"/>`;
    /* a mask laid down first and the picture over it, as icons are drawn */ const mix = rop === 0x8800c6 ? ' style="mix-blend-mode:multiply"' : rop === 0x660046 || rop === 0xee0086 ? ' style="mix-blend-mode:screen"' : '';
    this.put(`<g${this.s.clip}${mix}><g ${t}>${whole ? im : `<svg x="0" y="0" width="${c[2]}" height="${c[3]}" overflow="hidden">${im}</svg>`}</g></g>`);
  }
  /** What a raster operation without a picture paints: black, white or the brush. */
  paint(x: number, y: number, w: number, h: number, rop: number) { const c = rop === 0x42 ? '#000000' : rop === 0xff0062 ? '#ffffff' : rop === 0xf00021 ? this.s.brush : null; if (c && w && h) this.put(`<path d="${this.rect(x, y, x + w, y + h)}" fill="${c}"${this.s.clip}/>`); }
  use(t: Thing | undefined) { if (!t) return; if ('pen' in t) this.s.pen = t.pen; else if ('brush' in t) this.s.brush = t.brush; else if ('font' in t) this.s.font = t.font; }
  save() { if (this.saved.length < 2000) this.saved.push({ ...this.s }); }
  back(n: number) { let k = n < 0 ? -n : Math.max(1, this.saved.length - n + 1), s: State | undefined; while (k-- > 0 && this.saved.length) s = this.saved.pop(); if (s) this.s = s; }
  svg(box: [number, number, number, number], w: number, h: number) { return `<svg xmlns="http://www.w3.org/2000/svg" width="${r2(w)}" height="${r2(h)}" viewBox="${box.map(r2).join(' ')}" preserveAspectRatio="none">${this.defs.length ? `<defs>${this.defs.join('')}</defs>` : ''}${this.out.join('')}</svg>`; }
}
/** The size to draw at: as large as given, at least 32 and at most 2000 a side. */
const fit = (w: number, h: number): [number, number] => { const k = Math.min(2000 / Math.max(w, h, 1), Math.max(1, 32 / Math.max(w, h, 1))); return [Math.max(1, w * k), Math.max(1, h * k)]; };
const CODE: Record<number, string> = { 128: 'shift_jis', 129: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254', 163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250' };
/** Letters of the Symbol font as the characters they show. */
const SYM = 'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ', sym = (n: number) => (n >= 65 && n <= 90 ? SYM[n - 65] : n >= 97 && n <= 122 ? 'αβχδεφγηιϕκλμνοπθρστυϖωξψζ'[n - 97] : ({ 0x22: '∀', 0x24: '∃', 0x27: '∋', 0x2a: '∗', 0x2d: '−', 0x40: '≅', 0x5c: '∴', 0x5e: '⊥', 0xa3: '≤', 0xa5: '∞', 0xab: '↔', 0xac: '←', 0xad: '↑', 0xae: '→', 0xaf: '↓', 0xb0: '°', 0xb1: '±', 0xb3: '≥', 0xb4: '×', 0xb5: '∝', 0xb6: '∂', 0xb7: '•', 0xb8: '÷', 0xb9: '≠', 0xba: '≡', 0xbb: '≈', 0xbc: '…', 0xc5: '⊕', 0xc7: '∩', 0xc8: '∪', 0xce: '∈', 0xd0: '∠', 0xd1: '∇', 0xd5: '∏', 0xd6: '√', 0xd7: '⋅', 0xdb: '⇔', 0xdc: '⇐', 0xde: '⇒', 0xe5: '∑', 0xf2: '∫', 0xe6: '⎛', 0xe7: '⎜', 0xe8: '⎝', 0xf6: '⎞', 0xf7: '⎟', 0xf8: '⎠', 0xe9: '⎡', 0xea: '⎢', 0xeb: '⎣', 0xf9: '⎤', 0xfa: '⎥', 0xfb: '⎦' } as Record<number, string>)[n] ?? String.fromCharCode(n));

/** A .wmf as SVG; `size` in pixels when the picture's place gives it. */
function wmf(b: Uint8Array, size?: [number, number]): string | null {
  const v = new DataView(b.buffer, b.byteOffset, b.length), D = new Drawing(); let at = 0, inch = 0, box: [number, number, number, number] | null = null;
  if (v.getUint32(0, true) === 0x9ac6cdd7) { const q = [6, 8, 10, 12].map(o => v.getInt16(o, true)); box = [q[0], q[1], q[2] - q[0], q[3] - q[1]]; inch = v.getUint16(14, true); at = 22; }
  if (v.getUint16(at + 2, true) !== 9) return null; at += 18;
  if (box && box[2] && box[3]) { D.s.wo = [box[0], box[1]]; D.s.we = [box[2], box[3]]; D.s.ve = [Math.abs(box[2]), Math.abs(box[3])]; } else box = null;
  /* (without a box of its own, the first window is the picture; before one is set, the numbers are pixels) */
  /* (`free`: no place before it is empty) */
  let first = true, free = 0; const charset = new WeakMap<Font, number>(), add = (t: Thing) => { while (D.things.has(free)) free++; D.things.set(free, t); };
  while (at + 6 <= b.length) {
    const n = v.getUint32(at, true) * 2, f = v.getUint16(at + 4, true); if (n < 6 || at + n > b.length) break; const a = at + 6, cnt = (n - 6) / 2, i = (k: number) => (k < cnt ? v.getInt16(a + k * 2, true) : 0), u = (k: number) => (k < cnt ? v.getUint16(a + k * 2, true) : 0), u4 = (k: number) => (k + 1 < cnt ? v.getUint32(a + k * 2, true) : 0); at += n;
    const pts = (k: number, c: number): [number, number][] => Array.from({ length: Math.max(0, Math.min(c, (cnt - k) >> 1)) }, (_, q) => [i(k + q * 2), i(k + q * 2 + 1)]);
    const dib = (k: number) => dibToBmp(b.subarray(a + k * 2, a + n - 6));
    switch (f) {
      case 0: at = b.length; break;
      case 0x020b: D.s.wo = [i(1), i(0)]; break;
      case 0x020c: { const e: [number, number] = [i(1) || 1, i(0) || 1]; D.s.we = e; if (first && !box) D.s.ve = [Math.abs(e[0]), Math.abs(e[1])]; first = false; break; }
      case 0x020f: D.s.wo = [D.s.wo[0] + i(1), D.s.wo[1] + i(0)]; break;
      case 0x0410: D.s.we = [(D.s.we[0] * i(3)) / (i(2) || 1), (D.s.we[1] * i(1)) / (i(0) || 1)]; break;
      case 0x0102: D.s.clear = u(0) === 1; break; case 0x0106: D.s.even = u(0) !== 2; break; case 0x012e: D.s.align = u(0); break; case 0x0201: D.s.paper = u4(0); break; case 0x0209: D.s.ink = u4(0); break;
      case 0x001e: D.save(); break; case 0x0127: D.back(i(0)); break;
      case 0x012d: D.use(D.things.get(u(0))); break; case 0x01f0: D.things.delete(u(0)); free = Math.min(free, u(0)); break;
      case 0x02fa: { const st = u(0); add({ pen: (st & 15) === 5 ? null : { c: u4(3), w: Math.abs(i(1)), style: st, thin: Math.abs(i(1)) <= 1 } }); break; }
      case 0x02fc: { const st = u(0); add({ brush: st === 1 ? null : st === 2 ? lighter(u4(1)) : rgb(u4(1)) }); break; }
      case 0x02fb: { const o = a + 18, e = Math.min(a + n - 6, o + 32); let z = o; while (z < e && b[z]) z++; const cs = b[a + 13], fo: Font = { h: i(0) || 12, turn: i(2), bold: u(4) >= 600, italic: !!b[a + 10], under: !!b[a + 11], strike: !!b[a + 12], face: new TextDecoder(CODE[cs] ?? 'windows-1252').decode(b.subarray(o, z)) }; charset.set(fo, cs); add({ font: fo }); break; }
      case 0x0142: case 0x01f9: add({ brush: '#c8ccd2' }); break;
      case 0x00f7: case 0x06ff: add({ other: true }); break;
      case 0x0214: D.s.at = [i(1), i(0)]; break; case 0x0213: D.shape(D.poly([D.s.at, [i(1), i(0)]], false), false); D.s.at = [i(1), i(0)]; break;
      case 0x0324: D.shape(D.poly(pts(1, u(0)), true), true); break; case 0x0325: D.shape(D.poly(pts(1, u(0)), false), false); break;
      case 0x0538: { const c = u(0); let k = 1 + c, d = ''; for (let q = 0; q < c && q < cnt; q++) { d += D.poly(pts(k, u(1 + q)), true); k += u(1 + q) * 2; } D.shape(d, true); break; }
      case 0x041b: D.shape(D.rect(i(3), i(2), i(1), i(0)), true); break; case 0x061c: D.shape(D.roundRect(i(5), i(4), i(3), i(2), i(1), i(0)), true); break;
      case 0x0418: D.shape(D.round(i(3), i(2), i(1), i(0)), true); break;
      case 0x0817: case 0x081a: case 0x0830: D.shape(D.round(i(7), i(6), i(5), i(4), { a: [i(3), i(2)], z: [i(1), i(0)], how: f === 0x0817 ? 'arc' : f === 0x081a ? 'pie' : 'chord' }), f !== 0x0817); break;
      case 0x0416: D.clipTo(D.rect(i(3), i(2), i(1), i(0))); break; case 0x012c: if (!u(0)) D.s.clip = ''; break;
      case 0x061d: D.paint(i(5), i(4), i(3), i(2), u4(0)); break;
      case 0x0521: case 0x0a32: {
        const ext = f === 0x0a32, c = ext ? u(2) : u(0), o = ext ? 4 + (u(3) & 6 ? 4 : 0) : 1, raw = b.subarray(a + o * 2, Math.min(a + n - 6, a + o * 2 + c)), fo = D.s.font, s = /^symbol/i.test(fo.face) ? [...raw].map(sym).join('') : new TextDecoder(CODE[charset.get(fo) ?? 0] ?? 'windows-1252').decode(raw), k = o + ((c + 1) >> 1);
        const [y, x] = ext ? [i(0), i(1)] : [i(k), i(k + 1)]; if (ext && u(3) & 2) D.put(`<path d="${D.rect(i(4), i(5), i(6), i(7))}" fill="${rgb(D.s.paper)}"${D.s.clip}/>`);
        let dx = ext && k + c <= cnt ? Array.from({ length: c }, (_, q) => i(k + q)) : null;
        /* (East Asian letters of two bytes have two widths) */ if (dx && s.length !== c) { const w: number[] = []; let q = 0; for (const x of s) { const two = x > '\u007f' && !(x >= '\uff61' && x <= '\uff9f'); w.push(dx.slice(q, q + (two ? 2 : 1)).reduce((m, z) => m + z, 0)); q += two ? 2 : 1; } if (q === c) dx = w; }
        D.text(x, y, s, dx); break;
      }
      case 0x0f43: D.image(dib(11), i(10), i(9), i(8), i(7), [i(6), i(5), i(4), i(3)], u4(0)); break;
      case 0x0b41: if (cnt > 11) D.image(dib(10), i(9), i(8), i(7), i(6), [i(5), i(4), i(3), i(2)], u4(0)); else D.paint(i(9), i(8), i(7), i(6), u4(0)); break;
      case 0x0940: if (cnt > 9) D.image(dib(8), i(7), i(6), i(5), i(4), [i(3), i(2), i(5), i(4)], u4(0)); else D.paint(i(8), i(7), i(6), i(5), u4(0)); break;
      case 0x0d33: D.image(dib(9), i(8), i(7), i(6), i(5), [i(4), i(3), i(2), i(1)]); break;
    }
  }
  if (!D.drew) return null;
  const w = box ? Math.abs(box[2]) : D.s.ve[0], h = box ? Math.abs(box[3]) : D.s.ve[1]; if (w <= 1 || h <= 1) return null;
  return D.svg([0, 0, w, h], ...fit(size?.[0] || (inch ? (w * 96) / inch : w), size?.[1] || (inch ? (h * 96) / inch : h)));
}

/** An .emf as SVG. */
function emf(b: Uint8Array, size?: [number, number]): string | null {
  const v = new DataView(b.buffer, b.byteOffset, b.length); if (b.length < 88 || v.getUint32(40, true) !== 0x464d4520) return null;
  const D = new Drawing(), I = (o: number) => (o + 4 <= b.length ? v.getInt32(o, true) : 0), U = (o: number) => (o + 4 <= b.length ? v.getUint32(o, true) : 0), F = (o: number) => (o + 4 <= b.length ? v.getFloat32(o, true) : 0);
  const dev = [I(72), I(76)], mm = [I(80), I(84)], fr = [24, 28, 32, 36].map(I), bd = [8, 12, 16, 20].map(I); let box: [number, number, number, number] = [(fr[0] / 100) * (dev[0] / (mm[0] || 1)), (fr[1] / 100) * (dev[1] / (mm[1] || 1)), ((fr[2] - fr[0]) / 100) * (dev[0] / (mm[0] || 1)), ((fr[3] - fr[1]) / 100) * (dev[1] / (mm[1] || 1))];
  if (!(box[2] > 0.5 && box[3] > 0.5)) box = [bd[0], bd[1], bd[2] - bd[0] + 1, bd[3] - bd[1] + 1]; if (!(box[2] > 0.5 && box[3] > 0.5)) return null;
  let mode = 1; const metric = () => { /* the fixed measures: 0.1 mm, 0.01 mm, 0.01 in, 0.001 in, a twentieth of a point; y goes up */ const k = [0, 0, 0.1, 0.01, 0.254, 0.0254, 25.4 / 1440][mode] ?? 0; if (k) { D.s.we = [1, 1]; D.s.ve = [(k * dev[0]) / (mm[0] || 1), (-k * dev[1]) / (mm[1] || 1)]; } else if (mode === 1) { D.s.we = [1, 1]; D.s.ve = [1, 1]; } };
  let at = 0;
  while (at + 8 <= b.length) {
    const t = U(at), n = U(at + 4), a = at; if (n < 8 || at + n > b.length) break; at += n;
    const P = (o: number): [number, number] => [I(o), I(o + 4)], big = (o: number, c: number): [number, number][] => Array.from({ length: Math.max(0, Math.min(c, (a + n - o) >> 3)) }, (_, k) => P(o + k * 8)), small = (o: number, c: number): [number, number][] => Array.from({ length: Math.max(0, Math.min(c, (a + n - o) >> 2)) }, (_, k) => [v.getInt16(o + k * 4, true), v.getInt16(o + k * 4 + 2, true)]);
    const pts = (short: boolean) => (short ? small : big)(a + 28, U(a + 24)), R = (o: number) => D.rect(I(o), I(o + 4), I(o + 8), I(o + 12));
    /* a figure that goes on in a path starts where the last one ended */
    const join = (d: string) => { if (D.path !== null && D.open) D.path += d.replace(/^M[^LCM]*/, ''); else D.shape(d, false); if (D.path !== null) D.open = true; };
    const pic = (hd: number, hn: number, bo: number, bn: number) => (hn && hd + hn <= n ? dibToBmp(b.subarray(a + hd, a + hd + hn), b.subarray(a + bo, Math.min(a + n, a + bo + bn))) : null);
    switch (t) {
      case 14: at = b.length; break;
      case 9: /* (only the two free measures have a window) */ if (mode >= 7) D.s.we = [I(a + 8) || 1, I(a + 12) || 1]; break; case 10: D.s.wo = P(a + 8); break; case 11: if (mode >= 7) D.s.ve = [I(a + 8) || 1, I(a + 12) || 1]; break; case 12: D.s.vo = P(a + 8); break;
      case 17: mode = U(a + 8); metric(); break; case 18: D.s.clear = U(a + 8) === 1; break; case 19: D.s.even = U(a + 8) !== 2; break; case 22: D.s.align = U(a + 8); break; case 24: D.s.ink = U(a + 8); break; case 25: D.s.paper = U(a + 8); break;
      case 31: D.s.ve = [(D.s.ve[0] * I(a + 8)) / (I(a + 12) || 1), (D.s.ve[1] * I(a + 16)) / (I(a + 20) || 1)]; break; case 32: D.s.we = [(D.s.we[0] * I(a + 8)) / (I(a + 12) || 1), (D.s.we[1] * I(a + 16)) / (I(a + 20) || 1)]; break;
      case 33: D.save(); break; case 34: D.back(I(a + 8)); break;
      case 35: case 36: { const w = [0, 4, 8, 12, 16, 20].map(k => F(a + 8 + k)) as M, how = t === 35 ? 4 : U(a + 32); D.s.world = how === 1 ? [1, 0, 0, 1, 0, 0] : how === 2 ? mul(D.s.world, w) : how === 3 ? mul(w, D.s.world) : w; break; }
      case 37: { const k = U(a + 8); D.use(k & 0x80000000 ? stock(k & 0x7fffffff) : D.things.get(k)); break; } case 40: D.things.delete(U(a + 8)); break;
      case 38: { const st = U(a + 12); D.things.set(U(a + 8), { pen: (st & 15) === 5 ? null : { c: U(a + 24), w: Math.abs(I(a + 16)), style: st, thin: Math.abs(I(a + 16)) <= 1 } }); break; }
      case 95: { const st = U(a + 28), w = U(a + 32); D.things.set(U(a + 8), { pen: (st & 15) === 5 ? null : { c: U(a + 40), w, style: st, thin: !(st & 0x10000) || w <= 1 } }); break; }
      case 39: { const st = U(a + 12); D.things.set(U(a + 8), { brush: st === 1 ? null : st === 2 ? lighter(U(a + 16)) : rgb(U(a + 16)) }); break; } case 93: case 94: D.things.set(U(a + 8), { brush: '#c8ccd2' }); break;
      case 82: { let face = ''; for (let o = a + 40; o < a + 104 && o + 2 <= a + n; o += 2) { const c = v.getUint16(o, true); if (!c) break; face += String.fromCharCode(c); } D.things.set(U(a + 8), { font: { h: I(a + 12) || 12, turn: I(a + 20), bold: I(a + 28) >= 600, italic: !!b[a + 32], under: !!b[a + 33], strike: !!b[a + 34], face } }); break; }
      case 27: D.s.at = P(a + 8); if (D.path !== null) { D.path += `M${D.p(...D.s.at).join(' ')}`; D.open = true; } break; case 54: join(D.poly([D.s.at, P(a + 8)], false)); D.s.at = P(a + 8); break;
      case 2: case 85: D.shape(D.bezier(pts(t === 85)), false); break; case 3: case 86: D.shape(D.poly(pts(t === 86), true), true); break; case 4: case 87: D.shape(D.poly(pts(t === 87), false), false); break;
      case 5: case 88: { const l = pts(t === 88); join(D.bezier(l, D.s.at)); if (l.length) D.s.at = l[l.length - 1]; break; } case 6: case 89: { const l = pts(t === 89); join(D.poly([D.s.at, ...l], false)); if (l.length) D.s.at = l[l.length - 1]; break; }
      case 7: case 8: case 90: case 91: { const c = Math.min(U(a + 24), n >> 2), short = t >= 90; let o = a + 32 + c * 4, d = ''; for (let k = 0; k < c; k++) { const m = U(a + 32 + k * 4); d += D.poly((short ? small : big)(o, m), t === 8 || t === 91); o += m * (short ? 4 : 8); if (o > a + n) break; } D.shape(d, t === 8 || t === 91); break; }
      case 43: D.shape(R(a + 8), true); break; case 44: D.shape(D.roundRect(I(a + 8), I(a + 12), I(a + 16), I(a + 20), I(a + 24), I(a + 28)), true); break; case 42: D.shape(D.round(I(a + 8), I(a + 12), I(a + 16), I(a + 20)), true); break;
      case 45: case 46: case 47: case 55: D.shape(D.round(I(a + 8), I(a + 12), I(a + 16), I(a + 20), { a: P(a + 24), z: P(a + 32), how: t === 46 ? 'chord' : t === 47 ? 'pie' : 'arc' }), t === 46 || t === 47); break;
      case 59: D.path = ''; D.open = false; break; case 60: case 68: if (t === 68) D.path = null; break; case 61: if (D.path) { D.path += 'Z'; D.open = false; } break;
      case 62: case 63: case 64: { const d = D.path; D.path = null; if (d) D.shape(d, t !== 64, t !== 62); break; } case 67: { const d = D.path; D.path = null; if (d) D.clipTo(d, U(a + 8) === 5); break; }
      case 30: D.clipTo(R(a + 8)); break;
      case 75: { /* a clip made of rectangles, in the picture's own points */ const c = U(a + 8), how = U(a + 12); if (!c) { D.s.clip = ''; break; } if (how !== 5 && how !== 1) break; const k = Math.min(U(a + 24), 4000); let d = ''; for (let q = 0; q < k && a + 48 + q * 16 + 16 <= a + n; q++) { const [l, tp, r, bt] = [0, 4, 8, 12].map(z => I(a + 48 + q * 16 + z)); d += `M${l} ${tp}L${r} ${tp}L${r} ${bt}L${l} ${bt}Z`; } if (d) D.clipTo(d, how === 5); break; }
      case 83: case 84: { const c = U(a + 44), off = U(a + 48), opt = U(a + 52), dx = U(a + 72), wide = t === 84; let s = ''; if (opt & 0x10) break; if (c > n) break;
        for (let k = 0; k < c && a + off + k * (wide ? 2 : 1) < a + n; k++) s += wide ? String.fromCharCode(v.getUint16(a + off + k * 2, true)) : String.fromCharCode(b[a + off + k]); if (/^symbol/i.test(D.s.font.face)) s = [...s].map(x => sym(x.charCodeAt(0) & 0xff)).join('');
        if (opt & 2) D.put(`<path d="${R(a + 56)}" fill="${rgb(D.s.paper)}"${D.s.clip}/>`); D.text(I(a + 36), I(a + 40), s, dx && dx + c * 4 <= n ? Array.from({ length: c }, (_, k) => I(a + dx + k * 4)) : null); break; }
      case 76: { const im = pic(U(a + 84), U(a + 88), U(a + 92), U(a + 96)); if (im) D.image(im, I(a + 24), I(a + 28), I(a + 32), I(a + 36), [I(a + 44), I(a + 48), I(a + 32), I(a + 36)], U(a + 40)); else D.paint(I(a + 24), I(a + 28), I(a + 32), I(a + 36), U(a + 40)); break; }
      case 77: { const im = pic(U(a + 84), U(a + 88), U(a + 92), U(a + 96)); if (im) D.image(im, I(a + 24), I(a + 28), I(a + 32), I(a + 36), [I(a + 44), I(a + 48), I(a + 100), I(a + 104)], U(a + 40)); else D.paint(I(a + 24), I(a + 28), I(a + 32), I(a + 36), U(a + 40)); break; }
      case 81: D.image(pic(U(a + 48), U(a + 52), U(a + 56), U(a + 60)), I(a + 24), I(a + 28), I(a + 72), I(a + 76), [I(a + 32), I(a + 36), I(a + 40), I(a + 44)], U(a + 68)); break;
      case 80: D.image(pic(U(a + 48), U(a + 52), U(a + 56), U(a + 60)), I(a + 24), I(a + 28), I(a + 40), I(a + 44), [I(a + 32), I(a + 36), I(a + 40), I(a + 44)]); break;
      case 114: { const im = pic(U(a + 84), U(a + 88), U(a + 92), U(a + 96)); if (im) D.image(b[a + 43] & 1 ? seeThrough(im) : im, I(a + 24), I(a + 28), I(a + 32), I(a + 36), [I(a + 44), I(a + 48), I(a + 100), I(a + 104)]); break; }
    }
  }
  if (!D.drew) return null;
  return D.svg(box, ...fit(size?.[0] || ((fr[2] - fr[0]) / 2540) * 96 || box[2], size?.[1] || ((fr[3] - fr[1]) / 2540) * 96 || box[3]));
}

/** A drawing is not unpacked to more than this. */
const MOST = 60_000_000;
/** A WMF or EMF drawing (packed as .wmz/.emz or not) as SVG, or null when it cannot be read. */
export function metafileSvg(b: Uint8Array, size?: [number, number]): string | null {
  try { if (b[0] === 0x1f && b[1] === 0x8b) b = gunzipUpTo(b, MOST); if (b.length < 40) return null; return b[0] === 1 && b[1] === 0 && b[2] === 0 && b[3] === 0 ? emf(b, size) : wmf(b, size); } catch { return null; }
}
export const metafileUrl = (b: Uint8Array, size?: [number, number]): string | null => { const s = metafileSvg(b, size); return s ? `data:image/svg+xml;base64,${b64(new TextEncoder().encode(s))}` : null; };

/** A .wmf's own box in front of it, as Windows writes a file of its own (an old Office file leaves it out). */
function withBox(b: Uint8Array, box: number[] | null, wide: number): Uint8Array {
  const v = new DataView(b.buffer, b.byteOffset, b.length); if (b.length < 24 || v.getUint32(0, true) === 0x9ac6cdd7) return b;
  /* (the numbers its drawing uses, not the ones of the frame around it) */
  let l = 0, t = 0, w = 0, h = 0; for (let at = 18; at + 6 <= b.length;) { const n = v.getUint32(at, true) * 2, f = v.getUint16(at + 4, true); if (n < 6 || at + n > b.length) break; if (f === 0x020b && !w) { t = v.getInt16(at + 6, true); l = v.getInt16(at + 8, true); } if (f === 0x020c) { h = v.getInt16(at + 6, true); w = v.getInt16(at + 8, true); break; } at += n; }
  if (!w || !h) { if (!box || !(box[2] - box[0]) || !(box[3] - box[1])) return b; [l, t, w, h] = [box[0], box[1], box[2] - box[0], box[3] - box[1]]; } const inch = Math.max(1, Math.min(65535, Math.round((Math.abs(w) * 96) / Math.max(1, wide))));
  const out = new Uint8Array(22 + b.length), o = new DataView(out.buffer); o.setUint32(0, 0x9ac6cdd7, true); [l, t, l + w, t + h].forEach((x, k) => o.setInt16(6 + k * 2, x, true)); o.setUint16(14, inch, true); let sum = 0; for (let k = 0; k < 20; k += 2) sum ^= o.getUint16(k, true); o.setUint16(20, sum, true); out.set(b, 22); return out;
}
/** A WMF drawing that stands in a .doc as it is, `wide` in pixels: as a .wmf file. */
export const bareWmf = (b: Uint8Array, wide: number): Uint8Array | null => (metafileSvg(b) ? withBox(b, null, wide) : null);

/** A picture record of an old Office file ([MS-ODRAW] blips) as a picture file. Null for a kind that is not read. */
export function blipFile(type: number, inst: number, d: Uint8Array): { ext: 'png' | 'jpg' | 'bmp' | 'emf' | 'wmf'; b: Uint8Array } | null {
  try {
    const two = inst & 1; if (type === 0xf01e) return { ext: 'png', b: d.slice(two ? 33 : 17) }; if (type === 0xf01d || type === 0xf02a) return { ext: 'jpg', b: d.slice(two ? 33 : 17) };
    if (type === 0xf01f) { const bmp = dibToBmp(d.subarray(two ? 33 : 17)); return bmp ? { ext: 'bmp', b: bmp } : null; }
    if (type !== 0xf01a && type !== 0xf01b) return null;
    const o = two ? 32 : 16, v = new DataView(d.buffer, d.byteOffset, d.length), raw = d.subarray(o + 34, o + 34 + v.getUint32(o + 28, true)); if (v.getUint32(o, true) > MOST) return null;
    const b = d[o + 32] === 0 ? unzlibUpTo(raw, MOST) : raw.slice(); return type === 0xf01a ? { ext: 'emf', b } : { ext: 'wmf', b: withBox(b, [4, 8, 12, 16].map(k => v.getInt32(o + k, true)), v.getInt32(o + 20, true) / 9525) };
  } catch { return null; }
}
/** The same as a data URL a browser shows. */
export function blipUrl(type: number, inst: number, d: Uint8Array): string | null { const f = blipFile(type, inst, d); return !f ? null : f.ext === 'emf' || f.ext === 'wmf' ? metafileUrl(f.b) : `data:image/${f.ext === 'jpg' ? 'jpeg' : f.ext};base64,${b64(f.b)}`; }
/** A picture kind as a line of an Office file's list of kinds. */
export const imageDefault = (ext: string) => `<Default Extension="${ext}" ContentType="image/${({ jpg: 'jpeg', emf: 'x-emf', wmf: 'x-wmf' } as Record<string, string>)[ext] ?? ext}"/>`;
