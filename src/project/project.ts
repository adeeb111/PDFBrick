// Projects (.brick): every open document, the project's workbooks and the Story in one file.
// Workbooks in a project feed Live Bricks: a chart or a cell placed on any page updates when the
// workbook changes. A PDF saved on its own keeps a still copy of each live item.
import { unzipSync, strToU8, strFromU8 } from 'fflate';
import { checkArchive, readManifest } from './manifest';
import { controller, state, refresh } from '../app/state';
import { toast, download, esc } from '../app/dom';
import { drawings } from '../draw/store';
import type { DPage, LiveRef } from '../draw/model';
import { bookToJson, bookFromJson, key, type Sheet } from '../office/sheet-io';

export interface Workbook { id: string; name: string; book: Sheet[] }
export interface Project {
  name: string; books: Workbook[]; savedAt?: number;
  /** A project opened from a file without a story: the story already in PDFBrick is not its own, and goes into its
   *  saves only once it is worked on while this project is open (from `openedAt`). */
  storyFrom?: number;
}

let project: Project | null = null;
export const currentProject = () => project;
const changed = () => document.dispatchEvent(new CustomEvent('pdfbrick-project'));

export function ensureProject(name: string): Project {
  project ??= { name: name.replace(/\.[^.]+$/, '') || 'Project', books: [] };
  changed();
  return project;
}
export function closeProject() {
  // its waiting update goes with it: the banner would offer values from workbooks that are no longer open
  project = null; pending = null; broken.clear(); liveBanner(); changed();
}

/** Adds or updates a workbook, then refreshes every live item that shows it. */
export async function keepWorkbook(wb: Workbook) {
  const p = ensureProject(wb.name);
  const at = p.books.findIndex(b => b.id === wb.id);
  if (at >= 0) p.books[at] = wb; else p.books.push(wb);
  changed();
  // the documents are not changed behind your back: what would change is counted, and the banner asks
  const n = await refreshLive(wb.id, false);
  pending = n ? { book: wb.name, n } : null;
  liveBanner();
  return n;
}

// ---------------------------------------------------------------- Live Bricks
const broken = new Set<string>();
async function liveValue(ref: LiveRef): Promise<{ text?: string; src?: string } | null> {
  const wb = project?.books.find(b => b.id === ref.book); if (!wb) return null;
  // a sheet that is gone (renamed or deleted) is a broken link: the item keeps its last value and is reported, never
  // filled from another sheet
  const sheet = findSheet(wb, ref);
  if (!sheet) { broken.add(`${wb.name} › ${ref.sheet}`); return null; }
  const { Calc, show, cellFmt } = await import('../office/formula');
  const calc = new Calc({ raw: (sn, r, c) => wb.book.find(b => b.name === sn)?.cells.get(key(r, c)) ?? '', sheets: () => wb.book.map(b => b.name), text: (sn, r, c) => wb.book.find(b => b.name === sn)?.styles.get(key(r, c))?.fmt === 'text' });
  const cell = (r: number, c: number) => (sheet.cells.has(key(r, c)) ? show(calc.value(sheet.name, r, c), cellFmt(sheet.cells.get(key(r, c)), sheet.styles.get(key(r, c))?.fmt), sheet.styles.get(key(r, c))?.cur) : '');
  if (!ref.chart) return { text: cell(ref.range.r, ref.range.c) };
  const { chartSvg, chartData, chartPng } = await import('../office/chart');
  const cells: string[][] = [];
  for (let r = ref.range.r; r <= ref.range.r2; r++) { const row: string[] = []; for (let c = ref.range.c; c <= ref.range.c2; c++) row.push(sheet.cells.has(key(r, c)) ? show(calc.value(sheet.name, r, c), cellFmt(sheet.cells.get(key(r, c)))) : ''); cells.push(row); }
  const num = (v: string) => (v.trim() !== '' && !isNaN(Number(v.replace(/[,$€£%\s]/g, ''))) ? Number(v.replace(/[,$€£%\s]/g, '')) : null);
  return { src: (await chartPng(chartSvg(ref.chart.type, chartData(cells, num), ref.chart.title, ref.chart.w, ref.chart.h))).src };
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
  for (const d of controller.list()) for (const [i, p] of drawings.allPages(d.id)) {
    for (const t of p.texts) if (t.live?.book === bookId) out.push({ docId: d.id, doc: d.name, page: i, what: t.live.chart ? 'Chart' : `Value ${t.text.slice(0, 24)}`, where: liveWhere(t.live) });
    for (const x of p.pics) if (x.live?.book === bookId) out.push({ docId: d.id, doc: d.name, page: i, what: x.live.chart ? `${x.live.chart.type} chart` : 'Picture', where: liveWhere(x.live) });
  }
  return out.sort((a, b) => a.doc.localeCompare(b.doc) || a.page - b.page);
}

