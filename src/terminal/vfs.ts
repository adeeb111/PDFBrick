// The Terminal's folders. /home (also ~) is your own: files you make with >, nano, cp, mkdir…, kept on this computer
// between sessions (up to 2 MB). /files holds the open documents as text (a PDF as its pages' text), read-only.
// /mnt holds the folders you granted with mount pick (terminal/mounts.ts); nothing else on the PC is reached.
import type { Vfs } from './sh';

/** What ~ may take when saved: counted on the saved text itself (JSON, with its escapes), in characters. */
export const HOME_CAP = 2 * 1024 * 1024;
type Entry = { text: string; time: number } | { dir: true; time: number };

/** The open documents, as the app sees them. */
/** Folders granted with mount pick, as /mnt/NAME: plain files only, read as text (a PDF as its pages' text), and as
 *  their own bytes for the byte tools (sha256sum, xxd, file…). */
export interface Mounted {
  names(): string[]; files(name: string): Promise<string[] | null>; text(name: string, file: string): Promise<string | null>;
  bytes(name: string, file: string): Promise<Uint8Array | null>;
  /** size in bytes and when it changed (ms), for ls -l and stat */
  stat?(name: string, file: string): Promise<{ size: number; time: number } | null>;
  write(name: string, file: string, text: string): Promise<string | null>;
  /** the same with a file's own bytes (cp from one mounted folder to another) */
  writeBytes?(name: string, file: string, bytes: Uint8Array): Promise<string | null>; writable(name: string): boolean;
}

export interface OpenFiles { names(): string[]; text(name: string): Promise<string | null>; size(name: string): number; time(name: string): number; bytes?(name: string): Uint8Array | null; dirty?(name: string): boolean }

export class Folders implements Vfs {
  home = new Map<string, Entry>([['/home', { dir: true, time: Date.now() }]]);
  /** Why the last change in ~ was not made (for the message), or ''. */
  lastError = '';
  /** `persist` keeps the saved text on this computer; it throws (or returns false) when it cannot. */
  constructor(private open: OpenFiles, private persist?: (data: string) => void | boolean, private mnt?: Mounted) {}
  /** /mnt/NAME/file → [NAME, file]; /mnt/NAME → [NAME, '']. */
  private mp(p: string): [string, string] | null { const m = /^\/mnt\/([^/]+)(?:\/([^/]+))?$/.exec(p); return m && this.mnt?.names().includes(m[1]) ? [m[1], m[2] ?? ''] : null; }

  /** A saved ~ read back: only entries that are what they say (a folder, or a file with text and a time) under a
   *  ~ path, whose folder is there too; anything else in a damaged save is left out. */
  load(json: string | null) {
    if (!json) return;
    let o: unknown;
    try { o = JSON.parse(json); } catch { return; }   /* a damaged save starts empty */
    if (!o || typeof o !== 'object' || Array.isArray(o)) return;
    const ok = (k: string, v: unknown): v is Entry => {
      if (!/^\/home(\/[^/]+)*$/.test(k) || k.split('/').some(x => x === '.' || x === '..') || !v || typeof v !== 'object') return false;
      const e = v as Record<string, unknown>;
      return typeof e.time === 'number' && (e.dir === true ? !('text' in e) : typeof e.text === 'string' && !('dir' in e));
    };
    const keep = Object.entries(o as Record<string, unknown>).filter(([k, v]) => k !== '/home' && ok(k, v)).sort(([a], [b]) => a.split('/').length - b.split('/').length);
    for (const [k, v] of keep) if (this.parentOk(k)) this.home.set(k, v as Entry);
  }
  /** Keeps ~ on this computer. False (and the change is undone by the caller) when ~ would be over its size or the
   *  computer would not keep it. */
  private save(): boolean {
    if (!this.persist) return true;
    const text = JSON.stringify(Object.fromEntries(this.home));
    if (text.length > HOME_CAP) { this.lastError = '~ is full (2 MB); remove some files with rm'; return false; }
    try { if (this.persist(text) === false) throw new Error('not kept'); }
    catch { this.lastError = 'this computer would not keep it (its storage for PDFBrick is full)'; return false; }
    this.lastError = ''; return true;
  }
  /** A change to ~ made only if it can be kept: otherwise ~ is put back as it was. */
  private commit(change: () => void): boolean {
    const before = new Map(this.home);
    change();
    if (this.save()) return true;
    this.home = before; return false;
  }
  used() { return JSON.stringify(Object.fromEntries(this.home)).length; }
  /** Why a write to this place would not be made, in words for the message. */
  whyNot(p: string) {
    const m = this.mp(p);
    if (m) return this.lastError || (this.mnt!.writable(m[0]) ? 'the folder did not take it' : `/mnt/${m[0]} is read-only (mount pick --write allows results there)`);
    return !p.startsWith('/home/') ? 'read-only here (your own folder is ~)' : this.lastError || 'no such folder';
  }

  private parentOk(p: string) { const d = p.slice(0, p.lastIndexOf('/')) || '/'; const e = this.home.get(d); return !!e && 'dir' in e; }

