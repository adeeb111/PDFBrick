// Reading a request without an AI model: words to bricks, settings from the wording ("tiny" is strong compression, "to
// the left" turns left), the order fixed where it matters (a password last, text read before it is used, files made
// PDFs before a PDF-only brick), and follow-ups that change the last flow ("also add page numbers", "a web page
// instead", "without the watermark"). Everything it understood is shown back, misspellings and their corrections too.
import { BRICK_PHRASES, KIND_WORDS, STAMPS, TARGET_WORDS, VOCAB, findPhrase, isGlue, tokens, type Token } from './words';
import type { Params, WorkStep } from '../workflow/steps';
import type { Kind } from '../bricks/types';

export interface Context {
  /** How many files of each kind came with the request (the dry run knows them). */
  kinds?: Partial<Record<Kind, number>>;
  /** The flow the last request made, for a follow-up. */
  last?: WorkStep[];
  /** Words this person taught it: a word they used and the brick they added for it (agent.ts, lessons). */
  lessons?: { word: string; brick: string }[];
}
export interface Understood {
  steps: WorkStep[];
  /** What was heard and what it became ("smaller → Compress"), in the order said. */
  heard: { said: string; brick: string }[];
  /** Words read as other words ("recipts → receipts"). */
  fixed: { said: string; word: string }[];
  /** What it needs to ask, and the guess it made meanwhile. */
  questions: string[];
  /** Changes it made to the order or bricks it added, and why. */
  notes: string[];
  /** A short name for the workflow. */
  name: string;
  followUp: boolean;
  /** Some pages are named and the others are to stay, which no flow does: the steps leave that part out. 'change': a
   *  brick was asked for them; 'unknown': something else was ("translate page 2", "what is on page 2"). */
  somePages?: 'change' | 'unknown';
}

/** Numbers in words, one to ninety-nine and a hundred ("the first fifteen pages", "the first twenty-one files"). */
const NUM: Record<string, number> = (() => {
  const units = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const o: Record<string, number> = { hundred: 100, 'a hundred': 100, 'one hundred': 100 };
  units.forEach((w, i) => { if (w) o[w] = i; });
  tens.forEach((t, k) => { o[t] = 20 + 10 * k; for (let i = 1; i < 10; i++) { o[`${t}-${units[i]}`] = 20 + 10 * k + i; o[`${t} ${units[i]}`] = 20 + 10 * k + i; } });
  return o;
})();
const NUM_RE = `(\\d+|${Object.keys(NUM).sort((a, b) => b.length - a.length).join('|')})`;
/** Which page, as said in words: "the second page", "the final page". */
const NTH: Record<string, string> = { first: '1', opening: '1', second: '2', third: '3', fourth: '4', fifth: '5', sixth: '6', seventh: '7', eighth: '8', ninth: '9', tenth: '10', last: 'last', final: 'last', closing: 'last' };
const PDF_ONLY = new Set(['ocr', 'rotate', 'watermark', 'stamp', 'numbers', 'metadata', 'secure', 'pdfa', 'protect', 'flatten', 'nocomments', 'paper', 'blank', 'booklet', 'reverse', 'dark', 'pages', 'compress']);
/** Words that say "not this brick" before it ("don't watermark them", "never compress", "can't stamp"). Add a word
 *  here to hear another way of saying no. */
const NEG = new Set(['remove', 'without', 'no', 'dont', 'skip', 'drop', 'not', 'delete', 'undo', 'never', 'stop', 'avoid', 'disable', 'redact', 'lose', 'miss', 'cut',
  'cant', 'cannot', 'wont', 'didnt', 'shouldnt', 'couldnt', 'wouldnt', 'mustnt', 'neednt', 'havent', 'hasnt', 'hadnt', 'isnt', 'arent', 'doesnt', 'wasnt', 'werent',
  'prevent', 'forbid', 'ban', 'erase', 'eliminate', 'strip', 'cancel', 'exclude', 'omit', 'clear', 'halt', 'cease', 'revert', 'forgo', 'forego', 'withdraw', 'retract', 'rescind', 'discontinue', 'suppress',
  'abandon', 'scrap', 'ditch', 'axe', 'ax', 'kill', 'nix', 'veto', 'hide', 'block', 'refuse', 'decline', 'reject', 'deny', 'prohibit', 'disallow', 'discard', 'dump', 'bin', 'trash', 'junk', 'forsake',
  'refrain', 'abstain', 'shun', 'bypass', 'dodge', 'evade', 'suspend', 'pause', 'shelve', 'revoke', 'annul', 'waive', 'forfeit', 'surrender', 'relinquish', 'renounce', 'spare', 'eschew', 'freeze',
  'overturn', 'quash', 'mothball', 'repeal', 'nullify', 'invalidate', 'unmark', 'quit', 'debar', 'lift', 'expunge', 'efface', 'obliterate', 'extinguish', 'recall', 'jettison', 'mask', 'conceal',
  'ignore', 'overlook', 'neglect', 'bar']);
/** Ways of saying no in several words ("turn off", "get rid of", "do away with"). */
const NEG_PHRASES = ['turn off', 'switch off', 'take out', 'get rid of', 'take off', 'leave out', 'leave off', 'wipe out', 'take away', 'cut out', 'do away with', 'cross out', 'strike out', 'rub out',
  'black out', 'cover up', 'throw away', 'throw out', 'call off', 'put off', 'dispose of', 'hold off', 'back off', 'lay off', 'write off', 'cross off', 'tick off', 'strike off', 'pull out', 'stand down',
  'give up', 'miss out', 'pass over', 'pass on', 'chuck out', 'rule out', 'phase out', 'weed out', 'shut down', 'close down', 'peel off', 'scratch off', 'tear off', 'rip off', 'cast off', 'brush off',
  'shake off', 'do not', 'did not', 'does not', 'will not', 'must not', 'should not', 'could not', 'would not', 'need not', 'have not', 'has not', 'had not'];
const FOLLOW = new Set(['also', 'and', 'then', 'now', 'plus', 'add', 'instead', 'but', 'actually', 'remove', 'without', 'no', 'dont', 'skip', 'drop', 'undo', 'change', 'make']);
/** "no" said just before a brick's words: a word of NEG among the three before, or a phrase of NEG_PHRASES among the
 *  five before, counting only from `from` (the end of the brick said before it: "don't watermark them, compress them"
 *  keeps Compress). */
