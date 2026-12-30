// What of a request no step took in. A plan is only as good as the words it read: "compress all except beta" run as
// "compress" does the opposite of what was asked. understand.ts blanks the words each step used; what is left here is
// either small talk, or named on the card ("Not understood: ..."). A word that limits or turns a request round (not,
// except, instead, only, first, a page number) and was used by nothing means the plan is a guess: it has no Run.
import { KIND_WORDS } from './words';

/** What a blanked letter becomes: it is no part of a word, so what was apart stays apart. */
const GONE = '|';
/** `text` with every match of `r` blanked, at the same length. */
export const blank = (text: string, r: RegExp): string => text.replace(r, m => GONE.repeat(m.length));
/** `text` with the characters from `a` to `b` blanked. */
export const blankAtoB = (text: string, a: number, b: number): string => text.slice(0, a) + GONE.repeat(Math.max(0, b - a)) + text.slice(b);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** `text` with the words `said` blanked, where they stand as words of their own. */
export const blankWords = (text: string, said: string): string => (said.trim() ? blank(text, new RegExp(`(?<![\\p{L}\\p{N}])${escape(said.trim()).replace(/['’]/g, "['’]")}(?![\\p{L}\\p{N}])`, 'giu')) : text);

/** Words that ask, point or are polite, and change nothing. Add a word here when a plain request names it as not
 *  understood; never one that limits, counts or turns round. */
const FILLER = new Set(('a an the this that these those it its them they he she we us our i me my mine you your yours im id ill ive youre were is are am be been was do does did done doing go going gonna get got getting have has had let lets ' +
  'to of in on at by for from with into onto as and or so then than also too plus well again now next finally please pls plz kindly thanks thank thx cheers hi hello hey ok okay yes yeah yep sure switch right_ great nice good ' +
  'can could would will shall should may might must want wants wanted like need needs needed wish help try make makes making made put puts add adds adding give gives use using apply set sets insert include includes including run create build produce do_ take turn change convert save show ' +
  'all every each both whole entire everything everybody just simply really quickly quick fast easy here there thing things stuff some any bit lot lots way kind sort type same time when_ how what which_ ' +
  'file files document documents doc docs pdf pdfs page pages copy copies version result results output new one ones tab tabs open opened current sheet_ number_ name_ word_ mb kb format formats text side sides colour color letters across over_ onto along ' +
  'two three four five set_ up down_ while because since if_ cover_ today tomorrow later soon asap').split(/\s+/).filter(w => w && !w.endsWith('_')));
/** Words that limit a request or turn it round. One of these that nothing used makes the plan a guess. */
const LIMITS = new Set(('no not none never nor neither without except excepting excluding exclude but only instead rather off out remove removing delete deleting drop skip skipping omit avoid stop unless until besides minus nobody nothing noone ' +
  'dont didnt doesnt cant cannot wont shouldnt shant mustnt neednt wouldnt couldnt isnt arent wasnt aint undo cancel lose losing leave leaving keep keeping ' +
  'first second third fourth fifth sixth seventh eighth ninth tenth last final latest newest oldest previous before after behind front beginning start end half quarter twice double reverse reversed reversing order swap backwards backward sort sorted alphabetical alphabetically date ' +
  'odd even other others rest remaining separate separately individual individually split own per between under over above below less more fewer least most maximum minimum exactly ' +
  'left right top bottom middle clockwise anticlockwise counterclockwise portrait landscape bigger larger replace replaced replacing overwrite original originals twice').split(' '));
/** Said just before a word for a kind of file, it is what is to be made, not the files. */
const MAKES = /\b(?:into|to|as|in)\s+(?:(?:a|an|some|separate|single)\s+)?$/i;

