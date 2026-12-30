/* Research's own records, on this computer only: the sources (references, with the PDF kept alongside when the
   source came as a file), the findings (one sentence each, with the sources that back it), and the topics they are
   filed under. Kept in the browser's database apart from the reading library, which it reads (collected passages
   become evidence for the source they came from, by the book's id) but never changes.
   Every record read back is checked before it is used, so a damaged entry is skipped rather than breaking the screen. */
import { cleanRef, type Ref } from './ref';
import { t } from '../i18n/i18n';

const DB = 'pdfbrick-research', VERSION = 1;

/** A source: a reference, how it was found (so guesses can be checked), its PDF if it came as one, and where it is
 *  filed. `fid` is the reading library's id for the book, which ties collected passages to it. */
export interface Source extends Ref {
  added: number; topics: string[];
  fid?: string; file?: string; path?: string; /** the PDF's page count */ pageCount?: number;
  /** the PDF was too large to keep a copy of (over 150 MB): it opens only from `path`, when that is known */ notKept?: boolean;
  /** fields read by rules from the page or guessed, to be checked (title, author, year…) */ check?: string[];
  read?: 'toread' | 'reading' | 'read';
  /** a systematic review's decision: kept or left out, and why it was left out */ screen?: 'in' | 'out'; why?: string;
  /** the review table: this source's answer to each question, by the question's words */ answers?: Record<string, string>;
}
/** A piece of evidence for a finding: a source, the place in it, and the words, when a passage was collected. */
export interface Ev { ref: string; at?: string; clip?: string; quote?: string; /** this source says otherwise */ against?: boolean; note?: string }
export interface Finding { id: string; text: string; ev: Ev[]; topics: string[]; created: number; updated: number; /** set by the person: settled, so a disagreement is no longer raised */ settled?: boolean;
  /** The data the finding rests on (a project workbook's cells, in live text's form: project/live-text) with the
   *  fingerprint of those cells when the person last read the finding against them, and where they are in words. */
  data?: FindingData[] }
export interface FindingData { attr: string; fp: string; where: string }
export interface StoredFile { fid: string; name: string; bytes: Uint8Array }

