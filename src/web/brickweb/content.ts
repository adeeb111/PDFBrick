// Collections: news, products, people, anything a website repeats. One page is the pattern; each entry fills its marked
// places and becomes a page, and a list page shows them all. The pages are ordinary HTML; the collection itself stays in
// the file (studio/content.json) and never goes online.
import { attr, elements, Finder, words, type El } from './page';
import { EXTRA, isPage, type Archive } from './archive';
import { escAttr, inside, pageRefs, relative, setAttr, splice, type Edit } from './refs';
import { local } from '../assets';
import type { Draft } from './draft';

export type FieldKind = 'line' | 'text' | 'date' | 'picture';
/** `at`: the marked element, by its tag and place under each element above it (html/body/main:1/h1:1). */
export interface Field { key: string; name: string; kind: FieldKind; at: string }
export interface Entry { page: string; values: Record<string, string>; /** kept here, not made into a page */ draft?: boolean; /** its page as it was when it was taken offline, to put back */ own?: string }
export interface List { page: string; /** the element holding the items */ at: string; /** one item, with {{key}} and {{page}} in it */ item: string }
export interface Collection { name: string; /** the pattern's own page, and its source when the collection was made */ from: string; pattern: string; fields: Field[]; entries: Entry[]; list?: List }

export async function collectionsIn(a: Archive): Promise<Collection[]> {
  const v = await a.extra(EXTRA.content) as { collections?: unknown } | null, l = Array.isArray(v?.collections) ? v.collections : [], s = (x: unknown) => typeof x === 'string';
  return l.filter((c): c is Collection => !!c && s(c.name) && s(c.from) && s(c.pattern) && Array.isArray(c.fields) && c.fields.every((f: Field) => f && s(f.key) && s(f.name) && s(f.at)) && Array.isArray(c.entries) && c.entries.every((e: Entry) => e && s(e.page) && !!e.values && typeof e.values === 'object'));
}
export const contentBytes = (collections: Collection[]) => (collections.length ? new TextEncoder().encode(JSON.stringify({ collections })) : null);

const up = (e: El) => (e.parentNode && 'tagName' in e.parentNode ? e.parentNode : null);
/** Where an element is, in a way that holds for another page built the same. */
export function placeOf(e: El): string {
  const out: string[] = []; for (let x: El | null = e; x; x = up(x)) { const p = up(x), n = p ? p.childNodes.filter((c): c is El => 'tagName' in c && c.tagName === x!.tagName).indexOf(x) + 1 : 1; out.unshift(`${x.tagName}:${n}`); }
  return out.join('/');
}
export const at = (all: El[], place: string) => all.find(e => placeOf(e) === place) ?? null;
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const below = (e: El): El[] => e.childNodes.flatMap(c => ('tagName' in c ? [c, ...below(c)] : []));

