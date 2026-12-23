/* Document lineage: the versions of one document (the contract, the revised contract, the signed contract), oldest to
   newest by their own dates, the other documents from the same sender beside them (the salary letter, the tax slips),
   and what changed from one version to the next: the lines that changed, with the numbers that moved (a salary, a
   date, a rate) shown on their own. No AI: names, senders, shared text and a line-by-line comparison.
   Links a person makes or breaks by hand ("this is a version", "this is not") are kept on this computer. */
import { myers } from '../inspect/diff';
import { fold } from '../search/fold';
import { sameParty } from './vault';

export interface LDoc { path: string; name: string; cat: string; party?: string; /** its own date (YYYY-MM-DD) */ date?: string; modified: number; text: string }

/** When a document is from: its own date, else when the file last changed. */
export const whenOf = (d: LDoc): number => (d.date ? Date.parse(`${d.date}T12:00:00Z`) : d.modified);

/* words that say which version a file is, not what it is ("Contract_v2_signed_FINAL (1).pdf" is "contract") */
const VERSION_WORDS = /\b(v\d+|ver|version|rev|revision|revised|amended|amendment|final|signed|executed|draft|copy|clean|redline|updated|update|new|old|latest|current|scan(ned)?|\d+)\b/g;
/** A file's name as the document it is: version words, dates and numbers left out. */
export function stemName(name: string): string {
  return fold(name.toLowerCase().replace(/\.[a-z0-9]{1,5}$/i, '')).replace(/\(\d+\)/g, ' ').replace(/[_\-.]+/g, ' ')
    .replace(/\b\d{4}[ /-]\d{1,2}[ /-]\d{1,2}\b/g, ' ').replace(VERSION_WORDS, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** Runs of three words, the most `cap` of them: what two texts share says how alike they are. */
function shingles(text: string, cap = 6000): Set<string> {
  const w = fold(text.toLowerCase()).split(/[^\p{L}\p{N}]+/u).filter(Boolean), out = new Set<string>();
  for (let i = 0; i + 2 < w.length && out.size < cap; i++) out.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  return out;
}
/** How much of two texts is the same (0 to 1). */
export function alike(a: string, b: string): number {
  const A = shingles(a), B = shingles(b);
  if (!A.size || !B.size) return 0;
  let both = 0; for (const s of A) if (B.has(s)) both++;
  return both / Math.min(A.size, B.size);
}

/* ---------------------------------------------------------------- links kept by hand */
const KEY = 'pdfbrick.files.lineage';
interface Kept { yes: string[][]; no: string[][] }
function kept(): Kept {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { yes: Array.isArray(v.yes) ? v.yes.filter(ok) : [], no: Array.isArray(v.no) ? v.no.filter(ok) : [] }; }
  catch { return { yes: [], no: [] }; }
}
const ok = (p: unknown): p is string[] => Array.isArray(p) && p.length === 2 && p.every(x => typeof x === 'string');
const pair = (a: string, b: string) => (a < b ? [a, b] : [b, a]);
const has = (l: string[][], a: string, b: string) => { const [x, y] = pair(a, b); return l.some(p => p[0] === x && p[1] === y); };
/** Says by hand that two files are (or are not) versions of one document; the opposite saying is taken back. */
export function markVersion(a: string, b: string, yes: boolean) {
  const k = kept(), p = pair(a, b), drop = (l: string[][]) => l.filter(q => !(q[0] === p[0] && q[1] === p[1]));
  k.yes = drop(k.yes); k.no = drop(k.no);
  (yes ? k.yes : k.no).push(p);
  try { localStorage.setItem(KEY, JSON.stringify({ yes: k.yes.slice(-2000), no: k.no.slice(-2000) })); } catch { /* not kept */ }
}
/** A file renamed: its links follow it. */
export function relinkPath(from: string, to: string) {
  const k = kept(), move = (l: string[][]) => l.map(p => pair(p[0] === from ? to : p[0], p[1] === from ? to : p[1]));
  try { localStorage.setItem(KEY, JSON.stringify({ yes: move(k.yes), no: move(k.no) })); } catch { /* not kept */ }
}

/** Whether two senders, as read from files, are one: the same name, or one name starting the other ("Example Company
 *  Inc." and "Example Company Inc. Employment Agreement", as a first line is often read with the line after it). */
export function partyMatch(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  const x = sameParty(a), y = sameParty(b);
  if (!x || !y) return false;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return l === s || (s.length >= 4 && l.startsWith(`${s} `));
}

/** A document's lineage: its versions (itself among them, oldest first) and the other documents from the same sender
 *  (newest first). Versions: linked by hand, or the same kind with mostly the same text, or the same name (version
 *  words aside) from the same sender or with some text in common. */
export function lineageOf<T extends LDoc>(me: T, all: T[], most = 40): { versions: T[]; family: T[] } {
  const k = kept(), who = me.party ?? '', stem = stemName(me.name);
  const samePartyAs = (d: T) => (!who && !d.party) || partyMatch(who, d.party);
  const isVersion = (d: T): boolean => {
    if (d.path === me.path) return true;
    if (has(k.no, me.path, d.path)) return false;
    if (has(k.yes, me.path, d.path)) return true;
    if (d.cat !== me.cat) return false;
    /* the sender read from a file is often wrong (a first line taken for a name), so it never rules a version out on
       its own: mostly the same text is a version; the same name is one when the sender agrees or some text is shared
       (two "invoice.pdf" from two companies are not) */
    const same = alike(me.text.slice(0, 60000), d.text.slice(0, 60000));
    if (same >= 0.5) return true;
    return !!stem && stemName(d.name) === stem && (samePartyAs(d) || same >= 0.25);
  };
  const versions = all.filter(isVersion).sort((a, b) => whenOf(a) - whenOf(b) || a.modified - b.modified).slice(-most);
  const vs = new Set(versions.map(v => v.path));
  const family = who ? all.filter(d => !vs.has(d.path) && samePartyAs(d)).sort((a, b) => whenOf(b) - whenOf(a)).slice(0, most) : [];
  return { versions, family };
}

/* ---------------------------------------------------------------- what changed */
export interface Change { kind: 'changed' | 'added' | 'removed'; from?: string; to?: string; /** numbers that moved: [was, now] */ nums?: [string, string][] }

/** A text as the lines it says: lines and sentences, spacing evened out, empty ones left. */
function linesOf(text: string): string[] {
  return text.split(/\n+|(?<=[.;!?])\s+(?=[A-Z0-9(])/u).map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l.length > 1);
}
/* numbers as written: amounts, percentages, dates, plain numbers */
const NUM = /\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4}|(?:[$€£¥₹]\s?)?\d[\d,.' ]*\d(?:\s?%)?|(?:[$€£¥₹]\s?)?\d(?:\s?%)?/g;
const MONEYISH = /[$€£¥₹%]/, DATEISH = /^\d{4}-\d{1,2}-\d{1,2}$|^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/;
const numsOf = (s: string) => (s.match(NUM) ?? []).map(n => n.trim());
const wordSet = (s: string) => new Set(fold(s.toLowerCase()).split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1));
function sameLine(a: string, b: string): number {
  const A = wordSet(a), B = wordSet(b); if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / Math.max(A.size, B.size);
}
/** The numbers that moved between two versions of a line, in order: [was, now]. */
function movedNums(from: string, to: string): [string, string][] {
  const a = numsOf(from), b = numsOf(to), out: [string, string][] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? '') !== (b[i] ?? '') && a[i] && b[i]) out.push([a[i], b[i]]);
  return out;
}

