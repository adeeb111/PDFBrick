// Reading a request without an AI model: words to bricks, settings from the wording ("tiny" is strong compression, "to
// the left" turns left), the order fixed where it matters (a password last, text read before it is used, files made
// PDFs before a PDF-only brick), and follow-ups that change the last flow ("also add page numbers", "a web page
// instead", "without the watermark"). Everything it understood is shown back, misspellings and their corrections too.
import { BRICK_PHRASES, KIND_WORDS, STAMPS, TARGET_WORDS, findPhrase, tokens, type Token } from './words';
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
}

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, fifty: 50, hundred: 100 };
const PDF_ONLY = new Set(['ocr', 'rotate', 'watermark', 'stamp', 'numbers', 'metadata', 'secure', 'pdfa', 'protect', 'flatten', 'nocomments', 'paper', 'blank', 'booklet', 'reverse', 'dark', 'pages', 'compress']);
const NEG = new Set(['remove', 'without', 'no', 'dont', 'skip', 'drop', 'not', 'delete', 'undo']);
const FOLLOW = new Set(['also', 'and', 'then', 'now', 'plus', 'add', 'instead', 'but', 'actually', 'remove', 'without', 'no', 'dont', 'skip', 'drop', 'undo', 'change', 'make']);
const INTO = new Set(['into', 'to', 'as', 'make', 'build', 'create', 'produce', 'single', 'one', 'a', 'an']);
const LABEL: Record<string, string> = { ocr: 'Make searchable (OCR)', compress: 'Compress', rotate: 'Rotate pages', watermark: 'Watermark', stamp: 'Stamp', numbers: 'Page numbers', metadata: 'Set properties', secure: 'Clean up to share', pdfa: 'PDF/A for archiving', protect: 'Add password', flatten: 'Flatten form fields', nocomments: 'Remove comments', paper: 'Fit to paper size', blank: 'Add blank pages', booklet: 'Booklet', reverse: 'Reverse page order', dark: 'Dark reading copy', pages: 'Keep pages', topdf: 'Make PDFs', combine: 'Combine into' };
export const labelOf = (id: string) => LABEL[id] ?? id;

async function defaults(id: string): Promise<Params> {
  const { brick } = await import('../bricks/registry');
  await import('../bricks/builders');
  return structuredClone(brick(id)?.defaults ?? {});
}

/** Page choice as said: "first 2 pages", "page 3", "pages 1-3 and 5", "the last page". */
function pagesSaid(text: string): string | null {
  const t = text.toLowerCase().replace(/(\d)\s*(?:to|through|–|—)\s*(\d|last)/g, '$1-$2');
  let m = /\b(?:only\s+)?(?:the\s+)?first\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+pages?\b/.exec(t);
  if (m) return `1-${NUM[m[1]] ?? m[1]}`;
  if (/\b(?:only\s+)?(?:the\s+)?first\s+page\b/.test(t)) return '1';
  if (/\b(?:only\s+)?(?:the\s+)?last\s+page\b/.test(t)) return 'last';
  m = /\bpages?\s+((?:\d+(?:-(?:\d+|last))?)(?:\s*(?:,|and)\s*\d+(?:-(?:\d+|last))?)*)/.exec(t);
  return m ? m[1].replace(/\s*and\s*/g, ',').replace(/\s+/g, '') : null;
}

/** The name said for the result: "called Receipts 2026", "named "Q1 pack"". */
function nameSaid(text: string): string | null {
  const m = /\b(?:called|named|name it|titled|call it)\s+["“']?([^"”',.;]+?)["”']?(?=$|[,.;]|\s+(?:and|then|with)\s)/i.exec(text);
  return m ? m[1].trim().slice(0, 80) : null;
}

/** Combine targets in the order said ("both a PDF and a web page": pdf, web). */
function targetsSaid(ws: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < ws.length; i++) {
    if (!INTO.has(ws[i]) && ws[i] !== 'and' && ws[i] !== 'both') continue;
    for (let k = i + 1; k <= i + 3 && k < ws.length; k++) {
      const hit = TARGET_WORDS.find(([, ps]) => ps.some(p => findPhrase(ws.slice(k, k + 3), p) === 0));
      if (hit) { if (!out.includes(hit[0])) out.push(hit[0]); break; }
    }
  }
  return out;
}

