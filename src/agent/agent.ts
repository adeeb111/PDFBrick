// The document agent: a request in plain words becomes a brick flow you can see, change and dry-run before anything
// runs. It reads requests itself (understand.ts), remembers the flows you ran so it offers them again, shows a grey
// hint of how a request might go on, and, when a model is chosen (Settings ▸ Intelligence, on this PC or connected),
// lets the model write the flow, checked brick by brick so it can only use bricks that exist.
import { understand, labelOf, type Context, type Understood } from './understand';
import { tokens, VOCAB, isGlue } from './words';
import type { WorkStep } from '../workflow/steps';
import { store, learningOn } from './memory';

// ---- memory: what you asked and the flow you ran (kept on this computer only)
const MEM = 'pdfbrick.agent.memory', MAX = 200;
export interface Memory { asked: string; steps: WorkStep[]; at: number; times: number }
export const memory = (): Memory[] => { try { const v = JSON.parse(localStorage.getItem(MEM) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
/* (numbers too: "the first 3 pages" is not "the first 5 pages"; and in their order: "rotate, then watermark" is not
   "watermark, then rotate". "all" stays: "compress all" is not "compress") */
const key = (text: string) => tokens(text).map(t => t.word).filter(w => /\d/.test(w) || !SMALL.has(w));
/* bricks that protect what goes out: never dropped from a flow the request asks them in */
const SAFETY = /secure|redact|protect|password|encrypt|lock|metadata|sanitize|clean|flatten|watermark|sign/i;
/** Whether the flow's own steps do all that this protecting step was asked to do: for every kind of file it would be done
 *  to, for as many of them, and with nothing it takes out or forbids turned off. */
function stillDone(want: WorkStep, steps: WorkStep[], takes: readonly string[], cleans: object): boolean {
  const on = want.only?.length ? want.only : takes, full = steps.filter(x => x.step === want.step && (!x.first || (!!want.first && x.first >= want.first)) && does(want, x, cleans));
  return full.some(x => !x.only?.length) || (!!full.length && on.every(k => full.some(x => (x.only as readonly string[] | undefined)?.includes(k))));
}
function does(want: WorkStep, x: WorkStep, cleans: object): boolean {
  if (want.step === 'secure') return Object.entries({ ...cleans, ...want.params }).every(([k, v]) => v !== true || x.params[k] === undefined || x.params[k] === true);
  if (want.step === 'protect') return ['print', 'copy', 'edit'].every(k => want.params[k] !== false || x.params[k] === false);
  if (want.step === 'redact') return !!(String(x.params.words ?? '').trim() || x.params.pattern);
  return true;
}
/* redacting is not a step this file reads out of a request, so it is looked for by its words */
const REDACT = /(?<!\b(?:don['’]?t|do not|without|no|not|never)\s)\b(?:redact\w*|black(?:ed|ing)?\s+out|censor\w*)\b/i;
const SMALL = new Set(['a', 'an', 'the', 'please', 'can', 'you', 'could', 'my', 'me', 'i', 'want', 'need', 'to', 'just', 'now', 'them', 'these', 'those']);

/** Remembers a request with the flow that ran (after any changes made to it): offered next time something like it is asked. */
export function remember(asked: string, steps: WorkStep[]) {
  if (!asked.trim() || !steps.length || !learningOn()) return;
  const all = memory(), k = key(asked).join(' ');
  const same = all.find(m => key(m.asked).join(' ') === k);
  if (same) { same.steps = steps; same.at = Date.now(); same.times++; same.asked = asked.trim(); }
  else all.push({ asked: asked.trim(), steps, at: Date.now(), times: 1 });
  all.sort((a, b) => b.at - a.at);
  store('flows', all.slice(0, MAX));
}
// ---- lessons: a word this person uses for a brick the agent did not know it meant. Learnt when they add that brick
// to a flow the agent proposed for a request with that word; it gains a vote each time it holds, loses one when they
// take the brick out again, and is gone at zero. (After atomic-agent's lessons and procedures, MIT: see
// THIRD-PARTY-NOTICES.)
const LES = 'pdfbrick.agent.lessons';
export interface Lesson { word: string; brick: string; votes: number }
export const lessons = (): Lesson[] => { try { const v = JSON.parse(localStorage.getItem(LES) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const saveLessons = (l: Lesson[]) => store('lessons', l.filter(x => x.votes > 0).slice(0, 300));

/** After a run: what the person changed in the proposed flow teaches the agent. */
export function learn(asked: string, proposed: WorkStep[], ran: WorkStep[]) {
  remember(asked, ran);
  if (!learningOn()) return;
  const was = new Set(proposed.map(s => s.step)), now = new Set(ran.map(s => s.step));
  const added = [...now].filter(b => !was.has(b)), removed = [...was].filter(b => !now.has(b));
  const unknown = [...new Set(tokens(asked).filter(t => !t.fixed && !VOCAB.has(t.word) && !isGlue(t.word) && t.word.length > 3 && !/^\d/.test(t.word)).map(t => t.word))];
  const all = lessons();
  for (const l of all) {
    if (removed.includes(l.brick) && tokens(asked).some(t => t.word === l.word)) l.votes--;
    else if (now.has(l.brick) && tokens(asked).some(t => t.word === l.word)) l.votes++;
  }
  if (added.length === 1 && unknown.length && unknown.length <= 3)
    for (const w of unknown) if (!all.some(l => l.word === w && l.brick === added[0])) all.push({ word: w, brick: added[0], votes: 1 });
  saveLessons(all);
}

export function forget(asked: string) { store('flows', memory().filter(m => m.asked !== asked)); }
export function unlearn(word: string, brick: string) { saveLessons(lessons().filter(l => !(l.word === word && l.brick === brick))); }

/** The remembered flow for this request, misspellings and small words aside. One other word or number is another
 *  request: a flow for "DRAFT" is never offered for "PAID". */
export function recall(text: string): Memory | null {
  const k = key(text).join(' ');
  return k ? memory().find(m => key(m.asked).join(' ') === k) ?? null : null;
}

// ---- the grey hint: how the request might go on (Tab or → takes it)
const STARTERS = [
  'combine these into one PDF', 'combine everything into a web page', 'turn these into a spreadsheet', 'turn these into a Word document',
  'make them searchable', 'make them searchable and smaller', 'make the PDFs smaller', 'clean them up to share safely',
  'add page numbers', 'add a password', 'rotate the pages to the right', 'keep only the first page',
  'watermark them CONFIDENTIAL', 'stamp them as Paid', 'reverse the page order', 'convert each file to PDF',
  'make a dark reading copy', 'fit every page to A4', 'make a booklet', 'remove the comments', 'turn them into PDF/A for archiving',
];

/** What to show in grey after what has been typed: the rest of a remembered or common request, or of the word being
 *  typed. Empty when nothing fits. */
export function hint(typed: string): string {
  if (!typed.trim() || typed.length > 200) return '';
  const lower = typed.toLowerCase();
  const pool = [...memory().map(m => m.asked), ...STARTERS];
  for (const p of pool) if (p.toLowerCase().startsWith(lower) && p.length > typed.length) return p.slice(typed.length);
  // the word being typed (also when what is typed so far is a little off: "comb" → "combine", "serc" → "searchable")
  const m = /([a-z]{3,})$/i.exec(typed);
  if (!m || /\s$/.test(typed)) return '';
  const part = m[1].toLowerCase();
  const words = [...VOCAB, 'searchable', 'together', 'spreadsheet', 'password', 'watermark', 'compress', 'combine'];
  const exact = words.filter(w => w.startsWith(part) && w.length > part.length).sort((a, b) => a.length - b.length)[0];
  return exact ? exact.slice(part.length) : '';
}

// ---- a model on this PC (optional): it writes the flow, the engine checks it
export async function catalog(): Promise<string> {
  const { bricks } = await import('../bricks/registry');
  await import('../bricks/builders');
  return bricks().filter(b => !/^(test|gate)-/.test(b.id) && !b.sessionOnly && !b.byHand).map(b => {
    const fields = b.fields(b.defaults).filter(f => 'id' in f).map(f => {
      const ff = f as { id: string; k: string; options?: [string, string][] | string[][] };
      return ff.options ? `${ff.id}: one of ${ff.options.map(o => o[0]).join('|')}` : `${ff.id}: ${ff.k}`;
    });
    return `- ${b.id} ("${b.label}"): works on ${b.takes.join(', ')}${fields.length ? `; settings ${fields.join('; ')}` : ''}`;
  }).join('\n');
}

const SYSTEM = (cat: string, examples: Memory[]) => `You turn a request about files into a PDFBrick brick flow. Reply with JSON only:
{"steps":[{"brick":"<id>","params":{...},"only":["image"],"first":5}],"question":"<one short question, only if you must ask>"}
Use only these bricks and settings (any other is refused):
${cat}
Rules: bricks run top to bottom; each works on the files it understands and passes the rest on. Files that are not PDFs need "topdf" before a PDF-only brick, or "combine" with into "pdf". The password brick cannot be used here. Keep it as short as the request.${examples.length ? `\nFlows this person ran before:\n${examples.map(m => `"${m.asked}" -> ${JSON.stringify({ steps: m.steps.map(s => ({ brick: s.step, params: s.params })) })}`).join('\n')}` : ''}`;

/** The shape a model's answer must have: only the bricks there are, each with only its own settings and their values.
 *  A local model is held to it while it writes (the desktop app sends it as the answer's format). */
export async function flowSchema(): Promise<object> {
  const { bricks } = await import('../bricks/registry');
  await import('../bricks/builders');
  const KINDS = ['pdf', 'image', 'word', 'sheet', 'slides', 'text', 'html'];
  const one = bricks().filter(b => !/^(test|gate)-/.test(b.id) && !b.sessionOnly && !b.byHand).map(b => {
    const props: Record<string, object> = {};
    for (const f of b.fields(b.defaults)) {
      if (!('id' in f) || !(f.id in b.defaults)) continue;
      const ff = f as { id: string; k: string; options?: (string[])[]; min?: number; max?: number };
      props[ff.id] = ff.options ? { enum: ff.options.map(o => (typeof b.defaults[ff.id] === 'number' ? Number(o[0]) : o[0])) } : ff.k === 'check' ? { type: 'boolean' } : ff.k === 'number' || ff.k === 'range' ? { type: 'number', ...(ff.min !== undefined ? { minimum: ff.min } : {}), ...(ff.max !== undefined ? { maximum: ff.max } : {}) } : { type: 'string', maxLength: 200 };
    }
    return { type: 'object', additionalProperties: false, required: ['brick', 'params'], properties: { brick: { const: b.id }, params: { type: 'object', additionalProperties: false, properties: props }, only: { type: 'array', items: { enum: KINDS } }, first: { type: 'integer', minimum: 1 } } };
  });
  return { type: 'object', additionalProperties: false, required: ['steps'], properties: { steps: { type: 'array', maxItems: 20, items: { anyOf: one } }, question: { type: 'string', maxLength: 200 } } };
}

/** A brick name as a model wrote it, to the brick it is, only when it can be no other: case, separators, a prefix or
 *  quotes the model added, or the brick's label. Never a merely similar brick ("compress" is never "combine"). After
 *  atomic-agent's tool-name resolution (MIT, THIRD-PARTY-NOTICES). */
export async function resolveBrick(name: unknown): Promise<string | null> {
  if (typeof name !== 'string') return null;
  const { brick, bricks } = await import('../bricks/registry');
  await import('../bricks/builders');
  if (brick(name)) return name;
  const bare = name.trim().replace(/^["'`]+|["'`.,;:!()]+$/g, '').replace(/^(functions|bricks?|tools?)\./i, '');
  const flat = (x: string) => x.toLowerCase().replace(/[\s_.-]+/g, '').replace(/[()/]/g, '');
  const hits = bricks().filter(b => flat(b.id) === flat(bare) || flat(b.label) === flat(bare));
  return hits.length === 1 ? hits[0].id : null;
}

/** The model chosen in Settings ▸ Intelligence, when it is ready to use: its name, and whether text sent to it leaves
 *  this PC (then the desktop app shows each text first, in its Send window). */
export async function chosenModel(): Promise<{ name: string; model: string; leaves: boolean } | null> {
  const { target, notReady, desktopApp, hasKey } = await import('../ai/client');
  const tg = target();
  /* a provider without its key cannot write anything yet */
  if (tg && tg.provider !== 'local' && tg.provider !== 'custom' && !await hasKey(tg.provider)) return null;
  return tg && desktopApp() && !notReady() ? { name: tg.name, model: tg.model, leaves: tg.leaves } : null;
}

/** The model's flow, checked: a brick or setting that does not exist is sent back once with the reason, then given up. */
export async function fromModel(text: string, ctx: Context, ask: (system: string, user: string, schema: object) => Promise<string | null>): Promise<Understood | null> {
  const schema = await flowSchema();
  const [{ flowFromText }] = await Promise.all([import('../bricks/flowfile')]);
  const sys = SYSTEM(await catalog(), memory().slice(0, 5));
  const files = Object.entries(ctx.kinds ?? {}).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(', ');
  let user = `${text}${files ? `\n(files given: ${files})` : ''}`;
  for (let tries = 0; tries < 2; tries++) {
    const raw = await ask(sys, user, schema).catch(() => null);
    if (!raw) return null;
    const json = /\{[\s\S]*\}/.exec(raw)?.[0];
    try {
      const o = JSON.parse(json ?? '');
      if (Array.isArray(o?.steps)) for (const s of o.steps) if (s && typeof s === 'object') s.brick = (await resolveBrick(s.brick)) ?? s.brick;
      const flow = flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'Agent', steps: o.steps }));
      const steps: WorkStep[] = flow.steps.map(s => ('module' in s ? { step: 'module', params: {}, module: s.module, version: s.version } : { step: s.brick, params: s.params, only: s.only, first: s.first }));
      const own = await understand(text, ctx);
      /* fail closed: a protecting step the request asks for (redact, a password, removing metadata…) that the model's
         flow leaves out refuses the whole flow, so "redact, compress, export" never runs as "compress, export" */
      const [{ brick }, { CLEAN_DEFAULTS }] = await Promise.all([import('../bricks/registry'), import('../secure/clean')]);
      const asked: WorkStep[] = REDACT.test(text) && !own.steps.some(s => s.step === 'redact') ? [...own.steps, { step: 'redact', params: {} }] : own.steps;
      const guard = asked.filter(s => SAFETY.test(s.step) && !stillDone(s, steps, brick(s.step)?.takes ?? [], CLEAN_DEFAULTS));
      if (guard.length) throw new Error(`the request asks for ${guard.map(s => s.step).join(', ')}, and the flow leaves it out, or does it to only part of the files or with parts turned off`);
      return { ...own, steps, heard: steps.map(s => ({ said: 'model', brick: labelOf(s.step) })), questions: typeof o.question === 'string' && o.question ? [o.question.slice(0, 200)] : [], notes: ['Written by the model, then checked brick by brick.'] };
    } catch (e) {
      user = `${text}\nYour last answer was refused: ${(e as Error).message}. Reply with corrected JSON only.`;
    }
  }
  return null;
}

/** A request to a flow: what you ran before for the same request, else the chosen model if there is one (and it gave
 *  a valid flow), else the agent's own reading. */
export async function propose(text: string, ctx: Context = {}, o: { model?: boolean; ask?: (system: string, user: string, schema: object) => Promise<string | null> } = {}): Promise<Understood & { from: 'memory' | 'model' | 'rules' }> {
  ctx = { ...ctx, lessons: [...(ctx.lessons ?? []), ...lessons()] };
  const own = await understand(text, ctx);
  /* (a flow kept from before 1.3 may have thrown the other pages away: it is not offered again) */
  if (own.somePages) return { ...own, from: 'rules' };
  if (!own.followUp) {
    /* (a flow that throws pages away is offered only for a request that says so: "make it smaller" was once run with
       Keep pages left over from the flow before it) */
    const kept = recall(text), m = kept?.steps.some(s => s.step === 'pages') && !own.steps.some(s => s.step === 'pages') ? null : kept;
    if (m) return { ...own, steps: structuredClone(m.steps), notes: [`The flow you ran for “${m.asked}”${m.times > 1 ? `, ${m.times} times` : ''}.`], questions: own.questions.filter(q => q.startsWith('Not part of this plan')), from: 'memory' };
  }
  if (o.model) {
    const ask = o.ask ?? (async (s: string, u: string, schema: object) => (await import('../ai/client')).complete(s, u, undefined, undefined, schema));
    const r = await fromModel(text, ctx, ask).catch(() => null);
    if (r?.steps.length) return { ...r, from: 'model' };
  }
  return { ...own, from: 'rules' };
}
