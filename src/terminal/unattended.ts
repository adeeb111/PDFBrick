// Running a tool without its window (Adeeb 2026-11-30). The tool asks for its settings as usual (ctx.form); here they
// come from flags instead (--quality high, --pages 1-3), each checked the way the window would. What it makes is
// kept as files instead of opening or downloading; messages are printed; a report comes out as tab-separated lines;
// a question is answered yes only with --yes. Used by the Terminal (run, and each tool by its own name) and by
// pdfbrick.exe run, which has no window at all. Nothing here runs another program or reaches a folder by itself.
import type { Field, FormValues } from '../app/form';
import type { ToolContext } from '../tools/types';
import { controller, renderer } from '../app/state';
import { toolById } from '../tools/registry';
import { t } from '../i18n/i18n';
import { insistTool } from '../tools/allowed';
import { insist } from '../core/controller';
import { forgetRights, rightsOf, setRights } from '../core/rights';

import { PAGE_SHAPE_TOOLS as PAGE_SHAPE } from '../app/pageshape';

/** Tools that are a window to work in (drag, place, compare side by side), not a step to script. */
export const INTERACTIVE = new Set(['form-studio', 'organize', 'screenshots', 'workflow', 'compare', 'annotate', 'sign', 'compare-forms', 'fill-many', 'factory', 'print-files', 'photo-map', 'crop', 'web-studio', 'collect', 'photo-details', 'bookmarks']);

/** What --with is for in tools that cannot start without a file beside the PDF: said in their help. */
export const NEEDS_WITH: Record<string, string> = {
  'cert-lock': 'the certificate of a person who may open the copy (.cer, .crt, .pem, .p7b); --with again for each person',
  'sign-cert': 'your certificate file (.p12 or .pfx)',
};
/** Files given to a tool that is started only for its settings. */
const SAMPLE: Record<string, string> = { 'sign-cert': 'certificate.p12', 'to-markdown': 'text.txt' };

/** Tools that ask nothing: they begin at once. Started only to look for settings, they started Word, which stayed
 *  running out of sight after the lookup had given up. */
const NO_SETTINGS = new Set(['office-to-pdf', 'html-to-pdf']);

/** Tools that look at the file before they ask: on a file with nothing for them (one page to split, no bookmarks, no
 *  fields) they stop before their settings, which must not read as a tool without settings. */
const ASKS_AFTER_LOOKING = new Set(['split', 'split-bookmarks', 'toc', 'form-data', 'fill-form']);

/** A PDF to find a tool's settings on when none is given: three pages, a heading on each, so that Split and Table of
 *  contents reach their settings. */
export async function samplePdf(): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib'), d = await PDFDocument.create();
  for (let i = 1; i <= 3; i++) {
    const p = d.addPage([612, 792]);
    p.drawText(`Part ${i}`, { x: 72, y: 700, size: 24 });
    for (let k = 0; k < 4; k++) p.drawText('A line of ordinary text on this page, so the heading stands out.', { x: 72, y: 660 - k * 16, size: 11 });
  }
  return d.save();
}

/** Tools that are a window in the app and have a run of their own without it. */
const WITHOUT_WINDOW: Record<string, () => Promise<{ run(ctx: ToolContext): Promise<void> }>> = { redact: () => import('../tools/protect/redact-run') };

export interface Output { name: string; bytes: Uint8Array; type?: string }
export interface Result {
  /** files the tool made (a copy, an export, a zip's parts) */
  outputs: Output[];
  /** the document itself was changed (rotate, watermark…): its new bytes are in the controller */
  changed: boolean;
  /** the tool said it could not (a red message), or a question was answered no */
  failed: boolean;
}
export interface Options {
  flags: Map<string, string>;
  /** files for tools that ask for more of them (merge, overlay, images to PDF) */
  extra: Output[];
  yes: boolean;
  say(text: string): void;
  warn(text: string): void;
}

/** --key value, --key=value, --flag, --no-flag. Words that are not flags are returned in order. -o and --with are
 *  left to the caller. */
export function parseFlags(args: string[]): { flags: Map<string, string>; rest: string[] } {
  const flags = new Map<string, string>(), rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    /* (a value may hold any character: with ., one line separator in it and the whole setting was passed over) */
    const m = /^--([a-z0-9][a-z0-9-]*)(?:=([\s\S]*))?$/i.exec(a);
    if (!m) { rest.push(a); continue; }
    const k = m[1].toLowerCase();
    if (m[2] !== undefined) flags.set(k, m[2]);
    else if (k.startsWith('no-')) flags.set(k.slice(3), 'false');
    else if (i + 1 < args.length && !args[i + 1].startsWith('--')) flags.set(k, args[++i]);
    else flags.set(k, 'true');
  }
  return { flags, rest };
}

