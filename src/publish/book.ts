/* A book (or a paper, a thesis, a magazine issue) made from Write documents: its chapters in order, what is made for
   it (title page, contents, one reference list, an index), how it looks (a layout, page size, columns, type) and what
   is built from it. Kept on this computer. A chapter keeps a copy of its document's text, and is brought up to date
   from the document whenever that document is open in PDFBrick. */
import type { DSource, DNoteText } from '../draw/model';
import type { StyleId } from '../research/styles';
import { cleanRef } from '../research/ref';

export type LayoutId = 'book' | 'paper' | 'thesis' | 'magazine';
export type OutputId = 'print' | 'screen' | 'epub' | 'web' | 'word' | 'latex';
export const OUTPUTS: OutputId[] = ['print', 'screen', 'epub', 'web', 'word', 'latex'];

export interface TypeSet { font: 'serif' | 'sans'; size: number; leading: number; tracking: number; ligatures: boolean; grid: boolean }
export interface Layout { id: LayoutId; paper: { name: string; w: number; h: number }; margins: [number, number, number, number]; cols: number; type: TypeSet; heads: boolean }
const IN = 72;
/** The four layouts: page, margins (left, top, right, bottom, in points), columns and type. A paper and a magazine
 *  run in two columns; a thesis has a wide binding margin and loose lines, as universities usually ask. */
export const LAYOUTS: Record<LayoutId, Layout> = {
  book: { id: 'book', paper: { name: '6 × 9 in', w: 6 * IN, h: 9 * IN }, margins: [54, 58, 54, 62], cols: 1, type: { font: 'serif', size: 10.5, leading: 14, tracking: 0, ligatures: true, grid: true }, heads: true },
  paper: { id: 'paper', paper: { name: 'Letter', w: 612, h: 792 }, margins: [54, 54, 54, 54], cols: 2, type: { font: 'serif', size: 10, leading: 12, tracking: 0, ligatures: true, grid: true }, heads: false },
  thesis: { id: 'thesis', paper: { name: 'Letter', w: 612, h: 792 }, margins: [108, 72, 72, 72], cols: 1, type: { font: 'serif', size: 12, leading: 24, tracking: 0, ligatures: true, grid: false }, heads: true },
  magazine: { id: 'magazine', paper: { name: 'A4', w: 595.28, h: 841.89 }, margins: [42, 48, 42, 48], cols: 2, type: { font: 'sans', size: 9.5, leading: 13, tracking: 0, ligatures: true, grid: true }, heads: true },
};
export const PAPERS = [{ name: '6 × 9 in', w: 432, h: 648 }, { name: '5.5 × 8.5 in', w: 396, h: 612 }, { name: 'A5', w: 419.53, h: 595.28 }, { name: 'Letter', w: 612, h: 792 }, { name: 'A4', w: 595.28, h: 841.89 }];

export interface Chapter { id: string; title: string; html: string; sources: DSource[]; notes?: DNoteText[]; style?: StyleId; doc?: string; updated: number; kind?: 'chapter' | 'appendix' | 'blank' }
export interface Book {
  id: string; title: string; subtitle?: string; author?: string;
  layout: LayoutId; paper: Layout['paper']; cols: number; type: TypeSet;
  style: StyleId; front: { title: boolean; contents: boolean }; back: { refs: boolean; index: boolean };
  chapters: Chapter[]; outputs: OutputId[]; bleed: number; marks: boolean; created: number; updated: number;
  /** the index's terms, and the pages found for them at the last build */ terms?: string[]; index?: Record<string, string>;
  /** the last build: when, the live data it was made from (each place's key and the fingerprint of its cells then), and
   *  where each file went (a path in the desktop app, so Rebuild can write the same file again) */
  built?: Built;
}
export interface Built { at: number; data: Record<string, string>; files: Partial<Record<OutputId, string>> }