/** Where a live item's value comes from, in words: "Budget › Data › B2:C7". */
export function liveWhere(ref: LiveRef): string {
  const wb = project?.books.find(b => b.id === ref.book), sheetName = wb?.book.find(s => ref.sheetId && s.id === ref.sheetId)?.name ?? ref.sheet;
  const col = (c: number) => { let s = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
  const a = `${col(ref.range.c)}${ref.range.r + 1}`, b = `${col(ref.range.c2)}${ref.range.r2 + 1}`;
  return `${wb?.name ?? 'a workbook not in the open project'} › ${sheetName} › ${a === b ? a : `${a}:${b}`}${ref.chart ? ` (${ref.chart.type} chart)` : ''}`;
}

// updates that wait for a yes: a workbook changed, and items showing it would change with it
let pending: { book: string; n: number } | null = null;
// (book is how the banner names where the newer values come from: one workbook, or a project's workbooks)
export const pendingLive = () => pending;
function liveBanner() {
  const slot = document.querySelector<HTMLElement>('.live-slot'); if (!slot) return;
  slot.innerHTML = pending ? `<div class="banner" role="status">${pending.n} live item${pending.n === 1 ? '' : 's'} in your documents ${pending.n === 1 ? 'has a newer value' : 'have newer values'} from ${esc(pending.book)}.
    <div class="spacer"></div><button class="secondary press" data-live="review">Review</button><button class="secondary press" data-live="later">Not now</button><button class="primary press" data-live="apply">Update all</button></div>` : '';
  slot.onclick = async e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-live]')?.dataset.live;
    if (a === 'apply') { const n = await refreshLive(); pending = null; liveBanner(); toast(`Updated ${n} live item${n === 1 ? '' : 's'}.`); }
    if (a === 'later') { pending = null; liveBanner(); }
    if (a === 'review') { const { showSources } = await import('../workspaces/inspect'); showSources(); }
  };
}

/** Updates live items in every open document (only those showing one workbook, when given). Returns how many changed;
 *  with apply false nothing changes and the count is of items that would. */
export async function refreshLive(bookId?: string, apply = true): Promise<number> {
  let n = 0;
  broken.clear();
  for (const d of controller.list()) for (const [i, p] of drawings.allPages(d.id)) {
    const items = [...p.pics, ...p.texts].filter(x => x.live && (!bookId || x.live.book === bookId));
    if (!items.length) continue;
    const vals = new Map<string, { text?: string; src?: string }>();
    for (const it of items) { const v = await liveValue(it.live!); if (v) vals.set(it.id, v); }
    if (!vals.size) continue;
    // what would change on this page, counted first: a page whose items already show their workbook's values is
    // left alone (no undo step, not marked unsaved)
    const p2 = drawings.page(d.id, i);
    let here = 0;
    for (const t of p2.texts) { const v = vals.get(t.id); if (v?.text !== undefined && t.text !== v.text) here++; }
    for (const pic of p2.pics) { const v = vals.get(pic.id); if (v?.src && pic.src !== v.src) here++; }
    if (!apply || !here) { n += apply ? 0 : here; continue; }
    drawings.change(d.id, i, (q: DPage) => {
      for (const t of q.texts) { const v = vals.get(t.id); if (v?.text !== undefined && t.text !== v.text) { t.text = v.text; n++; } }
      for (const pic of q.pics) { const v = vals.get(pic.id); if (v?.src && pic.src !== v.src) { pic.src = v.src; n++; } }
    });
  }
  if (n && apply) { refresh('doc'); if (!bookId) { pending = null; liveBanner(); } changed(); }
  if (broken.size) toast(`Some live items point to a sheet that is not there any more (${[...broken].slice(0, 3).join(', ')}). They keep their last value until the sheet is back or the item is linked again.`, 'bad');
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
    // a pack that stalls is stopped after two minutes, so Save never waits forever
    const stop = setTimeout(() => { w.terminate(); resolve({ error: 'packing the project took too long and was stopped' }); }, 120_000);
    w.onmessage = e => { clearTimeout(stop); w.terminate(); resolve(e.data); };
    w.onerror = ev => { clearTimeout(stop); ev.preventDefault(); w.terminate(); resolve(packProject(files)); };
    w.postMessage(files);
  });
}

