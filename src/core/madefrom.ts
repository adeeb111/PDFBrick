/* What something was made from: the files, documents, workbooks and notes it took its words or values from, each with
   the version it had then. One record for every kind of result that leans on sources (an answer saved in a notebook,
   the Fused values workbook), so "a source changed since: check this" is worked out the same way everywhere.

   A source is named by a key: "file:<path>" (a file in Your files; its version is when the index last saw it change),
   "doc:<id>" (a document open in PDFBrick; its revision), "book:<id>" (a project workbook; a fingerprint of its cells),
   or another kind a caller knows how to look up (a notebook page). Nothing is read again to check: only versions. */

export interface Origin { key: string; name: string; ver: string }
export interface MadeFrom { at: number; from: Origin[] }
/** A source's version now: null when it is gone. Undefined: this kind is not known here (left as it was). */
export type Lookup = (key: string) => Promise<string | null | undefined>;

/** The most sources one record keeps (an answer cites a handful; a fused workbook may read many). */
export const MOST_ORIGINS = 500;

/** A short fingerprint of anything written as text (FNV-1a, 32 bits): two different workbooks almost never share one. */
export function fingerprint(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/** The versions now of the kinds every part of PDFBrick has: files in Your files, open documents, project workbooks.
 *  The index's file list is read once for all the files asked about. */
export function commonLookup(): Lookup {
  let files: Promise<Map<string, number>> | null = null;
  return async key => {
    if (key.startsWith('file:')) {
      files ??= import('../search/folders').then(F => F.indexed()).then(l => new Map(l.map(x => [x.path, x.modified]))).catch(() => new Map());
      const v = (await files).get(key.slice(5));
      return v === undefined ? null : String(v);
    }
    if (key.startsWith('doc:')) {
      const { controller } = await import('../app/state');
      const d = controller.list().find(x => x.id === key.slice(4));
      return d ? String(d.revisions[d.cursor]?.id ?? '') : null;
    }
    if (key.startsWith('book:')) {
      const { currentProject } = await import('../project/project');
      const b = currentProject()?.books.find(x => x.id === key.slice(5));
      return b ? fingerprint(JSON.stringify(b.book)) : null;
    }
    return undefined;
  };
}

/** Which sources changed, and which are gone, since the record was made. `extra` looks up other kinds first. */
export async function staleness(m: MadeFrom, extra?: Lookup): Promise<{ changed: Origin[]; gone: Origin[] }> {
  const common = commonLookup(), changed: Origin[] = [], gone: Origin[] = [];
  for (const o of m.from) {
    let v = extra ? await extra(o.key) : undefined;
    if (v === undefined) v = await common(o.key);
    if (v === undefined) continue;
    if (v === null) gone.push(o); else if (v !== o.ver) changed.push(o);
  }
  return { changed, gone };
}

/** A record made now from these sources, each at its version now (sources whose version can't be found are left out:
 *  they could never be said to have changed). */
export async function madeNow(from: { key: string; name: string }[], extra?: Lookup): Promise<MadeFrom> {
  const common = commonLookup(), seen = new Set<string>(), out: Origin[] = [];
  for (const f of from) {
    if (seen.has(f.key) || out.length >= MOST_ORIGINS) continue;
    seen.add(f.key);
    let v = extra ? await extra(f.key) : undefined;
    if (v === undefined) v = await common(f.key);
    if (typeof v === 'string') out.push({ key: f.key, name: f.name, ver: v });
  }
  return { at: Date.now(), from: out };
}

/** The same record, each source taken at its version now ("I checked it": nothing is marked changed until it changes
 *  again). Gone sources stay as they were. */
export async function checkedNow(m: MadeFrom, extra?: Lookup): Promise<MadeFrom> {
  const common = commonLookup(), out: Origin[] = [];
  for (const o of m.from) {
    let v = extra ? await extra(o.key) : undefined;
    if (v === undefined) v = await common(o.key);
    out.push(typeof v === 'string' ? { ...o, ver: v } : o);
  }
  return { at: Date.now(), from: out };
}

/** A record read back from a saved file: anything not shaped right is left out. */
export function cleanMadeFrom(x: unknown): MadeFrom | null {
  const o = x as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || !Array.isArray(o.from)) return null;
  const from = o.from.slice(0, MOST_ORIGINS).flatMap((f): Origin[] => {
    const r = f as Record<string, unknown> | null;
    return r && typeof r.key === 'string' && typeof r.name === 'string' && typeof r.ver === 'string' && r.key.length <= 4200
      ? [{ key: r.key, name: r.name.slice(0, 300), ver: r.ver.slice(0, 64) }] : [];
  });
  return { at: typeof o.at === 'number' && Number.isFinite(o.at) ? o.at : 0, from };
}
