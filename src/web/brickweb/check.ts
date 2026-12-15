// What is wrong with a website before it goes online, read from its files alone: links that lead nowhere, files that are
// not there, parts that come from somewhere else or tell somebody, pages too heavy, what a search engine and a screen
// reader miss. One page is read at a time, so a large website takes no more memory than a small one.
import { local } from '../assets';
import { attr, cssUrls, decode, elements, Finder, SHOWS, srcset, words, XHTML, type El } from './page';
import { isPage, type Missing } from './archive';

export type Area = 'links' | 'files' | 'privacy' | 'weight' | 'search' | 'access' | 'screen';
export const AREAS: Area[] = ['links', 'files', 'privacy', 'weight', 'search', 'access', 'screen'];
export type Kind = 'link' | 'anchor' | 'file' | 'uncaptured' | 'tracker' | 'outside' | 'form' | 'picture' | 'page' | 'title' | 'same-title' | 'description' | 'h1' | 'noindex' | 'lang' | 'alt' | 'label' | 'name' | 'viewport' | 'levels' | 'damaged' | 'sideways' | 'contrast' | 'target' | 'small';
const AREA: Record<Kind, Area> = { link: 'links', anchor: 'links', file: 'files', uncaptured: 'files', damaged: 'files', tracker: 'privacy', outside: 'privacy', form: 'privacy', picture: 'weight', page: 'weight', title: 'search', 'same-title': 'search', description: 'search', h1: 'search', noindex: 'search', lang: 'access', alt: 'access', label: 'access', name: 'access', viewport: 'access', levels: 'access', sideways: 'screen', contrast: 'screen', target: 'screen', small: 'screen' };
/** `what`: the address, file or count it is about; `n`: how many of the same on that page. */
export interface Finding { kind: Kind; area: Area; page: string; what: string; n: number }
export interface Report { findings: Finding[]; pages: number; /** how many pages use each file */ used: Map<string, number>; /** hosts the pages load things from, with how often */ hosts: Map<string, number>; stopped: boolean }

