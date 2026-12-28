/* The Shelf of Your files: files gathered from any folder or category, held by their path (never moved or copied),
   kept on this PC between visits. And the names Rename suggests, made from what was read in each file. */
import { onLinux } from '../core/system';

const KEY = 'pdfbrick.files.shelf';
/** The most files the Shelf holds. */
export const SHELF_MOST = 200;

export function shelf(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, SHELF_MOST) : []; }
  catch { return []; }
}
function keep(l: string[]) { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, SHELF_MOST))); } catch { /* not kept */ } }
/** Adds files (once each); returns how many were new and whether some did not fit. */
export function shelve(paths: string[]): { added: number; full: boolean } {
  const l = shelf(), had = new Set(l), add = [...new Set(paths)].filter(p => !had.has(p));
  const room = Math.max(0, SHELF_MOST - l.length);
  keep([...l, ...add.slice(0, room)]);
  return { added: Math.min(add.length, room), full: add.length > room };
}
export function unshelve(paths: string[]) { const out = new Set(paths); keep(shelf().filter(p => !out.has(p))); }
/** A file renamed: it stays on the Shelf under its new path. */
export function reshelve(from: string, to: string) { keep(shelf().map(p => (p === from ? to : p))); }
export function clearShelf() { keep([]); }

/* ---------------------------------------------------------------- names */
/** What a name is made from. */
export interface NameParts { name: string; date?: string; from?: string; kind?: string; amount?: number }

/** A part of a name that Windows allows: no folder signs or reserved letters, single spaces, at most `most` letters. */
export function cleanPart(s: string, most = 40): string {
  return s.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/[\s_]+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, most).trim().replace(/ /g, '-');
}

/** Who a file is from, short enough for a name: its first three words, cut at a word and kept under 24 letters. */
export function shortFrom(s: string): string {
  let out = '';
  for (const w of s.trim().split(/\s+/).slice(0, 3)) { const next = out ? `${out} ${w}` : w; if (next.length > 24) break; out = next; }
  return out || s.trim().slice(0, 24);
}

/** The name Rename suggests: date, from whom, what kind, how much, each left out when unknown, joined with _; the file
 *  keeps its ending. Null when nothing is known that would make a better name than the one it has. */
export function suggestName(p: NameParts): string | null {
  const dot = p.name.lastIndexOf('.'), ext = dot > 0 ? p.name.slice(dot) : '';
  const date = p.date && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : '';
  const parts = [date, p.from ? cleanPart(shortFrom(p.from)) : '', p.kind ? cleanPart(p.kind, 24) : '', p.amount !== undefined && Number.isFinite(p.amount) ? p.amount.toFixed(2) : ''].filter(Boolean);
  /* (a date alone, or a kind alone, says less than most names people give) */
  if (parts.length < 2) return null;
  const made = `${parts.join('_').slice(0, 150)}${ext}`;
  return made === p.name ? null : made;
}

/** Why a name can't be used (null: it can). `ext` is the ending the file must keep. */
export function nameProblem(name: string, ext: string): string | null {
  const n = name.trim();
  if (!n || n.length > 200) return 'length';
  /* (Linux keeps no name for itself and takes any sign but /; \ stays out, as this app reads it as a folder's) */
  if (onLinux()) return /[/\\\u0000-\u001f]/.test(n) ? 'letters' : n.startsWith('.') ? 'dots' : n.toLowerCase().endsWith(ext.toLowerCase()) ? null : 'ending';
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(n)) return 'letters';
  if (/^\./.test(n) || /[. ]$/.test(n)) return 'dots';
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) return 'reserved';
  if (!n.toLowerCase().endsWith(ext.toLowerCase())) return 'ending';
  return null;
}
