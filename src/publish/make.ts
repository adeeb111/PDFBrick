/* Making a book's files (Publish ▸ Build, and Research ▸ Compile ▸ Rebuild): every output the book asks for, from its
   chapters as they are now. The build is recorded on the book: when, the live data its chapters show (each place and
   the fingerprint of its cells then), and where each file went, so the Compiler can tell when the files are out of
   date and Rebuild can write the same files again. */
import { t } from '../i18n/i18n';
import { saveBook, type Book, type OutputId } from './book';
import type { Words } from './assemble';

export const bookWords = (): Words => ({ contents: t('Contents'), references: t('References'), index: t('Index'), appendix: t('Appendix'), by: t('by') });
export const fileName = (b: Book, o: OutputId) => {
  const safe = b.title.replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'Book';
  return ({ print: `${safe} (print).pdf`, screen: `${safe}.pdf`, epub: `${safe}.epub`, web: `${safe}.html`, word: `${safe}.docx`, latex: `${safe} (LaTeX).zip` })[o];
};
const MIME: Record<OutputId, string> = { print: 'application/pdf', screen: 'application/pdf', epub: 'application/epub+zip', web: 'text/html', word: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', latex: 'application/zip' };

/** The live data a book's chapters show: each place (as live text writes it) with its fingerprint now. */
export async function bookData(htmls: string[]): Promise<Record<string, string>> {
  const [{ liveInHtml }, { liveFingerprint }] = await Promise.all([import('../project/live-text'), import('../project/project')]);
  const out: Record<string, string> = {};
  for (const h of htmls) for (const x of liveInHtml(h)) if (!(x.attr in out)) { const fp = await liveFingerprint(x.ref); if (fp) out[x.attr] = fp; }
  return out;
}

/** Writes a file. With the path of the last build (the desktop app), the same file is written again, with the one it
 *  replaces kept beside it as "(previous)"; where that cannot be done (a file type the app does not write in place, a file
 *  moved or changed by another program, a new session) Save as opens in the same folder with the same name. */
async function write(name: string, bytes: Uint8Array, mime: string, prev?: string): Promise<string | null> {
  const N = await import('../app/native');
  if (!N.isTauri()) { (await import('../app/dom')).download(name, bytes, mime); return 'download'; }
  if (prev && /\.(pdf|docx|html)$/i.test(prev)) {
    const [old] = await N.readPaths([prev], true);
    if (old) {
      const dot = old.name.lastIndexOf('.');
      if (!/\.html$/i.test(prev)) await N.saveBeside(prev, `${old.name.slice(0, dot)} (${t('previous')})${old.name.slice(dot)}`, old.bytes).catch(() => undefined);
      try { await N.saveToPath(prev, bytes, false, old.stamp); return prev; } catch { /* changed elsewhere or not writable: Save as below */ }
    }
  }
  if (!prev) return N.keepFile(name, bytes, mime).then(p => (p === 'download' ? null : p));
  const ext = (name.split('.').pop() ?? '').toLowerCase(), kind = (['pdf', 'docx', 'zip'] as const).find(k => k === ext) ?? 'file';
  try { return await N.saveAsPath(name, bytes, prev.replace(/[\\/][^\\/]*$/, ''), kind); }
  catch (e) { (await import('../app/dom')).toast(t('Not saved: {reason}', { reason: N.fromDesktop(e) }), 'bad'); return null; }
}

/** Makes the book's files. `again`: a rebuild, writing the same files as the last build. Returns how many files were
 *  made and the book as now saved (its chapters brought up to date, the build recorded). */
export async function makeBook(b0: Book, again = false, onStep?: (s: string) => void): Promise<{ made: number; book: Book }> {
  const w = bookWords();
  const B = await import('./build'), X = await import('./exports');
  const { chapters } = B.freshChapters(b0);
  let b: Book = { ...b0, chapters };
  const needsPdf = b.outputs.includes('print') || b.outputs.includes('screen');
  const pdf = needsPdf ? await B.buildPdf(b, chapters, w, b.back.index ? b.terms ?? [] : [], onStep) : null;
  if (pdf && Object.keys(pdf.index).length) b = { ...b, index: pdf.index };
  const files: Partial<Record<OutputId, string>> = {};
  let made = 0;
  const put = async (o: OutputId, bytes: Uint8Array) => { const p = await write(fileName(b, o), bytes, MIME[o], again ? b0.built?.files[o] : undefined); if (p !== null) { made++; if (p !== 'download') files[o] = p; } };
  for (const o of b.outputs) {
    if (o === 'print' && pdf) await put(o, await B.printMarks(pdf.bytes, b.bleed, b.marks));
    if (o === 'screen' && pdf) await put(o, pdf.bytes);
    if (o === 'epub') await put(o, X.epub(b, X.bookParts(b, chapters, w), w));
    if (o === 'web') await put(o, new TextEncoder().encode(X.webPage(b, X.bookParts(b, chapters, w), w)));
    if (o === 'latex') await put(o, X.latex(b, X.bookParts(b, chapters, w)));
    if (o === 'word') {
      const A = await import('./assemble'), D = await import('../office/docx-io');
      const a = A.assemble(b, chapters, w), [l, top, r, bot] = a.margins;
      await put(o, D.htmlToDocx(await D.picturesForWord(a.html), { w: b.paper.w, h: b.paper.h, margin: l, sides: [top, r, bot], notes: a.notes, sects: a.sects, sources: a.sources, ...(b.front.title || b.front.contents ? { pageFmt: 'lowerRoman' as const } : {}) }, b.title));
    }
  }
  if (made) b = { ...b, built: { at: Date.now(), data: await bookData(chapters.map(c => c.html)), files: { ...(again ? b0.built?.files : {}), ...files } } };
  await saveBook(b);
  return { made, book: b };
}