function saysNo(ws: string[], nw: string[], at: number, from = 0): boolean {
  const a = Math.max(0, at - 3, from), b = Math.max(0, at - 5, from);
  if (ws.slice(a, at).some(w => NEG.has(w)) || nw.slice(a, at).some(w => NEG.has(w))) return true;
  const before = ` ${nw.slice(b, at).join(' ')} `;
  return NEG_PHRASES.some(p => before.includes(` ${p} `));
}
/** A request that opens with "no": a follow-up to the last flow ("not the watermark", "do not stamp them"). */
const opensWithNo = (ws: string[]) => NEG.has(ws[0]) || NEG_PHRASES.some(p => ws.slice(0, p.split(' ').length).join(' ') === p);
const INTO = new Set(['into', 'to', 'as', 'make', 'build', 'create', 'produce', 'single', 'one', 'a', 'an']);
const LABEL: Record<string, string> = { ocr: 'Make searchable (OCR)', compress: 'Compress', rotate: 'Rotate pages', watermark: 'Watermark', stamp: 'Stamp', numbers: 'Page numbers', metadata: 'Set properties', secure: 'Clean up to share', pdfa: 'PDF/A for archiving', protect: 'Add password', flatten: 'Flatten form fields', nocomments: 'Remove comments', paper: 'Fit to paper size', blank: 'Add blank pages', booklet: 'Booklet', reverse: 'Reverse page order', dark: 'Dark reading copy', pages: 'Keep pages', topdf: 'Make PDFs', combine: 'Combine into' };
export const labelOf = (id: string) => LABEL[id] ?? id;

async function defaults(id: string): Promise<Params> {
  const { brick } = await import('../bricks/registry');
  await import('../bricks/builders');
  return structuredClone(brick(id)?.defaults ?? {});
}

/** Said when only some pages are to be changed. */
export const SOME_PAGES = 'A plan works on every page, so it cannot change only some of them. Open the file and choose the tool under Tools: Rotate, Watermark and others ask which pages.';
/** Said when a cover page is to be made: no brick writes one. */
export const COVER_PAGE = 'No step makes a cover page. Put the cover in a file of its own, and combine it in front of the others.';
/** Bricks for a whole file: next to one of these, what is said of some pages belongs to the other brick. */
const WHOLE = new Set(['compress', 'ocr', 'metadata', 'secure', 'pdfa', 'protect', 'flatten', 'nocomments']);
const NTH_RE = `(?:${Object.keys(NTH).join('|')}|\\d+(?:st|nd|rd|th))`, SOME_RE = '\\d+(?:-(?:\\d+|last))?';
/** Pages named in a request: "the first 3 pages", "the second and last page", "pages 1-3, 5 and page 9", and those a flow
 *  cannot name by number ("the odd pages", "the last 3 pages", "this page"). */
const NAMED_PAGES = new RegExp(`\\bfirst\\s+(\\d+)\\s+pages?\\b|\\b(${NTH_RE}(?:\\s*(?:,\\s*and|,|and|&)\\s*(?:the\\s+)?${NTH_RE})*)\\s+pages?\\b`
  + `|\\bpages?\\s+(${SOME_RE}(?:\\s*(?:,\\s*and|,|and|&)\\s*(?:pages?\\s+)?${SOME_RE})*)(?![\\d-])`
  + `|\\b(?:odd|even|middle|alternate|every\\s+other|(?:last|final)\\s+\\d+|this|that|current|some|certain|few|cover|title|front|back|sideways|upside[\\s-]?down|landscape|portrait)(?:\\s+and\\s+(?:odd|even|last|cover|back))?\\s+pages?\\b`, 'g');
const KEEP_RE = /\b(keep|keeping|extract|extracting|retain|save|take|leave\s+(?:only|just))\s+(?:(?:only|just|the|these|those|my)\s+)*$/;
interface Pages {
  /** The pages to keep, as Keep pages takes them; null when none are asked to be kept by number. */
  keep: string | null;
  /** Pages were asked to be kept that have no number here. */
  unsure: boolean;
  /** Something is asked of some pages only, and the others stay as they are: no flow does that. */
  some: boolean;
  /** "the landscape pages", which Rotate knows by itself. */
  turned: 'landscape' | 'portrait' | null;
  /** A cover or title page is to be added. */
  cover: boolean;
}
/** Which pages a request names, and what for. A brick changes every page and Keep pages throws the others away, so pages
 *  are kept only when keeping is what was said ("keep", "extract"), or when nothing changes a page ("combine the first
 *  page of each"). `changers`: the bricks heard that change pages; `making`: a file is made of
 *  the pages. With neither, and no word for keeping ("translate page 2"), what was asked is not known: no page goes. */
