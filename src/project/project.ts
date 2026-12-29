import { keepTyping } from '../app/typing';
import { plainPath } from '../core/paths';
import { nextTurn, olderSave } from '../core/save-turn';
import { fieldsText, liveInHtml, readFields } from './live-text';
import { ROLES, type Fields, type Kind } from '../viz/data';
import { ask } from '../app/form';
// Projects (.brick): every open document, the project's workbooks and the Story in one file.
// Workbooks in a project feed Live Bricks: a chart or a cell placed on any page updates when the
// workbook changes. A PDF saved on its own keeps a still copy of each live item.
import { strToU8, strFromU8 } from 'fflate';
import { checkArchive, readManifest, unzipParts, MAX_ENTRY } from './manifest';
import { controller, state, refresh, unsavedElsewhere } from '../app/state';
import { toast, download, esc } from '../app/dom';
import { drawings } from '../draw/store';
import type { DPage, LiveRef } from '../draw/model';
import { bookToJson, bookFromJson, key, type Sheet } from '../office/sheet-io';
import { t, tn } from '../i18n/i18n';

export interface Workbook { id: string; name: string; book: Sheet[] }
export interface Project {
  name: string; books: Workbook[]; savedAt?: number;
  /** A project opened from a file without a story: the story already in PDFBrick is not its own, and goes into its
   *  saves only once it is worked on while this project is open (from `openedAt`). */
  storyFrom?: number;
  /** When it was made or opened, and whether a workbook was kept in it since the last save. */
  openedAt?: number; dirty?: boolean;
  /** Counts the workbook changes, so a save marks saved only what it packed (not a change made while it packed). */
  gen?: number;
  /** Documents that were already open when the project was opened from a file: they are not its own, so they are not
   *  saved with it and their live items are not filled from its workbooks. Anything opened afterwards joins it. */
  outside?: Set<string>;
  /** The PDF it was opened from, when it came out of a PDF (Save project inside a PDF) rather than a .brick file. */
  inPdf?: string;
}

/** Everything the project status card (Inspect ▸ Sources) says, gathered in one place. */
export interface ProjectStatus {
  name: string; saved: number | null; unsaved: boolean; docs: number; outside: number; books: number;
  story: 'none' | 'own' | 'not-yet';
  inPdf: string | null;
}
export async function projectStatus(): Promise<ProjectStatus | null> {
  if (!project) return null;
  const S = await import('../story/model'), now = await S.currentStory();
  const story = !now || S.isBlankStory(now) ? 'none' : project.storyFrom !== undefined && S.storyChangedAt < project.storyFrom ? 'not-yet' : 'own';
  return { name: project.name, saved: project.savedAt ?? null, unsaved: await unsavedWork(), docs: projectDocs().length, outside: project.outside?.size ?? 0, books: project.books.length, story, inPdf: project.inPdf ?? null };
}

let project: Project | null = null;
export const currentProject = () => project;
/** The contents list of the project file open now (as opened or last saved), to know when that same file is opened again. */
let openedSig: string | null = null;
// workbook changes kept only in the project: closing or leaving PDFBrick asks about them as about unsaved files
unsavedElsewhere.add(() => (project?.dirty ? [t('{name} (project)', { name: project.name })] : []));
const changed = () => document.dispatchEvent(new CustomEvent('pdfbrick-project'));

export function ensureProject(name: string): Project {
  project ??= { name: name.replace(/\.[^.]+$/, '') || 'Project', books: [], openedAt: Date.now() };
  changed();
  return project;
}
/** The open documents that belong to the open project (all of them when none is open). */
export const projectDocs = () => controller.list().filter(d => !project?.outside?.has(d.id));

/** True when the open project has workbooks kept only in memory since it was last saved. (Its story is not at risk:
 *  the story is kept on this PC whatever happens to the project.) */
const unsavedWork = async () => !!project?.dirty;
/** Asks before the open project goes away with work not saved in a project file: on closing it, or on opening
 *  another project (`opening`, its name). Each is a whole sentence, so every language can say it its own way. */
async function mayLeave(opening?: string): Promise<boolean> {
  if (!(await unsavedWork())) return true;
  return await ask(opening === undefined
    ? t('{project} has workbook changes that are not saved in a project file yet.\n\nOK closes it anyway; those changes are lost from the project (open files stay open).\nCancel goes back, so you can save the project first.', { project: project!.name })
    : t('{project} has workbook changes that are not saved in a project file yet.\n\nOK opens {name} anyway; those changes are lost from the project (open files stay open).\nCancel goes back, so you can save the project first.', { project: project!.name, name: opening }));
}

export async function closeProject(ask = true) {
  if (ask && !(await mayLeave())) return false;
  // its waiting update goes with it: the banner would offer values from workbooks that are no longer open
  project = null; openedSig = null; pending = null; broken.clear(); liveBanner(); changed();
  return true;
}

// rows and columns inserted or removed in a workbook window since it was opened: applied to the live items that
// show it when it is kept, so they keep pointing at the same data
type Shift = { sheetId?: string; sheet: string; row: boolean; at: number; d: 1 | -1 };
const shifts = new Map<string, Shift[]>();
export const noteShift = (bookId: string, s: Shift) => { const l = shifts.get(bookId) ?? []; l.push(s); shifts.set(bookId, l); };
export const forgetShifts = (bookId: string) => shifts.delete(bookId);
/** A range moved by one insert or delete; null when everything it showed was deleted. */
export function shiftRange(g: LiveRef['range'], s: Shift): LiveRef['range'] | null {
  const lo = s.row ? g.r : g.c, hi = s.row ? g.r2 : g.c2;
  const nl = s.d > 0 ? (lo >= s.at ? lo + 1 : lo) : lo > s.at ? lo - 1 : lo, nh = s.d > 0 ? (hi >= s.at ? hi + 1 : hi) : hi >= s.at ? hi - 1 : hi;
  if (nh < nl) return null;
  return s.row ? { ...g, r: nl, r2: nh } : { ...g, c: nl, c2: nh };
}
/** A live value's or chart's link in text (book|sheet id|row|column[|last row|last column|…]) moved by the inserts and
 *  deletes; null when it is not this workbook's or did not move. What it showed deleted: its sheet id is marked gone-,
 *  which reads as a broken link (see readLiveAttr), never the cell that moved in. */
