// A website brought up to date. Each change is one the person ticks; together they go into the draft, to be seen beside
// the original before anything is kept. What a page says, and what a computer screen shows, stays unless the change is
// about just that.
import { attr, elements, Finder, isSheet, words, type El } from './page';
import { isPage } from './archive';
import { dropAttr, escAttr, inside, relative, setAttr, splice, cssRefs, type Edit } from './refs';
import { declared, rulesOf } from './css';
import { alike, looksOf, recolour, hexOf } from './look';
import { hostOf, TRACKERS } from './check';
import { local } from '../assets';
import type { Draft } from './draft';

export type Fix = 'phones' | 'tables' | 'markup' | 'access' | 'search' | 'trackers' | 'lazy' | 'css' | 'colours' | 'text' | 'fresh';
/** The changes, and whether each is ticked to begin with (those a computer screen shows are not). */
export const FIXES: [Fix, boolean][] = [['phones', true], ['tables', true], ['markup', true], ['access', true], ['search', true], ['trackers', true], ['lazy', true], ['css', true], ['colours', false], ['text', false], ['fresh', false]];
/** The style sheet these changes write: one for the website, linked last from each page. */
export const SHEET = 'webbrick.css';
const PHONE = '@media (max-width: 767px)';
type Step = (part: number) => boolean | void;

const CSS: Partial<Record<Fix, string>> = {
  tables: `${PHONE} {\n  table[data-wb="wide"] { display: block; max-width: 100%; overflow-x: auto; }\n  table[data-wb="layout"], table[data-wb="layout"] > tbody, table[data-wb="layout"] > tbody > tr, table[data-wb="layout"] > tbody > tr > td { display: block; width: auto !important; height: auto !important; max-width: 100%; box-sizing: border-box; }\n}`,
  text: 'body { line-height: 1.6; }\np, li, dd, blockquote { max-width: 72ch; }\nh1, h2, h3 { line-height: 1.2; text-wrap: balance; }\nimg, video { max-width: 100%; }',
  fresh: 'body { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased; }\nbutton, input, select, textarea { font: inherit; }\nbutton, input[type="submit"], input[type="button"] { min-height: 44px; padding: 8px 18px; border: 1px solid transparent; border-radius: 8px; cursor: pointer; }\ninput:not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"]):not([type="image"]):not([type="range"]):not([type="color"]), select, textarea { min-height: 44px; padding: 8px 12px; border: 1px solid #8a8a8e; border-radius: 8px; box-sizing: border-box; }\nhr { border: 0; border-top: 1px solid currentColor; opacity: .2; }\na { text-underline-offset: .15em; }',
};
/** A part of the sheet, replaced when it is there already. */
async function sheetPart(d: Draft, id: string, css: string) {
  const was = d.has(SHEET) ? await d.text(SHEET) : '', block = `/* ${id} */\n${css}\n/* end ${id} */`, re = new RegExp(`/\\* ${id} \\*/[\\s\\S]*?/\\* end ${id} \\*/`);
  const now = re.test(was) ? was.replace(re, () => block) : `${was}${was ? '\n\n' : ''}${block}`; if (now !== was) d.put(SHEET, now, 'text/css');
}
/** Something put into a page's head, at its end (where its own styles have been read). */
export function intoHead(html: string, piece: string): string {
  const end = /<\/head\s*>/i.exec(html); if (end) return `${html.slice(0, end.index)}${piece}\n${html.slice(end.index)}`;
  const all = elements(html), body = all.find(e => e.tagName === 'body' && e.sourceCodeLocation)?.sourceCodeLocation; if (body) return `${html.slice(0, body.startOffset)}${piece}\n${html.slice(body.startOffset)}`;
  const last = [...all].reverse().find(e => e.sourceCodeLocation && /^(title|meta|link|style|base)$/.test(e.tagName)), at = last?.sourceCodeLocation?.endOffset ?? /<html\b[^>]*>/i.exec(html)?.[0].length ?? /^\s*<!doctype[^>]*>/i.exec(html)?.[0].length ?? 0;
  return `${html.slice(0, at)}\n${piece}${html.slice(at)}`;
}
async function eachPage(d: Draft, f: (html: string, p: string) => string | Promise<string>, step: Step): Promise<number> {
  const pages = [...d.paths()].filter(p => isPage(p, d.info(p))); let n = 0, i = 0, at = Date.now();
  for (const p of pages) {
    if (step(i++ / pages.length) === false) return n;
    if (Date.now() - at > 30) { await new Promise(r => setTimeout(r)); at = Date.now(); }
    const was = await d.text(p), now = await f(was, p); if (now !== was) { d.put(p, now); n++; }
  }
  return n;
}
const link = (d: Draft, step: Step) => eachPage(d, (html, p) => { const f = new Finder(d); return elements(html).some(e => e.tagName === 'link' && f.find(p, attr(e, 'href') ?? '') === SHEET) ? html : intoHead(html, `<link rel="stylesheet" href="${escAttr(relative(p, SHEET))}">`); }, step);

