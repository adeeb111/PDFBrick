// What any question is asking, as one structure: what it wants back (an amount, a count, a date, a list, a file, yes
// or no, a reason, steps, or words), what kind of document, which company or person your files name, what time, and
// whether it says "not". Ask reads the wording once into this; a short message that only changes one part of it ("last
// month?", "Rogers?", "and the receipts?") is read as the question before it with that part changed.
import type { Doc } from './find';
import { factsOf, sameName, type Kind } from './ontology';
import { whenSaid, type Span } from './when';

export type Wants = 'amount' | 'count' | 'date' | 'list' | 'file' | 'yesno' | 'why' | 'how' | 'text';
export interface Frame { wants: Wants; kind?: Kind; party?: string; span: Span | null; not: boolean; /** the words left once the parts above are taken out */ rest: string[] }

const WANTS: [Wants, RegExp][] = [
  /* ("is the bill paid?" wants yes or no, whatever else it names) */
  ['yesno', /^\s*(is|are|was|were|did|do|does|has|have|can|will|should)\b/i],
  ['amount', /\b(how much|total|sum|cost|costs|spent|spend|paid|owe|owed|price|amount|balance)\b/i],
  ['count', /\b(how many|number of|count)\b/i],
  ['date', /\b(when|what date|which date|due date|deadline|expir\w*|until when)\b/i],
  ['why', /^\s*why\b/i],
  ['how', /^\s*how (?:do|can|to|does|should)\b/i],
  ['list', /\b(which|list|all (?:the|my)|every|show (?:me )?(?:all|the))\b/i],
  ['file', /\b(where is|find|open|locate|which file|the file)\b/i],
];
const KINDS: [Kind, RegExp][] = [
  ['invoice', /\binvoices?\b|\bbills?\b/i], ['receipt', /\breceipts?\b/i], ['quote', /\bquot(?:e|es|ation|ations)\b|\bestimates?\b/i],
  ['contract', /\bcontracts?\b|\bagreements?\b|\bleases?\b|\bpolic(?:y|ies)\b/i], ['statement', /\bstatements?\b/i], ['cv', /\bcvs?\b|\bresumes?\b/i],
  ['report', /\breports?\b/i], ['form', /\bforms?\b/i], ['letter', /\bletters?\b/i],
];
const QUIET = new Set('a an and are as at be by can could did do does for from had has have how i in is it me my of on or our please show tell the their them this those to was we were what when where which who why will with would you your all any much many one ones'.split(' '));

/** The names your files hold (each company or person, once), longest first: what a question can name. */
const NAMES = new WeakMap<Doc[], string[]>();
export function namesIn(docs: Doc[]): string[] {
  /* (worked out once per index, not once per question) */
  const had = NAMES.get(docs);
  if (had) return had;
  const m = new Map<string, string>();
  for (const d of docs) for (const p of factsOf(d).parties) { const k = sameName(p); if (k.length >= 3 && !m.has(k)) m.set(k, p); }
  const out = [...m.values()].sort((a, b) => b.length - a.length);
  NAMES.set(docs, out);
  return out;
}

/** The question as a frame. */
export function frameOf(text: string, names: string[], now = new Date()): Frame {
  const wants = WANTS.find(([, r]) => r.test(text))?.[0] ?? 'text';
  const kind = KINDS.find(([, r]) => r.test(text))?.[0];
  const q = ` ${sameName(text)} `;
  /* a name in full, its first word, or another word of it that no other name has ("hydro" for Ottawa Hydro) */
  const count = new Map<string, number>();
  for (const n of names) for (const w of new Set(sameName(n).split(' '))) count.set(w, (count.get(w) ?? 0) + 1);
  const party = names.find(n => { const k = sameName(n), ws = k.split(' '); return q.includes(` ${k} `) || (ws[0].length >= 4 && q.includes(` ${ws[0]} `)) || ws.some(w => w.length >= 5 && count.get(w) === 1 && q.includes(` ${w} `)); });
  const span = whenSaid(text, now);
  const not = /\b(not|never|without|except|unpaid|no)\b/i.test(text);
  let left = ` ${text.toLowerCase()} `;
  if (span) left = left.replace(span.said.toLowerCase(), ' ');
  if (party) for (const w of sameName(party).split(' ')) left = left.replace(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'), ' ');
  const rest = left.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w && !QUIET.has(w) && !WANTS.some(([, r]) => r.test(w)) && !KINDS.some(([, r]) => r.test(w)));
  return { wants, kind, party, span, not, rest };
}

/** "the other invoice", "the other one", after a question about one company's: the one other company's (the question
 *  rewritten to name it), or, when there are several, which of them. Null when the message has no "the other". */
export function otherOne(prev: string, text: string, docs: Doc[], names = namesIn(docs)): { q: string } | { ask: string } | null {
  const m = /\bthe other (invoice|bill|receipt|quote|contract|statement|lease|policy|letter|one|file)\b/i.exec(text);
  if (!m) return null;
  const was = frameOf(prev, names);
  if (!was.party) return null;
  const kind: Kind | undefined = /^(one|file)$/i.test(m[1]) ? was.kind : KINDS.find(([, r]) => r.test(m[1]))?.[0];
  const others = new Set<string>();
  for (const d of docs) { const f = factsOf(d); if ((!kind || f.kind === kind) && f.parties[0] && sameName(f.parties[0]) !== sameName(was.party)) others.add(f.parties[0]); }
  const list = [...others];
  if (!list.length) return null;
  const word = /^(one|file)$/i.test(m[1]) ? (kind ?? 'file') : m[1];
  if (list.length === 1) return { q: text.replace(m[0], `the ${list[0]} ${word}`) };
  return list.length <= 4 ? { ask: `Which one: ${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}?` } : null;
}

/** A frame in a few words, for the steps shown under an answer. */
export const frameSaid = (f: Frame) => [`wants ${f.wants}`, f.kind, f.party, f.span?.said, f.not ? 'with "not"' : '', f.rest.length ? `about ${f.rest.slice(0, 5).join(' ')}` : ''].filter(Boolean).join(' · ');

/** "last month?", "Rogers?", "the receipts?": a short message that only changes the time, the name or the kind of the
 *  question before it, read as that question with the part changed. Null when it says more than that. */
export function changedPart(prev: string, text: string, names: string[], now = new Date()): string | null {
  const s = text.trim().replace(/^(?:and|also|ok|okay|now|then)\s+/i, '').replace(/[?.!]+$/, '');
  if (!s || s.split(/\s+/).length > 4) return null;
  const was = frameOf(prev, names, now), now_ = frameOf(s, names, now);
  if (now_.rest.length || now_.wants !== 'text') return null;
  let q = prev.trim().replace(/[?.!]+$/, '');
  let changed = false;
  if (now_.span) { q = was.span ? q.replace(new RegExp(was.span.said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), now_.span.said) : `${q} ${now_.span.said}`; changed = true; }
  if (now_.party) {
    if (was.party) { const first = sameName(was.party).split(' ')[0]; const at = new RegExp(`\\b${was.party.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b|\\b${first}\\b`, 'i'); q = q.replace(at, now_.party); }
    else q = `${q} from ${now_.party}`;
    changed = true;
  }
  if (now_.kind && now_.kind !== was.kind) {
    const k = KINDS.find(([x]) => x === was.kind)?.[1], word = /\w+/.exec(s.replace(/^(?:the|my|for)\s+/i, ''))?.[0] ?? '';
    if (k && word) { q = q.replace(new RegExp(k.source, 'i'), word); changed = true; }
  }
  return changed ? `${q}?` : null;
}
