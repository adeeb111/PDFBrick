// The Terminal's commands for 1.2.1's features, so the person, Ask's planner and AI agents (AppDoor's abilities and its
// shell) reach them the same way: kept copies (kept, restore), the conversion check (verify), who a file is from
// (sender), and what a search of Your files could see (coverage). Each says what it needs in its def (CmdSpec), so it is
// in the catalog by itself.
import { ShError, type Def, type Shell } from './sh';
import { bytesAt } from './filecmds';

const core = () => import('@tauri-apps/api/core');
const base = (p: string) => p.split(/[\\/]/).pop() ?? p;
const plainPath = (p: string) => p.replace(/^\\\\\?\\UNC\\/i, '\\\\').replace(/^\\\\\?\\/, '');

/** A file in a folder (/mnt/NAME/file) as its full path on the PC: an agent's folders, or the person's mounted ones. */
export async function fullPath(sh: Shell, word: string): Promise<string> {
  const p = sh.path(word), m = /^\/mnt\/([^/]+)\/(.+)$/.exec(p);
  if (!m) throw new ShError(`${word}: name a file in a folder (/mnt/NAME/file)`);
  const root = sh.places ? sh.places.roots?.().find(r => sh.places!.mntOf?.(r) === `/mnt/${m[1]}`) : (await import('./mounts')).mounts().find(x => x.name === m[1])?.path;
  if (!root) throw new ShError(`${word}: no folder /mnt/${m[1]} (ls /mnt lists them)`);
  return `${root.replace(/[\\/]+$/, '')}\\${m[2].replace(/\//g, '\\')}`;
}
/** The words without --json, and whether it was there. */
const jsonOf = (a: string[]) => ({ json: a.includes('--json'), w: a.filter(x => x !== '--json') });
const opt = (w: string[], name: string) => { const i = w.findIndex(x => x === `--${name}` || x.startsWith(`--${name}=`)); if (i < 0) return { v: undefined, rest: w }; const v = w[i].includes('=') ? w[i].slice(name.length + 3) : w[i + 1]; return { v, rest: w.filter((_, k) => k !== i && (w[i].includes('=') || k !== i + 1)) }; };

type Kept = { id: string; path: string; at: number; size: number };

