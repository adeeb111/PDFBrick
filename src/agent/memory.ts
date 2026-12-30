// What Ask PDFBrick keeps, all on this computer, each part with a budget it never goes past. After every save the
// part is compacted back under its budget: the oldest chat messages go first, then lessons with the fewest votes,
// then the flows not used for longest. The glossary and pinned answers are only removed by you: when they are full,
// a new entry is refused until you remove one. The Memory panel shows every part against its budget, and each can
// be looked through and cleared.

interface Glossed { term: string; means: string }
export interface Pin { q: string; text: string; cites: { path: string; name: string; where: string; page?: number }[]; at: number; /** the file open then, by its name and size ('' for none): the answer is given again only for it */ on?: string }

export const KEYS = { used: 'pdfbrick.agent.used', thread: 'pdfbrick.agent.chat', flows: 'pdfbrick.agent.memory', lessons: 'pdfbrick.agent.lessons', glossary: 'pdfbrick.agent.glossary', pins: 'pdfbrick.agent.pins', life: 'pdfbrick.agent.life', answers: 'pdfbrick.agent.answers' } as const;
export type Part = keyof typeof KEYS;
/** Bytes each part may use (as stored: UTF-16 text, two bytes a character). */
export const BUDGET: Record<Part, number> = { used: 64 * 1024, thread: 256 * 1024, flows: 128 * 1024, lessons: 32 * 1024, glossary: 64 * 1024, pins: 128 * 1024, life: 16 * 1024, answers: 32 * 1024 };
/** Working memory while the app is open (the pieces of text searched, and their meaning numbers). */
export const RAM_BUDGET = { pieces: 64 * 1024 * 1024, meaning: 48 * 1024 * 1024 };

