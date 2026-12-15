// A website made to take less room: its pictures no larger than a screen shows, files nothing uses taken out, its films
// and sounds left behind when asked. What a script may ask for by name is never touched.
import { attr, decode, elements, Finder, isSheet, cssUrls, srcset, words } from './page';
import { isPage } from './archive';
import { move } from './refs';
import { local } from '../assets';
import type { Draft } from './draft';

export type Quality = 'balanced' | 'compact';
const ASK: Record<Quality, { side: number; q: number }> = { balanced: { side: 1920, q: 0.82 }, compact: { side: 1280, q: 0.7 } };
/** A picture given smaller: null when it cannot be (or would be no smaller). */
export type Shrink = (b: Uint8Array, type: string, side: number, q: number) => Promise<{ bytes: Uint8Array; type: string } | null>;
export const shrink: Shrink = async (b, type, side, q) => {
  const bmp = await createImageBitmap(new Blob([b as Uint8Array<ArrayBuffer>], { type })).catch(() => null); if (!bmp) return null;
  const k = Math.min(1, side / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const out = await new Promise<Blob | null>(r => c.toBlob(r, 'image/webp', q)); c.width = c.height = 0;
  return out?.type === 'image/webp' ? { bytes: new Uint8Array(await out.arrayBuffer()), type: 'image/webp' } : null;
};
/* pictures that move are left as they are */
const moves = (b: Uint8Array) => { const s = String.fromCharCode(...b.subarray(0, 4096)); return s.includes('acTL') || s.includes('ANIM'); };

/** Everything written in scripts and data files: a name in here is in use, however it is put together with others. */
async function spoken(d: Draft): Promise<string> {
  let s = ''; for (const p of d.paths()) { const i = d.info(p)!; if (/\.(m?js|json|xml|txt|webmanifest|vtt)$/i.test(p) || /javascript|json/.test(i.type)) { if (i.size < 5_000_000) s += decode(await d.read(p)).toLowerCase(); } else if (isPage(p, i)) for (const e of elements(await d.text(p))) if (e.tagName === 'script') s += words(e).toLowerCase(); }
  return s;
}
const nameOf = (p: string) => p.split('/').pop()!.toLowerCase();
export async function pictures(d: Draft, quality: Quality, step: (part: number) => boolean | void = () => {}, by: Shrink = shrink): Promise<{ n: number; saved: number }> {
  const { side, q } = ASK[quality], said = await spoken(d), list = [...d.paths()].filter(p => /^image\/(jpeg|png|webp)$/.test(d.info(p)!.type) && d.info(p)!.size > 40_000 && d.info(p)!.size < 64_000_000 && !said.includes(nameOf(p)));
  const to = new Map<string, string>(); let i = 0, saved = 0; const done = new Map<string, { bytes: Uint8Array; type: string } | null>();
  for (const p of list) {
    if (step(0.8 * i++ / list.length) === false) return { n: 0, saved: 0 };
    const f = d.entry(p)!, k = 'sha256' in f ? f.sha256 : p; let got = done.get(k);
    if (got === undefined) { const b = await d.read(p); got = moves(b) ? null : await by(b, d.info(p)!.type, side, q); done.set(k, got); }
    const was = d.info(p)!.size; if (!got || got.bytes.length > was * 0.85) continue;
    saved += was - got.bytes.length; d.put(p, got.bytes, got.type);
    if (!/\.webp$/i.test(p)) { let name = p.replace(/\.\w+$/, '.webp'); for (let k = 2; d.has(name) || [...to.values()].includes(name); k++) name = p.replace(/\.\w+$/, `-${k}.webp`); to.set(p, name); }
  }
  const n = [...done.values()].filter(Boolean).length; if (to.size) await move(d, to, x => step(0.8 + 0.2 * x));
  return { n, saved };
}
/* files a browser, a search engine or a host asks for without any page saying so */
const ASKED = /^(robots\.txt|sitemap[\w-]*\.xml|favicon\.\w+|apple-touch-icon[\w-]*\.png|browserconfig\.xml|.*\.webmanifest|manifest\.json|ads\.txt|security\.txt|cname|_headers|_redirects|404\.html?|humans\.txt|llms\.txt)$/i;
/** Files no page, style sheet or script uses. */
export async function unused(d: Draft): Promise<string[]> {
  const f = new Finder(d), used = new Set<string>(), said = await spoken(d), add = (from: string, u: string | undefined) => { if (!u || !local(u)) return; const x = f.follow(from, u); if ('to' in x) used.add(x.to); };
  for (const p of d.paths()) {
    if (isPage(p, d.info(p))) for (const e of elements(await d.text(p))) { for (const a of e.attrs) if (/^(src|href|data|poster|background|action|content|data-[\w-]+)$/.test(a.name)) { add(p, a.value); } for (const k of ['srcset', 'imagesrcset', 'data-srcset']) for (const u of srcset(attr(e, k) ?? '')) add(p, u); for (const u of cssUrls(attr(e, 'style') ?? '')) add(p, u); if (e.tagName === 'style') for (const u of cssUrls(words(e))) add(p, u); }
    else if (isSheet(p, d.info(p))) for (const u of cssUrls(await d.text(p))) add(p, u);
  }
  return [...d.paths()].filter(p => !used.has(p) && !isPage(p, d.info(p)) && !ASKED.test(nameOf(p)) && !said.includes(nameOf(p)));
}
/** Takes files out, saying in the website's own list that they were left out and not lost. */
export function leaveOut(d: Draft, paths: string[], reason: string) {
  const add = paths.map(p => ({ url: d.info(p)?.url ?? p, path: p, reason })); for (const p of paths) d.remove(p); d.missing = [...d.missing, ...add];
}
export const media = (d: Draft) => [...d.paths()].filter(p => /^(video|audio)\//.test(d.info(p)!.type));
