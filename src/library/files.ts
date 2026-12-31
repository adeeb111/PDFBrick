/* Your files: the files on this PC sorted into categories (invoices, contracts, papers…), opened from the start screen's
   Your files button, with a way back. Built on folder search's index (search/folders.ts): the same folders, read once,
   kept on this PC. Each category shows its files with the facts that matter (who, how much, when) and the next things
   to do with them, which lead into the rest of PDFBrick (a totals table in Sheets, papers into Research). */
import { onLinux } from '../core/system';
import { pathCase, plainPath } from '../core/paths';
import { esc, toast } from '../app/dom';
import { csvSafe } from '../office/delimited';
import { isTauri } from '../app/native';
import { kit } from '../core/kit';
import { t, tn, locale } from '../i18n/i18n';
import { hintBtn } from '../ui/hint';
import { whereLabel } from '../search/extract';
import { fold } from '../search/fold';
import { CAT_IDS, classify, learn, forgetCat, emptyLearned, factsOf, fixSender, forgetSender, renameLearned, type Cat, type CatId, type Learned, type Sorted } from './sort';
import type { IndexEntry, IndexWords } from '../search/folders';
import { fingerprint, MOST_WORDS } from '../search/store';
import { terms } from '../search/terms';
import { parseQuery, matches, isEmpty, comingUp, related, idsOf, today, type Doc, type Query } from './vault';
import { shelf, shelve, unshelve, reshelve, clearShelf, suggestName, nameProblem } from './shelf';
import { LOCKED, SIGNED, FORM, ATTACHED, DRM, NOCOPY } from '../search/marks';

