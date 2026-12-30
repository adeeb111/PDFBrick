/* Finding papers: Crossref and OpenAlex, the two open indexes of published work, asked only when the person presses
   Search (or Fill in from DOI). What is sent is the words typed, or a DOI; never a file, never anything about the
   person. Their answers become references (CSL-JSON for Crossref, OpenAlex's own shape read here), merged by DOI so
   one paper shows once, with how often it has been cited (OpenAlex) for a sense of weight. */
import { sameAuthor } from './add';
import { fromCsl } from './formats';
import { flipName, normDoi, pageRange, refTag, type Ref, type RefKind } from './ref';

export interface Found { ref: Ref; cited?: number; oa?: string; from: ('crossref' | 'openalex')[] }

const TIMEOUT = 12_000;
async function getJson(url: string): Promise<unknown> {
  const c = new AbortController(), timer = setTimeout(() => c.abort(), TIMEOUT);
  try {
    const r = await fetch(url, { signal: c.signal, headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(timer); }
}

const OA_KIND: Record<string, RefKind> = { article: 'article', 'journal-article': 'article', 'book-chapter': 'chapter', book: 'book', dissertation: 'thesis', dataset: 'dataset', report: 'report', standard: 'standard', 'proceedings-article': 'conference', preprint: 'article', review: 'article' };
/** One OpenAlex work as a reference (and its citation count and open-access link). */
export function fromOpenAlex(w: Record<string, unknown>, taken: Iterable<string>): Found | null {
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
  const title = s(w.display_name ?? w.title).replace(/<[^>]+>/g, '');
  const authors = Array.isArray(w.authorships) ? (w.authorships as { author?: { display_name?: string } }[]).map(a => s(a?.author?.display_name)).filter(Boolean).slice(0, 100).map(flipName).join('; ') : '';
  if (!title && !authors) return null;
  const loc = (w.primary_location ?? {}) as { source?: { display_name?: string; host_organization_name?: string; type?: string } }, b = (w.biblio ?? {}) as Record<string, unknown>;
  const kind = OA_KIND[s(w.type)] ?? (loc.source?.type === 'conference' ? 'conference' : 'article');
  const r: Ref = { tag: '', kind, author: authors, title, year: s(w.publication_year) };
  const set = (k: keyof Ref, v: string) => { if (v) (r as unknown as Record<string, string>)[k] = v; };
  set('container', s(loc.source?.display_name)); set('publisher', s(loc.source?.host_organization_name));
  set('volume', s(b.volume)); set('issue', s(b.issue));
  const fp = s(b.first_page), lp = s(b.last_page); set('pages', pageRange(fp && lp && fp !== lp ? `${fp}–${lp}` : fp));
  const doi = normDoi(s(w.doi)); if (doi) r.doi = doi;
  if (/^\d{4}-\d\d-\d\d$/.test(s(w.publication_date))) r.date = s(w.publication_date);
  r.tag = refTag(r, taken);
  const oa = ((w.open_access ?? {}) as { oa_url?: string }).oa_url;
  return { ref: r, from: ['openalex'], ...(Number.isFinite(w.cited_by_count) ? { cited: Number(w.cited_by_count) } : {}), ...(typeof oa === 'string' && /^https:\/\//.test(oa) ? { oa } : {}) };
}

/** Both indexes' answers as one list: a paper both know shows once (Crossref's details, OpenAlex's count). */
export function merge(lists: Found[][]): Found[] {
  const out: Found[] = [], byDoi = new Map<string, Found>();
  for (const f of lists.flat()) {
    const k = f.ref.doi?.toLowerCase();
    const had = k ? byDoi.get(k) : out.find(o => !o.ref.doi && o.ref.title.toLowerCase() === f.ref.title.toLowerCase() && o.ref.year === f.ref.year && sameAuthor(o.ref.author, f.ref.author));
    if (had) { had.from = [...new Set([...had.from, ...f.from])]; had.cited ??= f.cited; had.oa ??= f.oa; for (const [key, v] of Object.entries(f.ref)) if (v && !(had.ref as unknown as Record<string, unknown>)[key]) (had.ref as unknown as Record<string, unknown>)[key] = v; continue; }
    out.push(f); if (k) byDoi.set(k, f);
  }
  return out;
}

/** OpenAlex's address for one work by its DOI. OpenAlex reads the DOI from the path (`/works/doi:10.1234/abc`), so
 *  its slashes must stay slashes: an encoded one (%2F) is not matched. Every other character is encoded, so a `?` or
 *  `#` in a DOI stays part of it. A DOI with a piece that is only dots (`/../`, which no real DOI has) is sent with
 *  its slashes encoded, since browsers fold such pieces away (even as %2E) and the address would climb out of /works/. */
function openAlexByDoi(doi: string): string {
  const parts = doi.split('/');
  const path = parts.some(p => /^\.+$/.test(p)) ? encodeURIComponent(doi) : parts.map(encodeURIComponent).join('/');
  return `https://api.openalex.org/works/doi:${path}`;
}

/** Papers matching the words, from both indexes at once (either may fail; the other's answers still come). */
export async function findPapers(q: string, taken: Iterable<string> = []): Promise<{ found: Found[]; failed: string[] }> {
  const words = q.trim().slice(0, 300); if (!words) return { found: [], failed: [] };
  const used = new Set(taken), failed: string[] = [];
  const doi = normDoi(words);
  const cr = getJson(doi ? `https://api.crossref.org/works/${encodeURIComponent(doi)}` : `https://api.crossref.org/works?rows=20&query.bibliographic=${encodeURIComponent(words)}`)
    .then(j => {
      const m = (j as { message?: { items?: unknown[] } }).message, items = m?.items ?? (m ? [m] : []);
      return items.map(it => { const r = fromCsl(it as Record<string, unknown>, used); if (r) used.add(r.tag); return r ? { ref: r, from: ['crossref'] } as Found : null; }).filter((x): x is Found => !!x);
    }).catch(() => { failed.push('Crossref'); return [] as Found[]; });
  const oa = getJson(doi ? openAlexByDoi(doi) : `https://api.openalex.org/works?per-page=20&search=${encodeURIComponent(words)}`)
    .then(j => {
      const items = (j as { results?: unknown[] }).results ?? [j];
      return items.map(it => { const f = fromOpenAlex(it as Record<string, unknown>, used); if (f) used.add(f.ref.tag); return f; }).filter((x): x is Found => !!x);
    }).catch(() => { failed.push('OpenAlex'); return [] as Found[]; });
  return { found: merge([await cr, await oa]), failed };
}

/** A reference's full details from its DOI (Crossref), to fill in what the page did not give. */
export async function byDoi(doi: string, keepTag: string): Promise<Ref | null> {
  const d = normDoi(doi); if (!d) return null;
  const j = await getJson(`https://api.crossref.org/works/${encodeURIComponent(d)}`);
  const m = (j as { message?: Record<string, unknown> }).message; if (!m) return null;
  const r = fromCsl(m, []); return r ? { ...r, tag: keepTag } : null;
}
