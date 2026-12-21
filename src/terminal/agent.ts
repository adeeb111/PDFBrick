// An AI agent's Terminal (Settings ▸ Agentic AI): the Terminal's own shell and commands, run with no window. Each
// agent has its own session: its own ~ (kept in memory while it is connected), variables, functions and folder.
// /mnt holds the folders chosen for agents, read through the desktop app, which reads only inside them.
//
// What a line needs is learned from the Terminal itself as it runs: every file it would write in those folders (a
// redirect, tee, a tool's result, a workflow's) is held back, and reads see it, so the line runs to its end as it
// would. A line that held nothing back only looked. One that did is an act, as a whole, whichever line of a script
// did it: nothing is written until the person says yes to the exact command, and in Look nothing is written at all.
// ~ is the agent's own scratch and never counts.
import type { Mounted } from './vfs';
import type { Place, Places, Shell } from './sh';
import { headlessShell, pdfPagesText } from './terminal';
import { READ_AS_TEXT, officeText } from './filecmds';

export interface Disk {
  /** the plain files directly in a folder chosen for agents */
  list(folder: string): Promise<{ name: string; size: number; modified: number }[]>;
  read(path: string): Promise<Uint8Array>;
  /** writes a new file in the folder, never over one; the name used */
  write(folder: string, name: string, bytes: Uint8Array): Promise<string>;
}
export interface Ran { exit: number; out: string; cwd: string; truncated: boolean; data?: unknown; held: string[]; /** jobs this call started with & (jobs --json and wait %n, in later calls) */ jobs?: { job: string; line: string }[] }

/** The most of a line's output given back (the rest is said to be cut). */
const MAX_OUT = 100_000;
const join = (folder: string, name: string) => `${folder.replace(/[\\/]+$/, '')}${folder.includes('\\') || !folder.includes('/') ? '\\' : '/'}${name}`;
const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What a run printed, as data when it printed JSON (one object, or one a line). */
export function jsonOf(text: string): unknown {
  const t = text.trim();
  if (!t.startsWith('{') && !t.startsWith('[')) return undefined;
  try { return JSON.parse(t); } catch { /* one a line */ }
  try { return t.split(/\r?\n/).filter(l => l.trim()).map(l => JSON.parse(l)); } catch { return undefined; }
}

export class AgentSession {
  readonly sh: Shell;
  private places: Place[] = [];
  private held = new Map<string, { m: Place; file: string; bytes: Uint8Array }>();
  private turn: Promise<unknown> = Promise.resolve();

  constructor(private disk: Disk, folders: string[]) {
    this.setFolders(folders);
    const self = this;
    const named = (n: string) => this.places.find(p => p.name === n) ?? null;
    const mnt: Mounted = {
      names: () => this.places.map(p => p.name),
      async files(n) { const m = named(n); if (!m) return null; try { return self.names(m); } catch { return null; } },
      async stat(n, file) {
        const m = named(n); if (!m) return null;
        const h = self.held.get(`${n}/${file}`); if (h) return { size: h.bytes.length, time: Date.now() };
        try { const f = (await disk.list(m.path)).find(x => x.name === file); return f ? { size: f.size, time: f.modified } : null; } catch { return null; }
      },
      async text(n, file) { const m = named(n); if (!m) return null; try { const b = await self.read(m, file); return /\.pdf$/i.test(file) ? await pdfPagesText(b, `/mnt/${n}/${file}`) : READ_AS_TEXT.test(file) ? await officeText(file, b) : new TextDecoder().decode(b); } catch { return null; } },
      async bytes(n, file) { const m = named(n); if (!m) return null; try { return await self.read(m, file); } catch { return null; } },
      async write(n, file, text) { const m = named(n); if (!m) return null; return self.hold(m, file, new TextEncoder().encode(text)); },
      writable: n => !!named(n),
    };
    const places: Places = {
      split: p => { const x = /^\/mnt\/([^/]+)(?:\/([^/]*))?$/.exec(p); const m = x ? named(x[1]) : null; return m ? { m, file: x![2] ?? '' } : null; },
      read: (m, file) => this.read(m, file),
      write: async (m, file, bytes) => this.hold(m, file, bytes),
      mntOf: path => this.toMnt(path),
      roots: () => this.places.map(p => p.path),
    };
    this.sh = headlessShell(mnt, places, this.about());
  }

