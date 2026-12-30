// BrickNote's notebooks: sections of pages, each page Write-style text with ink and attached files. Kept on this
// computer as they are typed (IndexedDB; nothing is uploaded), and moved or backed up as one .bricknote file (a zip:
// bricknote.json and the attached files). Everything read back in is checked and cleaned: a notebook file is
// untrusted input like any other.
import { cleanMadeFrom, type MadeFrom } from '../core/madefrom';
import { zipSync, strToU8, strFromU8 } from 'fflate';
import { safeUnzip } from '../formats/zip';
import { sanitizeHtml } from '../text/sanitize';

export interface NFile { id: string; name: string; size: number }
export interface NInk { d: string; c: string; w: number }
/** An answer saved into a page, and what it was made from (core/madefrom.ts): the page says when a source changed. */
export type NMade = MadeFrom & { q: string };
export interface NPage { id: string; title: string; html: string; at: number; ink?: NInk[]; files?: NFile[]; made?: NMade[] }
export interface NSection { id: string; name: string; pages: NPage[] }
/** A document a notebook asks from: linked (a file in Your files, read where it is, never copied) or attached (copied into
 *  the notebook, so it moves with the .bricknote file). `ver`: the linked file's version when it was added, to say
 *  when it has changed since. */
export interface NSource { id: string; name: string; kind: 'link' | 'attach'; path?: string; ver?: number; fileId?: string; size: number; at: number }
export interface Notebook { id: string; name: string; at: number; sections: NSection[]; sources?: NSource[] }

export const MARK = 'PDFBrickNotebook';
export const LIMITS = { sources: 200, sections: 500, pages: 5000, files: 2000, fileBytes: 256 * 1024 * 1024, html: 100_000_000, ink: 5000, inkChars: 20_000_000, name: 200 };
/** What one .bricknote file may hold when read back: as much as a notebook can (its files, and the notebook itself). */
const UNPACK = { maxFiles: LIMITS.files + 2, maxEntry: LIMITS.fileBytes, maxTotal: 1024 * 1024 * 1024 };

export const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const ID = /^[A-Za-z0-9_-]{1,40}$/;

export function newPage(title = ''): NPage { return { id: uid('pg'), title, html: '<p><br></p>', at: Date.now() }; }
export function newSection(name: string): NSection { return { id: uid('sc'), name, pages: [newPage()] }; }
export function newNotebook(name: string, section: string): Notebook { return { id: uid('nb'), name, at: Date.now(), sections: [newSection(section)] }; }

// ---------------------------------------------------------------- where they are kept
/** Where notebooks and their files are kept: IndexedDB in the app, memory in tests. */
export interface Backend {
  books(): Promise<Notebook[]>;
  /** Keeps a notebook. `seen`: the `at` of the one this was changed from; when another window has kept it since,
   *  nothing is written and the answer is false. */
  putBook(b: Notebook, seen?: number): Promise<boolean>;
  book(id: string): Promise<Notebook | null>;
  delBook(id: string): Promise<void>;
  file(id: string): Promise<Uint8Array | null>;
  putFile(id: string, bytes: Uint8Array): Promise<void>;
  delFile(id: string): Promise<void>;
}

export function memoryBackend(): Backend {
  const books = new Map<string, string>(), files = new Map<string, Uint8Array>();
  return {
    async books() { return [...books.values()].map(s => JSON.parse(s) as Notebook); },
    async putBook(b, seen) { const now = books.get(b.id); if (seen !== undefined && now && (JSON.parse(now) as Notebook).at !== seen) return false; books.set(b.id, JSON.stringify(b)); return true; },
    async book(id) { const s = books.get(id); return s ? JSON.parse(s) as Notebook : null; },
    async delBook(id) { books.delete(id); },
    async file(id) { return files.get(id) ?? null; },
    async putFile(id, bytes) { files.set(id, bytes.slice()); },
    async delFile(id) { files.delete(id); },
  };
}

