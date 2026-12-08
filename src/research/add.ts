/* Sources into Research: PDFs (their details read from the first page and the file's properties, the file kept so
   it opens again), reference files (.bib, .ris, CSL-JSON from Zotero or Mendeley), and pasted text (a reference
   file's contents, or a list of DOIs: each DOI becomes a source to complete). Nothing here goes online. */
import { PDFDocument } from 'pdf-lib';
import { readRefs, findDois } from './formats';
import { guessMeta, type MetaLine } from './meta';
import { refTag, type Ref } from './ref';
import { sources, saveSource, keepFile, type Source } from './library';

const MAX_KEEP = 150 * 1024 * 1024;

/** A PDF as a source: its details, how sure each one is, and the file kept with it. An already known file (by its
 *  id or fingerprint) is the source it was, not a second one. */
export async function addPdf(f: { name: string; bytes: Uint8Array }, topic?: string): Promise<{ source: Source; known: boolean }> {
  const { keysFor } = await import('../reader/store');
  let info: Record<string, string | undefined> = {}, pageCount = 0, pageH = 792;
  try {
    const d = await PDFDocument.load(f.bytes, { ignoreEncryption: true, updateMetadata: false });
    info = { Title: d.getTitle(), Author: d.getAuthor(), Keywords: d.getKeywords(), CreationDate: d.getCreationDate()?.toISOString().slice(0, 10).replace(/-/g, '') };
    pageCount = d.getPageCount(); pageH = d.getPage(0).getHeight() || 792;
  } catch { /* a damaged or locked file: its first page may still be readable below */ }
  const keys = await keysFor(f.bytes, f.name, pageCount);
  const fid = keys[0];
  const list = await sources(), had = list.find(s => s.fid === fid);
  if (had) { if (topic && !had.topics.includes(topic)) { had.topics.push(topic); await saveSource(had); } return { source: had, known: true }; }
  let lines: MetaLine[] = [];
  try {
    const { charRunsOf, closeChars } = await import('../engine/text-chars'), { linesOf } = await import('../text/pdf-lines');
    const runs = await charRunsOf(`research:${fid}`, f.bytes, 0);
    closeChars(`research:${fid}`);
    if (runs) lines = linesOf(runs).sort((a, b) => a.y - b.y || a.x - b.x).map(l => ({ text: l.text, size: l.size, y: l.y / pageH }));
  } catch { /* no text layer (a scan): the file's properties and the name are all there is */ }
  const g = guessMeta(lines, info);
  const title = g.ref.title || f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ');
  const base: Ref = { ...g.ref, tag: '', author: g.ref.author ?? '', title, year: g.ref.year ?? '' };
  base.tag = refTag(base, list.map(s => s.tag));
  const check = (Object.entries(g.how) as [string, string][]).filter(([, h]) => h !== 'file').map(([k]) => k);
  if (!g.ref.title) check.push('title');
  const source: Source = { ...base, kind: base.kind ?? (g.ref.doi ? 'article' : 'other'), added: Date.now(), topics: topic ? [topic] : [], fid, file: f.name, pageCount: pageCount || undefined, read: 'toread', ...(check.length ? { check: [...new Set(check)] } : {}) };
  if (g.arxiv && !source.url) source.url = `https://arxiv.org/abs/${g.arxiv}`;
  await saveSource(source);
  if (f.bytes.length <= MAX_KEEP) await keepFile({ fid, name: f.name, bytes: f.bytes });
  return { source, known: false };
}

/** References from a file's or a paste's text. A paste that is not a reference file but holds DOIs gives one source to
 *  complete per DOI. Returns the sources added (a work already there, by its DOI or title and year, is not added
 *  twice). */
export async function addText(text: string, topic?: string): Promise<{ added: Source[]; same: number }> {
  const list = await sources(), taken = list.map(s => s.tag);
  let refs = readRefs(text, taken);
  if (!refs.length) {
    const used = new Set(taken);
    refs = findDois(text).map(doi => { const r: Ref = { tag: '', author: '', title: `DOI ${doi}`, year: '', doi, kind: 'article' }; r.tag = refTag({ author: '', title: 'Doi', year: '' }, used); used.add(r.tag); return r; });
  }
  const key = (r: Ref) => (r.doi ? `doi:${r.doi.toLowerCase()}` : `t:${r.title.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '')}|${r.year}`);
  const have = new Set(list.map(key)), added: Source[] = [];
  let same = 0;
  for (const r of refs) {
    if (have.has(key(r))) { same++; continue; }
    have.add(key(r));
    const s: Source = { ...r, added: Date.now(), topics: topic ? [topic] : [], read: 'toread', ...(r.title.startsWith('DOI ') ? { check: ['title', 'author', 'year'] } : {}) };
    await saveSource(s); added.push(s);
  }
  return { added, same };
}
