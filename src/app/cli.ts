// pdfbrick.exe run TOOL in.pdf … -o out.pdf (Adeeb 2026-11-30): the page side of a run with no window. The desktop
// app (src-tauri/src/cli.rs) keeps the paths that were typed and hands over only the files' bytes (cli_input); it
// writes the results only where -o said, or beside the input, never over a file (cli_output). The tool runs exactly as
// in the Terminal (terminal/unattended.ts), and what it says is printed in the console when the run ends (cli_done).
// Exit codes: 0 done, 1 a file could not be done (the others still are), 2 the command line was wrong.
import { controller } from './state';
import { TOOLS, toolById, findTools } from '../tools/registry';
import { pdfRights, refusedOf } from '../core/pdf-rights';
import { may, setRights, type What } from '../core/rights';
import { insist } from '../core/controller';
import { readsOut } from '../tools/allowed';

export interface CliJob {
  /** 'run' a tool, list the 'tools', show a tool's settings ('help'), 'check' files against conditions,
   *  'read' their words (cli-read.ts), or read, change or check an 'office' file (cli-office.ts) */
  mode: 'run' | 'tools' | 'help' | 'check' | 'read' | 'office' | 'flow' | 'bricks';
  /** the tool's id as typed; for 'tools', the words that pick some of them */
  tool: string;
  /** the tool's own flags as typed (--level high, --yes…) */
  flags: string[];
  /** the input files' names (their bytes come from cli_input), and the --with files' names */
  inputs: string[];
  withs: string[];
  /** -o names one file (not a folder): a run that makes more than one result writes none */
  outFile?: boolean;
  /** that file's name */
  outName?: string | null;
  /** bricks: the full paths typed (folders or files) and the -o folder (src/bricks/cli.ts) */
  paths?: string[];
  out?: string | null;
  /** started for an AI app (pdfbrick mcp) */
  forAi?: boolean;
}

const invoke = async <T>(cmd: string, args?: Record<string, unknown> | Uint8Array, headers?: Record<string, string>) => {
  const { invoke } = await import('@tauri-apps/api/core');
  return headers ? invoke<T>(cmd, args as Uint8Array, { headers }) : invoke<T>(cmd, args as Record<string, unknown>);
};
/** Why something failed, in words; a locked or broken file said the same way whichever reader met it. */
export const text = (e: unknown) => {
  const s = e instanceof Error ? e.message : String((e as { message?: unknown } | null)?.message ?? e);
  if (/PDFDocument\.load.*encrypted|"code"\s*:\s*4\b/.test(s)) return 'it is locked with a password PDFBrick could not use.';
  return /"code"\s*:\s*3\b|^(Failed to parse|No PDF header)|^Cannot read properties of (undefined|null)/.test(s) ? 'the PDF is damaged or cut short.' : s;
};
/** What the fields take whose answers were not put in: the letters there is room for, the choices there are. */
async function refusedAnswers(bytes: Uint8Array, answers: string, told: string): Promise<string> {
  const { PDFDocument, PDFTextField } = await import('pdf-lib'), M = await import('../forms/model'), given = JSON.parse(answers) as Record<string, unknown>, doc = await PDFDocument.load(bytes, { updateMetadata: false }), form = doc.getForm();
  return M.fieldsOf(await M.load(bytes)).filter((f, i, l) => typeof given[f.name] === 'string' && told.includes(f.name) && l.findIndex(x => x.name === f.name) === i).flatMap(f => {
    const v = given[f.name] as string, x = form.getFieldMaybe(f.name), most = x instanceof PDFTextField ? x.getMaxLength() : undefined;
    if (f.readOnly) return [`${f.name} is locked in the form`];
    if (most !== undefined && v.length > most) return [`${f.name} takes at most ${most} letters, and the answer has ${v.length}`];
    return f.options.length && !v.split('\n').every(o => f.options.includes(o)) ? [`${f.name} takes ${f.options.slice(0, 30).join(' | ')}${f.options.length > 30 ? ' …' : ''}`] : [];
  }).join('; ');
}
/** Tools whose input is a PDF that cannot be opened yet: it is handed to them as a file, not as a document. */
const TAKES_LOCKED = new Set(['unlock']);
/** Characters that change the direction text is shown in: in a file name they hide the real type ("run<RLO>txt.exe"
 *  shows as "runexe.txt"), so names written to disk never keep them. */