export function newBook(title: string, layout: LayoutId = 'book'): Book {
  const L = LAYOUTS[layout], now = Date.now();
  return { id: `b${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, title: title.slice(0, 200) || 'Untitled', layout, paper: { ...L.paper }, cols: L.cols, type: { ...L.type }, style: 'apa',
    front: { title: true, contents: true }, back: { refs: true, index: true }, chapters: [], outputs: ['print'], bleed: 9, marks: true, created: now, updated: now };
}
/** A layout chosen for a book: its page, columns and type, keeping the book's chapters and outputs. */
export function withLayout(b: Book, id: LayoutId): Book { const L = LAYOUTS[id]; return { ...b, layout: id, paper: { ...L.paper }, cols: L.cols, type: { ...L.type } }; }

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const builtOf = (v: unknown): { built?: Built } => {
  if (!v || typeof v !== 'object') return {};
  const x = v as Record<string, unknown>, d = (x.data ?? {}) as Record<string, unknown>, f = (x.files ?? {}) as Record<string, unknown>;
  const data = Object.fromEntries(Object.entries(d).filter(([k, fp]) => k.length <= 300 && typeof fp === 'string' && /^[0-9a-f]{8}$/.test(fp)).slice(0, 2000)) as Record<string, string>;
  const files = Object.fromEntries(Object.entries(f).filter(([k, p]) => OUTPUTS.includes(k as OutputId) && typeof p === 'string' && p.length <= 2000)) as Built['files'];
  return { built: { at: Number(x.at) || 0, data, files } };
};
/** A book as read back, checked field by field. */
export function cleanBook(o: unknown): Book | null {
  if (!o || typeof o !== 'object') return null;
  const x = o as Record<string, unknown>;
  if (typeof x.id !== 'string' || !/^[\w-]{1,40}$/.test(x.id) || typeof x.title !== 'string') return null;
  const layout = (Object.keys(LAYOUTS) as LayoutId[]).includes(x.layout as LayoutId) ? x.layout as LayoutId : 'book', L = LAYOUTS[layout];
  const p = (x.paper ?? {}) as Record<string, unknown>, ty = (x.type ?? {}) as Record<string, unknown>;
  const chapters = (Array.isArray(x.chapters) ? x.chapters : []).slice(0, 200).flatMap((c): Chapter[] => {
    if (!c || typeof c !== 'object') return [];
    const y = c as Record<string, unknown>;
    if (typeof y.id !== 'string' || !/^[\w-]{1,40}$/.test(y.id) || typeof y.html !== 'string' || y.html.length > 20_000_000) return [];
    return [{ id: y.id, title: String(y.title ?? '').slice(0, 300), html: y.html, sources: Array.isArray(y.sources) ? (y.sources as DSource[]).filter(s => !!cleanRef(s)).slice(0, 5000) : [], ...(Array.isArray(y.notes) ? { notes: (y.notes as DNoteText[]).filter(n => n && typeof n.id === 'string' && typeof n.html === 'string').slice(0, 5000) } : {}),
      ...(typeof y.style === 'string' ? { style: y.style as StyleId } : {}), ...(typeof y.doc === 'string' ? { doc: y.doc.slice(0, 300) } : {}), updated: Number(y.updated) || 0, ...(y.kind === 'appendix' || y.kind === 'blank' ? { kind: y.kind } : {}) }];
  });
  const fr = (x.front ?? {}) as Record<string, unknown>, bk = (x.back ?? {}) as Record<string, unknown>;
  return {
    id: x.id, title: x.title.slice(0, 200), ...(typeof x.subtitle === 'string' ? { subtitle: x.subtitle.slice(0, 300) } : {}), ...(typeof x.author === 'string' ? { author: x.author.slice(0, 300) } : {}),
    layout, paper: { name: String(p.name ?? L.paper.name).slice(0, 40), w: num(p.w, 144, 1440, L.paper.w), h: num(p.h, 144, 1440, L.paper.h) }, cols: num(x.cols, 1, 3, L.cols),
    type: { font: ty.font === 'sans' ? 'sans' : 'serif', size: num(ty.size, 7, 16, L.type.size), leading: num(ty.leading, 8, 32, L.type.leading), tracking: num(ty.tracking, -0.05, 0.2, 0), ligatures: ty.ligatures !== false, grid: ty.grid !== false },
    style: (['apa', 'ieee', 'mla', 'chicago', 'harvard'] as StyleId[]).includes(x.style as StyleId) ? x.style as StyleId : 'apa',
    front: { title: fr.title !== false, contents: fr.contents !== false }, back: { refs: bk.refs !== false, index: bk.index !== false },
    chapters, outputs: (Array.isArray(x.outputs) ? x.outputs : []).filter((v): v is OutputId => OUTPUTS.includes(v as OutputId)),
    bleed: num(x.bleed, 0, 18, 9), marks: x.marks !== false, created: Number(x.created) || Date.now(), updated: Number(x.updated) || Date.now(),
    ...(Array.isArray(x.terms) ? { terms: (x.terms as unknown[]).filter((v): v is string => typeof v === 'string' && !!v.trim()).map(v => v.trim().slice(0, 80)).slice(0, 2000) } : {}),
    ...builtOf(x.built),
    ...(x.index && typeof x.index === 'object' ? { index: Object.fromEntries(Object.entries(x.index as Record<string, unknown>).filter(([, v]) => typeof v === 'string').slice(0, 5000)) as Record<string, string> } : {}),
  };
}

/* ---- kept in the browser's database */
const DB = 'pdfbrick-publish';
let opening: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  return opening ??= new Promise(res => {
    if (typeof indexedDB === 'undefined') { res(null); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('books')) r.result.createObjectStore('books', { keyPath: 'id' }); };
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); opening = null; }; res(d); };
    /* (an opening held up by another window goes through when that one lets go; one that fails is tried again) */
    r.onerror = () => { opening = null; res(null); };
  });
}
export async function books(): Promise<Book[]> {
  const d = await db(); if (!d) return [];
  return new Promise(res => { const r = d.transaction('books').objectStore('books').getAll(); r.onsuccess = () => res((r.result as unknown[]).map(cleanBook).filter((b): b is Book => !!b).sort((a, b) => b.updated - a.updated)); r.onerror = () => res([]); });
}
export async function saveBook(b: Book): Promise<boolean> {
  const d = await db(); if (!d) return false;
  return new Promise(res => { const t = d.transaction('books', 'readwrite'); t.objectStore('books').put({ ...b, updated: Date.now() }); t.oncomplete = () => res(true); t.onerror = () => res(false); t.onabort = () => res(false); });
}
export async function removeBook(id: string) {
  const d = await db(); if (!d) return;
  await new Promise<void>(res => { const t = d.transaction('books', 'readwrite'); t.objectStore('books').delete(id); t.oncomplete = () => res(); t.onerror = () => res(); });
}