const svg = (d: string, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const CAT_ICON: Record<Cat, string> = {
  invoice: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  receipt: '<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z"/><path d="M9 8h6M9 12h4"/>',
  statement: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  contract: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8 17c2-2 3 1 5-1s2 1 3 0"/>',
  paper: '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4M9 8h6"/>',
  report: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  letter: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  form: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  resume: '<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/>',
  manual: '<path d="M12 6c-2-2-6-2-8-1v14c2-1 6-1 8 1 2-2 6-2 8-1V5c-2-1-6-1-8 1z"/><path d="M12 6v14"/>',
  slides: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  sheet: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
  picture: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4"/>',
  web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
  notes: '<path d="M5 6h14M5 12h14M5 18h9"/>',
  other: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
};
export const catName = (c: CatId): string => (c.startsWith('u_') ? customCats().find(x => x.id === c)?.name ?? c : ({ invoice: t('Bills'), receipt: t('Receipts'), statement: t('Statements'), contract: t('Contracts'), paper: t('Papers'), report: t('Reports'), letter: t('Letters'), form: t('Forms'), resume: t('Résumés'), manual: t('Manuals'), slides: t('Slides'), sheet: t('Spreadsheets'), picture: t('Pictures'), book: t('Books'), web: t('Web pages'), code: t('Code'), notes: t('Notes and text'), other: t('Other documents') } as Record<Cat, string>)[c as Cat]);

const TAG = '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>';
/** A category's icon (one's own: a tag). */
const catIcon = (c: CatId) => (c.startsWith('u_') ? TAG : CAT_ICON[c as Cat] ?? CAT_ICON.other);

/* categories of the person's own, and the ones starred (shown first) */
const CUSTOM = 'pdfbrick.files.custom', STARS = 'pdfbrick.files.starred';
/** The most categories of one's own, and the most starred. */
const MOST_KEPT = 60;
/** Said when a list is full: the new one is not kept, and nothing is let go for it. */
const fullUp = (n: number) => toast(t('At most {n} are kept here. Remove one first.', { n }), 'bad');
const customCats = (): { id: CatId; name: string }[] => { try { const v = JSON.parse(localStorage.getItem(CUSTOM) ?? '[]'); return Array.isArray(v) ? v.filter(x => x && typeof x.id === 'string' && x.id.startsWith('u_') && typeof x.name === 'string').slice(0, MOST_KEPT) : []; } catch { return []; } };
const keepCustom = (l: { id: CatId; name: string }[]) => { try { localStorage.setItem(CUSTOM, JSON.stringify(l)); } catch { /* not kept */ } };
const starred = (): string[] => { try { const v = JSON.parse(localStorage.getItem(STARS) ?? '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, MOST_KEPT) : []; } catch { return []; } };
const keepStars = (l: string[]) => { try { localStorage.setItem(STARS, JSON.stringify(l)); } catch { /* not kept */ } };

/* what the list at the side can show: a category, a group of them, a kind of file */
const GROUPS: Record<string, { name: () => string; icon: string; cats: Cat[] }> = {
  'g:knowledge': { name: () => t('Knowledge'), icon: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>', cats: ['paper', 'report', 'manual', 'book'] },
};
const TYPES: Record<string, { name: () => string; icon: string; re: RegExp }> = {
  't:pdf': { name: () => 'PDF', icon: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8 15h1.5a1.5 1.5 0 0 0 0-3H8v5M13 12v5h1a2 2 0 0 0 2-2v-1a2 2 0 0 0-2-2z"/>', re: /\.pdf$/i },
  't:word': { name: () => 'Word', icon: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8 12l1.5 5 1.5-4 1.5 4 1.5-5"/>', re: /\.(docx|doc|odt|rtf)$/i },
  't:ppt': { name: () => 'PowerPoint', icon: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4M10 13V8h2a2 2 0 0 1 0 4h-2"/>', re: /\.(pptx|ppt|odp)$/i },
  't:excel': { name: () => 'Excel', icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 9l6 6M15 9l-6 6"/>', re: /\.(xlsx|xlsm|xls|csv|tsv|ods)$/i },
  't:picture': { name: () => t('Pictures'), icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>', re: /\.(png|jpe?g|webp|hei[cf]|hif)$/i },
  't:web': { name: () => t('Web pages'), icon: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>', re: /\.(html?|xhtml|css|scss)$/i },
  't:code': { name: () => t('Code'), icon: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>', re: /\.(js|mjs|cjs|ts|tsx|jsx|py|ipynb|java|kt|c|h|cpp|hpp|cs|go|rs|rb|php|swift|sh|ps1|bat|sql|ya?ml|toml|json|xml|ini|cfg|conf|r|lua|dart|vue)$/i },
  't:text': { name: () => t('Text'), icon: '<path d="M5 6h14M5 12h14M5 18h9"/>', re: /\.(txt|md|log)$/i },
  't:ebook': { name: () => 'EPUB', icon: '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/>', re: /\.epub$/i },
};
const ALL_ICON = '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>', DUP_ICON = '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>';
const selName = (id: string) => (id === 'all' ? t('All files') : id === 'dups' ? t('Duplicates') : COLL[id]?.name() ?? GROUPS[id]?.name() ?? TYPES[id]?.name() ?? catName(id as CatId));
const selIcon = (id: string) => (id === 'all' ? ALL_ICON : id === 'dups' ? DUP_ICON : COLL[id]?.icon ?? GROUPS[id]?.icon ?? TYPES[id]?.icon ?? catIcon(id as CatId));
/** A tile's picture before its thumbnail: its category's icon, or its kind of file's when it is in one's own category. */
const tileIcon = (f: Filed) => (f.s.cat.startsWith('u_') ? Object.values(TYPES).find(x => x.re.test(f.e.name))?.icon ?? TAG : catIcon(f.s.cat));
/** What a PDF has (search/marks.ts): 0 when none, or not looked at yet. */
const marksOf = (f: Filed): number => (typeof f.e.sum?.marks?.x === 'number' ? f.e.sum.marks.x : 0);
const MARK_ICON = {
  locked: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  signed: '<path d="M4 18c3-4 5-11 8-11s-1 9 2 9 3-3 6-3"/><path d="M4 21h16"/>',
  form: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h3M13 13h3M8 17h5"/>',
  attached: '<path d="m20 12-8.5 8.5a5 5 0 0 1-7-7L13 5a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 8"/>',
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16"/>',
  big: '<path d="M12 3v14M6 11l6 6 6-6M4 21h16"/>',
  due: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
};
/** A PDF whose pages have no words (a scan): it can be made searchable. */
/** A PDF its publisher protected opens in Acrobat, or in another program the person chooses (Windows asks which). */
const nameOnly = () => t('The author of this PDF does not allow copying, so search finds it by its name only.');
const publisher = (f: Filed) => !!(marksOf(f) & DRM);
let acrobat = false;
const elsewhere = () => isTauri() && !onLinux();
const outLabel = () => (acrobat ? t('Open in Acrobat') : t('Another app…'));
const openOut = async (f: Filed, chooser = !acrobat) => { const P = await import('../app/protected'); await (chooser ? P.openWith(f.e.path) : P.openInAcrobat(f.e.path)); };
const needsOcr = (f: Filed) => /\.pdf$/i.test(f.e.name) && (f.e.pages ?? 0) > 0 && !f.e.words && !f.e.unread && !f.e.ocr && !(marksOf(f) & LOCKED);
const dueSoon = (f: Filed) => { if (!f.s.facts.due) return false; const days = (localDay(f.s.facts.due) - Date.now()) / 864e5; return days >= 0 && days <= 30; };
/** Ready-made collections at the side: shown when they have files. */
const COLL: Record<string, { name: () => string; icon: string; has: (f: Filed) => boolean }> = {
  'c:due': { name: () => t('Due in 30 days'), icon: MARK_ICON.due, has: dueSoon },
  'c:ocr': { name: () => t('Scans without text'), icon: MARK_ICON.scan, has: needsOcr },
  'c:signed': { name: () => t('Signed'), icon: MARK_ICON.signed, has: f => !!(marksOf(f) & SIGNED) },
  'c:forms': { name: () => t('With forms'), icon: MARK_ICON.form, has: f => !!(marksOf(f) & FORM) },
  'c:locked': { name: () => t('Locked'), icon: MARK_ICON.locked, has: f => !!(marksOf(f) & LOCKED) },
  'c:big': { name: () => t('Over 25 MB'), icon: MARK_ICON.big, has: f => f.e.size > 25 * 1024 * 1024 },
};
/** Whether a file is in what the list at the side shows. */
const inSel = (f: Filed, id: string) => id === 'all' || COLL[id]?.has(f) || (id === 'dups' ? !!f.dup : COLL[id] ? false : GROUPS[id] ? GROUPS[id].cats.includes(f.s.cat as Cat) : TYPES[id] ? TYPES[id].re.test(f.e.name) : f.s.cat === id);

/* ---------------------------------------------------------------- sorted files */
export interface Filed { e: IndexEntry; s: Sorted; when: number; dup?: number; /** for the Vault */ doc: Doc }
const LEARNED = 'pdfbrick.files.learned', SHOWN = 'pdfbrick.files.cat';
export function learned(): Learned { try { const v = JSON.parse(localStorage.getItem(LEARNED) ?? 'null'); return v && typeof v === 'object' && v.moved && v.words ? v : emptyLearned(); } catch { return emptyLearned(); } }
const keepLearned = (l: Learned) => { try { localStorage.setItem(LEARNED, JSON.stringify(l)); } catch { /* full or private: not kept */ } };
/** A YYYY-MM-DD date as that day here (Date.parse would read it as midnight in London: the evening before, in Toronto). */
const localDay = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
/** A file as the Vault compares it. Its words are not in it (they stay on disk): a search that needs them reads only the
 *  files the word list says can match (searchFiles). */
function docOf(e: IndexEntry, s: Sorted): Doc {
  return { path: e.path, name: e.name, text: '', cat: s.cat, party: s.facts.party, amount: s.facts.amount, date: s.facts.date, due: s.facts.due };
}
/* searches kept by the person (the Vault's saved searches) */
const SAVED = 'pdfbrick.files.saved', MOST_SAVED = 20;
const savedSearches = (): { name: string; q: string }[] => { try { const v = JSON.parse(localStorage.getItem(SAVED) ?? '[]'); return Array.isArray(v) ? v.filter(x => x && typeof x.name === 'string' && typeof x.q === 'string').slice(0, MOST_SAVED) : []; } catch { return []; } };
const keepSaved = (l: { name: string; q: string }[]) => { try { localStorage.setItem(SAVED, JSON.stringify(l.slice(0, MOST_SAVED))); } catch { /* not kept */ } };
/** Files with a date coming up (due, ending, expiring) in the next 30 days, or passed in the last week. */
export async function upcoming(): Promise<Filed[]> { return comingUp((await sortedFiles()).map(f => Object.assign(f, { due: f.s.facts.due }))); }
/** The words a file is sorted by: its first two pages or parts. */
const textOf = (e: Pick<IndexWords, 'units'>) => e.units.slice(0, 2).map(u => u.text).join(' ').slice(0, 8000);
/** What a file was sorted as, kept with it in the index (made when it is read, and again after files are moved by hand,
 *  which teaches the sorting). Its `v` is what the sorting had learned then. */
const sortSig = () => { const l = JSON.stringify(learned()); let h = 0x811c9dc5; for (let i = 0; i < l.length; i++) h = Math.imul(h ^ l.charCodeAt(i), 0x01000193); return `s1:${(h >>> 0).toString(36)}`; };
const sortOf = (e: IndexWords, l: Learned = learned(), v = sortSig()) => ({ v, x: classify({ path: e.path, name: e.name, text: textOf(e), pages: e.pages ?? e.units.reduce((n, u) => Math.max(n, u.page ?? 0), 0) }, l) });
let sortingHooked = false;
async function hookSorting() {
  if (sortingHooked) return;
  sortingHooked = true;
  const F = await import('../search/folders');
  F.summarizeWith('sort', e => sortOf(e));
}
/** Every indexed file with its category and facts, newest first; duplicates (same size and same words) numbered. Files
 *  not sorted yet (read before, or sorted before files were moved by hand) are sorted now, their words read from disk a
 *  few at a time. */
export async function sortedFiles(): Promise<Filed[]> {
  const F = await import('../search/folders');
  await hookSorting();
  const l = learned(), v = sortSig();
  await F.fillSums('sort', v, e => sortOf(e, l, v));
  const out: Filed[] = [];
  for (const e of await F.indexed()) {
    const sorted = (e.sum?.sort?.x as Sorted | undefined) ?? classify({ path: e.path, name: e.name, text: '', pages: e.pages }, l);
    const d = sorted.facts.date ? localDay(sorted.facts.date) : NaN;
    out.push({ e, s: sorted, when: Number.isFinite(d) ? d : e.modified, doc: docOf(e, sorted) });
  }
  /* duplicates: the same size and the same words (or the same name, for a file whose words are not read) */
  const bySize = new Map<number, Filed[]>(), groups = new Map<string, Filed[]>();
  for (const f of out) { const l = bySize.get(f.e.size); if (l) l.push(f); else bySize.set(f.e.size, [f]); }
  /* (all the words: two bills from one template can have the same size and the same beginning) */
  for (const [size, l] of bySize) if (l.length > 1) for (const f of l) { const k = `${size}|${f.e.fp}`, g = groups.get(k); if (g) g.push(f); else groups.set(k, [f]); }
  let g = 0;
  for (const list of groups.values()) if (list.length > 1) { g++; for (const f of list) f.dup = g; }
  return out.sort((a, b) => b.when - a.when);
}

/** What two copies of a file share (store.fingerprint): every word the index read, not only the first 200,000 letters
 *  (two bills from one template can begin alike); a file whose words are not read, by its name. */
export const dupKey = fingerprint;

/* the words of files a search read, folded as it compares them (the last few, within a small budget) */
const texts = new Map<string, string>();
let textBytes = 0;
const TEXT_BUDGET = 24 * 1024 * 1024;
async function textsOf(fs: Filed[]): Promise<Map<string, string>> {
  const out = new Map<string, string>(), need: Filed[] = [];
  for (const f of fs) { const k = `${f.e.path}|${f.e.modified}`, t = texts.get(k); if (t !== undefined) out.set(f.e.path, t); else need.push(f); }
  if (need.length) {
    const got = await (await import('../search/folders')).filesWords(need.map(f => f.e.path));
    for (const f of need) {
      const text = fold((got.get(f.e.path)?.units ?? []).map(u => u.text).join(' ').slice(0, 200_000)), k = `${f.e.path}|${f.e.modified}`;
      out.set(f.e.path, text); texts.set(k, text); textBytes += text.length * 2;
      for (const [ok, ot] of texts) { if (textBytes <= TEXT_BUDGET) break; texts.delete(ok); textBytes -= ot.length * 2; }
    }
  }
  return out;
}
/** The files that fit a search. What is known of each file (its category, sender, amount, dates) is checked first; the
 *  words are read only for the files that pass, and of those only the ones the word list says have every word asked
 *  (by each word's beginning). Stops after the first `most` (the newest: each one's words are read from disk); `more`:
 *  there are others, which the page says. */
async function searchFiles(pool: Filed[], query: Query, most = 300): Promise<{ found: Filed[]; more: boolean }> {
  const known = pool.filter(f => matches(f.doc, { ...query, words: [], phrases: [], anyMin: undefined }));
  if (!query.words.length && !query.phrases.length && query.anyMin === undefined) return { found: known, more: false };
  let left = known;
  const words = [...query.words, ...query.phrases.flatMap(p => p.split(/\s+/))];
  if (words.length) {
    const F = await import('../search/folders'), groups: string[][] = [];
    for (const w of words) { const ts = terms(w); if (!ts.length) continue; const all = await F.wordsFrom(ts[0].length > 3 ? ts[0].slice(0, -1) : ts[0]); if (all.length < MOST_WORDS) groups.push(all); }
    if (groups.length) {
      const have = new Set((await F.filesWith(groups, Infinity, true)).map(x => x.l.path));
      /* (a file whose name or sender has the words needs no word of its own) */
      left = left.filter(f => have.has(f.e.path) || words.every(w => `${fold(f.e.name)} ${fold(f.doc.party ?? '')}`.toLowerCase().includes(w)));
    }
  }
  const out: Filed[] = [];
  for (let i = 0; i < left.length && out.length <= most; i += 40) {
    const part = left.slice(i, i + 40), got = await textsOf(part);
    for (const f of part) if (matches({ ...f.doc, text: got.get(f.e.path) ?? '' }, query)) out.push(f);
  }
  return { found: out.slice(0, most), more: out.length > most };
}

/** Moves a file to another category by hand (remembered, and learned from for files like it). */
export async function moveTo(f: Filed, to: CatId) {
  const units = await (await import('../search/folders')).wordsOfFile(f.e.path);
  keepLearned(learn(learned(), { path: f.e.path, name: f.e.name, text: textOf({ units }) }, to));
}
/** Sets who a file is from by hand ('' for no one; undefined forgets it, back to the rules). Remembered for this file, and
 *  learned: files that name the sender, or that the rules read the same wrong way, are from it too. */
export async function fixFrom(f: Filed, to: string | undefined) {
  const units = await (await import('../search/folders')).wordsOfFile(f.e.path), read = factsOf(textOf({ units })).party;
  keepLearned(to === undefined ? forgetSender(learned(), f.e.path, { read, who: f.s.facts.party }) : fixSender(learned(), { path: f.e.path, read }, to));
}

/* ---------------------------------------------------------------- the page */
/** What the list at the side shows: 'all', 'dups', a category (PDFBrick's or one's own), a group (g:), a kind of file (t:). */
let cat: string = (() => { try { return localStorage.getItem(SHOWN) || 'all'; } catch { return 'all'; } })();
type SortBy = 'new' | 'old' | 'name' | 'size' | 'amount' | 'due';
const SORT_KEY = 'pdfbrick.files.sort';
let q = '', status = '', busy = false;
let sortBy: SortBy = (() => { try { const v = localStorage.getItem(SORT_KEY); return (['new', 'old', 'name', 'size', 'amount', 'due'] as SortBy[]).includes(v as SortBy) ? v as SortBy : 'new'; } catch { return 'new'; } })();

/** Shows Your files in place of the start screen's tiles; `back` draws the start screen again. */
export async function showFiles(el: HTMLElement, back: () => void, opts: { cat?: string; q?: string } = {}) {
  if (opts.cat) cat = opts.cat as typeof cat;
  if (opts.q !== undefined) q = opts.q;
  el.innerHTML = `<div class="start yfwrap"><div class="yfpage"></div></div>`;
  const page = el.querySelector<HTMLElement>('.yfpage')!;
  const { onIndexChange } = await import('../search/folders');
  /* (while files are still being read, the page is drawn again only when nobody is in the middle of something on it) */
  const inUse = () => { if (page.querySelector('.yfmenu') || document.querySelector('.yfprevbody') || page.querySelector('input:focus, select:focus, textarea:focus')) return true; for (let p: HTMLElement | null = page; p; p = p.parentElement) if (p.scrollTop > 0) return true; return false; };
  /* (one drawing for many changes in a row: renaming 200 files once drew the list 200 times) */
  let soon = 0;
  const off = onIndexChange(reading => { if (!page.isConnected) { off(); return; } if (reading && inUse()) return; clearTimeout(soon); soon = window.setTimeout(() => { if (page.isConnected) void redrawn(page); }, 60); });
  page.addEventListener('click', e => void onPickClick(e, page).then(done => (done ? undefined : onClick(e, page, () => { off(); back(); }))));
  let timer = 0;
  page.addEventListener('change', async e => {
    const el2 = e.target as HTMLElement;
    const c = el2.closest<HTMLInputElement>('[data-yfocr]'); if (c) { const F = await import('../search/folders'); F.setOcr(c.checked); if (c.checked) void update(page, F.refreshIndex); }
    const ev = el2.closest<HTMLSelectElement>('[data-yfevery]'); if (ev) { const F = await import('../search/folders'); F.setRecheckEvery(ev.value === 'week' ? 'week' : '3days'); }
    const cl = el2.closest<HTMLInputElement>('[data-yfcloud]'); if (cl) { const F = await import('../search/folders'); F.setCloud(cl.checked); if (cl.checked) void update(page, F.refreshIndex); }
    const so = el2.closest<HTMLSelectElement>('[data-yfsort]'); if (so) { sortBy = so.value as SortBy; try { localStorage.setItem(SORT_KEY, sortBy); } catch { /* not kept */ } await drawList(page); }
  });
  page.addEventListener('input', e => { const i = (e.target as HTMLElement).closest<HTMLInputElement>('[data-yfq]'); if (i) { q = i.value; clearTimeout(timer); timer = window.setTimeout(() => void drawList(page), 180); } });
  /* drag a tile onto a category at the side: the file moves there, and the choice is kept */
  page.addEventListener('dragstart', e => { const tile = (e.target as HTMLElement).closest<HTMLElement>('[data-drag]'); if (tile && e.dataTransfer) { e.dataTransfer.setData('text/x-pdfbrick-file', tile.dataset.drag!); e.dataTransfer.effectAllowed = 'move'; page.classList.add('dragging'); } });
  page.addEventListener('dragend', () => { page.classList.remove('dragging'); page.querySelectorAll('.dropon').forEach(x => x.classList.remove('dropon')); });
  page.addEventListener('dragover', e => { const to = (e.target as HTMLElement).closest<HTMLElement>('[data-drop]'); if (to && e.dataTransfer?.types.includes('text/x-pdfbrick-file')) { e.preventDefault(); page.querySelectorAll('.dropon').forEach(x => x !== to && x.classList.remove('dropon')); to.classList.add('dropon'); } });
  page.addEventListener('dragleave', e => { (e.target as HTMLElement).closest('[data-drop]')?.classList.remove('dropon'); });
  page.addEventListener('drop', async e => {
    const to = (e.target as HTMLElement).closest<HTMLElement>('[data-drop]'), i = e.dataTransfer?.getData('text/x-pdfbrick-file');
    if (!to || i === undefined || i === '') return;
    e.preventDefault(); page.classList.remove('dragging'); to.classList.remove('dropon');
    const f = shown[Number(i)], dest = to.dataset.drop as CatId; if (!f || f.s.cat === dest) return;
    await moveTo(f, dest);
    toast(t('{name} is in {cat} now. Files like it will follow.', { name: f.e.name, cat: catName(dest) }), 'ok');
    await drawList(page);
  });
  page.addEventListener('keydown', e => {
    if (onTileKey(e, page)) return;
    if (e.key === 'Escape' && page.querySelector('.yfmenu')) { closeMenu(page); return; }
    if (e.key === 'Escape' && sel.size) { sel.clear(); lastPick = -1; void drawList(page); return; }
    if (e.key === 'Escape') { off(); back(); return; }
    /* arrow keys move between categories (up and down in the list at the side, left and right in the row on a phone) */
    const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-yfcat]');
    if (chip && ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      const all = [...page.querySelectorAll<HTMLElement>('[data-yfcat]')], i = all.indexOf(chip), rtl = document.documentElement.dir === 'rtl';
      const fwd = e.key === 'ArrowDown' || (e.key === 'ArrowRight') !== rtl && e.key !== 'ArrowUp';
      const next = all[(i + (fwd ? 1 : -1) + all.length) % all.length];
      next.focus(); next.click(); e.preventDefault();
    }
  });
  await draw(page);
  /* opening Your files shows what was read before at once: the folders are looked at again only when the last look is
     as old as chosen (every 3 days or every week: recheckMs), or when Recheck is pressed; a reading already going on is shown */
  const { indexFolders, refreshIfDue, fillMarks } = await import('../search/folders');
  if ((await indexFolders()).folders.length) {
    /* after the folders are looked at: PDFs read before their marks were kept are looked at once, quietly, and the
       icons show as they come */
    let batches = 0;
    const redraw = () => { if (page.isConnected && !inUse()) void drawList(page); };
    void update(page, refreshIfDue).then(async () => {
      /* (a reading started elsewhere, Recheck say, is let finish first) */
      while (busy && page.isConnected) await new Promise(r => setTimeout(r, 1000));
      if (marksBusy || !page.isConnected) return;
      marksBusy = true;
      return fillMarks(() => !page.isConnected, () => { if (++batches % 20 === 0) redraw(); }).then(n => { if (n) redraw(); }).finally(() => { marksBusy = false; });
    });
  }
}
let marksBusy = false;

/** How long ago, in words ("3 days ago", "5 minutes ago"), in the app's language: the files shown are what the index
 *  kept then (the owner's rule, 2026-12-14: what was read is shown at once, with when it was last checked). */
export function ago(when: number, now = Date.now()): string {
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }), s = Math.max(0, (now - when) / 1000);
  if (s < 60) return rtf.format(0, 'second');
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86_400) return rtf.format(-Math.round(s / 3600), 'hour');
  return rtf.format(-Math.round(s / 86_400), 'day');
}
async function update(page: HTMLElement, refreshIndex: (status: (s: string) => void) => Promise<void>) {
  if (busy) return;
  busy = true;
  page.querySelector('[data-yfup]')?.setAttribute('aria-busy', 'true');
  try { await refreshIndex(s => { status = s; const st = page.querySelector('.yfstatus'); if (st) st.textContent = s; }); }
  finally { busy = false; page.querySelector('[data-yfup]')?.removeAttribute('aria-busy'); }
}

const back = `<button class="lnk tplback" data-back>${svg('<path d="M15 6l-6 6 6 6"/>')}<span>${esc(t('Back'))}</span></button>`;
const ICONS = {
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>', folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>', all: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  dups: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
};
/** The page after the index changed: only the list and when it was checked, so a search being typed, the preview pane and
 *  the open Folders stay as they are; all of it when the folders are others. */
async function redrawn(page: HTMLElement) {
  const { folders, when } = await (await import('../search/folders')).indexFolders();
  const st = page.querySelector<HTMLElement>('.yfstatus'), shows = [...page.querySelectorAll<HTMLElement>('[data-yfrm]')].map(x => x.dataset.yfrm);
  if (!st || !folders.length || folders.join('\n') !== shows.join('\n')) { await draw(page); return; }
  st.textContent = checkedText(when); st.title = checkedAt(when);
  await drawList(page);
}
const checkedText = (when: number) => (busy ? status : when ? t('Last checked {when}.', { when: ago(when) }) : '');
const checkedAt = (when: number) => (when ? new Date(when).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : '');
async function draw(page: HTMLElement) {
  const F = await import('../search/folders');
  const head = `${back}<div class="yfhead"><h2>${esc(t('Your files'))}${hintBtn(t('The files in the folders you choose, sorted into categories on this PC. Nothing is sent anywhere. Move a file to another category and files like it follow.'), t('Your files'))}</h2>`;
  if (!isTauri()) { page.innerHTML = `${head}</div><p class="hint yfnote">${esc(t('Your files works in the desktop app: it reads the folders you choose on your PC and sorts them.'))}</p>`; return; }
  const { folders, when } = await F.indexFolders();
  if (!folders.length) {
    const known = await F.knownFolders();
    page.innerHTML = `${head}</div>
      <form class="yffirst" data-yffirst><p>${esc(t('Choose folders to sort. PDFBrick reads them on this PC, puts each file in a category, and keeps them up to date.'))}</p>
        ${known.map(k => `<label class="yfpick"><input type="checkbox" name="k" value="${esc(k.key)}">${svg(ICONS.folder)}<span><b>${esc(k.key === 'documents' ? t('Documents') : k.key === 'downloads' ? t('Downloads') : t('Desktop'))}</b><small>${esc(k.path)}</small></span></label>`).join('')}
        <div class="yfbtns"><button class="secondary press" type="button" data-yfadd>${esc(t('Another folder…'))}</button><span class="spacer"></span><button class="primary press" type="submit">${esc(t('Sort these'))}</button></div>
        <p class="hint">${svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', 'ico sm')} ${esc(t('Read on this PC only. Nothing leaves it.'))}</p></form>`;
    page.querySelector<HTMLFormElement>('[data-yffirst]')!.addEventListener('submit', async e => {
      e.preventDefault();
      const keys = [...new FormData(e.target as HTMLFormElement).getAll('k')].map(String);
      if (!keys.length) { toast(t('Tick a folder, or choose another one.')); return; }
      await F.addFolders(keys); await draw(page); void update(page, F.refreshIndex);
    });
    return;
  }
  const sortOpt = (v: SortBy, label: string) => `<option value="${v}"${sortBy === v ? ' selected' : ''}>${esc(label)}</option>`;
  page.innerHTML = `${head}<span class="yfcount"></span><span class="spacer"></span>
      <button class="secondary press yfbtn" data-yfup title="${esc(t('Read new and changed files, and sort them again'))}">${svg(ICONS.refresh, 'ico sm')}<span>${esc(t('Recheck'))}</span></button>
      <button class="secondary press yfbtn" data-yffold aria-expanded="false">${svg(ICONS.folder, 'ico sm')}<span>${esc(t('Folders'))}</span></button></div>
    <div class="yffolders" hidden>${folders.map(f => `<span class="fs-chip" title="${esc(plainPath(f))}">${esc(f.split(/[\\/]/).pop() || f)}<button class="iconbtn" data-yfrm="${esc(f)}" aria-label="${esc(t('Stop sorting {name}', { name: f.split(/[\\/]/).pop() || f }))}">×</button></span>`).join('')}<button class="secondary press" data-yfadd>${esc(t('Add folder'))}</button><label class="chk" title="${esc(t('Scanned PDFs have no words of their own: their first two pages are read from the picture, on this PC. Slower.'))}"><input type="checkbox" data-yfocr${F.ocrOn() ? ' checked' : ''}> ${esc(t('Read scanned pages'))}</label>${onLinux() ? '' : `<label class="chk" title="${esc(t('Files kept only in the cloud (OneDrive, Google Drive, Dropbox) are listed by name. On: each is downloaded once to read its words, one at a time, then freed up again. Not on battery or with less than 5 GB free, at most 25 MB a file and 2 GB a day.'))}"><input type="checkbox" data-yfcloud${F.cloudOn() ? ' checked' : ''}> ${esc(t('Read files kept in the cloud'))}</label>`}<label class="chk" title="${esc(t('PDFBrick looks for new or changed files in these folders by itself this often, slowly, while it is open. Recheck looks at once.'))}">${esc(t('Look for changes'))} <select data-yfevery><option value="3days"${F.recheckEvery() === '3days' ? ' selected' : ''}>${esc(t('Every 3 days'))}</option><option value="week"${F.recheckEvery() === 'week' ? ' selected' : ''}>${esc(t('Every week'))}</option></select></label></div>
    <p class="hint yfstatus" role="status" title="${esc(checkedAt(when))}">${esc(checkedText(when))}</p>
    <div class="yfbody">
      <nav class="yfside" aria-label="${esc(t('Categories'))}"><div class="yfcats" role="tablist" aria-orientation="vertical" aria-label="${esc(t('Categories'))}"></div></nav>
      <div class="yfmain">
        <div class="yfbar"><label class="rssearch">${svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', 'ico sm')}<input type="search" data-yfq value="${esc(q)}" placeholder="${esc(t('Search everything: invoices from ACME over $500'))}" aria-label="${esc(t('Search your files'))}"></label><button class="iconbtn press" data-yfsave aria-label="${esc(t('Save this search'))}" title="${esc(t('Save this search'))}" hidden>${svg('<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>')}</button>${hintBtn(t('Type what you want, as you would say it: "invoices from ACME over $500", "contracts due soon", "receipts in 2026", or words in the files. "Charge above $500" looks at every amount in a file, not only its total. Tags work too: cat:invoice from:ACME amount>500 after:2026-01-01.'), t('Search your files'))}
          <label class="yfsort"><span class="sr-hide">${esc(t('Sort'))}</span><select data-yfsort aria-label="${esc(t('Sort'))}">${sortOpt('new', t('Newest first'))}${sortOpt('old', t('Oldest first'))}${sortOpt('name', t('Name'))}${sortOpt('size', t('Biggest first'))}${sortOpt('amount', t('Highest amount'))}${sortOpt('due', t('By date due'))}</select></label>
          <button class="iconbtn press yfpanebtn" data-yfpane aria-pressed="${paneOn()}" aria-label="${esc(t('Preview pane'))}" title="${esc(t('Preview pane'))}">${svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/>')}</button></div>
        <div class="yfparsed" aria-live="polite"></div>
        <div class="yfsaved"></div>
        <section class="yfsoon" hidden></section>
        <div class="yfacts"></div>
        <div class="yfselbar" hidden></div>
        <div class="yfgrid" role="list"></div>
      </div>
      <aside class="yfpane" hidden aria-label="${esc(t('Preview pane'))}"></aside>
    </div>
    <section class="yfshelf" hidden aria-label="${esc(t('Shelf'))}"></section>`;
  page.querySelector('.yfbody')?.classList.toggle('pane', paneOn());
  await drawList(page);
}

/** What PDFBrick opens itself (the rest is shown in its folder). */
const OPENS = /\.(pdf|docx|pptx|xlsx|xlsm|csv|tsv|png|jpe?g|webp|hei[cf]|hif|epub|md|txt|json|html?|xhtml)$/i;
let shown: Filed[] = [];
/** Whether a search found more files than the ones shown, and which drawing of the list is the latest (a search that ends
 *  after a newer one began is dropped, or it would show files for words no longer typed). */
let moreFound = false, drawing = 0;
/** The control with the keyboard focus in the list or at its side, to be given it again once they are drawn anew: the same
 *  button of the same file (which may be at another place now), or the same category. */
function focusKept(page: HTMLElement): () => void {
  const had = document.activeElement as HTMLElement | null;
  const attr = had && page.contains(had) ? had.getAttributeNames().find(a => a.startsWith('data-yf')) : undefined;
  if (!had || !attr) return () => undefined;
  const tile = had.closest<HTMLElement>('[data-yftile]'), path = tile ? shown[Number(tile.dataset.yftile)]?.e.path : undefined, value = had.getAttribute(attr) ?? '', thumb = had.matches('.yfthumb') ? '.yfthumb' : ':not(.yfthumb)';
  return () => {
    if (had.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
    page.querySelector<HTMLElement>(tile ? `[data-yftile="${shown.findIndex(f => f.e.path === path)}"] [${attr}]${thumb}` : `[${attr}="${CSS.escape(value)}"]`)?.focus({ preventScroll: true });
  };
}
async function drawList(page: HTMLElement) {
  const mine = ++drawing, all = await sortedFiles();
  if (all.some(publisher) && elsewhere()) acrobat = await (await import('../app/protected')).acrobatHere();
  everyFile = all;
  const n = (id: string) => all.filter(f => inSel(f, id)).length;
  const customs = customCats(), stars = starred();
  const known = (id: string) => id === 'all' || id === 'dups' || !!COLL[id] || !!GROUPS[id] || !!TYPES[id] || CAT_IDS.includes(id as Cat) || customs.some(c => c.id === id);
  if (!known(cat) || (cat !== 'all' && !n(cat) && !cat.startsWith('u_'))) cat = 'all';
  const count = page.querySelector('.yfcount'); if (count) count.textContent = tn(all.length, '{n} file', '{n} files');
  const dropOk = (id: string) => CAT_IDS.includes(id as Cat) || id.startsWith('u_');
  const item = (id: string, k: number, opts: { star?: boolean; del?: boolean } = {}) => `<div class="yfrow"><button class="yfcat press" role="tab" data-yfcat="${esc(id)}"${dropOk(id) ? ` data-drop="${esc(id)}"` : ''} aria-selected="${cat === id}" tabindex="${cat === id ? 0 : -1}">${svg(selIcon(id), 'ico sm')}<span>${esc(selName(id))}</span><small>${k}</small></button>${opts.star !== false ? `<button class="iconbtn yfstar" data-yfstar="${esc(id)}" aria-pressed="${stars.includes(id)}" aria-label="${esc(stars.includes(id) ? t('Unstar {name}', { name: selName(id) }) : t('Star {name}: it shows first', { name: selName(id) }))}">${svg('<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>', 'ico sm')}</button>` : ''}${opts.del ? `<button class="iconbtn yfstar" data-yfdelcat="${esc(id)}" aria-label="${esc(t('Remove the category {name}', { name: selName(id) }))}">${svg('<path d="M6 6l12 12M18 6 6 18"/>', 'ico sm')}</button>` : ''}</div>`;
  const cats = page.querySelector('.yfcats'); if (!cats) return;
  const own = customs.map(c => c.id as string), builtIn = (CAT_IDS as string[]).filter(c => n(c)), groups = Object.keys(GROUPS).filter(g => n(g)), types = Object.keys(TYPES).filter(x => n(x));
  const pinned = stars.filter(id => known(id) && (id.startsWith('u_') || n(id))), colls = Object.keys(COLL).filter(c => n(c));
  const head = (label: string) => `<p class="yfsec" role="presentation">${esc(label)}</p>`;
  const refocus = focusKept(page);
  cats.innerHTML = item('all', all.length, { star: false }) + (all.some(f => f.dup) ? item('dups', n('dups'), { star: false }) : '')
    + (pinned.length ? head(t('Starred')) + pinned.map(id => item(id, n(id), { del: id.startsWith('u_') })).join('') : '')
    + (colls.some(id => !pinned.includes(id)) ? head(t('Collections')) + colls.filter(id => !pinned.includes(id)).map(id => item(id, n(id))).join('') : '')
    + head(t('Categories')) + [...groups, ...builtIn].filter(id => !pinned.includes(id)).map(id => item(id, n(id))).join('')
    + (own.some(id => !pinned.includes(id)) ? head(t('Your categories')) + own.filter(id => !pinned.includes(id)).map(id => item(id, n(id), { del: true })).join('') : '')
    + `<button class="yfnewcat press" data-yfnewcat>${svg('<path d="M12 5v14M5 12h14"/>', 'ico sm')}${esc(t('New category'))}</button>`
    + head(t('Kinds of file')) + types.filter(id => !pinned.includes(id)).map(id => item(id, n(id))).join('');
  const query = parseQuery(q), asked = !isEmpty(query);
  /* a search naming its own categories looks across them; else it looks in the category chosen */
  const pool = all.filter(f => query.cats.length || inSel(f, cat));
  const got = asked ? await searchFiles(pool, query) : { found: pool, more: false }, inside = query.cats.length || cat === 'all' ? undefined : selName(cat);
  if (mine !== drawing) return;
  shown = got.found; moreFound = got.more;
  drawParsed(page, query, asked);
  drawSaved(page);
  drawSoon(page, all, asked);
  const by: Record<SortBy, (a: Filed, b: Filed) => number> = {
    new: (a, b) => b.when - a.when, old: (a, b) => a.when - b.when, name: (a, b) => a.e.name.localeCompare(b.e.name, locale(), { numeric: true }),
    size: (a, b) => b.e.size - a.e.size, amount: (a, b) => (b.s.facts.amount ?? -1) - (a.s.facts.amount ?? -1), due: (a, b) => (a.s.facts.due ?? '9999').localeCompare(b.s.facts.due ?? '9999'),
  };
  if (cat === 'dups') shown.sort((a, b) => (a.dup ?? 0) - (b.dup ?? 0)); else shown.sort(by[sortBy]);
  page.querySelector('.yfacts')!.innerHTML = actions(cat as Cat, shown);
  const day = (ms: number) => new Date(ms).toLocaleDateString(locale(), { month: 'short', day: 'numeric', year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  const money = (f: Filed) => f.s.facts.amount === undefined ? '' : `${f.s.facts.currency && f.s.facts.currency.length > 1 ? `${f.s.facts.currency} ` : f.s.facts.currency ?? ''}${f.s.facts.amount.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const soon = (f: Filed) => { if (!f.s.facts.due) return ''; const d = localDay(f.s.facts.due), days = Math.round((d - Date.now()) / 864e5); return days < 0 ? `<span class="yfdue past">${esc(t('Ended {date}', { date: day(d) }))}</span>` : days <= 60 ? `<span class="yfdue">${esc(t('Due {date}', { date: day(d) }))}</span>` : ''; };
  const line = (f: Filed) => [f.s.facts.party, money(f), day(f.when)].filter(Boolean).join(' · ');
  const ext = (n: string) => (n.split('.').pop() ?? '').toUpperCase().slice(0, 5);
  const tile = (f: Filed, i: number) => `<div class="yftile${sel.has(f.e.path) ? ' on' : ''}" role="listitem" draggable="true" data-drag="${i}" data-yftile="${i}" title="${esc(t('Drag onto a category to move it there'))}">
      <label class="yfchk" title="${esc(t('Select'))}"><input type="checkbox" data-yfsel="${i}"${sel.has(f.e.path) ? ' checked' : ''} aria-label="${esc(t('Select {name}', { name: f.e.name }))}"></label>
      <button class="yfthumb press" data-yfprev="${i}" aria-label="${esc(t('Preview {name}', { name: f.e.name }))}"><span class="yfth" data-thumb="${i}">${svg(tileIcon(f))}<i>${esc(ext(f.e.name))}</i></span></button>
      <div class="yfmeta"><b title="${esc(plainPath(f.e.path))}">${esc(f.e.name)}</b><small>${esc(line(f))}</small>${aboutIt(f) ? `<small class="yfpgs">${esc(aboutIt(f))}</small>` : ''}${asked && query.words.length ? snippetOf(f, query) : ''}<span class="yfbadges">${markIcons(f)}${soon(f)}${f.dup && cat !== 'dups' ? `<span class="yfdue">${esc(t('Has a copy'))}</span>` : ''}</span></div>
      <div class="yftools">${publisher(f) && elsewhere() ? `<button class="secondary press yfo" data-yfout="${i}">${esc(outLabel())}</button>` : OPENS.test(f.e.name) && !publisher(f) ? `<button class="secondary press yfo" data-yfopen="${i}">${esc(t('Open'))}</button>` : `<button class="secondary press yfo yfshow" data-yfshow="${i}" aria-label="${esc(t('Show in folder'))}" title="${esc(t('PDFBrick does not open this kind of file: its folder opens, with the file chosen'))}">${svg(ICONS.folder, 'ico sm')}<span>${esc(t('Show in folder'))}</span></button>`}<span class="spacer"></span>
        <button class="iconbtn press" data-yfprev="${i}" aria-label="${esc(t('Preview {name}', { name: f.e.name }))}" title="${esc(t('Preview'))}">${svg(ICONS.eye)}</button>
        <button class="iconbtn press" data-yfdel="${i}" aria-label="${esc(t('Delete {name}', { name: f.e.name }))}" title="${esc(t('Delete'))}">${svg(ICONS.trash)}</button>
        <button class="iconbtn press" data-yfmore="${i}" aria-label="${esc(t('More for {name}', { name: f.e.name }))}" aria-haspopup="menu" title="${esc(t('More'))}">${svg(ICONS.more)}</button></div></div>`;
  const grid = page.querySelector<HTMLElement>('.yfgrid')!;
  /* a search says what it covered when some files could not be searched, or when it found nothing */
  let cover = page.querySelector<HTMLElement>('.yfcover');
  if (!cover) { cover = document.createElement('p'); cover.className = 'hint yfcover'; grid.before(cover); }
  cover.hidden = true;
  if (asked && !busy) {
    const C = await import('../search/coverage'), c = C.coverageOf(pool.map(f => f.e));
    if (mine !== drawing) return;
    const says = [moreFound ? t('Only the first {n} matches are listed. Search for something more exact to see the rest.', { n: shown.length.toLocaleString(locale()) }) : '', !shown.length || !C.complete(c) ? C.coverageLine(c, inside) : ''].filter(Boolean);
    if (says.length) { cover.textContent = says.join(' '); cover.hidden = false; }
  }
  /* the first files at once, more as the list is scrolled to its end (no limit: thousands of files stay quick, as a
     tile out of view is not laid out or painted: content-visibility in the styles) */
  let most = Math.min(shown.length, CHUNK);
  grid.innerHTML = shown.slice(0, most).map(tile).join('')
    + (!shown.length ? `<p class="hint yfnote">${esc(busy ? t('Reading the folders… files show here as they are sorted.') : asked ? t('Nothing matches.') : t('No files here yet.'))}</p>` : '');
  moreObs?.disconnect(); moreObs = null; page.querySelectorAll('.yfnext').forEach(x => x.remove());
  if (most < shown.length) {
    const end = document.createElement('div'); end.className = 'yfnext'; end.setAttribute('aria-hidden', 'true'); grid.after(end);
    moreObs = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting) || !grid.isConnected) return;
      const from = most; most = Math.min(shown.length, most + CHUNK);
      grid.insertAdjacentHTML('beforeend', shown.slice(from, most).map((f, k) => tile(f, from + k)).join(''));
      thumbnails(page, from);
      if (most >= shown.length) { moreObs?.disconnect(); moreObs = null; end.remove(); }
    }, { rootMargin: '600px' });
    moreObs.observe(end);
  }
  drawSel(page);
  drawShelf(page);
  /* (the pane keeps the file it shows; its tile is marked again) */
  if (paneFile) page.querySelector(`[data-yftile="${shown.findIndex(f => f.e.path === paneFile)}"]`)?.classList.add('seen');
  refocus();
  thumbnails(page);
}

/* ---------------------------------------------------------------- thumbnails and preview */
const thumbs = new Map<string, string>();
/* how many pages each PDF has, read when its thumbnail is drawn (the same opening of the file), shown on its tile */
/* (pages, reading time and size are kept with each file when it is read: shown as they are, never counted again here) */
const pagesText = (n: number | undefined) => (n ? tn(n, '{n} page', '{n} pages') : '');
/** How long a file takes to read, at about 230 words a minute. */
export const readTime = (words: number | undefined) => { if (!words) return ''; const m = Math.max(1, Math.round(words / 230)); return m < 60 ? tn(m, '{n} min read', '{n} min read') : tn(Math.round(m / 60), '{n} hour read', '{n} hours read'); };
/** A file's size, as Windows shows it. */
export const sizeText = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
/** A file's pages, reading time and size, in one line. */
const aboutIt = (f: Filed) => [pagesText(f.e.pages), readTime(f.e.words), sizeText(f.e.size)].filter(Boolean).join(' · ');
/** At most 400 thumbnails are kept; one let go frees its picture too. */
export function keepThumbs(list: Map<string, string> = thumbs, most = 400) {
  while (list.size > most) { const [k, url] = list.entries().next().value!; list.delete(k); if (url.startsWith('blob:')) URL.revokeObjectURL(url); }
}
let thumbing = 0;
const thumbQueue: (() => Promise<void>)[] = [];
const runThumbs = () => { while (thumbing < 2 && thumbQueue.length) { thumbing++; void thumbQueue.shift()!().finally(() => { thumbing--; runThumbs(); }); } };
/** The first page of each PDF and each picture on its tile, made when the tile comes into view (two at a time). */
/** Thumbnails drawn as their tiles come into view; `from`: only the tiles from that one on (more were added below). */
function thumbnails(page: HTMLElement, from = 0) {
  if (!from) thumbQueue.length = 0;
  const io = new IntersectionObserver(es => {
    for (const en of es) {
      if (!en.isIntersecting) continue;
      io.unobserve(en.target);
      const el = en.target as HTMLElement, f = shown[Number(el.dataset.thumb)];
      if (!f || !/\.(pdf|png|jpe?g|webp|hei[cf]|hif)$/i.test(f.e.name)) continue;
      const key = `${f.e.path}|${f.e.modified}`, done = thumbs.get(key);
      if (done) { el.innerHTML = `<img src="${done}" alt="">`; el.classList.add('pic'); continue; }
      thumbQueue.push(async () => {
        try {
          const got = await thumbOf(f);
          if (got) { thumbs.set(key, got.url); keepThumbs(); if (el.isConnected) { el.innerHTML = `<img src="${got.url}" alt="">`; el.classList.add('pic'); } }
        } catch { /* the icon stays */ }
      });
      runThumbs();
    }
  }, { root: null, rootMargin: '200px' });
  page.querySelectorAll<HTMLElement>('[data-thumb]').forEach(el => { if (Number(el.dataset.thumb) >= from) io.observe(el); });
}
/** A page of a file that is not open, as a picture (drawn by the kit, beside the pages you look at), and how many it has. */
async function pagePicture(bytes: Uint8Array, page: number, width: number): Promise<{ url: string; pages: number }> {
  const r = await kit.renderPage(bytes, page, width, { timeoutMs: 180_000 }); if (!r.ok) throw new Error(r.error.message);
  return { url: URL.createObjectURL(new Blob([r.png as BlobPart], { type: 'image/png' })), pages: r.pages ?? 1 };
}
async function thumbOf(f: Filed, /** for the preview, not a tile */ large = false): Promise<{ url: string } | null> {
  const { readIndexed } = await import('../search/folders');
  const bytes = await readIndexed(f.e.path);
  if (/\.(pdf|hei[cf]|hif)$/i.test(f.e.name)) return pagePicture(bytes, 1, /\.pdf$/i.test(f.e.name) ? 320 : large ? 1600 : 240);
  return { url: URL.createObjectURL(new Blob([bytes as BlobPart], { type: /\.png$/i.test(f.e.name) ? 'image/png' : /\.webp$/i.test(f.e.name) ? 'image/webp' : 'image/jpeg' })) };
}

/** A look at a file without opening it: the first six pages of a PDF, a picture, a web page as it shows, the first
 *  lines of code or text, a document's first pages of words. ← and → go to the files beside it. */
/** `quick`: opened with Space from a tile (Space closes it again and goes back to that tile). */
async function preview(page: HTMLElement, i: number, quick = false) {
  const f = shown[i]; if (!f) return;
  document.querySelector('.yfprevwrap')?.remove();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap yfprevwrap';
  wrap.innerHTML = `<div class="dialog yfprev" role="dialog" aria-modal="true" aria-label="${esc(t('Preview {name}', { name: f.e.name }))}">
    <div class="yfprevhead"><span class="yfth">${svg(tileIcon(f))}</span><div><h2>${esc(f.e.name)}</h2><small class="hint">${esc([catName(f.s.cat), pagesText(f.e.pages), readTime(f.e.words), sizeText(f.e.size), plainPath(f.e.path)].filter(Boolean).join(' · '))}</small></div><span class="spacer"></span>
      <button class="iconbtn press" data-pv="prev" aria-label="${esc(t('Previous file'))}"${i ? '' : ' disabled'}>${svg('<path d="M15 6l-6 6 6 6"/>', 'ico dirarrow')}</button><button class="iconbtn press" data-pv="next" aria-label="${esc(t('Next file'))}"${i < shown.length - 1 ? '' : ' disabled'}>${svg('<path d="m9 6 6 6-6 6"/>', 'ico dirarrow')}</button>
      <button class="iconbtn press" data-pv="del" aria-label="${esc(t('Delete'))}" title="${esc(t('Delete'))}">${svg(ICONS.trash)}</button>${publisher(f) && elsewhere() ? `<button class="primary press" data-pv="out">${esc(outLabel())}</button>` : OPENS.test(f.e.name) && !publisher(f) ? `<button class="primary press" data-pv="open">${esc(t('Open'))}</button>` : `<button class="primary press" data-pv="show">${esc(t('Show in folder'))}</button>`}<button class="iconbtn press" data-pv="x" aria-label="${esc(t('Close (Esc)'))}">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>
    <div class="yfprevbody" tabindex="0"><p class="hint" role="status">${esc(t('Loading the preview…'))}</p></div></div>`;
  document.body.append(wrap);
  /* its page pictures are let go with it (the tiles' thumbnails are kept) */
  const close = () => { const kept = new Set(thumbs.values()); wrap.querySelectorAll('img').forEach(im => { if (im.src.startsWith('blob:') && !kept.has(im.src)) URL.revokeObjectURL(im.src); }); wrap.remove(); };
  /* (once the page behind can take the focus again: app/layers.ts gives it back just after the window is gone) */
  const backToTile = () => setTimeout(() => page.querySelector<HTMLElement>(`[data-yftile="${i}"] .yfthumb`)?.focus());
  wrap.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); if (quick) backToTile(); }
    if (e.key === ' ' && !(e.target as HTMLElement).closest('button, input, a, select, textarea')) { e.preventDefault(); close(); backToTile(); return; }
    /* (the arrow that points to the next file, which is on the left where words run from right to left) */
    const rtl = document.documentElement.dir === 'rtl', to = e.key === (rtl ? 'ArrowLeft' : 'ArrowRight') ? i + 1 : e.key === (rtl ? 'ArrowRight' : 'ArrowLeft') ? i - 1 : -1;
    if (to >= 0 && to < shown.length) { e.preventDefault(); close(); void preview(page, to, quick); }
  });
  wrap.addEventListener('click', async e => {
    const el = e.target as HTMLElement, a = el.closest<HTMLElement>('[data-pv]')?.dataset.pv;
    if (el === wrap || a === 'x') close();
    else if (a === 'open') { close(); await (await import('../search/folders')).openIndexed(f.e.path); }
    else if (a === 'out') { close(); await openOut(f); }
    else if (a === 'show') { close(); await (await import('../app/native')).showInFolder(f.e.path); }
    else if (a === 'prev') { close(); await preview(page, i - 1); }
    else if (a === 'next') { close(); await preview(page, i + 1); }
    else if (a === 'del') { if (await remove(page, f)) close(); }
  });
  (quick ? wrap.querySelector<HTMLElement>('.yfprevbody') : wrap.querySelector<HTMLElement>('[data-pv="open"], [data-pv="out"], [data-pv="show"]'))?.focus();
  const body = wrap.querySelector<HTMLElement>('.yfprevbody')!;
  try { body.innerHTML = await previewHtml(f); }
  catch { body.innerHTML = `<p class="hint">${esc(t('This file could not be shown. Open it instead.'))}</p>`; }
}
async function previewHtml(f: Filed): Promise<string> {
  const name = f.e.name;
  if (publisher(f)) return `<p class="hint">${esc(t('{name} is protected by its publisher (DRM), and PDFBrick has no key to it. It opens in the program the publisher chose. The file is not damaged.', { name }))}</p>`;
  if (/\.(png|jpe?g|webp|hei[cf]|hif)$/i.test(name)) { const got = await thumbOf(f, true); return got ? `<img class="yfprevpic" src="${got.url}" alt="">` : ''; }
  const { readIndexed } = await import('../search/folders');
  if (/\.pdf$/i.test(name)) {
    const bytes = await readIndexed(f.e.path, { asked: true }), pics = [await pagePicture(bytes, 1, 720)], n = pics[0].pages;
    while (pics.length < Math.min(6, n)) pics.push(await pagePicture(bytes, pics.length + 1, 720));
    return `${marksOf(f) & NOCOPY ? `<p class="hint">${esc(nameOnly())}</p>` : ''}<div class="yfpages">${pics.map((p, k) => `<figure><img src="${p.url}" alt="${esc(t('Page {n}', { n: k + 1 }))}"><figcaption>${esc(t('Page {n}', { n: k + 1 }))}</figcaption></figure>`).join('')}</div>${n > 6 ? `<p class="hint">${esc(t('The first 6 of {n} pages. Open it to see them all.', { n }))}</p>` : ''}`;
  }
  if (/\.(html?|xhtml)$/i.test(name)) {
    /* its scripts, and frames that would call another server, are taken out first (web-preview.ts) */
    const { webPreview } = await import('./web-preview');
    const text = `<meta http-equiv="x-dns-prefetch-control" content="off">${webPreview(new TextDecoder().decode((await readIndexed(f.e.path, { asked: true })).subarray(0, 4_000_000)))}`;
    /* shown as the page looks, with nothing of it run (no scripts, no forms) */
    return `<iframe class="yfprevweb" sandbox="" referrerpolicy="no-referrer" title="${esc(name)}" srcdoc="${esc(text.slice(0, 2_000_000)).replace(/"/g, '&quot;')}"></iframe>`;
  }
  if (f.s.cat === 'code' || f.s.cat === 'notes' || /\.(txt|md|log|csv|tsv)$/i.test(name)) {
    const text = new TextDecoder().decode((await readIndexed(f.e.path, { asked: true })).subarray(0, 400_000)), lines = text.split(/\r?\n/);
    /* a Mermaid diagram in a Markdown file: its picture under its text */
    const pictures = /\.md$/i.test(name) && /^\s{0,3}(`{3,}|~{3,})\s*mermaid/im.test(text) ? await (await import('../draw/picture-ui')).mermaidBlocks(lines.slice(0, 300)) : null;
    return `<pre class="yfprevcode">${lines.slice(0, 300).map((l, k) => `<span class="ln">${k + 1}</span>${esc(l)}${pictures?.get(k) ?? ''}`).join('\n')}</pre>${lines.length > 300 ? `<p class="hint">${esc(t('The first 300 of {n} lines.', { n: lines.length.toLocaleString(locale()) }))}</p>` : ''}`;
  }
  /* Word, PowerPoint, Excel and the rest: the words of their first six pages, slides or parts, as the index read them */
  const parts: { where: string; text: string }[] = [];
  for (const u of await (await import('../search/folders')).wordsOfFile(f.e.path)) {
    const last = parts.at(-1);
    if (!last || last.text.length > 1800 || (u.page && parts.length && !last.where.startsWith('Paragraph') && last.where !== u.where)) { if (parts.length === 6) break; parts.push({ where: u.where, text: u.text }); }
    else last.text += `\n${u.text}`;
  }
  return parts.length ? `<div class="yfpages text">${parts.map(p => `<figure><div class="yfpaper">${esc(p.text.slice(0, 2400))}</div><figcaption>${esc(whereLabel(p.where))}</figcaption></figure>`).join('')}</div>` : `<p class="hint">${esc(t('No words to show. Open it instead.'))}</p>`;
}

/** Moves a file to the Recycle Bin (after asking); it can be put back from there. */
async function remove(page: HTMLElement, f: Filed): Promise<boolean> {
  const { ask } = await import('../app/form');
  if (!(await ask(onLinux() ? t('Move {name} to the Trash? You can put it back from there.', { name: f.e.name }) : t('Move {name} to the Recycle Bin? You can put it back from there.', { name: f.e.name }), (onLinux() ? t('Move to Trash') : t('Move to Recycle Bin')), { cancelFirst: true }))) return false;
  const F = await import('../search/folders');
  try { await F.trashIndexed(f.e.path); }
  catch (e) { toast(String((e as Error)?.message ?? e), 'bad'); return false; }
  toast(onLinux() ? t('{name} is in the Trash.', { name: f.e.name }) : t('{name} is in the Recycle Bin.', { name: f.e.name }), 'ok');
  await drawList(page);
  return true;
}

/* the ⋯ menu on a tile: Move to another category, Details */
/** Closes it; the focus, when it was in it, goes back to its ⋯ button (from there Escape, and a window opened from the
 *  menu as it closes, know where to go back to). */
function closeMenu(page: HTMLElement) {
  const m = page.querySelector('.yfmenu'); if (!m) return;
  const btn = m.contains(document.activeElement) ? m.parentElement?.querySelector<HTMLElement>('[data-yfmore]') : null;
  m.remove(); btn?.focus();
}
function menu(page: HTMLElement, btn: HTMLElement, i: number) {
  const had = page.querySelector('.yfmenu'); closeMenu(page); if (had?.parentElement === btn.parentElement) return;
  const m = document.createElement('div');
  m.className = 'yfmenu'; m.setAttribute('role', 'menu');
  m.innerHTML = `${elsewhere() && /\.pdf$/i.test(shown[i]?.e.name ?? '') ? `<button role="menuitem" class="press" data-yfwith="${i}">${svg('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>', 'ico sm')}${esc(t('Another app…'))}</button>` : ''}<button role="menuitem" class="press" data-yfmove="${i}">${svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M10 13h5M13 11l2 2-2 2"/>', 'ico sm')}${esc(t('Move to another category'))}</button><button role="menuitem" class="press" data-yfhist="${i}">${svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>', 'ico sm')}${esc(t('History and versions'))}</button><button role="menuitem" class="press" data-yfinfo="${i}">${svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>', 'ico sm')}${esc(t('Details, related files and versions'))}</button>`;
  btn.parentElement!.append(m);
  m.querySelector<HTMLElement>('button')!.focus();
}

/** Where a search's words were found in a file: a few words around the first. */
function snippetOf(f: Filed, query: Query): string {
  /* (the words the search read, folded as it compares them, so the place shown is where the word is) */
  const w = query.words[0], text = texts.get(`${f.e.path}|${f.e.modified}`);
  const u = text !== undefined && text.toLowerCase().includes(w) ? { text } : undefined;
  if (!u) return '';
  const at = u.text.toLowerCase().indexOf(w), a = Math.max(0, at - 30), b = Math.min(u.text.length, at + w.length + 40);
  return `<small class="yfsnip">${esc(`${a ? '…' : ''}${u.text.slice(a, at)}`)}<mark>${esc(u.text.slice(at, at + w.length))}</mark>${esc(`${u.text.slice(at + w.length, b)}${b < u.text.length ? '…' : ''}`)}</small>`;
}
/** What the search was read as (so a person sees why a file is or is not there). */
function drawParsed(page: HTMLElement, query: Query, asked: boolean) {
  const box = page.querySelector<HTMLElement>('.yfparsed'), save = page.querySelector<HTMLElement>('[data-yfsave]');
  if (save) save.hidden = !asked;
  if (!box) return;
  if (!asked) { box.innerHTML = ''; return; }
  const n = (v: number) => v.toLocaleString(locale(), { maximumFractionDigits: 2 });
  const parts = [...query.cats.map(c => catName(c)), query.from && t('From {who}', { who: query.from }), query.min !== undefined && t('Total {n} or more', { n: n(query.min) }), query.max !== undefined && t('Total {n} or less', { n: n(query.max) }), query.anyMin !== undefined && t('A charge over {n}', { n: n(query.anyMin) }),
    query.after && query.before && query.after.slice(0, 4) === query.before.slice(0, 4) && query.after.endsWith('01-01') && query.before.endsWith('12-31') ? query.after.slice(0, 4) : [query.after && t('From {date}', { date: query.after }), query.before && t('Until {date}', { date: query.before })].filter(Boolean).join(' · '),
    query.due === 'soon' ? t('Due soon') : query.due === 'past' ? t('Date passed') : query.due === 'any' ? t('Has a due date') : '', ...query.phrases.map(p => `“${p}”`), ...query.words].filter(Boolean) as string[];
  box.innerHTML = `<span class="hint">${esc(t('Looking for'))}</span>${parts.map(p => `<span class="yftag">${esc(p)}</span>`).join('')}`;
}
function drawSaved(page: HTMLElement) {
  const box = page.querySelector<HTMLElement>('.yfsaved'); if (!box) return;
  const l = savedSearches();
  box.innerHTML = l.length ? `${svg('<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>', 'ico sm')}${l.map((x, i) => `<span class="fs-chip"><button class="lnk" data-yfrun="${i}" title="${esc(x.q)}">${esc(x.name)}</button><button class="iconbtn" data-yfunsave="${i}" aria-label="${esc(t('Forget the search {name}', { name: x.name }))}">×</button></span>`).join('')}` : '';
}
/** Dates coming up (due, ending, expiring): the Vault's reminders, shown when nothing is searched. */
function drawSoon(page: HTMLElement, all: Filed[], asked: boolean) {
  const box = page.querySelector<HTMLElement>('.yfsoon'); if (!box) return;
  const list = asked ? [] : comingUp(all.map(f => Object.assign(f, { due: f.s.facts.due }))).slice(0, 5);
  box.hidden = !list.length;
  const day = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(locale(), { month: 'short', day: 'numeric' }); };
  box.innerHTML = list.length ? `<h3>${svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', 'ico sm')}${esc(t('Coming up'))}</h3>${list.map(f => `<button class="yfsoonrow press" data-yfpath="${esc(f.e.path)}"><span>${esc(f.e.name)}</span><span class="yfdue${f.s.facts.due! < today() ? ' past' : ''}">${esc(day(f.s.facts.due!))}</span></button>`).join('')}` : '';
}

/** Files related to one (vault.related): the files that mention one of its numbers are found through the word list,
 *  and only those are read to check. */
async function relatedOf(f: Filed, all: Filed[]): Promise<{ sameFrom: Doc[]; mentions: Doc[] }> {
  const F = await import('../search/folders');
  const me = { ...f.doc, text: fold((await F.wordsOfFile(f.e.path)).map(u => u.text).join(' ').slice(0, 200_000)) };
  const ids = idsOf(me), byPath = new Map(all.map(x => [x.e.path, x]));
  let pool: Filed[] = [];
  if (ids.length) {
    const groups = ids.map(id => terms(id)).filter(g => g.length);
    const have = new Set((await F.filesWith(groups.map(g => [g[0]]), 2000)).map(x => x.l.path));
    pool = [...have].filter(p => p !== f.e.path).map(p => byPath.get(p)).filter((x): x is Filed => !!x);
  }
  const got = await textsOf(pool.slice(0, 400));
  const docs = [me, ...all.filter(x => x !== f).map(x => ({ ...x.doc, text: got.get(x.e.path) ?? '' }))];
  const r = related(me, docs);
  const back = (d: Doc) => byPath.get(d.path)?.doc ?? d;
  return { sameFrom: r.sameFrom.map(back), mentions: r.mentions.map(back) };
}
/** A file's details: its facts, files related to it, and the versions the index has seen. */
async function details(f: Filed, all: Filed[], changed: () => Promise<void>) {
  const { openIndexed } = await import('../search/folders');
  const r = await relatedOf(f, all), byPath = new Map(all.map(x => [x.doc, x]));
  const fmt = (ms: number) => new Date(ms).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
  const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
  const fx = f.s.facts, row = (k: string, v?: string) => (v ? `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>` : '');
  const link = (d: Doc) => `<button class="lnk" data-yfpath="${esc(d.path)}">${esc(d.name)}</button>`;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog wide yfinfo" role="dialog" aria-modal="true" aria-label="${esc(f.e.name)}">
    <h2>${esc(f.e.name)}</h2><p class="hint yfpath">${esc(plainPath(f.e.path))}</p>
    <dl class="rsmeta">${row(t('Category'), catName(f.s.cat) + (f.s.manual ? ` · ${t('moved by hand')}` : ''))}<dt>${esc(t('From'))}</dt><dd class="yffrom"><span>${esc(fx.party ?? t('Not read'))}${f.s.fromFixed ? ` · ${esc(t('set by you'))}` : ''}</span><button class="iconbtn sm press" data-yffix title="${esc(t('Fix the sender'))}" aria-label="${esc(t('Fix the sender'))}">${svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>', 'ico sm')}</button></dd>${row(t('Amount'), fx.amount !== undefined ? `${fx.currency ?? ''}${fx.amount.toLocaleString(locale(), { minimumFractionDigits: 2 })}` : undefined)}${row(t('Date'), fx.date)}${row(t('Due'), fx.due)}${f.e.ocr ? row(t('Words'), t('Read from the scanned pages')) : ''}</dl>
    ${r.sameFrom.length ? `<h3>${esc(t('More from {who}', { who: fx.party ?? '' }))}</h3><p class="yflinks">${r.sameFrom.map(link).join('')}</p>` : ''}
    ${r.mentions.length ? `<h3>${esc(t('Files that mention it'))}</h3><p class="yflinks">${r.mentions.map(link).join('')}</p>` : ''}
    <h3>${esc(t('Versions'))}</h3><ol class="yfvers">${[...(f.e.seen ?? []), { modified: f.e.modified, size: f.e.size }].reverse().map((v, i) => `<li>${esc(fmt(v.modified))} · ${esc(size(v.size))}${i === 0 ? ` · ${esc(t('now'))}` : ''}</li>`).join('')}</ol>
    ${(f.e.seen?.length ?? 0) ? '' : `<p class="hint">${esc(t('Changes are listed here as the file changes. Open it and use Time Machine to see what changed.'))}</p>`}
    <div class="row"><span class="grow"></span><button class="secondary press" data-x>${esc(t('Close'))}</button><button class="primary press" data-open>${esc(t('Open'))}</button></div></div>`;
  document.body.append(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  wrap.addEventListener('click', async e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    if (el.closest('[data-open]')) { close(); await openIndexed(f.e.path); return; }
    if (el.closest('[data-yffix]')) { close(); if (await askFrom(f)) await changed(); return; }
    const p = el.closest<HTMLElement>('[data-yfpath]')?.dataset.yfpath; if (p) { close(); await openIndexed(p); }
  });
  void byPath;
  wrap.querySelector<HTMLElement>('[data-open]')?.focus();
}

/** Asks who a file is really from and keeps it; true when something changed. */
async function askFrom(f: Filed): Promise<boolean> {
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Who is {name} from?', { name: f.e.name }), [
    { k: 'text', id: 'who', label: t('Sender'), value: f.s.facts.party ?? '', raw: true },
    { k: 'note', text: t('Other files that name this sender, or were read the same wrong way, will use it too.') },
    ...(f.s.fromFixed ? [{ k: 'check' as const, id: 'undo', label: t('Go back to what PDFBrick read'), value: false, raw: true }] : []),
  ], t('Save'));
  if (!v) return false;
  if (v.undo === true) { await fixFrom(f, undefined); toast(t('PDFBrick reads the sender of {name} again.', { name: f.e.name }), 'ok'); return true; }
  const who = String(v.who ?? '').trim();
  if (who === (f.s.facts.party ?? '')) return false;
  await fixFrom(f, who);
  toast(who ? t('Saved. Files that name {who} will use it.', { who }) : t('Saved: {name} has no sender.', { name: f.e.name }), 'ok');
  return true;
}

/** The next things to do with a category's files: where Your files leads into the rest of PDFBrick. */
function actions(c: typeof cat, list: Filed[]): string {
  const b = (id: string, label: string, icon: string, title = '') => `<button class="secondary press" data-yfact="${id}"${title ? ` title="${esc(title)}"` : ''}>${svg(icon, 'ico sm')}${esc(label)}</button>`;
  const money = list.some(f => f.s.facts.amount !== undefined);
  const out: string[] = [];
  if ((c === 'invoice' || c === 'receipt' || c === 'statement' || c === 'all') && money) out.push(b('table', t('Totals table'), CAT_ICON.sheet, t('Who, when and how much for every file shown, with the total, as a spreadsheet')));
  if (c === 'paper' && list.some(f => /\.pdf$/i.test(f.e.name))) out.push(b('research', t('Add to Research'), CAT_ICON.paper, t('The newest 25 papers become sources in Research, with their details read')));
  return out.join('');
}

async function onClick(e: Event, page: HTMLElement, leave: () => void) {
  const el = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!el) return;
  const d = el.dataset, F = await import('../search/folders');
  if (d.back !== undefined) { leave(); return; }
  if (d.yfstar) { const l = starred(); if (l.length >= MOST_KEPT && !l.includes(d.yfstar)) { fullUp(MOST_KEPT); return; } keepStars(l.includes(d.yfstar) ? l.filter(x => x !== d.yfstar) : [...l, d.yfstar]); await drawList(page); page.querySelector<HTMLElement>(`[data-yfstar="${CSS.escape(d.yfstar)}"]`)?.focus(); return; }
  if (d.yfnewcat !== undefined) {
    if (customCats().length >= MOST_KEPT) { fullUp(MOST_KEPT); return; }
    const { askText } = await import('../app/form');
    const name = (await askText(t('Name the new category'), ''))?.trim().slice(0, 40); if (!name) return;
    const l = customCats();
    if (l.some(c => c.name.toLowerCase() === name.toLowerCase()) || CAT_IDS.some(c => catName(c).toLowerCase() === name.toLowerCase())) { toast(t('There is a category called {name} already.', { name })); return; }
    const id = `u_${Date.now().toString(36)}` as CatId;
    keepCustom([...l, { id, name }]); { const s = starred(); if (s.length < MOST_KEPT) keepStars([...s, id]); } cat = id;
    toast(t('{name} made. Drag files onto it, or use Move on a file.', { name }), 'ok');
    await drawList(page); return;
  }
  if (d.yfdelcat) {
    const { ask } = await import('../app/form'), name = selName(d.yfdelcat);
    if (!(await ask(t('Remove the category {name}? Its files go back to the categories PDFBrick chooses. No file is deleted.', { name }), t('Remove'), { cancelFirst: true }))) return;
    keepCustom(customCats().filter(c => c.id !== d.yfdelcat)); keepStars(starred().filter(x => x !== d.yfdelcat)); keepLearned(forgetCat(learned(), d.yfdelcat as CatId));
    if (cat === d.yfdelcat) cat = 'all';
    await drawList(page); return;
  }
  if (d.yfcat) { cat = d.yfcat as typeof cat; try { localStorage.setItem(SHOWN, cat); } catch { /* not kept */ } await drawList(page); page.querySelector<HTMLElement>(`[data-yfcat="${cat}"]`)?.focus(); return; }
  if (!el.closest('.yfmenu') && d.yfmore === undefined) closeMenu(page);
  if (d.yfout || d.yfwith) { closeMenu(page); const f = shown[Number(d.yfout ?? d.yfwith)]; if (f) await openOut(f, d.yfwith ? true : undefined); return; }
  if (d.yfopen) { const f = shown[Number(d.yfopen)]; if (f) await F.openIndexed(f.e.path); return; }
  if (d.yfprev) { await preview(page, Number(d.yfprev)); return; }
  if (d.yfshow) { const f = shown[Number(d.yfshow)]; if (f) await (await import('../app/native')).showInFolder(f.e.path); return; }
  if (d.yfdel) { const f = shown[Number(d.yfdel)]; if (f) await remove(page, f); return; }
  if (d.yfmore) { menu(page, el, Number(d.yfmore)); return; }
  if (d.yfmove) { closeMenu(page); await move(page, shown[Number(d.yfmove)]); return; }
  if (d.yfhist) { closeMenu(page); const f = shown[Number(d.yfhist)]; if (f) await (await import('./history')).showHistory(f, everyFile, p => void import('../search/folders').then(F => F.openIndexed(p))); return; }
  if (d.yfinfo) { closeMenu(page); const f = shown[Number(d.yfinfo)]; if (f) await details(f, await sortedFiles(), () => drawList(page)); return; }
  if (d.yfpath) { await F.openIndexed(d.yfpath); return; }
  if (d.yfsave !== undefined && q.trim()) { const { askText } = await import('../app/form'); const name = (await askText(t('Name this search'), q.trim().slice(0, 40)))?.trim(); if (name) { const l = savedSearches().filter(x => x.name !== name); if (l.length >= MOST_SAVED) { fullUp(MOST_SAVED); return; } keepSaved([...l, { name: name.slice(0, 40), q: q.trim() }]); drawSaved(page); } return; }
  if (d.yfrun) { const x = savedSearches()[Number(d.yfrun)]; if (x) { q = x.q; const i = page.querySelector<HTMLInputElement>('[data-yfq]'); if (i) i.value = q; await drawList(page); } return; }
  if (d.yfunsave) { keepSaved(savedSearches().filter((_, i) => i !== Number(d.yfunsave))); drawSaved(page); return; }
  if (d.yfup !== undefined) { await update(page, F.refreshIndex); return; }
  if (d.yffold !== undefined) { const box = page.querySelector<HTMLElement>('.yffolders')!; box.hidden = !box.hidden; el.setAttribute('aria-expanded', String(!box.hidden)); return; }
  if (d.yfadd !== undefined) { if ((await F.addFolders(['pick'])).length) { await draw(page); void update(page, F.refreshIndex); } return; }
  if (d.yfrm) { await F.removeFolder(d.yfrm); await draw(page); return; }
  if (d.yfact === 'table') { await totalsTable(shown, cat); return; }
  if (d.yfact === 'research') { await toResearch(shown); return; }
}

async function move(page: HTMLElement, f?: Filed) {
  if (!f) return;
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Move {name}', { name: f.e.name }), [{ k: 'select', id: 'to', label: t('Category'), value: f.s.cat, raw: true, options: [...customCats().map(c => [c.id, catName(c.id)] as [string, string]), ...CAT_IDS.map(c => [c, catName(c)] as [string, string])] }], t('Move'));
  if (!v || v.to === f.s.cat) return;
  await moveTo(f, v.to as CatId);
  toast(t('{name} is in {cat} now. Files like it will follow.', { name: f.e.name, cat: catName(v.to as CatId) }), 'ok');
  await drawList(page);
}

/** A time as that day here (YYYY-MM-DD). */
const localDate = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** The files with an amount, each copy counted once, at most `most`; `cut` when some were left out. */
export function totalsRows<F extends { s: Sorted; dup?: number }>(list: F[], most = 5000): { rows: F[]; cut: boolean } {
  const seen = new Set<number>();
  const all = list.filter(f => f.s.facts.amount !== undefined && (!f.dup || (!seen.has(f.dup) && seen.add(f.dup))));
  return { rows: all.slice(0, most), cut: all.length > most };
}
/** Who, when and how much for the files shown, with the total, opened in Sheets. */
async function totalsTable(list: Filed[], c: typeof cat) {
  /* (a file with a copy is counted once) */
  const { rows, cut } = totalsRows(list);
  if (!rows.length) { toast(t('No amounts found in these files.')); return; }
  /* (the total is of the rows in the table: said when some are left out) */
  if (cut) toast(t('Only the first {n} files with an amount are in the table.', { n: rows.length.toLocaleString(locale()) }));
  const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [[t('File'), t('From'), t('Date'), t('Amount'), t('Currency'), t('Due')].map(cell).join(',')];
  for (const f of rows) lines.push([csvSafe(f.e.name), csvSafe(f.s.facts.party ?? ''), f.s.facts.date ?? localDate(f.e.modified), String(f.s.facts.amount), f.s.facts.currency ?? '', f.s.facts.due ?? ''].map(cell).join(','));
  lines.push([t('Total'), '', '', `=SUM(D2:D${rows.length + 1})`, '', ''].map(cell).join(','));
  const name = `${c === 'all' || c === 'dups' ? t('Your files') : selName(c)}.csv`;
  const { newSpreadsheet } = await import('../office/newfile');
  await newSpreadsheet({ name, bytes: new TextEncoder().encode(lines.join('\r\n')) });
}

/** The newest papers (PDFs) added to Research as sources, their details read from the page. */
async function toResearch(list: Filed[]) {
  /* (the newest, whatever order they are shown in) */
  const pdfs = list.filter(f => /\.pdf$/i.test(f.e.name)).sort((a, b) => b.when - a.when).slice(0, 25);
  const { readPaths } = await import('../app/native'), { addPdf } = await import('../research/add');
  let added = 0, known = 0;
  for (const f of await readPaths(pdfs.map(x => x.e.path), 'look')) { try { const r = await addPdf({ name: f.name, bytes: f.bytes, path: f.path }); if (r.known) known++; else added++; } catch { /* counted below: a paper that cannot be read is left out */ } }
  const lost = pdfs.length - added - known;
  toast(t('{added}, {known}.', { added: tn(added, '{n} paper added to Research', '{n} papers added to Research'), known: tn(known, '{n} was there already', '{n} were there already') }) + (lost ? ` ${tn(lost, '{n} paper could not be added.', '{n} papers could not be added.')}` : ''), lost ? 'bad' : 'ok');
  const { openResearch } = await import('../workspaces/research'); openResearch();
}

/* ---------------------------------------------------------------- selection, preview pane, Shelf, rename */
/** Tiles drawn at once, and added each time the list is scrolled to its end. */
const CHUNK = 150;
let moreObs: IntersectionObserver | null = null;
/** The files picked (by path: a pick stays while the list is sorted or searched again). */
const sel = new Set<string>();
let lastPick = -1;
/** Every file, as last drawn (to find picked and shelved files by their path). */
let everyFile: Filed[] = [];
let pathMap: { of: Filed[]; map: Map<string, Filed> } | null = null;
const byPath = () => { if (pathMap?.of !== everyFile) pathMap = { of: everyFile, map: new Map(everyFile.map(f => [f.e.path, f])) }; return pathMap.map; };
const PANE = 'pdfbrick.files.pane', SHELF_OPEN = 'pdfbrick.files.shelfOpen';
const paneOn = () => { try { return localStorage.getItem(PANE) === '1'; } catch { return false; } };
/** The file the pane shows (by path); the pane needs a wide window. */
let paneFile = '';
const wide = () => matchMedia('(min-width: 1100px)').matches;

/** Small icons for what a PDF has: always shown (not on hover), each with its words for screen readers. */
function markIcons(f: Filed): string {
  const m = marksOf(f), out: string[] = [];
  const one = (icon: string, label: string) => out.push(`<span class="yfmark" role="img" aria-label="${esc(label)}" title="${esc(label)}">${svg(icon, 'ico sm')}</span>`);
  if (m & LOCKED) one(MARK_ICON.locked, m & DRM ? t('Protected by its publisher') : m & NOCOPY ? nameOnly() : t('Locked with a password'));
  if (m & SIGNED) one(MARK_ICON.signed, t('Digitally signed'));
  if (m & FORM) one(MARK_ICON.form, t('Has form fields'));
  if (m & ATTACHED) one(MARK_ICON.attached, t('Has attached files'));
  if (needsOcr(f)) one(MARK_ICON.scan, t('Scanned: no text to search yet'));
  return out.join('');
}

/** Picks or unpicks the file at `i`; with `range`, every file from the last one picked to this one. */
function pick(page: HTMLElement, i: number, on: boolean, range = false) {
  const from = range && lastPick >= 0 ? Math.min(lastPick, i) : i, to = range && lastPick >= 0 ? Math.max(lastPick, i) : i;
  for (let k = from; k <= to; k++) { const f = shown[k]; if (!f) continue; if (on) sel.add(f.e.path); else sel.delete(f.e.path); page.querySelector(`[data-yftile="${k}"]`)?.classList.toggle('on', on); const c = page.querySelector<HTMLInputElement>(`[data-yfsel="${k}"]`); if (c) c.checked = on; }
  lastPick = i;
  drawSel(page);
}

function drawSel(page: HTMLElement) {
  const bar = page.querySelector<HTMLElement>('.yfselbar'); if (!bar) return;
  const have = byPath();
  for (const p of sel) if (everyFile.length && !have.has(p)) sel.delete(p);
  bar.hidden = !sel.size;
  if (!sel.size) { bar.innerHTML = ''; return; }
  const b = (id: string, label: string, icon: string) => `<button class="secondary press" data-yfsa="${id}">${svg(icon, 'ico sm')}<span>${esc(label)}</span></button>`;
  bar.innerHTML = `<b>${esc(tn(sel.size, '{n} picked', '{n} picked'))}</b>`
    + (shown.some(f => !sel.has(f.e.path)) ? `<button class="lnk" data-yfsa="all">${esc(moreFound ? t('Pick the {n} shown', { n: shown.length.toLocaleString(locale()) }) : t('Pick all {n}', { n: shown.length.toLocaleString(locale()) }))}</button>` : '')
    + '<span class="spacer"></span>'
    + b('shelf', t('Add to Shelf'), SHELF_ICON)
    + b('rename', t('Rename…'), '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>')
    + b('bin', (onLinux() ? t('Trash') : t('Recycle Bin')), ICONS.trash)
    + `<button class="iconbtn press" data-yfsa="none" aria-label="${esc(t('Unpick all'))}" title="${esc(t('Unpick all'))}">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button>`;
}

const SHELF_ICON = '<path d="M3 7h18M5 7v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V7M9 11h6"/><path d="M7 7V4h10v3"/>';

function drawShelf(page: HTMLElement) {
  const box = page.querySelector<HTMLElement>('.yfshelf'); if (!box) return;
  const l = shelf(); box.hidden = !l.length;
  if (!l.length) { box.innerHTML = ''; return; }
  const have = byPath(), files = l.map(p => have.get(p)).filter((f): f is Filed => !!f), gone = l.length - files.length;
  const pdfs = files.filter(f => /\.pdf$/i.test(f.e.name)).length;
  let open = true; try { open = localStorage.getItem(SHELF_OPEN) !== '0'; } catch { /* open */ }
  const a = (id: string, label: string, icon: string, ok = true, why = '') => `<button class="secondary press" data-yfsh="${id}"${ok ? '' : ` disabled title="${esc(why)}"`}>${svg(icon, 'ico sm')}<span>${esc(label)}</span></button>`;
  box.innerHTML = `<div class="yfshhead"><button class="lnk yfshfold" data-yfsh="fold" aria-expanded="${open}">${svg(SHELF_ICON, 'ico sm')}<b>${esc(t('Shelf'))}</b><small>${files.length}</small>${svg(open ? '<path d="m6 9 6 6 6-6"/>' : '<path d="m6 15 6-6 6 6"/>', 'ico sm')}</button>
      <span class="spacer"></span>
      ${a('open', t('Open'), '<path d="M14 3h7v7M21 3l-9 9M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/>', files.length > 0)}
      ${a('merge', t('Merge'), '<path d="M8 3v6a4 4 0 0 0 4 4h0a4 4 0 0 1 4 4v4M16 3v6a4 4 0 0 1-4 4"/>', pdfs >= 2, t('Needs 2 PDFs or more'))}
      ${a('compare', t('Compare'), '<rect x="3" y="4" width="8" height="16" rx="1.5"/><rect x="13" y="4" width="8" height="16" rx="1.5"/>', pdfs === 2, t('Needs exactly 2 PDFs'))}
      ${a('totals', t('Totals table'), CAT_ICON.sheet, files.some(f => f.s.facts.amount !== undefined), t('No amounts found in these files.'))}
      ${a('flow', t('Workflow'), '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><path d="M10 6.5h4a3 3 0 0 1 3 3V14"/>', files.length > 0)}
      ${a('notes', t('To a notebook'), '<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6z"/><path d="M6 3v18M10 8h5M10 12h5"/>', files.length > 0)}
      ${a('zip', t('Save as .zip'), '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M11 4v2M11 8v2M11 12v2"/>', files.length > 0)}
      <button class="iconbtn press" data-yfsh="clear" aria-label="${esc(t('Empty the Shelf'))}" title="${esc(t('Empty the Shelf'))}">${svg(ICONS.trash)}</button></div>
    <div class="yfshlist"${open ? '' : ' hidden'}>${files.map(f => `<span class="fs-chip" title="${esc(plainPath(f.e.path))}">${svg(tileIcon(f), 'ico sm')}<span>${esc(f.e.name)}</span><button class="iconbtn" data-yfshx="${esc(f.e.path)}" aria-label="${esc(t('Take {name} off the Shelf', { name: f.e.name }))}">${svg('<path d="M6 6l12 12M18 6 6 18"/>', 'ico sm')}</button></span>`).join('')}${gone ? `<span class="hint">${esc(tn(gone, '{n} is gone from its folder', '{n} are gone from their folders'))}</span>` : ''}</div>`;
}

/** The preview pane: the file at `i` shown beside the list (a wide window), else the preview window. */
async function showInPane(page: HTMLElement, i: number) {
  const f = shown[i], pane = page.querySelector<HTMLElement>('.yfpane');
  if (!f || !pane) return;
  if (!wide()) { await preview(page, i); return; }
  paneFile = f.e.path; pane.hidden = false;
  page.querySelectorAll('.yftile.seen').forEach(x => x.classList.remove('seen'));
  page.querySelector(`[data-yftile="${i}"]`)?.classList.add('seen');
  pane.innerHTML = `<div class="yfpanehead"><div><b>${esc(f.e.name)}</b><small class="hint">${esc([catName(f.s.cat), aboutIt(f)].filter(Boolean).join(' · '))}</small></div>
    ${publisher(f) && elsewhere() ? `<button class="primary press" data-yfout="${i}">${esc(outLabel())}</button>` : OPENS.test(f.e.name) && !publisher(f) ? `<button class="primary press" data-yfopen="${i}">${esc(t('Open'))}</button>` : ''}
    <button class="iconbtn press" data-yfpanex aria-label="${esc(t('Close the preview'))}">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>
    <div class="yfpanebody"><p class="hint" role="status">${esc(t('Loading the preview…'))}</p></div>`;
  const body = pane.querySelector<HTMLElement>('.yfpanebody')!;
  try { const html = await previewHtml(f); if (paneFile === f.e.path) body.innerHTML = html; }
  catch { if (paneFile === f.e.path) body.innerHTML = `<p class="hint">${esc(t('This file could not be shown. Open it instead.'))}</p>`; }
}
function closePane(page: HTMLElement) {
  paneFile = '';
  const pane = page.querySelector<HTMLElement>('.yfpane'); if (pane) { pane.hidden = true; pane.innerHTML = ''; }
  page.querySelectorAll('.yftile.seen').forEach(x => x.classList.remove('seen'));
}

/** Clicks for picking files, the pane and the Shelf (the rest: onClick). True when handled. */
async function onPickClick(e: MouseEvent, page: HTMLElement): Promise<boolean> {
  const el = e.target as HTMLElement;
  const box = el.closest<HTMLInputElement>('input[data-yfsel]');
  if (box) { pick(page, Number(box.dataset.yfsel), box.checked, e.shiftKey); return true; }
  /* Ctrl or Shift on a tile picks it, as in File Explorer (its buttons still do their own thing) */
  const tile = el.closest<HTMLElement>('[data-yftile]');
  if (tile && (e.ctrlKey || e.metaKey || e.shiftKey) && !el.closest('button, a, input')) {
    e.preventDefault(); const i = Number(tile.dataset.yftile); pick(page, i, e.shiftKey ? true : !sel.has(shown[i]?.e.path ?? ''), e.shiftKey); return true;
  }
  const btn = el.closest<HTMLElement>('button'); if (!btn) return false;
  const d = btn.dataset;
  if (d.yfprev && paneOn() && wide() && !btn.closest('.yfprev')) { await showInPane(page, Number(d.yfprev)); return true; }
  if (d.yfpane !== undefined) {
    const on = !paneOn(); try { localStorage.setItem(PANE, on ? '1' : '0'); } catch { /* not kept */ }
    btn.setAttribute('aria-pressed', String(on)); page.querySelector('.yfbody')?.classList.toggle('pane', on);
    if (!on) closePane(page); else toast(wide() ? t('Pick a file to see it here.') : t('The preview pane needs a wider window.'));
    return true;
  }
  if (d.yfpanex !== undefined) { closePane(page); return true; }
  if (d.yfsa) { await selAction(page, d.yfsa); return true; }
  if (d.yfsh) { await shelfAction(page, d.yfsh); return true; }
  if (d.yfshx) { unshelve([d.yfshx]); drawShelf(page); return true; }
  return false;
}

/** Arrow keys move between tiles; Space shows the file (Space again, or Escape, goes back). */
function onTileKey(e: KeyboardEvent, page: HTMLElement): boolean {
  const th = (e.target as HTMLElement).closest<HTMLElement>('.yfthumb'); if (!th) return false;
  const i = Number(th.dataset.yfprev);
  if (e.key === ' ') { e.preventDefault(); if (paneOn() && wide()) void showInPane(page, i); else void preview(page, i, true); return true; }
  if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)) return false;
  const tiles = [...page.querySelectorAll<HTMLElement>('.yfgrid .yfthumb')];
  const at = tiles.indexOf(th), top = th.getBoundingClientRect().top;
  const cols = Math.max(1, tiles.filter(x => Math.abs(x.getBoundingClientRect().top - top) < 4).length);
  const rtl = document.documentElement.dir === 'rtl';
  const step = e.key === 'ArrowDown' ? cols : e.key === 'ArrowUp' ? -cols : (e.key === 'ArrowRight') !== rtl ? 1 : -1;
  const next = tiles[at + step];
  if (next) { e.preventDefault(); next.focus(); next.scrollIntoView({ block: 'nearest' }); if (paneOn() && wide() && paneFile) void showInPane(page, Number(next.dataset.yfprev)); }
  return true;
}

const picked = () => { const have = byPath(); return [...sel].map(p => have.get(p)).filter((f): f is Filed => !!f); };

async function selAction(page: HTMLElement, what: string) {
  if (what === 'all') { for (const f of shown) sel.add(f.e.path); await drawList(page); return; }
  if (what === 'none') { sel.clear(); lastPick = -1; await drawList(page); return; }
  const list = picked(); if (!list.length) return;
  if (what === 'shelf') {
    const r = shelve(list.map(f => f.e.path));
    toast(r.full ? t('The Shelf holds 200 files: the rest were left.') : tn(r.added, '{n} file is on the Shelf.', '{n} files are on the Shelf.'), 'ok');
    sel.clear(); await drawList(page); return;
  }
  if (what === 'rename') { if (busy) { toast(t('Wait until the files are read, then rename them.')); return; } await renameFiles(page, list); return; }
  if (what === 'bin') {
    const { ask } = await import('../app/form');
    if (!(await ask(onLinux() ? tn(list.length, 'Move {n} file to the Trash? You can put it back from there.', 'Move {n} files to the Trash? You can put them back from there.') : tn(list.length, 'Move {n} file to the Recycle Bin? You can put it back from there.', 'Move {n} files to the Recycle Bin? You can put them back from there.'), (onLinux() ? t('Move to Trash') : t('Move to Recycle Bin')), { cancelFirst: true }))) return;
    const F = await import('../search/folders');
    let done = 0; const failed: string[] = [];
    for (const f of list) { try { await F.trashIndexed(f.e.path); sel.delete(f.e.path); unshelve([f.e.path]); done++; } catch (e) { failed.push(`${f.e.name}: ${String((e as Error)?.message ?? e)}`); } }
    if (done) toast(onLinux() ? tn(done, '{n} file is in the Trash.', '{n} files are in the Trash.') : tn(done, '{n} file is in the Recycle Bin.', '{n} files are in the Recycle Bin.'), 'ok');
    if (failed.length) toast(failed.slice(0, 3).join('\n'), 'bad');
    await drawList(page);
  }
}

/** The Shelf's files, read from disk (the ones gone from their folders are left out, and said). */
async function shelfFiles(only?: (f: Filed) => boolean): Promise<{ files: Filed[]; read: { name: string; bytes: Uint8Array; path: string }[] } | null> {
  const have = byPath(), files = shelf().map(p => have.get(p)).filter((f): f is Filed => !!f && (!only || only(f)));
  const total = files.reduce((n, f) => n + f.e.size, 0);
  if (total > 300 * 1024 * 1024) { toast(t('The Shelf has more than 300 MB in it: take some files off first.'), 'bad'); return null; }
  /* (read the way the index reads them: only inside the folders added; a file kept in the cloud is fetched, as asked for) */
  const F = await import('../search/folders'), read: { name: string; bytes: Uint8Array; path: string }[] = [];
  for (const f of files) { try { read.push({ name: f.e.name, bytes: await F.readIndexed(f.e.path, { asked: true }), path: f.e.path }); } catch { /* said below */ } }
  if (read.length < files.length) toast(tn(files.length - read.length, '{n} file could not be read.', '{n} files could not be read.'), 'bad');
  return { files, read };
}

async function shelfAction(page: HTMLElement, what: string) {
  if (what === 'fold') { let open = true; try { open = localStorage.getItem(SHELF_OPEN) !== '0'; localStorage.setItem(SHELF_OPEN, open ? '0' : '1'); } catch { /* not kept */ } drawShelf(page); return; }
  if (what === 'clear') {
    const was = shelf(); clearShelf(); drawShelf(page);
    toast(t('The Shelf is empty.'), 'ok', { label: t('Undo'), run: () => { shelve(was); drawShelf(page); } });
    return;
  }
  const isPdf = (f: Filed) => /\.pdf$/i.test(f.e.name);
  if (what === 'open') {
    const have = byPath(), list = shelf().map(p => have.get(p)).filter((f): f is Filed => !!f && OPENS.test(f.e.name)).slice(0, 10);
    if (!list.length) { toast(t('PDFBrick does not open these kinds of file.')); return; }
    const F = await import('../search/folders'); for (const f of list) await F.openIndexed(f.e.path); return;
  }
  if (what === 'notes') {
    const have = byPath(), list = shelf().map(p => have.get(p)).filter((f): f is Filed => !!f).map(f => ({ path: f.e.path, name: f.e.name, size: f.e.size, modified: f.e.modified }));
    await (await import('../notes/notebook')).openNotesWithLinks(list);
    return;
  }
  if (what === 'totals') { const have = byPath(); await totalsTable(shelf().map(p => have.get(p)).filter((f): f is Filed => !!f), 'all'); return; }
  if (what === 'merge' || what === 'compare') {
    const got = await shelfFiles(isPdf); if (!got || got.read.length < 2) return;
    const { openFiles, runTool } = await import('../app/actions'), { controller } = await import('../app/state');
    if (what === 'compare') { await openFiles(got.read.slice(0, 2).map(r => ({ name: r.name, bytes: r.bytes }))); await runTool('compare'); return; }
    const [first, ...rest] = got.read, { merge } = await import('../core/ops');
    const [id] = await openFiles([{ name: t('Merged.pdf'), bytes: first.bytes }]);
    if (!id) return;
    const op = merge(rest.map(r => ({ name: r.name, bytes: r.bytes }))); await controller.apply(id, op); if (op.left.length) toast(op.left.join(' '));
    controller.get(id).savedRevisionId = null;
    return;
  }
  if (what === 'flow') {
    const got = await shelfFiles(); if (!got?.read.length) return;
    const { openStudioWith } = await import('../workflow/studio');
    openStudioWith({ name: t('Shelf'), steps: [], asked: '', files: got.read.map(r => ({ name: r.name, bytes: r.bytes })), run: false });
    return;
  }
  if (what === 'zip') {
    const got = await shelfFiles(); if (!got?.read.length) return;
    const { zipSync } = await import('fflate'), used = new Set<string>(), entries: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
    for (const r of got.read) {
      let name = r.name, k = 2; const dot = name.lastIndexOf('.');
      while (used.has(name.toLowerCase())) name = dot > 0 ? `${r.name.slice(0, dot)} (${k++})${r.name.slice(dot)}` : `${r.name} (${k++})`;
      /* (PDFs, pictures and Office files are packed already: stored as they are, which is quick and no bigger) */
      used.add(name.toLowerCase()); entries[name] = [r.bytes, { level: /\.(pdf|png|jpe?g|webp|gif|docx|xlsx|xlsm|pptx|zip|epub|mp4|mp3)$/i.test(name) ? 0 : 6 }];
    }
    const { saveAsPath } = await import('../app/native');
    const at = await saveAsPath(`${t('Shelf')}.zip`, zipSync(entries), undefined, 'zip');
    if (at) toast(t('Saved {name}.', { name: at.split(/[\\/]/).pop() ?? at }), 'ok');
  }
}

/* ---------------------------------------------------------------- rename */
/** Renames the picked files: a name suggested from what was read in each (date, from whom, kind, amount), each one
 *  shown first and changeable; nothing is renamed until Rename is pressed, and Undo puts the old names back. */
async function renameFiles(page: HTMLElement, list: Filed[]) {
  const { pathOf } = await import('../app/actions'), { controller } = await import('../app/state');
  /* (paths compared as people write them: the index keeps Windows' long-path start, an open file may not) */
  const open = new Set(controller.list().map(d => pathOf(d.id)).filter((p): p is string => !!p).map(p => pathCase(plainPath(p))));
  const folderOf = (p: string) => p.slice(0, Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/')) + 1);
  const extOf = (n: string) => { const d = n.lastIndexOf('.'); return d > 0 ? n.slice(d) : ''; };
  const rows = list.slice(0, 500).map(f => {
    const made = suggestName({ name: f.e.name, date: f.s.facts.date, from: f.s.facts.party, kind: f.s.cat.startsWith('u_') || f.s.cat === 'other' ? undefined : catName(f.s.cat), amount: f.s.facts.amount });
    const isOpen = open.has(pathCase(plainPath(f.e.path)));
    return { f, name: made ?? f.e.name, on: !!made && !isOpen, busy: isOpen };
  });
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<form class="dialog yfren" role="dialog" aria-modal="true" aria-label="${esc(t('Rename files'))}">
    <h2>${esc(t('Rename files'))}</h2>
    <p class="hint">${esc(t('Names made from what was read in each file. Change any of them; unknown parts are left out.'))}</p>
    <div class="yfrenrows">${rows.map((r, k) => `<div class="yfrenrow"><input type="checkbox" data-k="${k}"${r.on ? ' checked' : ''}${r.busy ? ' disabled' : ''} aria-label="${esc(t('Rename {name}', { name: r.f.e.name }))}">
      <span class="yfrenold" title="${esc(plainPath(r.f.e.path))}">${esc(r.f.e.name)}</span>${svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 'ico sm dirarrow')}
      <input type="text" dir="auto" data-n="${k}" value="${esc(r.name)}" spellcheck="false" aria-label="${esc(t('New name for {name}', { name: r.f.e.name }))}"${r.busy ? ' disabled' : ''}>
      <small class="yfrenwhy" data-w="${k}">${r.busy ? esc(t('Open in PDFBrick: close it first')) : ''}</small></div>`).join('')}</div>
    ${list.length > 500 ? `<p class="hint">${esc(t('The first 500 are shown.'))}</p>` : ''}
    <div class="dialog-actions"><button type="button" class="secondary press" data-x>${esc(t('Cancel'))}</button><button type="submit" class="primary press" data-go></button></div></form>`;
  document.body.append(wrap);
  const form = wrap.querySelector<HTMLFormElement>('form')!, go = wrap.querySelector<HTMLButtonElement>('[data-go]')!;
  const WHY: Record<string, string> = { length: t('1 to 200 letters'), letters: onLinux() ? t('No / or \\ in a name') : t('No signs like < > : " / \\ ? *'), dots: onLinux() ? t('No dot at the start') : t('No dot at the start or end'), reserved: t('Windows keeps this name'), ending: t('Keep the ending') };
  /* the names already in each folder, made once (not at every key pressed) */
  const there = new Set(everyFile.map(f => pathCase(f.e.path)));
  const check = () => {
    const taken = new Set(there);
    let n = 0, bad = 0;
    rows.forEach((r, k) => {
      const box = wrap.querySelector<HTMLInputElement>(`[data-k="${k}"]`)!, input = wrap.querySelector<HTMLInputElement>(`[data-n="${k}"]`)!, why = wrap.querySelector<HTMLElement>(`[data-w="${k}"]`)!;
      if (r.busy) return;
      r.name = input.value.trim(); r.on = box.checked;
      const target = pathCase(folderOf(r.f.e.path) + r.name), same = target === pathCase(r.f.e.path);
      let w = nameProblem(r.name, extOf(r.f.e.name)) ? WHY[nameProblem(r.name, extOf(r.f.e.name))!] : '';
      if (!w && r.on && !same) { if (taken.has(target)) w = t('A file has this name there'); else taken.add(target); }
      why.textContent = r.on ? w : ''; input.setAttribute('aria-invalid', String(!!(r.on && w)));
      if (r.on && w) bad++; else if (r.on && !same) n++;
    });
    go.textContent = tn(n, 'Rename {n} file', 'Rename {n} files'); go.disabled = !n || bad > 0;
  };
  check();
  /* a name typed is a name wanted: its row is ticked, and no longer when the old name is back */
  form.addEventListener('input', e => {
    const k = (e.target as HTMLElement).dataset.n;
    if (k !== undefined) wrap.querySelector<HTMLInputElement>(`[data-k="${k}"]`)!.checked = (e.target as HTMLInputElement).value.trim() !== rows[Number(k)].f.e.name;
    check();
  });
  form.addEventListener('change', check);
  const close = () => wrap.remove();
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  wrap.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-x]') || e.target === wrap) close(); });
  wrap.querySelector<HTMLInputElement>('[data-n]:not([disabled])')?.focus();
  form.addEventListener('submit', async e => {
    e.preventDefault(); check(); if (go.disabled) return;
    go.disabled = true;
    const todo = rows.filter(r => r.on && !r.busy && pathCase(folderOf(r.f.e.path) + r.name) !== pathCase(r.f.e.path));
    const done = await renameAll(todo.map(r => ({ from: r.f.e.path, name: r.name })));
    close();
    const back = done.ok.map(x => ({ from: x.to, name: x.from.split(/[\\/]/).pop()! }));
    if (done.ok.length) toast(tn(done.ok.length, '{n} file renamed.', '{n} files renamed.'), 'ok', { label: t('Undo'), run: () => void renameAll(back).then(r => { if (r.ok.length) toast(tn(r.ok.length, '{n} name put back.', '{n} names put back.'), 'ok'); return drawList(page); }) });
    if (done.failed.length) toast(done.failed.slice(0, 3).join('\n'), 'bad');
    await drawList(page);
  });
}

/** Renames files one after another; what was learned of each (its category chosen by hand, a pick, the Shelf) follows
 *  it to its new name, as Recent, its pinned tab and its place in the reading library do. */
async function renameAll(todo: { from: string; name: string }[]): Promise<{ ok: { from: string; to: string }[]; failed: string[] }> {
  const F = await import('../search/folders'), ok: { from: string; to: string }[] = [], failed: string[] = [];
  for (const x of todo) {
    try {
      const to = await F.renameIndexed(x.from, x.name);
      ok.push({ from: x.from, to });
      const l = learned(); if (x.from in l.moved || x.from in (l.from ?? {})) keepLearned(renameLearned(l, x.from, to));
      if (sel.delete(x.from)) sel.add(to);
      reshelve(x.from, to);
      (await import('./lineage')).relinkPath(x.from, to);
      await (await import('../app/native')).fileRenamed(x.from, to);
      if (paneFile === x.from) paneFile = to;
    } catch (e) { failed.push(`${x.from.split(/[\\/]/).pop()}: ${String((e as Error)?.message ?? e)}`); }
  }
  return { ok, failed };
}
