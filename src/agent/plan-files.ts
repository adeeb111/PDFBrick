// Which files a plan is for, and whether a request goes on from the plan before it. The files open in the app count as
// much as indexed ones: "compress this file" is the file on screen, "merge these two files" the ones open. A plan before
// is added to only while it is the last thing said, not yet run, not old, and no other files came: a step left over from
// another request (Keep pages) would change files it was never meant for.
import type { Cite, Msg, Reply } from './chat';
import type { WorkStep } from '../workflow/steps';
import { TAB, tabOf } from './open-tabs';
import { blank, blankAtoB } from './coverage';

type Plan = Extract<Reply, { kind: 'plan' }>;
/** A file open in a tab, by the name shown for it. */
export interface OpenFile { id: string; name: string }

/** How long a plan can still be added to. */
const FRESH = 10 * 60_000;

/** The plan a new message may go on from, or null. `msgs`: the chat, the new message last. */
export function planBefore(msgs: Msg[], o: { now: number; /** files came with the new message */ newFiles: boolean; open: OpenFile[]; front: string | null }): { id: string; plan: Plan } | null {
  if (o.newFiles) return null;
  const m = msgs.slice(0, -1).at(-1), r = m?.reply;
  if (!m || m.who !== 'pb' || m.ran || m.off || o.now - m.at > FRESH) return null;
  const at = r?.kind === 'multi' ? r.parts.findIndex(x => x.reply.kind === 'plan') : -1;
  const plan = r?.kind === 'plan' ? r : r?.kind === 'multi' ? r.parts[at]?.reply : undefined;
  if (plan?.kind !== 'plan' || !plan.steps.length) return null;
  /* it was for files open here: another one is in front now, or one of them is closed */
  const inTabs = plan.files.filter(f => tabOf(f.path)), tabs = inTabs.map(f => tabOf(f.path)!);
  if (inTabs.some(x => !o.open.some(f => f.id === tabOf(x.path) && f.name === x.name)) || (tabs.length === 1 && o.front !== null && tabs[0] !== o.front && o.open.length > 1)) return null;
  return { id: r!.kind === 'multi' ? `${m.id}#${at}` : m.id, plan };
}

/** The steps of a plan that the request itself did not ask for (from the plan before, or a flow run earlier). */
export const notAsked = (steps: WorkStep[], own: WorkStep[]): WorkStep[] => steps.filter(s => !own.some(x => x.step === s.step));

