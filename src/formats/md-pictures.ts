// The pictures of a file made into Markdown: kept as files beside the text, as they are or smaller. 4 bits a dot is 16
// greys, 1 bit is black or white. Each choice says its real size (markdown-window.ts), so it is picked by what it gives.
import { zlibSync } from 'fflate';

export interface MdPic { bytes: Uint8Array; type: string; alt: string }
export type PicStyle = 'none' | 'keep' | 'small' | 'gray' | 'bw';
/** Where a picture stands in the text, until it is known what its file is called. */
export const mark = (n: number) => `\ue013${n}\ue014`;
const MARK = /\ue013(\d+)\ue014/g;
const ENDS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp' };

/** Keeps a file's pictures, each once (a logo on every page is one picture). */
export class Pics {
  list: MdPic[] = []; private at = new Map<number, number[]>();
  add(bytes: Uint8Array, type: string, alt = ''): string {
    if (!ENDS[type] || !bytes.length) return '';
    const like = this.at.get(bytes.length) ?? []; let n = like.find(i => { const b = this.list[i].bytes; return bytes.every((x, j) => x === b[j]); });
    if (n === undefined) { n = this.list.push({ bytes, type, alt }) - 1; this.at.set(bytes.length, [...like, n]); }
    return mark(n);
  }
  uri(src: string, alt = ''): string {
    const m = /^data:(image\/[a-z]+);base64,(.+)$/s.exec(src); if (!m) return '';
    try { return this.add(Uint8Array.from(atob(m[2]), c => c.charCodeAt(0)), m[1], alt); } catch { return ''; }
  }
}
/** The text without its pictures. */
export const without = (md: string) => (md.includes('\ue013') ? `${md.replace(MARK, '').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim()}\n` : md);
/** The text with each picture as a link to its file in `folder`. */
export function linked(md: string, pics: MdPic[], made: MdPic[], folder: string, word: string): { md: string; files: { name: string; bytes: Uint8Array }[] } {
  const files = made.map((p, i) => ({ name: `${folder}/${i + 1}.${ENDS[p.type]}`, bytes: p.bytes })), to = (n: string) => n.split('/').map(x => encodeURIComponent(x).replace(/[()]/g, c => `%${c.charCodeAt(0).toString(16)}`)).join('/');
  return { md: md.replace(MARK, (_, n: string) => `![${(pics[+n].alt || `${word} ${+n + 1}`).replace(/([[\]\\])/g, '\\$1')}](${to(files[+n].name)})`), files };
}

/** A grey picture as a PNG of 4 bits or 1 bit a dot. `grey`: 0 (black) to 255. */
export function greyPng(grey: Uint8Array, w: number, h: number, bits: 1 | 4, cut = 128): Uint8Array {
  const row = Math.ceil((w * bits) / 8), raw = new Uint8Array((row + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const g = grey[y * w + x], at = y * (row + 1) + 1;
    if (bits === 1) { if (g >= cut) raw[at + (x >> 3)] |= 128 >> (x & 7); } else raw[at + (x >> 1)] |= Math.round(g / 17) << (x & 1 ? 0 : 4);
  }
  const part = (name: string, d: Uint8Array) => { const b = new Uint8Array(12 + d.length), v = new DataView(b.buffer); v.setUint32(0, d.length); for (let i = 0; i < 4; i++) b[4 + i] = name.charCodeAt(i); b.set(d, 8); v.setUint32(8 + d.length, crc(b.subarray(4, 8 + d.length))); return b; };
  const head = new Uint8Array(13), v = new DataView(head.buffer); v.setUint32(0, w); v.setUint32(4, h); head[8] = bits;
  const all = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', zlibSync(raw, { level: 9 })), part('IEND', new Uint8Array())], out = new Uint8Array(all.reduce((n, a) => n + a.length, 0));
  let at = 0; for (const a of all) { out.set(a, at); at += a.length; } return out;
}
const crc = (b: Uint8Array) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
/** Where dark ends and light begins in this picture (Otsu): the ink of a faint page is still ink. */
export function cutOf(grey: Uint8Array): number {
  const n = new Array<number>(256).fill(0); let sum = 0; for (const g of grey) { n[g]++; sum += g; }
  let below = 0, sumB = 0, best = -1, from = 128, to = 128;
  for (let i = 0; i < 256; i++) { below += n[i]; if (!below) continue; const over = grey.length - below; if (!over) break; sumB += i * n[i]; const d = sumB / below - (sum - sumB) / over, s = below * over * d * d; if (s > best) { best = s; from = to = i; } else if (s === best) to = i; }
  return Math.floor((from + to) / 2) + 1;
}

/** A picture in the way asked for; as it is when it cannot be read, or would only grow. */
export async function inStyle(p: MdPic, style: PicStyle): Promise<MdPic> {
  if (style === 'keep' || style === 'none') return p;
  try {
    const im = await createImageBitmap(new Blob([p.bytes as BlobPart], { type: p.type })), k = Math.min(1, (style === 'small' ? 1200 : 1600) / Math.max(im.width, im.height)), w = Math.max(1, Math.round(im.width * k)), h = Math.max(1, Math.round(im.height * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h); im.close();
    let made: MdPic;
    if (style === 'small') { const b = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.7)); if (!b) return p; made = { ...p, bytes: new Uint8Array(await b.arrayBuffer()), type: 'image/jpeg' }; }
    else {
      const d = g.getImageData(0, 0, w, h).data, grey = new Uint8Array(w * h); for (let i = 0; i < grey.length; i++) grey[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
      made = { ...p, bytes: greyPng(grey, w, h, style === 'bw' ? 1 : 4, style === 'bw' ? cutOf(grey) : 128), type: 'image/png' };
    }
    c.width = 0; return made.bytes.length < p.bytes.length ? made : p;
  } catch { return p; }
}
