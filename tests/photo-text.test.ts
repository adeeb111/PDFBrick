// A page that is part photo, part print (src/text/photo-text.ts): on a slow PC the second column was left out without a word.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { greyOf, paperShare, photoWords, piecesOf, PAPER } from '../src/text/photo-text';
import type { OcrBox, Pixels } from '../src/text/ocr-turn';

afterEach(() => { vi.restoreAllMocks(); });
const W = 900, H = 1200;
/** A photo over the upper half; under it two columns of letter-like marks, each with a dot of its own colour. */
function page(): Pixels {
  const data = new Uint8ClampedArray(W * H * 4).fill(255), dot = (x: number, y: number, c: number[]) => data.set([...c, 255], (y * W + x) * 4);
  for (let y = 0; y < 500; y++) for (let x = 0; x < W; x++) { const v = 120 + 60 * Math.sin(x / 90) + 40 * Math.sin(y / 70 + x / 200); dot(x, y, [v, v, v]); }
  for (const x0 of [60, 480]) for (let l = 0; l < 20; l++) for (let k = 0; k < 28; k++) for (let y = 0; y < 14; y++) for (let x = 0; x < 6 + k % 3; x++) dot(x0 + k * 12 + x, 560 + l * 24 + y, [20, 20, 20]);
  for (let i = 0; i < 4; i++) { dot(62 + i, 562, [250, 0, 0]); dot(804 + i, 562, [0, 0, 250]); }
  return { data, width: W, height: H };
}

describe('a page of a photo and two columns', () => {
  it('both columns are read, however long the reader takes for each', async () => {
    const px = page(), grey = greyOf(px); let now = 1_000_000, reads = 0;
    expect(paperShare(grey)).toBeLessThan(PAPER);
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const read = async (p: Pixels): Promise<OcrBox[]> => {
      now += 12_000; reads++;
      const has = (r: number, b: number) => { for (let i = 0; i < p.data.length; i += 4) if (p.data[i] === r && p.data[i + 1] === 0 && p.data[i + 2] === b) return i / 4; return -1; };
      return ([['left', has(250, 0)], ['right', has(0, 250)]] as const).filter(([, at]) => at >= 0).map(([s, at]) => ({ s, x: at % p.width, y: Math.floor(at / p.width), w: 40, h: 14, c: 95 }));
    };
    const words = await photoWords(px, 1, grey, read, async () => {});
    /* (null: nearly all print, the page is read whole) */
    expect(words?.map(w => w.s).sort()).toEqual(['left', 'right']);
    /* each column and the two together; not again on its side */
    expect(reads).toBe(3);
  });
});

describe('large words over a background that changes slowly', () => {
  it('are found: a row is judged stretch by stretch, not as one shade from end to end', () => {
    const g = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = 40 + (x / W) * 90;
    for (let k = 0; k < 30; k++) for (let y = 0; y < 22; y++) for (let x = 0; x < 14; x++) g[(200 + y) * W + 60 + k * 26 + x] = 190;
    const [p] = piecesOf({ g, w: W, h: H, k: 1 });
    expect(p).toBeTruthy(); expect(p.x).toBeLessThanOrEqual(60); expect(p.x + p.w).toBeGreaterThanOrEqual(60 + 29 * 26 + 14); expect(p.y).toBeLessThanOrEqual(200);
  });
});
