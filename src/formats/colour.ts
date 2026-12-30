// A photo's colours turned into screen colours (sRGB): iPhones store Display P3, some cameras Adobe RGB, by a colour
// profile (ICC) or by numbers (nclx, in HEIC and AVIF). Shown as if they were sRGB, such photos look dull. A colour
// no sRGB screen can show becomes the nearest edge, as in a browser.
// Profiles made of three curves and a matrix, or one grey curve, are read; that is every camera's and phone's. One made
// of tables (some scanners and printers) is not, and says so.

export interface Colours { /** changes RGBA pixels in place */ toScreen(rgba: Uint8Array | Uint8ClampedArray, from?: number, to?: number): void; hdr?: boolean }

const encode = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055), decode = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const STEPS = 16384; let screen: Uint8Array | undefined;
const levels = () => (screen ??= Uint8Array.from({ length: STEPS + 1 }, (_, i) => Math.round(encode(i / STEPS) * 255)));

/** From three curves (256 light levels each) and a matrix to linear sRGB, row by row; null when it changes nothing. */
function made(curves: Float64Array[], m: number[], after?: (r: number, g: number, b: number) => number): Colours | null {
  const near = (a: number, c: number, by: number) => Math.abs(a - c) < by;
  if (!after && m.every((x, i) => near(x, i % 4 ? 0 : 1, 0.004)) && curves.every(c => c.every((x, i) => near(encode(Math.max(0, x)) * 255, i, 1)))) return null;
  const [cr, cg, cb] = curves, out = levels(), at = (x: number) => out[x <= 0 ? 0 : x >= 1 ? STEPS : (x * STEPS + 0.5) | 0];
  return {
    hdr: !!after,
    toScreen(p, from = 0, to = p.length) {
      for (let i = from; i < to; i += 4) {
        const r = cr[p[i]], g = cg[p[i + 1]], b = cb[p[i + 2]];
        let x = m[0] * r + m[1] * g + m[2] * b, y = m[3] * r + m[4] * g + m[5] * b, z = m[6] * r + m[7] * g + m[8] * b;
        if (after) { const k = after(x, y, z); x *= k; y *= k; z *= k; }
        p[i] = at(x); p[i + 1] = at(y); p[i + 2] = at(z);
      }
    },
  };
}
const curve = (f: (x: number) => number) => Float64Array.from({ length: 256 }, (_, i) => f(i / 255));

/** From the light of a D50 profile (XYZ) to linear sRGB (Bradford). */
const D50 = [3.1338561, -1.6168667, -0.4906146, -0.9787684, 1.9161415, 0.033454, 0.0719453, -0.2289914, 1.4052427];

/** The colours of an ICC profile; null when they are the screen's already, 'unread' when it is made of tables. */
export function fromIcc(p: Uint8Array): Colours | null | 'unread' {
  try {
    const v = new DataView(p.buffer, p.byteOffset, p.byteLength), word = (i: number) => String.fromCharCode(p[i], p[i + 1], p[i + 2], p[i + 3]), fixed = (i: number) => v.getInt32(i) / 65536;
    const tags = new Map<string, number>(); for (let k = 0, n = Math.min(v.getUint32(128), 200); k < n; k++) tags.set(word(132 + 12 * k), v.getUint32(136 + 12 * k));
    const trc = (tag: string): Float64Array | null => {
      const at = tags.get(tag); if (at === undefined) return null;
      if (word(at) === 'curv') {
        const n = v.getUint32(at + 8); if (!n) return curve(x => x);
        if (n === 1) { const g = v.getUint16(at + 12) / 256; return curve(x => x ** g); }
        return curve(x => { const f = x * (n - 1), i = Math.min(n - 2, Math.floor(f)), a = v.getUint16(at + 12 + 2 * i), c = v.getUint16(at + 14 + 2 * i); return (a + (c - a) * (f - i)) / 65535; });
      }
      if (word(at) !== 'para') return null;
      const kind = v.getUint16(at + 8), [g, a, b, c, d, e, f] = Array.from({ length: [1, 3, 4, 5, 7][kind] ?? 0 }, (_, i) => fixed(at + 12 + 4 * i)); if (g === undefined) return null;
      if (kind === 0) return curve(x => x ** g);
      if (kind === 1) return curve(x => (x >= -b / a ? Math.max(0, a * x + b) ** g : 0));
      if (kind === 2) return curve(x => (x >= -b / a ? Math.max(0, a * x + b) ** g + c : c));
      return curve(x => (x >= d ? Math.max(0, a * x + b) ** g + (kind === 4 ? e : 0) : c * x + (kind === 4 ? f : 0)));
    };
    /* (a curve with numbers that are none, or the same light all along, would turn the picture black) */
    const works = (c: Float64Array | null) => !!c && c.every(Number.isFinite) && c[0] !== c[255];
    if (word(16) === 'GRAY') { const k = trc('kTRC'); return k && works(k) ? made([k, k, k], [1, 0, 0, 0, 1, 0, 0, 0, 1]) : 'unread'; }
    if (word(16) !== 'RGB ' || word(20) !== 'XYZ ') return 'unread';
    const curves = ['rTRC', 'gTRC', 'bTRC'].map(trc), xyz = ['rXYZ', 'gXYZ', 'bXYZ'].map(t => { const at = tags.get(t); return at === undefined ? null : [fixed(at + 8), fixed(at + 12), fixed(at + 16)]; });
    if (!curves.every(works) || xyz.some(c => !c)) return 'unread';
    const m = Array.from({ length: 9 }, (_, i) => { const r = Math.floor(i / 3) * 3, c = xyz[i % 3]!; return D50[r] * c[0] + D50[r + 1] * c[1] + D50[r + 2] * c[2]; });
    /* white stays exactly white, whatever the profile's rounding */
    for (let r = 0; r < 9; r += 3) { const s = m[r] + m[r + 1] + m[r + 2]; if (!(s > 0.5 && s < 2)) return 'unread'; for (let k = 0; k < 3; k++) m[r + k] /= s; }
    return made(curves as Float64Array[], m);
  } catch { return 'unread'; }
}

