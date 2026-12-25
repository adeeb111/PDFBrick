// The "Auto" look of a scan: the paper made white and evenly lit, the words dark, and colours, photos and tinted boxes
// kept as they are. The light on the paper is read block by block and divided out, so shadows and folds go with it.

type Pic = { data: Uint8ClampedArray; width: number; height: number };

/** The colour of the bare paper across the page, on a coarse grid (3 values a cell), and its size. */
export function paperLight(img: Pic): { gw: number; gh: number; light: Float32Array } {
  const { data: d, width: W, height: H } = img, cell = Math.max(4, Math.round(Math.max(W, H) / 56)), gw = Math.max(2, Math.ceil(W / cell)), gh = Math.max(2, Math.ceil(H / cell)), n = gw * gh;
  const light = new Float32Array(n * 3), lum = new Float32Array(n), step = Math.max(1, Math.floor(cell / 14)), hist = new Uint32Array(256);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    // the bright part of the block: the paper between the words
    const x0 = Math.min(W - 1, x * cell), y0 = Math.min(H - 1, y * cell), x1 = Math.min(W, x0 + cell), y1 = Math.min(H, y0 + cell);
    hist.fill(0); let c = 0;
    for (let j = y0; j < y1; j += step) for (let i = x0; i < x1; i += step) { const o = (j * W + i) * 4; hist[(d[o] * 77 + d[o + 1] * 150 + d[o + 2] * 29) >> 8]++; c++; }
    let left = c * 0.2, cut = 255; while (cut > 0 && left > hist[cut]) left -= hist[cut--];
    let r = 0, g = 0, b = 0, k = 0;
    for (let j = y0; j < y1; j += step) for (let i = x0; i < x1; i += step) { const o = (j * W + i) * 4; if (((d[o] * 77 + d[o + 1] * 150 + d[o + 2] * 29) >> 8) >= cut) { r += d[o]; g += d[o + 1]; b += d[o + 2]; k++; } }
    const q = y * gw + x; light[q * 3] = r / k; light[q * 3 + 1] = g / k; light[q * 3 + 2] = b / k; lum[q] = (r * 0.3 + g * 0.587 + b * 0.113) / k;
  }
  // which blocks are bare paper: nearly as bright as the brightest round them, and as grey as the page's paper is; a
  // photo, a dark band or a coloured box is not, and takes the light of the paper beside it
  const sorted = [...lum].sort((a, b) => a - b), bright = sorted[Math.floor(n * 0.9)] || 1, paper = new Uint8Array(n);
  const tint = (q: number) => { const a = light[q * 3], b = light[q * 3 + 1], c = light[q * 3 + 2], m = Math.max(a, b, c) || 1; return [a / m, b / m, c / m]; };
  const near = 7, tints = [[], [], []] as number[][];
  for (let q = 0; q < n; q++) if (lum[q] > bright * 0.85) tint(q).forEach((v, i) => tints[i].push(v));
  const white = tints.map(l => l.sort((a, b) => a - b)[l.length >> 1] ?? 1);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const q = y * gw + x; let top = 0;
    for (let j = Math.max(0, y - near); j <= Math.min(gh - 1, y + near); j++) for (let i = Math.max(0, x - near); i <= Math.min(gw - 1, x + near); i++) top = Math.max(top, lum[j * gw + i]);
    const c = tint(q), off = Math.max(...c.map((v, i) => Math.abs(v - white[i])));
    if (lum[q] > top * 0.8 && lum[q] > bright * 0.42 && off < 0.085) paper[q] = 1;
  }
  if (!paper.some(Boolean)) { for (let q = 0; q < n; q++) for (let c = 0; c < 3; c++) light[q * 3 + c] = bright; return { gw, gh, light }; }
  fill(light, paper, gw, gh);
  // evened out, so the edge of a box or a line of print leaves no step in the light
  for (let r = 0; r < 2; r++) blur(light, gw, gh);
  return { gw, gh, light };
}

