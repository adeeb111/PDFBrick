// A website's own tests: what must hold, kept inside its file and asked again whenever it changes. Read from the pages
// as they are written (scripts do not run here), except the one about phones, which looks at them drawn. And the seal:
// what was found when the website was last made ready, for the app that puts it online.
import { attr, decode, elements, Finder, words, type El } from './page';
import { EXTRA, isPage, type Archive } from './archive';
import { blocks, checkSite, type Report } from './check';
import { partOf } from './shared';
import type { Draft } from './draft';

export type Ask = 'title' | 'heading' | 'text' | 'no-text' | 'leads' | 'element' | 'no-broken' | 'no-trackers' | 'described' | 'under' | 'fits';
/** page: '*' for every one. leads: the link's words, and where it must go. under: megabytes in all. */
export interface Rule { ask: Ask; page: string; what: string; to?: string }
export interface Result { rule: Rule; ok: boolean; /** what was found instead, or the pages it fails on */ found: string }
export const PER_PAGE: Ask[] = ['title', 'heading', 'text', 'no-text', 'leads', 'element', 'fits'];
const ASKS = new Set<Ask>([...PER_PAGE, 'no-broken', 'no-trackers', 'described', 'under']);

export async function rulesIn(a: Archive): Promise<Rule[]> {
  const v = await a.extra(EXTRA.tests) as { tests?: unknown } | null, l = Array.isArray(v?.tests) ? v.tests : [];
  return l.filter((r): r is Rule => !!r && typeof r === 'object' && ASKS.has(r.ask) && typeof r.page === 'string' && typeof r.what === 'string' && (r.to === undefined || typeof r.to === 'string')).slice(0, 2000);
}
export const rulesBytes = (tests: Rule[]) => (tests.length ? new TextEncoder().encode(JSON.stringify({ tests })) : null);

