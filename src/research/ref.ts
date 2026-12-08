/* A work someone reads or cites: a paper, a book, a chapter, a standard, a web page, a dataset. One shape for all of
   PDFBrick: Write's sources (Word's Source Manager) are the same record with fewer fields filled, so a source
   collected in Research arrives in a document as it is, and a document's sources show up in Research. */
import type { DSource } from '../draw/model';

export type RefKind = 'article' | 'book' | 'chapter' | 'conference' | 'report' | 'thesis' | 'web' | 'dataset' | 'standard' | 'other';
export const REF_KINDS: RefKind[] = ['article', 'book', 'chapter', 'conference', 'report', 'thesis', 'web', 'dataset', 'standard', 'other'];

/** A reference. `author` and `editor` are written the way Word keeps them: "Smith, Ann; Lee, Bo"; a name with no
 *  comma is an organisation ("3GPP"). `container` is the journal, the book a chapter is in, or the proceedings. */
export interface Ref extends DSource {
  kind?: RefKind;
  container?: string; volume?: string; issue?: string; pages?: string;
  editor?: string; edition?: string; place?: string;
  doi?: string; url?: string; isbn?: string; issn?: string; accessed?: string;
  /** the report or standard's own number (TS 23.501, RFC 9293), or a thesis's degree */ number?: string;
  /** month and day, for papers that have them ("2024-03-15" with year 2024) */ date?: string;
  abstract?: string; keywords?: string[]; lang?: string; note?: string;
}

export interface Name { family: string; given: string; org: boolean }

/** The names in an author field: "Smith, Ann; Lee, Bo; 3GPP". */
export function people(field: string | undefined): Name[] {
  return (field ?? '').split(';').map(n => n.trim()).filter(Boolean).map(n => {
    if (!n.includes(',')) return { family: n, given: '', org: true };
    const [f, ...g] = n.split(',');
    return { family: f.trim(), given: g.join(',').trim(), org: false };
  });
}

/** A name as people write it in running text ("Ann Smith", "van der Berg, Jan" → "Jan van der Berg"), into the
 *  field's own way (Family, Given). Used by the importers that see names the other way round. */
export function flipName(n: string): string {
  n = n.replace(/\s+/g, ' ').trim();
  if (!n || n.includes(',')) return n;
  if (/^\{.*\}$/.test(n)) return n.slice(1, -1);
  const w = n.split(' ');
  if (w.length === 1 || isOrg(n)) return n;
  /* lowercase particles (van, de, von, da) stay with the family name */
  let i = w.length - 1; while (i > 1 && /^(van|von|der|den|de|da|di|del|du|la|le|bin|al|el|ter|ten)$/i.test(w[i - 1]) && /^[a-z]/.test(w[i - 1])) i--;
  return `${w.slice(i).join(' ')}, ${w.slice(0, i).join(' ')}`;
}

/** A name that is an organisation, not a person: words organisations use, all capitals (3GPP, IEEE), or five words
 *  or more. Such names stay whole instead of being turned round ("Task Force, Internet Engineering"). */
export const isOrg = (n: string) => /\b(task force|organi[sz]ation|association|institute|university|college|committee|group|council|agency|inc|ltd|llc|gmbh|corp(oration)?|company|society|consortium|forum|foundation|department|ministry|office|bureau|project|alliance|commission|board|network|laboratory|centre|center|bank|union|team)\b/i.test(n) || /^[\p{Lu}\d&.-]{2,}$/u.test(n) || n.split(/\s+/).length >= 5;

/** Initials for a given name: "Ann Marie" → "A. M.", "Jean-Luc" → "J.-L.". `dots`: false → "AM". */
export function initials(given: string, dots = true): string {
  const parts = given.split(/\s+/).filter(Boolean).map(w => w.split('-').map(p => p.match(/\p{L}/u)?.[0]?.toUpperCase() ?? '').filter(Boolean));
  return dots ? parts.map(p => p.map(c => `${c}.`).join('-')).filter(Boolean).join(' ') : parts.map(p => p.join('')).join('');
}

/** A tag for a new reference, as Word makes them (first author's name and the year: Smi20), not one already taken. */
export function refTag(r: Pick<Ref, 'author' | 'title' | 'year'>, taken: Iterable<string>): string {
  const used = taken instanceof Set ? taken as Set<string> : new Set(taken);
  const first = people(r.author)[0]?.family ?? r.title ?? '';
  const base = `${first.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '').replace(/[^\w]/g, '').slice(0, 3) || 'Src'}${(r.year ?? '').replace(/\D/g, '').slice(-2)}`;
  let tag = base, k = 1; while (used.has(tag)) { tag = k <= 26 ? `${base}${String.fromCharCode(96 + k)}` : `${base}_${k}`; k++; }
  return tag;
}

/** The plain year in a date or year field ("2021-04", "c. 1998", "2020/2021" → "2020"); '' if none. */
export const yearOf = (s: string | undefined) => (s ?? '').match(/\b(1[5-9]\d\d|20\d\d|21\d\d)\b/)?.[1] ?? '';

/** Pages written the same way: "12--19", "12 - 19", "12–19" → "12–19". */
export const pageRange = (p: string | undefined) => (p ?? '').trim().replace(/\s*(-{1,2}|–|—)\s*/g, '–');

const S = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined);
/** A reference from anywhere (a project file, a pasted list), kept to known fields and sensible lengths; null if it
 *  has no tag and nothing to name it by. */
export function cleanRef(o: unknown): Ref | null {
  if (!o || typeof o !== 'object') return null;
  const x = o as Record<string, unknown>;
  const tag = typeof x.tag === 'string' && /^[^\s"\\]{1,40}$/.test(x.tag) ? x.tag : '';
  const title = S(x.title, 600) ?? '', author = S(x.author, 2000) ?? '';
  if (!tag || (!title && !author)) return null;
  const r: Ref = { tag, author, title, year: S(x.year, 20) ?? '' };
  for (const k of ['publisher', 'container', 'volume', 'issue', 'pages', 'editor', 'edition', 'place', 'isbn', 'issn', 'accessed', 'number', 'date', 'lang', 'note'] as const) {
    const v = S(x[k], k === 'note' ? 4000 : k === 'editor' || k === 'container' || k === 'publisher' ? 600 : 120); if (v) (r as unknown as Record<string, string>)[k] = v;
  }
  const doi = typeof x.doi === 'string' ? normDoi(x.doi) : ''; if (doi) r.doi = doi;
  if (typeof x.url === 'string' && /^https?:\/\/\S{3,2000}$/i.test(x.url.trim())) r.url = x.url.trim();
  if (REF_KINDS.includes(x.kind as RefKind)) r.kind = x.kind as RefKind;
  const abs = S(x.abstract, 20000); if (abs) r.abstract = abs;
  if (Array.isArray(x.keywords)) { const k = x.keywords.filter((s): s is string => typeof s === 'string' && !!s.trim()).map(s => s.trim().slice(0, 80)).slice(0, 50); if (k.length) r.keywords = k; }
  return r;
}

/** A DOI in its plain form (10.xxxx/...), from a DOI, a doi: name or a doi.org link; '' if it is not one. */
export function normDoi(s: string): string {
  const m = s.trim().replace(/^(https?:\/\/)?(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').match(/^(10\.\d{4,9}\/\S+)$/);
  if (!m) return '';
  /* (the punctuation of the sentence around it goes; a bracket the DOI opened stays) */
  let d = m[1];
  while (/[.,;\]]$/.test(d) || (d.endsWith(')') && d.split(')').length > d.split('(').length)) d = d.slice(0, -1);
  return d;
}
