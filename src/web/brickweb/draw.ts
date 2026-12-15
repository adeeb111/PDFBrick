// A page drawn to be measured: in a frame nobody sees, at the width of the screen asked about, and from there to a
// picture. Nothing in it runs (page.ts). What a picture is for: showing what changed between two versions, and a PDF.
import { wholePage, type Finder } from './page';
import { designCheck } from '../design-check';
import { isPage } from './archive';
import type { Finding, Kind } from './check';

/* things that move are shown where they end */
const STILL = '<style data-wb-still>*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;animation-timeline:auto!important;transition:none!important;scroll-behavior:auto!important}</style>';
/** A page laid out at a width, given to `use`, then gone. */
export async function withPage<T>(f: Finder, page: string, width: number, use: (doc: Document, left: string[]) => Promise<T> | T, height = 800): Promise<T> {
  const w = await wholePage(f, page), frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin'); frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1; frame.inert = true;
  frame.style.cssText = `position:fixed;left:-30000px;top:0;border:0;width:${width}px;height:${height}px;pointer-events:none`;
  try {
    await new Promise<void>((res, rej) => { const late = setTimeout(() => rej(new Error('late')), 20_000); frame.onload = () => { clearTimeout(late); res(); }; frame.srcdoc = w.html.replace(/\sloading\s*=\s*(["']?)lazy\1/gi, '').replace(/(<meta http-equiv="x-dns-prefetch-control"[^>]*>)/, `$1${STILL}`); document.body.append(frame); });
    const doc = frame.contentDocument!, wait = Promise.all([doc.fonts?.ready, ...[...doc.images].map(i => i.decode().catch(() => undefined))]);
    await Promise.race([wait, new Promise(r => setTimeout(r, 5000))]);
    return await use(doc, w.left);
  } finally { frame.remove(); w.free(); }
}
export const heightOf = (doc: Document) => Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0);
/** How far a page reaches past the right edge of its screen, in pixels. */
export const past = (doc: Document) => { const e = doc.scrollingElement ?? doc.documentElement; return Math.max(0, e.scrollWidth - doc.documentElement.clientWidth - 1); };

const dataOf = async (url: string) => { const b = await (await fetch(url)).blob(); return new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); }); };
export interface Drawing { width: number; height: number; /** a part of the page, from `y` down, `k` pixels to one of the page's */ part(y: number, h: number, k: number): HTMLCanvasElement }
/** A laid-out page as a picture any part of which can be drawn. `most`: the height at which a longer page is cut. */
export async function drawing(doc: Document, most = 30_000): Promise<Drawing> {
  const width = doc.documentElement.clientWidth, height = Math.min(most, heightOf(doc)), tall = doc.defaultView!.innerHeight, done = new Map<string, Promise<string>>();
  const root = doc.documentElement.cloneNode(true) as HTMLElement, ground = [doc.body, doc.documentElement].map(e => doc.defaultView!.getComputedStyle(e).backgroundColor).find(c => c && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(c)) ?? '#fff';
  /* in a picture the screen is as tall as the page: heights given as a part of the screen are written out first; and a
     page inside a drawing is not the root, so what is said of the root is said of its html element */
  const css = (s: string) => s.replace(/(-?[\d.]+)[sdl]?vh\b/g, (_m, n: string) => `${(Number(n) * tall) / 100}px`).replace(/:root\b/g, 'html').replace(/:(?:any-)?link\b/g, '[href]').replace(/:visited\b/g, ':not(*)');
  /* (nor is a link in a drawing a link: it is given back the look a browser gives one) */
  const links = document.createElement('style'); links.textContent = ':where(a[href], area[href]) { color: #0000ee; text-decoration: underline; }';
  for (const e of [root, ...root.querySelectorAll<HTMLElement>('*')]) {
    if (/^(meta|link|script|noscript|iframe|object|embed|audio|template)$/i.test(e.tagName)) { if (/^(iframe|object|embed)$/i.test(e.tagName)) { e.removeAttribute('src'); e.removeAttribute('data'); } else { e.remove(); continue; } }
    if (e.tagName === 'STYLE') e.textContent = css(e.textContent ?? '');
    /* (a name that is not one in XML would stop the whole picture) */
    for (const a of [...e.attributes]) { if (!/^[A-Za-z_][\w.-]*$/.test(a.name) && !/^(xlink:href|xml:\w+|xmlns(:\w+)?)$/.test(a.name) || /^on/i.test(a.name)) e.removeAttribute(a.name); else if (a.name === 'style') a.value = css(a.value); }
    e.removeAttribute('srcset');
    for (const k of ['src', 'poster']) { const u = e.getAttribute(k); if (u?.startsWith('blob:')) { let x = done.get(u); if (!x) { x = dataOf(u).catch(() => ''); done.set(u, x); } e.setAttribute(k, await x); } }
  }
  /* a picture chosen from several by the page is the one it showed */
  const shown = [...doc.images], mine = [...root.querySelectorAll('img')]; if (shown.length === mine.length) for (const [i, x] of shown.entries()) if (x.currentSrc.startsWith('blob:') && x.currentSrc !== x.src) { mine[i].setAttribute('src', await dataOf(x.currentSrc).catch(() => '')); for (const s of mine[i].closest('picture')?.querySelectorAll('source') ?? []) s.remove(); }
  (root.querySelector('head') ?? root).prepend(links);
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT), gone: Node[] = []; while (walk.nextNode()) gone.push(walk.currentNode); for (const n of gone) n.parentNode?.removeChild(n);
  // eslint-disable-next-line no-control-regex
  const xml = new XMLSerializer().serializeToString(root).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, ''), full = Math.max(height, 1);
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${full}"><foreignObject width="${width}" height="${full}">${xml}</foreignObject></svg>`)}`;
  await img.decode();
  return { width, height, part(y, h, k) {
    const c = document.createElement('canvas'), n = Math.min(h, height - y); c.width = Math.round(width * k); c.height = Math.max(1, Math.round(n * k)); const x = c.getContext('2d', { willReadFrequently: true })!;
    x.fillStyle = ground; x.fillRect(0, 0, c.width, c.height); x.setTransform(k, 0, 0, k, 0, -y * k); x.drawImage(img, 0, 0, width, full); return c;
  } };
}

