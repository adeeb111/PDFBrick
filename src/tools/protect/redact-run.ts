// Redact with no window (pdfbrick run redact, an AI app, the Terminal): the words or the pattern given are taken out for
// good into a new file, the same way the Redact window does it and with the same check afterwards. All or nothing: when
// some of it could not be marked, or the check finds something left, no file is written, since nobody is looking at the
// pages to see it. The file given is not changed.
import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { ask } from '../../app/form';
import { redact, type Marks } from '../../secure/redact';
import { PATTERNS, placesOf, stillOn } from '../../secure/mark-words';
import { maybeUnread, unreadSaid } from '../../secure/unread-pages';
import { t, tn } from '../../i18n/i18n';
import { fold } from '../../search/fold';

/** One or more texts: a JSON list (["Ann Lee","4417"]), or one text as it is ([2024] is the text "[2024]"). */
export function wordsOf(raw: string): string[] {
  const s = raw.trim(); let list: unknown = null;
  if (s.startsWith('[')) { try { list = JSON.parse(s); } catch { /* one text that starts with [ */ } }
  return [...new Set((Array.isArray(list) && list.some(w => typeof w === 'string') ? list.map(String) : [s]).map(w => w.trim()).filter(Boolean))];
}

/** The words hidden from AI while an AI app may be asking; none in the window and on the website. */
async function hiddenWords(): Promise<string[]> {
  const job = (globalThis as unknown as { __PDFBRICK_CLI__?: { forAi?: boolean } }).__PDFBRICK_CLI__; if (!job) return [];
  return (await import('../../app/hidden-part')).hiddenFor(job.forAi);
}
/** What came of it: `out` is the new file; without it `why` says what stopped it. `nothing`: the words are not in the file,
 *  and every page could be read. */
export interface Redacted { out?: Uint8Array; why?: string; nothing?: boolean; notes: [string, 'ok' | 'warn'][] }
/** Takes the words, or what the pattern finds, out of a PDF and checks the new file. `sure` is asked before going on when
 *  a page could not be read; null when it says no. */