export function shiftLiveAttr(attr: string, bookId: string, list: Shift[]): string | null {
  const p = attr.split('|');
  if (p[0] !== bookId || p.length < 4 || p[1].startsWith('gone-')) return null;
  const nums = p.length >= 6 && /^\d+$/.test(p[4]) ? [p[2], p[3], p[4], p[5]] : [p[2], p[3], p[2], p[3]];
  if (!nums.every(n => /^\d+$/.test(n))) return null;
  const [r, c, r2, c2] = nums.map(Number);
  /* (a link in text names its sheet by id only) */
  const kind = p[6] as Kind | undefined, was = kind && p[9] && ROLES[kind] ? readFields(kind, p[9]) ?? undefined : undefined;
  const { range: g, fields } = shiftAll({ r, c, r2, c2 }, was, list.filter(s => s.sheetId && s.sheetId === p[1]));
  if (!g) { p[1] = `gone-${p[1]}`.slice(0, 60); return p.join('|'); }
  if (g.r === r && g.c === c && g.r2 === r2 && g.c2 === c2) return null;
  p[2] = String(g.r); p[3] = String(g.c);
  if (p.length >= 6) { p[4] = String(g.r2); p[5] = String(g.c2); }
  if (kind && fields) p[9] = fieldsText(kind, fields);
  return p.join('|');
}
/** A chart's fields, which count columns from its range's first one, after the same moves: a column put in before one of
 *  them moves it along; null when a column the chart draws was deleted (the link is broken, for the person to see, rather
 *  than drawn from its neighbour). */
export function shiftFields(f: Fields, g: LiveRef['range'], s: Shift): Fields | null {
  if (s.row || s.at > g.c2 || (s.d > 0 ? s.at <= g.c : s.at < g.c)) return f;
  const k = s.at - g.c, move = (n: number) => (n < 0 ? n : s.d > 0 ? (n >= k ? n + 1 : n) : n === k ? NaN : n > k ? n - 1 : n);
  const out: Fields = {};
  for (const [id, v] of Object.entries(f)) { const n = Array.isArray(v) ? v.map(move) : typeof v === 'number' ? move(v) : v; if (Array.isArray(n) ? n.some(Number.isNaN) : Number.isNaN(n)) return null; out[id] = n; }
  return out;
}
/** Where a range, and a chart's fields in it, are after the moves; a null range: what it showed is gone. */
function shiftAll(g0: LiveRef['range'], fields: Fields | undefined, list: Shift[]): { range: LiveRef['range'] | null; fields?: Fields } {
  let g: LiveRef['range'] | null = g0, f: Fields | null | undefined = fields;
  for (const s of list) {
    if (!g) break;
    if (f) { f = shiftFields(f, g, s); if (!f) return { range: null }; }
    g = shiftRange(g, s);
  }
  return { range: g, ...(f ? { fields: f } : {}) };
}
function applyShifts(bookId: string) {
  const list = shifts.get(bookId); shifts.delete(bookId);
  if (!list?.length) return;
  const mine = (l?: LiveRef) => l?.book === bookId;
  for (const d of projectDocs()) for (const [i, p] of drawings.allPages(d.id)) {
    /* live values and charts in text (Write, text boxes) move with their cells too */
    const inText = p.frames.some(f => f.html.includes(`data-live="${bookId}|`));
    if (inText) {
      const moved = new Map<string, string>();
      for (const f of p.frames) {
        if (!f.html.includes(`data-live="${bookId}|`)) continue;
        const tpl = document.createElement('template'); tpl.innerHTML = f.html;
        let n = 0;
        tpl.content.querySelectorAll<HTMLElement>('span[data-live], img[data-live]').forEach(el => {
          const to = shiftLiveAttr(el.getAttribute('data-live') ?? '', bookId, list);
          if (to) { el.setAttribute('data-live', to); n++; }
        });
        if (n) moved.set(f.id, tpl.innerHTML);
      }
      if (moved.size) drawings.change(d.id, i, (q: DPage) => { for (const f of q.frames) { const h = moved.get(f.id); if (h !== undefined) f.html = h; } });
    }
    if (![...p.texts, ...p.pics].some(x => mine(x.live))) continue;
    drawings.change(d.id, i, (q: DPage) => {
      for (const x of [...q.texts, ...q.pics]) {
        if (!mine(x.live)) continue;
        const l = x.live!, { range: g, fields } = shiftAll(l.range, l.chart?.fields, list.filter(s => (l.sheetId && s.sheetId ? l.sheetId === s.sheetId : l.sheet === s.sheet)));
        // what it showed was deleted: a broken link (it keeps its last value), never the cell that moved in
        x.live = { ...l, range: g ?? { r: -1, c: -1, r2: -1, c2: -1 }, ...(l.chart && fields ? { chart: { ...l.chart, fields } } : {}) };
      }
    });
  }
}

/** Adds or updates a workbook, then refreshes every live item that shows it. */
export async function keepWorkbook(wb: Workbook) {
  const p = ensureProject(wb.name);
  const at = p.books.findIndex(b => b.id === wb.id);
  if (at >= 0) p.books[at] = wb; else p.books.push(wb);
  p.dirty = true; p.gen = (p.gen ?? 0) + 1;
  applyShifts(wb.id);
  changed();
  // the documents are not changed behind your back: what would change is counted, and the banner asks. The banner
  // counts every waiting update, so keeping a second workbook does not hide the first one's
  const n = await waitingLive(wb.id);
  const all = await waitingLive();
  pending = all ? { book: all === n ? wb.name : t('the workbooks in {project}', { project: p.name }), n: all } : null;
  liveBanner();
  return n;
}

