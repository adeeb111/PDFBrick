/* Sources into Research: PDFs (their details read from the first page and the file's properties, the file kept so
   it opens again), reference files (.bib, .ris, CSL-JSON from Zotero or Mendeley), and pasted text (a reference
   file's contents, or a list of DOIs: each DOI becomes a source to complete). Nothing here goes online. */
import { infoDate } from '../core/info-date';
import { PDFDocument } from 'pdf-lib';
import { t } from '../i18n/i18n';
import { readRefs, findDois } from './formats';
import { guessMeta, type MetaLine } from './meta';
import { refTag, type Ref } from './ref';
import { sources, saveSource, keepFile, type Source } from './library';

/** The largest PDF Research keeps a copy of (150 MB); a larger one is added with `notKept` set. */
export const MAX_KEEP = 150 * 1024 * 1024;

/** The first page's lines top to bottom, each with its size and how far down the page it is (0 top, 1 bottom). A
 *  turned page whose words stand upright only as it shows (a landscape page made by turning a portrait one) is read
 *  where they show: read unturned, its lines stood on end and the title was not at the top. */
export async function firstPageLines(bytes: Uint8Array, fid: string, pageH = 792): Promise<MetaLine[]> {
  const { charRunsOf, closeChars, standsShown, shownBox } = await import('../engine/text-chars'), { linesOf } = await import('../text/pdf-lines');
  const runs = await charRunsOf(`research:${fid}`, bytes, 0);
  closeChars(`research:${fid}`);
  if (!runs) return [];
  const turn = runs.turn;
  /* (the height of the page as it shows: a cropped page's media box is taller, and its lines read as higher up) */
  let read: typeof runs = runs, H = runs.size?.h ?? turn?.h ?? pageH;
  if (turn && standsShown(runs)) {
    /* each run turned to where it shows before lines are made of them (unturned, two lines standing on end side by
       side are one band and were joined), its baseline near the foot of its shown box */
    read = Object.assign(runs.map(r => {
      const b = shownBox({ x: r.rect.origin.x, y: r.rect.origin.y, w: r.rect.size.width, h: r.rect.size.height }, turn);
      return { ...r, base: b.y + b.h - r.fontSize * 0.22, rect: { origin: { x: b.x, y: b.y }, size: { width: b.w, height: b.h } } };
    }), { rules: [] }) as unknown as typeof runs;
    /* (turn.w and turn.h are the page unturned: a quarter turn shows its width as its height) */
    H = turn.rot % 2 ? turn.w : turn.h;
  }
  return linesOf(read).sort((a, b) => a.y - b.y || a.x - b.x).map(l => ({ text: l.text, size: l.size, y: l.y / H }));
}

/** A PDF as a source: its details, how sure each one is, and the file kept with it. An already known file (by its
 *  id or fingerprint) is the source it was, not a second one. A file over MAX_KEEP is not kept: the source says so
 *  (`notKept`) and keeps the file's place on disk when it is known, so it can still be opened from there. */
export async function addPdf(f: { name: string; bytes: Uint8Array; path?: string }, topic?: string): Promise<{ source: Source; known: boolean }> {
  const { keysFor } = await import('../reader/store');
  let info: Record<string, string | undefined> = {}, pageCount = 0, pageH = 792;
  try {
    const d = await PDFDocument.load(f.bytes, { ignoreEncryption: true, updateMetadata: false });
    info = { Title: d.getTitle(), Author: d.getAuthor(), Keywords: d.getKeywords(), CreationDate: infoDate(d, 'CreationDate')?.toISOString().slice(0, 10).replace(/-/g, '') };
    pageCount = d.getPageCount(); pageH = d.getPage(0).getCropBox().height || 792;
  } catch { /* a damaged or locked file: its first page may still be readable below */ }
  const keys = await keysFor(f.bytes, f.name, pageCount);
  const fid = keys[0];
  const list = await sources(), had = list.find(s => s.fid === fid);
  if (had) { if (topic && !had.topics.includes(topic)) { had.topics.push(topic); await keepSource(had); } return { source: had, known: true }; }
  let lines: MetaLine[] = [];
  try { lines = await firstPageLines(f.bytes, fid, pageH); }
  catch { /* no text layer (a scan): the file's properties and the name are all there is */ }
  const g = guessMeta(lines, info);
  const title = g.ref.title || f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ');
  const base: Ref = { ...g.ref, tag: '', author: g.ref.author ?? '', title, year: g.ref.year ?? '' };
  base.tag = refTag(base, list.map(s => s.tag));
  const check = (Object.entries(g.how) as [string, string][]).filter(([, h]) => h !== 'file').map(([k]) => k);
  if (!g.ref.title) check.push('title');
  const source: Source = { ...base, kind: base.kind ?? (g.ref.doi ? 'article' : 'other'), added: Date.now(), topics: topic ? [topic] : [], fid, file: f.name, pageCount: pageCount || undefined, read: 'toread', ...(check.length ? { check: [...new Set(check)] } : {}) };
  if (g.arxiv && !source.url) source.url = `https://arxiv.org/abs/${g.arxiv}`;
  if (f.path) source.path = f.path;
  if (f.bytes.length > MAX_KEEP) source.notKept = true;
  await keepSource(source);
  /* (no room for the file itself: said as for one too large to keep) */
  if (!source.notKept && !await keepFile({ fid, name: f.name, bytes: f.bytes })) { source.notKept = true; await keepSource(source); }
  return { source, known: false };
}

