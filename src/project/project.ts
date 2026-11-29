// Projects (.brick): every open document, the project's workbooks and the Story in one file.
// Workbooks in a project feed Live Bricks: a chart or a cell placed on any page updates when the
// workbook changes. A PDF saved on its own keeps a still copy of each live item.
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { checkArchive, readManifest } from './manifest';
import { controller, state, refresh } from '../app/state';
import { toast, download } from '../app/dom';
import { drawings } from '../draw/store';
import type { DPage, LiveRef } from '../draw/model';
import { bookToJson, bookFromJson, key, type Sheet } from '../office/sheet-io';

export interface Workbook { id: string; name: string; book: Sheet[] }
export interface Project { name: string; books: Workbook[]; savedAt?: number }

let project: Project | null = null;
export const currentProject = () => project;
const changed = () => document.dispatchEvent(new CustomEvent('pdfbrick-project'));

export function ensureProject(name: string): Project {
  project ??= { name: name.replace(/\.[^.]+$/, '') || 'Project', books: [] };
  changed();
  return project;
}
export function closeProject() { project = null; changed(); }

/** Adds or updates a workbook, then refreshes every live item that shows it. */
export async function keepWorkbook(wb: Workbook) {
  const p = ensureProject(wb.name);
  const at = p.books.findIndex(b => b.id === wb.id);
  if (at >= 0) p.books[at] = wb; else p.books.push(wb);
  changed();
  const n = await refreshLive(wb.id);
  return n;
}

// ---------------------------------------------------------------- Live Bricks
const broken = new Set<string>();
async function liveValue(ref: LiveRef): Promise<{ text?: string; src?: string } | null> {
  const wb = project?.books.find(b => b.id === ref.book); if (!wb) return null;
  // a sheet that is gone (renamed or deleted) is a broken link: the item keeps its last value and is reported, never
  // filled from another sheet
  const sheet = (ref.sheetId ? wb.book.find(s => s.id === ref.sheetId) : undefined) ?? wb.book.find(s => s.name === ref.sheet) ?? (ref.sheet ? undefined : wb.book[0]);
  if (!sheet) { broken.add(`${wb.name} › ${ref.sheet}`); return null; }
  const { Calc, show } = await import('../office/formula');
  const calc = new Calc({ raw: (sn, r, c) => wb.book.find(b => b.name === sn)?.cells.get(key(r, c)) ?? '', sheets: () => wb.book.map(b => b.name) });
  const cell = (r: number, c: number) => (sheet.cells.has(key(r, c)) ? show(calc.value(sheet.name, r, c), sheet.styles.get(key(r, c))?.fmt) : '');
  if (!ref.chart) return { text: cell(ref.range.r, ref.range.c) };
  const { chartSvg, chartData, chartPng } = await import('../office/chart');
  const cells: string[][] = [];
  for (let r = ref.range.r; r <= ref.range.r2; r++) { const row: string[] = []; for (let c = ref.range.c; c <= ref.range.c2; c++) row.push(sheet.cells.has(key(r, c)) ? show(calc.value(sheet.name, r, c)) : ''); cells.push(row); }
  const num = (v: string) => (v.trim() !== '' && !isNaN(Number(v.replace(/[,$€£%\s]/g, ''))) ? Number(v.replace(/[,$€£%\s]/g, '')) : null);
  return { src: (await chartPng(chartSvg(ref.chart.type, chartData(cells, num), ref.chart.title, ref.chart.w, ref.chart.h))).src };
}

/** Updates live items in every open document. Returns how many changed. */
export async function refreshLive(bookId?: string): Promise<number> {
  let n = 0;
  broken.clear();
  for (const d of controller.list()) for (const [i, p] of drawings.allPages(d.id)) {
    const items = [...p.pics, ...p.texts].filter(x => x.live && (!bookId || x.live.book === bookId));
    if (!items.length) continue;
    const vals = new Map<string, { text?: string; src?: string }>();
    for (const it of items) { const v = await liveValue(it.live!); if (v) vals.set(it.id, v); }
    if (!vals.size) continue;
    drawings.change(d.id, i, (q: DPage) => {
      for (const t of q.texts) { const v = vals.get(t.id); if (v?.text !== undefined && t.text !== v.text) { t.text = v.text; n++; } }
      for (const pic of q.pics) { const v = vals.get(pic.id); if (v?.src && pic.src !== v.src) { pic.src = v.src; n++; } }
    });
  }
  if (n) refresh('doc');
  if (broken.size) toast(`Some live items point to a sheet that is not there any more (${[...broken].slice(0, 3).join(', ')}). They keep their last value until the sheet is back or the item is linked again.`, 'bad');
  return n;
}