// ---------------------------------------------------------------- Live Bricks
const broken = new Set<string>();
// a live chart shows at most this many cells: a larger range (only a damaged or made-up file has one) is a broken link
export const MAX_LIVE_CELLS = 20_000;
const drawn = new Map<string, string>();
async function liveValue(ref: LiveRef): Promise<{ text?: string; src?: string } | null> {
  // one item that cannot be worked out (a chart that cannot be drawn) is reported, never stops the others
  try { return await liveValueOf(ref); } catch { broken.add(liveWhere(ref)); return null; }
}
/** The cells a live item reads, as the workbook shows them now (a chart's whole range; a value's one cell), or null when
 *  they cannot be read (no such workbook or sheet, a range too big). Charts are drawn from these; the Compiler keeps a
 *  fingerprint of them, so it knows what changed since a book was built or a claim was checked. */
async function readCells(ref: LiveRef, most = MAX_LIVE_CELLS): Promise<string[][] | null> {
  const wb = project?.books.find(b => b.id === ref.book); if (!wb) return null;
  if (ref.range.r < 0 || ref.range.c < 0) { broken.add(liveWhere(ref)); return null; }
  // a sheet that is gone (renamed or deleted) is a broken link: the item keeps its last value and is reported, never
  // filled from another sheet
  const sheet = findSheet(wb, ref);
  if (!sheet) { broken.add(`${wb.name} › ${ref.sheet}`); return null; }
  const [{ cellFmt, chartText, dataText }, { bookCalc, shownText }, { isViz }] = await Promise.all([import('../office/formula'), import('../office/book-calc'), import('../viz/data')]);
  /* a chart made in Sheets is drawn from the numbers, as Sheets draws it; Visualization Studio reads them with their $ and % */
  const text = ref.chart && !ref.chart.fields && !isViz(ref.chart.type) ? chartText : dataText;
  const calc = bookCalc(() => wb.book);
  const has = (r: number, c: number) => sheet.cells.has(key(r, c)) || calc.spilled(sheet.name, r, c);
  /* damaged stored bounds (not whole numbers, too many cells) are a broken link for one cell as for a range */
  const R = ref.range, size = (R.r2 - R.r + 1) * (R.c2 - R.c + 1);
  if (![R.r, R.r2, R.c, R.c2].every(Number.isInteger) || R.r < 0 || R.c < 0 || size <= 0 || size > most) { broken.add(liveWhere(ref)); return null; }
  if (!ref.chart && ref.range.r === ref.range.r2 && ref.range.c === ref.range.c2) { const { r, c } = ref.range; return [[has(r, c) ? shownText(calc, sheet, r, c) : '']]; }
  const cells: string[][] = [];
  for (let r = R.r; r <= R.r2; r++) { const row: string[] = []; for (let c = R.c; c <= R.c2; c++) row.push(has(r, c) ? text(calc.value(sheet.name, r, c), calc.fmtAt(sheet.name, r, c, cellFmt(sheet.cells.get(key(r, c)))), sheet.styles.get(key(r, c))?.cur) : ''); cells.push(row); }
  return cells;
}
async function liveValueOf(ref: LiveRef): Promise<{ text?: string; src?: string } | null> {
  const cells = await readCells(ref); if (!cells) return null;
  if (!ref.chart) return { text: cells[0][0] };
  const [{ chartSvg, chartData, chartPng }, { chartNum }] = await Promise.all([import('../office/chart'), import('../office/formula')]);
  const ch = ref.chart, V = await import('../viz/data');
  // the same chart drawn from the same values is drawn once (Sources checks every item; a redraw is slow)
  const svg = ch.fields || V.isViz(ch.type)
    ? (await (await import('../viz/render')).vizSvg(ch.type, cells, ch.fields ?? V.guessFields(ch.type, V.columns(cells)), ch.title, ch.w, ch.h, { ...ch.vopts, chart: ch.opts })).svg
    : chartSvg(ch.type as import('../office/chart').ChartType, chartData(cells, chartNum), ch.title, ch.w, ch.h, ch.opts);
  let src = drawn.get(svg);
  if (!src) { src = (await chartPng(svg)).src; drawn.set(svg, src); if (drawn.size > 40) drawn.delete(drawn.keys().next().value!); }
  return { src };
}
/** A live item's value now (a cell's text, a chart's picture); null when it cannot be worked out. */
export async function liveValueFor(ref: LiveRef): Promise<{ text?: string; src?: string } | null> {
  return project?.books.some(b => b.id === ref.book) ? liveValue(ref) : null;
}
/** A short fingerprint of the cells a live item reads now (null: they cannot be read). Two equal fingerprints mean the
 *  same values, so whatever was made from them is still right. */