/** The flag name for a field: its id, and also its label in lower case with dashes (--picture-quality). */
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const keysOf = (f: Exclude<Field, { k: 'note' }>) => [...new Set([f.id.toLowerCase(), slug(f.label)])].filter(Boolean);

/** A field's value from its flag, checked as the window would check it. */
function value(f: Exclude<Field, { k: 'note' }>, raw: string | undefined): string | number | boolean {
  const name = `--${keysOf(f)[0]}`;
  switch (f.k) {
    case 'check': {
      if (raw === undefined) return f.value;
      if (/^(true|yes|on|1)$/i.test(raw)) return true;
      if (/^(false|no|off|0)$/i.test(raw)) return false;
      throw new UnknownSetting(`${name} takes yes or no`);
    }
    case 'number': case 'range': {
      if (raw === undefined) return f.value;
      const n = Number(raw);
      if (!Number.isFinite(n)) throw new UnknownSetting(`${name} takes a number`);
      if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) throw new UnknownSetting(`${name} goes from ${f.min ?? '…'} to ${f.max ?? '…'}`);
      return n;
    }
    case 'select': {
      if (raw === undefined) return f.value;
      // the value itself, else the start of a value or label; a start that fits more than one is said, not guessed
      const r = raw.toLowerCase(), exact = f.options.find(([v]) => v.toLowerCase() === r);
      if (exact) return exact[0];
      const fits = f.options.filter(([v, l]) => v.toLowerCase().startsWith(r) || l.toLowerCase().startsWith(r));
      if (fits.length === 1) return fits[0][0];
      throw new UnknownSetting(fits.length ? `${name} ${raw} could be ${fits.map(([v]) => v).join(' or ')}` : `${name} is one of: ${f.options.map(([v]) => v).join(', ')}`);
    }
    case 'color': {
      if (raw === undefined) return f.value;
      if (!/^#[0-9a-f]{6}$/i.test(raw)) throw new UnknownSetting(`${name} takes a colour like #A6321F`);
      return raw;
    }
    case 'pages': {
      const v = raw ?? f.value;
      if (v.trim()) formModule().parsePages(v, f.total);
      return v;
    }
    default: {
      const v = raw ?? f.value ?? '';
      if (f.k === 'text' && f.required && !String(v).trim()) throw new UnknownSetting(`${name} is needed (${f.label})`);
      return v;
    }
  }
}
// the form module (parsePages, the question hook), loaded before any tool runs
let parse: typeof import('../app/form') | null = null;
const formModule = () => { if (!parse) throw new Error('the form module is not loaded yet'); return parse; };

/** The settings a tool asks for, as help lines: --flag  what it is  (choices or range) [default]. */
export function describe(fields: Field[]): string[] {
  const out: string[] = [];
  for (const f of fields) {
    if (f.k === 'note') continue;
    const keys = keysOf(f).map(k => `--${k}`).join(', ');
    const what = f.k === 'select' ? f.options.map(([v, l]) => (v === l ? v : `${v} (${l})`)).join(' | ')
      : f.k === 'check' ? 'yes | no' : f.k === 'number' || f.k === 'range' ? `number${f.min !== undefined || f.max !== undefined ? ` ${f.min ?? '…'} to ${f.max ?? '…'}` : ''}${f.unit ? ` ${f.unit}` : ''}`
      : f.k === 'pages' ? 'pages, like 1-3,5 (empty: all)' : f.k === 'color' ? 'colour like #A6321F' : 'text';
    const dflt = 'value' in f && f.value !== undefined && f.value !== '' ? ` [${f.value}]` : '';
    out.push(`  ${keys}\n      ${f.label}: ${what}${dflt}`);
  }
  return out;
}

/** The command that does what a window just did: the tool's name and the settings that differ from the defaults. A
 *  password is never in it (it would stay on the screen, and in a recorded script): its flag is named after a #. */
