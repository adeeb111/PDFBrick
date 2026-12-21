// The Terminal's shell basics that scripts reach for: eval, pushd, popd and dirs, timeout, yes, mktemp, uuidgen, cksum,
// cal, expand, fmt and join. Each works on the shell's own folders and text, starts no program and reaches nothing else.
import { builtin, ShError, type Io, type Shell } from './sh';

const noInput = 'give a file, or pipe something in (for example: cat notes.txt | sort)';
const lines = (t: string) => { const l = t.split(/\r?\n/); if (l[l.length - 1] === '') l.pop(); return l; };
/** The text of a file, or what was piped in. */
async function textOf(sh: Shell, f: string | undefined, io: Io): Promise<string> {
  if (!f || f === '-') { if (io.stdin === null) throw new ShError(noInput); return io.stdin; }
  const t = await sh.fs.read(sh.path(f));
  if (t === null) throw new ShError(`${f}: no such file`);
  return t;
}

builtin('eval', 'eval words…', 'Runs the words as a line of the shell (variables and $( ) in them are filled in first).', async (a, io, sh) => sh.run(a.join(' '), io));

/** Each shell's folders put aside by pushd. */
const stacks = new WeakMap<Shell, string[]>();
const stack = (sh: Shell) => { let s = stacks.get(sh); if (!s) stacks.set(sh, s = []); return s; };
const shown = (p: string) => (p === '/home' ? '~' : p.replace(/^\/home\//, '~/'));
builtin('dirs', 'dirs', 'The folders put aside by pushd, the one you are in first.', (_a, io, sh) => { io.out([sh.cwd, ...stack(sh)].map(shown).join(' ') + '\n'); return 0; });
builtin('pushd', 'pushd folder', 'Goes into a folder and puts the one you were in aside (popd comes back).', async (a, io, sh) => {
  if (!a[0]) throw new ShError('say which folder, for example pushd /mnt/Docs');
  const was = sh.cwd, r = await sh.call('cd', [a[0]], io);
  if (r === 0) { stack(sh).unshift(was); io.out([sh.cwd, ...stack(sh)].map(shown).join(' ') + '\n'); }
  return r;
});
builtin('popd', 'popd', 'Goes back to the folder pushd put aside.', async (_a, io, sh) => {
  const to = stack(sh).shift();
  if (!to) throw new ShError('no folder was put aside (pushd puts one)');
  const r = await sh.call('cd', [to], io);
  if (r === 0) io.out([sh.cwd, ...stack(sh)].map(shown).join(' ') + '\n');
  return r;
});

builtin('timeout', 'timeout SECONDS command…', 'Runs a command and stops it after that many seconds; it ends with 124 then, and the rest of the line goes on.', async (a, io, sh) => {
  const s = Number(String(a[0] ?? '').replace(/s$/, ''));
  if (!(s > 0) || !a[1]) throw new ShError('write timeout 10 command…');
  let late = false;
  const timer = setTimeout(() => { late = true; sh.stop = true; }, s * 1000);
  try { return await sh.call(a[1], a.slice(2), io); }
  catch (e) { if (late) { sh.stop = false; io.err(`timeout: stopped after ${s} s\n`); return 124; } throw e; }
  finally { clearTimeout(timer); }
});

builtin('yes', 'yes [text]', 'Writes the text (or y) again and again: 10,000 lines at most (yes | head -3 takes three).', (a, io) => {
  const w = (a.length ? a.join(' ') : 'y') + '\n';
  io.out(w.repeat(10_000)); return 0;
});

let made = 0;
builtin('mktemp', 'mktemp [-d] [NAME.XXXXXX]', 'Makes a new empty file (or folder, -d) with a name of its own in ~/tmp and writes its path.', async (a, io, sh) => {
  const dir = a.includes('-d'), pat = a.find(x => !x.startsWith('-')) ?? 'tmp.XXXXXX';
  if (!(await sh.fs.isDir('/home/tmp')) && !(await sh.fs.mkdir('/home/tmp'))) throw new ShError('~/tmp could not be made');
  for (let k = 0; k < 50; k++) {
    const name = pat.replace(/X{3,}$/, x => Array.from({ length: x.length }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('')) + (/X{3,}$/.test(pat) ? '' : `.${++made}`);
    const p = `/home/tmp/${name}`;
    if (await sh.fs.info(p)) continue;
    if (!(dir ? await sh.fs.mkdir(p) : await sh.fs.write(p, ''))) throw new ShError(`${shown(p)}: not made: ${sh.fs.whyNot?.(p) ?? '~ is full'}`);
    io.out(`${p}\n`); return 0;
  }
  throw new ShError('no free name was found');
});

builtin('uuidgen', 'uuidgen', 'A new random UUID.', (_a, io) => { io.out(`${crypto.randomUUID()}\n`); return 0; });

/* POSIX cksum: CRC-32 of the bytes and their length */
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i << 24; for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1; t[i] = c >>> 0; } return t; })();
function cksum(b: Uint8Array): number {
  let c = 0;
  for (const x of b) c = ((c << 8) ^ CRC[((c >>> 24) ^ x) & 0xff]) >>> 0;
  for (let n = b.length; n > 0; n = Math.floor(n / 256)) c = ((c << 8) ^ CRC[((c >>> 24) ^ (n & 0xff)) & 0xff]) >>> 0;
  return (~c) >>> 0;
}
builtin('cksum', 'cksum [file…]', 'A checksum (CRC-32, as POSIX cksum) and the size of each file (an open PDF or a file in /mnt by its own bytes), or of what was piped in.', async (a, io, sh) => {
  const files = a.filter(x => !x.startsWith('-'));
  if (!files.length) { const b = new TextEncoder().encode(await textOf(sh, undefined, io)); io.out(`${cksum(b)} ${b.length}\n`); return 0; }
  let r = 0;
  for (const f of files) {
    const p = sh.path(f), raw = await (sh.fs as { bytes?(p: string): Promise<Uint8Array | null> }).bytes?.(p), t = raw ? null : await sh.fs.read(p);
    const b = raw ?? (t !== null ? new TextEncoder().encode(t) : null);
    if (!b) { io.err(`${f}: no such file\n`); r = 1; continue; }
    io.out(`${cksum(b)} ${b.length} ${f}\n`);
  }
  return r;
});