/** The cells a place in a project workbook shows now (as readCells), for Visualization Studio to draw from. */
export async function liveCells(ref: LiveRef, most?: number): Promise<string[][] | null> {
  try { return project?.books.some(b => b.id === ref.book) ? await readCells({ ...ref, chart: undefined }, most) : null; } catch { return null; }
}
export async function liveFingerprint(ref: LiveRef): Promise<string | null> {
  let cells: string[][] | null;
  try { cells = await readCells(ref); } catch { return null; }
  return cells ? fingerprint(JSON.stringify(cells)) : null;
}
/** FNV-1a, 32 bits, as 8 hex digits: enough to tell "changed" from "the same" for one range. */
export function fingerprint(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The sheet a live item shows. An item made since sheets have lasting ids is found by its id only: a sheet deleted
 *  and another made with the same name is a different sheet, so the item reports a broken link rather than showing it.
 *  The name is used only for items from before ids, or for a workbook whose sheets have no ids yet. */
export function findSheet(wb: Workbook, ref: LiveRef) {
  if (ref.sheetId && wb.book.some(s => s.id)) return wb.book.find(s => s.id === ref.sheetId);
  return wb.book.find(s => s.name === ref.sheet) ?? (ref.sheet ? undefined : wb.book[0]);
}

/** A live item's state against its workbook now: the same, changed (an update waits), or broken (its sheet is gone). */
export type LiveState = 'fresh' | 'changed' | 'broken' | 'no-project';
/** What a live item would show after an update (its workbook's value now), or null when that cannot be worked out. */
export async function liveNext(ref: LiveRef): Promise<{ text?: string; src?: string } | null> {
  return project?.books.some(b => b.id === ref.book) ? liveValue(ref) : null;
}
export async function liveState(item: { live?: LiveRef; text?: string; src?: string }): Promise<LiveState> {
  if (!item.live) return 'fresh';
  if (!project?.books.some(b => b.id === item.live!.book)) return 'no-project';
  const v = await liveValue(item.live);
  if (!v) return 'broken';
  return (v.text !== undefined && v.text !== item.text) || (v.src !== undefined && v.src !== item.src) ? 'changed' : 'fresh';
}
/** Everything in the open documents that shows this workbook: the other way round from Sources (Brick Graph). */
export function usesOf(bookId: string): { docId: string; doc: string; page: number; what: string; where: string }[] {
  const out: { docId: string; doc: string; page: number; what: string; where: string }[] = [];
  for (const d of projectDocs()) for (const [i, p] of drawings.allPages(d.id)) {
    for (const tx of p.texts) if (tx.live?.book === bookId) out.push({ docId: d.id, doc: d.name, page: i, what: tx.live.chart ? t('Chart') : t('Value {text}', { text: tx.text.slice(0, 24) }), where: liveWhere(tx.live) });
    for (const x of p.pics) if (x.live?.book === bookId) out.push({ docId: d.id, doc: d.name, page: i, what: x.live.chart ? t('{type} chart', { type: x.live.chart.type }) : t('Picture'), where: liveWhere(x.live) });
  }
  /* and the live values and charts inside text (a Write document, a text box) */
  for (const d of projectDocs()) for (const [i, p] of drawings.allPages(d.id)) for (const f of p.frames) if (f.html.includes(`data-live="${bookId}|`))
    for (const x of liveInHtml(f.html)) if (x.ref.book === bookId) out.push({ docId: d.id, doc: d.name, page: i, what: x.chart ? t('Chart') : t('Value {text}', { text: x.text.slice(0, 24) }), where: liveWhere(x.ref) });
  return out.sort((a, b) => a.doc.localeCompare(b.doc) || a.page - b.page);
}

/** Where a live item's value comes from, in words: "Budget › Data › B2:C7". */
export function liveWhere(ref: LiveRef): string {
  const wb = project?.books.find(b => b.id === ref.book), sheetName = wb?.book.find(s => ref.sheetId && s.id === ref.sheetId)?.name ?? ref.sheet;
  const col = (c: number) => { let s = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
  if (ref.range.r < 0) return `${wb?.name ?? t('a workbook not in the open project')} › ${sheetName} › ${t('cells that were deleted')}`;
  const a = `${col(ref.range.c)}${ref.range.r + 1}`, b = `${col(ref.range.c2)}${ref.range.r2 + 1}`;
  return `${wb?.name ?? t('a workbook not in the open project')} › ${sheetName} › ${a === b ? a : `${a}:${b}`}${ref.chart ? ` ${t('({type} chart)', { type: ref.chart.type })}` : ''}`;
}

// updates that wait for a yes: a workbook changed, and items showing it would change with it
let pending: { book: string; n: number } | null = null;
/** How many live items would change with an update: the ones placed on pages and the ones inside text. */
async function waitingLive(bookId?: string): Promise<number> {
  const { updateText } = await import('../research/compile');
  return await refreshLive(bookId, false) + (await updateText({ bookId, apply: false, keepEmpty: true })).n;
}
/** The banner counts what is still waiting after some items were updated, and goes once nothing is. */
export async function recountLive() {
  if (!pending) return;
  const seen = [...broken], left = await waitingLive();
  broken.clear(); seen.forEach(x => broken.add(x));
  pending = left && pending ? { ...pending, n: left } : null; liveBanner();
}
// (book is how the banner names where the newer values come from: one workbook, or a project's workbooks)
export const pendingLive = () => pending;
function liveBanner() {
  const slot = document.querySelector<HTMLElement>('.live-slot'); if (!slot) return;
  slot.innerHTML = pending ? `<div class="banner" role="status">${esc(tn(pending.n, '{n} live item in your documents has a newer value from {book}.', '{n} live items in your documents have newer values from {book}.', { book: pending.book }))}
    <div class="spacer"></div><button class="secondary press" data-live="review">${esc(t('Review'))}</button><button class="secondary press" data-live="later">${esc(t('Not now'))}</button><button class="primary press" data-live="apply">${esc(t('Update all'))}</button></div>` : '';
  slot.onclick = async e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-live]')?.dataset.live;
    if (a === 'apply') {
      /* (the ones inside text as well; one whose source is empty now keeps what it says, as Fusion tells) */
      const items = await refreshLive(), steps = lastLiveSteps(), text = await (await import('../research/compile')).updateText({ keepEmpty: true }), n = items + text.n;
      pending = null; liveBanner(); if (text.n) { refresh('doc'); changed(); }
      (await import('../app/linked-undo')).linkedToast(tn(n, 'Updated {n} live item.', 'Updated {n} live items.'), [...steps, ...text.steps]);
    }
    if (a === 'later') { pending = null; liveBanner(); }
    /* (Sources lists the items placed on pages; values inside text are listed in Fusion) */
    if (a === 'review') { const I = await import('../workspaces/inspect'); if (await refreshLive(undefined, false) || !(await (await import('../app/fusion')).spanChanges()).length) I.showSources(); else I.showTab('fusion'); }
  };
}

/** Updates live items in every open document of the project (only those showing one workbook, when given; only the
 *  items in `only`, keyed `document:item`, when the person ticked some). Returns how many changed; with apply false
 *  nothing changes and the count is of items that would. */
