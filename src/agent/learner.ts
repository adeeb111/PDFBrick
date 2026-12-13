// Ask learning by itself while PDFBrick is open, so it is ready when you ask. Your folders are read once and kept on this
// PC (the index); after that they are only looked at for new or changed files every four hours while the app is open, when it opens if
// the last look is older than that, or when you ask ("check my files"). Unchanged files are not read again. What Ask
// learns from the index (its facts, the names that come back) is worked out in quiet moments, again only when the
// index changed. It never runs with the app closed and never wakes the computer. It also says your reminders.
//
// Kept small on purpose: what it learns is counts and short facts, worked out from the index that is already in memory,
// and caches that drop their oldest entries past their budget (facts.ts, find.ts).

import { askOn } from '../ai/switch';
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
  const docs = await indexDocs(), { isHeld } = await import('../secure/redact-hold');
  /* (a file held while this pass runs, after words were taken out of it in an open document, is left out of what is
     kept: redact-hold.ts) */
  const live = () => docs.filter(d => !isHeld(d.path));
  const [{ learnedFrom }, { retrieve, warmFacts }] = await Promise.all([import('./habits'), import('./find')]);
  await quiet();
  /* the search index of the files, built now so the first question does not wait for it */
  /* (40 files at a time between your keys and clicks: all of a few thousand files at once held the app for half a minute) */
  for (let i = 0; i < docs.length; i += 40) { retrieve(docs.slice(i, i + 40), 'warm'); await quiet(); }
  /* (and the rest a first question needs: the company names, the typing tables, what was learned before) */
  (await import('./frame')).namesIn(docs);
  await Promise.all([import('./plain').then(P => P.loadPlain()), import('./graph').then(G => G.loadGraph()), import('./vocab').then(V => V.loadVocab()), import('./knowledge').then(K => K.loadKnow())]).catch(() => undefined);
  /* the facts in every piece of them (a label and its value), read in steps of 200 pieces between your keys and clicks */
  await warmFacts(docs, quiet);
  await quiet();
  const l = learnedFrom(docs);
  /* the words your files use: acronyms as they spell them out, and the words that come together (vocab.ts) */
  await (await import('./vocab')).learnVocab(live(), quiet);
  await quiet();
  /* how the files connect: companies, which receipt pays which bill, a bill's story, newer versions (graph.ts) */
  const G = await import('./graph');
  G.saveGraph(G.buildGraph(live()));
  await quiet();
  /* what the files teach: table rows as facts, word meanings, who is whose, names that go together, lines from books */
  const K = await import('./knowledge');
  K.saveKnow(K.withoutFiles(await K.learnKnowledge(live(), quiet), isHeld));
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

const EVERY = 4 * 60 * 60_000, OFFERED = 'pdfbrick.index.offered';
let learnedAt = '';
/** Looks for new or changed files in your folders (quietly, giving way to you), then learns from what changed. */
export async function checkFiles(force = false, quiet = !force): Promise<void> {
  const F = await import('../search/folders');
  if (!force && Date.now() - F.lastChecked() < EVERY) return;
  if (!(await F.indexFolders()).folders.length) return;
  /* (gentle unless you asked: "check my files") */
  await F.refreshIndex(undefined, undefined, quiet);
  await learnIfChanged();
  await noticeIfDue();
}
/** What Ask noticed (at most one note every 4 hours, or none): it goes into Ask's conversation, never a pop-up. */
async function noticeIfDue() {
  const [N, C] = await Promise.all([import('./notice'), import('./chat')]);
  N.noticeNow(await indexDocs(), n => {
    C.keep([...C.thread(), { id: crypto.randomUUID(), who: 'pb', at: n.at, reply: { kind: 'noticed', id: n.id, rule: n.rule, text: n.text, cites: n.files.map(f => ({ ...f, where: 'File name' })) } }]);
    dispatchEvent(new Event('pdfbrick:ask-thread'));
  });
}
/** Learns again only when the index is not what was learned from (files added, changed or gone). */
async function learnIfChanged() {
  const docs = await indexDocs(), sig = `${docs.length}:${docs.reduce((n, d) => n + (d.modified ?? 0), 0)}`;
  if (sig === learnedAt) return;
  learnedAt = sig;
  await learnOnce().catch(() => undefined);
}
/** The first time the app opens: Ask starts reading Documents, Downloads and Desktop by itself (gently, giving way to
 *  you), says so once with a Forget button, and then offers the PC's other drives (they can be large or removable, so
 *  they are one tap, not silent). Program and system folders are never read; nothing leaves this PC. */
async function firstRun() {
  try { if (localStorage.getItem(OFFERED)) return; localStorage.setItem(OFFERED, '1'); } catch { return; }
  const F = await import('../search/folders'), known = (await F.knownFolders()).filter(k => !k.added);
  const own = known.filter(k => !k.key.startsWith('drive:')), drives = known.filter(k => k.key.startsWith('drive:'));
  const { toast } = await import('../app/dom'), { t } = await import('../i18n/i18n');
  if (own.length) {
    const added = await F.addFolders(own.map(k => k.key));
    toast(t('Ask is reading your Documents, Downloads and Desktop, a little at a time, so answers are ready. Nothing leaves this PC.'), 'ok', { label: t('Forget'), run: () => void forgetFiles(added) });
    void checkFiles(true, true);
  }
  if (drives.length) setTimeout(() => toast(t('Read your other drives too ({names})?', { names: drives.map(d => d.key.slice(6) + ':').join(', ') }), 'ok', {
    label: t('Add'), run: () => void F.addFolders(drives.map(d => d.key)).then(() => checkFiles(true, true)),
  }), 20_000);
}
/** Stops reading folders and forgets what was read from them (all of them, or the ones given). */
export async function forgetFiles(only?: string[]): Promise<number> {
  const F = await import('../search/folders'), list = only ?? (await F.indexFolders()).folders;
  for (const f of list) await F.removeFolder(f);
  if (!only) { await F.forgetIndex(); (await import('./graph')).forgetGraph(); (await import('./knowledge')).forgetKnow(); }
  learnedAt = '';
  return list.length;
}

/** Starts learning and reminders when the app opens (once). */
export function startLearner() {
  if (started) return;
  /* (each round asks the AI switch first: off, or on AI apps, nothing is read, learned or noticed; ../ai/switch.ts) */
  started = true;
  for (const ev of ['keydown', 'pointerdown', 'wheel']) addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true });
  const say = (text: string) => void import('../app/dom').then(m => m.toast(text));
  /* (a few seconds after opening, so starting the app is never slower) */
  window.setTimeout(() => {
    const on = () => askOn();
    if (on()) void learnIfChanged().then(() => checkFiles()).then(() => firstRun()).catch(() => undefined);
    /* (every half hour it only asks whether four hours have passed: nothing is read until they have) */
    window.setInterval(() => { if (on()) void checkFiles().catch(() => undefined); }, 30 * 60_000);
    if (on()) void remindNow(new Date(), say);
    window.setInterval(() => { if (on()) void remindNow(new Date(), say); }, 60_000);
    /* (switched back on: catch up at once) */
    addEventListener('pdfbrick:ai-switch', () => { if (on()) void learnIfChanged().then(() => checkFiles()).catch(() => undefined); });
  }, 8000);
}