type Store = 'sources' | 'findings' | 'files';
let opening: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (opening) return opening;
  opening = new Promise(res => {
    if (typeof indexedDB === 'undefined') { res(null); return; }
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('sources')) d.createObjectStore('sources', { keyPath: 'tag' });
      if (!d.objectStoreNames.contains('findings')) d.createObjectStore('findings', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('files')) d.createObjectStore('files', { keyPath: 'fid' });
    };
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); opening = null; }; res(d); }; r.onerror = () => res(null); r.onblocked = () => res(null);
  });
  /* a failed or blocked open is tried again next time, not kept */
  const p = opening; void p.then(d => { if (!d && opening === p) opening = null; });
  return opening;
}

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined);
const topics = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && !!s.trim()).map(s => s.trim().slice(0, 80)).slice(0, 20) : []);
/** A source as read back, or null when it is not one. */
export function cleanSource(o: unknown): Source | null {
  const r = cleanRef(o); if (!r) return null;
  const x = o as Record<string, unknown>;
  const s: Source = { ...r, added: Number.isFinite(x.added) ? Number(x.added) : Date.now(), topics: topics(x.topics) };
  for (const k of ['fid', 'file', 'path'] as const) { const v = str(x[k], 2000); if (v) s[k] = v; }
  if (Number.isInteger(x.pageCount) && (x.pageCount as number) > 0) s.pageCount = x.pageCount as number;
  if (x.notKept === true) s.notKept = true;
  if (x.read === 'toread' || x.read === 'reading' || x.read === 'read') s.read = x.read;
  if (x.screen === 'in' || x.screen === 'out') s.screen = x.screen;
  { const w = str(x.why, 200)?.trim(); if (w) s.why = w; }
  if (x.answers && typeof x.answers === 'object') {
    const a = Object.entries(x.answers as Record<string, unknown>).filter(([k, v]) => typeof v === 'string' && v.trim() && k.length <= 200).slice(0, 12).map(([k, v]) => [k, (v as string).slice(0, 2000)]);
    if (a.length) s.answers = Object.fromEntries(a);
  }
  if (Array.isArray(x.check)) { const c = x.check.filter((k): k is string => typeof k === 'string' && /^[a-z]{2,12}$/.test(k)).slice(0, 20); if (c.length) s.check = c; }
  return s;
}
const dataOf = (v: unknown): { data?: FindingData[] } => {
  if (!Array.isArray(v)) return {};
  const data = v.slice(0, 20).flatMap(d => {
    const x = (d ?? {}) as Record<string, unknown>;
    return typeof x.attr === 'string' && /^[\w|-]{5,300}$/.test(x.attr) && typeof x.fp === 'string' && /^[0-9a-f]{8}$/.test(x.fp) ? [{ attr: x.attr, fp: x.fp, where: typeof x.where === 'string' ? x.where.slice(0, 200) : '' }] : [];
  });
  return data.length ? { data } : {};
};
export function cleanFinding(o: unknown): Finding | null {
  if (!o || typeof o !== 'object') return null;
  const x = o as Record<string, unknown>;
  const id = typeof x.id === 'string' && /^[\w-]{1,40}$/.test(x.id) ? x.id : '', text = str(x.text, 4000)?.trim() ?? '';
  if (!id || !text) return null;
  const ev = (Array.isArray(x.ev) ? x.ev : []).slice(0, 200).flatMap((e): Ev[] => {
    if (!e || typeof e !== 'object') return [];
    const y = e as Record<string, unknown>;
    if (typeof y.ref !== 'string' || !/^[^\s"\\]{1,40}$/.test(y.ref)) return [];
    const out: Ev = { ref: y.ref };
    const at = str(y.at, 60), clip = typeof y.clip === 'string' && /^[\w-]{1,40}$/.test(y.clip) ? y.clip : '', quote = str(y.quote, 2000), note = str(y.note, 1000);
    if (at) out.at = at; if (clip) out.clip = clip; if (quote) out.quote = quote; if (note) out.note = note; if (y.against === true) out.against = true;
    return [out];
  });
  return { id, text, ev, topics: topics(x.topics), created: Number(x.created) || Date.now(), updated: Number(x.updated) || Date.now(), ...(x.settled === true ? { settled: true } : {}), ...dataOf(x.data) };
}

async function all<T>(s: Store, clean: (o: unknown) => T | null): Promise<T[]> {
  const d = await db(); if (!d) return [];
  return new Promise(res => {
    const r = d.transaction(s).objectStore(s).getAll();
    r.onsuccess = () => res((r.result as unknown[]).map(clean).filter((x): x is T => !!x));
    r.onerror = () => res([]);
  });
}
async function write(s: Store, v: unknown): Promise<boolean> {
  const d = await db(); if (!d) return false;
  return new Promise(res => { const t = d.transaction(s, 'readwrite'); t.objectStore(s).put(v); t.oncomplete = () => res(true); t.onerror = () => res(false); t.onabort = () => res(false); });
}
async function drop(s: Store, key: string): Promise<void> {
  const d = await db(); if (!d) return;
  await new Promise<void>(res => { const t = d.transaction(s, 'readwrite'); t.objectStore(s).delete(key); t.oncomplete = () => res(); t.onerror = () => res(); });
}

export const sources = () => all('sources', cleanSource);
export const findings = () => all('findings', cleanFinding);
export const saveSource = (s: Source) => write('sources', s);
/** Reads a source, changes it and writes it back as one, so two changes made at the same moment both stay. The source as
 *  kept; undefined when there is none; null when it could not be kept. */
export async function changeSource(tag: string, change: (s: Source) => void): Promise<Source | undefined | null> {
  const d = await db(); if (!d) return null;
  return new Promise(res => {
    const t = d.transaction('sources', 'readwrite'), os = t.objectStore('sources'), r = os.get(tag); let out: Source | undefined;
    r.onsuccess = () => { const s = cleanSource(r.result); if (s) { change(s); out = s; os.put(s); } };
    t.oncomplete = () => res(out); t.onerror = () => res(null); t.onabort = () => res(null);
  });
}
export const saveFinding = (f: Finding) => write('findings', { ...f, updated: Date.now() });
export const removeFinding = (id: string) => drop('findings', id);
/** A source goes, with its kept PDF; the findings that cited it keep their words but lose that evidence. */
export async function removeSource(tag: string) {
  const s = (await sources()).find(x => x.tag === tag);
  await drop('sources', tag);
  if (s?.fid && !(await sources()).some(x => x.fid === s.fid)) await drop('files', s.fid);
  for (const f of await findings()) if (f.ev.some(e => e.ref === tag)) await saveFinding({ ...f, ev: f.ev.filter(e => e.ref !== tag) });
}
/** The PDF of a source, kept here so it opens again in the browser (the desktop app also keeps where the file is). */
export const keepFile = (f: StoredFile) => write('files', { fid: f.fid, name: f.name.slice(0, 300), bytes: f.bytes });
export async function fileOf(fid: string): Promise<StoredFile | null> {
  const d = await db(); if (!d) return null;
  return new Promise(res => {
    const r = d.transaction('files').objectStore('files').get(fid);
    r.onsuccess = () => { const v = r.result as StoredFile | undefined; res(v && typeof v.fid === 'string' && v.bytes instanceof Uint8Array ? v : null); };
    r.onerror = () => res(null);
  });
}

/* ---- what the screen shows, worked out from the records (no database here, so it can be tested) */
export type FindingState = 'backed' | 'disagree' | 'needs';
/** A finding is backed by a source, has sources that disagree (one says otherwise, until settled, even when none backs
 *  it), or needs a source. */
export function stateOf(f: Finding): FindingState {
  if (!f.ev.length) return 'needs';
  if (!f.settled && f.ev.some(e => e.against)) return 'disagree';
  return f.ev.some(e => !e.against) ? 'backed' : 'needs';
}
/** Short words for a source in chips and lists: Smith 2022 · 3GPP 2023 · "Untitled" when nothing else is known. */
export function shortName(s: Pick<Ref, 'author' | 'title' | 'year'>): string {
  const first = s.author.split(';')[0]?.split(',')[0]?.trim();
  return `${first || s.title.split(/\s+/).slice(0, 4).join(' ') || t('Untitled')}${s.year ? ` ${s.year}` : ''}`;
}
/** The names under a source's title: "Smith, Lee, Kim" (three at most, then "et al."). */
export function namesLine(author: string): string {
  const fams = author.split(';').map(n => n.split(',')[0].trim()).filter(Boolean);
  return fams.length > 3 ? `${fams.slice(0, 3).join(', ')} et al.` : fams.join(', ');
}
/** How many times each source is cited in a set of documents' HTML (Word citation fields name the tags, a citation of
 *  several works names each with \m). */
export function citeCounts(htmls: string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const h of htmls) for (const m of h.matchAll(/data-cite="([^"]*)"/g)) {
    const field = m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    const tags = [field.match(/^\s*CITATION\s+(\S+)/)?.[1], ...[...field.matchAll(/\\m\s+(\S+)/g)].map(x => x[1])].filter((x): x is string => !!x);
    for (const tag of tags) out.set(tag, (out.get(tag) ?? 0) + 1);
  }
  return out;
}
/** Sources matching a search: every word in the title, the names, the year, the container, the DOI or the keywords. */
export function matchSources(list: Source[], q: string): Source[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter(s => { const hay = `${s.title} ${s.author} ${s.year} ${s.container ?? ''} ${s.doi ?? ''} ${(s.keywords ?? []).join(' ')} ${s.number ?? ''}`.toLowerCase(); return words.every(w => hay.includes(w)); });
}
/** A unique id for a new finding. */
export const findingId = () => `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
