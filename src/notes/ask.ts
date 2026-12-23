/* Ask this notebook: a question answered from the notebook's own pages and its sources only (linked files from Your
   files, files attached to it), with the lines quoted from them and where each came from. Ask's own finder does the
   work (agent/find.ts: the passages that hold the question's words, the sentences that answer it); no model is needed
   and nothing leaves this computer. */
import type { Notebook, NSource, NPage } from './store';
import type { Answer, Doc, Passage } from '../agent/find';

type Units = Doc['units'];
/** How a source's words are got: a linked file's from the index; an attached file's read from its bytes. Null: the
 *  source can't be read here (a linked file not on this computer, say). */
export interface Readers { linked(s: NSource): Promise<{ units: Units; modified?: number } | null>; attached(s: NSource): Promise<Units | null> }

/** A page's words, as one passage source: its title, then its text (tags, entities and checklists' marks taken out).
 *  `saved`: questions whose answers saved in the page are left out. */
export function pageText(p: NPage, saved: string[] = []): string {
  const html = saved.length ? p.html.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (all, inside: string) => { const first = plain(inside).split('\n')[0] ?? ''; return saved.some(q => first.endsWith(q)) ? '' : all; }) : p.html;
  return plain(html);
}
function plain(html: string): string {
  const text = html.replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  return text.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

/** Where a page is said to be: "note:" and its id (a citation opens that page). */
export const NOTE = 'note:';
/** Where a source is said to be: "src:" and its id (a citation opens that file). */
export const SRC = 'src:';

/** The notebook as documents to search: each page, then each source that can be read. `skipped`: the sources that
 *  could not be, by name. */
export async function notebookDocs(nb: Notebook, r: Readers): Promise<{ docs: Doc[]; skipped: string[] }> {
  const docs: Doc[] = [], skipped: string[] = [];
  /* (an answer saved here whose sources are still in the notebook is not a source of its own: it would be quoted as
     another page saying so, and go on saying the old value once the file changed) */
  const here = new Set([...(nb.sources ?? []).map(s => `file:${s.path}`), ...nb.sections.flatMap(s => s.pages.map(p => `${NOTE}${p.id}`))]);
  for (const s of nb.sections) for (const p of s.pages) {
    const text = pageText(p, (p.made ?? []).filter(m => m.from.length && m.from.every(o => here.has(o.key))).map(m => m.q.replace(/\s+/g, ' ').trim()));
    if (!text && !p.title.trim()) continue;
    const title = p.title.trim() || text.slice(0, 60);
    docs.push({ path: `${NOTE}${p.id}`, name: title, modified: p.at, units: [{ where: s.name, text: `${p.title.trim() ? `${p.title.trim()}\n` : ''}${text}` }] });
  }
  for (const s of nb.sources ?? []) {
    try {
      if (s.kind === 'link') { const got = await r.linked(s); if (got?.units.length) docs.push({ path: `${SRC}${s.id}`, name: s.name, modified: got.modified, units: got.units }); else skipped.push(s.name); }
      else { const units = await r.attached(s); if (units?.length) docs.push({ path: `${SRC}${s.id}`, name: s.name, units }); else skipped.push(s.name); }
    } catch { skipped.push(s.name); }
  }
  return { docs, skipped };
}

/** The answer to a question from these documents: lines quoted from them, each with where it came from. */
export async function askDocs(docs: Doc[], question: string): Promise<Answer & { cites: Passage[] }> {
  const { retrieve, quoteAnswer } = await import('../agent/find');
  return quoteAnswer(question, retrieve(docs, question, 8));
}

/** An answer as it goes into a page: the lines, then where they came from (names and pages, as text: a page keeps no
 *  links into files). */
export function answerHtml(question: string, a: { text: string; cites: Passage[] }, labels: { q: string; from: string; page: (n: number) => string }, nameOf: (p: Passage) => string): string {
  const e = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const seen = new Set<string>(), from: string[] = [];
  for (const c of a.cites) { const k = `${nameOf(c)}|${c.page ?? ''}`; if (seen.has(k)) continue; seen.add(k); from.push(`${nameOf(c)}${c.page ? `, ${labels.page(c.page)}` : ''}`); }
  return `<blockquote><p dir="auto"><b>${e(labels.q)}</b> ${e(question)}</p>${a.text.split('\n').filter(Boolean).map(l => `<p dir="auto">${e(l)}</p>`).join('')}${from.length ? `<p dir="auto"><small>${e(labels.from)} ${e(from.join('; '))}</small></p>` : ''}</blockquote><p><br></p>`;
}

/* ---------------------------------------------------------------- what changed */
/** A question about what changed between versions ("What changed in my contract?", "How did the rent change?"). */
export const asksWhatChanged = (q: string) => /\b(what|which|how)\b[^?]*\b(chang\w*|differ\w*|updat\w*|revis\w*|went (up|down)|increas\w*|decreas\w*)\b|\bcompare\b|\bdifferences?\b/i.test(q);

const QUIET = new Set('what which how did does do has have changed change changes in my the a an of to over past last years year months between and from is are was were about'.split(' '));

/** What changed across the versions of the documents here (library/lineage.ts), newest step first: each changed line
 *  as "was → now", the moved numbers first, with where it came from. Null when no document here has two versions. */
export async function whatChanged(docs: Doc[], question: string): Promise<(Answer & { cites: Passage[] }) | null> {
  const { lineageOf, changes, whenOf } = await import('../library/lineage'), { classify, factsOf } = await import('../library/sort');
  const ld = docs.map(d => { const text = d.units.map(u => u.text).join('\n'), facts = factsOf(text); return { path: d.path, name: d.name, cat: classify({ path: d.path, name: d.name, text }).cat, party: facts.party, date: facts.date, modified: d.modified ?? 0, text, units: d.units }; });
  /* (only the documents that hold one of the question's own words, when some do: "employment" finds the contract) */
  const words = question.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3 && !QUIET.has(w));
  const about = words.length ? ld.filter(d => words.some(w => d.text.toLowerCase().includes(w) || d.name.toLowerCase().includes(w))) : [];
  /* and what comes from the same senders (the salary letter beside the contract, though it never says "employment") */
  const { partyMatch } = await import('../library/lineage');
  const widened = about.length ? ld.filter(d => about.includes(d) || about.some(a => partyMatch(a.party, d.party))) : [];
  const pool = widened.length ? widened : ld, seen = new Set<string>(), chained = new Set<string>(), lines: string[] = [], cites: Passage[] = [];
  const flat = (x: string) => x.replace(/\s+/g, ' ').trim();
  /* the page a line stands on, to open the file there (none when it can't be told: never the first page by guess) */
  const cite = (d: typeof ld[number], line: string) => {
    const page = d.units.find(u => u.page && flat(u.text).includes(flat(line)))?.page;
    if (!cites.some(c => c.path === d.path && c.page === page)) cites.push({ path: d.path, name: d.name, where: day(d), ...(page ? { page } : {}), text: '', score: 1, covered: 1 } as Passage);
  };
  const day = (d: typeof ld[number]) => new Date(whenOf(d)).toISOString().slice(0, 10);
  for (const d of pool) {
    if (seen.has(d.path)) continue;
    const v = lineageOf(d, pool).versions; v.forEach(x => seen.add(x.path));
    if (v.length < 2) continue;
    v.forEach(x => chained.add(x.path));
    for (let i = v.length - 1; i > 0; i--) {
      const c = changes(v[i - 1].text, v[i].text, 12).filter(x => x.kind === 'changed' || x.kind === 'added');
      if (!c.length) continue;
      lines.push(`${v[i - 1].name} (${day(v[i - 1])}) → ${v[i].name} (${day(v[i])}):`);
      for (const x of c.slice(0, 6)) { cite(v[i], x.to!); lines.push(x.kind === 'added' ? `+ ${x.to}` : x.nums?.length ? `${x.nums.map(([a, b]) => `${a} → ${b}`).join(', ')}: ${x.to}` : `${x.from} → ${x.to}`); }
    }
  }
  /* the other documents about it (a salary letter, a tax slip): the lines with money or a rate, oldest first */
  const others = pool.filter(d => !chained.has(d.path)).map(d => ({ d, line: d.text.split('\n').map(l => l.trim()).find(l => /[$€£¥₹%]\s?\d|\d\s?%/.test(l) && l.length < 240) })).filter(x => x.line).sort((a, b) => whenOf(a.d) - whenOf(b.d)).slice(0, 8);
  if (!lines.length && others.length < 2) return null;
  for (const { d, line } of others) { lines.push(`${d.name} (${day(d)}): ${line}`); cite(d, line!); }
  return { found: true, text: lines.join('\n'), cites } as Answer & { cites: Passage[] };
}
