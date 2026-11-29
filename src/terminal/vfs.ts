// The Terminal's folders. /home (also ~) is your own: files you make with >, nano, cp, mkdir…, kept on this computer
// between sessions (up to 2 MB). /files holds the open documents as text (a PDF as its pages' text), read-only.
// Nothing here reaches the PC's own folders.
import type { Vfs } from './sh';

export const HOME_CAP = 2 * 1024 * 1024;
type Entry = { text: string; time: number } | { dir: true; time: number };

/** The open documents, as the app sees them. */
export interface OpenFiles { names(): string[]; text(name: string): Promise<string | null>; size(name: string): number; time(name: string): number; bytes?(name: string): Uint8Array | null }

export class Folders implements Vfs {
  home = new Map<string, Entry>([['/home', { dir: true, time: Date.now() }]]);
  constructor(private open: OpenFiles, private persist?: (data: string) => void) {}

  load(json: string | null) {
    if (!json) return;
    try { const o = JSON.parse(json) as Record<string, Entry>; for (const [k, v] of Object.entries(o)) if (k.startsWith('/home')) this.home.set(k, v); } catch { /* a damaged save starts empty */ }
  }
  private save() { if (this.persist) this.persist(JSON.stringify(Object.fromEntries(this.home))); }
  used() { let n = 0; for (const e of this.home.values()) if ('text' in e) n += e.text.length * 2; return n; }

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
    if (!p.startsWith('/home/') || !this.parentOk(p)) return false;
    const old = this.home.get(p); if (old && 'dir' in old) return false;
    const next = append && old && 'text' in old ? old.text + text : text;
    if (this.used() - (old && 'text' in old ? old.text.length * 2 : 0) + next.length * 2 > HOME_CAP) return false;
    this.home.set(p, { text: next, time: Date.now() }); this.save(); return true;
  }
  async remove(p: string, recursive = false) {
    if (!p.startsWith('/home/') || !this.home.has(p)) return false;
    const e = this.home.get(p)!;
    if ('dir' in e) { const kids = [...this.home.keys()].filter(k => k.startsWith(p + '/')); if (kids.length && !recursive) return false; kids.forEach(k => this.home.delete(k)); }
    this.home.delete(p); this.save(); return true;
  }
  async mkdir(p: string) {
    if (!p.startsWith('/home/')) return false;
    // like mkdir -p: make the missing folders on the way
    const parts = p.split('/').filter(Boolean); let cur = '';
    for (const s of parts) { cur += '/' + s; const e = this.home.get(cur); if (e && 'text' in e) return false; if (!e) this.home.set(cur, { dir: true, time: Date.now() }); }
    this.save(); return true;
  }
  /** An open document's own bytes (for sha256sum and friends). */
  bytes(p: string): Uint8Array | null { return p.startsWith('/files/') ? this.open.bytes?.(p.slice(7)) ?? null : null; }
  async isDir(p: string) { if (p === '/' || p === '/files') return true; const e = this.home.get(p); return !!e && 'dir' in e; }
  async info(p: string) {
    if (p.startsWith('/files/')) { const n = p.slice(7); return this.open.names().includes(n) ? { size: this.open.size(n), time: this.open.time(n) } : null; }
    if (p === '/' || p === '/files') return { size: 0, time: 0 };
    const e = this.home.get(p); if (!e) return null;
    return { size: 'text' in e ? new TextEncoder().encode(e.text).length : 0, time: e.time };
  }
}