// ---------------------------------------------------------------- phones
/** Rules for phones only, from what the website's own style sheets fix for wide screens. */
function narrow(css: string): string[] {
  const out: string[] = [];
  for (const r of rulesOf(css)) {
    if (r.head.startsWith('@') || r.within.some(w => /max-width|print/i.test(w))) continue;
    const v = new Map(declared(css, r)), px = (k: string) => { const m = /^(\d+(?:\.\d+)?)px\b/.exec(v.get(k) ?? ''); return m ? Number(m[1]) : 0; };
    const set: string[] = [];
    if (px('width') > 320) set.push('width: auto !important', 'max-width: 100% !important');
    if (px('min-width') > 320) set.push('min-width: 0 !important');
    if (/^(left|right)/.test(v.get('float') ?? '') && px('width') > 160) { set.push('float: none !important'); if (px('width') <= 320) set.push('width: auto !important'); }
    for (const k of ['margin-left', 'margin-right', 'padding-left', 'padding-right']) if (px(k) > 80) set.push(`${k}: 16px !important`);
    const cols = v.get('grid-template-columns'); if (cols && !/auto-fi/.test(cols) && cols.replace(/\([^)]*\)/g, '').trim().split(/\s+/).length > 1) set.push('grid-template-columns: minmax(0, 1fr) !important');
    if (set.length) out.push(`  ${r.head} { ${set.join('; ')}; }`);
  }
  return out;
}
async function phones(d: Draft, step: Step): Promise<number> {
  const rules = new Set<string>();
  for (const p of d.paths()) if (p !== SHEET && isSheet(p, d.info(p))) for (const r of narrow(await d.text(p))) rules.add(r);
  const n = await eachPage(d, html => {
    const all = elements(html), edits: Edit[] = [];
    for (const e of all) if (e.tagName === 'style') { const at = inside(e); if (at) for (const r of narrow(html.slice(...at))) rules.add(r); }
    /* widths written into the page itself are told apart by a mark */
    for (const e of all) { if (/^(html|head|body|img|video|canvas|iframe|svg|col|colgroup|input)$/.test(e.tagName) || attr(e, 'data-wb-wide') !== undefined) continue; const w = /(?:^|;)\s*(?:min-)?width\s*:\s*(\d+)px/i.exec(attr(e, 'style') ?? '')?.[1] ?? (/^(table|td|th|div|hr)$/.test(e.tagName) ? /^\s*(\d+)\s*$/.exec(attr(e, 'width') ?? '')?.[1] : undefined); if (Number(w) > 320) edits.push(...setAttr(e, 'data-wb-wide', '')); }
    const now = splice(html, edits), view = all.find(e => e.tagName === 'meta' && (attr(e, 'name') ?? '').toLowerCase() === 'viewport');
    if (!view) return intoHead(now, '<meta name="viewport" content="width=device-width, initial-scale=1">');
    return now;
  }, step);
  await sheetPart(d, 'phones', `${PHONE} {\n  img, video, canvas, iframe, object, embed { max-width: 100%; }\n  img, video { height: auto; }\n  pre { overflow-x: auto; }\n  body { overflow-wrap: break-word; min-width: 0 !important; }\n  [data-wb-wide] { width: auto !important; min-width: 0 !important; max-width: 100% !important; box-sizing: border-box; }\n  table[data-wb-wide] { width: 100% !important; }\n${[...rules].join('\n')}${rules.size ? '\n' : ''}}`);
  return n;
}

// ---------------------------------------------------------------- tables
const has = (e: El, f: (x: El) => boolean): boolean => e.childNodes.some(c => 'tagName' in c && (f(c) || has(c, f)));
const tables = (d: Draft, step: Step) => eachPage(d, html => {
  const edits: Edit[] = [];
  for (const e of elements(html)) {
    if (e.tagName !== 'table' || attr(e, 'data-wb') !== undefined) continue;
    const rows: El[] = []; const go = (x: El) => { for (const c of x.childNodes) if ('tagName' in c) { if (c.tagName === 'tr') rows.push(c); else if (c.tagName !== 'table' && c.tagName !== 'td') go(c); } }; go(e);
    const cells = Math.max(0, ...rows.map(r => r.childNodes.filter(c => c.nodeName === 'td' || c.nodeName === 'th').length)); if (cells < 2) continue;
    const role = attr(e, 'role'), data = role === 'table' || has(e, x => x.tagName === 'th' || x.tagName === 'caption' || x.tagName === 'thead');
    const layout = !data && (role === 'presentation' || role === 'none' || has(e, x => x.tagName === 'table' || /^(h[1-6]|nav|form|ul)$/.test(x.tagName)));
    edits.push(...setAttr(e, 'data-wb', layout ? 'layout' : 'wide')); if (layout && !role) edits.push(...setAttr(e, 'role', 'presentation'));
  }
  return splice(html, edits);
}, step);

