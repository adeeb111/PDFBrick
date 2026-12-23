// Reading a request without an AI model: words to bricks, settings from the wording ("tiny" is strong compression, "to
// the left" turns left), the order fixed where it matters (a password last, text read before it is used, files made
// PDFs before a PDF-only brick), and follow-ups that change the last flow ("also add page numbers", "a web page
// instead", "without the watermark"). Everything it understood is shown back, misspellings and their corrections too.
import { BRICK_PHRASES, KIND_WORDS, STAMPS, TARGET_WORDS, VOCAB, findPhrase, isGlue, tokens, type Token } from './words';
import { blank, blankAtoB, blankWords, permissionsSaid, secretSaid } from './coverage';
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
  /** The request with every word a step used blanked (coverage.ts): what is left was not understood. */
  rest: string;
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
  'shake off', 'do not', 'did not', 'does not', 'will not', 'must not', 'should not', 'could not', 'would not', 'need not', 'have not', 'has not', 'had not',
  'no need', 'instead of', 'rather than', 'forget about', 'forget the', 'without any'];
const FOLLOW = new Set(['also', 'and', 'then', 'now', 'plus', 'add', 'instead', 'but', 'actually', 'remove', 'without', 'no', 'dont', 'skip', 'drop', 'undo', 'change', 'make']);
/** "no" said just before a brick's words: a word of NEG among the three before, or a phrase of NEG_PHRASES among the
 *  five before, counting only from `from` (the end of the brick said before it: "don't watermark them, compress them"
 *  keeps Compress). */
