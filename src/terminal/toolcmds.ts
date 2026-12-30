// Every tool as a Terminal command (Adeeb 2026-11-30): run TOOL, or the tool's own name (compress, ocr, watermark…),
// with its window's settings as flags (TOOL --help lists them). Files can be open ones (/files/…) or ones in a folder
// you mounted (/mnt/NAME/…); several files run one after another. Results open as tabs, or go where -o says: a
// mounted folder (mount pick --write), or ~ for text. --dry-run works on a copy and only says what would change.
import { controller } from '../app/state';
import { insist } from '../core/controller';
import { FULL, rightsOf, setRights } from '../core/rights';
import { pdfRights, refusedOf } from '../core/pdf-rights';
import { TOOLS, toolById, findTools } from '../tools/registry';
import { ShError, BUILTINS, type AppCmd, type Io, type Shell } from './sh';
import { parseFlags, runUnattended, settingsOf, describe, schemaOf, samplePdf, INTERACTIVE, NEEDS_WITH, type Output } from './unattended';
import { mounts, pickMount, unmount, splitMount, readMount, writeMount } from './mounts';

type Def = (name: string, usage: string, help: string, cmd: AppCmd) => void;
const TEXT = /\.(txt|md|csv|tsv|json|xml|html?|svg)$/i;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** -o, --with (repeatable) and --dry-run taken out of the words; the rest is left for the tool's own flags. */
function split(args: string[]) {
  let out: string | undefined, dry = false; const withs: string[] = [], rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-o' || a === '--out') { out = args[++i]; if (!out) throw new ShError('-o needs a place: a name, /mnt/FOLDER/ or ~/NAME'); }
    else if (a === '--with') { const w = args[++i]; if (w === undefined) throw new ShError('--with needs a file'); withs.push(w); }
    /* (the same written --name=value, as on the command line) */
    else if (a === '--out=') throw new ShError('-o needs a place: a name, /mnt/FOLDER/ or ~/NAME');
    /* (the shell leaves the ~ of --out=~/x as it is) */
    else if (a.startsWith('--out=')) out = a.slice(6).replace(/^~(?=\/|$)/, '/home');
    else if (a.startsWith('--with=') && a.length > 7) withs.push(a.slice(7));
    else if (a === '--dry-run') dry = true;
    else rest.push(a);
  }
  return { out, dry, withs, rest };
}