// ---------------------------------------------------------------- old markup
const colour = (v: string) => hexOf(v) ?? hexOf(`#${v.trim()}`) ?? (/^[a-z]+$/i.test(v.trim()) ? v.trim() : null);
const SIZE = ['', 'x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large'];
const RENAME: Record<string, string> = { center: 'div', font: 'span', big: 'span', tt: 'code', strike: 's', acronym: 'abbr', marquee: 'div', blink: 'span', nobr: 'span', basefont: '', dir: 'ul' };
async function markup(d: Draft, step: Step): Promise<number> {
  /* (an old tag the website's own styles name is left: renamed, it would lose them) */
  let sheets = ''; for (const p of d.paths()) if (isSheet(p, d.info(p))) sheets += await d.text(p);
  const styled = new Set(Object.keys(RENAME).filter(k => new RegExp(`(^|[\\s,>+~}])${k}(?=[\\s,.:#>+~{[])`, 'i').test(sheets)));
  return eachPage(d, html => {
    const edits: Edit[] = [];
    for (const e of elements(html)) {
      const l = e.sourceCodeLocation; if (!l?.startTag && !l) continue; const css: string[] = [], tag = e.tagName, start = l.startTag ?? l;
      const to = RENAME[tag], swap = to && l.startTag && l.endTag && !styled.has(tag);
      const take = (k: string, f: (v: string) => string | null) => { const v = attr(e, k); if (v === undefined) return; const x = f(v); if (x === null) return; if (x) css.push(x); edits.push(...dropAttr(html, e, k)); };
      if (swap) {
        edits.push([start.startOffset + 1, start.startOffset + 1 + tag.length, to], [l.endTag!.startOffset + 2, l.endTag!.startOffset + 2 + tag.length, to]);
        if (tag === 'center') { css.push('text-align: center'); }
        if (tag === 'big') css.push('font-size: larger'); if (tag === 'nobr') css.push('white-space: nowrap');
        if (tag === 'font') {
          take('color', v => { const c = colour(v); return c ? `color: ${c}` : ''; }); take('face', v => `font-family: ${v.replace(/"/g, "'")}`);
          take('size', v => { const m = /^\s*([+-]?)(\d+)/.exec(v); if (!m) return ''; return `font-size: ${SIZE[Math.max(1, Math.min(7, m[1] ? 3 + Number(m[1] + m[2]) : Number(m[2])))]}`; });
        }
      }
      if (/^(body|table|tr|td|th|thead|tbody|tfoot)$/.test(tag)) take('bgcolor', v => { const c = colour(v); return c ? `background-color: ${c}` : null; });
      if (tag === 'body') take('text', v => { const c = colour(v); return c ? `color: ${c}` : null; });
      if (/^(p|h[1-6]|div|td|th|tr)$/.test(tag)) take('align', v => (/^(left|right|center|justify)$/i.test(v.trim()) && tag !== 'div' ? `text-align: ${v.trim().toLowerCase()}` : null));
      if (/^(td|th|tr)$/.test(tag)) take('valign', v => (/^(top|middle|bottom|baseline)$/i.test(v.trim()) ? `vertical-align: ${v.trim().toLowerCase()}` : null));
      if (css.length) edits.push(...setAttr(e, 'style', [...css, ...(attr(e, 'style')?.trim() ? [attr(e, 'style')!.trim()] : [])].join('; ')));
    }
    return splice(html, edits);
  }, step);
}