function saysNo(ws: string[], nw: string[], at: number, from = 0): boolean {
  const a = Math.max(0, at - 3, from), b = Math.max(0, at - 5, from);
  /* "unprotect", "decrypt": the corrector reads the word inside it, which is the opposite */
  if (/^(?:un|de(?=c)|dis)/.test(nw[at] ?? '') && !/^(?:un|de|dis)/.test(ws[at] ?? '')) return true;
  if (ws.slice(a, at).some(w => NEG.has(w)) || nw.slice(a, at).some(w => NEG.has(w))) return true;
  const before = ` ${nw.slice(b, at).join(' ')} `;
  return NEG_PHRASES.some(p => before.includes(` ${p} `));
}
/** "no" said after a brick's words: "take the watermark off", "a password is not needed". */
function saysNoAfter(ws: string[], at: number, len: number, to: number): boolean {
  const after = ws.slice(at + len, Math.min(to, at + len + 4)), before = ws.slice(Math.max(0, at - 4), at);
  if (/^(?:is |are )?(?:not (?:needed|necessary|required|wanted)|unnecessary)/.test(after.join(' '))) return true;
  return before.some(w => /^(take|leave|turn|switch|get|cut|peel|rip|cross|throw|keep)$/.test(w)) && /^(?:(?:of|from) )?(?:(?:it|them|this) )?(off|away|out)$/.test(after.slice(0, 1).join(' ')) ;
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
/** Said after the pages: they are to go ("page 3 can go", "page 3 out"). */
const GOES = /^\s*(?:(?:can|could|should|must|may|has\s+to|have\s+to|needs?\s+to|is\s+to|are\s+to)\s+(?:go|leave|be\s+(?:removed|deleted|dropped|cut|taken|left|thrown|gone))|(?:is|are)\s+not\s+needed|out|away|off|gone)\b/;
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
      : !GOES.test(after) && !changers.length && (making || /(?:^\W*(?:please\s+)?|\b(?:only|just)\s+)(?:the\s+)?$/.test(before)) && !/\b(?:except|but|besides|than|from|without|not|remove|delete|drop|out|off|of)\s+(?:for\s+)?(?:the\s+)?$/.test(before);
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
const ON_THE_FILES = /\s+(?:(?:only|just)\s+)?(?:to|on|onto|in|at|across|over|for|from)\s+(?:(?:the\s+)?[^\s"“”]+\.(?:pdf|docx?|pptx?|xlsx?|odt|rtf|txt|md|html?|jpe?g|png)\b|(?:it|them|both)\b(?!\s+[A-Z])|(?:all\s+)?(?:of\s+)?(?:this|these|those|the|every|each|all|both|my|our)\s+(?:[\w-]+\s+){0,3}?(?:files?|pdfs?|pages?|documents?|copies|copy|ones|invoices?|receipts?|contracts?|scans?|top|bottom|middle|centre|center|corners?|left|right|background|front|back)\b|pages?\s+\d|(?:page\s+)?(?:top|bottom)\s+(?:left|right|centre|center)\b)/i;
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
  const q = /\b(?:called|named|name it|titled|call it|call them|call the \w+|rename(?:\s+(?:it|them|this|(?:the|this)\s+\w+))?(?:\s+(?:to|as))?|save (?:it )?as)\s+["“']([^"”']{1,80})["”']/i.exec(text);
  if (q) return q[1].trim();
  const m = /\b(?:called|named|name it|titled|call it|call them|call the \w+|rename(?:\s+(?:it|them|this|(?:the|this)\s+\w+))?(?:\s+(?:to|as))|rename\s+(?:it|them|this|(?:the|this)\s+\w+)(?!\s+(?:and|then)\b))\s+([^"”',;]+?)(?=$|[,;]|\.(?:\s|$)|\s+(?:then|with|into|as)\s)/i.exec(text);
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

const MY_NAME = /\bwith\s+(?:my|our|the|his|her)\s+(?:own\s+)?(?:company\s+)?name\s*[:,]?\s+["“]?(\p{Lu}[\p{L}'’.-]*(?:\s+\p{Lu}[\p{L}'’.-]*){0,3})/u;
/** Words to write across the pages, said without the word watermark: capitals, or words in quotes, or a known mark. */
function putSaid(text: string): { words: string; said: string } | null {
  const m = new RegExp(`\\b(?:put|write|print|place|type|stick|slap|have)\\s+(?:(?:the|a|an|big)\\s+)?(?:words?\\s+|text\\s+)?(?:["“]([^"”]{1,60})["”]|(\\p{Lu}[\\p{Lu}\\d]+(?:\\s+\\p{Lu}[\\p{Lu}\\d]*){0,4})|((?:${STAMPS.join('|')})))\\s+(?:in\\s+\\w+\\s+)?(?=(?:on|across|over|onto)\\b)`, 'u').exec(text.replace(/^\p{Lu}(?=\p{Ll})/u, c => c.toLowerCase()));
  return m ? { words: (m[1] ?? m[2] ?? m[3]).trim(), said: m[1] ?? m[2] ?? m[3] } : null;
}

export function watermarkText(text: string, ws: string[]): string | null {
  const w = writes(text, 'watermark');
  if (w) return w.words.toUpperCase();
  /* "put DRAFT on it", "write CONFIDENTIAL across every page", "with my name Ada Example" */
  const put = putSaid(text); if (put) return put.words.toUpperCase();
  const mine = MY_NAME.exec(text); if (mine) return mine[1].trim().toUpperCase();
  const caps = /\bwatermark(?:\s+(?:it|them|each|all|the\s+\w+|with))*\s+([A-Z][A-Z0-9 ]{2,30}?)(?=$|[,.;]|\s+(?:and|then|on)\b)/.exec(text);
  if (caps) return caps[1].trim();
  /* "watermark Top Secret": words in capitals each, as written, then in capitals like the rest */
  const title = /\bwatermark(?:\s+(?:it|them|each|all|the\s+\w+|with))*\s+([A-Z][\p{L}0-9'-]*(?:\s+[A-Z][\p{L}0-9'-]*){0,4})(?=$|[,.;]|\s+(?:and|then|on|in|at)\b)/u.exec(text);
  if (title && !KIND_WORDS[title[1].toLowerCase()] && !/^(?:PDFs?|These|Them|It|All|Each|Every|The)$/i.test(title[1])) return title[1].trim().toUpperCase();
  /* ("draft copy" is both words) */
  const at = ws.findIndex(x => STAMPS.includes(x));
  if (at < 0) return null;
  let to = at + 1; while (STAMPS.includes(ws[to])) to++;
  return ws.slice(at, to).join(' ').toUpperCase();
}

/** Said when a password was typed in the request: it is not kept, and not put in the plan. */
export const NO_SECRET = 'The password you typed is not kept. Type it again when the plan asks for it.';
/** Said when a name was asked for and no step gives one. */
export const noName = (n: string) => `Not part of this plan: the name “${n}”. The result keeps the name of its file.`;
/** Said when the pages were to become pictures. */
export const NO_PICTURES = 'Not part of this plan: making pictures. Open the file and choose PDF to images under Tools.';
const PICTURES = /\b(?:to|into|as)\s+(?:(?:an?|separate|single|some)\s+)*(?:jpe?gs?|pngs?|tiffs?|gifs?|images?|pictures?|photos?)\b/i;
/** Asked with care for how it looks: the lightest level is the one that keeps it. */
const GENTLY = /\b(?:slight(?:ly)?|(?:just\s+)?a\s+(?:bit|little)|light(?:ly)?|gently|not\s+too\s+(?:much|strong(?:ly)?|small)|(?:but\s+)?(?:not|n['’]?t|dont)\s+(?:much|a\s+lot)|as\s+little\s+as\s+(?:possible|you\s+can)|(?:but\s+)?(?:(?:without|not?|don['’]?t|do\s+not|never)\s+(?:los(?:e|ing|s)(?:\s+of)?|reduc(?:e|ing)|hurt(?:ing)?|ruin(?:ing)?)\s+(?:in\s+|any\s+|the\s+|its\s+|much\s+)*|keep(?:ing)?\s+(?:the\s+|its\s+|good\s+|full\s+)*)quality)\b/gi;
const STRONGLY = /\b(?:tiny|tini|smallest|maximum|max|strong|strongly|as\s+small(?:\s+as\s+(?:possible|you\s+can|it\s+gets))?|as\s+much\s+as\s+(?:possible|you\s+can)|very\s+small|a\s+lot|much)\b/gi;
const SIZE = /\b(?:(?:not|no)\s+(?:over|more\s+than|bigger\s+than|larger\s+than|above)|smaller\s+than|to|under|below|less\s+than|at\s+most|max(?:imum)?|within|up\s+to)\s+(?:about\s+|around\s+)?(\d+(?:[.,]\d+)?\s?(?:mb|kb|megabytes?|kilobytes?))\b(?:\s+(?:please|or\s+less))?/i;
/** What comes between two steps, where the words of one end and the next begins. */
const BETWEEN = /[,;.]|\b(?:and|then|but|plus|also)\b/gi;

export async function understand(text: string, ctx: Context = {}): Promise<Understood> {
  /* a password typed in the request is taken out before anything reads it */
  /* (every word taken out leaves its place, so what is blanked at the end stands where it stood in the request) */
  const room = (m: string) => ' '.repeat(m.length), typed = secretSaid(text), secret = !!typed || text.includes('••••');
  if (typed) text = text.slice(0, typed.at) + room(text.slice(typed.at, typed.at + typed.len)) + text.slice(typed.at + typed.len);
  text = text.replace(/•+/g, room);
  if (secret) text = text.replace(/\b(?:with|using|is|as|to|=|:)(?=\s*["“”']?\s*(?:$|["”'.,;]|and\b|then\b))/gi, room);
  /* "compress? no, number the pages": what comes after the "no" is what is asked */
  const second = /^(.+?)[?,.;-]\s*(?:no|wait|sorry|i\s+mean)\s*,\s*(.+)$/i.exec(text);
  if (second && !/^\W*(?:no|wait|sorry)\W*$/i.test(second[1])) { const u = await understand(second[2], ctx); if (u.steps.length && !u.followUp) return { ...u, rest: `${'|'.repeat(text.length - second[2].length)}${u.rest}` }; }
  /* "don't forget the page numbers" asks for them */
  text = text.replace(/\b(?:don['’]?t|do\s+not|never)\s+forget(?:\s+(?:to|about))?\b/gi, m => ' also'.padEnd(m.length));
  const saveAs = /\bsave(?:\s+(?:it|them|this))?\s+as\s+([^,;]{1,80}?\.(?:pdf|docx?|xlsx?|html?))\b/i.exec(text);
  if (saveAs) text = text.replace(saveAs[0], room);
  /* words to write on the pages are not part of the request: "saying Do not compress" asks for no Compress */
  const whole = text, wholeToks: Token[] = tokens(whole), written = { watermark: null as ReturnType<typeof writes>, stamp: null as ReturnType<typeof writes> };
  for (const of of ['watermark', 'stamp'] as const) if (wholeToks.some(t => t.word === of)) { const w = writes(whole, of); if (w) { written[of] = w; text = text.replace(w.said, room); } }
  /* "put DRAFT on it", "watermark it with my name Ada Example" */
  const put = !written.watermark && !wholeToks.some(t => t.word === 'stamp') ? putSaid(text) : null, mine = wholeToks.some(t => t.word === 'watermark') && !written.watermark ? MY_NAME.exec(text) : null;
  if (put) { written.watermark = put; text = text.replace(put.said, room); }
  else if (mine) { written.watermark = { words: mine[1].trim(), said: mine[0] }; text = text.replace(mine[0], room); }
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
  if (put && !hits.some(h => h.id === 'watermark')) hits.push({ id: 'watermark', at: Math.max(0, ws.findIndex(w => /^(put|write|print|place|type|stick|slap|have)$/.test(w))), len: 1 });
  /* "nobody can print", "allow printing but no copying": what the password is for */
  const told = permissionsSaid(text), limits = told && (hits.some(h => h.id === 'protect') || told.said.some(s => /\b(?:nobody|no\s*one|no-one|allow\w*|let|people|anyone|anybody|others|forbid|prevent|disallow|prohibit|permit|readers?|read[\s-]?only)\b/.test(s))) ? told : null;
  if (limits) {
    const from = text.toLowerCase().replace(/[‘’]/g, "'").indexOf(limits.said[0]), at = Math.max(0, tokens(text.slice(0, Math.max(0, from))).length);
    /* ("allow copying text" is not "make its text readable") */
    for (let i = hits.length - 1; i >= 0; i--) if (hits[i].id === 'ocr' && !/\b(ocr|searchable|search|recogni[sz]e|scan\w*)\b/i.test(text)) hits.splice(i, 1);
    if (!hits.some(h => h.id === 'protect')) hits.push({ id: 'protect', at: Math.min(at, Math.max(0, ws.length - 1)), len: 1 });
  }
  hits.sort((x, y) => x.at - y.at);
  const no = new Map<string, boolean>();
  hits.forEach((h, i) => {
    const prev = hits.slice(0, i).filter(p => p.at + p.len <= h.at).pop();
    /* "never compress or watermark them": the "no" reaches over "or" and "nor" */
    const between = prev ? ws.slice(prev.at + prev.len, h.at) : [];
    const joined = between.some(w => w === 'or' || w === 'nor') && between.every(w => /^(or|nor|the|them|it|those|these)$/.test(w));
    no.set(h.id, prev && joined ? !!no.get(prev.id) : (!(limits && h.id === 'protect') || h.len > 1 || ws[h.at] === 'password') && saysNo(ws, nw, h.at, prev ? prev.at + prev.len : 0) || saysNoAfter(ws, h.at, h.len, hits[i + 1]?.at ?? ws.length));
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
  if (has('combine') && has('reverse') && !/\bpages?\b/i.test(text)) found.splice(found.findIndex(f => f.id === 'reverse'), 1);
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
  if (has('rotate') && (has('booklet') || (has('paper') && !/\b(?:rotat|turn|straighten|flip|sideways|upside)/i.test(text)))) drop('rotate');
  /* a property's value is not what to make: "set the title to Final Report" */
  let said = text;
  if (has('metadata')) for (const k of ['title', 'author', 'subject'] as const) { const v = propertySaid(text, k); if (v) said = said.replace(v, ' '); }
  let targets = targetsSaid(said === text ? ws : tokens(said).map(t => t.word));
  /* "two pages on one sheet" is paper, not a workbook */
  if (/\bpages?\s+(?:per|on|to)\s+(?:one|a|each|every)?\s*sheet\b/i.test(text)) targets = targets.filter(x => x !== 'sheet');
  // "turn them into a spreadsheet" asks to combine even without the word
  if (!has('combine') && targets.some(x => x !== 'pdf')) found.push({ id: 'combine', at: ws.findIndex(w => TARGET_WORDS.some(([, ps]) => ps.includes(w))), len: 1 });
  if (!has('combine') && targets.includes('pdf') && /\b(one|single)\s+pdf\b/i.test(text)) found.push({ id: 'combine', at: ws.indexOf('pdf'), len: 1 });
  if (has('combine') && has('topdf') && !ws.includes('each')) drop('topdf');
  if (has('combine')) { drop('topdf'); }
  /* "make all PDFs smaller": they are PDFs already */
  if (/\bmake\s+(?:(?:all|the|my|this|that|these|those|each|every|both|our)\s+)*pdfs?\s+(?!(?:out|from|of|and|then|with|for|files?|copies|versions?)\b)[a-z]/i.test(text)) drop('topdf');
  if (!has('combine')) targets = targets.filter(x => x === 'pdf');
  if (has('compress') && has('secure') && !/\bsmall|compress|shrink|reduce/i.test(text)) drop('compress');

  const pictures = !has('combine') && PICTURES.test(text) && (has('topdf') || has('pages') || /\b(?:save|export|convert|turn)\b/i.test(text));
  if (pictures) { drop('topdf'); questions.push(NO_PICTURES); }

  found.sort((a, b) => a.at - b.at);
  /* "compress after rotating": the second one said comes first; so does the second in "before merging, compress" */
  const first2 = found.length > 1 && !pages.some && ((ws.slice(found[0].at + found[0].len, found[1].at).includes('after') && !/\bafter\s+that\b/i.test(text)) || (ws.slice(0, found[0].at).includes('before')));
  const heard = found.map(f => ({ said: toks.slice(f.at, f.at + Math.max(1, f.len)).map(t => t.said).join(' '), brick: labelOf(f.id) }));

  // the bricks, with settings from the wording
  const steps: WorkStep[] = [];
  /* where each word stands in the text, and the part of it that belongs to each step: "rotate right and add page numbers
     bottom left" turns right, and only right */
  const flat = text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"'), at0: number[] = [];
  { let p = 0; for (const t of toks) { const i = flat.indexOf(t.said, p); at0.push(i < 0 ? p : i); if (i >= 0) p = i + t.said.length; } }
  const endsAt = (i: number) => (at0[i] ?? 0) + (toks[i]?.said.length ?? 0), cut = found.map((f, k) => {
    if (!k) return 0;
    const from = endsAt(Math.max(0, found[k - 1].at + found[k - 1].len - 1)), to = at0[Math.max(0, f.at)] ?? 0;
    const m = to > from ? [...text.slice(from, to).matchAll(BETWEEN)].pop() : undefined;
    return m ? from + m.index : to;
  });
  let rest = text;
  const use = (r: RegExp) => { rest = blank(rest, r); }, word = (i: number) => { if (i >= 0 && toks[i]) rest = blankAtoB(rest, at0[i], endsAt(i)); };
  for (const [fi, f] of found.entries()) {
    const params = await defaults(f.id);
    const from = Math.min(cut[fi], text.length), to = Math.max(from, cut[fi + 1] ?? text.length), own = text.slice(from, to), lower = own.toLowerCase();
    /* the words of this step's own part that set something are used */
    const took = (r: RegExp) => { rest = rest.slice(0, from) + blank(rest.slice(from, to), new RegExp(r.source, 'gi')) + rest.slice(to); };
    /* a place on the page belongs to the step it was said with ("watermark DRAFT and page numbers at the top right") */
    const spot = cornerSaid(lower), PLACE = /\b(?:top|upper|bottom|lower|left|right|centre|center|middle|corner)\b/;
    const s: WorkStep = { step: f.id, params };
    switch (f.id) {
      case 'compress': {
        const gently = new RegExp(GENTLY.source, 'i').test(lower), size = SIZE.exec(own), plainly = size ? lower.replace(size[0].toLowerCase(), ' ') : lower;
        params.level = gently ? 'low' : new RegExp(STRONGLY.source, 'i').test(plainly.replace(/\bmuch\b/g, m => (/\bmuch\s+(?:smaller|lighter)\b/.test(lower) ? m : ' '))) ? 'high' : 'medium';
        if (size) questions.push(`Not part of this plan: a size of ${size[1]}. Compress has a level only: ${params.level as string} here.`);
        took(GENTLY); if (size) took(SIZE); took(STRONGLY);
        break;
      }
      case 'rotate':
        params.by = /-\s?90\b|\b(left|anti-?clockwise|counter-?clockwise|270)\b/.test(lower) ? 270 : /\b(upside|180)\b/.test(lower) ? 180 : 90;
        if (pages.turned) params.which = pages.turned; if (/\bonly (the )?landscape\b/.test(lower)) params.which = 'landscape'; if (/\bonly (the )?portrait\b/.test(lower)) params.which = 'portrait';
        took(/-\s?90\b|\bflip\b|\b(?:left|right|(?:anti-?|counter-?)?clockwise|270|180|90|upside|down|degrees?|sideways|landscape|portrait)\b/); if (params.which !== 'all' && params.which !== undefined) took(/\bonly\b/);
        break;
      case 'watermark': {
        const w = written.watermark?.words.toUpperCase() ?? watermarkText(own, toks.slice(fi ? f.at : 0, found[fi + 1]?.at).map(t => t.word)) ?? watermarkText(text, found.length === 1 || !has('stamp') ? ws : []); if (w) { params.text = w; rest = blankWords(rest, w); }
        const hue = new RegExp(`\\b(?:in|coloured|colored)\\s+(?:\\w+\\s+)?(${Object.keys(HUES).join('|')})\\b(?!\\s+and\\s+white)|\\b(${Object.keys(HUES).join('|')})\\s+(?:\\w+\\s+)?water\\s?mark`, 'i').exec(lower);
        if (hue) params.color = HUES[hue[1] ?? hue[2]];
        const see = /\b(\d{1,3})\s?%\s*(?:opacity|opaque|visible)?/.exec(lower); if (see && Number(see[1]) >= 5 && Number(see[1]) <= 100) params.opacity = Number(see[1]);
        if (/\btiled?\b|\brepeat/.test(lower)) params.layout = 'tile';
        else if (spot && spot.length === 1) params.layout = spot === 't' ? 'top' : spot === 'b' ? 'bottom' : 'center';
        else if (spot) { params.layout = spot[0] === 't' ? 'top' : 'bottom'; questions.push(`Not part of this plan: the corner. A watermark goes along the ${params.layout as string}.`); }
        took(/\b(?:in|coloured|colored)\s+(?=(?:\w+\s+)?(?:red|blue|green|black|gr[ae]y|orange|yellow|purple)\b)|\b\d{1,3}\s?(?:%|percent)|\b(?:opacity|opaque|visible|tiled?|repeat\w*)\b/);
        if (hue) took(new RegExp(`\\b(?:${hue[1] ?? hue[2]})\\b`)); if (spot) took(PLACE); if (written.watermark || w) took(/\b(?:saying|(?:that|which)\s+(?:says?|reads?)|(?:with\s+)?(?:the\s+)?(?:text|words?)|put|write|print|place|stick|slap|name)\b/);
        break;
      }
      case 'stamp': { const w = written.stamp?.words ?? stampSaid(toks); if (w) { rest = blankWords(rest, w); toks.forEach((t, i) => { if (t.fixed && w.split(' ').includes(t.word)) word(i); }); } if (written.stamp || w) took(/\b(?:saying|(?:that|which)\s+(?:says?|reads?)|(?:the\s+)?(?:text|words?)|mark(?:ed)?)\b/); took(/\b(?:(?:only|just)\s+)?(?:on\s+)?(?:the\s+)?first\s+page(?:\s+only)?\b|\bpage\s+(?:1|one)(?:\s+only)?\b/); if (/\b(?:top|bottom) (?:left|right)\b|\b(?:centre|center|middle)\b/.test(lower)) took(PLACE);
        if (/\b(?:every|each|all(?:\s+the)?)\s+pages?\b/.test(lower)) params.all = true;
        if (w) params.word = w[0].toUpperCase() + w.slice(1); if (/\btop left\b/.test(lower)) params.spot = 'tl'; else if (/\bbottom right\b/.test(lower)) params.spot = 'br'; else if (/\bbottom left\b/.test(lower)) params.spot = 'bl'; else if (/\b(centre|center|middle)\b/.test(lower)) params.spot = 'c'; break; }
      case 'numbers': {
        const from = new RegExp(`\\b(?:start(?:ing|s)?|begin(?:ning|s)?|first number)\\s+(?:(?:at|from|with|is|page|number|the)\\s+)*${NUM_RE}\\b|\\bnumber\\w*\\s+(?:\\w+\\s+){0,2}from\\s+(?:page\\s+)?${NUM_RE}\\b`).exec(lower), n = from?.[1] ?? from?.[2];
        /* "from page 3" leaves pages out, which Page numbers cannot do: nothing else is made of it */
        if (n !== undefined && /\bpage\b/.test(from![0])) questions.push('Not part of this plan: starting on a later page. Every page gets a number.');
        else if (n !== undefined) { params.start = NUM[n] ?? Number(n); rest = blankWords(rest, from![0]); }
        if (/\bpage\s+(?:1|n|x)\s+of\s+(?:n|x|y|\d+)\b/.test(lower)) took(/\bpage\s+(?:1|n|x)\s+of\s+(?:n|x|y|\d+)\b/); took(/\b(?:from|at|with|starting\s+(?:at|from|on))\s+(?:the\s+)?(?:page\s+(?:1|one)|first\s+page)\b/);
        if (spot === 'c') questions.push('Not part of this plan: the middle of the page. Page numbers go at the top or the bottom.');
        else if (spot) params.pos = spot.length === 1 ? `${spot}c` : spot;
        else { const side = /\b(?:on|to|at)\s+the\s+(left|right)\b/.exec(lower); if (side) { params.pos = `b${side[1][0]}`; took(PLACE); } }
        if (spot) took(PLACE);
        break;
      }
      case 'paper': { const p = /\b(a4|a3|a5|letter|legal)\b/.exec(lower); if (p) params.paper = p[1]; took(/\b(?:a[345]|letter|legal|paper|size)\b/); break; }
      case 'blank': params.where = /\b(start|beginning|front)\b/.test(lower) ? 'start' : /\b(each|every|after each|between)\b/.test(lower) ? 'each' : 'end'; took(/\b(?:start|beginning|front|end|between|(?:before|after)(?=\s+(?:each|every)\b))\b/); break;
      case 'pages': params.which = pages.keep ?? '1'; break;
      case 'protect':
        if (limits) for (const k of ['print', 'copy', 'edit'] as const) if (limits[k] !== undefined) params[k] = limits[k];
        break;
      case 'metadata': for (const k of ['title', 'author', 'subject'] as const) { const v = propertySaid(text, k); if (v) { params[k] = v; rest = blankWords(rest, v); } }
        /* only the author was said: the title stays as it is */
        if ((params.author || params.subject) && !propertySaid(text, 'title')) params.title = '';
        took(/\b(?:title|author|subject)\b|=/);
        break;
      case 'combine': {
        params.into = targets[0] ?? 'pdf';
        if (!targets.length) questions.push('Into what: one PDF, a web page, a Word document or a workbook? It makes one PDF for now.');
        const n = saveAs?.[1].trim() ?? nameSaid(text); if (n) params.name = n.replace(/\.(?:pdf|docx?|xlsx?|html?)$/i, '');
        if (/\bby (type|kind)\b/.test(text.toLowerCase())) { params.order = 'kind'; use(/\bby\s+(?:type|kind)(?:\s+of\s+file)?\b/gi); }
        if (/\b(?:alphabetical(?:ly)?|by\s+(?:file\s*)?name)\b/i.test(text)) use(/\b(?:in\s+)?(?:alphabetical(?:ly)?|by\s+(?:file\s*)?name)(?:\s+order)?\b/gi);
        if (/\b(full size|original size|do ?n.?t shrink|keep (the )?(full|original))\b/.test(text.toLowerCase())) { params.shrink = false; use(/\b(?:full|original)\s+size\b|\b(?:do\s*n.?t|do\s+not)\s+shrink\b|\bkeep\s+(?:the\s+)?(?:full|original)\b/gi); }
        for (const [id, ps] of TARGET_WORDS) if (targets.includes(id)) for (const p of ps) use(new RegExp(`\\b${p.replace(/ /g, '\\s+')}s?\\b`, 'gi'));
        use(/\b(?:instead\s+of|rather\s+than)\s+(?:(?:a|an|the|one)\s+)?(?:\w+\s+)?(?:pdfs?|pages?|sheets?|spreadsheets?|workbooks?|documents?|docs?|files?|html|excel|word|tables?)\b/gi);
        break;
      }
    }
    // "only the pictures", "the first 10 files"
    /* "only the pictures and the Word files", "only PDFs or scans": every kind said after "only" */
    const only = /\bonly\s+((?:(?:the|and|or|my|,)\s*)*[a-z]+(?:\s*(?:,|and|or)\s*(?:the\s+)?[a-z]+(?:\s+(?:files?|documents?))?)*)/.exec(lower);
    if (only && f.id !== 'combine') {
      const kindOf = (w: string) => KIND_WORDS[w] ?? KIND_WORDS[w.replace(/s$/, '')] ?? KIND_WORDS[w.replace(/es$/, '')];
      const ks = [...new Set(only[1].split(/[\s,]+/).map(kindOf).filter(Boolean))];
      if (ks.length) { s.only = ks as NonNullable<WorkStep['only']>; took(/\bonly\b/); }
    }
    const first = new RegExp(`\\bfirst\\s+${NUM_RE}\\s+(?:files?|documents?|pdfs?|photos?|pictures?|images?|scans?|receipts?|invoices?)\\b`).exec(lower);
    if (first && steps.length === 0) s.first = NUM[first[1]] ?? Number(first[1]);
    if (first && steps.length === 0) rest = blankWords(rest, first[0]);
    steps.push(s);
  }
  if (first2) { steps.splice(0, 2, steps[1], steps[0]); use(/\b(?:after|before)\b/gi); }
  /* "merge the first page of each": the page is taken from each file before they are put together */
  const ofEach = /\bpages?(?:\s+[\d,\s-]+)?\s+(?:only\s+)?(?:of|from|in)\s+(?:each|every|all|both|the\s+(?:files|pdfs|documents|two)|these|them)\b/i.test(text);
  if (ofEach && has('pages') && has('combine')) { const i = steps.findIndex(s => s.step === 'pages'); steps.unshift(...steps.splice(i, 1)); }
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
  if (others && !pictures && firstPdfOnly >= 0 && (firstMake < 0 || firstMake > firstPdfOnly)) {
    out.splice(0, 0, { step: 'topdf', params: {} });
    notes.push(`Added Make PDFs at the top: ${labelOf(out[firstPdfOnly + 1].step)} works on PDFs, and some of your files are pictures or documents.`);
  }

  // the words used: those of the bricks asked for or turned down, and what tells of the pages, the name and the order
  for (const s of limits?.said ?? []) rest = blankWords(rest, s);
  const GLUED = /^(?:to|on|the|as|is|it|them|first|last|only|keep|remove|delete|no|without|read|make|each|into|one|up|down|of|all|with|page|pages|text|order|name)$/;
  const wordsFor = (id: string) => new Set((BRICK_PHRASES.find(([b]) => b === id)?.[1] ?? []).flatMap(p => p.split(' ')).filter(w => !GLUED.test(w)));
  for (const id of new Set([...steps.map(s => s.step), ...dropped, ...(put ? ['watermark'] : []), ...(has('combine') ? ['topdf'] : [])])) { const own = wordsFor(id); toks.forEach((t, i) => { if (own.has(t.word) || own.has(t.word.replace(/s$/, ''))) word(i); }); }
  for (const h of hits) {
    if (h.id === 'pages' || (h.id === 'rotate' && has('paper') && !has('rotate') && !dropped.has('rotate')) || (h.id === 'reverse' && !steps.some(s => s.step === 'reverse') && !dropped.has('reverse'))) continue;
    for (let i = h.at; i < h.at + h.len; i++) word(i);
    if (h.id === 'reverse' || h.id === 'nocomments' || h.id === 'secure') { if (steps.some(s => s.step === h.id)) use(/\b(?:order|last\s+to\s+first|remove|delete|strip|without|no|hidden|personal|any|safely?)\b/gi); }
    if (!no.get(h.id)) continue;
    /* the "no" that took it out */
    for (let i = Math.max(0, h.at - 5); i < h.at; i++) if (NEG.has(ws[i]) || NEG.has(nw[i]) || /^(?:do|need|needs|instead|rather|than|forget|about|take|taking|leave|leaving|turn|switch|get|rid|off|out|away|not)$/.test(nw[i])) word(i);
    for (let i = h.at + h.len; i < Math.min(ws.length, h.at + h.len + 4); i++) if (/^(?:off|out|away|not|needed|necessary|required|wanted|unnecessary)$/.test(nw[i])) word(i);
  }
  for (const l of ctx.lessons ?? []) if (steps.some(s => s.step === l.brick)) word(ws.indexOf(l.word));
  if (limits) use(/\b(?:but|only)\b/gi);
  if (stampAt >= 0 && steps.some(s => s.step === 'stamp')) word(stampAt);
  if (pages.keep && steps.some(s => s.step === 'pages')) {
    const kept = new Set(pages.keep.match(/\d+|last/g) ?? []);
    use(new RegExp(`\\b(?:only|just|keep|keeping|extract|extracting|retain|take|leave|pages?|through|(?:and\\s+)?(?:remove|delete|drop|discard|lose)\\s+(?:all\\s+)?(?:of\\s+)?(?:the\\s+)?(?:rest|others|other\\s+pages|remaining))\\b`, 'gi'));
    toks.forEach((t, i) => { const w = t.said.toLowerCase(), n = NTH[w] ?? (NUM[w] !== undefined ? String(NUM[w]) : /^\d+(?:st|nd|rd|th)?$/.test(w) ? String(parseInt(w)) : null); if ((n !== null && (kept.has(n) || w === 'first')) || (/^\d+-(?:\d+|last)$/.test(w) && w.split('-').every(x => kept.has(x)))) word(i); });
  }
  /* (Remove comments keeps the links by itself) */
  if (steps.some(s => s.step === 'nocomments')) use(/\b(?:but\s+|and\s+)?(?:keep|leave)\s+(?:the\s+|my\s+)?links\b/gi);
  if (steps.some(s => s.step === 'reverse')) use(/\border\b/gi);
  if (followUp) { if (FOLLOW.has(ws[0]) || NEG.has(nw[0])) word(0); use(/\b(?:instead|actually)\b/gi); }
  /* "first compress, then merge", "only compress it": said of the steps, not of the files */
  if (steps.length) use(/^[^\w|]*(?:please\s+)?(?:first|only|but)\b|\bfirst\b(?=\s*(?:,|and\b|then\b))/gi);
  /* what people add that the step does anyway: who may open a file with a password, "but keep it readable", "nothing else".
     "only", "nobody" and "keep" limit a request everywhere else */
  const does = (id: string) => out.some(s => s.step === id), END = '(?=\\s*(?:$|[.!?]|\\band\\b|\\bthen\\b))';
  if (does('protect')) {
    use(/\b(?:(?:so|such)\s+)?(?:that\s+)?(?:only\s+(?:(?!print|cop(?:y|ies)|edit|chang)[\p{L}'’]+\s+){1,5}?can|(?:nobody|no\s?one|none|others|strangers|(?:other\s+)?people)(?:\s+else)?\s+(?:can|could|can['’]?t|cannot|may)|(?:they|others)\s+can['’]?t)\s+(?:open|read|see|view|access|get\s+into)(?:\s+(?:it|them|this|these))?(?![\p{L}])/giu);
    if (limits) use(/\b(?:can['’]?t|cannot|can\s+not)\s+(?:be\s+)?(?:print|cop(?:y|i)|edit|chang|modif|alter)\w*/gi);
  }
  if (does('compress')) use(/\b(?:but\s+|and\s+)?(?:(?:still\s+)?keep(?:ing)?\s+(?:(?:it|them|the\s+(?:text|words|pictures|images))\s+)?(?:still\s+)?(?:readable|legible|sharp|clear|(?:the\s+|a\s+|its\s+)?(?:good\s+)?quality)|(?:not|never)\s+(?:too\s+)?(?:blurry|blurred|fuzzy)|(?:without|not)\s+(?:losing|ruining|hurting)\s+(?:the\s+|any\s+|too\s+much\s+|much\s+)?quality)\b/gi);
  if (does('secure')) use(/\bout\b(?!\s+of\b)/gi);
  if (does('combine') || does('numbers')) use(new RegExp(`\\b(?:(?:but|and)\\s+)?keep(?:ing)?\\s+(?:the\\s+|their\\s+|all\\s+(?:the\\s+)?)?bookmarks\\b|\\bin\\s+(?:(?:this|that|the\\s+same)\\s+)?order${END}`, 'gi'));
  if (out.length) {
    use(/\b(?:and\s+|but\s+)?(?:nothing\s+(?:else|more)|(?:leave|keep)\s+(?:the\s+rest|everything\s+else)\s+(?:as\s+(?:it\s+)?is|alone|unchanged|the\s+same)|(?:over|once)\s+again|one\s+last\s+time)\b/gi);
    /* "at the bottom only": of a word that was used */
    use(new RegExp(`(?<=\\|\\s{1,3})only${END}`, 'gi'));
    /* "out of this file", but not what is taken or left out of it */
    if (!/\b(?:take|taking|leave|leaving|keep|keeping|cut|pull|get|drop)\b/i.test(rest)) use(/\bout\s+of\s+(?=(?:this|these|those|them|it|my|the|all|your|our)\b)/gi);
  }
  /* what it is for, and that the file given stays */
  use(/\bbefore\s+(?:i|we|sending|sharing|you)\b[^,;.]*|\b(?:but\s+|and\s+)?keep(?:ing)?\s+(?:the\s+|my\s+)?originals?(?:\s+files?)?\b(?!\s+(?:size|name))/gi);
  const called = saveAs?.[1].trim() ?? nameSaid(text);
  if (called) {
    rest = blankWords(rest, called); use(/\b(?:called|named|name|titled|call|rename|save(?=\s+(?:it\s+)?as\b))\b/gi);
    if (!out.some(s => s.step === 'combine') && !has('metadata')) questions.push(noName(called));
  }
  if (secret) { questions.push(NO_SECRET); use(/\b(?:password|passcode|passphrase)\b/gi); }

  if (!out.length && !pages.some) questions.push('What should happen to the files? For example: “make them searchable and smaller”, or “combine them into a web page”.');
  const name = (out.find(s => s.step === 'combine')?.params.name as string | undefined) ?? (called || (secret || put || mine ? text : whole).trim().replace(/\s+/g, ' ').slice(0, 48) || 'My flow');
  return { steps: out, heard, fixed, questions, notes, name: String(name), followUp, rest, ...(pages.some ? { somePages: changers.length ? 'change' as const : 'unknown' as const } : {}) };
}
