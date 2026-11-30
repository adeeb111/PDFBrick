// Every tool as a Terminal command (Adeeb 2026-11-30): run TOOL, or the tool's own name (compress, ocr, watermark…),
// with its window's settings as flags (TOOL --help lists them). Files can be open ones (/files/…) or ones in a folder
// you mounted (/mnt/NAME/…); several files run one after another. Results open as tabs, or go where -o says: a
// mounted folder (mount pick --write), or ~ for text. --dry-run works on a copy and only says what would change.
import { controller } from '../app/state';
import { TOOLS, toolById, findTools } from '../tools/registry';
import { ShError, BUILTINS, type AppCmd, type Io, type Shell } from './sh';
import { parseFlags, runUnattended, settingsOf, describe, INTERACTIVE, type Output } from './unattended';
import { mounts, pickMount, unmount, splitMount, readMount, writeMount } from './mounts';

type Def = (name: string, usage: string, help: string, cmd: AppCmd) => void;
const TEXT = /\.(txt|md|csv|tsv|json|xml|html?|svg)$/i;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** -o, --with (repeatable) and --dry-run taken out of the words; the rest is left for the tool's own flags. */
function split(args: string[]) {
  let out: string | undefined, dry = false; const withs: string[] = [], rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-o' || a === '--out') { out = args[++i]; if (out === undefined) throw new ShError('-o needs a place: a name, /mnt/FOLDER/ or ~/NAME'); }
    else if (a === '--with') { const w = args[++i]; if (w === undefined) throw new ShError('--with needs a file'); withs.push(w); }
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
    return r.kind === 'doc' ? { name: controller.get(r.id).name, bytes: controller.current(r.id).bytes } : { name: r.name, bytes: r.bytes };
  };

  /** Where results go: open as tabs (no -o, or a plain name), a mounted folder, or ~ (text only). */
  async function deliver(files: Output[], out: string | undefined, many: boolean, io: Io, sh: Shell) {
    const { openFiles } = await import('../app/actions');
    const dest = out ? sh.path(out) : '';
    const m = dest ? splitMount(dest) : null;
    for (const f of files) {
      if (m) {
        const name = m.file && !many && files.length === 1 ? m.file : f.name;
        const used = await writeMount(m.m, name, f.bytes);
        io.out(`wrote /mnt/${m.m.name}/${used}${used !== name ? ` (${name} was there already)` : ''}\n`);
      } else if (dest.startsWith('/home/') || (!out && TEXT.test(f.name) && !/\.pdf$/i.test(f.name))) {
        if (!TEXT.test(f.name)) throw new ShError(`${f.name} is not text, and ~ keeps text only: write it to a mounted folder with -o /mnt/FOLDER/`);
        const p = dest.startsWith('/home/') && !dest.endsWith('/') && files.length === 1 ? dest : `${dest.startsWith('/home/') ? dest.replace(/\/?$/, '/') : '/home/'}${f.name}`;
        if (!(await sh.fs.write(p, new TextDecoder().decode(f.bytes)))) throw new ShError(`${p.replace(/^\/home/, '~')}: ${sh.fs.whyNot?.(p) ?? 'not written'}`);
        io.out(`wrote ${p.replace(/^\/home/, '~')}\n`);
      } else if (/\.pdf$/i.test(f.name) || /^application\/pdf/.test(f.type ?? '')) {
        const name = out && !many && files.length === 1 ? (/\.pdf$/i.test(out) ? out : `${out}.pdf`) : f.name;
        // the result opens as a tab, but the file in view stays the one in view (a script goes on working on it)
        const { state } = await import('../app/state'), { switchDoc } = await import('../app/actions'), was = state.activeDoc;
        await openFiles([{ name, bytes: f.bytes }]);
        const d = controller.list().at(-1); if (d) d.savedRevisionId = null;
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
      const forms = await settingsOf(toolId, on);
      io.out(forms.length ? `settings:\n${forms.flatMap(describe).join('\n')}\n` : '  no settings: it runs as it is\n');
      return 0;
    }
    const extra = await Promise.all(withs.map(w => bytesOf(w, sh)));
    const targets = words.length ? words : activeDoc() ? [null] : def.needsDocument ? [] : [null];
    if (!targets.length) throw new ShError(`${def.label} works on a PDF: name one (ls /files, ls /mnt), or open one first`);
    const many = targets.length > 1;
    if (many && out && splitMount(sh.path(out))?.file) throw new ShError('with several files, -o must be a folder: -o /mnt/FOLDER/');
    let failed = 0;
    for (const t of targets) {
      const r = t === null ? { kind: 'doc' as const, id: activeDoc() } : await resolve(t, sh);
      // a file from a mounted folder (or a dry run) works on its own copy, closed afterwards
      let id = r.kind === 'doc' ? r.id : null, temp = false;
      if (r.kind === 'mnt' || (dry && id)) {
        const src = r.kind === 'mnt' ? { name: r.name, bytes: r.bytes } : { name: controller.get(id!).name, bytes: controller.current(id!).bytes };
        id = await controller.open(src.name, src.bytes); temp = true;
      }
      const label = id ? controller.get(id).name : def.label;
      if (many) io.out(`${label}:\n`);
      const pagesBefore = id ? controller.current(id).pageCount : 0, sizeBefore = id ? controller.current(id).bytes.length : 0;
      try {
        // the Terminal says where results go itself, so a tool's "it opened as a new tab" is left out
        const tidy = (s: string) => s.replace(/\s*(It|They) opened as (a )?new tabs?\.?/g, '').trim();
        const res = await runUnattended(toolId, id, { flags, extra, yes: flags.get('yes') === 'true', say: s => { if (tidy(s)) io.out(`${tidy(s)}\n`); }, warn: s => io.err(`${tidy(s)}\n`) });
        if (res.failed) failed++;
        if (dry) {
          const c = id ? controller.current(id) : null;
          io.out(`dry run: ${res.changed && c ? `the file would change (${pagesBefore} → ${c.pageCount} pages, ${(sizeBefore / 1024).toFixed(0)} → ${(c.bytes.length / 1024).toFixed(0)} KB)` : 'the file would not change'}${res.outputs.length ? `; it would make ${res.outputs.map(o => `${o.name} (${(o.bytes.length / 1024).toFixed(0)} KB)`).join(', ')}` : ''}\n`);
          continue;
        }
        const made = [...res.outputs];
        // a change to the file itself goes to -o too when -o names a place (the open file keeps it either way)
        if (res.changed && id && (out || r.kind === 'mnt')) made.push({ name: controller.get(id).name, bytes: controller.current(id).bytes });
        if (made.length) await deliver(made, out, many, io, sh);
        else if (res.changed && id && !temp) io.out(`changed ${label} (not saved yet: save, or undo)\n`);
      } catch (e) {
        failed++; io.err(`${e instanceof Error ? e.message : String(e)}\n`); /* the desktop app's errors come as plain text */
      } finally {
        if (temp && id) { const { closeDoc } = await import('../app/actions'); await closeDoc(id, true); }
      }
    }
    return failed ? 1 : 0;
  }

  def('run', 'run TOOL [FILES…] [--setting value…] [-o WHERE]', 'Runs any tool without its window. TOOL --help lists its settings; tools lists the tools.', async (a, io, sh) => {
    if (!a[0] || a[0].startsWith('-')) throw new ShError('say which tool, for example run compress --help (tools lists them)');
    const t = toolById(a[0]) ?? findTools(a[0])[0]; if (!t) throw new ShError(`no tool called ${a[0]} (tools lists them)`);
    return run(t.id, a.slice(1), io, sh);
  });
  def('tools', 'tools [word]', 'Lists the tools you can run by name (with a word: only those that match).', async (a, io) => {
    const list = a.length ? findTools(a.join(' ')) : TOOLS.filter(t => t.load);
    for (const t of list) io.out(`  ${t.id.padEnd(22)}${t.label}${INTERACTIVE.has(t.id) ? '  (window: tool ' + t.id + ')' : ''}\n`);
    io.out(`${plural(list.length, 'tool')}. Run one by its name; NAME --help lists its settings.\n`); return 0;
  });
  // each tool by its own name, unless a command already has it (rotate, merge, reverse keep their own short forms)
  for (const t of TOOLS) if (t.load && !(t.id in BUILTINS) && !taken(t.id)) def(t.id, `${t.id} [FILES…] [settings] [-o WHERE]`, '', async (a, io, sh) => run(t.id, a, io, sh));

  def('mount', 'mount [pick [--write]]', 'Lists the folders you granted, or (pick) grants one in Windows\' folder window. It shows as /mnt/NAME.', async (a, io) => {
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

/** Flags of a tool, for Tab completion (--quality, --pages…). */
export async function flagsFor(toolId: string, docId: string | null): Promise<string[]> {
  const t = toolById(toolId); if (!t?.load || INTERACTIVE.has(toolId)) return [];
  try { return [...new Set((await settingsOf(toolId, docId)).flat().flatMap(f => (f.k === 'note' ? [] : [`--${f.id.toLowerCase()}`])))].concat(['--yes', '--dry-run', '--with', '--help']); } catch { return []; }
}