export function registerToolCommands(def: Def, taken: (name: string) => boolean, fileNames: () => Map<string, string>, activeDoc: () => string | null) {
  /** A word naming a file: an open one (name or /files/name), or one in a mounted folder (/mnt/NAME/file). */
  async function resolve(w: string, sh: Shell): Promise<{ kind: 'doc'; id: string } | { kind: 'mnt'; name: string; bytes: Uint8Array }> {
    const p = sh.path(w), m = splitMount(p);
    if (m) {
      if (!m.file) throw new ShError(`${w} is a folder; name its files, for example ${w.replace(/\/?$/, '/')}*.pdf`);
      return { kind: 'mnt', name: m.file, bytes: await readMount(m.m, m.file) };
    }
    const base = p.startsWith('/files/') ? p.slice(7) : w, id = fileNames().get(base);
    if (!id) throw new ShError(`${w}: not an open file or a file in a mounted folder (ls /files, ls /mnt)`);
    return { kind: 'doc', id };
  }
  const bytesOf = async (w: string, sh: Shell): Promise<Output> => {
    const r = await resolve(w, sh);
    if (r.kind === 'doc') insist(r.id, 'copy');
    return r.kind === 'doc' ? { name: controller.get(r.id).name, bytes: controller.current(r.id).bytes } : { name: r.name, bytes: r.bytes };
  };

  /** Where results go: open as tabs (no -o, or a plain name), a mounted folder, or ~ (text; a plain name too). */
  async function deliver(files: Output[], out: string | undefined, many: boolean, io: Io, sh: Shell) {
    const { openFiles } = await import('../app/actions');
    let dest = out ? sh.path(out) : '';
    const m = dest ? splitMount(dest) : null;
    /* (~ itself, or a folder in it: the results go inside) */
    if (dest === '/home' || (dest.startsWith('/home/') && (/\/$/.test(out!) || await sh.fs.isDir(dest)))) dest += '/';
    // a plain name (no folder in it) is the name of the result wherever it goes: a tab for a PDF, a file in ~ for
    // text, whatever folder the Terminal is in (/files is read-only)
    /* (a folder named that is not there: said, and nothing is written in its place) */
    const wrong = out ? await sh.unfit(out) : ''; if (wrong) throw new ShError(`${out}: ${wrong}`);
    const plain = !!out && !/[/\\~]|^\.\.?$/.test(out);
    if (out && !plain && !m && !dest.startsWith('/home/')) throw new ShError(`${out}: results go to a mounted folder (-o /mnt/FOLDER/), to ~ (text), or to a tab (a plain name)`);
    for (const f of files) {
      if (m) {
        const name = m.file && !many && files.length === 1 ? m.file : f.name;
        const used = await writeMount(m.m, name, f.bytes);
        io.out(`wrote /mnt/${m.m.name}/${used}${used !== name ? ` (${name} was there already)` : ''}\n`);
      } else if (dest.startsWith('/home/') || ((!out || plain) && TEXT.test(f.name) && !/\.pdf$/i.test(f.name))) {
        if (!TEXT.test(f.name)) throw new ShError(`${f.name} is not text, and ~ keeps text only: write it to a mounted folder with -o /mnt/FOLDER/`);
        const home = plain ? (files.length === 1 && !many ? `/home/${out}` : '/home/') : dest;
        const p = home.startsWith('/home/') && !home.endsWith('/') && files.length === 1 ? home : `${home.startsWith('/home/') ? home.replace(/\/?$/, '/') : '/home/'}${f.name}`;
        /* a result never takes the place of a file that is there (your own notes, the result of a file of the same
           name): it gets the next free name, and that is said */
        let to = p; for (let n = 2; (await sh.fs.isDir(to)) || (await sh.fs.info(to)) !== null; n++) to = p.replace(/(\.[^./]*)?$/, ` (${n})$1`);
        if (!(await sh.fs.write(to, new TextDecoder().decode(f.bytes)))) throw new ShError(`${to.replace(/^\/home/, '~')}: ${sh.fs.whyNot?.(to) ?? 'not written'}`);
        io.out(`wrote ${to.replace(/^\/home/, '~')}${to !== p ? ` (${p.split('/').pop()} was there already)` : ''}\n`);
      } else if (/\.pdf$/i.test(f.name) || /^application\/pdf/.test(f.type ?? '')) {
        const name = out && !many && files.length === 1 ? (/\.pdf$/i.test(out) ? out : `${out}.pdf`) : f.name;
        // the result opens as a tab, but the file in view stays the one in view (a script goes on working on it)
        const { state } = await import('../app/state'), { switchDoc } = await import('../app/actions'), was = state.activeDoc;
        for (const id of await openFiles([{ name, bytes: f.bytes }])) controller.get(id).savedRevisionId = null;
        if (was && was !== state.activeDoc && controller.list().some(x => x.id === was)) switchDoc(was);
        io.out(`opened ${name} as a tab\n`);
      } else throw new ShError(`${f.name} is not a PDF: keep it with -o /mnt/FOLDER/ (a folder mounted with --write)`);
    }
  }

  async function run(toolId: string, args: string[], io: Io, sh: Shell): Promise<number> {
    const def = toolById(toolId); if (!def) throw new ShError(`no tool called ${toolId} (tools lists them)`);
    const { out, dry, withs, rest } = split(args);
    const { flags, rest: words } = parseFlags(rest);
    if (flags.has('help')) {
      const on = words[0] ? await resolve(words[0], sh).then(r => (r.kind === 'doc' ? r.id : null)) : activeDoc();
      io.out(`${def.label}${INTERACTIVE.has(toolId) ? ' (a window to work in: tool ' + toolId + ' opens it)' : ''}\n${toolId} [FILES…] [settings] [-o WHERE] [--with FILE] [--yes] [--dry-run]\n`);
      if (INTERACTIVE.has(toolId)) return 0;
      if (def.needsDocument && !on) { io.out('  (open a PDF to see this tool\'s settings)\n'); return 0; }
      let forms;
      try { forms = await settingsOf(toolId, on); } catch (e) { io.err(`  ${e instanceof Error ? e.message : String(e)}\n`); return 1; }
      io.out(forms.length ? `settings:\n${forms.flatMap(describe).join('\n')}\n` : '  no settings: it runs as it is\n');
      return 0;
    }
    const extra = await Promise.all(withs.map(w => bytesOf(w, sh)));
    /* (a PDF to unlock is handed over as a file: it may not open as a document) */
    if (toolId === 'unlock') extra.push(...await Promise.all(words.splice(0).map(w => bytesOf(w, sh))));
    const targets = words.length ? words : activeDoc() ? [null] : def.needsDocument ? [] : [null];
    if (!targets.length) throw new ShError(`${def.label} works on a PDF: name one (ls /files, ls /mnt), or open one first`);
    const many = targets.length > 1;
    if (many && out && (splitMount(sh.path(out))?.file || (!/[/\\~]/.test(out) && /\.\w{1,5}$/.test(out)))) throw new ShError('with several files, -o must be a folder: -o /mnt/FOLDER/');
    let failed = 0;
    const json = flags.get('json') === 'true'; flags.delete('json');
    if (flags.has('timeout')) { flags.delete('timeout'); io.err('--timeout is for pdfbrick.exe on the command line; in the Terminal a tool runs until it is done\n'); }
    const log: string[] = [];
    for (const t of targets) {
      const r = t === null ? { kind: 'doc' as const, id: activeDoc() } : await resolve(t, sh);
      // a file from a mounted folder (or a dry run) works on its own copy, closed afterwards
      let id = r.kind === 'doc' ? r.id : null, temp = false;
      if (r.kind === 'mnt' || (dry && id)) {
        const src = r.kind === 'mnt' ? { name: r.name, bytes: r.bytes } : { name: controller.get(id!).name, bytes: controller.current(id!).bytes };
        /* (a file locked against changes opens as the window opens it: a working copy without its locks) */
        const f = r.kind === 'mnt' ? await (await import('../app/cli')).opened(src, s => io.err(`${s}\n`)) : src;
        const rights = r.kind === 'mnt' ? (f.bytes === src.bytes ? FULL : await pdfRights(src.bytes)) : rightsOf(id!);
        id = await controller.open(f.name, f.bytes); temp = true;
        setRights(id, rights);
      }
      const label = id ? controller.get(id).name : def.label;
      // with --json each file is one line of JSON and nothing else, so a script reads the output line by line
      if (many && !json) io.out(`${label}:\n`);
      const pagesBefore = id ? controller.current(id).pageCount : 0, sizeBefore = id ? controller.current(id).bytes.length : 0;
      /* with -o the result goes there and the open file stays as it is: its drawings are put in first, so the version it
         goes back to has them */
      const back = id && !temp && out && !dry ? await (async () => { const { drawings } = await import('../draw/store'); if (drawings.isDirty(id)) { const { commitDrawings } = await import('../draw/commit'); await commitDrawings(id, 'editable', true); } return controller.current(id).id; })() : null;
      const said: string[] = [], warned: string[] = [];
      let ok = false, changed = false;
      try {
        // the Terminal says where results go itself, so a tool's "it opened as a new tab" is left out
        const tidy = (s: string) => s.replace(/\s*(It|They) opened as (a )?new tabs?\.?/g, '').trim();
        const res = await runUnattended(toolId, id, { flags, extra, yes: flags.get('yes') === 'true', say: s => { if (!tidy(s)) return; if (json) said.push(tidy(s)); else io.out(`${tidy(s)}\n`); }, warn: s => { if (json) warned.push(tidy(s)); else io.err(`${tidy(s)}\n`); } });
        changed = res.changed;
        if (res.failed) failed++;
        if (dry) {
          const c = id ? controller.current(id) : null;
          if (json) { io.out(JSON.stringify({ file: id ? label : null, ok: !res.failed, dryRun: true, changed: res.changed, wrote: [], wouldMake: res.outputs.map(o => o.name), messages: said, warnings: warned }) + '\n'); continue; }
          io.out(`dry run: ${res.changed && c ? `the file would change (${pagesBefore} → ${c.pageCount} pages, ${(sizeBefore / 1024).toFixed(0)} → ${(c.bytes.length / 1024).toFixed(0)} KB)` : 'the file would not change'}${res.outputs.length ? `; it would make ${res.outputs.map(o => `${o.name} (${(o.bytes.length / 1024).toFixed(0)} KB)`).join(', ')}` : ''}\n`);
          continue;
        }
        const made = [...res.outputs];
        // a change to the file itself goes to -o when -o names a place
        if (res.changed && id && (out || r.kind === 'mnt')) made.push({ name: controller.get(id).name, bytes: await (await import('../app/going-out')).goingOut(id, controller.current(id).bytes) });
        const quiet: Io = json ? { ...io, out: s => { log.push(s.trim()); } } : io;
        if (made.length) await deliver(made, out, many, quiet, sh);
        else if (res.changed && id && !temp && !json) io.out(`changed ${label} (not saved yet: save, or undo)\n`);
        ok = !res.failed;
      } catch (e) {
        /* the desktop app's errors come as plain text */
        const why = e instanceof Error ? e.message : String(e);
        failed++; if (json) warned.push(why); else io.err(`${why}\n`);
      } finally {
        if (back !== null && id && controller.list().some(d => d.id === id) && controller.current(id).id !== back) controller.restore(id, back);
        if (temp && id) { const { closeDoc } = await import('../app/actions'); await closeDoc(id, true); }
      }
      // ok only when the results were also written; warnings apart from the other messages
      if (json && !dry) io.out(JSON.stringify({ file: id ? label : null, ok, changed, wrote: log.splice(0), messages: said, warnings: warned }) + '\n');
    }
    return failed ? 1 : 0;
  }

  def('run', 'run TOOL [FILES…] [--setting value…] [-o WHERE]', 'Runs any tool without its window. TOOL --help lists its settings; tools lists the tools.', async (a, io, sh) => {
    if (!a[0] || a[0].startsWith('-')) throw new ShError('say which tool, for example run compress --help (tools lists them)');
    const t = toolById(a[0]) ?? findTools(a[0])[0]; if (!t) throw new ShError(`no tool called ${a[0]} (tools lists them)`);
    return run(t.id, a.slice(1), io, sh);
  });
  def('tools', 'tools [word] [--json]', 'Lists the tools you can run by name (with a word: only those that match; --json: each with its settings, for programs).', async (a, io) => {
    const words = a.filter(x => x !== '--json');
    // each line is written as soon as it is known: finding every tool's settings takes a while
    if (a.includes('--json')) { await toolSchemas(activeDoc(), line => io.out(line + '\n'), words.length ? findTools(words.join(' ')).map(t => t.id) : undefined); return 0; }
    const list = a.length ? findTools(a.join(' ')) : TOOLS.filter(t => t.load);
    for (const t of list) io.out(`  ${t.id.padEnd(22)}${t.label}${INTERACTIVE.has(t.id) ? '  (window: tool ' + t.id + ')' : ''}\n`);
    io.out(`${plural(list.length, 'tool')}. Run one by its name; NAME --help lists its settings.\n`); return 0;
  });
  // each tool by its own name, unless a command already has it (rotate, merge, reverse keep their own short forms)
  for (const t of TOOLS) if (t.load && !(t.id in BUILTINS) && !taken(t.id)) def(t.id, `${t.id} [FILES…] [settings] [-o WHERE]`, '', async (a, io, sh) => run(t.id, a, io, sh));

  def('check', 'check [FILES…] --pages 3 --contains TEXT --fonts-embedded …', 'Checks what a document must be before it goes out: each condition passes or fails (check --help lists them).', async (a, io, sh) => {
    const C = await import('./check');
    if (a.includes('--help') || !a.length) { io.out(`check [FILES…] [conditions] [--json]\nconditions: ${C.CHECKS.join(', ')}\nNo files: the file in view. Any failure makes the exit code 1.\n`); return a.length ? 0 : 2; }
    const { files, want, json } = C.readConditions(a);
    const { renderer } = await import('../app/state');
    const list = files.length ? files : activeDoc() ? [''] : [];
    if (!list.length) throw new ShError('name a file, or open one first');
    let failed = 0;
    for (const w of list) {
      // a file that cannot be read or checked fails on its own; the others are still checked
      try {
        const f = w ? await bytesOf(w, sh) : { name: controller.get(activeDoc()!).name, bytes: controller.current(activeDoc()!).bytes };
        /* (whether words are in it is said only of a file whose words may be copied) */
        let no = w ? await refusedOf(f.bytes, 'copy') : ''; if (!w) try { insist(activeDoc()!, 'copy'); } catch (e) { no = (e as Error).message; }
        const r = await C.checkPdf(f.bytes, want, renderer, undefined, undefined, no);
        if (r.some(x => !x.ok)) failed++;
        io.out(json ? JSON.stringify({ file: f.name, passed: r.filter(x => x.ok).length, total: r.length, results: r }) + '\n' : C.report(f.name, r));
      } catch (e) {
        failed++; const why = e instanceof Error ? e.message : String(e);
        if (json) io.out(JSON.stringify({ file: w || null, passed: 0, total: 0, results: [], error: why }) + '\n'); else io.err(`${w || 'the file in view'}: ${why}\n`);
      }
    }
    return failed ? 1 : 0;
  });
  def('flow', 'flow NAME|FILE.flow.json [FILES…] [-o WHERE] [--dry-run]', 'Runs a Workflow Studio workflow (by its name, or a flow file in ~ or /mnt) on files, all together as the studio does.', async (a, io, sh) => {
    const { out, dry, rest } = split(a);
    if (!rest[0]) throw new ShError('say which workflow: flow NAME FILES… (Workflow Studio lists them; Export as script saves one as a file)');
    const { flowFromFile } = await import('../workflow/flowfile');
    const [{ loadFlows }, { runSteps }] = await Promise.all([import('../workflow/store'), import('../workflow/run-steps')]);
    const want = rest[0], byName = loadFlows().find(w => w.name.toLowerCase() === want.toLowerCase());
    let flow = byName;
    if (!flow) { const p = sh.path(want), t = await sh.fs.read(p); if (t === null) throw new ShError(`no workflow called ${want}, and no flow file there`); flow = flowFromFile(t); }
    if (rest.length < 2 && activeDoc()) insist(activeDoc()!, 'copy', 'edit');
    const words = rest.slice(1), inputs = words.length ? await Promise.all(words.map(w => bytesOf(w, sh))) : activeDoc() ? [{ name: controller.get(activeDoc()!).name, bytes: controller.current(activeDoc()!).bytes }] : [];
    if (!inputs.length) throw new ShError('name the files, or open one first');
    const failed = new Map<number, string>();
    const made = await runSteps(flow, inputs, s => io.out(`${s}\n`), failed);
    // a file that stopped part way is named, and the command ends with 1 (the others' results are still delivered)
    for (const [k, why] of failed) io.err(`not done: ${k < 0 ? 'the merged file' : inputs[k].name}: ${why}\n`);
    if (!made.length) { io.out('the workflow made nothing\n'); return 1; }
    // the steps work on copies of the files, so a dry run only leaves out writing the results
    if (dry) { io.out(`dry run: it would make ${made.map(o => `${o.name} (${(o.bytes.length / 1024).toFixed(0)} KB)`).join(', ')}\n`); return failed.size ? 1 : 0; }
    await deliver(made, out, made.length > 1, io, sh);
    return failed.size ? 1 : 0;
  });
  def('rights', 'rights [in ADDRESS | out]', 'Signs in to your rights server for Protect for people (protect-people), here, on the command line and for AI apps, until the server ends it (half a day) or rights out.', async (a, io) => {
    const C = await import('../rights/client');
    if (!C.canUse()) throw new ShError('this works in the PDFBrick app on a computer');
    if (!a.length) { const l = await C.lentTo(); io.out(l ? `signed in to ${l.server} as ${l.name} (rights out ends it)\n` : 'not signed in for the Terminal, the command line and AI apps (rights in ADDRESS)\n'); return 0; }
    if (a[0] === 'out' && a.length === 1) { const l = await C.lentTo(); if (l) { await C.signedIn(l.server); await C.signOut(l.server); } await C.unlend(); io.out('signed out\n'); return 0; }
    if (a[0] !== 'in' || a.length !== 2) throw new ShError('rights in ADDRESS signs in, rights out signs out, rights says who is signed in');
    const server = C.plainAddress(a[1]); if (!server) throw new ShError('that is not the address of a rights server; it starts with https://');
    const { asks } = await import('../app/rights-window');
    const enter = () => C.signIn(server, { ...asks, trust: async () => true });
    if (!await enter()) { io.out('not signed in\n'); return 1; }
    /* (signed in here long ago, and over by now: once more) */
    const kept = await C.lend(server).catch(async e => { if (!(e instanceof C.RightsError) || e.code !== 'sign-in') throw e; return await enter() && C.lend(server); });
    if (!C.signedInAs(server)) { io.out('not signed in\n'); return 1; }
    io.out(`signed in to ${server} as ${C.signedInAs(server)?.name ?? ''}\n`);
    if (!kept) { io.err('this computer could not keep it, so it counts only in this window\n'); return 1; }
    io.out('the command line and AI apps can now protect documents for people; giving access still needs --yes, or your yes to the AI app\n'); return 0;
  });
  def('mount', 'mount [pick [--write]]', 'Lists the folders you granted, or (pick) grants one in the system\'s folder window. It shows as /mnt/NAME.', async (a, io) => {
    if (a[0] === 'pick') {
      const m = await pickMount(a.includes('--write'));
      if (!m) { io.out('no folder chosen\n'); return 1; }
      io.out(`/mnt/${m.name} is ${m.path}${m.write ? ' (results can be written there; nothing is replaced)' : ' (read-only; mount pick --write allows results there)'}\n`); return 0;
    }
    if (a.length) throw new ShError('mount lists the folders; mount pick grants one (add --write for results)');
    const list = mounts();
    io.out(list.length ? list.map(m => `/mnt/${m.name.padEnd(18)} ${m.path}${m.write ? '  (write)' : '  (read-only)'}`).join('\n') + '\n' : 'no folders mounted (mount pick grants one)\n');
    return 0;
  });
  def('umount', 'umount NAME', 'Takes a mounted folder away again (the Terminal can no longer see it).', async (a, io) => {
    const n = (a[0] ?? '').replace(/^\/mnt\//, '').replace(/\/$/, '');
    if (!n) throw new ShError('say which folder, for example umount Invoices (mount lists them)');
    if (!(await unmount(n))) throw new ShError(`${n} is not mounted (mount lists them)`);
    io.out(`/mnt/${n} is gone\n`); return 0;
  });
}

/** Every tool (or those in `only`), with its settings as data: one JSON line each, each also given to `emit` as soon
 *  as it is known. Every line has the same keys. Tools that need a PDF are started on the file in view, or on a small
 *  PDF made for the purpose; a tool whose settings could not be found that way has settings null and an error, not
 *  an empty list (which means it has none). */
export async function toolSchemas(docId: string | null, emit?: (line: string) => void, only?: string[]): Promise<string[]> {
  let id = docId, temp = false;
  if (!id) { id = await controller.open('blank.pdf', await samplePdf()); temp = true; }
  const out: string[] = [];
  const put = (o: object) => { const line = JSON.stringify(o); out.push(line); emit?.(line); };
  try {
    for (const t of TOOLS) {
      if (!t.load || (only && !only.includes(t.id))) continue;
      const base = { id: t.id, label: t.label, group: t.group, needsPdf: !!t.needsDocument, needs: NEEDS_WITH[t.id] ?? null };
      if (INTERACTIVE.has(t.id)) { put({ ...base, scriptable: false, settings: [] }); continue; }
      try {
        /* (one that asks for a file before its settings is given a blank one: Remove password and its password; none seen
           that way may only mean that it did not take that file) */
        const forms = await settingsOf(t.id, t.needsDocument ? id : null).catch(async e => { if (t.needsDocument || !/--with FILE/.test(String(e))) throw e; return settingsOf(t.id, null, [{ name: 'blank.pdf', bytes: controller.current(id!).bytes }]).catch(() => []).then(f => { if (!f.length) throw e; return f; }); });
        put({ ...base, scriptable: true, settings: forms.flatMap(f => schemaOf(f, temp)) });
      }
      catch (e) { put({ ...base, scriptable: true, settings: null, error: e instanceof Error ? e.message : String(e) }); }
    }
  } finally { if (temp && id) { const { closeDoc } = await import('../app/actions'); await closeDoc(id, true); } }
  return out;
}

/** Flags of a tool, for Tab completion (--quality, --pages…). */
export async function flagsFor(toolId: string, docId: string | null): Promise<string[]> {
  const t = toolById(toolId); if (!t?.load || INTERACTIVE.has(toolId)) return [];
  try { return [...new Set((await settingsOf(toolId, docId)).flat().flatMap(f => (f.k === 'note' ? [] : [`--${f.id.toLowerCase()}`])))].concat(['--yes', '--dry-run', '--with', '--help']); } catch { return []; }
}