const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
export const textOf = (all: El[]) => flat(all.filter(e => !/^(script|style|template|noscript|title|head)$/.test(e.tagName)).flatMap(e => e.childNodes.map(c => (c.nodeName === '#text' && 'value' in c ? c.value : ''))).join(' '));
/** Whether an element answers to a simple selector: tag, #id, .class, [name], [name=value], or several of them together. */
export function answers(e: El, sel: string): boolean {
  const parts = sel.trim().match(/[#.]?[\w-]+|\[[^\]]+\]|\*/g); if (!parts || parts.join('') !== sel.trim()) return false;
  return parts.every(p => { if (p === '*') return true; if (p[0] === '#') return attr(e, 'id') === p.slice(1); if (p[0] === '.') return (attr(e, 'class') ?? '').split(/\s+/).includes(p.slice(1)); if (p[0] === '[') { const m = /^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/.exec(p); return !!m && (m[2] === undefined ? attr(e, m[1]) !== undefined : attr(e, m[1]) === m[2]); } return e.tagName === p.toLowerCase(); });
}
export async function runRules(d: Draft, rules: Rule[], o: { report?: Report; fits?: (page: string) => Promise<number>; step?: (part: number) => boolean | void } = {}): Promise<Result[]> {
  const f = new Finder(d), pages = [...d.paths()].filter(p => isPage(p, d.info(p))), out: Result[] = []; let last: [string, El[], string] | null = null;
  const read = async (p: string) => { if (last?.[0] !== p) { const all = elements(decode(await d.read(p))); last = [p, all, textOf(all)]; } return last!; };
  const report = async () => (o.report ??= await checkSite(f, d.missing));
  /* (a page at a time: every test of a page is asked while it is open) */
  const bad = new Map<Rule, string[]>(), single = rules.filter(r => PER_PAGE.includes(r.ask)); let i = 0;
  for (const p of pages) {
    const mine = single.filter(r => r.page === '*' || r.page === p); if (!mine.length) continue; if (o.step?.(i++ / pages.length) === false) return [];
    const [, all, text] = await read(p), say = (r: Rule, x: string) => bad.set(r, [...bad.get(r) ?? [], r.page === '*' ? p : x]);
    for (const r of mine) {
      if (r.ask === 'title') { const now = flat(words(all.find(e => e.tagName === 'title') ?? ({ childNodes: [] } as unknown as El))); if (now !== r.what) say(r, now); }
      if (r.ask === 'heading') { const h = all.filter(e => e.tagName === 'h1').map(e => flat(words(e))); if (!h.includes(flat(r.what))) say(r, h[0] ?? ''); }
      if (r.ask === 'text' && !text.toLowerCase().includes(flat(r.what).toLowerCase())) say(r, '');
      if (r.ask === 'no-text' && text.toLowerCase().includes(flat(r.what).toLowerCase())) say(r, r.what);
      if (r.ask === 'element' && !all.some(e => answers(e, r.what))) say(r, '');
      if (r.ask === 'leads') { const links = all.filter(e => e.tagName === 'a' && (flat(words(e)) || attr(e, 'aria-label') || '').toLowerCase() === r.what.toLowerCase()), to = links.map(e => f.follow(p, attr(e, 'href') ?? '')).map(x => ('to' in x ? x.to : 'out' in x ? x.out : x.missing)); if (!to.includes(r.to ?? '')) say(r, to[0] ?? ''); }
      if (r.ask === 'fits' && o.fits) { const w = await o.fits(p); if (w > 0) say(r, `+${w}px`); }
    }
  }
  for (const r of rules) {
    if (PER_PAGE.includes(r.ask)) { const b = bad.get(r), there = r.page === '*' || d.has(r.page); out.push({ rule: r, ok: there && !b, found: !there ? r.page : (b ?? []).slice(0, 3).join(', ') + ((b?.length ?? 0) > 3 ? '…' : '') }); continue; }
    if (r.ask === 'under') { let n = 0; const seen = new Set<string>(); for (const p of d.paths()) { const e = d.entry(p)!; if ('sha256' in e) { if (seen.has(e.sha256)) continue; seen.add(e.sha256); } n += d.info(p)!.size; } out.push({ rule: r, ok: n <= Number(r.what) * 1e6, found: `${(n / 1e6).toFixed(1)} MB` }); continue; }
    const rep = await report(), l = r.ask === 'no-broken' ? blocks(rep) : rep.findings.filter(x => (r.ask === 'no-trackers' ? x.kind === 'tracker' : x.kind === 'alt'));
    out.push({ rule: r, ok: !l.length, found: l.slice(0, 3).map(x => x.page).join(', ') });
  }
  return out;
}
/** Tests made from the website as it is: each page's title and main heading, and where its menu leads. */
export async function rulesFrom(d: Draft): Promise<Rule[]> {
  const f = new Finder(d), out: Rule[] = [{ ask: 'no-broken', page: '*', what: '' }];
  for (const p of [...d.paths()].filter(x => isPage(x, d.info(x))).slice(0, 300)) {
    const html = decode(await d.read(p)), all = elements(html), title = flat(words(all.find(e => e.tagName === 'title') ?? ({ childNodes: [] } as unknown as El))), h = all.find(e => e.tagName === 'h1'), head = h ? flat(words(h)) : '';
    if (title) out.push({ ask: 'title', page: p, what: title }); if (head) out.push({ ask: 'heading', page: p, what: head });
    if (p === d.start) { const nav = partOf(html, 'menu'), from = nav?.sourceCodeLocation, seen = new Set<string>(); for (const e of all) { const l = e.sourceCodeLocation; if (e.tagName !== 'a' || !l || !from || l.startOffset < from.startOffset || l.endOffset > from.endOffset) continue; const w = flat(words(e)), to = f.follow(p, attr(e, 'href') ?? ''); if (w && 'to' in to && !seen.has(w)) { seen.add(w); out.push({ ask: 'leads', page: p, what: w, to: to.to }); } } }
  }
  return out;
}

/** What was found when the website was made ready. It stands only for what it names: the website (the index's hash) and
 *  the tests it was asked (the hash of integrity/tests.json as it is in the file, '' without one). A change to either
 *  breaks it. `policy`: which set of checks it was; a seal from an earlier set does not stand. */
export interface Seal { index: string; rules: string; policy: number; at: string; by: string; pages: number; broken: number; trackers: number; tests: { passed: number; failed: number } }
export const POLICY = 1;
export const sealOf = (index: string, rules: string, by: string, r: Report, results: Result[], at = new Date()): Seal => ({ index, rules, policy: POLICY, at: at.toISOString(), by, pages: r.pages, broken: blocks(r).length, trackers: r.findings.filter(f => f.kind === 'tracker').length, tests: { passed: results.filter(x => x.ok).length, failed: results.filter(x => !x.ok).length } });
/** The file's seal while it still stands; null when there is none, or the website or its tests changed since. */
export async function sealIn(a: Archive): Promise<Seal | null> {
  const s = await a.extra(EXTRA.seal) as Seal | null;
  if (!s || s.index !== a.manifest.index.sha256 || s.policy !== POLICY || !s.tests || typeof s.at !== 'string') return null;
  return s.rules === await a.hashOf(EXTRA.tests).catch(() => null) ? s : null;
}