function watermarkText(text: string, ws: string[]): string | null {
  const q = /watermark[^"“]*["“]([^"”]{1,40})["”]/i.exec(text) ?? /saying\s+["“]?([^"”,.]{1,40})/i.exec(text);
  if (q) return q[1].trim().toUpperCase();
  const caps = /\bwatermark(?:\s+(?:it|them|each|all|the\s+\w+|with))*\s+([A-Z][A-Z0-9 ]{2,30}?)(?=$|[,.;]|\s+(?:and|then|on)\b)/.exec(text);
  if (caps) return caps[1].trim();
  const s = STAMPS.find(x => ws.includes(x));
  return s ? s.toUpperCase() : null;
}

export async function understand(text: string, ctx: Context = {}): Promise<Understood> {
  const toks: Token[] = tokens(text), ws = toks.map(t => t.word);
  const fixed = toks.filter(t => t.fixed).map(t => ({ said: t.said, word: t.word }));
  const questions: string[] = [], notes: string[] = [];
  /* "make it smaller" goes on from the last flow; "make all PDFs smaller" names its own files, so it starts anew */
  const ownFiles = /^(add|make|change|remove)$/.test(ws[0]) && /\b(?:all|every|each|these|those|the|my|our|to|from)\s+(?:[\w-]+\s+){0,2}?(files|pdfs?|documents?|photos?|pictures?|images?|scans?|receipts?|invoices?|contracts?)\b|^\W*make\s+(pdfs|photos|pictures|images|scans)\b/i.test(text);
  const followUp = !!ctx.last?.length && ((FOLLOW.has(ws[0]) && !ownFiles) || ws.includes('instead'));

  // which bricks, where said; a brick said after "remove / without / no" is one to take away
  const found: { id: string; at: number; len: number }[] = [], dropped = new Set<string>();
  for (const [id, phrases] of BRICK_PHRASES) {
    let at = -1, len = 0;
    for (const p of phrases) { const i = findPhrase(ws, p); if (i >= 0 && (at < 0 || i < at)) { at = i; len = p.split(' ').length; } }
    if (at < 0) continue;
    if (ws.slice(Math.max(0, at - 3), at).some(w => NEG.has(w))) { dropped.add(id); continue; }
    found.push({ id, at, len });
  }
  // words this person taught it ("expenses" meant Combine into a workbook for them)
  for (const l of ctx.lessons ?? []) {
    const at = ws.indexOf(l.word);
    if (at >= 0 && !found.some(f => f.id === l.brick)) found.push({ id: l.brick, at, len: 1 });
  }
  const has = (id: string) => found.some(f => f.id === id);
  const drop = (id: string) => { const i = found.findIndex(f => f.id === id); if (i >= 0) found.splice(i, 1); };

  // words that mean more than one thing, settled by what else was said
  const pages = pagesSaid(text);
  if (has('numbers') || !pages) drop('pages');
  if (has('paper') && !/\b(fit|paper|size|a[345]|legal)\b/i.test(text)) drop('paper');
  if (has('stamp') && has('watermark') && !ws.includes('stamp')) drop('stamp');
  if (!has('stamp') && !has('watermark') && STAMPS.some(s => ws.includes(s)) && (ws.includes('mark') || ws.includes('as'))) found.push({ id: 'stamp', at: ws.findIndex(w => STAMPS.includes(w)), len: 1 });
  if (has('rotate') && has('booklet')) drop('rotate');
  let targets = targetsSaid(ws);
  // "turn them into a spreadsheet" asks to combine even without the word
  if (!has('combine') && targets.some(x => x !== 'pdf')) found.push({ id: 'combine', at: ws.findIndex(w => TARGET_WORDS.some(([, ps]) => ps.includes(w))), len: 1 });
  if (!has('combine') && targets.includes('pdf') && /\b(one|single)\s+pdf\b/i.test(text)) found.push({ id: 'combine', at: ws.indexOf('pdf'), len: 1 });
  if (has('combine') && has('topdf') && !ws.includes('each')) drop('topdf');
  if (has('combine')) { drop('topdf'); }
  /* "make all PDFs smaller": they are PDFs already */
  if (/\bmake\s+(?:(?:all|the|my|these|those|each|every|both|our)\s+)*pdfs?\s+(?!(?:out|from|of|and|then|with|for|files?|copies|versions?)\b)[a-z]/i.test(text)) drop('topdf');
  if (!has('combine')) targets = targets.filter(x => x === 'pdf');
  if (has('compress') && has('secure') && !/\bsmall|compress|shrink|reduce/i.test(text)) drop('compress');

  found.sort((a, b) => a.at - b.at);
  const heard = found.map(f => ({ said: toks.slice(f.at, f.at + Math.max(1, f.len)).map(t => t.said).join(' '), brick: labelOf(f.id) }));

  // the bricks, with settings from the wording
  const lower = text.toLowerCase();
  const steps: WorkStep[] = [];
  for (const f of found) {
    const params = await defaults(f.id);
    const s: WorkStep = { step: f.id, params };
    switch (f.id) {
      case 'compress': params.level = /\b(tiny|tini|smallest|maximum|max|strong|as small|very small|a lot)\b/.test(lower) ? 'high' : /\b(slight|slightly|a bit|a little|light|lightly|gently)\b/.test(lower) ? 'low' : 'medium'; break;
      case 'rotate': params.by = /\b(left|anti-?clockwise|counter-?clockwise)\b/.test(lower) ? 270 : /\b(upside|180)\b/.test(lower) ? 180 : 90; if (/\bonly (the )?landscape\b/.test(lower)) params.which = 'landscape'; if (/\bonly (the )?portrait\b/.test(lower)) params.which = 'portrait'; break;
      case 'watermark': { const w = watermarkText(text, ws); if (w) params.text = w; break; }
      case 'stamp': { const w = STAMPS.find(x => ws.includes(x)); if (w) params.word = w[0].toUpperCase() + w.slice(1); if (/\btop left\b/.test(lower)) params.spot = 'tl'; else if (/\bbottom right\b/.test(lower)) params.spot = 'br'; else if (/\bbottom left\b/.test(lower)) params.spot = 'bl'; else if (/\b(centre|center|middle)\b/.test(lower)) params.spot = 'c'; break; }
      case 'paper': { const p = /\b(a4|a3|a5|letter|legal)\b/.exec(lower); if (p) params.paper = p[1]; break; }
      case 'blank': params.where = /\b(start|beginning|front)\b/.test(lower) ? 'start' : /\b(each|every|after each|between)\b/.test(lower) ? 'each' : 'end'; break;
      case 'pages': params.which = pages ?? '1'; break;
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
    const only = /\bonly\s+(?:the\s+)?([a-z]+)/.exec(lower);
    if (only && f.id !== 'combine') { const w = only[1], k = KIND_WORDS[w] ?? KIND_WORDS[w.replace(/s$/, '')] ?? KIND_WORDS[w.replace(/es$/, '')]; if (k) s.only = [k]; }
    const first = /\bfirst\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twenty|fifty|hundred)\s+(?:files?|documents?|pdfs?|photos?|pictures?|images?|scans?|receipts?|invoices?)\b/.exec(lower);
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
  const saidOthers = Object.entries(KIND_WORDS).some(([w, k]) => k !== 'pdf' && ws.includes(w) && !TARGET_WORDS.some(([, ps]) => ps.includes(w)));
  const others = Object.entries(kinds).some(([k, n]) => k !== 'pdf' && (n ?? 0) > 0) || (!ctx.kinds && saidOthers);
  const firstPdfOnly = out.findIndex(s => PDF_ONLY.has(s.step)), firstMake = out.findIndex(s => s.step === 'topdf' || (s.step === 'combine' && s.params.into === 'pdf'));
  if (others && firstPdfOnly >= 0 && (firstMake < 0 || firstMake > firstPdfOnly)) {
    out.splice(0, 0, { step: 'topdf', params: {} });
    notes.push(`Added Make PDFs at the top: ${labelOf(out[firstPdfOnly + 1].step)} works on PDFs, and some of your files are pictures or documents.`);
  }

  if (!out.length) questions.push('What should happen to the files? For example: “make them searchable and smaller”, or “combine them into a web page”.');
  const name = (out.find(s => s.step === 'combine')?.params.name as string | undefined) ?? (nameSaid(text) || text.trim().replace(/\s+/g, ' ').slice(0, 48) || 'My flow');
  return { steps: out, heard, fixed, questions, notes, name: String(name), followUp };
}
