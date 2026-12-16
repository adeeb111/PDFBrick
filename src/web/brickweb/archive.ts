// A website kept as one file (.brickweb): the format VeraXfer writes and PDFBrick opens (docs/brickweb-1.md). The
// manifest names the website and vouches for its index by hash; the index lists every file of the website by its path and
// vouches for its contents by hash; the contents are kept once, under their hash, however many paths or versions use them.
import { sha } from '../../inspect/hash';
import { Broken, cached, pieces, readDirectory, readEntry, ZipWriter, type Entry, type Sink, type Source } from './zip';
import { Sha256 } from './sha256';

export interface FileInfo { sha256: string; size: number; type: string; /** a page's title */ title?: string; /** where it was captured from */ url?: string; captured?: string }
export interface Missing { url: string; path?: string; /** the page that asks for it */ from?: string; reason: string }
export interface Index { files: Map<string, FileInfo>; missing: Missing[] }
interface IndexRef { path: string; sha256: string; size: number }
export interface Version { id: string; at: string; note: string; index: IndexRef }
export interface Manifest {
  format: 'brickweb'; version: string; name: string; start: string; created: string; modified: string; generator: string;
  source?: { url: string; captured?: string; scope?: string; quality?: string };
  /** what was said of the version shown now */
  note?: string;
  index: IndexRef; versions: Version[];
}
/** Parts of the file that are about the website and never go online with it: its tests, its seal, its collections. */
export const EXTRA = { tests: 'integrity/tests.json', seal: 'integrity/ready.json', content: 'studio/content.json' };
export const MIMETYPE = 'application/vnd.brickweb+zip';
const VERSION = '1.0', OBJECT = /^assets\/sha256\/[0-9a-f]{64}$/, HASH = /^[0-9a-f]{64}$/;
/** The largest manifest, index and file read whole. */
export const MOST = { manifest: 1 << 20, index: 64 << 20, whole: 64 << 20 };
/** The most versions kept: the first (as captured) and the latest ones. */
export const VERSIONS = 10;

const DEVICE = /^(con|prn|aux|nul|conin\$|conout\$|clock\$|com[0-9¹²³]|lpt[0-9¹²³])$/i;
/** A path inside a website that every system can hold: folders and a name, nothing hidden, nothing that leads out. */
export function pathOk(p: string): boolean {
  if (!p || p.length > 400 || p !== p.normalize('NFC')) return false;
  const parts = p.split('/');
  return parts.length <= 16 && parts.every(s => !!s && !s.startsWith('.') && !/[\\:*?"<>|\u0000-\u001f\u007f]/.test(s) && !/[ .]$/.test(s) && !DEVICE.test(s.split('.')[0].trim()));
}
const str = (v: unknown, most = 2000): v is string => typeof v === 'string' && v.length <= most;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
type Json = Record<string, unknown>;
const obj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const parse = (b: Uint8Array, what: string): Json => { let v: unknown; try { v = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b)); } catch { throw new Broken('json', what); } if (!obj(v)) throw new Broken('json', what); return v; };
const refOk = (v: unknown, name: RegExp): IndexRef => { if (!obj(v) || !str(v.path) || !name.test(v.path) || !str(v.sha256) || !HASH.test(v.sha256) || !num(v.size) || v.size > MOST.index) throw new Broken('manifest', 'index'); return { path: v.path, sha256: v.sha256, size: v.size }; };