  async list(dir: string) {
    if (dir === '/') return ['files/', 'home/', ...(this.mnt?.names().length ? ['mnt/'] : [])];
    if (dir === '/files') return this.open.names();
    if (dir === '/mnt') return this.mnt ? this.mnt.names().map(n => `${n}/`) : null;
    { const m = this.mp(dir); if (m && !m[1]) return this.mnt!.files(m[0]); }
    const e = this.home.get(dir); if (!e || !('dir' in e)) return null;
    const pre = dir + '/', out: string[] = [];
    for (const [k, v] of this.home) if (k.startsWith(pre) && !k.slice(pre.length).includes('/')) out.push(k.slice(pre.length) + ('dir' in v ? '/' : ''));
    return out;
  }
  async read(p: string) {
    if (p.startsWith('/files/')) return this.open.text(p.slice(7));
    { const m = this.mp(p); if (m && m[1]) return this.mnt!.text(m[0], m[1]); }
    const e = this.home.get(p); return e && 'text' in e ? e.text : null;
  }
  async write(p: string, text: string, append = false) {
    if (p === '/dev/null') return true;
    this.lastError = '';
    { const m = this.mp(p); if (m && m[1]) { if (append || !this.mnt!.writable(m[0])) { if (append) this.lastError = 'adding to a file in a mounted folder is not possible (a new file is written instead)'; return false; } try { return !!(await this.mnt!.write(m[0], m[1], text)); } catch (e) { this.lastError = (e as Error).message; return false; } } }
    if (!p.startsWith('/home/') || !this.parentOk(p)) return false;
    const old = this.home.get(p); if (old && 'dir' in old) { this.lastError = 'it is a folder'; return false; }
    const next = append && old && 'text' in old ? old.text + text : text;
    return this.commit(() => this.home.set(p, { text: next, time: Date.now() }));
  }
  /** A file's own bytes into a mounted folder (~ keeps text only). */
  async writeBytes(p: string, bytes: Uint8Array): Promise<boolean> {
    this.lastError = '';
    const m = this.mp(p); if (!m || !m[1] || !this.mnt!.writeBytes || !this.mnt!.writable(m[0])) return false;
    try { return !!(await this.mnt!.writeBytes(m[0], m[1], bytes)); } catch (e) { this.lastError = (e as Error).message; return false; }
  }
  /** mv inside ~: the file moves in one change, so it is never left in both places (or in neither). */
  async rename(from: string, to: string) {
    this.lastError = '';
    const e = this.home.get(from), old = this.home.get(to);
    if (!e || from === '/home' || to === from || to.startsWith(`${from}/`) || !to.startsWith('/home/') || !this.parentOk(to)) return false;
    if (old && 'dir' in old) { this.lastError = 'it is a folder'; return false; }
    if ('dir' in e) {
      if (old) { this.lastError = 'a file has that name'; return false; }
      /* a folder goes with all that is in it */
      const all = [...this.home].filter(([k]) => k === from || k.startsWith(`${from}/`));
      return this.commit(() => { for (const [k] of all) this.home.delete(k); for (const [k, v] of all) this.home.set(to + k.slice(from.length), v); });
    }
    return this.commit(() => { this.home.delete(from); this.home.set(to, { text: e.text, time: Date.now() }); });
  }
  async remove(p: string, recursive = false) {
    if (!p.startsWith('/home/') || !this.home.has(p)) return false;
    const e = this.home.get(p)!, kids = 'dir' in e ? [...this.home.keys()].filter(k => k.startsWith(p + '/')) : [];
    if (kids.length && !recursive) return false;
    return this.commit(() => { kids.forEach(k => this.home.delete(k)); this.home.delete(p); });
  }
  async mkdir(p: string) {
    if (!p.startsWith('/home/')) return false;
    // like mkdir -p: make the missing folders on the way
    const parts = p.split('/').filter(Boolean);
    for (let k = 1, cur = ''; k <= parts.length; k++) { cur = '/' + parts.slice(0, k).join('/'); const e = this.home.get(cur); if (e && 'text' in e) { this.lastError = `${cur.replace(/^\/home/, '~')} is a file`; return false; } }
    return this.commit(() => { let cur = ''; for (const s of parts) { cur += '/' + s; if (!this.home.has(cur)) this.home.set(cur, { dir: true, time: Date.now() }); } });
  }
  /** A file's own bytes (for sha256sum and friends): an open document's, or a file's in a mounted folder. Null for
   *  the other places, whose files are text. */
  async bytes(p: string): Promise<Uint8Array | null> {
    if (p.startsWith('/files/')) return this.open.bytes?.(p.slice(7)) ?? null;
    const m = this.mp(p); return m && m[1] ? this.mnt!.bytes(m[0], m[1]) : null;
  }
  /** An open document with changes not saved to its file yet. */
  dirty(p: string): boolean { return p.startsWith('/files/') ? !!this.open.dirty?.(p.slice(7)) : false; }
  async isDir(p: string) { if (p === '/' || p === '/files' || (p === '/mnt' && !!this.mnt)) return true; { const m = this.mp(p); if (m) return !m[1]; } const e = this.home.get(p); return !!e && 'dir' in e; }
  async info(p: string) {
    if (p.startsWith('/files/')) { const n = p.slice(7); return this.open.names().includes(n) ? { size: this.open.size(n), time: this.open.time(n) } : null; }
    if (p === '/' || p === '/files' || p === '/mnt') return { size: 0, time: 0 };
    { const m = this.mp(p); if (m) { if (!m[1]) return { size: 0, time: 0 }; if (this.mnt!.stat) return this.mnt!.stat(m[0], m[1]); const f = await this.mnt!.files(m[0]); return f?.includes(m[1]) ? { size: 0, time: 0 } : null; } }
    const e = this.home.get(p); if (!e) return null;
    return { size: 'text' in e ? new TextEncoder().encode(e.text).length : 0, time: e.time };
  }
}
