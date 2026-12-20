/* Research ▸ Compile: everything made from the project's data, and whether it still matches the data now.
   The data is the project's workbooks (one dataset a sheet). What is made from it:
   - live items on slides and drawings (Live Bricks) and live values and charts in text (Write, text boxes);
   - findings tied to data: never changed here, only flagged to be read again when their data changes;
   - books built in Publish, and the files each build wrote: out of date when the data their chapters show changed.
   Rebuild updates the live items and text (one Undo everywhere), then makes the out-of-date books' files again. */
import type { LiveRef } from '../draw/model';
import { drawings } from '../draw/store';
import { t, locale } from '../i18n/i18n';

export type UseKind = 'item' | 'value' | 'chart' | 'claim' | 'book' | 'file';
export type UseState = 'fresh' | 'changed' | 'broken';
export interface Use {
  /** kind:place, unique in a list */ id: string; kind: UseKind; label: string; where: string; state: UseState;
  /** the dataset(s) it reads (workbook id|sheet id) */ sets: string[];
  was?: string; now?: string; docId?: string; page?: number; finding?: string; book?: string; file?: string;
  /** a book's datasets that were not found (the book is still made again from the rest when one changed) */ gone?: string[];
}
export interface DataSet { key: string; name: string; state: UseState; uses: Use[] }
export interface Compiled { project: string | null; sets: DataSet[]; uses: Use[] }

const setOf = (ref: LiveRef) => `${ref.book}|${ref.sheetId ?? ref.sheet}`;
const clip = (s: string, n = 48) => { const x = s.replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };

/** A book's state from what each of its datasets was when built and is now (null: not found), whatever their order.
 *  Changed wins, so the book is made again from the data still there; the datasets not found are named in `gone`. */
export function bookState(read: { set: string; was: string; now: string | null }[]): { state: UseState; gone: string[] } {
  const gone = [...new Set(read.filter(x => !x.now).map(x => x.set))];
  return { state: read.some(x => x.now && x.now !== x.was) ? 'changed' : gone.length ? 'broken' : 'fresh', gone };
}