function readManifest(v: Json): Manifest {
  if (v.format !== 'brickweb' || !str(v.version, 20)) throw new Broken('manifest', 'format');
  /* (a later 1.x only adds; another first number is a format this one cannot read) */
  if (!/^1\.\d+$/.test(v.version)) throw new Broken('newer', v.version);
  if (!str(v.name, 200) || !str(v.start, 400) || !pathOk(v.start)) throw new Broken('manifest', 'start');
  if (!Array.isArray(v.versions ?? []) || ((v.versions ?? []) as unknown[]).length > 1000) throw new Broken('manifest', 'versions');
  const s = v.source, text = (x: unknown) => (str(x) ? x : undefined);
  const versions = ((v.versions ?? []) as unknown[]).map(x => { if (!obj(x) || !str(x.id, 40) || !/^[\w-]+$/.test(x.id)) throw new Broken('manifest', 'versions'); return { id: x.id, at: text(x.at) ?? '', note: text(x.note) ?? '', index: refOk(x.index, /^versions\/[\w-]+\.json$/) }; });
  if (new Set(versions.map(x => x.id)).size !== versions.length) throw new Broken('manifest', 'versions');
  return {
    format: 'brickweb', version: v.version, name: v.name, start: v.start, created: text(v.created) ?? '', modified: text(v.modified) ?? '', generator: text(v.generator) ?? '', ...(str(v.note) ? { note: v.note } : {}),
    ...(obj(s) && str(s.url) ? { source: { url: s.url, captured: text(s.captured), scope: text(s.scope), quality: text(s.quality) } } : {}),
    index: refOk(v.index, /^index\.json$/), versions,
  };
}
function readIndex(v: Json, parts: Map<string, Entry>): Index {
  if (!obj(v.files)) throw new Broken('index', 'files');
  const files = new Map<string, FileInfo>(), folded = new Set<string>();
  for (const [p, f] of Object.entries(v.files)) {
    if (!pathOk(p)) throw new Broken('path', p);
    /* (About.html and about.html are one file on Windows) */
    const k = p.toLowerCase(); if (folded.has(k)) throw new Broken('twice', p); folded.add(k);
    if (!obj(f) || !str(f.sha256) || !HASH.test(f.sha256) || !num(f.size) || !str(f.type, 200)) throw new Broken('index', p);
    const e = parts.get(`assets/sha256/${f.sha256}`); if (!e) throw new Broken('absent', p);
    if (e.size !== f.size) throw new Broken('size', p);
    files.set(p, { sha256: f.sha256, size: f.size, type: f.type.toLowerCase(), ...(str(f.title) ? { title: f.title } : {}), ...(str(f.url, 8000) ? { url: f.url } : {}), ...(str(f.captured, 40) ? { captured: f.captured } : {}) });
  }
  /* a name that is also a folder (a, a/b) cannot be put on a disk */
  for (const k of folded) for (let i = k.indexOf('/'); i > 0; i = k.indexOf('/', i + 1)) if (folded.has(k.slice(0, i))) throw new Broken('path', k);
  const missing = (Array.isArray(v.missing) ? v.missing : []).slice(0, 100_000).filter(obj).filter(m => str(m.url, 8000)).map(m => ({ url: m.url as string, reason: str(m.reason, 400) ? m.reason : '', ...(str(m.path, 400) ? { path: m.path } : {}), ...(str(m.from, 400) ? { from: m.from } : {}) }));
  return { files, missing };
}

/** What a page or file of the website is now: kept as it is in the file, or new contents. */
export type Now = FileInfo | { bytes: Uint8Array; type: string; title?: string; url?: string };