  /** The folders chosen for agents, each as /mnt/NAME (its own name, made unique; a folder keeps its name). */
  setFolders(folders: string[]) {
    const next: Place[] = [];
    for (const path of folders) {
      const had = this.places.find(p => norm(p.path) === norm(path));
      if (had) { next.push(had); continue; }
      const base = (path.split(/[\\/]/).filter(Boolean).pop() || 'folder').replace(/[^\w.-]+/g, '_').slice(0, 40) || 'folder';
      let name = base;
      for (let n = 2; next.some(p => p.name.toLowerCase() === name.toLowerCase()) || this.places.some(p => p.name.toLowerCase() === name.toLowerCase() && !folders.some(f => norm(f) === norm(p.path))); n++) name = `${base}_${n}`;
      next.push({ name, path, write: true });
    }
    this.places = next;
    /* (the first time, the shell is made after this) */
    if ((this as { sh?: Shell }).sh) this.sh.about = this.about();
  }
  private about() { return `/mnt holds the folders agents may use (${this.places.map(p => `/mnt/${p.name} is ${p.path}`).join('; ') || 'none'}); ~ is this session's own scratch folder, gone when the agent disconnects. Nothing else on the PC is reached and no program is started.`; }
  /** The folders as the agent sees them. */
  folders() { return this.places.map(p => ({ mnt: `/mnt/${p.name}`, path: p.path })); }

  private async names(m: Place): Promise<string[]> {
    const disk = (await this.disk.list(m.path)).map(f => f.name);
    for (const h of this.held.values()) if (h.m === m && !disk.includes(h.file)) disk.push(h.file);
    return disk.sort();
  }
  private async read(m: Place, file: string): Promise<Uint8Array> {
    const h = this.held.get(`${m.name}/${file}`);
    if (h) return h.bytes;
    if (!file || /[\\/]/.test(file)) throw new Error(`${file}: not a file name`);
    return this.disk.read(join(m.path, file));
  }
  /** A file the line would write: held back under a name that is free (" (2)" when taken), as the folder would give. */
  private async hold(m: Place, file: string, bytes: Uint8Array): Promise<string> {
    if (!file || /[\\/]/.test(file) || file.startsWith('.')) throw new Error(`${file}: not a plain file name`);
    const taken = new Set((await this.names(m)).map(n => n.toLowerCase()));
    const dot = file.lastIndexOf('.'), stem = dot > 0 ? file.slice(0, dot) : file, ext = dot > 0 ? file.slice(dot) : '';
    let name = file;
    for (let k = 2; taken.has(name.toLowerCase()); k++) name = `${stem} (${k})${ext}`;
    this.held.set(`${m.name}/${name}`, { m, file: name, bytes });
    return name;
  }

