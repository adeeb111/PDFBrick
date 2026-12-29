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
/* tabs being read now: a question does not wait for a long book to be read to its end, the next one finds it read */
const reading = new Map<string, Promise<Doc>>();
/** How long one question waits for the open tabs' words (MindBot gives up on all files after some 8 s). */
const TABS_WAIT = 4000;
/** An open file's words; `front`: it is the file on screen. */
export type TabDoc = Doc & { front?: boolean };
/** The open tabs other than the one in front (`front`, null when none is), each with its words, for a question. A tab
 *  whose words cannot be read, or that has none (a scan), is left out. */
export async function tabDocs(tabs: Tab[], front: string | null, words: (t: Tab) => Promise<Doc['units']>, wait = TABS_WAIT): Promise<Doc[]> {
  const until = Date.now() + wait;
  const out: Doc[] = [], open = new Set<string>();
  for (const t of tabs) {
    const key = `${t.id}:${t.rev}`;
    open.add(key);
    if (t.id === front) continue;
    let d = read.get(key);
    if (!d) {
      const job = reading.get(key) ?? words(t).catch(() => [] as Doc['units']).then(units => { const got: Doc = { path: TAB + t.id, name: t.name, rev: key, units }; if (reading.delete(key)) read.set(key, got); return got; });
      if (!read.has(key)) reading.set(key, job);
      let timer: ReturnType<typeof setTimeout> | undefined;
      d = await Promise.race([job, new Promise<undefined>(r => { timer = setTimeout(() => r(undefined), Math.max(300, until - Date.now())); })]);
      clearTimeout(timer);
    }
    if (d?.units.length) out.push(d);
  }
  /* (a closed tab, or an older version of one, is let go) */
  for (const k of [...read.keys()]) if (!open.has(k)) read.delete(k);
  for (const k of [...reading.keys()]) if (!open.has(k)) reading.delete(k);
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
  /* (the one in front is read page by page on its own: a long book open alone was read whole here first, for nothing) */
  if (tabs.every(t => t.id === front)) return [];
  const all = (await tabDocs(tabs, null, words)).map((d): TabDoc => (front !== null && d.path === TAB + front ? { ...d, front: true } : d));
  return all.every(d => d.front) ? [] : all;
}

/** The files in the app's tabs now, for Ask's sources (chat-ui.ts). */
export async function openTabDocs(): Promise<TabDoc[]> {
  const [{ state, controller }, { may }] = await Promise.all([import('../app/state'), import('../core/rights')]);
  const tabs: Tab[] = [];
  for (const d of controller.list()) {
    /* (its author does not let an AI read it) */
    if (!may(d.id, 'ai')) continue;
    try { const r = controller.current(d.id); tabs.push({ id: d.id, name: d.name, rev: r.id, bytes: r.bytes }); } catch { /* still opening */ }
  }
  return allTabDocs(tabs, state.atStart ? null : state.activeDoc, tabWords);
}
