// How people type, read as what they mean, before Ask reads a message: chat words ("u", "pls", "thx"), left-out
// apostrophes ("dont", "im"), stretched letters ("sooo", "pleeease"), common misspellings ("recieve"), joined words
// ("fedup"), spelled-out letters ("B-G-P") and one-letter slips ("thnaks", "chek") become plain words. A slip is fixed
// only when one word is clearly meant: a wrong fix is worse than none. What is technical is never touched: numbers,
// amounts, dates, file names, paths, addresses, invoice numbers, words in CAPITALS, quoted text, and the words your own
// files use. Only the words that change are replaced; the rest stays as typed. Word tables: THIRD-PARTY-NOTICES.md.

interface Words {
  freq: string; common: string[]; core: string[]; common_names: string[]; chat: Record<string, string>; typed_contractions: Record<string, string>;
  contractions: Record<string, string>; misspellings: Record<string, string>; urgent_misspellings: Record<string, string>; joined_words: Record<string, string>;
  laughter: string[]; us_spellings: Record<string, string>; doubled_not_a_slip: string[]; real_words: string[];
}
interface Tables { known: Set<string>; rank: Map<string, number>; names: Set<string>; fix: Map<string, string>; phrases: [RegExp, string][]; keep: Set<string> }

/* chat words that are also a letter or an ordinary word with a sense of their own: kept as typed ("plan b", "vitamin
   c", "cos" the lettuce); "u", "ur" and "r" are always "you", "your" and "are" in a message to Ask */
/* everyday chat spellings the tables do not have */
const MORE: Record<string, string> = {
  hw: 'how', gud: 'good', gd: 'good', mrng: 'morning', mornin: 'morning', morn: 'morning', nite: 'night', gm: 'good morning', gn: 'good night',
  helo: 'hello', hii: 'hi', hiii: 'hi', heyy: 'hey', heyyy: 'hey', tnx: 'thanks', thnx: 'thanks', tnks: 'thanks', thanx: 'thanks', thnks: 'thanks', tq: 'thank you',
  wat: 'what', wht: 'what', wats: "what's", whts: "what's", bcz: 'because', bcoz: 'because', coz: 'because', becoz: 'because', chek: 'check', chk: 'check',
  pls: 'please', plz: 'please', plss: 'please', pleas: 'please', olease: 'please', msg: 'message', pic: 'picture', doc: 'document', docs: 'documents',
  gr8: 'great', l8r: 'later', b4: 'before', '2day': 'today', '2nite': 'tonight', '2moro': 'tomorrow', '2mrw': 'tomorrow', w8: 'wait', np: 'no problem', nvm: 'never mind',
  ok: 'ok', okk: 'ok', okkk: 'ok', kk: 'ok', yup: 'yes', yep: 'yes', ty: 'thank you',
};
const KEPT = new Set('y n k b c d v x ar av sed prob cause cos tho owt wif wtf pressie pressies prezzie prezzies prezzy'.split(' '));

