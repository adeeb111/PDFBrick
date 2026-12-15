// The parts every page repeats (its top, its menu, its foot): changed in one page, then put into all the others with
// their links made right for where each page is. And links mended one at a time.
import { attr, elements, Finder, type El } from './page';
import { isPage } from './archive';
import { local } from '../assets';
import { dropAttr, inside, pageRefs, relative, setAttr, splice, type Edit } from './refs';
import type { Draft } from './draft';

export type Part = 'top' | 'menu' | 'foot';
const IS: Record<Part, { tag: string; role: string; named: RegExp }> = { top: { tag: 'header', role: 'banner', named: /^(site-?|page-?|main-?)?(header|masthead|top-?bar)$/i }, menu: { tag: 'nav', role: 'navigation', named: /^(main-?|site-?|top-?|primary-?)?(nav|menu|navigation|navbar)$/i }, foot: { tag: 'footer', role: 'contentinfo', named: /^(site-?|page-?|main-?)?(footer|foot|bottom)$/i } };
/** A page's own part: the one marked as such, not one inside an article. */
export function partOf(html: string, part: Part): El | null {
  const w = IS[part], all = elements(html), outer = (e: El) => { for (let x = e.parentNode; x && 'tagName' in x; x = x.parentNode) if (/^(article|section|aside|blockquote)$/.test(x.tagName) || (part === 'menu' ? x.tagName === 'footer' : x.tagName === 'main')) return false; return true; };
  const ok = (e: El) => !!inside(e) && outer(e);
  return all.find(e => attr(e, 'role') === w.role && ok(e)) ?? (part === 'foot' ? [...all].reverse() : all).find(e => e.tagName === w.tag && ok(e))
    ?? all.find(e => /^(div|table|ul)$/.test(e.tagName) && [attr(e, 'id') ?? '', ...(attr(e, 'class') ?? '').split(/\s+/)].some(n => w.named.test(n)) && ok(e)) ?? null;
}
/** Puts a page's part into every other page that has one. Gives the pages changed and those without such a part. */
export async function spread(d: Draft, from: string, part: Part, step: (p: number) => boolean | void = () => {}): Promise<{ changed: number; without: string[] }> {
  const html = await d.text(from), e = partOf(html, part), f = new Finder(d), without: string[] = []; let changed = 0, i = 0;
  if (!e) return { changed: 0, without: [from] };
  const l = e.sourceCodeLocation!, piece = html.slice(l.startOffset, l.endOffset), marks = /aria-current/i.test(piece);
  const pages = [...d.paths()].filter(p => p !== from && isPage(p, d.info(p)));
  for (const p of pages) {
    if (step(i++ / pages.length) === false) break;
    const was = await d.text(p), at = partOf(was, part); if (!at) { without.push(p); continue; }
    let now = pageRefs(piece, u => { if (!local(u)) return u.trim().startsWith('#') && u.trim().length > 1 ? null : null; const to = f.follow(from, u); return 'to' in to ? (to.to === p && to.hash ? `#${to.hash}` : relative(p, to.to) + (/[?#][\s\S]*$/.exec(u.trim())?.[0] ?? '')) : null; });
    if (marks) { const edits: Edit[] = []; for (const a of elements(now)) { if (a.tagName !== 'a') continue; const to = f.follow(p, attr(a, 'href') ?? ''), here = 'to' in to && to.to === p && !to.hash; if (here) edits.push(...setAttr(a, 'aria-current', 'page')); else if (attr(a, 'aria-current') !== undefined) edits.push(...dropAttr(now, a, 'aria-current')); } now = splice(now, edits); }
    const q = at.sourceCodeLocation!, next = was.slice(0, q.startOffset) + now + was.slice(q.endOffset);
    if (next !== was) { d.put(p, next); changed++; }
  }
  return { changed, without };
}

/** How different two names are, in letters to change. */
function far(a: string, b: string): number { let row = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))); row = next; } return row[b.length]; }
/** Files a broken address may have meant, the likeliest first. */
export function meant(d: Draft, href: string): string[] {
  const want = decodeURIComponent(href.replace(/%(?![0-9a-f]{2})/gi, '%25').replace(/[?#].*$/, '')).split('/').filter(x => x && x !== '..').pop()?.toLowerCase().replace(/\.\w+$/, '') ?? '', ext = /\.(\w+)(?:[?#]|$)/.exec(href)?.[1].toLowerCase();
  if (!want) return [];
  return [...d.paths()].filter(p => (ext && !/html?$/.test(ext) ? p.toLowerCase().endsWith(`.${ext}`) : isPage(p, d.info(p))))
    .map(p => { const parts = p.toLowerCase().split('/'), base = parts.pop()!.replace(/\.\w+$/, ''), name = base === 'index' && parts.length ? parts.pop()! : base; return [p, name === want ? 0 : name.length > 2 && want.length > 2 && (name.includes(want) || want.includes(name)) ? 1 : far(name.slice(0, 60), want.slice(0, 60))] as const; })
    .filter(([, n]) => n <= Math.max(2, want.length / 3)).sort((a, b) => a[1] - b[1] || a[0].length - b[0].length).slice(0, 5).map(x => x[0]);
}
/** An address in every page that has it led to another file, or (null) its links taken away and their words left. */
export async function relink(d: Draft, page: string, href: string, to: string | null): Promise<number> {
  const f = new Finder(d), bad = f.follow(page, href); let n = 0;
  const same = (p: string, u: string) => { if (p === page && u.trim() === href.trim()) return true; const x = f.follow(p, u); return 'missing' in x && 'missing' in bad && absolute(p, x.missing) === absolute(page, bad.missing); };
  for (const p of [...d.paths()]) {
    if (!isPage(p, d.info(p))) continue; const was = await d.text(p); let now: string;
    if (to !== null) now = pageRefs(was, u => (same(p, u) ? relative(p, to) : null));
    else now = splice(was, elements(was).filter(e => e.tagName === 'a' && same(p, attr(e, 'href') ?? '#')).flatMap((e): Edit[] => { const at = inside(e), l = e.sourceCodeLocation!; return at ? [[l.startOffset, at[0], ''], [at[1], l.endOffset, '']] : []; }));
    if (now !== was) { d.put(p, now); n++; }
  }
  return n;
}
const absolute = (from: string, u: string) => { const out = u.startsWith('/') ? [] : from.split('/').slice(0, -1); for (const x of u.split('/')) if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); return out.join('/').toLowerCase(); };
