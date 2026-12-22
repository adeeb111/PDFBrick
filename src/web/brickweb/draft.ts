// Changes to a website kept as one file, held beside it until the person keeps them: every tool writes here, so each can
// be looked at next to what the file has, taken back a step, kept as a new version, or thrown away.
import type { Files } from './page';
import { asUtf8 } from '../charset';
import { isPage, type Archive, type Missing, type Now } from './archive';
import { typeOf } from './types';
import { titleOf } from '../site';

/** The most changes held in memory. */
export const ROOM = 400_000_000;
export class Draft implements Files {
  /** New contents, contents the file has under another path, or null for a file taken away. */
  changes = new Map<string, Now | null>();
  missing: Missing[];
  /** files given another place: from, to */
  private moved = new Map<string, string>();
  readonly steps: { name: string; changes: Map<string, Now | null>; missing: Missing[]; moved: Map<string, string> }[] = [];
  constructor(readonly a: Archive) { this.missing = a.index.missing; }
  *paths(): IterableIterator<string> { for (const p of this.a.index.files.keys()) if (this.changes.get(p) !== null) yield p; for (const [p, f] of this.changes) if (f && !this.a.index.files.has(p)) yield p; }
  has(p: string) { const f = this.changes.get(p); return f === undefined ? this.a.has(p) : f !== null; }
  info(p: string): { size: number; type: string; title?: string; url?: string } | undefined { const f = this.changes.get(p); return f === undefined ? this.a.index.files.get(p) : f ? { size: 'bytes' in f ? f.bytes.length : f.size, type: f.type, title: f.title, url: f.url } : undefined; }
  entry(p: string): Now | undefined { const f = this.changes.get(p); return f === undefined ? this.a.index.files.get(p) : f ?? undefined; }
  async read(p: string): Promise<Uint8Array> { const f = this.entry(p); if (!f) throw new Error(p); return 'bytes' in f ? f.bytes : this.a.read(f); }
  film = async (p: string, type: string): Promise<Blob> => { const f = this.entry(p); if (!f) throw new Error(p); return 'bytes' in f ? new Blob([f.bytes as Uint8Array<ArrayBuffer>], { type }) : this.a.film(f, type); };
  /** A page or style sheet as text, saying it is UTF-8 (which it is once it is put back). */
  async text(p: string): Promise<string> { return asUtf8(await this.read(p), isPage(p, this.info(p)) ? 'page.html' : p); }
  put(p: string, x: string | Uint8Array, type?: string) {
    const was = this.info(p), bytes = typeof x === 'string' ? new TextEncoder().encode(x) : x, kind = type ?? was?.type ?? typeOf(p);
    this.changes.set(p, { bytes, type: kind, ...(isPage(p, { type: kind }) && typeof x === 'string' ? { title: titleOf(x, p) } : was?.title ? { title: was.title } : {}), ...(was?.url ? { url: was.url } : {}) });
    if (this.held > ROOM) throw new Error('room');
  }
  remove(p: string) { if (this.a.has(p)) this.changes.set(p, null); else this.changes.delete(p); }
  rename(from: string, to: string) { const f = this.changes.get(from) ?? this.a.index.files.get(from); if (!f || from === to) return; this.remove(from); this.changes.set(to, f); this.moved.delete(to); this.moved.set(from, to); }
  /** Where a file is now, however often it was given another place. */
  where(p: string): string { for (let n = 0; n < 50 && !this.has(p) && this.moved.has(p); n++) p = this.moved.get(p)!; return p; }
  /** The page the website opens with. */
  get start(): string { const s = this.where(this.a.manifest.start); if (this.has(s)) return s; const all = [...this.paths()].filter(p => isPage(p, this.info(p))).sort(); return all.find(p => /^index\.html?$/i.test(p)) ?? all[0] ?? s; }
  get held() { let n = 0; for (const f of this.changes.values()) n += f && 'bytes' in f ? f.bytes.length : 0; return n; }
  get count() { return this.changes.size; }
  /** Runs a tool as one step: all of it is taken back together, and at once when it fails or is stopped. */
  async step<T>(name: string, work: () => Promise<T>, keep: (r: T) => boolean = () => true): Promise<T> {
    const was = { name, changes: new Map(this.changes), missing: this.missing, moved: new Map(this.moved) };
    const back = () => { this.changes = was.changes; this.missing = was.missing; this.moved = was.moved; };
    try { const r = await work(); if (!keep(r)) back(); else { this.steps.push(was); if (this.steps.length > 50) this.steps.shift(); } return r; } catch (e) { back(); throw e; }
  }
  undo(): string | null { const s = this.steps.pop(); if (!s) return null; this.changes = s.changes; this.missing = s.missing; this.moved = s.moved; return s.name; }
  clear() { this.changes = new Map(); this.missing = this.a.index.missing; this.moved = new Map(); this.steps.length = 0; }
  /** The website with the changes in their place, ready to be written. */
  now(): Map<string, Now> { const out = new Map<string, Now>(); for (const p of this.paths()) { const f = this.changes.get(p); out.set(p, f ?? this.a.index.files.get(p)!); } return out; }
}