/** A place where two pictures differ: its rows in each, and how wide it is. */
export interface Place { a: [number, number]; b: [number, number]; x: [number, number] }
export interface Pixels { width: number; height: number; data: Uint8ClampedArray }
/** What differs between two pictures of the same width. Rows that only moved up or down are the same rows: text put in
 *  at the top does not make all that follows it different. */
export function differ(a: Pixels, b: Pixels): { places: Place[]; share: number } {
  const W = Math.min(a.width, b.width), rows = (p: Pixels) => { const d = new Uint32Array(p.data.buffer, p.data.byteOffset, p.data.byteLength >> 2), out = new Array<number>(p.height); for (let y = 0; y < p.height; y++) { let h = 0x811c9dc5, g = 5381; for (let x = 0, i = y * p.width; x < W; x++, i++) { const v = d[i] & 0xf8f8f8; h = Math.imul(h ^ v, 0x01000193); g = (Math.imul(g, 33) + v) | 0; } out[y] = (h >>> 0) * 2 ** 20 + ((g >>> 0) & 0xfffff); } return out; };
  const A = rows(a), B = rows(b), pair = new Int32Array(A.length).fill(-1);
  /* rows found once in each, in the same order, hold the two together; the rows beside them follow */
  const once = (l: number[]) => { const m = new Map<number, number>(); l.forEach((v, i) => m.set(v, m.has(v) ? -1 : i)); return m; }, ua = once(A), ub = once(B), both: [number, number][] = [];
  for (const [v, i] of ua) { const j = ub.get(v) ?? -1; if (i >= 0 && j >= 0) both.push([i, j]); } both.sort((p, q) => p[0] - q[0]);
  const tails: number[] = [], back = new Int32Array(both.length).fill(-1);
  both.forEach(([, j], k) => { let lo = 0, hi = tails.length; while (lo < hi) { const m = (lo + hi) >> 1; if (both[tails[m]][1] < j) lo = m + 1; else hi = m; } back[k] = lo ? tails[lo - 1] : -1; tails[lo] = k; });
  for (let k = tails[tails.length - 1] ?? -1; k >= 0; k = back[k]) pair[both[k][0]] = both[k][1];
  const held = new Uint8Array(B.length); for (const j of pair) if (j >= 0) held[j] = 1;
  for (let i = 0, j = 0; i < A.length; i++) { if (pair[i] >= 0) j = pair[i] + 1; else if (j >= 0 && j < B.length && !held[j] && A[i] === B[j]) { held[j] = 1; pair[i] = j++; } else j = -1; }
  for (let i = A.length - 1, j = B.length - 1; i >= 0; i--) { if (pair[i] >= 0) j = pair[i] - 1; else if (j >= 0 && !held[j] && A[i] === B[j]) { held[j] = 1; pair[i] = j--; } else j = -1; }
  const raw: Place[] = []; let i = 0, j = 0;
  while (i < A.length || j < B.length) {
    if (i < A.length && pair[i] === j) { i++; j++; continue; }
    const i0 = i, j0 = j; while (i < A.length && pair[i] < 0) i++; j = i < A.length ? pair[i] : B.length;
    let x0 = W, x1 = 0; const n = Math.max(i - i0, j - j0), da = a.data, db = b.data;
    for (let r = 0; r < n; r++) { const ya = i0 + r < i ? i0 + r : -1, yb = j0 + r < j ? j0 + r : -1; const p = ya >= 0 ? ya * a.width * 4 : -1, q = yb >= 0 ? yb * b.width * 4 : -1; const row = p >= 0 ? da : db, o = p >= 0 ? p : q;
      for (let x = 0; x < W; x++) { const k = x * 4, off = p >= 0 && q >= 0 ? Math.abs(da[p + k] - db[q + k]) + Math.abs(da[p + k + 1] - db[q + k + 1]) + Math.abs(da[p + k + 2] - db[q + k + 2]) : Math.abs(row[o + k] - row[o]) + Math.abs(row[o + k + 1] - row[o + 1]) + Math.abs(row[o + k + 2] - row[o + 2]); if (off > 24) { if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; } } }
    raw.push({ a: [i0, i], b: [j0, j], x: x1 > x0 ? [x0, x1] : [0, W] });
  }
  const places: Place[] = []; for (const p of raw) { const l = places[places.length - 1]; if (l && p.a[0] - l.a[1] < 14 && p.b[0] - l.b[1] < 14) { l.a[1] = p.a[1]; l.b[1] = p.b[1]; l.x = [Math.min(l.x[0], p.x[0]), Math.max(l.x[1], p.x[1])]; } else places.push({ a: [...p.a], b: [...p.b], x: [...p.x] }); }
  const area = raw.reduce((n, p) => n + (p.x[1] - p.x[0]) * Math.max(p.a[1] - p.a[0], p.b[1] - p.b[0]), 0);
  return { places, share: Math.min(1, area / Math.max(1, W * Math.max(a.height, b.height))) };
}
const TALL = 9000;
const pixels = (c: HTMLCanvasElement): Pixels => { const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height); return { width: c.width, height: c.height, data: d.data }; };
export interface Seen { before: HTMLCanvasElement | null; now: HTMLCanvasElement | null; places: Place[]; share: number }
/** A page in two versions, drawn at a width, and what differs. */
export async function compare(was: Finder, now: Finder, page: string, width: number): Promise<Seen> {
  const one = async (f: Finder) => { if (!f.files.info(page)) return null; return withPage(f, page, width, async doc => (await drawing(doc, TALL)).part(0, TALL, 1)); };
  const a = await one(was), b = await one(now);
  return a && b ? { before: a, now: b, ...differ(pixels(a), pixels(b)) } : { before: a, now: b, places: [], share: 1 };
}

/** Pages looked at drawn: what reaches past a phone's edge, and text and buttons that are hard to read or to press. */
export async function checkDrawn(f: Finder, step: (part: number) => boolean | void = () => {}, most = 100): Promise<{ findings: Finding[]; looked: number; of: number }> {
  const all = [...f.files.paths()].filter(p => isPage(p, f.files.info(p))), pages = all.slice(0, most), out: Finding[] = []; let looked = 0;
  for (const p of pages) {
    if (step(looked / pages.length) === false) break;
    const say = (kind: Kind, what: string, n = 1) => out.push({ kind, area: 'screen', page: p, what, n });
    try {
      await withPage(f, p, 375, doc => { const o = past(doc); if (o > 0) say('sideways', String(Math.round(o))); const l = designCheck(doc, true), n = (id: string) => l.filter(x => x.id === id).length; if (n('target')) say('target', '', n('target')); if (n('small')) say('small', '', n('small')); });
      await withPage(f, p, 1280, doc => { const l = designCheck(doc, false).filter(x => x.id === 'contrast'); if (l.length) say('contrast', (l[0].el?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60), l.length); });
    } catch { say('damaged', ''); }
    looked++;
  }
  return { findings: out, looked, of: all.length };
}