/* the documents the last update changed (one entry a change), for Undo everywhere */
let liveSteps: string[] = [];
/** The documents the last update changed (for one Undo everywhere that also covers other changes made with it). */
export const lastLiveSteps = () => [...liveSteps];
/** Items of the last update left as they are, because their value had changed again since the person saw it. */
let liveStale = 0;
export const lastLiveStale = () => liveStale;
/** A live value as Sources shows it waiting, to know it again (liveNext's answer). */
export const liveSig = (v?: { text?: string; src?: string } | null) => JSON.stringify(v ?? null);
export async function refreshLive(bookId?: string, apply = true, only?: ReadonlySet<string> | ReadonlyMap<string, string>): Promise<number> {
  if (apply) { liveSteps = []; liveStale = 0; }
  let n = 0;
  broken.clear();
  for (const d of projectDocs()) for (const [i, p] of drawings.allPages(d.id)) {
    const items = [...p.pics, ...p.texts].filter(x => x.live && (!bookId || x.live.book === bookId) && (!only || only.has(`${d.id}:${x.id}`)));
    if (!items.length) continue;
    const vals = new Map<string, { text?: string; src?: string }>();
    for (const it of items) { const v = await liveValue(it.live!); if (!v) continue; if (only instanceof Map && only.get(`${d.id}:${it.id}`) !== liveSig(v)) { liveStale++; continue; } vals.set(it.id, v); }
    if (!vals.size) continue;
    // what would change on this page, counted first: a page whose items already show their workbook's values is
    // left alone (no undo step, not marked unsaved)
    const p2 = drawings.page(d.id, i);
    let here = 0;
    for (const t of p2.texts) { const v = vals.get(t.id); if (v?.text !== undefined && t.text !== v.text) here++; }
    for (const pic of p2.pics) { const v = vals.get(pic.id); if (v?.src && pic.src !== v.src) here++; }
    if (!apply || !here) { n += apply ? 0 : here; continue; }
    liveSteps.push(d.id);
    drawings.change(d.id, i, (q: DPage) => {
      for (const t of q.texts) { const v = vals.get(t.id); if (v?.text !== undefined && t.text !== v.text) { t.text = v.text; n++; } }
      for (const pic of q.pics) { const v = vals.get(pic.id); if (v?.src && pic.src !== v.src) { pic.src = v.src; n++; } }
    });
  }
  if (n && apply) {
    refresh('doc');
    await recountLive();
    changed();
  }
  // said when items are updated; counting what would change (a workbook kept, a project opened) stays quiet, and
  // Sources shows the broken ones
  if (broken.size && apply) toast(t('Some live items point to a sheet that is not there any more ({list}). They keep their last value until the sheet is back or the item is linked again.', { list: [...broken].slice(0, 3).join(', ') }), 'bad');
  return n;
}

// ---------------------------------------------------------------- saving and opening .brick files

/** Packing runs in a worker (the parts are copied to it: the open documents keep their own bytes); in place where
 *  there are no workers (the tests). */
async function pack(files: Record<string, Uint8Array>): Promise<{ zipped: Uint8Array } | { error: string }> {
  const { packProject } = await import('./manifest');
  if (typeof Worker === 'undefined') return packProject(files);
  let w: Worker;
  try { w = new Worker(new URL('./pack.worker.ts', import.meta.url), { type: 'module' }); } catch { return packProject(files); }
  return new Promise(resolve => {
    // a pack that stalls is stopped after five minutes (a slow PC with a large project), so Save never waits forever
    const stop = setTimeout(() => { w.terminate(); resolve({ error: t('packing the project took too long and was stopped') }); }, 300_000);
    w.onmessage = e => { clearTimeout(stop); w.terminate(); resolve(e.data); };
    /* (a worker that failed: packed here instead, so the save is not lost. The window waits for it, which is kept to
       projects small enough to pack in a moment; a large one is said, and Save can be tried again) */
    w.onerror = ev => {
      clearTimeout(stop); ev.preventDefault(); w.terminate();
      const size = Object.values(files).reduce((n, b) => n + b.length, 0);
      resolve(size <= 64 * 1024 * 1024 ? packProject(files) : { error: t('packing the project stopped unexpectedly. Save again to try once more.') });
    };
    w.postMessage(files);
  });
}

/** Two saves at once take turns putting the drawings into the files (the second was refused with "not saved"); only
 *  this step waits, so a save that packs slowly never holds up a newer one. */
