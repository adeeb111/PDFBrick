// What can be done in a workspace, without a screen: a file put in, a copy sent back, copies brought together, and going
// back to an earlier version. Each adds one version; none takes one away.
import { sha } from '../inspect/hash';
import { t } from '../i18n/i18n';
import { stemName } from '../library/lineage';
import { cameFrom, docsOf, newId, sharedBase, type Doc, type Version } from './model';
import { mergeCopies, whole, type Copy, type Merge, type Picks } from './merge';
import type { Space, Store } from './store';

export interface Sent { version: Version; /** it was there already, word for word */ same?: boolean }
export class Workspace {
  docs: Doc[] = [];
  constructor(readonly space: Space, private store: Store) {}
  async load() { this.docs = docsOf(await this.store.records(this.space)); return this; }
  doc(id: string) { return this.docs.find(d => d.id === id); }
  /** A version's file. Others may write to the folder, so it counts only while it is byte for byte what its record says. */
  async read(v: Version): Promise<Uint8Array> {
    const bytes = await this.store.read(this.space, v.file);
    if (bytes.length !== v.size || await sha('SHA-256', bytes) !== v.hash) throw new Error(t('{name} in this workspace is not the file that was kept: it was changed or replaced there, so it is not used.', { name: v.file }));
    return bytes;
  }
  private async copyOf(v: Version): Promise<Copy> { return { name: v.file, who: v.who, bytes: await this.read(v) }; }

  /** The document a file most likely is a copy of: the same words, else the same name and kind. */
  async guess(name: string, bytes: Uint8Array): Promise<Doc | undefined> {
    const hash = await sha('SHA-256', bytes), ext = extOf(name), stem = stemName(name);
    return this.docs.find(d => d.versions.some(v => v.hash === hash)) ?? this.docs.find(d => extOf(d.title) === ext && stem && stemName(d.title) === stem);
  }
  /** Puts a file in: as a document of its own, or as a copy of one (`doc`) that is there. */
  async send(name: string, bytes: Uint8Array, who: string, doc?: Doc, note = ''): Promise<Sent> {
    const hash = await sha('SHA-256', bytes);
    /* (there already only when its file really is there, not when a record says so) */
    for (const v of doc?.versions.filter(x => x.hash === hash).reverse() ?? []) if (await this.read(v).then(() => true, () => false)) return { version: v, same: true };
    const made = doc && await cameFrom(doc, { name, bytes, who }, v => this.read(v)), from = made ? [made.id] : [];
    return { version: await this.keep(doc?.id ?? newId(), doc?.title ?? name, bytes, hash, who, from, doc ? 'sent' : 'new', note) };
  }
  private async keep(doc: string, title: string, bytes: Uint8Array, hash: string, who: string, from: string[], how: Version['how'], note = ''): Promise<Version> {
    /* (a record's title has room for 200 letters, readVersion; its ending stays) */
    const long = [...title], end = extOf(title); if (title.length > 200) { title = ''; for (const c of long) { if (title.length + c.length > 199 - end.length) break; title += c; } title += end && `.${end}`; }
    const at = Date.now(), id = newId(), d = new Date(at), two = (n: number) => String(n).padStart(2, '0'), ext = extOf(title);
    /* (a name of its own on every PC: two that add at the same minute never meet) */
    const file = await this.store.add(this.space, `${title.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|\0-\x1f]/g, ' ').replace(/^[.\s]+/, '').slice(0, 120) || 'File'} ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())} ${id.slice(0, 4)}${ext ? `.${ext}` : ''}`, bytes);
    return this.record({ v: 1, id, doc, title, at, who, file, hash, size: bytes.length, from, how, ...(note ? { note } : {}) });
  }
  private async record(v: Version): Promise<Version> { await this.store.add(this.space, `${v.id}.json`, new TextEncoder().encode(JSON.stringify(v)), true); await this.load(); return v; }

  /** What bringing a document's copies together would give. */
  async merging(d: Doc): Promise<Merge> {
    const base = sharedBase(d, d.ends), copies = await Promise.all(d.ends.map(v => this.copyOf(v)));
    return base ? mergeCopies(await this.copyOf(base), copies) : whole({ name: d.title, who: '', bytes: new Uint8Array() }, copies);
  }
  async together(d: Doc, m: Merge, picks: Picks, who: string): Promise<Version> {
    const bytes = await m.finish(picks); return this.keep(d.id, d.title, bytes, await sha('SHA-256', bytes), who, d.ends.map(v => v.id), 'merged');
  }
  /** Makes an earlier version the current one again; what came after it stays in the history. */
  async back(d: Doc, v: Version, who: string): Promise<Version> { await this.read(v); return this.record({ ...v, id: newId(), title: d.title, at: Date.now(), who, from: d.ends.map(x => x.id), how: 'back', note: undefined }); }
}
export const extOf = (n: string) => /\.([a-z0-9]{1,8})$/i.exec(n)?.[1].toLowerCase() ?? '';