/** A guess at a page's places: its heading, its date, its picture, and the block that holds its text. */
export function guess(html: string, t: (s: string) => string): Field[] {
  const all = elements(html), main = all.find(e => e.tagName === 'main' || e.tagName === 'article') ?? all.find(e => e.tagName === 'body')!, in_ = below(main), out: Field[] = [];
  const h = in_.find(e => e.tagName === 'h1') ?? in_.find(e => e.tagName === 'h2'); if (h) out.push({ key: 'title', name: t('Title'), kind: 'line', at: placeOf(h) });
  const when = in_.find(e => e.tagName === 'time') ?? in_.find(e => /\b(date|posted|published)\b/i.test(attr(e, 'class') ?? '') && flat(words(e)).length < 40); if (when) out.push({ key: 'date', name: t('Date'), kind: 'date', at: placeOf(when) });
  const pic = in_.find(e => e.tagName === 'img'); if (pic) out.push({ key: 'picture', name: t('Picture'), kind: 'picture', at: placeOf(pic) });
  /* the text: an element with two or more paragraphs of its own, else the one paragraph */
  const taken = new Set([h, when, pic]), holds = (e: El) => [...taken].some(x => { for (let y: El | null = x ?? null; y; y = up(y)) if (y === e) return true; return false; });
  const block = in_.filter(e => !/^p$/.test(e.tagName) && !holds(e) && e.childNodes.filter(c => c.nodeName === 'p').length > 1).sort((a, b) => words(b).length - words(a).length)[0] ?? in_.filter(e => e.tagName === 'p' && !holds(e) && !taken.has(e)).sort((a, b) => words(b).length - words(a).length)[0];
  if (block) out.push({ key: 'text', name: t('Text'), kind: 'text', at: placeOf(block) });
  return out;
}
/** What a page has in those places; null when it is not built like the pattern. */
export function valuesOf(html: string, fields: Field[], page: string): Record<string, string> | null {
  const all = elements(html), out: Record<string, string> = {}; let hit = 0;
  for (const f of fields) {
    const e = at(all, f.at); if (!e) { if (f.kind === 'line') return null; out[f.key] = ''; continue; } hit++;
    if (f.kind === 'picture') { const src = attr(e, 'src') ?? ''; out[f.key] = local(src) ? absolute(page, src) : src; const alt = attr(e, 'alt'); if (alt) out[`${f.key}:alt`] = alt; } else if (f.kind === 'text') { const x = inside(e); out[f.key] = x ? html.slice(...x).trim() : ''; } else out[f.key] = flat(words(e)) || attr(e, 'datetime') || '';
  }
  return hit * 2 > fields.length ? out : null;
}
const absolute = (from: string, u: string) => { const out = u.startsWith('/') ? [] : from.split('/').slice(0, -1); for (const x of decodeURIComponent(u.replace(/%(?![0-9a-f]{2})/gi, '%25').replace(/[?#].*$/, '')).split('/')) if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); return out.join('/'); };
const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Text as typed, as HTML: paragraphs at empty lines. What was taken from a page is HTML already and stays. */
export const bodyOf = (v: string, one = false) => (/^\s*<[a-z!]/i.test(v) ? v : one ? escText(v).replace(/\n/g, '<br>') : v.trim().split(/\n\s*\n/).map(p => `<p>${escText(p.trim()).replace(/\n/g, '<br>')}</p>`).join('\n'));

/** One entry's page, made from the pattern. `only`: the places to write (all of them when not given). */
export function pageOf(c: Collection, e: Entry, only?: ReadonlySet<string>): string {
  const all = elements(c.pattern), edits: Edit[] = [];
  for (const f of c.fields) {
    if (only && !only.has(f.key)) continue;
    const x = at(all, f.at); if (!x) continue; const v = e.values[f.key] ?? '';
    if (f.kind === 'picture') { if (v) { edits.push(...setAttr(x, 'src', local(v) ? relative(c.from, v) : v)); const l = x.sourceCodeLocation?.attrs; if (l?.srcset) edits.push([l.srcset.startOffset, l.srcset.endOffset, '']); if (attr(x, 'alt')) edits.push(...setAttr(x, 'alt', e.values[`${f.key}:alt`] ?? e.values.title ?? '')); } else { const l = x.sourceCodeLocation!; edits.push([l.startOffset, l.endOffset, '']); } continue; }
    const i = inside(x); if (!i) continue; edits.push([...i, f.kind === 'text' ? bodyOf(v, x.tagName === 'p') : escText(v)]);
    if (x.tagName === 'time' && attr(x, 'datetime')) if (/^\d{4}-\d\d-\d\d/.test(v)) edits.push(...setAttr(x, 'datetime', v)); else { const l = x.sourceCodeLocation!.attrs!.datetime; edits.push([l.startOffset, l.endOffset, '']); }
  }
  const title = all.find(x => x.tagName === 'title'), i = title && inside(title), head = e.values.title ?? '';
  /* the pattern's own heading in its title gives way to the entry's; what else is in it (the website's name) stays */
  if (i && head && (!only || only.has('title'))) { const own = c.fields.find(f => f.key === 'title'), h = own && at(all, own.at), was = h ? flat(words(h)) : '', now = flat(words(title!)); edits.push([...i, escText(was && now.includes(was) ? now.replace(was, () => head) : head)]); }
  const about = all.find(x => x.tagName === 'meta' && (attr(x, 'name') ?? '').toLowerCase() === 'description'); if (about && (!only || only.has('text'))) { const text = flat((e.values.text ?? '').replace(/<[^>]*>/g, ' ')); if (text) edits.push(...setAttr(about, 'content', text.length > 155 ? `${text.slice(0, 154).replace(/\s+\S*$/, '')}…` : text)); }
  const html = splice(c.pattern, edits); if (e.page === c.from) return html;
  return pageRefs(html, u => (local(u) ? relative(e.page, absolute(c.from, u)) + (/[?#][\s\S]*$/.exec(u.trim())?.[0] ?? '') : null));
}
/** The element in a page whose parts link to the entries, and one of those parts as their pattern. */
export function listIn(html: string, page: string, c: Collection, f: Finder): List | null {
  const all = elements(html), to = new Map(c.entries.map(e => [e.page, e])), links = all.filter(e => e.tagName === 'a' && (x => 'to' in x && to.has(x.to))(f.follow(page, attr(e, 'href') ?? ''))); if (!links.length) return null;
  const goes = (e: El) => { const x = f.follow(page, attr(e, 'href') ?? ''); return 'to' in x ? x.to : ''; };
  /* the element with the most parts that each lead to one entry (a menu that leads to one of them is not the list) */
  const held = new Map<El, Map<El, Set<string>>>(); for (const k of links) for (let x: El = k, p = up(x); p && !/^(html|body)$/.test(x.tagName); x = p, p = up(x)) { const m = held.get(p) ?? new Map<El, Set<string>>(); m.set(x, (m.get(x) ?? new Set<string>()).add(goes(k))); held.set(p, m); }
  let hold: El | null = null, item: El | null = null, best = 0;
  for (const [p, m] of held) { if (!inside(p) || /^(html|body|head|nav)$/.test(p.tagName)) continue; const ones = [...m].filter(([, to_]) => to_.size === 1), n = new Set(ones.map(([, t_]) => [...t_][0])).size, e = ones[0]?.[0]; if (!e || n < m.size) continue; const entry = to.get([...ones[0][1]][0])!, text = flat(words(e)), like = /^(li|article|tr)$/.test(e.tagName) ? 2 : /^(div|section)$/.test(e.tagName) ? 1 : 0, score = n * 100 + like * 10 + (text.includes(flat(entry.values.title ?? '\n')) ? 8 : 0) + (entry.values.date && text.includes(flat(entry.values.date)) ? 4 : 0); if (score > best) { best = score; hold = p; item = e; } }
  if (!hold || !item) return null;
  const l = item.sourceCodeLocation!, src = html.slice(l.startOffset, l.endOffset), e = to.get([...held.get(hold)!.get(item)!][0])!, parts = elements(`<!doctype html><body>${src}`), off = '<!doctype html><body>'.length, edits: Edit[] = [];
  for (const x of parts) {
    if (!x.sourceCodeLocation || x.sourceCodeLocation.startOffset < off) continue;
    if (x.tagName === 'a' && goes(x) === e.page) edits.push(...setAttr(x, 'href', '{{page}}'));
    if (x.tagName === 'img' && e.values.picture && absolute(page, attr(x, 'src') ?? '') === e.values.picture) edits.push(...setAttr(x, 'src', '{{picture}}'));
    const i = inside(x), own = flat(words(x)); if (!i || !own || x.childNodes.some(n => 'tagName' in n)) continue;
    const key = own === flat(e.values.title ?? '') ? 'title' : own === flat(e.values.date ?? '') ? 'date' : own.length > 20 && flat((e.values.text ?? '').replace(/<[^>]*>/g, ' ')).startsWith(own.replace(/…$|\.\.\.$/, '').trim()) ? 'summary' : null; if (key) edits.push([...i, `{{${key}}}`]);
  }
  const made = splice(`<!doctype html><body>${src}`, edits).slice(off); return /\{\{page\}\}/.test(made) ? { page, at: placeOf(hold), item: made } : null;
}
const newest = (a: Entry, b: Entry) => { const t = (e: Entry) => Date.parse(e.values.date ?? ''); const x = t(a), y = t(b); return Number.isNaN(x) || Number.isNaN(y) ? 0 : y - x; };
export function listHtml(c: Collection, list: List): string {
  return c.entries.filter(e => !e.draft).sort(newest).map(e => { const text = flat((e.values.text ?? '').replace(/<[^>]*>/g, ' ')), v: Record<string, string> = { ...Object.fromEntries(Object.entries(e.values).map(([k, x]) => [k, escText(flat(x))])), page: escAttr(relative(list.page, e.page)), summary: escText(text.length > 160 ? `${text.slice(0, 159).replace(/\s+\S*$/, '')}…` : text), picture: e.values.picture ? escAttr(local(e.values.picture) ? relative(list.page, e.values.picture) : e.values.picture) : '' };
    const item = v.picture ? list.item : list.item.replace(/<img\b[^>]*\{\{picture\}\}[^>]*>/g, ''); return item.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => v[k] ?? ''); }).join('\n');
}
/** Whether a page is the last one the website has online: it cannot be taken offline (a website has a first page). */
export const onlyPage = (d: Draft, c: Collection, page: string) => d.has(page) && ![...d.paths()].some(q => q !== page && isPage(q, d.info(q)) && !c.entries.some(e => e.draft && e.page === q));
/** Writes every entry's page and the list. Gives how many files changed. `gone`: pages of entries taken out. */
export async function publish(d: Draft, c: Collection, gone: string[] = []): Promise<number> {
  /* (asked before anything is written; the panel says why) */
  if (c.entries.some(e => e.draft && e.own === undefined && onlyPage(d, c, e.page))) throw new Error('the only page');
  let n = 0; const put = async (p: string, html: string) => { if (!d.has(p) || await d.text(p) !== html) { d.put(p, html, d.info(p)?.type ?? 'text/html'); n++; } };
  for (const e of c.entries) {
    if (e.draft) continue;
    /* a page that is there already (or was, before it was taken offline) keeps everything that is its own: only the
       places whose words were changed are written, in its own source. The pattern is for pages made here */
    const src = e.own ?? (d.has(e.page) ? await d.text(e.page) : undefined), was = src === undefined ? null : valuesOf(src, c.fields, e.page);
    if (src === undefined || !was) { await put(e.page, pageOf(c, e)); continue; }
    const only = new Set(c.fields.filter(f => (was[f.key] ?? '') !== (e.values[f.key] ?? '') || (f.kind === 'picture' && (was[`${f.key}:alt`] ?? '') !== (e.values[`${f.key}:alt`] ?? ''))).map(f => f.key));
    await put(e.page, only.size ? pageOf({ ...c, from: e.page, pattern: src }, e, only) : src); delete e.own;
  }
  const off = [...gone, ...c.entries.filter(e => e.draft).map(e => e.page)];
  for (const p of off) {
    if (!d.has(p)) continue;
    /* (one taken offline before has its page kept: what stands there now was put there since) */
    const e = c.entries.find(x => x.draft && x.page === p); if (e?.own !== undefined) continue; if (e) e.own = await d.text(p);
    /* the only page, deleted: a website has a first page, so it is left empty, with nothing of the entry on it */
    if ([...d.paths()].some(q => q !== p && !off.includes(q) && isPage(q, d.info(q)))) { d.remove(p); n++; }
    else await put(p, `<!doctype html>\n<html>\n<head><meta charset="utf-8"><title>${escText(c.name)}</title></head>\n<body></body>\n</html>\n`);
  }
  if (c.list && d.has(c.list.page)) { const html = await d.text(c.list.page), e = at(elements(html), c.list.at), i = e && inside(e); if (i) await put(c.list.page, html.slice(0, i[0]) + `\n${listHtml(c, c.list)}\n` + html.slice(i[1])); }
  return n;
}
/** A collection made from pages the website has: the pattern, every page beside it built the same, and a page listing them. */
export async function collect(d: Draft, name: string, from: string, t: (s: string) => string): Promise<Collection> {
  const pattern = await d.text(from), fields = guess(pattern, t), dir = from.split('/').slice(0, -1).join('/'), c: Collection = { name, from, pattern, fields, entries: [] };
  const beside = [...d.paths()].filter(p => isPage(p, d.info(p)) && p.split('/').slice(0, -1).join('/') === dir && !/(^|\/)(index|404)\.x?html?$/i.test(p) && p !== d.start);
  const main = elements(pattern).find(e => e.tagName === 'main' || e.tagName === 'article'), shape = (html: string) => elements(html).filter(e => e.tagName === 'main' || e.tagName === 'article').map(e => `${e.tagName}.${attr(e, 'class') ?? ''}`).join();
  for (const p of beside) { const html = p === from ? pattern : await d.text(p), v = valuesOf(html, fields, p); if (v && (p === from || (main ? shape(html) === shape(pattern) : fields.every(f => at(elements(html), f.at))))) c.entries.push({ page: p, values: v }); }
  if (!c.entries.length) { const v = valuesOf(pattern, fields, from); if (v) c.entries.push({ page: from, values: v }); }
  const f = new Finder(d); let best: [List, number] | null = null;
  for (const p of d.paths()) { if (!isPage(p, d.info(p)) || c.entries.some(e => e.page === p)) continue; const html = await d.text(p), l = listIn(html, p, c, f); if (!l) continue; const n = (l.item.match(/\{\{/g) ?? []).length * 10 + (p.endsWith('index.html') ? 1 : 0) + (p.split('/').slice(0, -1).join('/') === dir ? 2 : 0); if (!best || n > best[1]) best = [l, n]; }
  if (best) c.list = best[0];
  return c;
}