/** What changed from one version's text to the next: lines changed (with the numbers that moved), added and taken
 *  out, in the order they come; changes with numbers first when there are more than `most`. */
export function changes(was: string, now: string, most = 60): Change[] {
  const a = linesOf(was), b = linesOf(now), key = (s: string) => fold(s.toLowerCase()).replace(/[^\p{L}\p{N}%$€£]+/gu, ' ').trim();
  const ka = a.map(key), kb = b.map(key), from = new Map<string, string[]>(), to = new Map<string, string[]>();
  a.forEach((l, i) => (from.get(ka[i]) ?? from.set(ka[i], []).get(ka[i])!).push(l));
  b.forEach((l, i) => (to.get(kb[i]) ?? to.set(kb[i], []).get(kb[i])!).push(l));
  const out: Change[] = [];
  let dels: string[] = [], adds: string[] = [];
  const settle = () => {
    /* each line taken out is matched with the most alike line put in: that is a line changed, not two */
    const left = [...adds];
    for (const d of dels) {
      let best = -1, score = 0.45;
      left.forEach((x, i) => { const s = sameLine(d, x); if (s > score) { score = s; best = i; } });
      if (best >= 0) { const x = left.splice(best, 1)[0]; const nums = movedNums(d, x); out.push({ kind: 'changed', from: d, to: x, ...(nums.length ? { nums } : {}) }); }
      else out.push({ kind: 'removed', from: d });
    }
    for (const x of left) out.push({ kind: 'added', to: x });
    dels = []; adds = [];
  };
  for (const p of myers(ka, kb)) {
    if (p.k === 'same') { settle(); continue; }
    if (p.k === 'del') dels.push(from.get(p.s)?.shift() ?? p.s); else adds.push(to.get(p.s)?.shift() ?? p.s);
  }
  settle();
  /* money and percentages first, then other numbers, then lines whose only moved number is a date, then the rest
     (a document's own date changes in every version, and says least) */
  const rank = (c: Change) => (!c.nums?.length ? 3 : c.nums.some(([a, b]) => MONEYISH.test(a) || MONEYISH.test(b)) ? 0 : c.nums.every(([a]) => DATEISH.test(a)) ? 2 : 1);
  return out.map((c, i) => ({ c, i })).sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i).slice(0, most).map(x => x.c);
}