let placing: Promise<unknown> = Promise.resolve();
const placeDrawings = (docId: string): Promise<boolean> => {
  const next = placing.then(async () => { keepTyping(); return !drawings.isDirty(docId) || !!(await (await import('../draw/commit')).commitDrawings(docId, 'editable', true)); });
  placing = next.catch(() => undefined);
  return next;
};
/** The project packed as a .brick (zip), checked as it will be opened; null when there is nothing to save. */
async function buildBrick(): Promise<{ p: Project; gen: number; turn: string; name: string; zipped: Uint8Array; docs: number; books: number; story: boolean; files: Record<string, Uint8Array>; order: string[] } | null> {
  const docs = projectDocs();
  const S = await import('../story/model');
  // the story as it is on screen now (an edit made a moment ago included)
  const now = await S.currentStory();
  const hasStory = !!now && !S.isBlankStory(now) && !(project?.storyFrom !== undefined && S.storyChangedAt < project.storyFrom);
  if (!docs.length && !project?.books.length && !hasStory) { toast(t('Open or make something first; a project holds your open files, workbooks and story.')); return null; }
  const p = ensureProject(project?.name ?? docs[0]?.name ?? 'Project');
  const gen = p.gen ?? 0, turn = nextTurn();
  const files: Record<string, Uint8Array> = {};
  const manifest = { app: 'PDFBrick', kind: 'project', v: 1, name: p.name, saved: new Date().toISOString(), docs: [] as { file: string; name: string }[], books: [] as { id: string; name: string; file: string }[], story: '' };
  const { plainAllowed } = await import('../app/going-out'), shut = docs.find(d => !plainAllowed(d.id));
  if (shut) { toast(t('The project was not saved: {name} is protected, and a project would hold it without its protection. Close it first. Your open files are unchanged.', { name: shut.name }), 'bad'); return null; }
  for (const [i, d] of docs.entries()) {
    // a project that left out drawings would look saved while missing work, so it is not saved at all
    if (!(await placeDrawings(d.id))) { toast(t('The project was not saved: the drawings in {name} could not be put into it. Your open files are unchanged.', { name: d.name }), 'bad'); return null; }
    const file = `docs/${i + 1}.pdf`; files[file] = controller.current(d.id).bytes; manifest.docs.push({ file, name: d.name });
    // said before packing, with the file and the limit (a project file holds parts of up to 256 MB)
    if (files[file].byteLength > MAX_ENTRY) { toast(t('The project was not saved: {name} is larger than 256 MB, the most a project can hold for one file. Your open files are unchanged.', { name: d.name }), 'bad'); return null; }
  }
  for (const b of p.books) { const file = `books/${b.id}.json`; files[file] = strToU8(JSON.stringify(bookToJson(b.book))); manifest.books.push({ id: b.id, name: b.name, file }); }
  // another project's story never comes along: a project opened without one takes the story only once it is
  // worked on while this project is open
  const story = p.storyFrom !== undefined && S.storyChangedAt < p.storyFrom ? null : now;
  if (story) { files['story.json'] = strToU8(JSON.stringify(story)); manifest.story = 'story.json'; }
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  // the project is checked as it will be opened (limits, contents list, every part there) before it is handed over:
  // a project that would not open again is never saved
  const { progress } = await import('../app/progress');
  const pg = progress(t('Packing {name}…', { name: `${p.name}.brick` }), false);
  const packed = await pack(files).finally(() => pg.done());
  if ('error' in packed) { toast(t('The project was not saved: {why}. Your open files are unchanged.', { why: packed.error }), 'bad'); return null; }
  return { p, gen, turn, name: p.name, zipped: packed.zipped, docs: manifest.docs.length, books: manifest.books.length, story: !!manifest.story, files, order: manifest.docs.map(d => d.file) };
}

/** The desktop app writes the project file itself (a save dialog), so it counts as saved only once it is on disk; in a
 *  browser the file is handed to the download, as a PDF is. False when nothing was written (cancelled or failed). */
async function writeOut(name: string, bytes: Uint8Array, kind: 'brick' | 'pdf', turn: string, /** a newer save of this project was made */ passed: () => boolean = () => false): Promise<string | true | false> {
  const { isTauri, saveAsPath, fromDesktop } = await import('../app/native');
  if (!isTauri()) { download(name, bytes, kind === 'brick' ? 'application/zip' : 'application/pdf'); return true; }
  try { return (await saveAsPath(name, bytes, undefined, kind, undefined, turn)) ?? false; }
  catch (e) {
    /* (the newer one is in the file, with all this one had: nothing is lost, and nothing to say) */
    if (olderSave(e) && passed()) return false;
    toast(t('The project was not saved: {why} Your open files are unchanged.', { why: fromDesktop(e) }), 'bad'); return false;
  }
}

async function savedNote(b: { p: Project; gen: number; docs: number; books: number; story: boolean; files: Record<string, Uint8Array> }, what: string) {
  // the project file is a copy of the open files; their own unsaved changes stay unsaved (closing still asks), since a
  // project download is not the PDF itself being written, and a download can be cancelled. Only the project that was
  // saved is marked saved: if it was closed, or another opened, while it was being packed, nothing else is touched.
  if (project === b.p) { b.p.savedAt = Date.now(); if ((b.p.gen ?? 0) === b.gen) b.p.dirty = false; openedSig = strFromU8(b.files['manifest.json']); }
  refresh('chrome', 'status');
  const docs = projectDocs(), unsaved = docs.filter(d => controller.get(d.id).savedRevisionId !== controller.current(d.id).id).length;
  const files = tn(b.docs, '{n} file', '{n} files'), books = tn(b.books, '{n} workbook', '{n} workbooks');
  const said = b.story ? t('{what}: {files}, {books} and the story.', { what, files, books }) : t('{what}: {files}, {books}.', { what, files, books });
  /* a Word or PowerPoint file is in the project as a PDF that can still be edited here: the file itself is another thing */
  const { originOf } = await import('../office/origin'), office = docs.filter(d => originOf(d.id)).length;
  const asPdf = office ? ` ${tn(office, '{n} Word or PowerPoint file is in the project as a PDF you can edit here. Save the file itself too.', '{n} Word and PowerPoint files are in the project as PDFs you can edit here. Save the files themselves too.')}` : '';
  toast(unsaved ? `${said}${asPdf} ${tn(unsaved, '{n} open file has changes not saved to its own PDF yet.', '{n} open files have changes not saved to their own PDF yet.')}` : said + asPdf);
}

/** The newest state of the project written so far. Saves can overlap (a large project, a slow disk): an older one still
 *  being packed when a newer one is written is dropped, and one already on its way to the same file is refused by the app
 *  as it would take the newer one's place (core/save-turn.ts, files.rs not_older). */
let newest: { p: Project; order: number } | null = null, made: { p: Project; order: number } | null = null, saves = 0;
export async function saveProject() {
  const order = ++saves, b = await buildBrick(); if (!b) return;
  const passed = () => newest?.p === b.p && newest.order > order;
  if (passed()) return;
  if (made?.p !== b.p || made.order < order) made = { p: b.p, order };
  const at = await writeOut(`${b.name}.brick`, b.zipped, 'brick', b.turn, () => made?.p === b.p && made.order > order);
  if (!at) return;
  if (!passed()) newest = { p: b.p, order };
  await savedNote(b, at === true ? t('Project saved') : t('Project saved to {path}', { path: plainPath(at) }));
}