export function idbBackend(): Backend {
  let db: Promise<IDBDatabase> | null = null;
  const open = () => db ??= new Promise((res, rej) => {
    const r = indexedDB.open('pdfbrick-notes', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('books'); r.result.createObjectStore('files'); };
    /* (let go when the store is cleared in Settings) */
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); db = null; }; res(d); }; r.onerror = () => { db = null; rej(r.error); };
  });
  const run = async <T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const d = await open();
    return new Promise((res, rej) => { const tx = d.transaction(store, mode), q = fn(tx.objectStore(store)); tx.oncomplete = () => res(q.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
  };
  const read = (x: unknown) => (typeof x === 'string' ? JSON.parse(x) : x) as Notebook;
  return {
    async books() { return ((await run('books', 'readonly', s => s.getAll())) as unknown[]).map(read); },
    async putBook(b, seen) {
      const text = JSON.stringify(b), d = await open();
      /* (looked at and written as one, so two windows never both think they were first) */
      return new Promise((res, rej) => {
        const tx = d.transaction('books', 'readwrite'), s = tx.objectStore('books'); let ok = true;
        if (seen === undefined) s.put(text, b.id);
        else { const g = s.get(b.id); g.onsuccess = () => { if (g.result && read(g.result).at !== seen) ok = false; else s.put(text, b.id); }; }
        tx.oncomplete = () => res(ok); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
      });
    },
    async book(id) { const x = await run('books', 'readonly', s => s.get(id)); return x ? read(x) : null; },
    async delBook(id) { await run('books', 'readwrite', s => s.delete(id)); },
    async file(id) { const v = await run('files', 'readonly', s => s.get(id)); return v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : null; },
    async putFile(id, bytes) { await run('files', 'readwrite', s => s.put(bytes, id)); },
    async delFile(id) { await run('files', 'readwrite', s => s.delete(id)); },
  };
}

// ---------------------------------------------------------------- checking what comes in
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max) : '');
const COLOR = /^#[0-9a-fA-F]{3,8}$/;
/* an ink stroke's path: moves and lines only, numbers with at most 2 decimals */
const PATH = /^(?:[ML]\s?-?\d{1,6}(?:\.\d{1,2})?[ ,]-?\d{1,6}(?:\.\d{1,2})?\s?){1,4000}$/;

/** A notebook as it should be: known fields only, text cleaned, sizes capped, ids that are only letters and digits.
 *  Null when it is not a notebook at all. */