/** Blocks that are not paper take their light from the paper round them, spreading inward. */
function fill(v: Float32Array, known: Uint8Array, w: number, h: number) {
  let todo: number[] = []; for (let q = 0; q < known.length; q++) if (!known[q]) todo.push(q);
  while (todo.length) {
    const set: [number, number, number, number][] = [], rest: number[] = [];
    for (const q of todo) {
      const x = q % w, y = (q - x) / w; let r = 0, g = 0, b = 0, k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, p = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h || !known[p]) continue; r += v[p * 3]; g += v[p * 3 + 1]; b += v[p * 3 + 2]; k++; }
      if (k) set.push([q, r / k, g / k, b / k]); else rest.push(q);
    }
    for (const [q, r, g, b] of set) { v[q * 3] = r; v[q * 3 + 1] = g; v[q * 3 + 2] = b; known[q] = 1; }
    if (!set.length) return;
    todo = rest;
  }
}
function blur(v: Float32Array, w: number, h: number) {
  const o = v.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let s = 0, k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const g = (2 - Math.abs(dx)) * (2 - Math.abs(dy)); s += o[(Y * w + X) * 3 + c] * g; k += g; }
    v[(y * w + x) * 3 + c] = s / k;
  }
}

/** Darker darks and clean whites: what is close to the paper's brightness becomes white. */
const curveOf = (dark: number) => Float32Array.from({ length: 1025 }, (_, i) => { const v = i / 1024 * 1.25, t = Math.max(0, Math.min(1, (v - 0.13) / (0.935 - 0.13))); return Math.pow(t + (t * t * (3 - 2 * t) - t) * 0.35, dark); });
/** Print (grey or black) goes darker than colours and photos do. */
const curve = curveOf(1.6), bright = curveOf(1);

/** Cleans the picture in place. `grey`: the same without colour. */
export function clean(img: Pic, grey = false) {
  const { data: d, width: W, height: H } = img, { gw, gh, light } = paperLight(img);
  const row = new Float32Array(gw * 3);
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(gh - 1.001, (y + 0.5) / H * gh - 0.5)), y0 = Math.floor(fy), ay = fy - y0;
    for (let i = 0; i < gw * 3; i++) row[i] = light[y0 * gw * 3 + i] * (1 - ay) + light[(y0 + 1) * gw * 3 + i] * ay;
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(gw - 1.001, (x + 0.5) / W * gw - 0.5)), x0 = Math.floor(fx), ax = fx - x0, g = x0 * 3, o = (y * W + x) * 4;
      const r = d[o] / Math.max(24, row[g] * (1 - ax) + row[g + 3] * ax), e = d[o + 1] / Math.max(24, row[g + 1] * (1 - ax) + row[g + 4] * ax), b = d[o + 2] / Math.max(24, row[g + 2] * (1 - ax) + row[g + 5] * ax);
      const l = r * 0.3 + e * 0.587 + b * 0.113, at = Math.max(0, Math.min(1024, (l / 1.25 * 1024) | 0)), hue = Math.min(1, Math.max(0, Math.max(r, e, b) - Math.min(r, e, b) - 0.08) / 0.3), v = curve[at] * (1 - hue) + bright[at] * hue;
      if (grey) { d[o] = d[o + 1] = d[o + 2] = v * 255; continue; }
      /* the brightness changes, the colour stays; the faint tint left on white paper fades out with it */
      const s = Math.max(r, e, b) - Math.min(r, e, b), k = v > 0.9 ? Math.max(0, Math.min(1, (s - 0.03) / 0.07)) : Math.min(1, s / 0.05), f = l > 0.01 ? v / l : 0;
      const gain = Math.min(f, 1.6) * k * 1.06;
      d[o] = (v + (r - l) * gain) * 255; d[o + 1] = (v + (e - l) * gain) * 255; d[o + 2] = (v + (b - l) * gain) * 255;
    }
  }
}
