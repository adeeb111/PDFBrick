// The Terminal's folders. /home (also ~) is your own: files you make with >, nano, cp, mkdir…, kept on this computer
// between sessions (up to 2 MB). /files holds the open documents as text (a PDF as its pages' text), read-only.
// Nothing here reaches the PC's own folders.
import type { Vfs } from './sh';

/** What ~ may take when saved: counted on the saved text itself (JSON, with its escapes), in characters. */
export const HOME_CAP = 2 * 1024 * 1024;
type Entry = { text: string; time: number } | { dir: true; time: number };

/** The open documents, as the app sees them. */
export interface OpenFiles { names(): string[]; text(name: string): Promise<string | null>; size(name: string): number; time(name: string): number; bytes?(name: string): Uint8Array | null; dirty?(name: string): boolean }

export class Folders implements Vfs {
  home = new Map<string, Entry>([['/home', { dir: true, time: Date.now() }]]);
  /** Why the last change in ~ was not made (for the message), or ''. */
  lastError = '';
  /** `persist` keeps the saved text on this computer; it throws (or returns false) when it cannot. */
  constructor(private open: OpenFiles, private persist?: (data: string) => void | boolean) {}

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
  whyNot(p: string) { return !p.startsWith('/home/') ? 'read-only here (your own folder is ~)' : this.lastError || 'no such folder'; }

  private parentOk(p: string) { const d = p.slice(0, p.lastIndexOf('/')) || '/'; const e = this.home.get(d); return !!e && 'dir' in e; }

  async list(dir: string) {
    if (dir === '/') return ['files/', 'home/'];
    if (dir === '/files') return this.open.names();
    const e = this.home.get(dir); if (!e || !('dir' in e)) return null;
    const pre = dir + '/', out: string[] = [];
    for (const [k, v] of this.home) if (k.startsWith(pre) && !k.slice(pre.length).includes('/')) out.push(k.slice(pre.length) + ('dir' in v ? '/' : ''));
    return out;
  }
  async read(p: string) {
    if (p.startsWith('/files/')) return this.open.text(p.slice(7));
    const e = this.home.get(p); return e && 'text' in e ? e.text : null;
  }
  async write(p: string, text: string, append = false) {
    if (p === '/dev/null') return true;
    this.lastError = '';
    if (!p.startsWith('/home/') || !this.parentOk(p)) return false;
    const old = this.home.get(p); if (old && 'dir' in old) { this.lastError = 'it is a folder'; return false; }
    const next = append && old && 'text' in old ? old.text + text : text;
    return this.commit(() => this.home.set(p, { text: next, time: Date.now() }));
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
  /** An open document's own bytes (for sha256sum and friends). */
  bytes(p: string): Uint8Array | null { return p.startsWith('/files/') ? this.open.bytes?.(p.slice(7)) ?? null : null; }
  /** An open document with changes not saved to its file yet. */
  dirty(p: string): boolean { return p.startsWith('/files/') ? !!this.open.dirty?.(p.slice(7)) : false; }
  async isDir(p: string) { if (p === '/' || p === '/files') return true; const e = this.home.get(p); return !!e && 'dir' in e; }
  async info(p: string) {
    if (p.startsWith('/files/')) { const n = p.slice(7); return this.open.names().includes(n) ? { size: this.open.size(n), time: this.open.time(n) } : null; }
    if (p === '/' || p === '/files') return { size: 0, time: 0 };
    const e = this.home.get(p); if (!e) return null;
    return { size: 'text' in e ? new TextEncoder().encode(e.text).length : 0, time: e.time };
  }
}