export function cleanNotebook(raw: unknown, cut?: { sections: boolean; pages: boolean }): Notebook | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.sections)) return null;
  let pages = 0, files = 0;
  const seen = new Set<string>();
  const idOf = (v: unknown, p: string) => { const s = typeof v === 'string' && ID.test(v) && !seen.has(v) ? v : uid(p); seen.add(s); return s; };
  const sections: NSection[] = [];
  /* sections and pages past the caps are noted, so the import can say they were left out */
  if (cut && r.sections.length > LIMITS.sections) cut.sections = true;
  for (const sx of r.sections.slice(0, LIMITS.sections)) {
    if (!sx || typeof sx !== 'object') continue;
    const s = sx as Record<string, unknown>;
    const ps: NPage[] = [];
    for (const px of Array.isArray(s.pages) ? s.pages : []) {
      if (!px || typeof px !== 'object') continue;
      if (pages >= LIMITS.pages) { if (cut) cut.pages = true; continue; }
      const p = px as Record<string, unknown>;
      /* (a page is never emptied for its size: a long one is kept whole) */
      const html = typeof p.html === 'string' ? sanitizeHtml(p.html, true) : '';
      // as much ink as the editor lets a page hold: a stroke is taken while the page holds no more than inkChars
      let inkChars = 0;
      const ink = (Array.isArray(p.ink) ? p.ink : []).slice(0, LIMITS.ink).flatMap(k => {
        const o = k as Record<string, unknown>;
        if (inkChars > LIMITS.inkChars || !(o && typeof o.d === 'string' && PATH.test(o.d) && typeof o.c === 'string' && COLOR.test(o.c) && typeof o.w === 'number' && o.w > 0 && o.w <= 40)) return [];
        inkChars += o.d.length;
        return [{ d: o.d, c: o.c, w: o.w }];
      });
      const fl = (Array.isArray(p.files) ? p.files : []).flatMap(f => {
        const o = f as Record<string, unknown>;
        if (!o || typeof o.id !== 'string' || !ID.test(o.id) || files >= LIMITS.files) return [];
        files++;
        return [{ id: o.id, name: str(o.name, LIMITS.name).replace(/[\\/]/g, '_') || 'file', size: typeof o.size === 'number' && o.size >= 0 ? o.size : 0 }];
      });
      /* answers saved here and their sources (at most 50 a page: older ones give way) */
      const made = (Array.isArray(p.made) ? p.made : []).slice(-50).flatMap((m): NMade[] => { const c = cleanMadeFrom(m), q = str((m as Record<string, unknown> | null)?.q, 2000); return c ? [{ ...c, q }] : []; });
      pages++;
      ps.push({ id: idOf(p.id, 'pg'), title: str(p.title, LIMITS.name), html: html || '<p><br></p>', at: typeof p.at === 'number' && Number.isFinite(p.at) ? p.at : Date.now(), ...(ink.length ? { ink } : {}), ...(fl.length ? { files: fl } : {}), ...(made.length ? { made } : {}) });
    }
    sections.push({ id: idOf(s.id, 'sc'), name: str(s.name, LIMITS.name) || 'Section', pages: ps.length ? ps : [newPage()] });
  }
  if (!sections.length) return null;
  /* sources: a linked one keeps only a path (read later only through the index, which holds only the folders added on
     this computer); an attached one names a file kept with the notebook */
  const sources = (Array.isArray(r.sources) ? r.sources : []).slice(0, LIMITS.sources).flatMap((x): NSource[] => {
    const o = x as Record<string, unknown> | null;
    if (!o || typeof o !== 'object' || (o.kind !== 'link' && o.kind !== 'attach')) return [];
    const base = { id: idOf(o.id, 'ns'), name: str(o.name, LIMITS.name).replace(/[\\/]/g, '_') || 'file', size: typeof o.size === 'number' && o.size >= 0 ? o.size : 0, at: typeof o.at === 'number' && Number.isFinite(o.at) ? o.at : Date.now() };
    if (o.kind === 'link') { const path = str(o.path, 4096); return path ? [{ ...base, kind: 'link', path, ...(typeof o.ver === 'number' && Number.isFinite(o.ver) ? { ver: o.ver } : {}) }] : []; }
    if (typeof o.fileId !== 'string' || !ID.test(o.fileId) || files >= LIMITS.files) return [];
    files++;
    return [{ ...base, kind: 'attach', fileId: o.fileId }];
  });
  return { id: idOf(r.id, 'nb'), name: str(r.name, LIMITS.name) || 'Notebook', at: typeof r.at === 'number' && Number.isFinite(r.at) ? r.at : Date.now(), sections, ...(sources.length ? { sources } : {}) };
}

/** Every attached file a notebook names. */
export const filesOf = (nb: Notebook): NFile[] => [...nb.sections.flatMap(s => s.pages.flatMap(p => p.files ?? [])), ...(nb.sources ?? []).flatMap(x => (x.kind === 'attach' && x.fileId ? [{ id: x.fileId, name: x.name, size: x.size }] : []))];

// ---------------------------------------------------------------- .bricknote files
/** A notebook and its files as one .bricknote file. */
export async function packNotebook(nb: Notebook, file: (id: string) => Promise<Uint8Array | null>): Promise<Uint8Array> {
  const parts: Record<string, Uint8Array> = { 'bricknote.json': strToU8(JSON.stringify({ mark: MARK, version: 1, notebook: nb })) };
  for (const f of filesOf(nb)) { const b = await file(f.id); if (b) parts[`files/${f.id}`] = b; }
  /* the attached files are often already packed (PDF, Office, pictures): stored, not packed again */
  return zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, [v, { level: k.startsWith('files/') ? 0 : 6 }]])) as never);
}

