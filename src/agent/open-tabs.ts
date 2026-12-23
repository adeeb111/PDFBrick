// The files open in the app's other tabs, for Ask. The tab in front is Ask's open file (chat-ui.ts hereNow); the
// others are files too, and a question about "the Maple Plumbing invoice" open in a tab behind is answered from it, not
// with "Not in your files" (tester 2026-12-14). They are read from the version open now, only when a question is asked,
// and only the words of the versions still open are kept.
import type { Doc } from './find';

/** An open tab, as Ask reads it: `rev` is the version open now. */
export interface Tab { id: string; name: string; rev: number; bytes: Uint8Array }
/** How an answer names a source in another tab: its path is this and the tab's id. */
export const TAB = 'tab:';
/** The tab a source's path names, or null for any other source. */
export const tabOf = (path: string): string | null => (path.startsWith(TAB) ? path.slice(TAB.length) : null);

/* each tab's words, by its id and version: a second question does not read the tab again */
const read = new Map<string, Doc>();
/** An open file's words; `front`: it is the file on screen. */
export type TabDoc = Doc & { front?: boolean };
/** The open tabs other than the one in front (`front`, null when none is), each with its words, for a question. A tab
 *  whose words cannot be read, or that has none (a scan), is left out. */
export async function tabDocs(tabs: Tab[], front: string | null, words: (t: Tab) => Promise<Doc['units']>): Promise<Doc[]> {
  const out: Doc[] = [], open = new Set<string>();
  for (const t of tabs) {
    const key = `${t.id}:${t.rev}`;
    open.add(key);
    if (t.id === front) continue;
    let d = read.get(key);
    if (!d) { d = { path: TAB + t.id, name: t.name, rev: key, units: await words(t).catch(() => []) }; read.set(key, d); }
    if (d.units.length) out.push(d);
  }
  /* (a closed tab, or an older version of one, is let go) */
  for (const k of [...read.keys()]) if (!open.has(k)) read.delete(k);
  return out;
}

/** The words of an open file: a PDF by its pages, another file (text, Office) as the index reads it. */
export async function tabWords(t: Tab): Promise<Doc['units']> {
  const pdf = t.bytes.length > 4 && String.fromCharCode(...t.bytes.subarray(0, 5)) === '%PDF-';
  if (!pdf) return (await import('../search/extract')).textUnits(t.name, t.bytes);
  const { pdfUnits } = await import('../search/folders');
  return (await pdfUnits(`ask:${TAB}${t.id}:${t.rev}`, t.bytes)).filter(u => u.text.trim());
}

/** Every open tab with its words, the one in front marked: it is read on its own (chat-ui.ts, hereNow), but a total, a
 *  count or "which is the highest" is over all the open files (mindbot/remote.ts). Alone, it needs no list. */
export async function allTabDocs(tabs: Tab[], front: string | null, words: (t: Tab) => Promise<Doc['units']>): Promise<TabDoc[]> {
  const all = (await tabDocs(tabs, null, words)).map((d): TabDoc => (front !== null && d.path === TAB + front ? { ...d, front: true } : d));
  return all.every(d => d.front) ? [] : all;
}

/** The files in the app's tabs now, for Ask's sources (chat-ui.ts). */
export async function openTabDocs(): Promise<TabDoc[]> {
  const { state, controller } = await import('../app/state');
  const tabs: Tab[] = [];
  for (const d of controller.list()) {
    try { const r = controller.current(d.id); tabs.push({ id: d.id, name: d.name, rev: r.id, bytes: r.bytes }); } catch { /* still opening */ }
  }
  return allTabDocs(tabs, state.atStart ? null : state.activeDoc, tabWords);
}
