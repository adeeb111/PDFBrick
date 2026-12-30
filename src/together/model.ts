// The versions of the documents in a workspace. Each has a record that says which version (or versions) it came from, so
// the versions of a document are a tree: an end of it is a copy nothing was made from yet, and more than one end means
// copies that are to be brought together. Records come from a folder other people may write to: each is checked field by
// field, and one that is not right is left out; of two that say one version differently the one under the version's own
// name counts, and that there are two is said. What a record says of its file is checked against the file (space.ts).
import { mergeCopies, type Copy } from './merge';

export interface Version { v: 1; id: string; doc: string; title: string; at: number; who: string; file: string; hash: string; size: number; from: string[]; how: 'new' | 'sent' | 'merged' | 'back'; note?: string }
export interface Doc { id: string; title: string; versions: Version[]; /** the ends of the tree, oldest first */ ends: Version[]; /** versions the folder has two different records of */ twice: string[] }

const ID = /^[a-z0-9]{8,40}$/, HOW = ['new', 'sent', 'merged', 'back'];
export const newId = () => { const b = crypto.getRandomValues(new Uint8Array(15)); return [...b].map(x => (x % 36).toString(36)).join(''); };
export function readVersion(text: string): Version | null {
  let o: Record<string, unknown>; try { o = JSON.parse(text) as Record<string, unknown>; } catch { return null; }
  if (!o || typeof o !== 'object' || o.v !== 1) return null;
  const s = (k: string, most: number) => (typeof o[k] === 'string' && (o[k] as string).length <= most ? (o[k] as string) : null), id = s('id', 40), doc = s('doc', 40), title = s('title', 200), who = s('who', 60), file = s('file', 260), hash = s('hash', 64), note = s('note', 500);
  if (!id || !doc || !ID.test(id) || !ID.test(doc) || !title || who === null || !file || /[/\\\0]|^\./.test(file) || !hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  if (typeof o.at !== 'number' || !Number.isFinite(o.at) || typeof o.size !== 'number' || !HOW.includes(o.how as string)) return null;
  const from = Array.isArray(o.from) ? o.from : []; if (from.length > 200 || !from.every(x => typeof x === 'string' && ID.test(x) && x !== id)) return null;
  return { v: 1, id, doc, title, at: o.at, who, file, hash, size: o.size, from: from as string[], how: o.how as Version['how'], ...(note ? { note } : {}) };
}

/** The documents of a workspace, from its records as they are named in the folder. A version has one place, whatever
 *  document another record of it names. A copy of a record that says the same (a cloud program makes them) is nothing. */
export function docsOf(records: { name: string; text: string }[]): Doc[] {
  const own = (r: { name: string; v: Version }) => r.name === `${r.v.id}.json`, all = new Map<string, Version>(), twice = new Set<string>(), by = new Map<string, Map<string, Version>>();
  const list = records.flatMap(r => { const v = readVersion(r.text); return v ? [{ name: r.name, v }] : []; }).sort((a, b) => Number(own(b)) - Number(own(a)) || (a.name < b.name ? -1 : 1));
  for (const { v } of list) { const h = all.get(v.id); if (!h) all.set(v.id, v); else if (JSON.stringify(h) !== JSON.stringify(v)) twice.add(v.id); }
  for (const v of all.values()) (by.get(v.doc) ?? by.set(v.doc, new Map()).get(v.doc)!).set(v.id, v);
  return [...by].map(([id, m]) => {
    const versions = [...m.values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)), used = new Set(versions.flatMap(v => v.from));
    /* (records that go round in a circle leave no end: the newest stands for one) */
    const ends = versions.filter(v => !used.has(v.id)); return { id, title: versions[versions.length - 1].title, versions, ends: ends.length ? ends : [versions[versions.length - 1]], twice: versions.flatMap(v => (twice.has(v.id) ? [v.id] : [])) };
  }).sort((a, b) => b.versions[b.versions.length - 1].at - a.versions[a.versions.length - 1].at);
}

/** A version and everything it came from. */
export function behind(d: Doc, v: Version): Set<string> {
  const at = new Map(d.versions.map(x => [x.id, x])), out = new Set<string>(), todo = [v.id];
  while (todo.length) { const id = todo.pop()!; if (out.has(id) || !at.has(id)) continue; out.add(id); todo.push(...at.get(id)!.from); }
  return out;
}
/** The newest version that all of these came from; null when they have none (or its record is not here yet). */
export function sharedBase(d: Doc, l: Version[]): Version | null {
  const sets = l.map(v => behind(d, v)), all = d.versions.filter(v => sets.every(s => s.has(v.id)));
  /* (one that another shared one came from is older news) */
  const old = new Set(all.flatMap(v => [...behind(d, v)].filter(id => id !== v.id))); return all.filter(v => !old.has(v.id)).pop() ?? null;
}

/** How many things a file changed against a version (0: the same words, answers, comments and pages). */
export async function differences(base: Copy, now: Copy): Promise<number> {
  const m = await mergeCopies(base, [now]); if (m.kind === 'whole') return 1e6;
  return Object.values(m.joined).reduce((n, v) => n + v, 0) + m.clashes.length;
}
/** The version a file was made from: the one it differs least from, the newest of those that differ alike. While a
 *  newest version cannot be read (not here yet), it is not known that it was not that one: then the version both came
 *  from, and null when there is none, so neither takes the other's place. */
export async function cameFrom(d: Doc, now: Copy, read: (v: Version) => Promise<Uint8Array>, most = 12): Promise<Version | null> {
  let best: Version | null = null, least = Infinity; const unread: Version[] = [];
  for (const v of d.versions.slice(-most).reverse()) {
    let n: number; try { n = await differences({ who: v.who, name: v.file, bytes: await read(v) }, now); } catch { unread.push(v); continue; }
    if (n < least) { least = n; best = v; } if (!n) break;
  }
  const open = unread.filter(v => d.ends.includes(v)); return best && least && open.length ? sharedBase(d, [best, ...open]) : best;
}