export interface Unread {
  /** The words nothing used, as said, in order. */
  words: string[];
  /** One of them limits the request or turns it round: what would run is a guess. */
  guess: boolean;
}
/** The words left in a request after the steps blanked theirs. */
export function unreadIn(rest: string, /** the request as said */ whole = rest): Unread {
  const got: { said: string; limit: boolean; but: boolean }[] = [];
  /* "this invoice", "these contracts": the files on screen, by what they are */
  const text = blank(rest.replace(/[‘’]/g, "'"), /\b(?:this|these|that|those)\s+(?:invoice|receipt|contract|statement|report|form|bill|lease|agreement)s?\b/gi);
  for (const m of text.matchAll(/-?[\p{L}\p{N}][\p{L}\p{N}/%.'-]*/gu)) {
    const said = m[0].replace(/[.'-]+$/, ''), w = said.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/'/g, '');
    if (!w) continue;
    const kind = KIND_WORDS[w] ?? KIND_WORDS[w.replace(/s$/, '')];
    /* "save it as jpg": a kind of file to make that nothing makes */
    if (kind && MAKES.test(text.slice(0, m.index)) && !/^(?:pdfs?|files?|documents?)$/.test(w)) { got.push({ said, limit: true, but: false }); continue; }
    if (FILLER.has(w) || kind) continue;
    /* "convert to grayscale": what it is to become is not known */
    const becomes = /\b(?:to|into|as)\s+(?:(?:a|an)\s+)?$/i.test(text.slice(0, m.index)) && /\b(?:convert|turn|export|translate|change|save|make)\b/i.test(whole.slice(0, m.index));
    got.push({ said, limit: becomes || LIMITS.has(w) || /\d/.test(w), but: w === 'but' });
  }
  /* "but" alone only joins two things that were both read */
  const real = got.filter(x => !x.but);
  const words = got.filter((x, i) => !x.but || got.slice(i + 1).some(y => !y.but));
  return { words: [...new Set((real.length ? words : []).map(x => x.said))], guess: real.some(x => x.limit) || words.some(x => x.but) };
}

/** The line on the card for words nothing used. */
export const NOT_READ = 'Not understood: ';
export const notRead = (u: Unread): string => `${NOT_READ}${u.words.slice(0, 12).join(', ')}.${u.guess ? ' Say it another way, or change the steps yourself.' : ''}`;

/* a password said after the word for it; words of the sentence are not one ("a password and compress it") */
const NOT_SECRET = /^(?:and|or|to|so|for|on|onto|in|it|its|them|this|that|these|those|the|a|an|please|pls|then|also|too|as|of|is|are|with|without|which|when|before|after|but|protect\w*|protection|if|from|by|at|again|now|all|each|every|everything|only|just|instead|needed|required|not|no|off|me|my|i|we|you|nobody|someone|people|please|compress\w*|merge|watermark|stamp|number|rotate|page|pages|file|files|pdf|pdfs|document|documents|lock\w*|field|fields)$/i;
/* what begins no password: "the password is needed", "add password on it" */
const NO_PHRASE = '(?:needed|required|missing|wrong|optional|not|for|on|onto|in|with|without|and|or|so|too|also|well|soon|before|after|when|if|please|protect\\w*)\\b';
/* where a password of several words ends: the next thing asked, the file it is for, or the end of the sentence */
const GOES_ON = '(?=\\s+(?:(?:and|then|so|but|before|after|that)\\s+(?:then\\s+|also\\s+|please\\s+)?)?(?:compress|merge|combine|split|rotate|make|save|send|export|convert|watermark|stamp|number|sign|clean|remove|delete|add|redact|encrypt|lock|protect|flatten|ocr|extract|allow|let|email|share|print|rename|reduce|shrink|crop|block|nobody|no\\s+one|only|don[\u2019\']?t|do\\s+not)\\b|\\s+(?:on|to|for|in|onto|with)\\s+(?:(?:the|this|that|these|those|all|every|each|my|both|of)\\s+)*(?:\\w+\\s+)?(?:it|them|files?|pdfs?|documents?|copy|copies|results?|reports?)\\b|\\s+(?:please|thanks?|thank\\s+you)\\b|\\s*[,;](?:\\s|$)|\\s*[.!?]+(?:\\s|$)|\\s*[|"\u201c\u201d]|\\s*$)';
const SECRET = [
  /\bpass(?:word|code|phrase)\s*(?:(?:is|as|to|be|should be|will be|of|called|=|:)\s+|[:=]\s*)["“']([^"”']{1,80})["”']/i,
  /\bpass(?:word|code|phrase)\s+["“']([^"”']{1,80})["”']/i,
  /* "use hunter2 as the password" */
  /\b(?:use|with|using|set|put|take|make|enter|type)\s+["“'‘]?((?:(?!\b(?:use|using|with|set|put|take|make|enter|type|password|passcode|passphrase)\b)[^,;"“”|])+?)["”'’]?\s+(?:as|for|to\s+be)\s+(?:(?:the|a|its|my|our|their|your)\s+)?(?:new\s+)?pass(?:word|code|phrase)(?=\s*(?:$|[,;.!?]|\b(?:and|then|so|on|to|for|of|please)\b))/i,
  /* "password is my secret phrase", "with password my secret phrase": all of it, to where the request goes on */
  new RegExp(`\\bpass(?:word|code|phrase)\\s*(?:(?:is|as|be|should be|will be|=|:)\\s+|[:=]\\s*)(?!${NO_PHRASE})(\\S.*?)${GOES_ON}`, 'i'),
  new RegExp(`\\b(?:set|change|make)\\s+(?:(?:the|its|a|my)\\s+)?pass(?:word|code|phrase)\\s+to\\s+(?!${NO_PHRASE})(\\S.*?)${GOES_ON}`, 'i'),
  new RegExp(`\\b(?:with|using|use|set|add|put)\\s+(?:the\\s+)?pass(?:word|code|phrase)\\s+(?!${NO_PHRASE}|(?:to|as|is|of)\\b)(\\S.*?)${GOES_ON}`, 'i'),
  /\bpass(?:word|code|phrase)\s*(?:(?:is|as|to|be|should be|will be|of|=|:)\s+|[:=]\s*)?([^\s,;"“”|]+)/i,
  /\b(?:password[\s-]+protect|protect|lock|encrypt)\s+(?:(?:it|them|this|these|all|everything|the\s+\w+|this\s+\w+)\s+)?(?:with|using)\s+(?!(?:a|an|the|my|our|some|one)\s)(?!pass(?:word|code|phrase)\b)["“']?([^",;“”|]+?)["”']?(?=\s+(?:and|then|so|but|before|after)\b|[,;]|\s*$)/i,
];
/** A password typed in a request to protect a file, and where it stands; null when none is. A question about one
 *  ("what is the wifi password") has none. */
export function secretSaid(text: string): { at: number; len: number } | null {
  if (/^\W*(?:what|which|where|who|when|how|why|find|show|is|are|does|do)\b/i.test(text) || !/\b(?:protect|lock|encrypt|add|set|put|use|with|give|password[\s-]+(?:is|protect))\b|\bpass(?:word|code|phrase)\s*[:=]|^\W*pass/i.test(text)) return null;
  for (const r of SECRET) {
    const m = r.exec(text);
    if (!m) continue;
    const word = m[1].replace(/[.!?]+$/, '');
    if (!word || word.split(/\s+/).every(w => NOT_SECRET.test(w)) || /^[•*]+$/.test(word)) continue;
    const at = m.index + m[0].lastIndexOf(m[1]);
    return { at, len: m[1].length };
  }
  return null;
}
/** The request with a typed password covered, for the chat, which is kept: a password never is. */
export function coverSecret(text: string): string {
  for (let i = 0; i < 3; i++) { const s = secretSaid(text); if (!s) break; text = `${text.slice(0, s.at)}••••${text.slice(s.at + s.len)}`; }
  return text;
}

/** What a protected file may still be used for, as said: "nobody can print", "allow printing but no copying". Null when
 *  nothing is said about it. */
export function permissionsSaid(text: string): { print?: boolean; copy?: boolean; edit?: boolean; said: string[] } | null {
  const t = text.toLowerCase().replace(/[‘’]/g, "'"), said: string[] = [], out: { print?: boolean; copy?: boolean; edit?: boolean } = {};
  const DO: Record<'print' | 'copy' | 'edit', string> = { print: 'print(?:ing|ed|able)?', copy: '(?:copy(?:ing)?|copied|copyable)(?:\\s+(?:the\\s+|any\\s+)?(?:text|pictures|images|content|contents|from\\s+it))?', edit: '(?:edit(?:ing|ed|able|s)?|chang(?:e|es|ed|ing)|modif(?:y|ied|ying|ication)|alter(?:ed|ing)?)' };
  const ANY = `(?:${Object.values(DO).join('|')})`, LIST = `(?:${ANY}(?:\\s+(?:it|them|this|anything))?)(?:\\s*(?:,|or|and|nor|/|,\\s*or|,\\s*and)\\s*(?:to\\s+)?${ANY}(?:\\s+(?:it|them|this|anything))?)*`;
  const who = '(?:nobody|no\\s*one|no-one|none|no\\s+(?:other\\s+)?(?:people|person|reader))', them = '(?:they|people|others|anyone|anybody|readers?|somebody|someone|you|it|them|everyone|everybody)';
  const never = [
    `\\b${who}\\s+(?:can|could|may|is\\s+able\\s+to|should|will)(?:\\s+be\\s+able\\s+to)?\\s+(?:be\\s+)?(${LIST})`,
    `\\b${them}\\s+(?:can't|cannot|cant|can\\s+not|may\\s+not|couldn't|mustn't|must\\s+not|should\\s+not|shouldn't|won't)(?:\\s+be)?(?:\\s+able\\s+to)?\\s+(${LIST})`,
    `\\b(?:no|without|not|don't\\s+allow|do\\s+not\\s+allow|dont\\s+allow|don't\\s+let\\s+${them}|do\\s+not\\s+let\\s+${them}|dont\\s+let\\s+${them}|disallow|forbid|prevent|block|stop|disable|deny|prohibit|ban|not\\s+allow(?:ing)?|against|turn\\s+off|switch\\s+off)\\s+(?:any\\s+|all\\s+|${them}\\s+(?:from\\s+)?|from\\s+(?:being\\s+)?|be\\s+|to\\s+|the\\s+)*(${LIST})(?:\\s+(?:allowed|please))?`,
    '\\b(read[\\s-]?only)\\b',
  ], may = [
    `\\b(?:(?:only|just)\\s+)?(?:allow|allowing|permit|enable|let\\s+${them})\\s+(?:only\\s+)?(?:${them}\\s+)?(?:to\\s+)?(${LIST})(?:\\s+only)?`,
    `\\b${them}\\s+(?:can|may|could)(?:\\s+still)?(?:\\s+only)?\\s+(${LIST})(?:\\s+only)?`,
    `\\b(only\\s+${LIST})(?:\\s+(?:is\\s+|should\\s+be\\s+)?allowed)?`,
  ];
  const take = (list: string[], v: boolean, from: string) => {
    let rest = from;
    for (const r of list) for (const m of from.matchAll(new RegExp(r, 'g'))) {
      if (rest.slice(m.index, m.index! + m[0].length) !== m[0]) continue;
      const g = m[1], only = /\bonly\b/.test(m[0]) && v;
      if (/^read/.test(g)) { out.copy ??= false; out.edit ??= false; }
      for (const k of ['print', 'copy', 'edit'] as const) if (new RegExp(`\\b${DO[k]}\\b`).test(g)) out[k] ??= v; else if (only) out[k] ??= false;
      said.push(m[0]); rest = blankAtoB(rest, m.index!, m.index! + m[0].length);
    }
    return rest;
  };
  /* (the "no" ones first: "do not allow printing" is not "allow printing") */
  take(may, true, take(never, false, t));
  return said.length ? { ...out, said } : null;
}