let tables: Tables | null = null;
/** The word tables, read once (about 300 KB, loaded only when Ask first reads a message). */
export async function loadPlain(): Promise<void> {
  if (tables) return;
  const w = (await import('./plain-words.json')).default as unknown as Words;
  usePlainWords(w);
}
/** Builds the tables from the word lists (tests pass them in directly). */
export function usePlainWords(w: Words) {
  const freq = w.freq.split(' '), rank = new Map(freq.map((x, i) => [x, i]));
  const known = new Set([...freq, ...w.common, ...w.core, ...w.laughter, ...w.real_words, ...w.doubled_not_a_slip, ...Object.values(w.contractions).map(x => x.replace(/'/g, ''))]);
  const fix = new Map<string, string>(), phrases: [RegExp, string][] = [];
  const add = (from: string, to: string) => {
    if (from.includes(' ')) phrases.push([new RegExp(`(^|[^\\p{L}])${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}])`, 'giu'), `$1${to}`]);
    else fix.set(from, to);
  };
  for (const [a, b] of Object.entries(w.misspellings)) add(a, b);
  for (const [a, b] of Object.entries(w.urgent_misspellings)) add(a, b);
  for (const [a, b] of Object.entries(w.joined_words)) add(a, b);
  for (const [a, b] of Object.entries(w.typed_contractions)) add(a, w.contractions[b] ?? b);
  for (const [a, b] of Object.entries(w.contractions)) if (a !== b) add(a, b);
  for (const [a, b] of Object.entries(w.chat)) if (!KEPT.has(a) && !known.has(a)) add(a, b);
  for (const a of ['u', 'ur', 'r', 'pls', 'plz', 'thx', 'ty']) if (w.chat[a]) fix.set(a, w.chat[a]);
  for (const [a, b] of Object.entries(MORE)) if (a !== b) fix.set(a, b);
  tables = { known, rank, names: new Set(w.common_names.map(n => n.toLowerCase())), fix, phrases, keep: new Set() };
}
/** Words your files use ("Topogram", "XR-Abc", a company's name): never "fixed". */
export function keepWords(words: Iterable<string>) { if (tables) for (const x of words) tables.keep.add(x.toLowerCase()); }

const ABC = 'abcdefghijklmnopqrstuvwxyz';
/** The known words one edit away: a letter dropped, added, changed, or two swapped. */
function oneEdit(w: string, known: Set<string>): string[] {
  const out = new Set<string>();
  for (let i = 0; i <= w.length; i++) {
    if (i < w.length) out.add(w.slice(0, i) + w.slice(i + 1));
    if (i < w.length - 1) out.add(w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2));
    for (const c of ABC) { out.add(w.slice(0, i) + c + w.slice(i)); if (i < w.length) out.add(w.slice(0, i) + c + w.slice(i + 1)); }
  }
  out.delete(w);
  return [...out].filter(x => known.has(x));
}

/** The word meant by a slip, when one is clearly meant: the only known word one edit away, or the far more common one. */
function slip(w: string, t: Tables): string | null {
  if (w.length < 4 || t.known.has(w) || t.names.has(w) || t.keep.has(w)) return null;
  const c = oneEdit(w, t.known).sort((a, b) => (t.rank.get(a) ?? 1e6) - (t.rank.get(b) ?? 1e6));
  if (!c.length) return null;
  if (c.length === 1) return c[0];
  /* (a short word has many neighbours: fixed only when just one word fits) */
  if (w.length < 5) return null;
  const r0 = t.rank.get(c[0]) ?? 1e6, r1 = t.rank.get(c[1]) ?? 1e6;
  return r0 < 3000 && r1 > r0 * 20 ? c[0] : null;
}

/** "pleeease" → "please", "sooo" → "so": the letters run on, cut to two and then to one, whichever is a word. */
function unstretch(w: string, t: Tables): string | null {
  if (!/(\p{L})\1\1/u.test(w)) return null;
  const two = w.replace(/(\p{L})\1{2,}/gu, '$1$1'), one = w.replace(/(\p{L})\1{2,}/gu, '$1');
  return t.known.has(two) ? two : t.known.has(one) ? one : slip(one, t) ?? one;
}

const TECH = /[\d_@\\/:#$€£¥₹৳%=<>{}[\]|~^&*+]|\.\p{L}/u;

export interface Plain { text: string; changes: [string, string][] }
/** The message in plain words; what changed, word by word. Before the tables are loaded, the message as typed. */
export function plain(text: string): Plain {
  const t = tables;
  if (!t) return { text, changes: [] };
  const changes: [string, string][] = [];
  /* quoted text and `code` stay exactly as typed */
  const held: string[] = [];
  let s = text.replace(/`[^`]*`|"[^"]*"|“[^”]*”/g, m => `\u0000${held.push(m) - 1}\u0000`);
  /* "B-G-P", "b.g.p": letters spelled out are one word, in capitals (not "e.g." or "i.e.") */
  s = s.replace(/(?<![\p{L}\p{N}])((?:\p{L}[-.]){2,}\p{L})(?![\p{L}\p{N}])\.?/gu, (m, x: string) => {
    if (/^(e\.g|i\.e|a\.m|p\.m)$/i.test(x)) return m;
    const to = x.replace(/[-.]/g, '').toUpperCase(); changes.push([m, to]); return to;
  });
  /* phrases first ("chest pane" → "chest pain") */
  for (const [rx, to] of t.phrases) s = s.replace(rx, (m, pre: string) => { const r = m.replace(rx, to); if (r !== m) changes.push([m.slice(pre.length), r.slice(pre.length)]); return r; });
  s = s.replace(/[\p{L}\p{N}][\p{L}\p{N}'’._@\\/:#-]*/gu, (tok, at: number) => {
    /* ("gr8", "b4", "2day": chat words with a digit in them) */
    const chatNum = /^[a-z]*\d[a-z]*$/i.test(tok) && t.fix.get(tok.toLowerCase());
    if (chatNum) { changes.push([tok, chatNum]); return chatNum; }
    /* (only words in Latin letters: another script is read as written) */
    if (/[^\p{Script=Latin}\d'’._@\\/:#-]/u.test(tok)) return tok;
    if (TECH.test(tok) || (tok.length > 1 && tok === tok.toUpperCase() && /\p{Lu}/u.test(tok))) return tok;
    /* a capital inside the message is a name ("Acme", "Northline"): kept, unless it opens the message */
    if (/^\p{Lu}/u.test(tok) && at > 0 && !/[.!?]\s*$/.test(s.slice(0, at))) return tok;
    const w = tok.toLowerCase().replace(/’/g, "'"), bare = w.replace(/'/g, '');
    if (t.keep.has(w) || t.keep.has(bare)) return tok;
    let to = t.fix.get(w) ?? t.fix.get(bare) ?? null;
    if (!to && !t.known.has(bare)) to = unstretch(bare, t) ?? slip(bare, t);
    if (!to || to === w) return tok;
    const cased = /^\p{Lu}/u.test(tok) ? to[0].toUpperCase() + to.slice(1) : to;
    changes.push([tok, cased]);
    return cased;
  });
  /* punctuation as meant: "??" is "?", "!!!" is "!", "..." a pause, a dash between words a comma */
  s = s.replace(/([?!])[?!]+/g, '$1').replace(/\.{3,}|…/g, '.').replace(/(\p{L})\s+[–—-]{1,2}\s+(?=\p{L})/gu, '$1, ').replace(/\s+([,.!?])/g, '$1');
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => held[+i]);
  return { text: s, changes };
}