export function registerDevCommands(def: Def) {
  def('kept', 'kept FILE [--json]', 'The copies PDFBrick kept of a file before a save wrote over it, newest first: when, how big, and the version restore puts back.', async (a, io, sh) => {
    const { json, w } = jsonOf(a);
    if (w.length !== 1) throw new ShError('name one file, for example kept /mnt/Docs/lease.pdf');
    const path = await fullPath(sh, w[0]), list = (await (await core()).invoke<Kept[]>('kept_list', { path })).sort((x, y) => y.at - x.at);
    const rows = list.map(k => ({ version: k.id, when: new Date(k.at).toISOString(), size: k.size }));
    if (json) { io.out(JSON.stringify({ file: sh.path(w[0]), kept: rows, verdict: rows.length ? `${rows.length} kept cop${rows.length === 1 ? 'y' : 'ies'}` : 'no kept copies' }) + '\n'); return 0; }
    io.out(rows.length ? rows.map(r => `${r.when.slice(0, 16).replace('T', ' ')}  ${(r.size / 1024).toFixed(0)} KB  ${r.version}`).join('\n') + '\n' : `no kept copies of ${base(path)} (one is kept when a save writes over it)\n`);
    return 0;
  }, { needs: 'look', inputs: [{ name: 'file', type: 'file', positional: true, required: true }], outputs: ['file', 'kept', 'verdict'], related: ['restore'] });

  def('restore', 'restore FILE --version VERSION', 'Puts a kept copy back in place of the file (kept lists the versions); the file as it is now is kept first, so this can be undone the same way.', async (a, io, sh) => {
    const { v, rest } = opt(a, 'version');
    if (rest.length !== 1 || !v) throw new ShError('name the file and the version, for example restore /mnt/Docs/lease.pdf --version 20261221-0930-1.pdf (kept lists them)');
    const path = await fullPath(sh, rest[0]), C = await core(), list = await C.invoke<Kept[]>('kept_list', { path });
    if (!list.some(k => k.id === v)) throw new ShError(`${v} is not a kept copy of ${base(path)} (kept ${rest[0]} lists them)`);
    const at = await C.invoke<string>('kept_restore', { id: v });
    io.out(`put back ${base(plainPath(at))} as it was (the version before it is kept)\n`);
    return 0;
  }, { window: true, needs: 'act', inputs: [{ name: 'file', type: 'file', positional: true, required: true }, { name: 'version', type: 'text', required: true, what: 'the kept copy, as kept lists it' }] });

  def('verify', 'verify ORIGINAL PDF [--json]', 'Reads a converted PDF back and checks it against the file it was made from (as Convert does): words and numbers missing or added, empty pages, fonts not in the PDF; and what it did not check.', async (a, io, sh) => {
    const { json, w } = jsonOf(a);
    if (w.length !== 2) throw new ShError('name the original and the PDF, for example verify /mnt/Docs/report.docx /mnt/Docs/report.pdf');
    const [f, g] = await Promise.all(w.map(x => bytesAt(sh, x)));
    const R = await import('../inspect/receipt'), r = await R.checkConversion({ name: base(f.path), bytes: f.bytes }, { name: base(g.path), bytes: g.bytes });
    const bad = r.checks.filter(c => !c.ok);
    if (json) { io.out(JSON.stringify({ from: f.path, to: g.path, ok: !R.needsLook(r), checks: r.checks, notChecked: r.notChecked, notes: r.notes, verdict: bad.length ? bad.map(c => c.text).join(' ') : 'nothing missing or added', level: bad.length ? 'warn' : 'fine' }) + '\n'); return bad.length ? 1 : 0; }
    io.out(R.receiptText(r) + '\n');
    return bad.length ? 1 : 0;
  }, { needs: 'look', inputs: [{ name: 'original', type: 'file', positional: true, required: true, what: 'the file it was made from' }, { name: 'pdf', type: 'file', positional: true, required: true, what: 'the PDF made from it' }], outputs: ['ok', 'checks', 'notChecked', 'verdict', 'level'] });

  def('sender', 'sender FILE NAME | --forget [--json]', 'Sets who a file is from, as Details ▸ From does in Your files; files that name that sender, or read the same wrong way, follow. --forget goes back to what PDFBrick read.', async (a, io, sh) => {
    const { json, w } = jsonOf(a), forget = w.includes('--forget'), words = w.filter(x => x !== '--forget');
    if (!words.length || (!forget && words.length < 2)) throw new ShError('name the file and who it is from, for example sender /mnt/Docs/bill.pdf "Northwind Power" (or --forget)');
    const full = plainPath(await fullPath(sh, words[0])).toLowerCase(), to = words.slice(1).join(' ').trim();
    if (to.length > 120) throw new ShError('the name is too long (120 characters at most)');
    const L = await import('../library/files'), f = (await L.sortedFiles()).find(x => plainPath(x.e.path).toLowerCase() === full);
    if (!f) throw new ShError(`${words[0]}: not in Your files yet (status says whether it is still reading)`);
    const was = f.s.facts.party ?? null;
    await L.fixFrom(f, forget ? undefined : to);
    io.out(json ? JSON.stringify({ file: sh.path(words[0]), was, now: forget ? null : to, forgot: forget }) + '\n' : forget ? `${base(full)}: back to what PDFBrick read\n` : `${base(full)} is from ${to}${was && was !== to ? ` (was read as ${was})` : ''}\n`);
    return 0;
  }, { needs: 'act', inputs: [{ name: 'file', type: 'file', positional: true, required: true }, { name: 'name', type: 'text', positional: true, what: 'who the file is from' }, { name: 'forget', type: 'bool', what: 'back to what PDFBrick read' }] });

  def('coverage', 'coverage [--json]', 'What a search of Your files can see: how many files have their words searched, and why the others are not (locked, not read yet, only in the cloud, too slow, scans without words).', async (a, io, sh) => {
    const C = await import('../search/coverage'), F = await import('../search/folders');
    let list = await F.indexed();
    if (sh.places) list = list.filter(e => sh.places!.mntOf?.(plainPath(e.path)));
    const c = C.coverageOf(list), line = C.coverageLine(c);
    io.out(a.includes('--json') ? JSON.stringify({ ...c, complete: C.complete(c), verdict: line, level: C.complete(c) ? 'fine' : 'warn' }) + '\n' : line + '\n');
    return 0;
  }, { needs: 'look', inputs: [], outputs: ['all', 'searched', 'locked', 'notRead', 'cloud', 'slow', 'noText', 'complete', 'verdict'] });
}