/** Said when something of Research could not be kept. */
export const notKept = () => t('This could not be kept on this computer. Free some space and try again.');
async function keepSource(s: Source) { if (!await saveSource(s)) throw new Error(notKept()); }
/** A source with the details its DOI gives: those it has not, and those only read from the page (`check`). What the person
 *  or a reference file gave stays. */
export function fillIn(s: Source, r: Ref): Source {
  const unsure = new Set(s.check ?? []), next: Source = { ...s };
  for (const [k, v] of Object.entries(r)) if (v && k !== 'tag' && (!String((s as unknown as Record<string, unknown>)[k] ?? '').trim() || unsure.has(k) || (k === 'title' && /^DOI /.test(s.title)))) (next as unknown as Record<string, unknown>)[k] = v;
  delete next.check; return next;
}

/** Whether two author lists begin with the same family name; one that is not given does not say otherwise. */
export const sameAuthor = (a = '', b = ''): boolean => {
  const first = (s: string) => { const x = s.split(/\s+and\s+|;/i)[0].trim(); return (x.includes(',') ? x.split(',')[0] : x.split(/\s+/).pop() ?? '').normalize('NFD').toLowerCase().replace(/[^\p{L}]+/gu, ''); };
  return !first(a) || !first(b) || first(a) === first(b);
};

/** References from a file's or a paste's text. A paste that is not a reference file but holds DOIs gives one source to
 *  complete per DOI. Returns the sources added (a work already there, by its DOI or title and year, is not added
 *  twice). */
export async function addText(text: string, topic?: string): Promise<{ added: Source[]; same: number; cut: number }> {
  const list = await sources(), taken = list.map(s => s.tag);
  /* (the tags of references a file cut short inside, whose later fields are missing) */
  const cutTags: string[] = [];
  let refs = readRefs(text, taken, cutTags);
  if (!refs.length) {
    const used = new Set(taken);
    refs = findDois(text).map(doi => { const r: Ref = { tag: '', author: '', title: `DOI ${doi}`, year: '', doi, kind: 'article' }; r.tag = refTag({ author: '', title: 'Doi', year: '' }, used); used.add(r.tag); return r; });
  }
  const key = (r: Ref) => (r.doi ? `doi:${r.doi.toLowerCase()}` : `t:${r.title.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '')}|${r.year}`);
  /* (two works may have one title in one year, "Introduction": then their first authors tell them apart; and one may come
     with its DOI and be there without) */
  const by = new Map<string, Ref[]>(), added: Source[] = [], put = (r: Ref) => { const k = key({ ...r, doi: '' }); by.set(k, [...(by.get(k) ?? []), r]); };
  const dois = new Set(list.flatMap(r => (r.doi ? [r.doi.toLowerCase()] : []))); list.forEach(put);
  const there = (r: Ref) => (r.doi && dois.has(r.doi.toLowerCase())) || !!by.get(key({ ...r, doi: '' }))?.some(x => !(r.doi && x.doi) && sameAuthor(r.author, x.author));
  let same = 0;
  for (const r of refs) {
    if (there(r)) { same++; continue; }
    if (r.doi) dois.add(r.doi.toLowerCase()); put(r);
    const s: Source = { ...r, added: Date.now(), topics: topic ? [topic] : [], read: 'toread', ...(r.title.startsWith('DOI ') ? { check: ['title', 'author', 'year'] } : {}) };
    await keepSource(s); added.push(s);
  }
  const cutSet = new Set(cutTags);
  return { added, same, cut: added.filter(s => cutSet.has(s.tag)).length };
}