/* hosts whose only work is to count or follow visitors */
export const TRACKERS = /(^|\.)(google-analytics\.com|googletagmanager\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com|connect\.facebook\.net|hotjar\.com|clarity\.ms|segment\.(com|io)|mixpanel\.com|matomo\.cloud|scorecardresearch\.com|quantserve\.com|bat\.bing\.com|analytics\.tiktok\.com|snap\.licdn\.com|px\.ads\.linkedin\.com|static\.ads-twitter\.com|cdn\.amplitude\.com|fullstory\.com|newrelic\.com|nr-data\.net|criteo\.(com|net)|taboola\.com|outbrain\.com|adnxs\.com|yandex\.ru|plausible\.io|cloudflareinsights\.com)$/i;
export const hostOf = (u: string) => { try { return new URL(u.trim().replace(/^\/\//, 'https://')).host.toLowerCase(); } catch { return ''; } };
const web = (u: string) => /^\s*(https?:)?\/\//i.test(u);
const PICTURE = 500_000, WEIGHT = 3_000_000;

export async function checkSite(f: Finder, missing: Missing[] = [], step: (done: number, all: number) => boolean | void = () => {}): Promise<Report> {
  const pages = [...f.files.paths()].filter(p => isPage(p, f.files.info(p))), out = new Map<string, Finding>(), used = new Map<string, number>(), hosts = new Map<string, number>();
  const say = (kind: Kind, page: string, what = '') => { const k = `${kind}\n${page}\n${what}`, had = out.get(k); if (had) had.n++; else out.set(k, { kind, area: AREA[kind], page, what, n: 1 }); };
  const titles = new Map<string, string[]>(), ids = new Map<string, Set<string>>(), jumps: [page: string, to: string, hash: string, href: string][] = [], sheets = new Map<string, string[]>();
  let n = 0, stopped = false, at = Date.now();
  for (const page of pages) {
    if (step(n++, pages.length) === false) { stopped = true; break; }
    if (Date.now() - at > 30) { await new Promise(r => setTimeout(r)); at = Date.now(); }
    let html: string; try { html = decode(await f.files.read(page)); } catch { say('damaged', page); continue; }
    const els = elements(html), uses = new Set<string>(), mine = new Set<string>();
    const outside = (u: string) => { const h = hostOf(u); if (!h) return; hosts.set(h, (hosts.get(h) ?? 0) + 1); say(TRACKERS.test(h) ? 'tracker' : 'outside', page, h); };
    const need = (u: string | undefined, from = page) => { if (!u?.trim()) return; if (web(u)) { outside(u); return; } if (!local(u)) return; const p = f.find(from, u); if (p) uses.add(p); else say('file', page, u.trim().slice(0, 300)); };
    const sheet = async (p: string, deep = 0) => {
      let urls = sheets.get(p);
      if (!urls) { try { urls = cssUrls(decode(await f.files.read(p))); } catch { urls = []; } sheets.set(p, urls); }
      for (const u of urls) { need(u, p); const q = f.find(p, u); if (q && /\.css$/i.test(q) && deep < 4) await sheet(q, deep + 1); }
    };
    const heads: number[] = [], h = (t: string) => els.filter(e => e.tagName === t && e.namespaceURI === XHTML), labels = new Set(h('label').map(e => attr(e, 'for')).filter(Boolean));
    const inLabel = new Set<El>(); for (const l of h('label')) { const go = (x: El) => { for (const c of x.childNodes) if ('tagName' in c) { inLabel.add(c); go(c); } }; go(l); }
    for (const e of els) {
      const id = attr(e, 'id') ?? (e.tagName === 'a' ? attr(e, 'name') : undefined); if (id) mine.add(id);
      for (const [tag, k] of SHOWS) if (e.tagName === tag) need(attr(e, k));
      for (const u of srcset(attr(e, 'srcset') ?? '')) need(u);
      const st = attr(e, 'style'); if (st) for (const u of cssUrls(st)) need(u);
      if (/^h[1-6]$/.test(e.tagName)) heads.push(Number(e.tagName[1]));
      switch (e.tagName) {
        case 'script': need(attr(e, 'src')); break;
        case 'iframe': case 'embed': need(attr(e, 'src')); break;
        case 'object': need(attr(e, 'data')); break;
        case 'style': for (const u of cssUrls(words(e))) need(u); break;
        case 'link': { const rel = (attr(e, 'rel') ?? '').toLowerCase(), href = attr(e, 'href'); if (/stylesheet|icon|preload|manifest/.test(rel)) { need(href); const p = href && /stylesheet/.test(rel) ? f.find(page, href) : null; if (p) await sheet(p); } else if (/preconnect|prefetch/.test(rel) && href && web(href)) outside(href); break; }
        case 'form': { const a = attr(e, 'action'); if (a && web(a)) say('form', page, hostOf(a)); break; }
        case 'a': case 'area': {
          const href = attr(e, 'href'); if (href === undefined) break;
          const to = f.follow(page, href);
          if ('missing' in to) say('link', page, href.trim().slice(0, 300));
          else if ('to' in to) { if (to.to !== page) uses.add(to.to); if (to.hash && to.hash !== 'top' && isPage(to.to, f.files.info(to.to))) jumps.push([page, to.to, to.hash, href.trim()]); }
          if (e.tagName === 'a' && !words(e).trim() && !attr(e, 'aria-label') && !attr(e, 'aria-labelledby') && !attr(e, 'title') && !within(e, x => x.tagName === 'img' && !!attr(x, 'alt')?.trim() || x.tagName === 'title')) say('name', page);
          break;
        }
        case 'img': if (attr(e, 'alt') === undefined && attr(e, 'role') !== 'presentation' && attr(e, 'aria-hidden') !== 'true') say('alt', page); break;
        case 'input': case 'select': case 'textarea': if (!/^(hidden|submit|button|reset|image)$/i.test(attr(e, 'type') ?? '') && !attr(e, 'aria-label') && !attr(e, 'aria-labelledby') && !attr(e, 'title') && !inLabel.has(e) && !labels.has(attr(e, 'id') ?? '')) say('label', page); break;
      }
    }
    const meta = (k: string) => h('meta').find(e => (attr(e, 'name') ?? '').toLowerCase() === k), title = words(h('title')[0] ?? ({ childNodes: [] } as unknown as El)).replace(/\s+/g, ' ').trim();
    if (!title) say('title', page); else titles.set(title, [...titles.get(title) ?? [], page]);
    if (!(attr(meta('description') ?? ({ attrs: [] } as unknown as El), 'content') ?? '').trim()) say('description', page);
    if (h('h1').length !== 1) say('h1', page, String(h('h1').length));
    if (/\bnoindex\b/i.test(attr(meta('robots') ?? ({ attrs: [] } as unknown as El), 'content') ?? '')) say('noindex', page);
    if (!attr(h('html')[0], 'lang')?.trim()) say('lang', page);
    if (!meta('viewport')) say('viewport', page);
    if (heads.some((x, i) => i > 0 && x > heads[i - 1] + 1)) say('levels', page);
    /* what a visitor downloads to see it, each file once */
    let weight = html.length; for (const p of uses) if (!isPage(p, f.files.info(p))) weight += f.files.info(p)?.size ?? 0;
    if (weight > WEIGHT) say('page', page, String(weight));
    for (const p of uses) used.set(p, (used.get(p) ?? 0) + 1);
    ids.set(page, mine);
  }
  for (const [page, to, hash, href] of jumps) if (ids.has(to) && !ids.get(to)!.has(hash)) say('anchor', page, href.slice(0, 300));
  for (const [title, on] of titles) if (on.length > 1) for (const p of on) say('same-title', p, title.slice(0, 200));
  for (const p of used.keys()) { const i = f.files.info(p); if (i && /^image\//.test(i.type) && i.size > PICTURE) say('picture', p, String(i.size)); }
  for (const m of missing) say('uncaptured', m.from ?? '', m.url.slice(0, 300));
  return { findings: [...out.values()], pages: n - (stopped ? 1 : 0), used, hosts, stopped };
}
function within(e: El, f: (x: El) => boolean): boolean { return e.childNodes.some(c => 'tagName' in c && (f(c) || within(c, f))); }
/** What keeps a website from working once it is online: a link or a file that is not there. */
export const blocks = (r: Report) => r.findings.filter(f => ['link', 'file', 'damaged'].includes(f.kind));