// ---------------------------------------------------------------- what a screen reader and a search engine need
async function access(d: Draft, step: Step, lang?: string): Promise<number> {
  const count = new Map<string, number>();
  for (const p of d.paths()) if (isPage(p, d.info(p))) { const l = /<html\b[^>]*\slang\s*=\s*["']?([\w-]+)/i.exec(await d.text(p))?.[1]; if (l) count.set(l, (count.get(l) ?? 0) + 1); }
  const say = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? lang;
  return eachPage(d, html => {
    const all = elements(html), edits: Edit[] = [], root = all.find(e => e.tagName === 'html'), named = new Set(all.filter(e => e.tagName === 'label').map(e => attr(e, 'for')));
    if (root && say && !attr(root, 'lang')?.trim()) { const own = attr(root, 'xml:lang'); edits.push(...setAttr(root, 'lang', own || say)); }
    for (const e of all) {
      if (e.tagName === 'img' && attr(e, 'alt') === undefined) {
        const spacer = Number(attr(e, 'width') ?? 99) <= 2 || Number(attr(e, 'height') ?? 99) <= 2 || /(spacer|blank|pixel|transparent|clear)\.(gif|png)$/i.test(attr(e, 'src') ?? ''), title = attr(e, 'title')?.trim();
        /* (only what the page itself says: a description nobody wrote is not made up here) */
        if (spacer) edits.push(...setAttr(e, 'alt', '')); else if (title) edits.push(...setAttr(e, 'alt', title));
      }
      if (/^(input|textarea|select)$/.test(e.tagName) && !/^(hidden|submit|button|reset|image)$/i.test(attr(e, 'type') ?? '') && !attr(e, 'aria-label') && !attr(e, 'aria-labelledby') && !attr(e, 'title') && !named.has(attr(e, 'id') ?? '\n')) {
        let up = e.parentNode, held = false; while (up && 'tagName' in up) { if (up.tagName === 'label') held = true; up = up.parentNode; }
        const text = attr(e, 'placeholder')?.trim() ?? ''; if (!held && text) edits.push(...setAttr(e, 'aria-label', text));
      }
      if (e.tagName === 'meta' && (attr(e, 'name') ?? '').toLowerCase() === 'viewport') { const v = attr(e, 'content') ?? '', now = v.split(',').map(x => x.trim()).filter(x => !/^(user-scalable\s*=\s*(no|0)|maximum-scale)/i.test(x)).join(', '); if (now !== v && now.split(',').length !== v.split(',').length) edits.push(...setAttr(e, 'content', now)); }
    }
    return splice(html, edits);
  }, step);
}
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, '')}…`);
const search = (d: Draft, step: Step) => eachPage(d, html => {
  const all = elements(html), text = (e?: El) => (e ? words(e).replace(/\s+/g, ' ').trim() : ''), add: string[] = [], edits: Edit[] = [];
  const title = all.find(e => e.tagName === 'title' && e.parentNode && 'tagName' in e.parentNode && e.parentNode.tagName === 'head'), head = text(all.find(e => e.tagName === 'h1' && text(e)) ?? all.find(e => e.tagName === 'h2' && text(e)));
  if (!text(title) && head) { const at = title && inside(title); if (at) edits.push([...at, escAttr(clip(head, 65))]); else add.push(`<title>${escAttr(clip(head, 65))}</title>`); }
  const about = all.find(e => e.tagName === 'meta' && (attr(e, 'name') ?? '').toLowerCase() === 'description'), p = text(all.find(e => e.tagName === 'p' && text(e).length > 50));
  if (!(attr(about ?? ({ attrs: [] } as unknown as El), 'content') ?? '').trim() && p) { if (about) edits.push(...setAttr(about, 'content', clip(p, 155))); else add.push(`<meta name="description" content="${escAttr(clip(p, 155))}">`); }
  const now = splice(html, edits); return add.length ? intoHead(now, add.join('\n')) : now;
}, step);

// ---------------------------------------------------------------- trackers, loading, style sheets
const COUNTS = /\b(gtag\s*\(|GoogleAnalyticsObject|_gaq\b|google-analytics\.com|googletagmanager\.com|fbq\s*\(|connect\.facebook\.net|hotjar|clarity\.ms|_paq\b|mixpanel\.|ttq\.|_linkedin_partner_id|twq\s*\()/;
const trackers = (d: Draft, step: Step) => eachPage(d, html => {
  const edits: Edit[] = [], own = (u?: string) => !!u && TRACKERS.test(hostOf(u));
  for (const e of elements(html)) {
    const l = e.sourceCodeLocation; if (!l) continue; let end = l.endOffset; const eat = () => { if (/\s/.test(html[l.startOffset - 1] ?? '') && html[end] === '\n') end++; edits.push([l.startOffset, end, '']); };
    if (e.tagName === 'script') { const code = words(e); if (own(attr(e, 'src')) || !attr(e, 'src') && code.length < 20_000 && COUNTS.test(code)) eat(); }
    else if (/^(img|iframe)$/.test(e.tagName) && own(attr(e, 'src')) || e.tagName === 'link' && own(attr(e, 'href'))) eat();
    else if (e.tagName === 'noscript' && COUNTS.test(html.slice(l.startOffset, l.endOffset)) && l.endOffset - l.startOffset < 2000) eat();
  }
  return splice(html, edits);
}, step);
const lazy = (d: Draft, step: Step) => eachPage(d, html => {
  let n = 0; const edits: Edit[] = [];
  for (const e of elements(html)) { if (e.tagName === 'img' || e.tagName === 'iframe') { if (n++ < 3 || attr(e, 'loading') || attr(e, 'fetchpriority') === 'high') continue; edits.push(...setAttr(e, 'loading', 'lazy')); } }
  return splice(html, edits);
}, step);
async function tidyCss(d: Draft, step: Step): Promise<number> {
  let n = 0; const seen = new Map<string, string[]>();
  /* a rule written twice the same way, in the same place: the last one is what counts */
  for (const p of [...d.paths()]) {
    if (!isSheet(p, d.info(p))) continue; const was = await d.text(p), last = new Map<string, number>(), all = rulesOf(was), k = (i: number) => `${all[i].within.join('|')}\n${all[i].head.replace(/\s+/g, ' ')}\n${was.slice(...all[i].body).replace(/\s+/g, ' ').trim()}`;
    all.forEach((_, i) => last.set(k(i), i));
    const now = splice(was, all.flatMap((r, i): Edit[] => (last.get(k(i)) === i || /!important/i.test(was.slice(...r.body)) ? [] : [[r.from, was[r.to] === '\n' ? r.to + 1 : r.to, '']]))); if (now !== was) { d.put(p, now); n++; }
  }
  /* the same <style> in several pages becomes one file they share (its addresses are read from each page's own place) */
  const key = (css: string, p: string) => `${/url\(|@import/i.test(css) ? p.split('/').slice(0, -1).join('/') : ''}\n${css.trim()}`;
  for (const p of d.paths()) if (isPage(p, d.info(p))) { const html = await d.text(p); for (const e of elements(html)) { const at = e.tagName === 'style' && !attr(e, 'media') && ours(e) ? inside(e) : null; if (at && at[1] - at[0] > 80) { const q = key(html.slice(...at), p); const l = seen.get(q) ?? []; if (!l.includes(p)) l.push(p); seen.set(q, l); } } }
  const files = new Map<string, string>(); let i = 1;
  for (const [q, l] of seen) if (l.length > 1) { let name = `shared-${i}.css`; while (d.has(name)) name = `shared-${++i}.css`; i++; const css = q.slice(q.indexOf('\n') + 1); d.put(name, cssRefs(css, u => (local(u) ? relative(name, new Finder(d).find(l[0], u) ?? '') || null : null)), 'text/css'); files.set(q, name); }
  if (files.size) n += await eachPage(d, (html, p) => splice(html, elements(html).flatMap((e): Edit[] => { const at = e.tagName === 'style' && !attr(e, 'media') && ours(e) ? inside(e) : null, name = at ? files.get(key(html.slice(...at), p)) : undefined, l = e.sourceCodeLocation!; return name ? [[l.startOffset, l.endOffset, `<link rel="stylesheet" href="${escAttr(relative(p, name))}">`]] : []; })), step);
  return n;
}
const ours = (e: El) => e.namespaceURI === 'http://www.w3.org/1999/xhtml' && !(e.parentNode && 'tagName' in e.parentNode && e.parentNode.tagName === 'noscript');

/** Makes the changes ticked. Gives, for each, the files it changed. Stopped by `step` answering false. */
export async function improve(d: Draft, fixes: Fix[], step: (part: number) => boolean | void = () => {}, o: { lang?: string } = {}): Promise<Map<Fix, number>> {
  const out = new Map<Fix, number>(), order = FIXES.map(f => f[0]).filter(f => fixes.includes(f)); let i = 0, go = true;
  const part: Step = p => { if (step((i + p) / (order.length + 1)) === false) go = false; return go; };
  for (const f of order) {
    const n = await ({ phones, tables, markup, search, trackers, lazy, css: tidyCss, access: (x: Draft, s: Step) => access(x, s, o.lang), colours: async (x: Draft, s: Step) => { const to = alike((await looksOf(x)).colours); return to.size ? recolour(x, to, s) : 0; }, text: async () => 1, fresh: async () => 1 } as Record<Fix, (d: Draft, s: Step) => Promise<number>>)[f](d, part);
    if (!go) break; if (CSS[f] && n) await sheetPart(d, f, CSS[f]!); out.set(f, n); i++;
  }
  if (go && d.has(SHEET)) await link(d, part);
  return out;
}
