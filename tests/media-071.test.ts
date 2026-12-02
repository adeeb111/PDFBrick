// Fixes from the 0.7.1 media test: Scan Studio (page corners, pages scanned twice, QR separator sheets, the Document
// look), and the photo, map and QR tools.
import { describe, it, expect } from 'vitest';
import qrcode from 'qrcode-generator';
import { pageCorners, fingerprint, same } from '../src/scan/detect';
import { qrModules } from '../src/print/doctor';
import { applyLook } from '../src/phone/scan';
import { paperLevel, stretch } from '../src/tools/optimize/clean-scans';

/** A white RGBA picture with helpers to paint on it. */
function canvas(w: number, h: number, bg = 255) {
  const data = new Uint8ClampedArray(w * h * 4).fill(bg);
  const set = (x: number, y: number, v: number) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; };
  const rect = (x: number, y: number, rw: number, rh: number, v = 0) => { for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) set(i, j, v); };
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { data, width: w, height: h, set, rect };
}

describe('Scan Studio: page corners', () => {
  it('finds the four corners of a page turned anywhere from 0 to 45 degrees', () => {
    for (let deg = 0; deg <= 45; deg += 3) {
      const W = 360, c = canvas(W, W, 60), a = (deg * Math.PI) / 180, pw = 150, ph = 200, cx = 180, cy = 180;
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a);
        if (Math.abs(u) <= pw / 2 && Math.abs(v) <= ph / 2) c.set(x, y, 245);
      }
      const truth = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => { const u = (sx * pw) / 2, v = (sy * ph) / 2; return { x: cx + u * Math.cos(a) - v * Math.sin(a), y: cy + u * Math.sin(a) + v * Math.cos(a) }; });
      const q = pageCorners(c.data, W, W)!;
      expect(q, `${deg} degrees`).not.toBeNull();
      // every true corner has a found corner close to it, and the found corners are four different points
      for (const t of truth) expect(Math.min(...q.map(p => Math.hypot(p.x - t.x, p.y - t.y))), `${deg} degrees`).toBeLessThan(4);
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(Math.hypot(q[i].x - q[j].x, q[i].y - q[j].y)).toBeGreaterThan(100);
    }
  });
});

describe('Scan Studio: pages scanned twice', () => {
  const page = (lineY: number, shift = 0, paper = 250) => { const c = canvas(600, 800, paper); for (let k = 0; k < 12; k++) c.rect(60 + shift + k * 40, lineY + shift, 30, 14, 20); return c; };
  it('two mostly white pages with their one line in different places are different pages', () => {
    expect(same(fingerprint(page(60)), fingerprint(page(400)))).toBe(false);
  });
  it('the same page scanned twice, a little shifted and lit differently, is still the same page', () => {
    expect(same(fingerprint(page(60)), fingerprint(page(60, 4, 235)))).toBe(true);
  });
});

/** A QR code drawn at m pixels a module with its four-module quiet zone, at x, y. */
function drawQr(c: ReturnType<typeof canvas>, text: string, x: number, y: number, m: number) {
  const qr = qrcode(0, 'M'); qr.addData(text, 'Byte'); qr.make();
  const n = qr.getModuleCount();
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) c.rect(x + (k + 4) * m, y + (r + 4) * m, m, m);
  return n;
}
/** A ticked box: a square outline with a filled square inside (the same 1:1:3:1:1 look as a QR finder mark). */
const tick = (c: ReturnType<typeof canvas>, x: number, y: number, m: number) => { c.rect(x, y, 7 * m, 7 * m); c.rect(x + m, y + m, 5 * m, 5 * m, 255); c.rect(x + 2 * m, y + 2 * m, 3 * m, 3 * m); };

describe('Scan Studio: QR separator sheets', () => {
  it('finds a real QR code, upright and turned a quarter', () => {
    for (const m of [4, 7]) {
      const c = canvas(900, 1000); drawQr(c, 'Separator sheet 12', 100, 100, m);
      expect(qrModules(c.data, c.width, c.height).length).toBe(1);
    }
    const c = canvas(600, 600); const n = drawQr(c, 'x', 50, 50, 6), t = canvas(600, 600);
    for (let y = 0; y < 600; y++) for (let x = 0; x < 600; x++) { const i = (y * 600 + x) * 4; t.set(599 - y, x, c.data[i]); }
    expect(n).toBeGreaterThan(0);
    expect(qrModules(t.data, 600, 600).length).toBe(1);
  });
  it('three ticked boxes on a form are not a QR code, in a column or set out like one', () => {
    const col = canvas(1000, 1300); for (let k = 0; k < 3; k++) tick(col, 100, 200 + k * 150, 6);
    expect(qrModules(col.data, col.width, col.height)).toEqual([]);
    // the worst case: three boxes exactly where a version 2 code's marks would be (22 modules apart, at a right angle)
    const l = canvas(800, 800), m = 6, d = 22 * m;
    tick(l, 100, 100, m); tick(l, 100 + d, 100, m); tick(l, 100, 100 + d, m);
    expect(qrModules(l.data, l.width, l.height)).toEqual([]);
  });
});

describe('Clean up scans: whitening', () => {
  it('keeps a red stamp and a blue band red and blue, and whitens the shaded paper', () => {
    // 200 dpi page, paper 230 darkening to 200 at the right (a shadow), a 250 x 200 red stamp, a 500 x 30 blue band
    const W = 1200, H = 1600, rgb = new Uint8ClampedArray(W * H * 4), gr = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = 230 - (30 * x) / W, i = (y * W + x) * 4;
      let c = [p, p, p];
      if (x >= 300 && x < 550 && y >= 300 && y < 500) c = [200, 30, 30];
      if (x >= 300 && x < 800 && y >= 800 && y < 830) c = [40, 60, 200];
      rgb.set([c[0], c[1], c[2], 255], i);
      gr[y * W + x] = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    }
    const paper = paperLevel(gr, W, H, 200), at = (x: number, y: number) => { const k = y * W + x, p = paper(k); return [0, 1, 2].map(c => stretch(rgb[k * 4 + c] / p)); };
    const stamp = at(420, 400), band = at(550, 815);
    expect(stamp[0] - stamp[1]).toBeGreaterThan(120);
    expect(band[2] - band[0]).toBeGreaterThan(100);
    expect(at(1100, 1200).every(v => v > 245)).toBe(true);
    expect(at(50, 50).every(v => v > 245)).toBe(true);
  });
});

describe('Scan Studio: Document look', () => {
  it('keeps a large black area black, not just its rim', () => {
    const c = canvas(1200, 1700); c.rect(200, 300, 800, 160); c.rect(400, 800, 300, 300);
    applyLook(c as unknown as ImageData, 'bw');
    const at = (x: number, y: number) => c.data[(y * 1200 + x) * 4];
    expect(at(600, 380)).toBe(0);
    expect(at(550, 950)).toBe(0);
    expect(at(100, 100)).toBe(255);
  });
});