/** The project packed as a .brick (zip), checked as it will be opened; null when there is nothing to save. */
async function buildBrick(): Promise<{ p: Project; name: string; zipped: Uint8Array; docs: number; books: number; story: boolean; files: Record<string, Uint8Array>; order: string[] } | null> {
  const docs = controller.list();
  if (!docs.length && !project?.books.length) { toast('Open or make something first; a project holds your open files.'); return null; }
  const p = ensureProject(project?.name ?? docs[0]?.name ?? 'Project');
  const { commitDrawings } = await import('../draw/commit');
  const files: Record<string, Uint8Array> = {};
  const manifest = { app: 'PDFBrick', kind: 'project', v: 1, name: p.name, saved: new Date().toISOString(), docs: [] as { file: string; name: string }[], books: [] as { id: string; name: string; file: string }[], story: '' };
  for (const [i, d] of docs.entries()) {
    if (drawings.isDirty(d.id)) await commitDrawings(d.id, 'editable', true);
    const file = `docs/${i + 1}.pdf`; files[file] = controller.current(d.id).bytes; manifest.docs.push({ file, name: d.name });
  }
  for (const b of p.books) { const file = `books/${b.id}.json`; files[file] = strToU8(JSON.stringify(bookToJson(b.book))); manifest.books.push({ id: b.id, name: b.name, file }); }
  const { loadStory, storyChangedAt } = await import('../story/model');
  // another project's story never comes along: a project opened without one takes the story only once it is
  // worked on while this project is open
  const story = p.storyFrom !== undefined && storyChangedAt < p.storyFrom ? null : await loadStory();
  if (story) { files['story.json'] = strToU8(JSON.stringify(story)); manifest.story = 'story.json'; }
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  // the project is checked as it will be opened (limits, contents list, every part there) before it is handed over:
  // a project that would not open again is never saved
  const { progress } = await import('../app/progress');
  const pg = progress(`Packing ${p.name}.brick…`, false);
  const packed = await pack(files).finally(() => pg.done());
  if ('error' in packed) { toast(`The project was not saved: ${packed.error}. Your open files are unchanged.`, 'bad'); return null; }
  return { p, name: p.name, zipped: packed.zipped, docs: manifest.docs.length, books: manifest.books.length, story: !!manifest.story, files, order: manifest.docs.map(d => d.file) };
}

function savedNote(b: { p: Project; docs: number; books: number; story: boolean }, what: string) {
  // the project file is a copy of the open files; their own unsaved changes stay unsaved (closing still asks), since a
  // project download is not the PDF itself being written, and a download can be cancelled. Only the project that was
  // saved is marked saved: if it was closed, or another opened, while it was being packed, nothing else is touched.
  if (project === b.p) b.p.savedAt = Date.now();
  refresh('chrome', 'status');
  const docs = controller.list(), unsaved = docs.filter(d => controller.get(d.id).savedRevisionId !== controller.current(d.id).id).length;
  toast(`${what}: ${b.docs} file${b.docs === 1 ? '' : 's'}, ${b.books} workbook${b.books === 1 ? '' : 's'}${b.story ? ' and the story' : ''}.${unsaved ? ` ${unsaved} open file${unsaved === 1 ? ' has' : 's have'} changes not saved to ${unsaved === 1 ? 'its' : 'their'} own PDF yet.` : ''}`);
}

export async function saveProject() {
  const b = await buildBrick(); if (!b) return;
  download(`${b.name}.brick`, b.zipped, 'application/zip');
  savedNote(b, 'Project saved');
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
  if (lines.length > 4) shown[3] = `${shown[3].slice(0, -1)}…`;
  c.width = Math.ceil(Math.max(...shown.map(l => g.measureText(l).width), 1)); c.height = shown.length * lineH * S;
  g.font = font; g.fillStyle = '#16181D'; g.textBaseline = 'top';
  shown.forEach((l, i) => g.fillText(l, 0, i * lineH * S + 2 * S));
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png'));
  return blob ? { png: new Uint8Array(await blob.arrayBuffer()), w: c.width / S, h: c.height / S } : null;
}

export async function saveProjectPdf() {
  const b = await buildBrick(); if (!b) return;
  const { progress } = await import('../app/progress');
  const pg = progress(`Putting ${b.name} into one PDF…`, false);
  try {
    const { projectPdf } = await import('./manifest');
    download(`${b.name}.pdf`, await projectPdf(b.name, b.zipped, b.order.map(f => b.files[f]), `${b.books} workbook${b.books === 1 ? '' : 's'}${b.story ? ' and a story' : ''}`, coverTitle), 'application/pdf');
  } catch (e) { toast(`The project PDF was not made: ${(e as Error).message}. Your open files are unchanged.`, 'bad'); return; }
  finally { pg.done(); }
  savedNote(b, 'Project saved inside a PDF');
}

export { carriesProject, projectInPdf } from './manifest';

