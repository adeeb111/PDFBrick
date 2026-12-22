// Redact with no window (pdfbrick run redact, an AI app, the Terminal): the words or the pattern given are taken out for
// good into a new file, the same way the Redact window does it and with the same check afterwards. All or nothing: when
// some of it could not be marked, or the check finds something left, no file is written, since nobody is looking at the
// pages to see it. The file given is not changed.
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFStream, PDFString, type PDFPage } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { ask } from '../../app/form';
import { redact, type Marks } from '../../secure/redact';
import { PATTERNS, overPages, placesOf, splitOver } from '../../secure/mark-words';
import { t, tn } from '../../i18n/i18n';

/** One or more texts: a JSON list (["Ann Lee","4417"]), or one text as it is. */
export function wordsOf(raw: string): string[] {
  const s = raw.trim(); let list: unknown = null;
  if (s.startsWith('[')) { try { list = JSON.parse(s); } catch { /* one text that starts with [ */ } }
  return [...new Set((Array.isArray(list) ? list.map(String) : [s]).map(w => w.trim()).filter(Boolean))];
}

const N = (k: string) => PDFName.of(k), dict = (o: unknown) => (o instanceof PDFDict ? o : o instanceof PDFStream ? o.dict : undefined);
/** A font whose letters cannot be told: only glyph numbers, or names like /g12, with no list of what they stand for. */
function unread(f: PDFDict): boolean {
  if (f.has(N('ToUnicode'))) return false;
  const kind = f.get(N('Subtype'))?.toString(), enc = f.lookup(N('Encoding')), diff = dict(enc)?.lookup(N('Differences'));
  if (kind === '/Type0') {
    const down = f.lookup(N('DescendantFonts')), info = dict(dict(down instanceof PDFArray ? down.lookup(0) : undefined)?.lookup(N('CIDSystemInfo')))?.lookup(N('Ordering'));
    return /Identity/.test(String(enc)) && !/^(GB1|CNS1|Japan1|Korea1|KR)$/.test(info instanceof PDFString || info instanceof PDFHexString ? info.decodeText() : '');
  }
  const names = diff instanceof PDFArray ? diff.asArray().filter((x): x is PDFName => x instanceof PDFName).map(x => x.decodeText()).filter(x => x !== '.notdef') : [];
  return names.filter(x => /^(g|c|cid|glyph|a|x|index)\d+$/i.test(x)).length > names.length / 2;
}
/** Whether any font a page's list, or a drawing in it, gives passes the test. */
function anyFont(res: unknown, test: (f: PDFDict) => boolean, seen = new Set<unknown>()): boolean {
  const r = dict(res); if (!r || seen.has(r)) return false;
  seen.add(r);
  const each = (k: string) => { const d = r.lookup(N(k)); return d instanceof PDFDict ? d.keys().map(x => dict(d.lookup(x))).filter((x): x is PDFDict => !!x) : []; };
  return each('Font').some(test) || each('XObject').some(x => anyFont(x.lookup(N('Resources')), test, seen));
}
/** A stamp or a typed comment that draws letters none of the places looked in holds: there is no text of it but its look. */
function drawnOnly(page: PDFPage): boolean {
  const l = page.node.lookup(N('Annots')); if (!(l instanceof PDFArray)) return false;
  return l.asArray().some((_, i) => {
    const a = dict(l.lookup(i)), said = a?.lookup(N('Contents')), look = dict(a?.lookup(N('AP')))?.lookup(N('N'));
    if (!a || ['/Widget', '/Link', '/Popup'].includes(String(a.get(N('Subtype')))) || ((said instanceof PDFString || said instanceof PDFHexString) && said.decodeText().trim())) return false;
    return anyFont(dict(look)?.lookup(N('Resources')), f => f.get(N('Subtype'))?.toString() === '/Type0' || unread(f));
  });
}
/** Pages (from 1) that may show the words where nothing read here says so: no text at all, a line or two on a page that is
 *  mostly a picture (a scan with a page number typed under it), or letters whose font does not say what they are. */
async function maybeUnread(texts: string[], bytes: Uint8Array): Promise<number[]> {
  const { scanPage } = await import('../../core/content'), doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return texts.flatMap((x, i) => {
    if (!x.trim()) return [i + 1];
    try {
      const page = doc.getPage(i), { width, height } = page.getSize();
      if (anyFont(page.node.Resources(), unread) || drawnOnly(page)) return [i + 1];
      if (x.trim().length >= 200) return [];
      const s = scanPage(doc, page);
      return s.cut > 0 || s.images.reduce((n, m) => n + Math.abs(m.w * m.h), 0) > width * height * 0.4 ? [i + 1] : [];
    } catch { return [i + 1]; }
  });
}

