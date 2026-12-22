// Redact with no window (pdfbrick run redact, an AI app, the Terminal): the words or the pattern given are taken out for
// good into a new file, the same way the Redact window does it and with the same check afterwards. All or nothing: when
// some of it could not be marked, or the check finds something left, no file is written, since nobody is looking at the
// pages to see it. The file given is not changed.
import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { ask } from '../../app/form';
import { redact, type Marks } from '../../secure/redact';
import { PATTERNS, placesOf } from '../../secure/mark-words';
import { t, tn } from '../../i18n/i18n';

/** One or more texts: a JSON list (["Ann Lee","4417"]), or one text as it is. */
export function wordsOf(raw: string): string[] {
  const s = raw.trim(); let list: unknown = null;
  if (s.startsWith('[')) { try { list = JSON.parse(s); } catch { /* one text that starts with [ */ } }
  return [...new Set((Array.isArray(list) ? list.map(String) : [s]).map(w => w.trim()).filter(Boolean))];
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
  const bare: number[] = [];
  try {
    f = await placesOf(ctx.renderer, key, rev, { pat, words });
    for (let i = 0; i < rev.pageCount; i++) if (!(await ctx.renderer.pageText(key, i)).trim()) bare.push(i + 1);
  } finally { void ctx.renderer.close(key); }
  const some = (l: (string | number)[]) => `${l.slice(0, 8).join(', ')}${l.length > 8 ? '…' : ''}`;
  if (f.missed.length) { stop(tn(f.missed.length, 'On page {pages} the words also appear split over two lines or with joined letters, which could not be marked: mark those by hand.', 'On pages {pages} the words also appear split over two lines or with joined letters, which could not be marked: mark those by hand.', { pages: some(f.missed) })); return; }
  if (f.unmarked.length) { stop(tn(f.unmarked.length, '{n} match could not be marked on the page: mark it by hand in the Redact window.', '{n} matches could not be marked on the pages: mark them by hand in the Redact window.')); return; }
  if (f.elsewhere.length) { stop(t('They are also in {places}, which Redact does not change: edit them there. Secure Export can remove comments and document properties.', { places: f.elsewhere.join(', ') })); return; }
  if (!f.boxes.length) { stop(t('Nothing found on the pages.')); return; }
  /* a page with no text may be a scan that shows the words */
  if (bare.length && !(await ask(tn(bare.length, 'Page {pages} has no text to look in (it may be a scan that shows the words). Redact the other pages?', 'Pages {pages} have no text to look in (they may be scans that show the words). Redact the other pages?', { pages: some(bare) })))) return;
  const marks: Marks = new Map();
  for (const m of f.boxes) marks.set(m.page, [...(marks.get(m.page) ?? []), m.box]);
  const res = await redact(ctx.renderer, rev.bytes, marks, !!v.strongest, f.wanted, !!v.attachments);
  if (!res.passed || res.attached) {
    stop(res.attached ? t('An attached file has the words or could not be read. Remove attached files too, or look into them first.') : `${t('The check found something left, so the file was not changed. The check shows where.')} ${res.checks.map(c => c.filter(Boolean).join(': ')).join(' | ')}`);
    return;
  }
  ctx.download(`${baseName(ctx.docName())} - redacted.pdf`, res.out, 'application/pdf');
  ctx.toast([tn(f.boxes.length, 'Removed {n} place and checked the new file.', 'Removed {n} places and checked the new file.'), f.absent.length ? t('Not found in the file: {words}.', { words: f.absent.join(', ') }) : '', t('Words inside pictures are not found: look at the pages before you send the file.')].filter(Boolean).join(' '));
}