export function commandFor(toolId: string, fields: Field[], v: FormValues): string {
  const q = (s: string) => (/^[\w.,:@%+-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
  const parts = [toolId], typed: string[] = [];
  for (const f of fields) {
    if (f.k === 'note' || !(f.id in v)) continue;
    const now = v[f.id], was = 'value' in f ? f.value ?? '' : '';
    if (String(now) === String(was) || (f.k === 'pages' && !String(now).trim())) continue;
    if (f.k === 'text' && f.password) { typed.push(`--${f.id}`); continue; }
    parts.push(f.k === 'check' ? (now ? `--${f.id}` : `--no-${f.id}`) : `--${f.id} ${q(String(now))}`);
  }
  return parts.join(' ') + (typed.length ? ` # ${t('type the password yourself: {flags}', { flags: typed.join(' ') })}` : '');
}

/** Flags the runner reads itself, never a tool's setting. */
const RESERVED = ['yes', 'with', 'json', 'help'];

/** A tool's settings as data (pdfbrick tools --json): flag, label, kind, choices or range, default. `sample`: they were
 *  read from the sample PDF, so a limit that comes from the file is left open. */
export function schemaOf(fields: Field[], sample = false) {
  return fields.filter((f): f is Exclude<Field, { k: 'note' }> => f.k !== 'note').map(f => ({
    flag: `--${f.id.toLowerCase()}`, also: keysOf(f).slice(1).map(k => `--${k}`), label: f.label, kind: f.k,
    ...(f.k === 'select' ? { choices: f.options.map(([value, label]) => ({ value, label })) } : {}),
    // a range with only one end still has that end (null for the open one), as the flag is checked against it
    ...((f.k === 'number' || f.k === 'range') && (f.min !== undefined || f.max !== undefined) ? { min: f.min ?? null, max: sample && f.k === 'number' && f.maxOfFile ? null : f.max ?? null } : {}),
    default: 'value' in f ? f.value ?? null : null,
  }));
}

class Described extends Error { constructor(public fields: Field[][]) { super('described'); } }
/** What a tool meets once the settings lookup is over: whatever it still tries to do fails. */
class Over extends Error { constructor() { super('stopped: only its settings were asked for'); } }
/** A setting the tool does not have, or a value it does not take: the command line was wrong (pdfbrick.exe ends with 2, not 1). */
export class UnknownSetting extends Error {}
/** How long the settings lookup waits for a tool to reach its first form, in ms (tests make it short). */
export const SETTINGS = { wait: 8000 };

/** The settings a tool asks for, found by starting it and stopping at its first question. It works on a throw-away
 *  copy of the document, and once the lookup is over (it found the settings, or gave up after 8 s) everything the
 *  tool still does through its context fails, so a slow tool left running changes, opens or keeps nothing. Throws
 *  when the settings could not be found (a slow tool, or one that cannot start on this file), which is not the same
 *  as a tool with no settings (an empty list). */
async function lookUp(toolId: string, docId: string | null, /** files for a tool that asks for them before its settings */ extra: Output[] = []): Promise<Field[][]> {
  const def = toolById(toolId); if (!def?.load) throw new Error(`no tool called ${toolId}`);
  if (NO_SETTINGS.has(toolId)) return [];
  parse ??= await import('../app/form');
  const tool = await (WITHOUT_WINDOW[toolId] ?? def.load)();
  const seen: Field[][] = [], gate = { over: false };
  let why = '';
  const copy = docId ? await controller.open(controller.get(docId).name, controller.current(docId).bytes) : null;
  if (docId && copy) setRights(copy, rightsOf(docId));
  if (!extra.length && SAMPLE[toolId]) extra = [{ name: SAMPLE[toolId], bytes: new TextEncoder().encode('Sample') }];
  const ctx = context(copy, { flags: new Map(), extra, yes: false, say() {}, warn(s) { why = s; } }, { outputs: [], changed: false, failed: false }, f => { seen.push(f); throw new Described(seen); }, gate);
  // a question before the settings (Remove pages asks first) is answered yes on the copy, so the tool goes on to
  // them; with no document it is answered no. Either way no window waits for a person.
  parse.unattendedAnswers({ yes: !!copy, say() {}, no() {} });
  let timer: ReturnType<typeof setTimeout> | undefined, settled = false;
  const running = Promise.resolve().then(() => tool.run(ctx));
  void running.then(() => { settled = true; }, () => { settled = true; });
  try {
    running.catch(() => undefined); /* a tool left running fails quietly once the gate is shut */
    const late = new Promise<'late'>(res => { timer = setTimeout(() => res('late'), SETTINGS.wait); });
    if ((await Promise.race([running.then(() => 'done' as const), late])) === 'late') throw new Error(`${def.label} did not reach its settings within ${SETTINGS.wait / 1000} seconds`);
    if (!seen.length && why && ASKS_AFTER_LOOKING.has(toolId)) throw new Error(why);
    return seen;
  } catch (e) {
    if (e instanceof Described) return seen;
    throw new Error(`the settings of ${def.label} could not be found: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    gate.over = true; clearTimeout(timer);
    // ask() is shared by the whole app: a tool left running after the lookup must not open a question window, so its
    // questions are answered no until it stops (or for 30 s), unless a real run has set its own answers meanwhile
    if (settled) parse.unattendedAnswers(null);
    else {
      const guard = { yes: false, say() {}, no() {} }, f = parse;
      f.unattendedAnswers(guard);
      const off = () => { if (f.currentAnswers() === guard) f.unattendedAnswers(null); };
      void running.finally(off).catch(() => undefined); setTimeout(off, 30_000);
    }
    if (copy) { controller.close(copy); forgetRights(copy); void renderer.close(copy); void import('../draw/store').then(m => m.drawings.close(copy)); }
  }
}

/** Text with names or words from a file in it, on one line: no line break, control or direction character. */
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ');

/** The tool context a window would get, with every question answered from the flags. With a gate, everything in it
 *  (the controller and renderer too) fails once the gate is shut. */
function context(docId: string | null, o: Options, r: Result, onForm?: (f: Field[]) => void, gate?: { over: boolean }, files = false): ToolContext {
  const used = new Set<string>();
  let picked = 0;
  const need = (what: string) => { throw new Error(`this tool needs ${what}: add --with FILE (an AI app names it in "with")`); };
  const shut = <T extends object>(x: T): T => (!gate ? x : new Proxy(x, {
    get(t, k) { const v = Reflect.get(t, k); return typeof v === 'function' ? (...a: unknown[]) => { if (gate.over) throw new Over(); return (v as (...a: unknown[]) => unknown).apply(t, a); } : v; },
  }));
  return shut({
    unattended: true, describing: !!gate,
    controller: shut(controller), renderer: shut(renderer), docId, selection: [], currentPage: 0,
    docName: () => (docId ? controller.get(docId).name : 'document.pdf'),
    async form(_title, fields) {
      onForm?.(fields);
      const out: FormValues = {};
      for (const f of fields) {
        if (f.k === 'note') continue;
        // a setting may be given by either of its names (--quality, --picture-quality); both count as used, and two
        // different values for the one setting are a mistake, said rather than one picked
        const given = keysOf(f).filter(k => o.flags.has(k));
        for (const k of given) used.add(k);
        if (new Set(given.map(k => o.flags.get(k))).size > 1) throw new UnknownSetting(`${given.map(k => `--${k}`).join(' and ')}: the same setting, given two different values`);
        const key = given[0];
        out[f.id] = value(f, key ? o.flags.get(key) : undefined);
      }
      // a flag no field takes is a typing mistake: said, not ignored
      const unknown = [...o.flags.keys()].filter(k => !used.has(k) && !RESERVED.includes(k));
      if (unknown.length) throw new UnknownSetting(`${unknown.map(k => `--${k}`).join(', ')}: not a setting of this tool (--help lists them). Its settings: ${fields.flatMap(f => (f.k === 'note' ? [] : [keysOf(f)[0]])).join(', ') || 'none'}`);
      return out;
    },
    async askNumber(_q, initial, min, max) {
      const raw = o.flags.get('number'); if (raw === undefined) return initial;
      const n = Number(raw); if (!Number.isFinite(n) || n < min || n > max) throw new Error(`--number goes from ${min} to ${max}`);
      return n;
    },
    async pickPdfs(multiple) {
      if (docId && files) insist(docId, 'copy', 'assemble');
      /* a tool that works on picked files alone (Mix fronts and backs) takes the file it was run on as the first */
      const p = [...(docId && files ? [{ name: controller.get(docId).name, bytes: controller.current(docId).bytes }] : []), ...o.extra.filter(f => /\.pdf$/i.test(f.name))];
      if (multiple) { if (!p.length) need('another PDF'); return p; }
      /* one at a time: a second pick is the next file, not the first again */
      if (picked >= p.length) need('another PDF');
      return [p[picked++]];
    },
    async pickFiles(_accept, multiple) { if (!o.extra.length) need('files to work with'); return multiple ? o.extra : o.extra.slice(0, 1); },
    download(name, bytes, type) { r.outputs.push({ name, bytes, type }); },
    async saveFiles(files) { r.outputs.push(...files); },
    async openAsNew(name, bytes) { r.outputs.push({ name, bytes }); },
    /* (one line: a field's or file's name in it cannot add a line of its own that looks like PDFBrick's) */
    toast(raw, kind) { const msg = oneLine(raw); if (kind === 'bad') { r.failed = true; o.warn(msg); } else if (kind === 'warn') o.warn(msg); else o.say(msg); },
    async report(title, columns, rows, note) {
      const cell = (c: unknown) => oneLine(String(c));
      o.say(`${title}\n${[columns, ...rows].map(c => c.map(cell).join('\t')).join('\n')}${note ? `\n${note}` : ''}`);
    },
    // a view in the app cannot be shown here: the run stops, so the tool does nothing more after it
    goto() { throw new Error('this tool is a view in the app; open it with: tool NAME'); },
  } as ToolContext);
}

/* Questions are answered in one place for the whole app, so runs take turns: one in another Terminal pane waits for this
   one, and neither answers the other's questions. */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(f: () => Promise<T>): Promise<T> { const p = turn.then(f); turn = p.catch(() => undefined); return p; }
export const settingsOf = (toolId: string, docId: string | null, extra?: Output[]) => inTurn(() => lookUp(toolId, docId, extra));
export const runUnattended = (toolId: string, docId: string | null, o: Options) => inTurn(() => runNow(toolId, docId, o));

/** Runs a tool on an open document (or none), with settings from flags. The document keeps any change, as in the
 *  app (Undo brings it back); what the tool makes is returned, not opened. */
async function runNow(toolId: string, docId: string | null, o: Options): Promise<Result> {
  const def = toolById(toolId);
  if (!def?.load) throw new Error(`no tool called ${toolId}`);
  if (INTERACTIVE.has(toolId)) throw new Error(`${def.label} is a window to work in, not a step to script: open it with tool ${toolId}`);
  if (def.needsDocument && !docId) throw new Error(`${def.label} works on a PDF: name one, or open one first`);
  insistTool(toolId, docId, def.needsDocument);
  parse ??= await import('../app/form');
  if (docId) {
    const { drawings } = await import('../draw/store'), { isEmpty } = await import('../draw/model'), { commitDrawings } = await import('../draw/commit');
    // a tool that moves pages flattens the drawings first (--yes); for any other, unsaved drawings go in first, still
    // editable, as Save and the tool windows do
    if (PAGE_SHAPE.has(toolId) && [...drawings.allPages(docId).values()].some(p => !isEmpty(p))) {
      // the window asks before it flattens; here --yes is that answer
      if (!o.yes) throw new Error(`this file has drawings you can still edit, and ${def.label} moves or turns pages, so they would land in the wrong place. Add --yes to flatten them into the pages first (undo brings them back), or flatten them in Draw`);
      if (!(await commitDrawings(docId, 'flatten', true, true))) throw new Error('the drawings could not be flattened, so nothing was changed');
      o.say('flattened the drawings into the pages first (--yes)');
    } else if (drawings.isDirty(docId) && !(await commitDrawings(docId, 'editable', true))) throw new Error('the drawings could not be put into the PDF, so nothing was changed');
  }
  const r: Result = { outputs: [], changed: false, failed: false };
  const before = docId ? controller.current(docId).id : null;
  parse.unattendedAnswers({ yes: o.yes, say: q => o.say(`asked: ${q.replace(/\s+/g, ' ')} Answered ${o.yes ? 'yes' : 'no (add --yes to go ahead)'}.`), no: () => { r.failed = !o.yes; } });
  let asked = false;
  try { await (await (WITHOUT_WINDOW[toolId] ?? def.load)()).run(context(docId, o, r, () => { asked = true; }, undefined, !def.needsDocument)); }
  finally { parse.unattendedAnswers(null); }
  const stray = [...o.flags.keys()].filter(k => !RESERVED.includes(k));
  if (!asked && stray.length) { r.failed = true; o.warn(`${stray.map(k => `--${k}`).join(', ')}: ${def.label} has no settings, so this was not used`); }
  r.changed = !!docId && controller.current(docId).id !== before;
  return r;
}