export async function openProject(file: { name: string; bytes: Uint8Array }) {
  const no = (why: string) => toast(`${file.name} could not be opened: ${why}.`, 'bad');
  const bad = checkArchive(file.bytes);
  if (bad) { no(bad); return; }
  let z: Record<string, Uint8Array>;
  try { z = unzipSync(file.bytes, { filter: f => /^(manifest\.json|story\.json|docs\/\d+\.pdf|books\/[\w-]+\.json)$/.test(f.name) }); }
  catch { no('it is not a zip file'); return; }
  let raw: unknown;
  try { raw = JSON.parse(strFromU8(z['manifest.json'] ?? new Uint8Array())); } catch { no('it is not a PDFBrick project'); return; }
  const m = readManifest(raw);
  if (typeof m === 'string') { no(m); return; }
  // everything is read first; the open project is replaced only when the whole file has been read
  const books: Workbook[] = [], problems: string[] = [];
  for (const b of m.books) {
    const bytes = z[b.file];
    if (!bytes) { problems.push(`${b.name} (missing)`); continue; }
    try { books.push({ id: b.id, name: b.name, book: bookFromJson(JSON.parse(strFromU8(bytes))) }); }
    catch (e) { problems.push(`${b.name} (${e instanceof SyntaxError ? 'damaged' : (e as Error).message})`); }
  }
  // a document must at least be a PDF: the bytes start %PDF (a part renamed docs/1.pdf is not trusted on its name)
  const isPdf = (b: Uint8Array) => b.length > 8 && new TextDecoder('latin1').decode(b.subarray(0, 1024)).includes('%PDF-');
  // each document is read as a PDF now, before anything changes, so a damaged one is listed in the question below
  // rather than failing after the project has replaced the open one
  const { PDFDocument } = await import('pdf-lib');
  const docs: { name: string; bytes: Uint8Array }[] = [];
  for (const d of m.docs) {
    if (!z[d.file]) { problems.push(`${d.name} (missing)`); continue; }
    if (!isPdf(z[d.file])) { problems.push(`${d.name} (damaged)`); continue; }
    try { if (!(await PDFDocument.load(z[d.file], { ignoreEncryption: true, updateMetadata: false })).getPageCount()) throw new Error('no pages'); }
    catch { problems.push(`${d.name} (damaged)`); continue; }
    docs.push({ name: d.name, bytes: z[d.file] });
  }
  const S = await import('../story/model');
  let story: ReturnType<typeof S.cleanStory> | null = null;
  if (m.story) {
    if (!z['story.json']) problems.push('the story (missing)');
    else { try { story = S.cleanStory(JSON.parse(strFromU8(z['story.json']))); } catch { problems.push('the story (damaged)'); } }
  }
  const name = (m.name || file.name).replace(/\.brick$/i, '');
  // nothing has changed yet. A project with parts that could not be read is opened only if the person says so, and
  // then it says what was left out; an empty one is not opened at all
  if (!docs.length && !books.length && !story) { no(problems.length ? `none of its parts could be read (${problems.slice(0, 3).join(', ')})` : 'it is empty'); return; }
  if (problems.length && !confirm(`${file.name} is damaged. These parts cannot be read:\n\n${problems.slice(0, 8).join('\n')}${problems.length > 8 ? `\n…and ${problems.length - 8} more` : ''}\n\nOpen the rest of the project? Cancel leaves everything as it is now.`)) return;
  // committed: from here the project is replaced as a whole
  // a story in the project replaces the one already in PDFBrick only if the person says so; kept, the project opens
  // without its story (and does not take the kept one into its saves unless it is worked on)
  let takeStory = !!story;
  if (story) {
    const mine = await S.loadStory();
    // nothing to lose when there is no story yet, or only the blank one a new Story starts with
    const blank = !mine || (mine.scenes.length <= 1 && mine.scenes.every(sc => !sc.text && !sc.src));
    const differs = !blank && JSON.stringify(mine) !== JSON.stringify(story);
    if (differs && !confirm(`${file.name} has its own story, "${story.title}".\n\nOK replaces your current story ("${mine!.title}", ${mine!.scenes.length} scene${mine!.scenes.length === 1 ? '' : 's'}) with it.\nCancel keeps yours; the project opens without its story.`)) takeStory = false;
  }
  project = { name, books, storyFrom: takeStory ? undefined : Date.now() };
  if (takeStory) await S.keepStory(story!);
  const { openFiles } = await import('../app/actions');
  if (docs.length) await openFiles(docs);
  changed();
  // live items keep the values they were saved with; if the workbooks say otherwise, the banner asks
  const waiting = await refreshLive(undefined, false);
  pending = waiting ? { book: `the workbooks in ${name}`, n: waiting } : null;
  liveBanner();
  toast(`Opened project ${project.name}: ${docs.length} file${docs.length === 1 ? '' : 's'}, ${project.books.length} workbook${project.books.length === 1 ? '' : 's'}.`);
  // what could not be opened is said plainly, never skipped in silence
  if (problems.length) setTimeout(() => toast(`Not opened from the project: ${problems.slice(0, 5).join(', ')}${problems.length > 5 ? ` and ${problems.length - 5} more` : ''}.`, 'bad'), 500);
  state.workspace = 'home'; refresh('chrome', 'workspace', 'doc');
}