const plain = (s: string) => ` ${s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
const stem = (n: string) => plain(n.replace(/\.[a-z0-9]{1,6}$/i, ''));
const KIND = '(?:files?|pdfs?|documents?|docs?|invoices?|receipts?|contracts?|leases?|scans?|photos?|pictures?|images?|reports?|statements?|letters?|spreadsheets?|sheets?|slides?|decks?|bills?|forms?)';

/* words too common in a request to be a file by themselves: "add a watermark" is not watermark.pdf */
const COMMON = new Set(('file files page pages document documents open this that these those them with into from make add combine merge compress rotate watermark stamp numbers number password ' +
  'protect convert small smaller title author subject word excel sheet text name first last only keep remove delete save print copy').split(' '));
/** A name said in passing cannot be told from the sentence unless it has a word of its own, of four letters or more
 *  ("a.pdf" is not the "a" of "make a pdf smaller"). A script with short words needs two letters. */
const distinctive = (n: string) => stem(n).split(' ').some(w => (/\p{L}{4,}/u.test(w) && !COMMON.has(w)) || /[^\p{Script=Latin}\P{L}]{2,}/u.test(w));
/** True when the whole file name with its ending is said: "a.pdf". */
const saidWhole = (text: string, n: string): boolean => {
  const t = text.toLowerCase(), name = n.toLowerCase();
  for (let at = t.indexOf(name); at >= 0; at = t.indexOf(name, at + 1)) if (!/[\p{L}\p{N}_-]/u.test(t[at - 1] ?? ' ') && !/[\p{L}\p{N}_-]/u.test(t[at + name.length] ?? ' ')) return true;
  return false;
};
/** The open files named in a request: by the whole name with its ending, or by all the words of a name that has a
 *  distinctive one ("the lease and the amendment"). */
export function namedOpen(text: string, open: OpenFile[]): OpenFile[] {
  const t = plain(text), whole = open.filter(f => (/\.[a-z0-9]{1,6}$/i.test(f.name) && saidWhole(text, f.name)) || (distinctive(f.name) && t.includes(stem(f.name))));
  /* "lease 2026" is that file, not also the one called "lease" */
  return whole.filter(f => !whole.some(g => g !== f && stem(g.name) !== stem(f.name) && stem(g.name).includes(stem(f.name)) && !plain(t.replace(stem(g.name), ' ')).includes(stem(f.name))));
}

/** True when a request names an open file the plan before was not for ("also number the lease"). */
export const namesAnother = (text: string, was: Plan, open: OpenFile[]): boolean => namedOpen(text, open).some(f => !was.files.some(x => x.name === f.name));

/** True when a request names files by something else than being open ("the March invoices", "everything from Northwind"). */
export function namesOthers(text: string): boolean {
  const t = text.toLowerCase().replace(/["“][^"”]*["”]/g, ' ');
  const m = new RegExp(`\\b(?:the|my|our|all|every|each|any)\\s+((?:[\\p{L}\\p{N}'’&-]+\\s+){1,4}?)${KIND}\\b`, 'u').exec(t);
  const words = (m?.[1] ?? '').split(/\s+/).filter(w => w && !/^(?:the|of|my|our|these|those|this|open|opened|current|whole|entire|two|three|four|five|both|all|other|pdf|word|excel|to|into|one|single|a|an|on|in)$/.test(w));
  if (m && words.length) return true;
  return new RegExp(`\\b(?:${KIND}|everything|anything|ones)\\s+(?:from|by|about|named|called|dated|over|under|since|before|after)\\s+(?!this\\b|here\\b|it\\b|that\\b|i\\b|we\\b|\\p{L}+ing\\b)\\p{L}`, 'u').test(t);
}

/** The open files a request with no other files is for: those it names, else all of them ("these files", "merge
 *  them"), else the one in front. Empty when it names others, or when which one is meant cannot be known. */
export function openFor(text: string, open: OpenFile[], front: string | null, /** the plan puts files together */ joins = false): OpenFile[] {
  if (!open.length) return [];
  const said = whereNamed(text, open), out = said.filter(s => s.not).map(s => s.file), named = said.filter(s => !s.not).map(s => s.file);
  if (named.length) return joins ? inOrder(text, said.filter(s => !s.not)).files : named;
  /* "compress all except beta.pdf": all the others */
  if (out.length) { const t = blankSaid(text, said); return (/\b(?:all|every|everything|each|rest|others?|these|them|files|pdfs|documents)\b/i.test(t) || joins ? open : openFor(t.replace(/\|+/g, ' '), open, front, joins)).filter(f => !out.includes(f)); }
  if (namesOthers(text)) return [];
  const t = text.toLowerCase(), one = open.find(f => f.id === front);
  const many = new RegExp(`\\b(?:these|those|both|all|the\\s+(?:two|three|four|five|\\d+))\\s+(?:of\\s+)?(?:the\\s+|my\\s+)?(?:open\\s+)?(?:two\\s+|three\\s+|four\\s+|five\\s+|\\d+\\s+)?(?:files|pdfs|documents|docs|tabs)\\b|\\b(?:these|both|all)\\s+(?:of\\s+them|together|into|in\\s+one)\\b|\\bopen\\s+(?:files|pdfs|documents|tabs)\\b|\\b(?:everything|(?:every|each)\\s+(?:open\\s+)?(?:file|pdf|document|tab)|all)\\s*(?:$|[,;.]|(?:and|then|please|too|by|to|with|at)\\b)`).test(t);
  const single = new RegExp(`\\b(?:this|the\\s+(?:open|current))\\s+(?:\\p{L}+\\s+)?${KIND}\\b|\\b(?:this|it)\\b`, 'u').test(t);
  if (many || (joins && !single)) return open;
  /* (none in front: the start page is shown, and only one open file can be meant) */
  return one ? [one] : open.length === 1 ? open : [];
}

export const openCite = (f: OpenFile): Cite => ({ path: TAB + f.id, name: f.name, where: 'File name' });
/** The engine's lines for a plan with no files: not said once the files are known. */
export const asksWhich = (q: string) => q.startsWith('Which files?') || q.startsWith('No file in your indexed folders fits that.');

interface Named { file: OpenFile; at: number; len: number; /** said to be left out */ not: boolean }
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* said just before a file that is to be left out: "except beta", "but not beta", "leave out beta" */
const LEFT_OUT = /\b(?:except(?:\s+for)?|excepting|excluding|exclude|apart\s+from|other\s+than|besides|without|minus|but(?:\s+not)?|not|leave\s+out|leaving\s+out|skip|omit|ignore|don['\u2019]?t\s+(?:include|use|touch))\s+(?:for\s+)?(?:the\s+|my\s+|file\s+|one\s+called\s+)*$/i;
/** Where each open file is named, in the order said, and which are to be left out. */
export function whereNamed(text: string, open: OpenFile[]): Named[] {
  const out: Named[] = [];
  let files = namedOpen(text, open);
  const t = text.toLowerCase();
  /* "the lease" is "lease 2026.pdf" when no other open file has the word */
  const part = new Map<string, string>();
  if (!files.length) {
    for (const m of t.matchAll(/(?:\bthe\s+|\b(?:except|not|but)\s+)([\p{L}\p{N}_-]{4,})\b/gu)) {
      const w = plain(m[1]); if (COMMON.has(m[1]) || new RegExp(`^${KIND}$`).test(m[1]) && !open.some(f => stem(f.name).includes(w))) continue;
      const have = open.filter(f => stem(f.name).includes(w));
      if (have.length === 1 && !part.has(have[0].id)) part.set(have[0].id, m[1]);
    }
    files = open.filter(f => part.has(f.id));
  }
  for (const file of files) {
    const bare = file.name.replace(/\.[a-z0-9]{1,6}$/i, ''), loose = part.get(file.id) ?? bare;
    const r = new RegExp(`(?<![\\p{L}\\p{N}])(?:${esc(file.name.toLowerCase())}|${loose.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(esc).join('[^\\p{L}\\p{N}]+')})(?![\\p{L}\\p{N}])`, 'u').exec(t);
    if (r) out.push({ file, at: r.index, len: r[0].length, not: false }); else out.push({ file, at: text.length, len: 0, not: false });
  }
  out.sort((a, b) => a.at - b.at);
  out.forEach((x, i) => {
    const prev = out[i - 1], joined = prev && /^\s*(?:,|and|or|nor|&|,\s*and|,\s*or)\s*(?:the\s+)?$/i.test(text.slice(prev.at + prev.len, x.at));
    x.not = LEFT_OUT.test(text.slice(0, x.at)) || !!(joined && prev.not);
  });
  return out;
}
/** The request with the files named, and the words that leave them out, blanked (coverage.ts). */
export function blankSaid(text: string, said: Named[]): string {
  let t = text;
  for (const s of said) {
    t = blankAtoB(t, s.at, s.at + s.len);
    const m = s.not ? LEFT_OUT.exec(text.slice(0, s.at)) : null;
    if (m) t = blankAtoB(t, m.index, s.at);
  }
  return t;
}
/* "beta first", "alpha after beta", "beta in front of alpha", "append beta to alpha" */
const CUES: [RegExp, 'first' | 'last' | 'before' | 'after' | 'said'][] = [
  [/^\s*(?:goes\s+|comes\s+|should\s+(?:be|go|come)\s+)?(?:first|at\s+the\s+(?:start|front|beginning|top)|in\s+front|on\s+top)\b(?!\s+(?:of|page))/i, 'first'],
  [/^\s*(?:goes\s+|comes\s+|should\s+(?:be|go|come)\s+)?(?:last|second|at\s+the\s+(?:end|back|bottom))\b(?!\s+(?:of|page))/i, 'last'],
  [/^\s*(?:goes\s+|comes\s+|should\s+(?:be|go|come)\s+)?(?:before|in\s+front\s+of|ahead\s+of|above)\s+(?:the\s+)?$/i, 'before'],
  [/^\s*(?:goes\s+|comes\s+|should\s+(?:be|go|come)\s+)?(?:after|behind|below|under|following)\s+(?:the\s+)?$/i, 'after'],
];
/** The files of a merge in the order asked for: as named, then moved as the words say; `rest` is the request with the
 *  words of the order blanked. */
export function inOrder(text: string, said: Named[], rest = text): { files: OpenFile[]; rest: string } {
  const list = [...new Set(said.map(s => s.file))].map(f => said.find(s => s.file === f)!), order = list.map(s => s.file), t = text.toLowerCase();
  const put = (f: OpenFile, at: number) => { order.splice(order.indexOf(f), 1); order.splice(at, 0, f); };
  /* a file is often named twice ("merge alpha and beta, beta first"): every place counts */
  const all = list.flatMap(s => { const w = t.slice(s.at, s.at + s.len), bare = w.replace(/\.[a-z0-9]{1,6}$/, ''); return s.len ? [...t.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${esc(bare)}(?:\\.[a-z0-9]{1,6})?(?![\\p{L}\\p{N}])`, 'gu'))].map(m => ({ file: s.file, at: m.index, end: m.index + m[0].length })) : []; }).sort((a, b) => a.at - b.at);
  for (const x of all) rest = blankAtoB(rest, x.at, x.end);
  all.forEach((x, i) => {
    const next = all[i + 1], between = text.slice(x.end, next?.at ?? text.length);
    for (const [r, how] of CUES) {
      const m = r.exec(between); if (!m) continue;
      if (how === 'first') put(x.file, 0); else if (how === 'last') put(x.file, order.length - 1);
      else if (next && next.file !== x.file) { order.splice(order.indexOf(x.file), 1); order.splice(order.indexOf(next.file) + (how === 'after' ? 1 : 0), 0, x.file); } else continue;
      rest = blankAtoB(rest, x.end + m.index, x.end + m.index + m[0].length);
      return;
    }
    /* "append beta to alpha", "add beta at the end of alpha" */
    const verb = /\b(append|attach|add|put|prepend|insert|stick|tack)\s+(?:the\s+)?$/i.exec(text.slice(0, x.at)), to = next && next.file !== x.file ? /^\s*(?:(?:on)?to|(?:at|to|on)\s+the\s+(end|back|start|front|beginning|bottom|top)\s+of)\s+(?:the\s+)?$/i.exec(between) : null;
    if (verb && to) {
      const front = /prepend/i.test(verb[1]) || /start|front|beginning|top/i.test(to[1] ?? '');
      order.splice(order.indexOf(x.file), 1); order.splice(order.indexOf(next.file) + (front ? 0 : 1), 0, x.file);
      rest = blankAtoB(rest, x.end, next.at);
    }
    const lead = /\b(?:start(?:ing)?\s+with|begin(?:ning)?\s+with|first)\s+(?:the\s+)?$/i.exec(text.slice(0, x.at)), tail = /\b(?:end(?:ing)?\s+with|then|last(?:ly)?|finally)\s+(?:the\s+)?$/i.exec(text.slice(0, x.at));
    if (lead) { put(x.file, 0); rest = blankAtoB(rest, lead.index, x.at); }
    else if (tail && !/then/i.test(tail[0])) { put(x.file, order.length - 1); rest = blankAtoB(rest, tail.index, x.at); }
    else if (tail) rest = blankAtoB(rest, tail.index, x.at);
  });
  return { files: order, rest: blank(rest, /\b(?:in\s+(?:that|this|the\s+(?:said|given|same))\s+order|(?:in\s+)?the\s+order\s+(?:i\s+)?(?:said|given|named))\b/gi) };
}
/** A request with the words that named files found in the folders blanked: "the March invoices", "everything from Acme
 *  over $500". Words that turn a request round are left. */
export function blankFound(text: string, names: string[]): string {
  const words = new Set(names.flatMap(n => plain(n).trim().split(' ')).filter(w => w.length > 2 || /^\d+$/.test(w)));
  let t = text.replace(/[\p{L}\p{N}]+/gu, w => (words.has(plain(w).trim()) && !/^(?:not?|except|without|but|only|first|last)$/i.test(w) ? '|'.repeat(w.length) : w));
  const TURNS = /\b(?:not?|except|without|but|only|first|last|other|unless|n['\u2019]t)\b/i, gone = (m: string) => (TURNS.test(m) ? m : '|'.repeat(m.length));
  t = t.replace(new RegExp(`\\b(?:the|my|our|all|every|each|any)\\s+(?:[\\p{L}\\p{N}'\u2019&|-]+\\s+){1,4}?${KIND}\\b`, 'giu'), gone);
  return t.replace(new RegExp(`(?:\\b${KIND}|\\b(?:everything|anything|ones)|\\|)\\s+(?:from|by|about|named|called|dated|over|under|since|before|after|in|for|of|with|between|below|above)\\s+(?!(?:one|a|an|the\\s+(?:top|bottom))\\b)[^,;]*?(?=\\s+(?:and|then|into|to|as|with|by)\\b|[,;]|$)`, 'giu'), gone);
}