/** A .bricknote file read back: the notebook (with new ids, so it never replaces one already here) and its files.
 *  A string says why it could not be read. */
export function unpackNotebook(bytes: Uint8Array): { notebook: Notebook; files: Map<string, Uint8Array>; missing: number; cut: { sections: boolean; pages: boolean } } | string {
  /* the notebook first, then only the files its pages name (nothing else in the zip is unpacked) */
  let meta: Uint8Array | undefined;
  try { meta = safeUnzip(bytes, { ...UNPACK, maxEntry: LIMITS.html, want: n => n === 'bricknote.json' })['bricknote.json']; }
  catch (e) { return String((e as Error)?.message ?? e); }
  if (!meta) return 'not a notebook';
  let raw: unknown;
  try { raw = JSON.parse(strFromU8(meta)); } catch { return 'damaged'; }
  const r = raw as Record<string, unknown> | null;
  if (!r || r.mark !== MARK) return 'not a notebook';
  const cut = { sections: false, pages: false };
  const nb = cleanNotebook(r.notebook, cut); if (!nb) return 'damaged';
  const named = new Set(filesOf(nb).map(f => `files/${f.id}`));
  let parts: Record<string, Uint8Array>;
  try { parts = named.size ? safeUnzip(bytes, { ...UNPACK, want: n => named.has(n) }) : {}; }
  catch (e) { return String((e as Error)?.message ?? e); }
  /* fresh ids for the notebook and its files, so importing twice gives two notebooks */
  const files = new Map<string, Uint8Array>(); let missing = 0, total = 0;
  /* (a file named many times is kept once for each, so together they are held to the same size as the file read) */
  const fits = (b: Uint8Array | undefined): b is Uint8Array => !!b && b.length <= LIMITS.fileBytes && (total += b.length) <= UNPACK.maxTotal;
  nb.id = uid('nb');
  for (const s of nb.sections) for (const p of s.pages) {
    if (!p.files) continue;
    p.files = p.files.flatMap(f => {
      const b = parts[`files/${f.id}`];
      if (!fits(b)) { missing++; return []; }
      const id = uid('nf'); files.set(id, b);
      return [{ ...f, id, size: b.length }];
    });
    if (!p.files.length) delete p.files;
  }
  if (nb.sources) {
    nb.sources = nb.sources.flatMap(x => {
      if (x.kind !== 'attach') return [x];
      const b = parts[`files/${x.fileId}`];
      if (!fits(b)) { missing++; return []; }
      const id = uid('nf'); files.set(id, b);
      return [{ ...x, fileId: id, size: b.length }];
    });
    if (!nb.sources.length) delete nb.sources;
  }
  return { notebook: nb, files, missing, cut };
}

// ---------------------------------------------------------------- search
/** Pages whose title or text has every word asked for (letter case and accents aside), with a few words round the
 *  first match. */
export function searchNotebook(nb: Notebook, query: string, max = 100): { section: NSection; page: NPage; snippet: string }[] {
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out: { section: NSection; page: NPage; snippet: string }[] = [];
  for (const s of nb.sections) for (const p of s.pages) {
    const text = (p.html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')).replace(/\s+/g, ' ').trim();
    const all = `${p.title} ${text} ${(p.files ?? []).map(f => f.name).join(' ')}`, folded = fold(all);
    if (!words.every(w => folded.includes(w))) continue;
    /* (folding drops accents, so the place found is counted back to the text as written) */
    let i = fold(text).indexOf(words[0]);
    if (i > 0) { let k = 0, f = 0; for (const ch of text) { if (f >= i) break; f += fold(ch).length; k += ch.length; } i = k; }
    const snippet = i < 0 ? text.slice(0, 80) : `${i > 30 ? '…' : ''}${text.slice(Math.max(0, i - 30), i + 60)}${i + 60 < text.length ? '…' : ''}`;
    out.push({ section: s, page: p, snippet });
    if (out.length >= max) return out;
  }
  return out;
}