export class Archive {
  private constructor(readonly src: Source, readonly parts: Map<string, Entry>, readonly manifest: Manifest, readonly index: Index) {}
  /** Opens a file: its directory, manifest and index are read and checked; its contents are checked as they are read. */
  static async open(source: Source): Promise<Archive> {
    const src = cached(source), parts = await readDirectory(src), m = parts.get('manifest.json');
    if (!m || m.size > MOST.manifest) throw new Broken('manifest');
    const manifest = readManifest(parse(await readEntry(src, m), 'manifest.json'));
    const index = await Archive.indexOf(src, parts, manifest.index);
    if (!index.files.has(manifest.start)) throw new Broken('manifest', 'start');
    return new Archive(src, parts, manifest, index);
  }
  private static async indexOf(src: Source, parts: Map<string, Entry>, ref: IndexRef): Promise<Index> {
    const e = parts.get(ref.path); if (!e || e.size !== ref.size) throw new Broken('index', ref.path);
    const b = await readEntry(src, e, false); if (await sha('SHA-256', b) !== ref.sha256) throw new Broken('changed', ref.path);
    return readIndex(parse(b, ref.path), parts);
  }
  /** An earlier version's list of files. */
  version(id: string): Promise<Index> { const v = this.manifest.versions.find(x => x.id === id); return v ? Archive.indexOf(this.src, this.parts, v.index) : Promise.reject(new Broken('absent', id)); }
  /** One of those parts, or null. */
  async extra(name: string): Promise<unknown> { const e = this.parts.get(name); if (!e || e.size > MOST.whole) return null; try { return JSON.parse(new TextDecoder().decode(await readEntry(this.src, e))); } catch { return null; } }
  has(p: string) { return this.index.files.has(p); }
  /** A file's contents, found to be what the index says before anything uses them. */
  async read(f: FileInfo, most = MOST.whole): Promise<Uint8Array> {
    if (f.size > most) throw new Broken('too-large');
    const b = await readEntry(this.src, this.parts.get(`assets/sha256/${f.sha256}`)!, false);
    if (await sha('SHA-256', b) !== f.sha256) throw new Broken('changed');
    return b;
  }
  /** A film or a recording too large to hold whole: read a piece at a time into the browser's own store (which keeps
   *  large ones on the disk), and only given once all of it is what the index says. */
  async film(f: FileInfo, type: string): Promise<Blob> {
    const s = new Sha256(), parts: Blob[] = [];
    for await (const p of pieces(this.src, this.parts.get(`assets/sha256/${f.sha256}`)!, false)) { s.add(p); parts.push(new Blob([p as Uint8Array<ArrayBuffer>])); }
    if (s.hex() !== f.sha256) throw new Broken('changed');
    return new Blob(parts, { type });
  }
  /** The hash of one of the parts about the website (its tests), as it is in the file; '' when there is none. */
  async hashOf(name: string): Promise<string> { const e = this.parts.get(name); return e ? sha('SHA-256', await readEntry(this.src, e)) : ''; }
  /** Every content the current version uses, read and compared with its hash; gives the paths of those that are not what
   *  they should be. `step` hears how far it is (0 to 1) and stops it by answering false: null then, never a list that
   *  looks like a finished check. */
  async verify(step: (done: number) => boolean | void = () => {}): Promise<string[] | null> {
    const by = new Map<string, string[]>(); let all = 0, done = 0;
    for (const [p, f] of this.index.files) { const l = by.get(f.sha256); if (l) l.push(p); else { by.set(f.sha256, [p]); all += f.size; } }
    const bad: string[] = [];
    for (const [h, paths] of by) {
      const e = this.parts.get(`assets/sha256/${h}`)!;
      try {
        let got: string;
        if (e.size <= MOST.whole) { got = await sha('SHA-256', await readEntry(this.src, e, false)); done += e.size; }
        else { const s = new Sha256(); for await (const p of pieces(this.src, e, false)) { s.add(p); done += p.length; if (step(done / (all || 1)) === false) return null; } got = s.hex(); }
        if (got !== h) bad.push(...paths);
      } catch (x) { if (!(x instanceof Broken)) throw x; bad.push(...paths); }
      if (step(done / (all || 1)) === false) return null;
    }
    return bad;
  }
  /** Bytes the website's files take unpacked, and what the file would take with every copy kept apart. */
  get sizes() { const seen = new Set<string>(); let once = 0, all = 0; for (const f of this.index.files.values()) { all += f.size; if (!seen.has(f.sha256)) { seen.add(f.sha256); once += f.size; } } return { all, once, file: this.src.size }; }
}

const json = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
const inOrder = ({ sha256, size, type, title, url, captured }: FileInfo): FileInfo => ({ sha256, size, type, title, url, captured });
const indexJson = (i: Index) => json({ files: Object.fromEntries([...i.files].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([p, f]) => [p, inOrder(f)])), missing: i.missing });

/** Writes a website as one file. `was`: the file it was opened from; its contents still used are carried over as they are,
 *  its earlier versions kept, and what it has now becomes one more of them. */
