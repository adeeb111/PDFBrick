/* The other ways references travel: RIS (EndNote, Mendeley, Web of Science, most publishers' "Export citation"),
   CSL-JSON (Zotero, Mendeley, citation.js, and what Crossref and OpenAlex answer with), and identifiers found in
   ordinary text (DOIs, ISBNs, arXiv ids), so pasting a reference list or a page of a paper finds what it cites. */
import { type Ref, type RefKind, flipName, pageRange, normDoi, refTag, yearOf, cleanRef } from './ref';
import { readBib } from './bibtex';

const RIS_KIND: Record<string, RefKind> = { JOUR: 'article', JFULL: 'article', MGZN: 'article', NEWS: 'article', EJOUR: 'article', BOOK: 'book', EBOOK: 'book', EDBOOK: 'book', CHAP: 'chapter', ECHAP: 'chapter', CONF: 'conference', CPAPER: 'conference', RPRT: 'report', GOVDOC: 'report', THES: 'thesis', ELEC: 'web', WEB: 'web', BLOG: 'web', DATA: 'dataset', STAND: 'standard' };

/** References from an RIS file. `cut` collects the tags of references the file ends inside (a last entry with no
 *  ER line: the file was cut short, so its later fields are missing). */
export function readRis(src: string, taken: Iterable<string> = [], cut?: string[]): Ref[] {
  const used = new Set(taken), out: Ref[] = [];
  let cur: Record<string, string[]> | null = null, last = 'TY';
  const finish = () => {
    if (!cur) return;
    const g = (...k: string[]) => k.map(x => cur![x]?.[0]).find(Boolean)?.trim() ?? '';
    const all = (...k: string[]) => k.flatMap(x => cur![x] ?? []).map(s => s.trim()).filter(Boolean);
    const kind = RIS_KIND[g('TY')] ?? 'other';
    const r: Ref = { tag: '', kind, author: all('AU', 'A1').map(flipName).join('; '), title: g('TI', 'T1', 'CT'), year: yearOf(g('PY', 'Y1', 'DA')) };
    const set = (k: keyof Ref, v: string) => { if (v) (r as unknown as Record<string, string>)[k] = v; };
    set('container', kind === 'book' ? '' : g('T2', 'JO', 'JF', 'JA', 'BT'));
    /* T3 is the series; a book's T2 is its series too (RIS puts it there for books) */
    set('series', g('T3') || (kind === 'book' ? g('T2') : ''));
    const ed = all('A2', 'ED'); if (ed.length) r.editor = ed.map(flipName).join('; ');
    set('volume', g('VL')); set('issue', g('IS', 'CP'));
    const sp = g('SP'), ep = g('EP'); set('pages', pageRange(sp && ep ? `${sp}–${ep}` : sp));
    set('publisher', g('PB')); set('place', g('CY', 'PP')); set('edition', g('ET'));
    const doi = normDoi(g('DO')); if (doi) r.doi = doi;
    const url = all('UR', 'L2').find(u => /^https?:\/\//i.test(u)); if (url) r.url = url;
    const sn = g('SN'); if (sn) { if (/^\d{4}-?\d{3}[\dXx]$/.test(sn)) r.issn = sn; else r.isbn = sn; }
    set('abstract', g('AB', 'N2')); set('note', g('N1')); set('lang', g('LA')); set('number', g('M1') && kind !== 'article' ? g('M1') : '');
    const da = g('DA', 'Y1'); const dm = da.match(/^(\d{4})[/-](\d\d)(?:[/-](\d\d))?/); if (dm) r.date = dm[3] ? `${dm[1]}-${dm[2]}-${dm[3]}` : `${dm[1]}-${dm[2]}`;
    const kw = all('KW'); if (kw.length) r.keywords = kw.slice(0, 50);
    if (!r.title && !r.author) { cur = null; return; }
    r.tag = refTag(r, used); used.add(r.tag); out.push(r); cur = null;
  };
  for (const raw of src.split(/\r?\n/)) {
    const m = raw.match(/^([A-Z][A-Z0-9])  -\s?(.*)$/);
    if (!m) { if (cur && raw.trim()) cur[last][cur[last].length - 1] += ` ${raw.trim()}`; continue; }
    const [, k, v] = m; last = k;
    if (k === 'TY') { finish(); cur = { TY: [v] }; continue; }
    if (k === 'ER') { finish(); continue; }
    if (cur) (cur[k] ??= []).push(v);
    if (out.length > 20000) break;
  }
  if (cur) { const before = out.length; finish(); if (out.length > before) cut?.push(out[out.length - 1].tag); }
  return out;
}

/* ---- CSL-JSON */
const CSL_KIND: Record<string, RefKind> = { 'article-journal': 'article', article: 'article', 'article-magazine': 'article', 'article-newspaper': 'article', 'journal-article': 'article', book: 'book', monograph: 'book', 'edited-book': 'book', chapter: 'chapter', 'book-chapter': 'chapter', 'paper-conference': 'conference', 'proceedings-article': 'conference', report: 'report', thesis: 'thesis', dissertation: 'thesis', webpage: 'web', 'post-weblog': 'web', post: 'web', dataset: 'dataset', standard: 'standard' };
interface CslName { family?: string; given?: string; suffix?: string; literal?: string; name?: string }
type CslDate = { 'date-parts'?: (number | string)[][]; raw?: string; literal?: string };
const cslNames = (v: unknown) => (Array.isArray(v) ? (v as CslName[]).filter(n => n && typeof n === 'object').map(n => (n.family ? `${n.family}${n.given ? `, ${n.given}` : ''}${n.given && typeof n.suffix === 'string' && n.suffix.trim() ? `, ${n.suffix.trim()}` : ''}` : n.literal ?? n.name ?? '')).filter(Boolean).join('; ') : '');
const cslDate = (d: unknown): string => {
  const x = d as CslDate | undefined; const p = x?.['date-parts']?.[0];
  if (p?.length) return p.map((v, i) => (i ? String(v).padStart(2, '0') : String(v))).join('-');
  return x?.raw ?? x?.literal ?? '';
};
const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
const str = (v: unknown) => (typeof one(v) === 'string' || typeof one(v) === 'number' ? String(one(v)).trim() : '');

/** One CSL-JSON item (also what Crossref's and OpenAlex's answers are made of, mostly) into a reference. */
export function fromCsl(o: Record<string, unknown>, taken: Iterable<string>): Ref | null {
  const date = cslDate(o.issued ?? o['published-print'] ?? o['published-online'] ?? o.created);
  const r: Ref = { tag: '', kind: CSL_KIND[str(o.type)] ?? 'other', author: cslNames(o.author), title: str(o.title).replace(/<[^>]+>/g, ''), year: yearOf(date) };
  const set = (k: keyof Ref, v: string) => { if (v) (r as unknown as Record<string, string>)[k] = v; };
  set('container', str(o['container-title'])); set('series', str(o['collection-title'])); set('editor', cslNames(o.editor));
  set('volume', str(o.volume)); set('issue', str(o.issue)); set('pages', pageRange(str(o.page)));
  set('publisher', str(o.publisher)); set('place', str(o['publisher-place'])); set('edition', str(o.edition));
  set('number', str(o.number)); set('isbn', str(o.ISBN)); set('issn', str(o.ISSN));
  const doi = normDoi(str(o.DOI)); if (doi) r.doi = doi;
  const url = str(o.URL); if (/^https?:\/\//i.test(url)) r.url = url;
  set('accessed', cslDate(o.accessed)); set('abstract', str(o.abstract).replace(/<[^>]+>/g, '').trim()); set('lang', str(o.language)); set('note', str(o.note));
  if (/^\d{4}-\d\d/.test(date)) r.date = date.slice(0, 10);
  if (typeof o.keyword === 'string') r.keywords = o.keyword.split(/[,;]/).map(s => s.trim()).filter(Boolean).slice(0, 50);
  r.tag = typeof o.id === 'string' && /^[^\s"\\]{1,40}$/.test(o.id) && !(taken instanceof Set ? taken : new Set(taken)).has(o.id) ? o.id : refTag(r, taken);
  return cleanRef(r);
}
export function readCsl(src: string, taken: Iterable<string> = []): Ref[] {
  let j: unknown; try { j = JSON.parse(src); } catch { return []; }
  /* one work ({message}), a search answer ({message: {items}} from Crossref, {results} from OpenAlex) or a list */
  const one = j && typeof j === 'object' ? ((j as { message?: unknown }).message ?? j) as { items?: unknown; results?: unknown } : null;
  const items = Array.isArray(j) ? j : one ? (Array.isArray(one.items) ? one.items : Array.isArray(one.results) ? one.results : [one]) : [];
  const used = new Set(taken), out: Ref[] = [];
  for (const it of items.slice(0, 20000)) { if (!it || typeof it !== 'object') continue; const r = fromCsl(it as Record<string, unknown>, used); if (r) { used.add(r.tag); out.push(r); } }
  return out;
}

/* ---- identifiers in text */
/** DOIs in text, each once, in the order found (doi.org links, doi: names and bare 10.xxxx/… forms). */
export function findDois(text: string): string[] {
  const seen = new Set<string>();
  for (const m of text.matchAll(/\b(10\.\d{4,9}\/[^\s"<>]+)/g)) { const d = normDoi(m[1]); if (d) seen.add(d); }
  return [...seen].slice(0, 2000);
}
/** ISBN-10 or ISBN-13 with a correct check digit. */
export function validIsbn(s: string): boolean {
  const d = s.replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{9}[\dX]$/.test(d)) return [...d].reduce((a, c, i) => a + (c === 'X' ? 10 : Number(c)) * (10 - i), 0) % 11 === 0;
  if (/^97[89]\d{10}$/.test(d)) return [...d].reduce((a, c, i) => a + Number(c) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  return false;
}
/** ISBNs in text with a correct check digit (a year or a price after one is not part of it). */
export const findIsbns = (text: string) => [...new Set([...text.matchAll(/\bISBN(?:-1[03])?:?\s*(\d[\d\s-]{8,24}[\dXx]?)/g)].flatMap(m => { const d = m[1].replace(/[\s-]/g, ''); return [d.slice(0, 13), d.slice(0, 10)].find(validIsbn) ?? []; }))];
/** arXiv ids (2101.01234, 2101.01234v2, hep-th/9901001). */
export const findArxiv = (text: string) => [...new Set([...text.matchAll(/\barXiv:\s*(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})/gi)].map(m => m[1]))];

/** What a pasted or opened reference file is, by its content. */
export function sniffRefs(src: string): 'bib' | 'ris' | 'csl' | null {
  const t = src.trimStart();
  if (/^[[{]/.test(t)) { try { JSON.parse(t); return 'csl'; } catch { return null; } }
  if (/^TY  - /m.test(src)) return 'ris';
  if (/@[a-zA-Z]+\s*[{(]/.test(src)) return 'bib';
  return null;
}
/** References from any supported text. `cut` collects the tags of references the text was cut short inside. */
export function readRefs(src: string, taken: Iterable<string> = [], cut?: string[]): Ref[] {
  const k = sniffRefs(src);
  return k === 'bib' ? readBib(src, taken, cut) : k === 'ris' ? readRis(src, taken, cut) : k === 'csl' ? readCsl(src, taken) : [];
}