/** The cover title as a picture drawn with this computer's fonts (any script, emoji), wrapped to the page width. */
async function coverTitle(title: string, maxWidth: number): Promise<{ png: Uint8Array; w: number; h: number } | null> {
  if (typeof document === 'undefined') return null;
  const S = 3, size = 18, lineH = 24, c = document.createElement('canvas'), g = c.getContext('2d');
  if (!g) return null;
  const font = `600 ${size * S}px "Noto Sans", "Segoe UI", system-ui, "Microsoft YaHei", "Segoe UI Emoji", sans-serif`;
  await document.fonts?.load(font, title).catch(() => undefined);
  g.font = font;
  const max = maxWidth * S, lines: string[] = [];
  let cur = '';
  // wrapped by what the screen measures; a run without spaces (Chinese, Japanese) breaks between characters
  for (const ch of [...title]) {
    const next = cur + ch;
    if (g.measureText(next).width <= max || !cur) { cur = next; continue; }
    const sp = cur.lastIndexOf(' ');
    if (sp > 0 && ch !== ' ') { lines.push(cur.slice(0, sp)); cur = cur.slice(sp + 1) + ch; } else { lines.push(cur.trimEnd()); cur = ch.trimStart(); }
  }
  if (cur) lines.push(cur);
  const shown = lines.slice(0, 4);
  // a longer title ends in … on the fourth line, which is shortened until the … fits (never just a lone …)
  if (lines.length > 4) { let l = `${shown[3]} ${lines[4]}`; while (l.length > 1 && g.measureText(`${l}…`).width > max) l = [...l].slice(0, -1).join(''); shown[3] = `${l.trimEnd()}…`; }
  c.width = Math.ceil(Math.max(...shown.map(l => g.measureText(l).width), 1)); c.height = shown.length * lineH * S;
  g.font = font; g.fillStyle = '#16181D'; g.textBaseline = 'top';
  shown.forEach((l, i) => g.fillText(l, 0, i * lineH * S + 2 * S));
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png'));
  return blob ? { png: new Uint8Array(await blob.arrayBuffer()), w: c.width / S, h: c.height / S } : null;
}

export async function saveProjectPdf() {
  const b = await buildBrick(); if (!b) return;
  const { progress } = await import('../app/progress');
  const pg = progress(t('Putting {name} into one PDF…', { name: b.name }), false);
  let made: Uint8Array;
  try {
    const { projectPdf } = await import('./manifest');
    made = await projectPdf(b.name, b.zipped, b.order.map(f => b.files[f]), `${b.books} workbook${b.books === 1 ? '' : 's'}${b.story ? ' and a story' : ''}`, coverTitle, b.order);
  } catch (e) { toast(t('The project PDF was not made: {why}. Your open files are unchanged.', { why: (e as Error).message }), 'bad'); return; }
  finally { pg.done(); }
  const at = await writeOut(`${b.name}.pdf`, made, 'pdf', b.turn);
  if (typeof at === 'string') (await import('../secure/redact-hold')).copiedTo(at);
  if (at) await savedNote(b, at === true ? t('Project saved inside a PDF') : t('Project saved inside a PDF at {path}', { path: plainPath(at) }));
}

export { carriesProject, projectInPdf } from './manifest';

/** Whether a project's part is a workbook as they are written: one sheet or more, each with its list of cells. Anything
 *  else is damaged, and is never opened as an empty one that a save would put over the data. */
const isBook = (raw: unknown): raw is unknown[] => Array.isArray(raw) && raw.length > 0 && raw.every(s => !!s && typeof s === 'object' && typeof (s as { name?: unknown }).name === 'string'
  && Array.isArray((s as { cells?: unknown }).cells) && (s as { cells: unknown[] }).cells.every(c => Array.isArray(c) && typeof c[0] === 'string' && typeof c[1] === 'string'));

