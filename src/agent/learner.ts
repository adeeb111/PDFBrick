// Ask learning by itself while PDFBrick is open, so it is ready when you ask: it reads your indexed files in small steps
// when you are not typing or clicking (the facts in them, the names that come back, the lines in every file), keeps
// what it found in this session's memory, and looks again every 10 minutes for files that changed. It never runs with
// the app closed and never wakes the computer. It also says your repeating reminders at their time.
//
// Kept small on purpose: what it learns is counts and short facts, worked out from the index that is already in memory,
// and caches that drop their oldest entries past their budget (facts.ts, find.ts).

import { indexDocs } from './ask-docs';

export interface Learning { files: number; names: number; repeated: number; at: number; ms: number }
let status: Learning | null = null, started = false, lastInput = 0;
/** What the learner knows now (null before its first pass). */
export const learning = () => status;

type Idle = (f: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => unknown;
const idle: Idle = (f, o) => ('requestIdleCallback' in window ? (window as unknown as { requestIdleCallback: Idle }).requestIdleCallback(f, o) : globalThis.setTimeout(() => f({ timeRemaining: () => 8 }), 50));
/** Waits for a quiet moment: no key or click in the last 2 seconds, and the browser idle. */
const quiet = () => new Promise<{ timeRemaining(): number }>(res => {
  const go = () => idle(d => (Date.now() - lastInput < 2000 ? window.setTimeout(go, 2000) : res(d)), { timeout: 5000 });
  go();
});

/** One pass over the indexed files, in small steps. */
export async function learnOnce(): Promise<Learning> {
  const t0 = performance.now();
  const docs = await indexDocs();
  const [{ learnedFrom }, { retrieve, warmFacts }] = await Promise.all([import('./habits'), import('./find')]);
  await quiet();
  /* the search index of the files, built now so the first question does not wait for it */
  retrieve(docs, 'warm');
  /* the facts in every piece of them (a label and its value), read in steps of 200 pieces between your keys and clicks */
  await warmFacts(docs, quiet);
  await quiet();
  const l = learnedFrom(docs);
  status = { files: l.files, names: l.names.length, repeated: l.repeated.length, at: Date.now(), ms: Math.round(performance.now() - t0) };
  return status;
}

/** Says each repeating reminder once on its day, at its time or (when the app was closed then) when it opens. */
export async function remindNow(now = new Date(), say?: (text: string) => void) {
  const V = await import('./voice');
  const KEY = 'pdfbrick.ask.reminded', day = now.toDateString();
  let shown: Record<string, string> = {};
  try { shown = JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, string>; } catch { /* none yet */ }
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const due = V.reminders().filter(r => V.onDay(r.e.rule, now) && r.e.at <= hhmm && shown[r.q] !== day);
  if (!due.length) return [];
  for (const r of due) shown[r.q] = day;
  try { localStorage.setItem(KEY, JSON.stringify(shown)); } catch { /* said again next time */ }
  const out = due.map(r => `Reminder: ${r.e.what.replace(/[.!]+$/, '')}.`);
  if (say) for (const x of out) say(x);
  return out;
}

/** Starts learning and reminders when the app opens (once). */
export function startLearner() {
  if (started) return;
  started = true;
  for (const ev of ['keydown', 'pointerdown', 'wheel']) addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true });
  const say = (text: string) => void import('../app/dom').then(m => m.toast(text));
  /* (a few seconds after opening, so starting the app is never slower) */
  window.setTimeout(() => {
    void learnOnce().catch(() => undefined);
    window.setInterval(() => void learnOnce().catch(() => undefined), 10 * 60_000);
    void remindNow(new Date(), say);
    window.setInterval(() => void remindNow(new Date(), say), 60_000);
  }, 8000);
}