  /** A full path on the PC inside the folders, as /mnt/NAME/file; null when it is not inside them. */
  toMnt(path: string): string | null {
    const p = norm(path);
    for (const m of [...this.places].sort((a, b) => b.path.length - a.path.length)) {
      const f = norm(m.path);
      if (p === f) return `/mnt/${m.name}`;
      if (p.startsWith(`${f}/`)) return `/mnt/${m.name}/${path.replace(/\\/g, '/').slice(f.length + 1).replace(/\/+$/, '')}`;
    }
    return null;
  }
  /** The /mnt path of a file back as a full path on the PC. */
  toPath(mnt: string): string {
    const x = /^\/mnt\/([^/]+)\/?(.*)$/.exec(mnt); const m = x ? this.places.find(p => p.name === x[1]) : null;
    return m ? (x![2] ? join(m.path, x![2]) : m.path) : mnt;
  }
  /** Full paths of the folders in a line, as /mnt paths: agents know the files by them (list_files). The shell reads a
   *  backslash as an escape, so they could not be typed as they are. */
  translate(line: string): string {
    let out = line;
    for (const m of [...this.places].sort((a, b) => b.path.length - a.path.length)) {
      const head = esc(m.path.replace(/[\\/]+$/, '')).replace(/\\\\|\//g, '[\\\\/]');
      out = out.replace(new RegExp(`(["'])${head}([\\\\/][^"'\\n]*)?\\1`, 'gi'), (_x, q: string, rest?: string) => `${q}/mnt/${m.name}${(rest ?? '').replace(/\\/g, '/')}${q}`);
      out = out.replace(new RegExp(`(^|[\\s=(|;&<>])${head}((?:[\\\\/][^\\s'"|;&<>()]*)?)`, 'gi'), (_x, pre: string, rest: string) => `${pre}/mnt/${m.name}${rest.replace(/\\/g, '/')}`);
    }
    return out;
  }

  /** Runs a line (or a script) to its end, holding back what it would write. One call at a time in a session. */
  run(command: string, o: { timeoutS?: number; signal?: AbortSignal } = {}): Promise<Ran> {
    const p = this.turn.then(() => this.runNow(command, o));
    this.turn = p.catch(() => undefined);
    return p;
  }
  /** One of the Terminal's commands with its words as they are (no line to read: a password is never in a line). */
  call(words: string[], o: { timeoutS?: number; signal?: AbortSignal } = {}): Promise<Ran> {
    const p = this.turn.then(() => this.runNow(words, o));
    this.turn = p.catch(() => undefined);
    return p;
  }
  private async runNow(what: string | string[], o: { timeoutS?: number; signal?: AbortSignal }): Promise<Ran> {
    /* (what was held stays until written or forgotten after a call: a job started with & may hold a file between calls,
       and the next call, wait %n, asks the yes for it) */
    const jobsBefore = new Set(this.sh.jobs.map(j => j.id));
    let out = '', truncated = false;
    const add = (s: string) => { if (truncated) return; if (out.length + s.length > MAX_OUT) { out += s.slice(0, MAX_OUT - out.length); truncated = true; } else out += s; };
    const ms = Math.min(900, Math.max(1, Number(o.timeoutS) || 120)) * 1000;
    this.sh.limitMs = ms;
    const stop = () => { this.sh.stop = true; };
    o.signal?.addEventListener('abort', stop, { once: true });
    const io = { stdin: null, out: add, err: add };
    let exit: number;
    try {
      if (typeof what === 'string') exit = await this.sh.run(this.translate(what), io);
      else {
        /* (a command called with its words: the shell's budget is started as for a line, by an empty line first) */
        await this.sh.run(':', io);
        exit = await this.sh.call(what[0], what.slice(1), io);
      }
    } catch (e) { exit = 1; add(`${(e as Error).message}\n`); }
    finally { o.signal?.removeEventListener('abort', stop); }
    const clean = out.replace(/\x1bc/g, '').replace(/\f/g, '\n');
    const data = jsonOf(clean);
    const jobs = this.sh.jobs.filter(j => !jobsBefore.has(j.id)).map(j => ({ job: `%${j.id}`, line: j.line }));
    return { exit, out: clean, cwd: this.sh.cwd, truncated, ...(data !== undefined ? { data } : {}), held: [...this.held.values()].map(h => this.toPath(`/mnt/${h.m.name}/${h.file}`)), ...(jobs.length ? { jobs } : {}) };
  }

  /** Writes what the last run held back, each as a new file (never over one): the full paths written. */
  async commit(): Promise<string[]> {
    const wrote: string[] = [];
    for (const h of this.held.values()) wrote.push(join(h.m.path, await this.disk.write(h.m.path, h.file, h.bytes)));
    this.held.clear();
    return wrote;
  }
  /** Forgets what the last run held back: nothing is written. */
  discard() { this.held.clear(); }
  /** The agent left: its jobs are stopped and what they held is forgotten. */
  close() { this.sh.stopJobs(); this.held.clear(); }
}