export async function writeArchive(out: Sink, o: { name: string; start: string; files: Map<string, Now>; missing?: Missing[]; note?: string; generator: string; now?: Date; source?: Manifest['source']; was?: Archive; /** PDFBrick's own parts (EXTRA), by name; null takes one out */ extra?: Map<string, Uint8Array | null>; /** leaves the earlier versions out, and what only they use */ forget?: boolean }): Promise<void> {
  const { was } = o, at = (o.now ?? new Date()).toISOString(), z = new ZipWriter(out, was?.src);
  const files = new Map<string, FileInfo>(), fresh = new Map<string, { bytes: Uint8Array; type: string }>();
  for (const [p, f] of o.files) {
    if (!pathOk(p)) throw new Broken('path', p);
    if (!('bytes' in f)) { files.set(p, f); continue; }
    const h = await sha('SHA-256', f.bytes), { bytes, ...rest } = f;
    files.set(p, { sha256: h, size: bytes.length, ...rest });
    if (!was?.parts.has(`assets/sha256/${h}`)) fresh.set(h, { bytes, type: f.type });
  }
  if (!files.has(o.start)) throw new Broken('manifest', 'start');
  let index: Uint8Array = indexJson({ files, missing: o.missing ?? was?.index.missing ?? [] });
  /* (the same website, however its index was written: it stays to the letter, so what vouches for it still does) */
  const mine = was && indexJson(was.index), same = !!mine && mine.length === index.length && mine.every((x, i) => x === index[i]); if (same) index = await readEntry(was!.src, was!.parts.get('index.json')!);
  let versions: Version[] = o.forget ? [] : was?.manifest.versions ?? [];
  const indexHash = await sha('SHA-256', index);
  const old: [string, Entry][] = [], uses = new Set([...files.values()].map(f => f.sha256));
  let last: Uint8Array | null = null;
  /* (the same website saved again, with only its tests or its seal changed, is no new version) */
  if (was && same) for (const v of versions) { old.push([v.index.path, was.parts.get(v.index.path)!]); for (const f of (await was.version(v.id)).files.values()) uses.add(f.sha256); }
  if (was && !same && !o.forget) {
    const ids = was.manifest.versions.map(v => Number(v.id)).filter(Number.isFinite), id = String(Math.max(0, ...ids) + 1);
    last = await readEntry(was.src, was.parts.get('index.json')!);
    versions = [...was.manifest.versions, { id, at: was.manifest.modified || was.manifest.created, note: was.manifest.note ?? '', index: { path: `versions/${id}.json`, sha256: was.manifest.index.sha256, size: was.manifest.index.size } }];
    /* (the first is the website as it was captured: never let go) */
    if (versions.length > VERSIONS) versions = [versions[0], ...versions.slice(1 - VERSIONS)];
    for (const v of versions) {
      const own = v.id === id, i = own ? was.index : await was.version(v.id);
      if (!own) old.push([v.index.path, was.parts.get(v.index.path)!]);
      for (const f of i.files.values()) uses.add(f.sha256);
    }
  }
  const manifest = { format: 'brickweb', version: VERSION, name: o.name, start: o.start, created: was?.manifest.created || at, modified: same ? was!.manifest.modified : at, generator: o.generator, ...(o.note || same && was!.manifest.note ? { note: o.note || was!.manifest.note } : {}), ...(o.source ?? was?.manifest.source ? { source: o.source ?? was?.manifest.source } : {}), index: { path: 'index.json', sha256: indexHash, size: index.length }, versions };
  await z.add('mimetype', new TextEncoder().encode(MIMETYPE), '', false);
  await z.add('manifest.json', json(manifest)); await z.add('index.json', index);
  if (last) await z.add(versions[versions.length - 1].index.path, last);
  for (const [n, e] of old) await z.carry(n, e);
  for (const [h, f] of fresh) await z.add(`assets/sha256/${h}`, f.bytes, f.type);
  for (const [n, b] of o.extra ?? []) if (b) await z.add(n, b);
  /* contents still used, and folders a later 1.x may add (kept as they are, though not read here) */
  if (was) for (const [n, e] of [...was.parts].sort((p, q) => p[1].at - q[1].at)) if (OBJECT.test(n) ? uses.has(n.slice(14)) 
    : /^(snapshots|search|integrity|studio)\//.test(n) && !o.extra?.has(n)) await z.carry(n, e);
  await z.end();
}
/** The website as an ordinary .zip of its files, their contents carried over as packed. */
export async function writeZip(out: Sink, a: Archive, files: Map<string, Now> = a.index.files): Promise<void> {
  const z = new ZipWriter(out, a.src);
  for (const [p, f] of files) if ('bytes' in f) await z.add(p, f.bytes, f.type); else await z.carry(p, a.parts.get(`assets/sha256/${f.sha256}`)!);
  await z.end();
}

/** What changed between two versions, by path. */
export function diff(a: Index, b: Index): { added: string[]; gone: string[]; changed: string[] } {
  return { added: [...b.files.keys()].filter(p => !a.files.has(p)), gone: [...a.files.keys()].filter(p => !b.files.has(p)), changed: [...b.files].filter(([p, f]) => a.files.has(p) && a.files.get(p)!.sha256 !== f.sha256).map(([p]) => p) };
}
export const isPage = (p: string, f?: { type: string }) => /\.x?html?$/i.test(p) || !!f && /^(text\/html|application\/xhtml)/.test(f.type);