export const read = <T>(p: Part): T[] => { try { const v = JSON.parse(localStorage.getItem(KEYS[p]) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const size = (s: string) => s.length * 2;

/** How a part is brought back under its budget: which entries go first. */
const ORDER: Partial<Record<Part, (l: Record<string, unknown>[]) => Record<string, unknown>[]>> = {
  /* the thread is kept oldest first: the start of the list goes */
  thread: l => l,
  /* answers you opened: oldest first */
  used: l => [...l].sort((a, b) => (a.at as number) - (b.at as number)),
  /* flows: least recently used first */
  flows: l => [...l].sort((a, b) => (a.at as number) - (b.at as number)),
  /* lessons: fewest votes first */
  lessons: l => [...l].sort((a, b) => (a.votes as number) - (b.votes as number)),
};

/** Saves a part, compacted under its budget. Returns false (and saves nothing) when a part only you remove from would
 *  go over: the glossary or pinned answers. */
export function store(p: Part, list: unknown[]): boolean {
  let text = JSON.stringify(list);
  if (size(text) > BUDGET[p]) {
    const order = ORDER[p];
    if (!order) return false;
    const drop = new Set(order(list as Record<string, unknown>[]));
    const keep = [...list];
    for (const x of drop) {
      if (size(text) <= BUDGET[p] * 0.9) break;
      keep.splice(keep.indexOf(x), 1);
      text = JSON.stringify(keep);
    }
  }
  try { localStorage.setItem(KEYS[p], text); return true; } catch { return false; }
}

export function usage(): { part: Part; used: number; budget: number; count: number }[] {
  return (Object.keys(KEYS) as Part[]).map(p => { const raw = (() => { try { return localStorage.getItem(KEYS[p]) ?? ''; } catch { return ''; } })(); return { part: p, used: size(raw), budget: BUDGET[p], count: raw ? read(p).length : 0 }; });
}
export function clearPart(p: Part) { try { localStorage.removeItem(KEYS[p]); } catch { /* nothing kept */ } }

// ---- the glossary: your words ("PO means purchase order"), used when searching
export const glossary = (): Glossed[] => read<Glossed>('glossary');
export function teach(term: string, means: string): boolean {
  term = term.trim().slice(0, 60); means = means.trim().slice(0, 200);
  if (!term || !means) return false;
  const l = glossary().filter(g => g.term.toLowerCase() !== term.toLowerCase());
  l.push({ term, means });
  return store('glossary', l);
}
export function unteach(term: string) { store('glossary', glossary().filter(g => g.term.toLowerCase() !== term.toLowerCase())); }
/** A question with your words spelled out: "PO total" also searches "purchase order total". */
export function spelledOut(text: string): string {
  const extra = glossary().filter(g => new RegExp(`(^|[^\\p{L}\\p{N}])${g.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu').test(text)).map(g => g.means);
  return extra.length ? `${text} ${extra.join(' ')}` : text;
}
/** "PO means purchase order", "remember that PO means purchase order", "by PO I mean purchase order", "PO = purchase
 *  order". (Not "PO is purchase order": "is" says too many other things, "the rent is due" teaches nothing.) */
export function teaching(text: string): Glossed | null {
  const s = text.trim().replace(/[.!]+$/, '');
  const r = /^(?:remember(?: that)?\s+|note(?: that)?\s+)?["“]?([^"”]{1,60}?)["”]?\s+(?:means|stands for|is short for)\s+["“]?(.{1,200}?)["”]?$/i.exec(s)
    ?? /^by\s+["“]?([^"”]{1,60}?)["”]?\s+i mean\s+["“]?(.{1,200}?)["”]?$/i.exec(s)
    /* "PO = purchase order": words on both sides ("x = 5" is a sum, not a word taught) */
    ?? [/^(?:remember(?: that)?\s+)?["“]?([^"”=]{1,60}?)["”]?\s*=\s*["“]?([^=]{1,200}?)["”]?$/i.exec(s)].find(x => x && /\p{L}{2}/u.test(x[1]) && /\p{L}{2}/u.test(x[2]));
  if (!r || /^(what|who|which|how|why|when|where|it|this|that)$/i.test(r[1].trim())) return null;
  return { term: r[1].trim(), means: r[2].trim() };
}

// ---- pinned answers
export const pins = (): Pin[] => read<Pin>('pins');
export function pin(p: Pin): boolean { const l = pins().filter(x => !(x.q === p.q && x.text === p.text)); l.push(p); return store('pins', l); }
/** Questions that lean on the one before them ("and the deposit?"): an answer kept for one would be wrong elsewhere. */
const LEANS = /^\W*(?:and|or|but|also|then|what about|how about|same|why|really|are you sure|you sure|is that|is it so|that|those|these|ok|yes|no)\b/i;
const asked = (q: string) => q.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Whether an answer kept for this question is given when it is asked again. */
export const answersAgain = (q: string) => !LEANS.test(q) && asked(q).split(' ').length > 1;
/** Whether any answer is kept for this question, whatever file it was about. */
export const pinnedAny = (q: string) => answersAgain(q) && pins().some(p => asked(p.q) === asked(q));
/** The answer kept for exactly this question about the same file, the newest first; null when there is none. (The file's
 *  mark ends in # and what it holds; one kept before that was there has only the name and size.) */
export const pinnedFor = (q: string, on: string): Pin | null => (answersAgain(q) ? pins().filter(p => (p.on === on || (!!p.on && on.startsWith(`${p.on}#`))) && asked(p.q) === asked(q)).at(-1) ?? null : null);
export function unpin(at: number) { store('pins', pins().filter(p => p.at !== at)); }

// ---- working memory while the app is open: kept under its budget, the oldest entries dropped first
export class Capped<V> {
  private m = new Map<string, V>();
  private used = 0;
  constructor(private budget: number, private cost: (v: V) => number) {}
  get(k: string): V | undefined { const v = this.m.get(k); if (v !== undefined) { this.m.delete(k); this.m.set(k, v); } return v; }
  set(k: string, v: V) {
    const old = this.m.get(k); if (old !== undefined) { this.used -= this.cost(old); this.m.delete(k); }
    this.m.set(k, v); this.used += this.cost(v);
    for (const [ok, ov] of this.m) { if (this.used <= this.budget) break; this.m.delete(ok); this.used -= this.cost(ov); }
  }
  get bytes() { return this.used; }
  clear() { this.m.clear(); this.used = 0; }
}

// ---- learning: on unless you turn it off. What it learns: the flows you run and the words you use for bricks
// (agent.ts), and which file and page answered a kind of question, when you open it (ranked first next time).
const LEARN = 'pdfbrick.agent.learn';
export const learningOn = () => { try { return localStorage.getItem(LEARN) !== 'off'; } catch { return true; } };
export function setLearning(on: boolean) { try { localStorage.setItem(LEARN, on ? 'on' : 'off'); } catch { /* not kept */ } }

export interface Used { q: string; words: string[]; path: string; name: string; page?: number; at: number; times: number; /** you said an answer from it was not right: it is left out for questions like this */ wrong?: boolean; /** the line that was not right, and the version of the file it was in (only that line, in that version, is left out) */ line?: string; ver?: number }
export const used = (): Used[] => read<Used>('used');
const askWords = (q: string) => [...new Set(q.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])].filter(w => !/^(what|when|where|which|who|how|does|did|the|and|for|with|this|that|from|about|our|your|are|was|were|is)$/.test(w));
/** You opened this source for this question: remembered (when learning is on). */
export function recordUse(q: string, path: string, name: string, page?: number) {
  if (!learningOn() || !q.trim() || !path) return;
  const words = askWords(q), l = used();
  const same = l.find(u => u.path === path && u.page === page && u.words.join(' ') === words.join(' '));
  if (same) { same.times++; same.at = Date.now(); } else l.push({ q: q.trim().slice(0, 200), words, path, name, page, at: Date.now(), times: 1 });
  store('used', l);
}
/** You said an answer from this source was not right: it is left out for questions like this one from now on. */
export function recordMiss(q: string, path: string, name: string, page?: number, line?: string, ver?: number) {
  if (!learningOn() || !q.trim() || !path) return;
  const words = askWords(q), lineKept = line?.trim().slice(0, 400) || undefined;
  const l = used().filter(u => !(u.path === path && u.words.join(' ') === words.join(' ') && u.line === lineKept));
  l.push({ q: q.trim().slice(0, 200), words, path, name, page, at: Date.now(), times: 1, wrong: true, line: lineKept, ver });
  store('used', l);
}
const DOES = /^(?:print|sign|open|save|send|mail|email|copy|paste|crop|split|merge|combine|join|compress|shrink|rotate|turn|redact|protect|lock|unlock|encrypt|watermark|stamp|number|convert|export|import|delete|remove|add|edit|write|read|scan|draw|undo|redo|share|search|translate|compare|flatten|archive|fill)$/;
/** You asked again in other words after "I couldn't find that", and the new words found it: the word you changed MAY
 *  mean the new one ("finish" → "terminate"). It is only offered: Ask asks before keeping it, since a rewording can be a
 *  different question ("revenue" is not "profit"). Only a change of one word for one or two is offered. */
export function suggestRephrase(before: string, after: string): Glossed | null {
  if (!learningOn()) return null;
  const a = askWords(before), b = askWords(after);
  const gone = a.filter(w => !b.includes(w)), came = b.filter(w => !a.includes(w));
  const kept = a.filter(w => b.includes(w));
  if (gone.length !== 1 || !came.length || came.length > 2 || !kept.length) return null;
  if (glossary().some(g => g.term.toLowerCase() === gone[0])) return null;
  /* ("print" and "sign" are two things to do, not two words for one) */
  if (DOES.test(gone[0]) || came.some(w => DOES.test(w))) return null;
  return { term: gone[0], means: came.join(' ') };
}
export function unuse(at: number) { store('used', used().filter(u => u.at !== at)); }
/** Files you opened before for questions like this one (most of the same words), and how much more they count. */
/** The lines you said were not right for questions like this one, each with its file and the version it was in. */
export function wrongFor(q: string): { path: string; line: string; ver?: number }[] {
  if (!learningOn()) return [];
  const w = new Set(askWords(q));
  if (!w.size) return [];
  return used().filter(u => u.wrong && u.line && (() => { const both = u.words.filter(x => w.has(x)).length, all = new Set([...u.words, ...w]).size; return all > 0 && both / all >= 0.5; })()).map(u => ({ path: u.path, line: u.line!, ver: u.ver }));
}
/** An opened file stops coming first after this long without being opened again for a question like it (H1-25). */
export const BOOST_DAYS = 180;
export function usedFor(q: string): Map<string, number> {
  const out = new Map<string, number>();
  if (!learningOn()) return out;
  const w = new Set(askWords(q));
  if (!w.size) return out;
  for (const u of used()) {
    const both = u.words.filter(x => w.has(x)).length, all = new Set([...u.words, ...w]).size;
    if (!all || both / all < 0.5) continue;
    /* (0: left out; a "not right" wins over having been opened. One with its line leaves out only that line: wrongFor) */
    if (u.wrong && u.line) continue;
    if (u.wrong) out.set(u.path, 0);
    else if (Date.now() - u.at > BOOST_DAYS * 86_400_000) continue;
    else if (out.get(u.path) !== 0) out.set(u.path, Math.max(out.get(u.path) ?? 1, 1.5 + Math.min(1, u.times * 0.25)));
  }
  return out;
}