/** The new file's pages read once more, as a last look: none of the words or matches may be in their text, whole or split. */
async function stillOn(ctx: ToolContext, key: string, out: Uint8Array, pages: number, words: string[], pat: string): Promise<number[]> {
  const { looseCount } = await import('../../secure/find-elsewhere'), re = pat ? new RegExp(PATTERNS.find(p => p[0] === pat)![2]) : null, texts: string[] = [];
  await ctx.renderer.sync(key, -1, out);
  try { for (let i = 0; i < pages; i++) texts.push(await ctx.renderer.pageText(key, i)); }
  finally { void ctx.renderer.close(key); }
  const over = overPages(texts, words, pat);
  return texts.flatMap((x, i) => (over.includes(i + 1) || words.some(w => looseCount(x, w)) || re?.test(x) || splitOver(x, pat) ? [i + 1] : []));
}

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form(t('Redact'), [
    { k: 'text', id: 'words', label: t('Words to remove'), value: '' },
    { k: 'select', id: 'pattern', label: t('What to find'), value: '', options: PATTERNS.map(([k, l]) => [k, l]) },
    { k: 'check', id: 'strongest', label: t('Strongest (marked pages become pictures)'), value: false },
    { k: 'check', id: 'attachments', label: t('Remove attached files too'), value: false },
  ], t('Redact'));
  if (!v) return;
  const words = wordsOf(String(v.words)), pat = String(v.pattern);
  if (!words.length && !pat) { ctx.toast(t('Type the words to find, or pick a pattern.'), 'bad'); return; }
  const stop = (why: string) => ctx.toast(`${why} ${t('No file was written.')}`, 'bad');
  const key = `${id}#redact-run`;
  await ctx.renderer.sync(key, rev.id, rev.bytes);
  let f: Awaited<ReturnType<typeof placesOf>>;
  let bare: number[] = [];
  try {
    f = await placesOf(ctx.renderer, key, rev, { pat, words });
    const texts: string[] = [];
    for (let i = 0; i < rev.pageCount; i++) texts.push(await ctx.renderer.pageText(key, i));
    bare = await maybeUnread(texts, rev.bytes);
  } finally { void ctx.renderer.close(key); }
  const some = (l: (string | number)[]) => `${l.slice(0, 8).join(', ')}${l.length > 8 ? '…' : ''}`;
  if (f.missed.length) { stop(tn(f.missed.length, 'On page {pages} the words also appear split over two lines or with joined letters, which could not be marked: mark those by hand.', 'On pages {pages} the words also appear split over two lines or with joined letters, which could not be marked: mark those by hand.', { pages: some(f.missed) })); return; }
  if (f.unmarked.length) { stop(tn(f.unmarked.length, '{n} match could not be marked on the page: mark it by hand in the Redact window.', '{n} matches could not be marked on the pages: mark them by hand in the Redact window.')); return; }
  /* (attached files are taken out when that was asked for; the other places Redact does not change stop it) */
  const elsewhere = v.attachments ? f.elsewhere.filter(p => p !== t('attached files')) : f.elsewhere;
  if (elsewhere.length && elsewhere.every(p => p === t('attached files'))) { stop(t('An attached file has the words or could not be read. Remove attached files too, or look into them first.')); return; }
  if (elsewhere.length) { stop(t('They are also in {places}, which Redact does not change: edit them there. Secure Export can remove comments and document properties.', { places: elsewhere.join(', ') })); return; }
  if (!f.boxes.length && !f.cleaned.length && !(v.attachments && f.elsewhere.length)) { stop(t('Nothing found on the pages.')); return; }
  /* (nobody is looking: the person has to know of the pages that could not be read) */
  if (bare.length && !(await ask(tn(bare.length, 'Page {pages} shows something that could not be read as text (a scan, say), so the words may be there unseen. Redact what was found?', 'Pages {pages} show something that could not be read as text (scans, say), so the words may be there unseen. Redact what was found?', { pages: some(bare) })))) return;
  const marks: Marks = new Map();
  for (const m of f.boxes) marks.set(m.page, [...(marks.get(m.page) ?? []), m.box]);
  const res = await redact(ctx.renderer, rev.bytes, marks, !!v.strongest, f.wanted, !!v.attachments);
  if (!res.passed || res.attached) {
    stop(res.attached ? t('An attached file has the words or could not be read. Remove attached files too, or look into them first.') : `${t('The check found something left, so the file was not changed. The check shows where.')} ${res.checks.map(c => c.filter(Boolean).join(': ')).join(' | ')}`);
    return;
  }
  const left = await stillOn(ctx, key, res.out, rev.pageCount, words, pat);
  if (left.length) { stop(t('Some of it can still be read on page {pages} of the new file.', { pages: some(left) })); return; }
  ctx.download(`${baseName(ctx.docName())} - redacted.pdf`, res.out, 'application/pdf');
  ctx.toast([f.boxes.length ? tn(f.boxes.length, 'Removed {n} place and checked the new file.', 'Removed {n} places and checked the new file.') : t('Not on the pages. Taken out of the rest of the file, and the new file was checked.'), f.cleaned.length ? t('Also taken out of: {places}.', { places: f.cleaned.join(', ') }) : ''].filter(Boolean).join(' '));
  if (f.absent.length) ctx.toast(t('Not found on the pages: {words}.', { words: f.absent.join(', ') }), 'warn');
  ctx.toast(t('Words inside pictures are not found: look at the pages before you send the file.'), 'warn');
}