function pagesSaid(text: string, changers: string[], making: boolean): Pages {
  /* words to write are not pages: "watermark saying "page 2"", "called Page 2". Numbers in words become digits: "pages
     three and five" is "pages 3 and 5" */
  const t = text.replace(/["“][^"”]*["”]/g, ' ').replace(/\b(?:saying|called|named|titled)\s+([^,.;]*)/gi, (_m, w: string) => ` ${w.slice(wordsOf(w).length)}`).toLowerCase()
    .replace(new RegExp(`\\b${NUM_RE}\\b`, 'g'), w => String(NUM[w] ?? w)).replace(/(\d)\s*(?:to|through|–|—)\s*(\d|last)/g, '$1-$2');
  const keep: string[] = [], others: (string | null)[] = [], r: Pages = { keep: null, unsure: false, some: false, turned: null, cover: false };
  let end = -1, was: 'keep' | 'other' | null = null;
  for (const m of t.matchAll(NAMED_PAGES)) {
    const before = t.slice(0, m.index), after = t.slice(m.index + m[0].length);
    const which = m[1] ? `1-${m[1]}` : m[2] ? m[2].split(/\s*(?:,|\band\b|&)\s*/).map(w => w.replace(/^the\s+/, '')).filter(Boolean).map(w => NTH[w] ?? String(parseInt(w))).join(',')
      : m[3] ? m[3].replace(/pages?/g, '').replace(/and|&/g, ',').replace(/\s+/g, '').replace(/,+/g, ',') : null;
    /* "Page 1 of 10" is how a number is written, "from page 1" is every page, "a blank first page" is a new one */
    if ((changers.includes('numbers') && ((m[3] && /^\s*of\s+(?:\d|n\b)/.test(after)) || (which === '1' && /\b(?:from|at|with)\s+(?:the\s+)?$/.test(before)))) || /\b(?:blank|empty)\s+$/.test(before)) continue;
    if (/^(?:cover|title|front)\s+page$/.test(m[0]) && /\b(?:add|insert|create|make|put|prepend|with)\s+(?:a|an|one|another)\s+(?:new\s+)?$/.test(before)) { r.cover = true; continue; }
    /* "make them searchable, some pages are scans" tells about the files; it asks nothing of those pages alone */
    if (/^(?:some|certain|few)\s/.test(m[0]) && /^\s*(?:are|is|were|look|have|has)\b/.test(after) && changers.length > 0 && changers.every(c => c === 'ocr' || c === 'compress')) continue;
    const governs = (id: string) => changers.includes(id) && changers.every(c => c === id || WHOLE.has(c));
    const joined = end >= 0 && /^\s*(?:,\s*and|,|and|&)\s*(?:the\s+)?$/.test(t.slice(end, m.index));
    end = m.index + m[0].length;
    const k = KEEP_RE.exec(before);
    const kept: boolean = joined && was ? was === 'keep'
      : k ? !/(?:\bnot|n['’]?t|\bnever|\bcannot)\s+$/.test(before.slice(0, k.index)) && !/^\s*(?:alone|as\s+(?:it|they|is)\b|unchanged|untouched|upright|intact|the\s+same|out\b)/.test(after)
      : !changers.length && (making || /(?:^\W*(?:please\s+)?|\b(?:only|just)\s+)(?:the\s+)?$/.test(before)) && !/\b(?:except|but|besides|than|from|without|not|remove|delete|drop|out|off|of)\s+(?:for\s+)?(?:the\s+)?$/.test(before);
    was = kept ? 'keep' : 'other';
    const side = /^(landscape|portrait)\s/.exec(m[0])?.[1] as Pages['turned'];
    if (!kept && side && governs('rotate') && (changers.length === 1 || /\b(?:rotat|turn|straighten)\w*\s+(?:(?:only|just|all|the|my)\s+)*$/.test(before))) { r.turned = side; continue; }
    /* (Stamp goes on the first page alone by itself) */
    if (!kept && which === '1' && governs('stamp') && (changers.length === 1 || /\bstamp\w*\s+(?:(?:only|just|on|the)\s+)*$/.test(before))) continue;
    if (!kept) others.push(which); else if (which) keep.push(which); else r.unsure = true;
  }
  r.keep = keep.length ? keep.join(',') : null;
  /* "keep page 2 as it is and turn the rest" keeps them all; "keep page 2 and delete the rest" does not */
  const rest = r.keep !== null && /\b(?:the\s+)?(?:rest|others|other\s+pages|remaining)\b/.test(t) && !/\b(?:delete|remove|drop|discard|without|not|lose)\s+(?:all\s+)?(?:of\s+)?(?:the\s+)?(?:rest|others|other\s+pages|remaining)\b/.test(t);
  /* "rotate page 2 and keep only page 2" comes to the same as turning them all */
  r.some = rest || others.some(w => w === null || w !== r.keep);
  return r;
}

/* where words to write end and the sentence goes on: "and compress it", "to this file", "on every page", "in red" */
const ON_THE_FILES = /\s+(?:(?:only|just)\s+)?(?:to|on|onto|in|at|across|over|for|from)\s+(?:(?:it|them|both)\b(?!\s+[A-Z])|(?:all\s+)?(?:of\s+)?(?:this|these|those|the|every|each|all|both|my|our)\s+(?:[\w-]+\s+){0,3}?(?:files?|pdfs?|pages?|documents?|copies|copy|ones|invoices?|receipts?|contracts?|scans?|top|bottom|middle|centre|center|corners?|left|right|background|front|back)\b|pages?\s+\d|(?:page\s+)?(?:top|bottom)\s+(?:left|right|centre|center)\b)/i;
const IN_A_LOOK = /\s+(?:in\s+(?:(?:big|large|small|bold|light|dark|pale|bright)\s+)*(?:red|blue|green|black|white|gr[ae]y|orange|yellow|purple|bold|italics?|(?:big|large|small|capital)\s*(?:letters|text|type|size)?)(?=\s*(?:$|[,.;]|and\b|then\b|on\b))|with\s+(?:a\s+|an\s+)?(?:\d+\s?%|opacity|password|page\s+numbers?)|diagonally\b|before\s+\w+ing\b|after\s+\w+ing\b)/i;
/** The part of `said` that is the words to write: it ends where the request goes on. "and" ends it only when what
 *  follows asks for something ("Sales and Marketing" is one name). */
export function wordsOf(said: string): string {
  let out = said.split(/[,;\n]|[.!?](?=\s|$)/)[0];
  const m = [ON_THE_FILES.exec(out), IN_A_LOOK.exec(out)].filter(x => x && x.index > 0).map(x => x!.index);
  if (m.length) out = out.slice(0, Math.min(...m));
  for (const a of out.matchAll(/\s+(?:and\s+then|and|then|but|plus|also)\s+(?=\S)/gi)) {
    if (a.index && stepFollows(out.slice(a.index + a[0].length))) { out = out.slice(0, a.index); break; }
  }
  return out.trim();
}
/* what an order is about: "rotate it", "number the pages" */
const IT = '(?:it|them|this|these|those|the|each|every|everything|all|both|pages?|files?)\\b';
const PART = '(?:page\\s+numbers?|numbers?|numbering|password|watermark|stamp|blank\\s+page|empty\\s+page|cover|title|author|subject)\\b';
/** True when the words after an "and" ask for a step a flow has: "compress it", "a password", "make it smaller". Words
 *  that may as well be part of what to write ("Read and sign", "Name and title", "Cut and split") do not count. */
const ORDER = new RegExp(`^(?:(?:also|then|please|just|finally|now)\\s+)*(?:${[
  '(?:do\\s+not|don[\'’]?t|never)\\s+(?:compress|shrink|rotate|merge|combine|flatten|encrypt|watermark)\\b',
  '(?:compress|shrink|rotate|merge|combine|flatten|encrypt|ocr|paginate|resize|password[\\s-]+protect)(?=$|\\s)',
  `(?:reduce|convert|turn|reverse|lock|protect|number|stamp|watermark|clean|join|sanitize|sanitise|optimi[sz]e|zip|straighten|archive|darken)\\s+(?:up\\s+)?${IT}`,
  'make\\s+(?:(?:it|them|the|all|everything|each|every|these|this|one)\\b|(?:a|an)\\s+(?:pdf|booklet|web|word|single|copy)\\b)',
  'save(?=$|\\s+(?:it|them|as|to|the\\s+(?:file|result|copy))\\b)',
  `(?:add|put|insert|include|apply|set|change)\\s+(?:\\S+\\s+){0,2}?${PART}`,
  '(?:put|join|fit)\\s+(?:it|them|everything|all)\\b',
  '(?:remove|delete|strip|drop)\\s+(?:\\S+\\s+){0,2}?(?:comments?|metadata|properties|hidden|personal|pages?)\\b',
  'keep\\s+(?:only\\s+)?(?:the\\s+)?(?:first|last|pages?)\\b',
  '(?:name|call|title)\\s+(?:it|them|the)\\b',
  '(?:the\\s+)?(?:title|author|subject)\\s+(?:to|as|is|=)(?=\\s)',
  '(?:with\\s+)?(?:a\\s+password|(?:the\\s+)?page\\s+numbers?)\\b',
].join('|')})`, 'i');
/* (typing slips count too: "and compres it") */
const stepFollows = (rest: string) => ORDER.test(rest) || (!/^\S+(?:ed|ing|ion)\b/i.test(rest) && ORDER.test(tokens(rest).slice(0, 6).map(t => (t.fixed ? t.word : t.said)).join(' ')));
const QUOTED = /["“”]([^"“”]{1,120})["“”]|(?<=^|\s)['‘]([^'’]{1,120})['’](?=$|[\s,.;!?])/;
/** Words to write said after "saying" and the like, or in quotes after `of` (watermark, stamp): the words, and all of
 *  what was said for them, to leave out where the rest of the request is read. */
function writes(text: string, of: 'watermark' | 'stamp'): { words: string; said: string } | null {
  const from = new RegExp(`\\b(?:${of}\\w*|water\\s?marks?)\\b`, 'i').exec(text);
  const after = from ? text.slice(from.index) : text, q = QUOTED.exec(after);
  const say = /\b(?:saying|(?:that|which)\s+(?:says?|reads?)|with\s+the\s+(?:text|words?))\s*:?\s+/i.exec(after);
  /* quotes are taken whole, unless they belong to something said later ("… saying DRAFT, called "Q1"") */
  if (q && (!say || q.index <= say.index + say[0].length) && !/\b(?:called|named|titled|title|author|subject)\W*(?:\w+\W+)?$/i.test(after.slice(0, q.index))) return { words: (q[1] ?? q[2]).trim(), said: q[0] };
  if (!say) return null;
  const words = wordsOf(after.slice(say.index + say[0].length));
  return words ? { words: words.slice(0, 120), said: say[0] + words } : null;
}

/** The name said for the result: "called Receipts 2026", "named "Q1 pack"", "called Sales and Marketing". It ends at
 *  "into", "as", "then" or "with", and at "and" only when what follows asks for something ("and compress them"). */
export function nameSaid(text: string): string | null {
  const q = /\b(?:called|named|name it|titled|call it)\s+["“']([^"”']{1,80})["”']/i.exec(text);
  if (q) return q[1].trim();
  const m = /\b(?:called|named|name it|titled|call it)\s+([^"”',.;]+?)(?=$|[,.;]|\s+(?:then|with|into|as)\s)/i.exec(text);
  return m ? wordsOf(m[1]).slice(0, 80) || null : null;
}

/** A property said for the files: "set the title to Final Report", "author: Acme", "subject as Q1". */
export function propertySaid(text: string, which: 'title' | 'author' | 'subject'): string | null {
  const at = new RegExp(`\\b${which}\\s*(?:to|as|=|:|is|of)\\s*`, 'i').exec(text);
  if (!at) return null;
  const rest = text.slice(at.index + at[0].length), q = /^["“']([^"”']{1,120})["”']/.exec(rest);
  return (q ? q[1].trim() : wordsOf(rest).slice(0, 80)) || null;
}

/** Words that may stand between "stamp" and its word ("stamp these files approved", "mark them as paid"). */
const STAMP_FILL = new Set(['these', 'them', 'it', 'those', 'all', 'each', 'every', 'the', 'my', 'our', 'your', 'as', 'with', 'word', 'a', 'an', 'files', 'file', 'ones', 'one', 'page', 'pages', 'first', 'saying', 'that', 'says', 'reading', 'stamp', 'stamps', 'mark', 'marked', 'invoices', 'invoice', 'receipts', 'contracts', 'contract', 'scans', 'photos', 'pictures', 'images', 'documents', 'pdfs', 'pdf']);
/** The word to stamp: the word said after "stamp" or "mark (as)", as said; else a stamp word said anywhere. */
function stampSaid(toks: Token[]): string | null {
  const ws = toks.map(t => t.word);
  const at = ws.findIndex(w => w === 'stamp' || w === 'mark');
  if (at >= 0) {
    for (let k = at + 1; k < toks.length && k <= at + 6; k++) {
      const w = ws[k], said = toks[k].said.toLowerCase();
      if (STAMP_FILL.has(w) || STAMP_FILL.has(said) || KIND_WORDS[w] || KIND_WORDS[w.replace(/s$/, '')] || KIND_WORDS[w.replace(/es$/, '')]) continue;
      if (STAMPS.includes(w)) return w;
      if (said === 'in' && ws[k + 1] === 'progress') return 'in progress';
      /* a word of position or of another brick is not the stamp ("stamp them in the top left") */
      if (!/^\p{L}[\p{L}'-]*$/u.test(said) || isGlue(w) || VOCAB.has(w)) break;
      /* "fully paid", "not approved", "part paid": two words */
      if ((/ly$/.test(said) || /^(not|part|partly|partially)$/.test(said)) && toks[k + 1] && /^\p{L}+$/u.test(toks[k + 1].said)) return `${said} ${STAMPS.includes(ws[k + 1]) ? ws[k + 1] : toks[k + 1].said.toLowerCase()}`;
      return said;
    }
  }
  const any = toks.find(t => STAMPS.includes(t.word));
  return any ? any.word : null;
}

/** Combine targets in the order said ("both a PDF and a web page": pdf, web). */
function targetsSaid(ws: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < ws.length; i++) {
    if (!INTO.has(ws[i]) && ws[i] !== 'and' && ws[i] !== 'both') continue;
    /* "instead of a spreadsheet", "rather than a web page": not what to make */
    if ((ws[i - 1] === 'instead' && ws[i] === 'of') || ws.slice(Math.max(0, i - 2), i + 1).join(' ').includes('instead of') || ws.slice(Math.max(0, i - 2), i + 1).join(' ').includes('rather than')) continue;
    for (let k = i + 1; k <= i + 3 && k < ws.length; k++) {
      /* "the Word files", "Excel files": a kind of file, not what to make */
      if (/^files?$/.test(ws[k + 1] ?? '')) continue;
      const hit = TARGET_WORDS.find(([, ps]) => ps.some(p => findPhrase(ws.slice(k, k + 3), p) === 0));
      if (hit) { if (!out.includes(hit[0])) out.push(hit[0]); break; }
    }
  }
  return out;
}

/** Colours said for a watermark. */
const HUES: Record<string, string> = { red: '#E5484D', blue: '#2563EB', green: '#16A34A', black: '#16181D', grey: '#6B7280', gray: '#6B7280', orange: '#F97316', yellow: '#EAB308', purple: '#7C3AED' };
/** A place on the page: "tr" for the top right, "t" for the top, "c" for the middle; null when none is said. */
function cornerSaid(lower: string): string | null {
  const m = /\b(top|upper|bottom|lower)[\s-]+(?:of\s+(?:the\s+|each\s+|every\s+)?page\s+(?:on\s+the\s+)?)?(left|right|centre|center|middle)\b/.exec(lower);
  if (m) return `${/^(top|upper)$/.test(m[1]) ? 't' : 'b'}${m[2][0] === 'm' ? 'c' : m[2][0]}`;
  if (/\b(?:at|on|along|in|to)\s+the\s+top\b/.test(lower)) return 't';
  if (/\b(?:at|on|along|in|to)\s+the\s+bottom\b/.test(lower)) return 'b';
  return /\bin\s+the\s+(?:middle|centre|center)\b/.test(lower) ? 'c' : null;
}

export function watermarkText(text: string, ws: string[]): string | null {
  const w = writes(text, 'watermark');
  if (w) return w.words.toUpperCase();
  const caps = /\bwatermark(?:\s+(?:it|them|each|all|the\s+\w+|with))*\s+([A-Z][A-Z0-9 ]{2,30}?)(?=$|[,.;]|\s+(?:and|then|on)\b)/.exec(text);
  if (caps) return caps[1].trim();
  /* "watermark Top Secret": words in capitals each, as written, then in capitals like the rest */
  const title = /\bwatermark(?:\s+(?:it|them|each|all|the\s+\w+|with))*\s+([A-Z][\p{L}0-9'-]*(?:\s+[A-Z][\p{L}0-9'-]*){0,4})(?=$|[,.;]|\s+(?:and|then|on|in|at)\b)/u.exec(text);
  if (title && !KIND_WORDS[title[1].toLowerCase()] && !/^(?:PDFs?|These|Them|It|All|Each|Every|The)$/i.test(title[1])) return title[1].trim().toUpperCase();
  const s = STAMPS.find(x => ws.includes(x));
  return s ? s.toUpperCase() : null;
}

export async function understand(text: string, ctx: Context = {}): Promise<Understood> {
  /* words to write on the pages are not part of the request: "saying Do not compress" asks for no Compress */
  const whole = text, wholeToks: Token[] = tokens(whole), written = { watermark: null as ReturnType<typeof writes>, stamp: null as ReturnType<typeof writes> };
  for (const of of ['watermark', 'stamp'] as const) if (wholeToks.some(t => t.word === of)) { const w = writes(whole, of); if (w) { written[of] = w; text = text.replace(w.said, ' '); } }
  if (!text.trim()) text = whole;
  const toks: Token[] = tokens(text), ws = toks.map(t => t.word);
  const fixed = toks.filter(t => t.fixed).map(t => ({ said: t.said, word: t.word }));
  const questions: string[] = [], notes: string[] = [];
  /* "make it smaller" goes on from the last flow; "make all PDFs smaller" names its own files, so it starts anew */
  const ownFiles = /^(add|make|change|remove)$/.test(ws[0]) && /\b(?:all|every|each|this|these|those|the|my|our|to|from)\s+(?:[\w-]+\s+){0,2}?(files|pdfs?|documents?|photos?|pictures?|images?|scans?|receipts?|invoices?|contracts?)\b|^\W*make\s+(pdfs|photos|pictures|images|scans)\b/i.test(text);
  /* the words as said, apostrophes off ("can't" is "cant"), for hearing "no" in a word the corrector changed */
  const nw = toks.map(t => t.said.toLowerCase().replace(/'/g, ''));
  /* "combine the March invoices into one PDF instead of a spreadsheet" names its own files: "instead" is not a follow-up there */
  const namesFiles = /\b(?:all|every|each|these|those|the|my|our)\s+(?:[\w-]+\s+){1,2}?(files|pdfs?|documents?|photos?|pictures?|images?|scans?|receipts?|invoices?|contracts?)\b/i.test(text.replace(/\b(?:instead\s+of|rather\s+than)\b.*$/i, ''));
  let followUp = !!ctx.last?.length && ((FOLLOW.has(ws[0]) && !ownFiles) || opensWithNo(nw) || (ws.includes('instead') && !namesFiles));

  // which bricks, where said; a brick said after "remove / without / no" is one to take away
  const found: { id: string; at: number; len: number }[] = [], dropped = new Set<string>();
  const hits: { id: string; at: number; len: number }[] = [];
  for (const [id, phrases] of BRICK_PHRASES) {
    let at = -1, len = 0;
    for (const p of phrases) { const i = findPhrase(ws, p); if (i >= 0 && (at < 0 || i < at)) { at = i; len = p.split(' ').length; } }
    if (at >= 0) hits.push({ id, at, len });
  }
  hits.sort((x, y) => x.at - y.at);
  const no = new Map<string, boolean>();
  hits.forEach((h, i) => {
    const prev = hits.slice(0, i).filter(p => p.at + p.len <= h.at).pop();
    /* "never compress or watermark them": the "no" reaches over "or" and "nor" */
    const between = prev ? ws.slice(prev.at + prev.len, h.at) : [];
    const joined = between.some(w => w === 'or' || w === 'nor') && between.every(w => /^(or|nor|the|them|it|those|these)$/.test(w));
    no.set(h.id, prev && joined ? !!no.get(prev.id) : saysNo(ws, nw, h.at, prev ? prev.at + prev.len : 0));
  });
  /* "the stamped files", "the files marked as draft": a word ending in -ed next to the files describes them; it is not
     a brick asked for */
  const FILE_NOUN = /^(files?|pdfs?|documents?|pages?|copies|ones|scans?|photos?|pictures?|images?|invoices?|receipts?|contracts?)$/;
  const describes = (i: number) => /ed$/i.test(toks[i]?.said ?? '') && toks[i].word !== toks[i].said.toLowerCase() && (FILE_NOUN.test(ws[i + 1] ?? '') || FILE_NOUN.test(ws[i - 1] ?? ''));
  for (const { id, at, len } of hits) {
    if (no.get(id)) { dropped.add(id); continue; }
    if (describes(at)) continue;
    found.push({ id, at, len });
  }
  // words this person taught it ("expenses" meant Combine into a workbook for them)
  for (const l of ctx.lessons ?? []) {
    const at = ws.indexOf(l.word);
    if (at >= 0 && !found.some(f => f.id === l.brick)) found.push({ id: l.brick, at, len: 1 });
  }
  if (followUp) {
    /* "remove page 3" takes nothing out of the flow */
    const pageOut = !found.length && !dropped.size;
    const throws = ctx.last!.some(s => s.step === 'pages'), joins = ctx.last!.some(s => s.step === 'combine');
    const goesOn = /^(also|and|then|plus)$/.test(ws[0]) || (!throws && /^(now|but)$/.test(ws[0])) || ws.includes('instead') || /\b(too|as well)\b/i.test(text), takesOut = [...dropped].some(d => ctx.last!.some(s => s.step === d));
    /* the flow before is added to only when that is plain: "add a watermark" is a request of its own, and a step left
       over from another one (Keep pages) would lose pages nobody asked to lose */
    /* (after "combine these", "make it smaller" is about the one file that plan makes) */
    if (!goesOn && !takesOut && (throws || !joins || (dropped.size && found.length) || pageOut)) followUp = false;
  }
  const has = (id: string) => found.some(f => f.id === id);
  const drop = (id: string) => { const i = found.findIndex(f => f.id === id); if (i >= 0) found.splice(i, 1); };

  // words that mean more than one thing, settled by what else was said
  if (has('stamp') && has('watermark') && !ws.includes('stamp')) drop('stamp');
  /* "mark them paid", "as approved": a stamp word just after "mark" or "as" */
  const stampAt = ws.findIndex((w, i) => STAMPS.includes(w) && i > 0 && (ws[i - 1] === 'as' || ws.slice(Math.max(0, i - 3), i).includes('mark')) && ![1, 2, 3].some(k => describes(i - k)));
  if (!has('stamp') && !has('watermark') && stampAt >= 0 && !saysNo(ws, nw, stampAt)) found.push({ id: 'stamp', at: stampAt, len: 1 });
  /* (a title or an author is not a place in the file: "set the title to Page 2") */
  let asked = text;
  if (has('metadata')) for (const k of ['title', 'author', 'subject'] as const) { const v = propertySaid(text, k); if (v) asked = asked.replace(v, ' '); }
  const changers = found.filter(f => f.id !== 'pages' && PDF_ONLY.has(f.id)).map(f => f.id), pages = pagesSaid(asked, changers, has('combine') || has('topdf'));
  if (pages.cover) questions.push(COVER_PAGE);
  if (pages.some) {
    /* one page to change and the others to leave: every brick that changes pages is left out, and it says why */
    for (let i = found.length - 1; i >= 0; i--) if (PDF_ONLY.has(found[i].id)) found.splice(i, 1);
    dropped.clear();
    questions.push(SOME_PAGES);
  } else if (pages.keep) {
    if (!has('pages')) found.push({ id: 'pages', at: Math.max(0, ws.findIndex(w => /^pages?$/.test(w))), len: 1 });
    dropped.delete('pages');
  } else {
    /* Keep pages counts from the start, so "the last 3 pages" and "the odd pages" need the numbers: ask, rather than keep every page */
    if (pages.unsure) questions.push('Which pages, by number? Keep pages counts from the first page, so write them like 8-10 or 5.');
    drop('pages');
  }
  if (has('paper') && !/\b(fit|paper|size|resize|a[345]|legal|letter)\b/i.test(text)) drop('paper');
  /* "append a blank page" adds a page; "append these files" combines them */
  if (has('blank') && has('combine') && !BRICK_PHRASES.find(([id]) => id === 'combine')![1].some(p => p !== 'append' && findPhrase(ws, p) >= 0)) drop('combine');
  if (has('rotate') && has('booklet')) drop('rotate');
  /* a property's value is not what to make: "set the title to Final Report" */
  let said = text;
  if (has('metadata')) for (const k of ['title', 'author', 'subject'] as const) { const v = propertySaid(text, k); if (v) said = said.replace(v, ' '); }
  let targets = targetsSaid(said === text ? ws : tokens(said).map(t => t.word));
  // "turn them into a spreadsheet" asks to combine even without the word
  if (!has('combine') && targets.some(x => x !== 'pdf')) found.push({ id: 'combine', at: ws.findIndex(w => TARGET_WORDS.some(([, ps]) => ps.includes(w))), len: 1 });
  if (!has('combine') && targets.includes('pdf') && /\b(one|single)\s+pdf\b/i.test(text)) found.push({ id: 'combine', at: ws.indexOf('pdf'), len: 1 });
  if (has('combine') && has('topdf') && !ws.includes('each')) drop('topdf');
  if (has('combine')) { drop('topdf'); }
  /* "make all PDFs smaller": they are PDFs already */
  if (/\bmake\s+(?:(?:all|the|my|this|that|these|those|each|every|both|our)\s+)*pdfs?\s+(?!(?:out|from|of|and|then|with|for|files?|copies|versions?)\b)[a-z]/i.test(text)) drop('topdf');
  if (!has('combine')) targets = targets.filter(x => x === 'pdf');
  if (has('compress') && has('secure') && !/\bsmall|compress|shrink|reduce/i.test(text)) drop('compress');

  found.sort((a, b) => a.at - b.at);
  const heard = found.map(f => ({ said: toks.slice(f.at, f.at + Math.max(1, f.len)).map(t => t.said).join(' '), brick: labelOf(f.id) }));

  // the bricks, with settings from the wording
  const lower = text.toLowerCase();
  const steps: WorkStep[] = [];
  for (const [fi, f] of found.entries()) {
    const params = await defaults(f.id);
    /* a place on the page belongs to the step it was said with ("watermark DRAFT and page numbers at the top right") */
    const spot = cornerSaid(found.length === 1 ? lower : toks.slice(fi ? f.at : 0, found[fi + 1]?.at).map(t => t.said).join(' ').toLowerCase());
    const s: WorkStep = { step: f.id, params };
    switch (f.id) {
      case 'compress': params.level = /\b(tiny|tini|smallest|maximum|max|strong|strongly|as small|as much as (?:possible|you can)|very small|a lot)\b/.test(lower) ? 'high' : /\b(slight|slightly|a bit|a little|light|lightly|gently)\b/.test(lower) ? 'low' : 'medium'; { const size = /\b(?:to|under|below|less than|at most|max(?:imum)?|within)\s+(?:about\s+|around\s+)?(\d+(?:[.,]\d+)?\s?(?:mb|kb|megabytes?|kilobytes?))\b/i.exec(text); if (size) questions.push(`Not part of this plan: a size of ${size[1]}. Compress has a level only: ${params.level === 'high' ? 'high' : params.level === 'low' ? 'low' : 'medium'} here.`); } break;
      case 'rotate': params.by = /\b(left|anti-?clockwise|counter-?clockwise|270)\b/.test(lower) ? 270 : /\b(upside|180)\b/.test(lower) ? 180 : 90; if (pages.turned) params.which = pages.turned; if (/\bonly (the )?landscape\b/.test(lower)) params.which = 'landscape'; if (/\bonly (the )?portrait\b/.test(lower)) params.which = 'portrait'; break;
      case 'watermark': {
        const w = written.watermark?.words.toUpperCase() ?? watermarkText(text, ws); if (w) params.text = w;
        const hue = new RegExp(`\\b(?:in|coloured|colored)\\s+(?:\\w+\\s+)?(${Object.keys(HUES).join('|')})\\b(?!\\s+and\\s+white)|\\b(${Object.keys(HUES).join('|')})\\s+(?:\\w+\\s+)?water\\s?mark`, 'i').exec(lower);
        if (hue) params.color = HUES[hue[1] ?? hue[2]];
        const see = /\b(\d{1,3})\s?%\s*(?:opacity|opaque|visible)?/.exec(lower); if (see && Number(see[1]) >= 5 && Number(see[1]) <= 100) params.opacity = Number(see[1]);
        if (/\btiled?\b|\brepeat/.test(lower)) params.layout = 'tile';
        else if (spot && spot.length === 1) params.layout = spot === 't' ? 'top' : spot === 'b' ? 'bottom' : 'center';
        else if (spot) { params.layout = spot[0] === 't' ? 'top' : 'bottom'; questions.push(`Not part of this plan: the corner. A watermark goes along the ${params.layout as string}.`); }
        break;
      }
      case 'stamp': { const w = written.stamp?.words ?? stampSaid(toks); if (w) params.word = w[0].toUpperCase() + w.slice(1); if (/\btop left\b/.test(lower)) params.spot = 'tl'; else if (/\bbottom right\b/.test(lower)) params.spot = 'br'; else if (/\bbottom left\b/.test(lower)) params.spot = 'bl'; else if (/\b(centre|center|middle)\b/.test(lower)) params.spot = 'c'; break; }
      case 'numbers': {
        const from = new RegExp(`\\b(?:start(?:ing|s)?|begin(?:ning|s)?|first number)\\s+(?:(?:at|from|with|is|page|number|the)\\s+)*${NUM_RE}\\b|\\bnumber\\w*\\s+(?:\\w+\\s+){0,2}from\\s+(?:page\\s+)?${NUM_RE}\\b`).exec(lower), n = from?.[1] ?? from?.[2];
        /* "from page 3" leaves pages out, which Page numbers cannot do: nothing else is made of it */
        if (n !== undefined && /\bpage\b/.test(from![0])) questions.push('Not part of this plan: starting on a later page. Every page gets a number.');
        else if (n !== undefined) params.start = NUM[n] ?? Number(n);
        if (spot === 'c') questions.push('Not part of this plan: the middle of the page. Page numbers go at the top or the bottom.');
        else if (spot) params.pos = spot.length === 1 ? `${spot}c` : spot;
        else { const side = /\b(?:on|to|at)\s+the\s+(left|right)\b/.exec(lower); if (side && !has('rotate')) params.pos = `b${side[1][0]}`; }
        break;
      }
      case 'paper': { const p = /\b(a4|a3|a5|letter|legal)\b/.exec(lower); if (p) params.paper = p[1]; break; }
      case 'blank': params.where = /\b(start|beginning|front)\b/.test(lower) ? 'start' : /\b(each|every|after each|between)\b/.test(lower) ? 'each' : 'end'; break;
      case 'pages': params.which = pages.keep ?? '1'; break;
      case 'metadata': for (const k of ['title', 'author', 'subject'] as const) { const v = propertySaid(text, k); if (v) params[k] = v; } break;
      case 'combine': {
        params.into = targets[0] ?? 'pdf';
        if (!targets.length) questions.push('Into what: one PDF, a web page, a Word document or a workbook? It makes one PDF for now.');
        const n = nameSaid(text); if (n) params.name = n;
        if (/\bby (type|kind)\b/.test(lower)) params.order = 'kind';
        if (/\b(full size|original size|do ?n.?t shrink|keep (the )?(full|original))\b/.test(lower)) params.shrink = false;
        break;
      }
    }
    // "only the pictures", "the first 10 files"
    /* "only the pictures and the Word files", "only PDFs or scans": every kind said after "only" */
    const only = /\bonly\s+((?:(?:the|and|or|my|,)\s*)*[a-z]+(?:\s*(?:,|and|or)\s*(?:the\s+)?[a-z]+(?:\s+(?:files?|documents?))?)*)/.exec(lower);
    if (only && f.id !== 'combine') {
      const kindOf = (w: string) => KIND_WORDS[w] ?? KIND_WORDS[w.replace(/s$/, '')] ?? KIND_WORDS[w.replace(/es$/, '')];
      const ks = [...new Set(only[1].split(/[\s,]+/).map(kindOf).filter(Boolean))];
      if (ks.length) s.only = ks as NonNullable<WorkStep['only']>;
    }
    const first = new RegExp(`\\bfirst\\s+${NUM_RE}\\s+(?:files?|documents?|pdfs?|photos?|pictures?|images?|scans?|receipts?|invoices?)\\b`).exec(lower);
    if (first && steps.length === 0) s.first = NUM[first[1]] ?? Number(first[1]);
    steps.push(s);
  }
  // both a PDF and a web page: the first Combine keeps the files for the next
  if (has('combine') && targets.length > 1) {
    const at = steps.findIndex(s => s.step === 'combine'), base = steps[at];
    base.params.keep = true;
    const extra = targets.slice(1).map(x => ({ step: 'combine', params: { ...base.params, into: x, keep: false } }));
    steps.splice(at + 1, 0, ...extra);
    extra.forEach(() => heard.push({ said: 'and', brick: labelOf('combine') }));
  }

  // a follow-up changes the last flow
  let out = steps;
  if (followUp) {
    out = structuredClone(ctx.last!);
    out = out.filter(s => !dropped.has(s.step));
    for (const d of dropped) notes.push(`Took out ${labelOf(d)}.`);
    for (const s of steps) {
      const same = out.find(x => x.step === s.step && (s.step !== 'combine' || ws.includes('instead')));
      if (same) { same.params = { ...same.params, ...s.params }; if (s.only) same.only = s.only; }
      else out.push(s);
    }
  } else if (dropped.size && !steps.length) questions.push('There is no earlier flow to take that out of.');

  // the order, where it matters
  const move = (id: string, to: 'end' | number, why: string) => {
    const i = out.findIndex(s => s.step === id);
    if (i < 0) return;
    const target = to === 'end' ? out.length - 1 : to;
    if (i === target) return;
    const [s] = out.splice(i, 1);
    out.splice(to === 'end' ? out.length : Math.min(to, out.length), 0, s);
    notes.push(why);
  };
  if (out.some(s => s.step === 'pdfa') && out.some(s => s.step === 'protect')) move('pdfa', out.findIndex(s => s.step === 'protect'), 'PDF/A goes before the password: an archived file cannot be locked after.');
  move('protect', 'end', 'The password goes last, so every other brick can still change the file.');
  const ci = out.findIndex(s => s.step === 'combine' && s.params.into !== 'pdf'), oi = out.findIndex(s => s.step === 'ocr');
  if (ci >= 0 && oi > ci) move('ocr', ci, 'Text is read (OCR) before the files are combined, so their words make it in.');

  // files that are not PDFs become PDFs first, for a PDF-only brick that comes before any combining
  const kinds = ctx.kinds ?? {};
  /* a kind of file said, singular or plural; a target word counts unless "into", "as" or "to" comes just before it
     ("the Word documents" are files; "into a Word document" is what is made), and "letter" or "legal" is paper when
     the paper brick was heard */
  const saidOthers = ws.some((w, i) => {
    const k = KIND_WORDS[w] ?? KIND_WORDS[w.replace(/s$/, '')] ?? KIND_WORDS[w.replace(/es$/, '')];
    if (!k || k === 'pdf') return false;
    if (out.some(s => s.step === 'paper') && /^(letter|legal)/.test(w)) return false;
    const target = TARGET_WORDS.some(([, ps]) => ps.some(p => p.split(' ').includes(w)));
    return !target || !ws.slice(Math.max(0, i - 3), i).some(x => INTO.has(x));
  });
  const others = Object.entries(kinds).some(([k, n]) => k !== 'pdf' && (n ?? 0) > 0) || (!ctx.kinds && saidOthers);
  const firstPdfOnly = out.findIndex(s => PDF_ONLY.has(s.step)), firstMake = out.findIndex(s => s.step === 'topdf' || (s.step === 'combine' && s.params.into === 'pdf'));
  if (others && firstPdfOnly >= 0 && (firstMake < 0 || firstMake > firstPdfOnly)) {
    out.splice(0, 0, { step: 'topdf', params: {} });
    notes.push(`Added Make PDFs at the top: ${labelOf(out[firstPdfOnly + 1].step)} works on PDFs, and some of your files are pictures or documents.`);
  }

  if (!out.length && !pages.some) questions.push('What should happen to the files? For example: “make them searchable and smaller”, or “combine them into a web page”.');
  const name = (out.find(s => s.step === 'combine')?.params.name as string | undefined) ?? (nameSaid(text) || text.trim().replace(/\s+/g, ' ').slice(0, 48) || 'My flow');
  return { steps: out, heard, fixed, questions, notes, name: String(name), followUp, ...(pages.some ? { somePages: changers.length ? 'change' as const : 'unknown' as const } : {}) };
}