export async function redactWords(renderer: ToolContext['renderer'], key: string, rev: { id: number; bytes: Uint8Array; pageCount: number }, words: string[], pat: string, o: { strongest: boolean; attachments: boolean }, sure: (question: string) => Promise<boolean>): Promise<Redacted | null> {
  const stop = (why: string, nothing = false): Redacted => ({ why, nothing, notes: [] });
  await renderer.sync(key, rev.id, rev.bytes);
  let f: Awaited<ReturnType<typeof placesOf>>;
  let bare: number[] = [];
  try {
    f = await placesOf(renderer, key, rev, { pat, words });
    bare = await maybeUnread(f.texts, rev.bytes);
  } finally { void renderer.close(key); }
  /* (a part of a word hidden from AI: taking it out alone would leave the rest of that word in the open) */
  const hidden = await hiddenWords();
  if (hidden.length) {
    const part = (await import('../../app/cli-hidden')).partOf(hidden), whole = (s: string) => new RegExp(fold(s).trim().split(/\s+/).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'giu');
    const asked = [...words.map(whole), ...PATTERNS.filter(p => pat && p[0] === pat).map(p => new RegExp(p[2], 'g'))], cuts = (x: string, re: RegExp) => [...x.matchAll(re)].some(m => part(x, m.index, m[0].length));
    const over = f.texts.map(fold), named = f.cleaned.length || f.elsewhere.length ? hidden.map(fold) : [];
    if (asked.some(re => over.some(x => cuts(x, re)) || named.some(x => cuts(x, re)))) { return stop(t('Some of these words are only a part of words hidden from AI: give the whole of them, by their mark, such as [hidden 1].')); }
  }
  const some = (l: (string | number)[]) => `${l.slice(0, 8).join(', ')}${l.length > 8 ? '…' : ''}`;
  if (f.missed.length) { return stop(tn(f.missed.length, 'On page {pages} the words also appear split over two lines or with joined letters, which could not be marked: mark those by hand.', 'On pages {pages} the words also appear split over two lines or with joined letters, which could not be marked: mark those by hand.', { pages: some(f.missed) })); }
  if (f.unmarked.length) { return stop(tn(f.unmarked.length, '{n} match could not be marked on the page: mark it by hand in the Redact window.', '{n} matches could not be marked on the pages: mark them by hand in the Redact window.')); }
  /* (attached files are taken out when that was asked for; the other places Redact does not change stop it) */
  const elsewhere = o.attachments ? f.elsewhere.filter(p => p !== t('attached files')) : f.elsewhere;
  if (elsewhere.length && elsewhere.every(p => p === t('attached files'))) { return stop(t('An attached file has the words or could not be read. Remove attached files too, or look into them first.')); }
  if (elsewhere.length) { return stop(t('They are also in {places}, which Redact does not change: edit them there. Secure Export can remove comments and document properties.', { places: elsewhere.join(', ') })); }
  if (!f.boxes.length && !f.cleaned.length && !(o.attachments && f.elsewhere.length)) {
    /* (not found is not the same as not there: a scan has no words to look in) */
    return stop([t('Nothing found on the pages.'), bare.length ? unreadSaid(bare) : t('Words inside pictures are not found: look at the pages before you send the file.')].join(' '), !bare.length);
  }
  /* (nobody is looking: the person has to know of the pages that could not be read) */
  if (bare.length && !(await sure(tn(bare.length, 'Page {pages} shows something that could not be read as text (a scan, say), so the words may be there unseen. Redact what was found?', 'Pages {pages} show something that could not be read as text (scans, say), so the words may be there unseen. Redact what was found?', { pages: some(bare) })))) return null;
  const marks: Marks = new Map();
  for (const m of f.boxes) marks.set(m.page, [...(marks.get(m.page) ?? []), m.box]);
  const res = await redact(renderer, rev.bytes, marks, o.strongest, f.wanted, o.attachments);
  if (!res.passed || res.attached) {
    return stop(res.attached ? t('An attached file has the words or could not be read. Remove attached files too, or look into them first.') : `${t('The check found something left, so the file was not changed. The check shows where.')} ${res.checks.map(c => c.filter(Boolean).join(': ')).join(' | ')}`);
  }
  const left = await stillOn(renderer, key, res.out, rev.pageCount, [{ words, pat }]);
  if (left.length) { return stop(t('Some of it can still be read on page {pages} of the new file.', { pages: some(left) })); }
  const notes: Redacted['notes'] = [];
  notes.push([[f.boxes.length ? tn(f.boxes.length, 'Removed {n} place and checked the new file.', 'Removed {n} places and checked the new file.') : t('Not on the pages. Taken out of the rest of the file, and the new file was checked.'), f.cleaned.length ? t('Also taken out of: {places}.', { places: f.cleaned.join(', ') }) : ''].filter(Boolean).join(' '), 'ok']);
  /* (a kind of detail with no match is said like a word with none: else it reads as taken out) */
  const kind = PATTERNS.find(p => p[0] === pat && pat), absent = [...f.absent, ...(kind && !f.texts.some(x => new RegExp(kind[2]).test(x)) ? [t(kind[1])] : [])];
  if (absent.length) notes.push([t('Not found on the pages: {words}.', { words: absent.join(', ') }), 'warn']);
  notes.push([t('Words inside pictures are not found: look at the pages before you send the file.'), 'warn']);
  return { out: res.out, notes };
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
  const r = await redactWords(ctx.renderer, `${id}#redact-run`, rev, words, pat, { strongest: !!v.strongest, attachments: !!v.attachments }, q => ask(q));
  if (!r) return;
  if (!r.out) { ctx.toast(`${r.why} ${t('No file was written.')}`, 'bad'); return; }
  ctx.download(`${baseName(ctx.docName())} - redacted.pdf`, r.out, 'application/pdf');
  for (const [text, kind] of r.notes) ctx.toast(text, kind === 'warn' ? 'warn' : undefined);
}