export const BIDI = /[؜‎‏‪-‮⁦-⁩]/g;
/** A result's name as a Windows file can have it: a document titled "Report: final" gives "Report - final.pdf". */
export const fileName = (n: string) => n.replace(/[\x00-\x1f]+/g, '').replace(BIDI, '').replace(/\s*[\\/:*?"<>|]+\s*/g, ' - ').replace(/^[\s.-]+/, '').trim() || 'result';
/** A PDF starts with %PDF- in its first kilobyte; anything else (a photo, a Word file) is a file for the tool to use. */
const isPdf = (b: Uint8Array) => new TextDecoder('latin1').decode(b.subarray(0, 1024)).includes('%PDF-');
/** A PDF as the window opens it: one that opens without a password but is locked against changes, as a working copy without
 *  its locks, said in the window's words. One that needs a password is given back as it is, and refused where it is read. */
export async function opened(f: File, warn: (s: string) => void): Promise<File> {
  if (!isPdf(f.bytes)) return f;
  const { withoutLocks, lockedSaid } = await import('./unlock'), bytes = await withoutLocks(f.bytes);
  if (!bytes) return f;
  warn(lockedSaid(f.name));
  return { name: f.name, bytes };
}
/** Opens a file for a tool, with what its author allows (`given`: the file as it was, before its locks were left off). */
async function openFor(name: string, bytes: Uint8Array, given: Uint8Array): Promise<string> {
  const id = await controller.open(name, bytes);
  if (bytes !== given) setRights(id, await pdfRights(given));
  return id;
}
/** The tool named exactly: its id, or its name. A near miss is said, never run (a script must not run another tool). */
export function toolNamed(name: string) {
  const def = toolById(name) ?? TOOLS.find(t => t.load && t.label.toLowerCase() === name.toLowerCase());
  if (def?.load) return def;
  const near = findTools(name).filter(t => t.load).slice(0, 3).map(t => t.id);
  throw new Error(`no tool called ${name}${near.length ? `; did you mean ${near.join(', ')}?` : ''} (pdfbrick tools lists them)`);
}

/** What a tool says, without what only the window has: new tabs, and Undo. */
export const tidy = (s: string) => s.replace(/\s*(It|They) opened as (a )?new tabs?\.?/g, '').replace(/(^|\s+)(Undo|Ctrl\+Z) (brings|takes|puts|undoes)\b[^.]*\./g, '').trim();

type File = { name: string; bytes: Uint8Array };
/** The files a run writes: what the tool made, and the file itself when it changed. When -o names one file and a run
 *  that went well made nothing (the file did not change), the file goes there unchanged, so a script that asked for
 *  that file finds it (it was left out before, and the run still ended with 0). */
export function toWrite(outputs: File[], doc: File | null, changed: boolean, failed: boolean, outFile: boolean): { files: File[]; unchanged: boolean } {
  const files = [...outputs];
  if (changed && doc) files.push(doc);
  if (!files.length && !failed && outFile && doc) return { files: [doc], unchanged: true };
  return { files, unchanged: false };
}

/** Endings that say what a file holds. A name with another one (.tmp, .bak) or with none says nothing, and is taken as typed. */
const KINDS = /^(pdf|docx?|xlsx?|xlsm|pptx?|od[tsp]|rtf|epub|zip|png|jpg|webp|gif|bmp|tif|jp2|svg|txt|md|csv|tsv|json|xml|html|fdf|xfdf|xmp)$/;
/** Why a result may not go into the file -o names: its ending says another kind of file (a PDF in "x.xlsx" opens in
 *  nothing). A text may be called .txt, and what is XML .xml. */
export function wrongEnding(made: File, outName: string | null | undefined): string | null {
  const end = (n: string) => (/\.([a-z0-9]+)$/i.exec(n)?.[1] ?? '').toLowerCase().replace(/^jpeg$/, 'jpg').replace(/^tiff$/, 'tif').replace(/^htm$/, 'html');
  const asked = end(outName ?? ''), is = new TextDecoder('latin1').decode(made.bytes.subarray(0, 5)) === '%PDF-' ? 'pdf' : end(made.name);
  if (!is || is === asked || !KINDS.test(asked)) return null;
  if (asked === 'txt' && (/^(md|csv|tsv|json|xml|html|fdf|xfdf|xmp)$/.test(is) || !KINDS.test(is)) || asked === 'md' && is === 'txt' || asked === 'xml' && /^(xfdf|xmp)$/.test(is)) return null;
  return `the result is a .${is} file, so it was not written as ${outName}: give -o a name that ends in .${is}, or a folder`;
}

export async function runCli(job: CliJob) {
  let out = '', err = '', code = 0;
  /* what a file must allow for its words to be given out here */
  const reads: What[] = job.forAi ? ['copy', 'ai'] : ['copy'];
  const say = (s: string) => { out += `${s}\n`; }, warn = (s: string) => { err += `${s}\n`; };
  const fail = () => { code = Math.max(code, 1); };
  const write = (f: { name: string; bytes: Uint8Array }, i: number) => invoke<string>('cli_output', f.bytes, { 'x-name': encodeURIComponent(fileName(f.name)), 'x-index': String(i) });
  try {
    const U = await import('../terminal/unattended');
    const read = async (kind: 'in' | 'with', i: number, name: string) => ({ name, bytes: new Uint8Array(await invoke<ArrayBuffer>('cli_input', { kind, index: i })) });
    if (job.mode === 'bricks') {
      const [{ runBricksCli }, { renderer }] = await Promise.all([import('../bricks/cli'), import('./state')]);
      code = await runBricksCli({ flags: job.flags, paths: job.paths ?? [], withs: job.withs, out: job.out }, async i => (await read('with', i, job.withs[i])).bytes, say, warn, { renderer }, job.forAi ? { ask: async (name, steps) => (await import('./flow-ask')).askPerson(name, steps), name: n => invoke<string>('cli_name', { name: n }) } : undefined);
    } else if (job.mode === 'tools') {
      // words after tools pick the tools that match them, as in the Terminal
      const only = job.tool ? findTools(job.tool).filter(t => t.load) : null;
      if (only && !only.length) throw new Error(`no tool matches ${job.tool} (pdfbrick tools lists them all)`);
      if (job.flags.includes('--json')) {
        const { toolSchemas } = await import('../terminal/toolcmds');
        for (const line of await toolSchemas(null, undefined, only?.map(t => t.id))) say(line);
      } else {
        // the ones that run here first; the windows to work in after them
        const list = only ?? TOOLS.filter(x => x.load);
        for (const t of [...list.filter(x => !U.INTERACTIVE.has(x.id)), ...list.filter(x => U.INTERACTIVE.has(x.id))]) say(`  ${t.id.padEnd(22)}${t.label}${U.INTERACTIVE.has(t.id) ? '  (a window in the app; not for scripts)' : ''}`);
        say('Run one: pdfbrick run TOOL FILE.pdf [--setting value] [-o OUT]. Its settings: pdfbrick run TOOL --help');
      }
    } else if (job.mode === 'check') {
      const C = await import('../terminal/check'), { renderer } = await import('./state'), hidden = await (await import('./hidden-part')).hiddenFor(job.forAi);
      const { want, json } = C.readConditions(job.flags);
      if (!job.inputs.length) throw new Error('name the files to check, for example pdfbrick check invoice.pdf --pages 3');
      for (let i = 0; i < job.inputs.length; i++) {
        // a file that cannot be read or checked fails on its own; the others are still checked
        try {
          const f = await read('in', i, job.inputs[i]), said: string[] = [], plain = await opened(f, s => said.push(s));
          /* (whether words are in it is said only of a file whose words may be read here) */
          const no = want.has('contains') && isPdf(f.bytes) ? await refusedOf(f.bytes, ...reads) : '';
          const r = await C.checkPdf(f.bytes, want, renderer, plain.bytes, hidden, no).catch(async e => { throw plain === f && await (await import('./unlock')).withoutLocks(f.bytes) === null ? new Error('it is locked with a password PDFBrick could not use.') : e; });
          if (r.some(x => !x.ok)) fail();
          say(json ? JSON.stringify({ file: f.name, passed: r.filter(x => x.ok).length, total: r.length, results: r, ...(said.length ? { warnings: said } : {}) }) : C.report(f.name, r).trimEnd());
          if (!json) said.forEach(warn);
        } catch (e) {
          fail();
          if (json) say(JSON.stringify({ file: job.inputs[i], passed: 0, total: 0, results: [], error: text(e) })); else warn(`${job.inputs[i]}: ${text(e)}`);
        }
      }
    } else if (job.mode === 'read') {
      const R = await import('./cli-read'), want = R.readWant(job.flags), json = job.flags.includes('--json'), until = Date.now() + want.seconds * 1000;
      if (!job.inputs.length) throw new Error('name the file to read, for example pdfbrick read report.pdf --pages 1-5');
      let left = 0; const hidden = want.find ? await (await import('./hidden-part')).hiddenFor(job.forAi) : [];
      /* (an AI app's search is told of each file as it is done: one that hangs the program loses only itself) */
      const tell = async (s: string) => { if (job.forAi && want.find) { const line = `${s}\n`; await invoke('cli_part', { text: line }); } else say(s); };
      for (let i = 0; i < job.inputs.length; i++) {
        /* (one that cannot be read fails on its own; with the time up, the files not looked at are said, never left out unsaid) */
        if (i && Date.now() > until) { left = job.inputs.length - i; break; }
        try {
          const f = await read('in', i, job.inputs[i]);
          if (want.find) {
            const no = isPdf(f.bytes) ? await refusedOf(f.bytes, ...reads) : ''; if (no) throw new Error(no);
            const r = await R.findWords(f, want.find, undefined, job.inputs.length > 1 ? 15_000 : 150_000, hidden);
            if (json) await tell(JSON.stringify({ index: i, file: f.name, ...r })); else { for (const h of r.hits) say(`${f.name}  ${h.where}: ${h.text}`); if (r.noText) say(`${f.name}: no text in it (a scan needs ocr first)`); if (r.partly) warn(`${f.name}: ${r.partly}`); }
          } else {
            if (!isPdf(f.bytes)) throw new Error(/\.(docx?|xlsx?|xlsm|pptx?)$/i.test(f.name) ? `not a PDF: ${job.forAi ? 'read_office' : 'pdfbrick office read'} reads Word, Excel and PowerPoint files` : `not a PDF. For words in a text file, ${job.forAi ? 'use search_files' : 'use pdfbrick read --find WORDS'}`);
            const no = await refusedOf(f.bytes, ...reads); if (no) throw new Error(no);
            const locks: string[] = [], plain = await opened(f, s => locks.push(s)), r = await R.readPages(plain, want);
            for (const s of locks) if (job.forAi) say(`PDFBrick-note: ${s}`); else if (!json) warn(s);
            if (job.forAi) { const { noteForAi } = await import('../agent/hidden'); const n = await noteForAi(plain.bytes, r.text, r.read).catch(() => 'This file could not be checked for hidden text.'); if (n) say(`PDFBrick-note: ${n}`); }
            say(json ? JSON.stringify({ index: i, ...r, ...(locks.length ? { warnings: locks } : {}) }) : `${r.text}${r.next ? `\n\n[Pages ${r.next} and on were left out: --pages ${r.next}-]` : ''}`);
          }
        } catch (e) { fail(); if (json) await tell(JSON.stringify({ index: i, file: job.inputs[i], error: text(e) })); else warn(`${job.inputs[i]}: ${text(e)}`); }
      }
      if (left) { if (json) say(JSON.stringify({ left })); else warn(`${left} files were not looked at: the time was up`); fail(); }
    } else if (job.mode === 'office') {
      const { runOffice } = await import('./cli-office');
      if (!(await runOffice(job, { file: () => read('in', 0, job.inputs[0]), list: async () => (job.withs.length ? (await read('with', 0, job.withs[0])).bytes : null), other: async () => (job.withs.length ? read('with', 0, job.withs[0]) : null), write: f => write(f, 0), say, warn }))) fail();
    } else if (job.mode === 'flow') {
      // the flow file is the first --with file; the inputs run through it together, as in Workflow Studio
      const json = job.flags.includes('--json'), stray = job.flags.filter(f => f !== '--json');
      if (stray.length) throw new Error(`${stray.join(' ')}: pdfbrick flow takes -o, --json and --timeout`);
      const { flowFromFile } = await import('../workflow/flowfile'), { runSteps } = await import('../workflow/run-steps');
      const flow = flowFromFile(new TextDecoder().decode((await read('with', 0, job.withs[0])).bytes));
      if (!job.inputs.length) throw new Error('name the files to run it on');
      if (job.forAi) { const { askPerson } = await import('./flow-ask'), a = await askPerson(flow.name, flow.steps.map(s => ({ brick: s.step, params: s.params }))); if (a !== 'yes') { say(JSON.stringify({ declined: a })); await invoke('cli_done', { code: 1, out, err }); return; } }
      const said: string[] = [], warned: string[] = [], wrote: string[] = [], failed = new Map<number, string>();
      let ok = false;
      try {
        const inputs = await Promise.all(job.inputs.map((n, i) => read('in', i, n)));
        const made = await runSteps(flow, inputs, s => { if (json) said.push(s); else say(s); }, failed);
        // a file that stopped part way is a file not done: exit 1 and named, while the others' results are still written
        for (const [k, why] of failed) { const s = `not done: ${k < 0 ? 'the merged file' : job.inputs[k]}: ${why}`; if (json) warned.push(s); else warn(s); }
        if (!made.length) throw new Error('the workflow made nothing');
        if (job.outFile && made.length > 1) throw new Error(`the workflow made ${made.length} files; give -o a folder (end it with \\), so nothing is written over`);
        const wrong = wrongEnding(made[0], job.outName); if (wrong) throw new Error(wrong);
        const { signatureLost } = await import('../inspect/doc-tests');
        for (const f of made) {
          const at = await write(f, 0); wrote.push(at); if (!json) say(`wrote ${at}`);
          const gone = await signatureLost(f.from.map(k => inputs[k].bytes), f.bytes); if (gone) { const s = `${f.name}: ${gone}`; if (json) warned.push(s); else warn(s); }
        }
        ok = !failed.size;
        if (!ok) fail();
      } catch (e) { fail(); if (json) warned.push(text(e)); else warn(text(e)); }
      if (json) say(JSON.stringify({ files: job.inputs, ok, wrote, failed: [...failed].map(([k, why]) => ({ file: k < 0 ? null : job.inputs[k], why })), messages: said, warnings: warned }));
    } else {
      const def = toolNamed(job.tool);
      if (job.mode === 'help' && job.flags.includes('--json')) {
        /* as data, read from the file given (what a form asks for, say) */
        if (U.INTERACTIVE.has(def.id)) throw new Error(`${def.label} is a window to work in; open it in the app`);
        let raw: Uint8Array | undefined;
        const f = job.inputs.length ? await read('in', 0, job.inputs[0]).then(x => (raw = x.bytes, TAKES_LOCKED.has(def.id) ? x : opened(x, () => {}))) : def.needsDocument ? { name: 'blank.pdf', bytes: await U.samplePdf() } : null;
        const asFile = f && !def.needsDocument && (TAKES_LOCKED.has(def.id) || !isPdf(f.bytes));
        const id = f && !asFile ? await openFor(f.name, f.bytes, raw ?? f.bytes) : null;
        const withs = await Promise.all(job.withs.map((n, i) => read('with', i, n)));
        const settings = (await U.settingsOf(def.id, id, asFile ? [f, ...withs] : withs)).flatMap(x => U.schemaOf(x, !job.inputs.length));
        const fields = def.id === 'form-data' && f && job.inputs.length && !await refusedOf(raw ?? f.bytes, ...reads) ? await import('../forms/model').then(async M => M.fieldsOf(await M.load(f.bytes)).map(({ name, kind, options, value, required, readOnly, page }) => ({ name, kind, ...(options.length ? { options } : {}), value, required, readOnly, page: page + 1 }))) : undefined;
        say(JSON.stringify({ tool: def.id, settings, ...(U.NEEDS_WITH[def.id] ? { with: U.NEEDS_WITH[def.id] } : {}), ...(fields ? { fields } : {}) }));
      } else if (job.mode === 'help') {
        say(`${def.label}\npdfbrick run ${def.id} FILE.pdf [settings] [-o OUT] [--with FILE] [--yes]`);
        if (U.INTERACTIVE.has(def.id)) say('  a window to work in, in the app; it does not run from the command line');
        else {
          // the settings are found by starting the tool on a file: the one given, or a small sample
          let id: string | null = null;
          if (def.needsDocument) {
            const g = job.inputs.length ? await read('in', 0, job.inputs[0]) : { name: 'blank.pdf', bytes: await U.samplePdf() }, f = await opened(g, warn);
            id = await openFor(f.name, f.bytes, g.bytes);
            if (job.inputs.length > 1) say(`  (the settings were read from ${job.inputs[0]}; the other files are not used for --help)`);
          }
          try {
            const forms = await U.settingsOf(def.id, id, await Promise.all(job.withs.map((n, i) => read('with', i, n))));
            if (U.NEEDS_WITH[def.id]) say(`needs:\n  --with FILE\n      ${U.NEEDS_WITH[def.id]}`);
            say(forms.length ? `settings:\n${forms.flatMap(U.describe).join('\n')}` : '  no settings: it runs as it is');
          } catch (e) { warn(text(e)); fail(); }
        }
      } else {
        if (U.INTERACTIVE.has(def.id)) throw new Error(`${def.label} is a window to work in; open it in the app`);
        const { flags, rest } = U.parseFlags(job.flags);
        /* (a word that is no setting is said, never passed over: the job would run without what was asked) */
        if (rest.length) throw new Error(`"${rest[0].slice(0, 60)}" is not a setting of ${def.label}, so nothing was changed. Settings are written --name value; pdfbrick run ${def.id} --help lists them`);
        const json = flags.get('json') === 'true'; flags.delete('json');
        const extra = await Promise.all(job.withs.map((n, i) => read('with', i, n)));
        type Target = { name: string; index: number; bytes?: Uint8Array };
        let targets: (Target | null)[] = job.inputs.map((name, index) => ({ name, index }));
        if (!def.needsDocument && targets.length) {
          // a tool that makes a PDF from other files (images to PDF, a Word file): the files that are not PDFs are
          // what it works with, as --with files; it runs once on them, or on each PDF given beside them
          const all = await Promise.all(job.inputs.map(async (name, index) => ({ name, index, bytes: (await read('in', index, name)).bytes })));
          /* (Bates numbering works on PDFs alone: another file is said to be none, never left out unsaid) */
          const asFile = (f: File) => def.id !== 'bates' && (TAKES_LOCKED.has(def.id) || !isPdf(f.bytes));
          extra.push(...all.filter(asFile));
          targets = all.filter(f => !asFile(f));
          if (!targets.length) targets = [null];
        }
        if (!targets.length) targets = def.needsDocument ? [] : [null];
        if (!targets.length) throw new Error(`${def.label} works on a PDF: name one, for example pdfbrick run ${def.id} file.pdf`);
        /* pages the check on a change could not compare (core/verify.ts): said in the app's window, so said here too */
        let unlike = 0; (await import('../core/verify')).onUnchecked(n => { unlike += n; });
        /* Bates numbers run on from file to file: each run starts where the one before ended */
        const inOrder = def.id === 'bates' && targets.length > 1, first = flags.has('first-number') ? 'first-number' : 'start'; let broken = '';
        for (const t of targets) {
          unlike = 0;
          if (targets.length > 1 && t && !json) say(`${t.name}:`);
          const said: string[] = [], warned: string[] = [], wrote: string[] = [];
          /* what the tool says is held until its files are written: "Made a copy" is not said of one that could not be */
          const tell = () => { if (!json) for (const s of said.splice(0)) say(s); };
          let ok = false, done = false, changed = false, id: string | null = null, given: Uint8Array | null = null, locked = false;
          // each file on its own: one that cannot be read, opened or written fails, and the next one still runs
          try {
            if (broken) throw new Error(`not numbered: the numbers run on from file to file, and ${broken} was not done`);
            if (t) {
              const f = t.bytes ? { name: t.name, bytes: t.bytes } : await read('in', t.index, t.name);
              if (!isPdf(f.bytes)) throw new Error(`${t.name} is not a PDF`);
              const plain = await opened(f, s => { if (json) warned.push(s); else warn(s); });
              id = await openFor(plain.name, plain.bytes, f.bytes);
              given = f.bytes; locked = plain !== f;
            }
            if (id && job.forAi && readsOut(def.id)) insist(id, 'ai');
            const r = await U.runUnattended(def.id, id, { flags, extra, yes: flags.get('yes') === 'true', say: s => { const x = tidy(s); if (x) said.push(x); }, warn: s => { if (json) warned.push(s); else warn(s); } });
            changed = r.changed; done = !r.failed;
            /* (a form that did not take an answer: what those fields take, so that the next call can give it) */
            if (def.id === 'form-data' && given && flags.has('answers')) { const s = await refusedAnswers(locked && id ? controller.current(id).bytes : given, flags.get('answers')!, [...said, ...warned].join('\n')).catch(() => ''); if (s) { if (json) warned.push(s); else warn(s); } }
            if (unlike) { const s = `${unlike === 1 ? '1 page' : `${unlike} pages`} could not be compared with the original: look through the file before you rely on it`; if (json) warned.push(s); else warn(s); }
            /* an AI app reading a file is told what a person looking at it would not see (agents.rs hands this on apart from the text) */
            if (job.forAi && !r.failed && given && def.id === 'pdf-to-markdown') { const { noteForAi } = await import('../agent/hidden'); const n = await noteForAi(locked && id ? controller.current(id).bytes : given, r.outputs.map(x => new TextDecoder().decode(x.bytes)).join('\n')).catch(() => 'This file could not be checked for hidden text.'); if (n) said.push(`PDFBrick-note: ${n}`); }
            if (r.failed) { fail(); tell(); }
            /* unchanged, the file read in is what goes out, byte for byte (never a working copy of it: final review P3-1) */
            /* (nor is one whose author limits it handed back without those limits) */
            const copyOut = locked && !!id && may(id, 'edit');
            const { files: made, unchanged } = toWrite(r.outputs, id ? { name: controller.get(id).name, /* (a locked file goes out as its working copy, as the window saves it) */ bytes: r.changed || copyOut || !given ? await (await import('./going-out')).goingOut(id, controller.current(id).bytes) : given } : null, r.changed, r.failed, !!job.outFile);
            // -o naming one file takes one result: with more, none is written, so the file -o names is not replaced
            // by the first and then left half done
            if (job.outFile && made.length > 1) throw new Error(`${def.label} made ${made.length} files (${made.map(f => f.name).join(', ')}); give -o a folder (end it with \\)`);
            const wrong = made.length ? wrongEnding(made[0], job.outName) : null; if (wrong) throw new Error(wrong);
            const { signatureLost } = await import('../inspect/doc-tests'), from = [...(given ? [given] : []), ...extra.map(f => f.bytes)];
            for (const f of made) { const gone = await signatureLost(from, f.bytes); if (gone && ![...said, ...warned].some(s => s.includes(gone))) { if (json) warned.push(gone); else warn(gone); break; } }
            try { for (const f of made) wrote.push(await write(f, t?.index ?? 0)); tell(); }
            /* (the files that were written are named even when a later one could not be) */
            finally { if (!json) for (const at of wrote) say(`wrote ${at}`); }
            if (unchanged && !copyOut && !json) say('the file did not change; it was written unchanged');
            if (!made.length && !r.failed && !json) say('nothing to write: the file did not change');
            ok = !r.failed;
            if (inOrder && id && ok) flags.set(first, String(Number(flags.get(first) ?? 1) + controller.current(id).pageCount));
          } catch (e) { if (done) said.length = 0; tell(); if (json) warned.push(text(e)); else warn(text(e)); fail(); if (e instanceof U.UnknownSetting) code = 2; }
          // each file is let go once its results are written, so a long batch does not keep them all in memory
          finally { if (inOrder && !ok && t && !broken) broken = t.name; if (id) { const { closeDoc } = await import('./actions'); await closeDoc(id, true); } }
          // ok only when the tool did it and every result was written
          if (json) say(JSON.stringify({ file: t?.name ?? null, ok, changed, wrote, messages: said, warnings: warned }));
        }
      }
    }
  } catch (e) { warn(text(e)); code = 2; }
  await invoke('cli_done', { code, out, err });
}
