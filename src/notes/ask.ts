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

/** A page's words, as one passage source: its title, then its text (tags, entities and checklists' marks taken out). */
export function pageText(p: NPage): string {
  const text = p.html.replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, ' ')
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
  for (const s of nb.sections) for (const p of s.pages) {
    const text = pageText(p);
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
  return `<blockquote><p><b>${e(labels.q)}</b> ${e(question)}</p>${a.text.split('\n').filter(Boolean).map(l => `<p>${e(l)}</p>`).join('')}<p><small>${e(labels.from)} ${e(from.join('; '))}</small></p></blockquote><p><br></p>`;
}