// ---------------------------------------------------------------- saving and opening .brick files

export async function saveProject() {
  const docs = controller.list();
  if (!docs.length && !project?.books.length) { toast('Open or make something first; a project holds your open files.'); return; }
  const p = ensureProject(project?.name ?? docs[0]?.name ?? 'Project');
  const { commitDrawings } = await import('../draw/commit');
  const files: Record<string, Uint8Array> = {};
  const manifest = { app: 'PDFBrick', kind: 'project', v: 1, name: p.name, saved: new Date().toISOString(), docs: [] as { file: string; name: string }[], books: [] as { id: string; name: string; file: string }[], story: '' };
  for (const [i, d] of docs.entries()) {
    if (drawings.isDirty(d.id)) await commitDrawings(d.id, 'editable', true);
    const file = `docs/${i + 1}.pdf`; files[file] = controller.current(d.id).bytes; manifest.docs.push({ file, name: d.name });
  }
  for (const b of p.books) { const file = `books/${b.id}.json`; files[file] = strToU8(JSON.stringify(bookToJson(b.book))); manifest.books.push({ id: b.id, name: b.name, file }); }
  const { loadStory } = await import('../story/model');
  const story = await loadStory();
  if (story) { files['story.json'] = strToU8(JSON.stringify(story)); manifest.story = 'story.json'; }
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  download(`${p.name}.brick`, zipSync(files, { level: 6 }), 'application/zip');
  // the project file is a copy of the open files; their own unsaved changes stay unsaved (closing still asks), since a
  // project download is not the PDF itself being written, and a download can be cancelled
  p.savedAt = Date.now();
  refresh('chrome', 'status');
  const unsaved = docs.filter(d => controller.get(d.id).savedRevisionId !== controller.current(d.id).id).length;
  toast(`Project saved: ${manifest.docs.length} file${manifest.docs.length === 1 ? '' : 's'}, ${manifest.books.length} workbook${manifest.books.length === 1 ? '' : 's'}${manifest.story ? ' and the story' : ''}.${unsaved ? ` ${unsaved === 1 ? 'One file has' : `${unsaved} files have`} changes that are in the project but not saved to the file itself.` : ''}`);
}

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
    catch { problems.push(`${b.name} (damaged)`); }
  }
  const docs = m.docs.filter(d => { if (z[d.file]) return true; problems.push(`${d.name} (missing)`); return false; }).map(d => ({ name: d.name, bytes: z[d.file] }));
  let story: unknown = null;
  if (m.story) { if (z['story.json']) { try { story = JSON.parse(strFromU8(z['story.json'])); } catch { problems.push('the story (damaged)'); } } else problems.push('the story (missing)'); }
  project = { name: (m.name || file.name).replace(/\.brick$/i, ''), books };
  if (story) { const s = await import('../story/model'); try { await s.keepStory(s.cleanStory(story)); } catch { problems.push('the story (damaged)'); } }
  const { openFiles } = await import('../app/actions');
  if (docs.length) await openFiles(docs);
  changed();
  await refreshLive();
  toast(`Opened project ${project.name}: ${docs.length} file${docs.length === 1 ? '' : 's'}, ${project.books.length} workbook${project.books.length === 1 ? '' : 's'}.`);
  // what could not be opened is said plainly, never skipped in silence
  if (problems.length) setTimeout(() => toast(`Not opened from the project: ${problems.slice(0, 5).join(', ')}${problems.length > 5 ? ` and ${problems.length - 5} more` : ''}.`, 'bad'), 500);
  state.workspace = 'home'; refresh('chrome', 'workspace', 'doc');
}