builtin('cal', 'cal [month] [year]', 'A month\'s calendar (this month unless said), weeks starting on Sunday.', (a, io) => {
  const now = new Date(), m = a[0] ? Number(a[0]) - 1 : now.getMonth(), y = a[1] ? Number(a[1]) : a[0] && !a[1] && Number(a[0]) > 12 ? Number(a[0]) : now.getFullYear();
  const month = a[0] && Number(a[0]) > 12 && !a[1] ? now.getMonth() : m;
  if (!(month >= 0 && month < 12) || !(y > 0 && y < 10000)) throw new ShError('write cal, cal 3, or cal 3 2027');
  const first = new Date(y, month, 1).getDay(), days = new Date(y, month + 1, 0).getDate();
  const title = `${new Date(y, month, 1).toLocaleString('en', { month: 'long' })} ${y}`;
  const cells = [...Array(first).fill('  '), ...Array.from({ length: days }, (_, i) => String(i + 1).padStart(2))];
  const rows: string[] = []; for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7).join(' '));
  io.out(`${title.padStart(Math.floor((20 + title.length) / 2))}\nSu Mo Tu We Th Fr Sa\n${rows.join('\n')}\n`); return 0;
});

builtin('expand', 'expand [-t N] [file]', 'Turns tabs into spaces (to every 8th column, or N).', async (a, io, sh) => {
  const i = a.indexOf('-t'), n = i >= 0 ? Number(a[i + 1]) : 8, f = a.filter((x, k) => !x.startsWith('-') && !(i >= 0 && k === i + 1))[0];
  if (!(n > 0)) throw new ShError('-t takes a number of columns');
  for (const l of lines(await textOf(sh, f, io))) { let out = ''; for (const c of l) out += c === '\t' ? ' '.repeat(n - (out.length % n)) : c; io.out(out + '\n'); }
  return 0;
});

builtin('fmt', 'fmt [-w N] [file]', 'Fills paragraphs into lines of at most N characters (75 unless said); a blank line ends a paragraph.', async (a, io, sh) => {
  const i = a.indexOf('-w'), w = i >= 0 ? Number(a[i + 1]) : 75, f = a.filter((x, k) => !x.startsWith('-') && !(i >= 0 && k === i + 1))[0];
  if (!(w > 0)) throw new ShError('-w takes a width');
  const paras = (await textOf(sh, f, io)).split(/\n\s*\n/);
  io.out(paras.map(p => { const out: string[] = []; let cur = ''; for (const word of p.split(/\s+/).filter(Boolean)) { if (cur && cur.length + 1 + word.length > w) { out.push(cur); cur = word; } else cur = cur ? `${cur} ${word}` : word; } if (cur) out.push(cur); return out.join('\n'); }).join('\n\n') + '\n');
  return 0;
});