export async function openProject(file: { name: string; bytes: Uint8Array }, from?: { inPdf: string }, failed?: () => void) {
  const no = (why: string) => { failed?.(); toast(t('{name} could not be opened: {why}.', { name: file.name, why }), 'bad'); };
  const bad = checkArchive(file.bytes);
  if (bad) { no(bad); return; }
  // each part is unpacked on its own and checked against the check value it was saved with: one damaged part is listed
  // in the question below, and the rest of the project still opens
  let z: Record<string, Uint8Array>, damaged: Set<string>;
  try { ({ parts: z, damaged } = unzipParts(file.bytes, /^(manifest\.json|story\.json|docs\/\d+\.pdf|books\/[\w-]+\.json)$/)); }
  catch { no(t('it is not a zip file')); return; }
  if (damaged.has('manifest.json')) { no(t('its contents list is damaged')); return; }
  let raw: unknown;
  try { raw = JSON.parse(strFromU8(z['manifest.json'] ?? new Uint8Array())); } catch { no(t('it is not a PDFBrick project')); return; }
  const m = readManifest(raw);
  if (typeof m === 'string') { no(m); return; }
  const sig = strFromU8(z['manifest.json']);
  /** A part named with why it is not there: damaged (its check value is wrong) or missing. */
  const lost = (name: string, f: string) => (damaged.has(f) ? t('{name} (damaged)', { name }) : t('{name} (missing)', { name }));
  // everything is read first; the open project is replaced only when the whole file has been read
  const books: Workbook[] = [], problems: string[] = [];
  for (const b of m.books) {
    const bytes = z[b.file];
    if (!bytes) { problems.push(lost(b.name, b.file)); continue; }
    // a part that is JSON but not a workbook (not a list of sheets) is damaged, never opened as an empty workbook
    try { const raw = JSON.parse(strFromU8(bytes)); if (!isBook(raw)) throw new SyntaxError('not a workbook'); books.push({ id: b.id, name: b.name, book: bookFromJson(raw) }); }
    catch (e) { problems.push(e instanceof SyntaxError ? t('{name} (damaged)', { name: b.name }) : t('{name} ({why})', { name: b.name, why: (e as Error).message })); }
  }
  // a document must at least be a PDF: the bytes start %PDF (a part renamed docs/1.pdf is not trusted on its name)
  const isPdf = (b: Uint8Array) => b.length > 8 && new TextDecoder('latin1').decode(b.subarray(0, 1024)).includes('%PDF-');
  // each document is read as a PDF now, before anything changes, so a damaged one is listed in the question below
  // rather than failing after the project has replaced the open one
  const { PDFDocument } = await import('pdf-lib');
  const docs: { name: string; bytes: Uint8Array }[] = [];
  for (const d of m.docs) {
    if (!z[d.file]) { problems.push(lost(d.name, d.file)); continue; }
    if (!isPdf(z[d.file])) { problems.push(t('{name} (damaged)', { name: d.name })); continue; }
    try { if (!(await PDFDocument.load(z[d.file], { ignoreEncryption: true, updateMetadata: false })).getPageCount()) throw new Error('no pages'); }
    catch { problems.push(t('{name} (damaged)', { name: d.name })); continue; }
    docs.push({ name: /\.pdf$/i.test(d.name) ? d.name : `${d.name.replace(/\.(docx|docm|pptx|md|markdown)$/i, '')}.pdf`, bytes: z[d.file] });
  }
  const S = await import('../story/model');
  let story: ReturnType<typeof S.cleanStory> | null = null;
  if (m.story) {
    if (!z['story.json']) problems.push(damaged.has('story.json') ? t('the story (damaged)') : t('the story (missing)'));
    else {
      // a story is an object with a list of scenes; anything else is damaged, never opened as a blank story
      try { const raw = JSON.parse(strFromU8(z['story.json'])); if (!raw || typeof raw !== 'object' || !Array.isArray(raw.scenes)) throw new Error(); story = S.cleanStory(raw);
        if (raw.scenes.length > S.MAX_SCENES) problems.push(t('the story\'s scenes after the first {n}', { n: S.MAX_SCENES }));
        // a scene left out on reading (a picture that is not JPEG or PNG) is listed, never dropped in silence
        const lost = Math.min(raw.scenes.length, S.MAX_SCENES) - story.scenes.length;
        if (lost > 0) problems.push(tn(lost, '{n} story picture that could not be read', '{n} story pictures that could not be read')); }
      catch { problems.push(t('the story (damaged)')); }
    }
  }
  const name = (m.name || file.name).replace(/\.brick$/i, '');
  // nothing has changed yet. A project with parts that could not be read is opened only if the person says so, and
  // then it says what was left out; an empty one is not opened at all
  if (!docs.length && !books.length && !story) { no(problems.length ? t('none of its parts could be read ({parts})', { parts: problems.slice(0, 3).join(', ') }) : t('it is empty')); return; }
  // the same project file opened again while it is open would open a second copy of every document
  if (project && openedSig === sig && projectDocs().length && !await ask(t('{name} is already open.\n\nOK opens a second copy of its files. Cancel keeps the project as it is.', { name: file.name }))) return;
  const partList = problems.slice(0, 8).join('\n') + (problems.length > 8 ? `\n${t('…and {n} more', { n: problems.length - 8 })}` : '');
  if (problems.length && !await ask(t('{name} is damaged. These parts cannot be read:\n\n{parts}\n\nOpen the rest of the project? Cancel leaves everything as it is now.', { name: file.name, parts: partList }))) return;
  // committed: from here the project is replaced as a whole
  // a story in the project replaces the one already in PDFBrick only if the person says so; kept, the project opens
  // without its story (and does not take the kept one into its saves unless it is worked on)
  // the project open now goes: asked first when it has work only in memory
  if (project && !(await mayLeave(name))) return;
  let takeStory = !!story;
  if (story) {
    // the story on screen if the editor is open, otherwise the kept one
    const mine = await S.currentStory();
    // nothing to lose when there is no story yet, or only the blank one a new Story starts with (a renamed story or a
    // heading typed in is the person's own)
    const blank = S.isBlankStory(mine);
    const differs = !blank && JSON.stringify(mine) !== JSON.stringify(story);
    if (differs && !await ask(tn(mine!.scenes.length, '{name} has its own story, "{story}".\n\nOK replaces your current story ("{mine}", {n} scene) with it.\nCancel keeps yours; the project opens without its story.', '{name} has its own story, "{story}".\n\nOK replaces your current story ("{mine}", {n} scenes) with it.\nCancel keeps yours; the project opens without its story.', { name: file.name, story: story.title, mine: mine!.title }))) takeStory = false;
  }
  // the files open now stay open but are not this project's: not saved with it, not filled from its workbooks
  const before = new Set(controller.list().map(d => d.id));
  project = { name, books, storyFrom: takeStory ? undefined : Date.now(), openedAt: Date.now(), outside: before, ...(from ? { inPdf: from.inPdf } : {}) };
  openedSig = sig;
  if (takeStory) await S.replaceStory(story!);
  const { openFiles } = await import('../app/actions');
  if (docs.length) await openFiles(docs, true);
  changed();
  // live items keep the values they were saved with; if the workbooks say otherwise, the banner asks
  const waiting = await waitingLive();
  pending = waiting ? { book: t('the workbooks in {project}', { project: name }), n: waiting } : null;
  liveBanner();
  const opened = t('Opened project {name}: {files}, {books}.', { name: project.name, files: tn(docs.length, '{n} file', '{n} files'), books: tn(project.books.length, '{n} workbook', '{n} workbooks') });
  toast(before.size ? `${opened} ${tn(before.size, 'The {n} file already open stays open but is not part of it.', 'The {n} files already open stay open but are not part of it.')}` : opened);
  // what could not be opened is said plainly, never skipped in silence
  if (problems.length) setTimeout(() => toast(problems.length > 5 ? t('Not opened from the project: {parts} and {more} more.', { parts: problems.slice(0, 5).join(', '), more: problems.length - 5 }) : t('Not opened from the project: {parts}.', { parts: problems.slice(0, 5).join(', ') }), 'bad'), 500);
  state.workspace = 'home'; refresh('chrome', 'workspace', 'doc');
}