/** Adobe RGB, for a photo that names it without a profile. */
export const adobeRgb = () => made([0, 1, 2].map(() => curve(x => x ** (563 / 256))), [1.3982832, -0.3982832, 0, 0, 1, 0, 0, -0.0429383, 1.0429383]);

const PAL = [1.0440432, -0.0440432, 0, 0, 1, 0, 0, 0.0117934, 0.9882066], NTSC = [0.9395, 0.0502, 0.0103, 0.0178, 0.9658, 0.0164, -0.0016, -0.0044, 1.006];
const P3 = [1.2249401, -0.2249401, 0, -0.0420569, 1.0420569, 0, -0.0196376, -0.0786361, 1.0982737], BT2020 = [1.660491, -0.5876411, -0.0728499, -0.1245505, 1.1328999, -0.0083494, -0.0181508, -0.1005789, 1.1187297];
/** The colours given by numbers; null when they are the screen's already. HDR (PQ, HLG) is brought into a screen's
 *  range: ordinary white is shown a little darker (242 of 255), so that what is brighter can still be told from it.
 *  'unread' for numbers that are not known here. */
export function fromNclx(primaries: number, transfer: number): Colours | null | 'unread' {
  /* (2: the file does not say; 1, 6, 13, 14 and 15 are the curve of ordinary pictures) */
  if (![1, 2, 5, 6, 7, 9, 11, 12].includes(primaries) || ![1, 2, 4, 5, 6, 8, 13, 14, 15, 16, 18].includes(transfer)) return 'unread';
  const m = primaries === 12 || primaries === 11 ? P3 : primaries === 9 ? BT2020 : primaries === 5 ? PAL : primaries === 6 || primaries === 7 ? NTSC : [1, 0, 0, 0, 1, 0, 0, 0, 1];
  /* (the brightest of the three decides, so the colour keeps its tint; 0.75 up to 4 times white is pressed into 0.75 to 1) */
  const press = (r: number, g: number, b: number) => { const x = Math.max(r, g, b); if (x <= 0.75) return 1; const t = (x - 0.75) / 3.25; return Math.min(1, 0.75 + 0.25 * ((1 + 13) * t) / (1 + 13 * t)) / x; };
  if (transfer === 16) { const c = curve(x => { const p = x ** (1 / 78.84375); return (Math.max(p - 0.8359375, 0) / (18.8515625 - 18.6875 * p)) ** (1 / 0.1593017578125) * 10000 / 203; }); return made([c, c, c], m, press); }
  if (transfer === 18) { const c = curve(x => (x <= 0.5 ? x * x / 3 : (Math.exp((x - 0.55991073) / 0.17883277) + 0.28466892) / 12) ** 1.2 * 1000 / 203); return made([c, c, c], m, press); }
  const c = curve(transfer === 4 ? x => x ** 2.2 : transfer === 5 ? x => x ** 2.8 : transfer === 8 ? x => x : decode);
  return made([c, c, c], m);
}