builtin('join', 'join [-t sep] [-1 N] [-2 N] a b', 'Joins the lines of two files that have the same key (field 1 unless said), as SQL joins two tables; both sorted by the key.', async (a, io, sh) => {
  const opt = (k: string, d: string) => { const i = a.indexOf(k); if (i < 0) return d; const v = a[i + 1]; a.splice(i, 2); return v; };
  const sep = opt('-t', ''), k1 = Number(opt('-1', '1')) - 1, k2 = Number(opt('-2', '1')) - 1;
  if (a.length !== 2) throw new ShError('name two files: join a.txt b.txt');
  const split = (l: string) => (sep ? l.split(sep) : l.trim().split(/\s+/)), out = sep || ' ';
  const right = new Map<string, string[][]>();
  for (const l of lines(await textOf(sh, a[1], io))) { const f = split(l), k = f[k2] ?? ''; right.set(k, [...(right.get(k) ?? []), f.filter((_, i) => i !== k2)]); }
  for (const l of lines(await textOf(sh, a[0], io))) { const f = split(l), k = f[k1] ?? ''; for (const r of right.get(k) ?? []) io.out([k, ...f.filter((_, i) => i !== k1), ...r].join(out) + '\n'); }
  return 0;
});

/* jobs: a line ended by & runs beside the rest (sh.ts startJob); these look at them, wait for them and stop them */
const jobOf = (sh: Shell, spec: string | undefined) => { const j = sh.job(spec); if (!j) throw new ShError(spec ? `${spec}: no such job (jobs lists them)` : 'no job (start one with: command &)'); return j; };
const state = (j: { state: string; code: number | null }) => (j.state === 'running' ? 'Running' : j.state === 'stopped' ? 'Stopped' : j.code ? `Exit ${j.code}` : 'Done');
builtin('jobs', 'jobs [-l] [--json]', 'The jobs started with &: each one\'s number, whether it still runs, and its line (--json: one line each, with its exit code and how much it has written so far).', (a, io, sh) => {
  for (const j of sh.jobs) io.out(a.includes('--json') ? `${JSON.stringify({ job: `%${j.id}`, state: j.state, exit: j.code, line: j.line, seconds: Math.round((Date.now() - j.started) / 1000), out: j.out.length })}\n` : `[${j.id}]  ${state(j).padEnd(9)} ${j.line}\n`);
  return 0;
});
builtin('wait', 'wait [%n…]', 'Waits for jobs (all, or those named) to end and writes what each wrote; the exit code is the last one\'s.', async (a, io, sh) => {
  const list = a.length ? a.map(x => jobOf(sh, x)) : sh.jobs.filter(j => j.state === 'running' || j.out);
  let r = 0;
  for (const j of list) {
    while (j.state === 'running') { sh.tick(); await Promise.race([j.done, new Promise(res => setTimeout(res, 200))]); }
    if (j.out) io.out(j.out.endsWith('\n') ? j.out : `${j.out}\n`);
    j.out = '';
    r = j.code ?? 0;
  }
  return r;
});
builtin('fg', 'fg [%n]', 'Brings a job back: waits for it to end and writes what it wrote (the newest unless named).', async (a, io, sh) => sh.call('wait', [`%${jobOf(sh, a[0]).id}`], io));
builtin('kill', 'kill [%n…]', 'Stops jobs started with & (kill %1); there are no other processes here to stop.', (a, io, sh) => {
  if (!a.length) throw new ShError('name the job: kill %1 (jobs lists them)');
  let r = 0;
  for (const x of a.filter(y => !/^-\w+$/.test(y))) {
    if (!x.startsWith('%')) { io.err(`kill: ${x}: only jobs (%1, %2…) can be stopped here\n`); r = 1; continue; }
    const j = jobOf(sh, x); if (j.state === 'running') { j.shell.stop = true; j.state = 'stopped'; }
  }
  return r;
});