/** Everything made from the project's data, with its state now. */
export async function compile(): Promise<Compiled> {
  const P = await import('../project/project'), L = await import('../project/live-text');
  const p = P.currentProject();
  if (!p) return { project: null, sets: [], uses: [] };
  const uses: Use[] = [];
  const valueCache = new Map<string, Promise<{ text?: string; src?: string } | null>>();
  const valueOf = (attr: string, ref: LiveRef) => { if (!valueCache.has(attr)) valueCache.set(attr, P.liveValueFor(ref)); return valueCache.get(attr)!; };

  for (const d of P.projectDocs()) for (const [i, pg] of drawings.allPages(d.id)) {
    /* Live Bricks on the page */
    for (const it of [...pg.texts, ...pg.pics]) {
      if (!it.live) continue;
      const st = await P.liveState(it), isText = 'text' in it;
      const now = st === 'changed' && isText ? (await P.liveNext(it.live))?.text : undefined;
      uses.push({ id: `item:${d.id}:${it.id}`, kind: 'item', label: it.live.chart ? t('Chart') : clip((it as { text: string }).text), where: `${d.name} · ${t('p. {n}', { n: i + 1 })}`, state: st === 'changed' ? 'changed' : st === 'fresh' ? 'fresh' : 'broken', sets: [setOf(it.live)], docId: d.id, page: i, ...(isText ? { was: (it as { text: string }).text } : {}), ...(now !== undefined ? { now } : {}) });
    }
    /* live values and charts in text */
    for (const f of pg.frames) for (const x of L.liveInHtml(f.html)) {
      const v = await valueOf(x.attr, x.ref), fp = x.chart ? await P.liveFingerprint(x.ref) : null;
      const state: UseState = !v ? 'broken' : L.textStale(x, v, fp) ? 'changed' : 'fresh';
      uses.push({ id: `${x.chart ? 'chart' : 'value'}:${d.id}:${i}:${f.id}:${x.i}`, kind: x.chart ? 'chart' : 'value', label: x.chart ? (x.ref.chart?.title || t('Chart')) : x.text, where: `${d.name} · ${t('p. {n}', { n: i + 1 })}`, state, sets: [setOf(x.ref)], docId: d.id, page: i,
        ...(!x.chart ? { was: x.text, ...(v?.text !== undefined ? { now: v.text } : {}) } : {}) });
    }
  }

  /* findings tied to data */
  const { findings } = await import('./library');
  for (const f of await findings()) for (const [k, dd] of (f.data ?? []).entries()) {
    const ref = L.readLiveAttr(dd.attr); if (!ref) continue;
    const fp = await P.liveFingerprint(ref);
    uses.push({ id: `claim:${f.id}:${k}`, kind: 'claim', label: clip(f.text, 80), where: P.liveWhere(ref), state: !fp ? 'broken' : fp === dd.fp ? 'fresh' : 'changed', sets: [setOf(ref)], finding: f.id });
  }

  /* books and their files */
  const { books } = await import('../publish/book');
  for (const b of await books()) {
    if (!b.built || !Object.keys(b.built.data).length) continue;
    const read: { set: string; was: string; now: string | null }[] = [];
    for (const [attr, fp] of Object.entries(b.built.data)) {
      const ref = L.readLiveAttr(attr); if (!ref) continue;
      read.push({ set: setOf(ref), was: fp, now: await P.liveFingerprint(ref) });
    }
    const sets = [...new Set(read.map(x => x.set))], { state, gone } = bookState(read), lost = gone.length ? { gone } : {};
    const at = new Date(b.built.at).toLocaleDateString(locale()), missing = gone.length && state === 'changed' ? ` · ${t('Some data not found')}` : '';
    uses.push({ id: `book:${b.id}`, kind: 'book', label: b.title, where: t('Built {date}', { date: at }) + missing, state, sets, book: b.id, ...lost });
    for (const [o, path] of Object.entries(b.built.files)) uses.push({ id: `file:${b.id}:${o}`, kind: 'file', label: path.split(/[\\/]/).pop() ?? path, where: b.title + missing, state, sets, book: b.id, file: path, ...lost });
  }

  /* one dataset a sheet of each workbook something reads */
  const sets: DataSet[] = [];
  for (const wb of p.books) for (const sh of wb.book) {
    const key = `${wb.id}|${sh.id ?? sh.name}`, mine = uses.filter(u => u.sets.includes(key) || u.sets.includes(`${wb.id}|${sh.name}`));
    if (!mine.length) continue;
    /* (a dataset a book could not find is shown as not found, though the book itself is made again from the rest) */
    const gone = (u: Use) => !!u.gone?.includes(key) || !!u.gone?.includes(`${wb.id}|${sh.name}`);
    sets.push({ key, name: `${wb.name} › ${sh.name}`, state: mine.some(u => u.state === 'changed' && !gone(u)) ? 'changed' : mine.some(u => u.state === 'broken' || gone(u)) ? 'broken' : 'fresh', uses: mine });
  }
  sets.sort((a, b) => (a.state === 'changed' ? 0 : 1) - (b.state === 'changed' ? 0 : 1) || a.name.localeCompare(b.name));
  return { project: p.name, sets, uses };
}

/** What Rebuild would do: items and text to update, books to make again. Claims are never changed. */
export const toRebuild = (c: Compiled) => ({
  items: c.uses.filter(u => u.state === 'changed' && (u.kind === 'item' || u.kind === 'value' || u.kind === 'chart')),
  books: [...new Set(c.uses.filter(u => u.state === 'changed' && u.kind === 'book').map(u => u.book!))],
  claims: c.uses.filter(u => u.state === 'changed' && u.kind === 'claim'),
});

/** Every live value and chart in text, in every project document, set to its data now. Returns the documents changed
 *  (one step each, for Undo everywhere) and how many items changed. `bookId`: only those showing that workbook; with
 *  `apply` false nothing changes and the count is of items that would; `keepEmpty`: a value whose cell is empty now
 *  keeps what it says. */
export async function updateText(o: { bookId?: string; apply?: boolean; keepEmpty?: boolean } = {}): Promise<{ n: number; steps: string[] }> {
  const P = await import('../project/project'), L = await import('../project/live-text');
  let n = 0;
  const steps: string[] = [];
  for (const d of P.projectDocs()) for (const [i, pg] of drawings.allPages(d.id)) {
    const per = new Map<string, Map<number, { text?: string; src?: string; fp?: string; attr?: string }>>();
    for (const f of pg.frames) for (const x of L.liveInHtml(f.html)) {
      if (o.bookId && x.ref.book !== o.bookId) continue;
      const fp = x.chart ? await P.liveFingerprint(x.ref) : null;
      /* a chart whose data has not changed is not drawn again */
      if (x.chart && x.fp && fp && x.fp === fp) continue;
      const v = await P.liveValueFor(x.ref); if (!v || !L.textStale(x, v, fp) || (o.keepEmpty && !x.chart && !v.text)) continue;
      const m = per.get(f.id) ?? new Map(); m.set(x.i, { ...v, attr: x.attr, ...(fp ? { fp } : {}) }); per.set(f.id, m);
    }
    if (!per.size) continue;
    /* counted first, so a page already up to date is not touched (no undo step, not marked unsaved) */
    const would = pg.frames.reduce((k, f) => k + (per.has(f.id) ? L.setLiveInHtml(f.html, per.get(f.id)!).n : 0), 0);
    if (!would) continue;
    if (o.apply === false) { n += would; continue; }
    drawings.change(d.id, i, q => { for (const f of q.frames) { const m = per.get(f.id); if (!m) continue; const r = L.setLiveInHtml(f.html, m); if (r.n) { f.html = r.html; n += r.n; } } });
    steps.push(d.id);
  }
  if (n && o.apply !== false) await P.recountLive();
  return { n, steps };
}

/** Rebuild: live items and text first (so the books are made from them), then the books whose data changed. */
export async function rebuild(onStep?: (s: string) => void): Promise<{ items: number; files: number; steps: string[]; failed: string[] }> {
  const P = await import('../project/project');
  const c = await compile(), plan = toRebuild(c);
  onStep?.(t('Updating values and charts…'));
  const pageItems = plan.items.some(u => u.kind === 'item') ? await P.refreshLive(undefined, true) : 0;
  const steps = P.lastLiveSteps();
  const text = await updateText();
  steps.push(...text.steps);
  const { books } = await import('../publish/book'), { makeBook } = await import('../publish/make');
  let files = 0;
  const failed: string[] = [];
  for (const b of (await books()).filter(x => plan.books.includes(x.id))) {
    onStep?.(t('Making {name} again…', { name: b.title }));
    try { files += (await makeBook(b, true)).made; } catch (e) { failed.push(`${b.title}: ${(e as Error).message}`); }
  }
  return { items: pageItems + text.n, files, steps, failed };
}

/** A finding read again against its data now: its fingerprints brought up to date, so it is no longer flagged. */
export async function claimChecked(findingId: string): Promise<void> {
  const [{ findings, saveFinding }, P, L] = await Promise.all([import('./library'), import('../project/project'), import('../project/live-text')]);
  const f = (await findings()).find(x => x.id === findingId); if (!f?.data) return;
  const data = await Promise.all(f.data.map(async d => { const ref = L.readLiveAttr(d.attr); const fp = ref ? await P.liveFingerprint(ref) : null; return fp ? { ...d, fp } : d; }));
  await saveFinding({ ...f, data });
}
