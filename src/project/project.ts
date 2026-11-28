// Projects (.brick): every open document, the project's workbooks and the Story in one file.
// Workbooks in a project feed Live Bricks: a chart or a cell placed on any page updates when the
// workbook changes. A PDF saved on its own keeps a still copy of each live item.
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { controller, state, refresh } from '../app/state';
import { toast, download } from '../app/dom';
import { drawings } from '../draw/store';
import type { DPage, LiveRef } from '../draw/model';
import { bookToJson, bookFromJson, key, type Sheet } from '../office/sheet-io';

export interface Workbook { id: string; name: string; book: Sheet[] }
export interface Project { name: string; books: Workbook[] }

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
async function liveValue(ref: LiveRef): Promise<{ text?: string; src?: string } | null> {
  const wb = project?.books.find(b => b.id === ref.book); if (!wb) return null;
  const sheet = wb.book.find(s => s.name === ref.sheet) ?? wb.book[0]; if (!sheet) return null;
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
  return n;
}

// ---------------------------------------------------------------- saving and opening .brick files
const MAX_ENTRY = 256 * 1024 * 1024;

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
  for (const d of docs) controller.get(d.id).savedRevisionId = controller.current(d.id).id;
  refresh('chrome', 'status');
  toast(`Project saved: ${manifest.docs.length} file${manifest.docs.length === 1 ? '' : 's'}, ${manifest.books.length} workbook${manifest.books.length === 1 ? '' : 's'}${manifest.story ? ' and the story' : ''}.`);
}

export async function openProject(file: { name: string; bytes: Uint8Array }) {
  let z: Record<string, Uint8Array>;
  try { z = unzipSync(file.bytes, { filter: f => f.originalSize <= MAX_ENTRY && /^(manifest\.json|story\.json|docs\/\d+\.pdf|books\/[\w-]+\.json)$/.test(f.name) }); }
  catch { toast(`${file.name} is not a PDFBrick project.`, 'bad'); return; }
  let m: { kind?: string; name?: string; docs?: { file: string; name: string }[]; books?: { id: string; name: string; file: string }[]; story?: string };
  try { m = JSON.parse(strFromU8(z['manifest.json'])); } catch { toast(`${file.name} is not a PDFBrick project.`, 'bad'); return; }
  if (m.kind !== 'project') { toast(`${file.name} is not a PDFBrick project.`, 'bad'); return; }
  project = { name: String(m.name ?? file.name).slice(0, 120).replace(/\.brick$/i, ''), books: [] };
  for (const b of (m.books ?? []).slice(0, 50)) {
    const bytes = z[b.file]; if (!bytes) continue;
    try { project.books.push({ id: String(b.id).slice(0, 40).replace(/[^\w-]/g, '') || `W${project.books.length}`, name: String(b.name).slice(0, 120), book: bookFromJson(JSON.parse(strFromU8(bytes))) }); } catch { /* skip a damaged workbook */ }
  }
  if (m.story && z['story.json']) { const s = await import('../story/model'); try { await s.keepStory(s.cleanStory(JSON.parse(strFromU8(z['story.json'])))); } catch { /* keep going */ } }
  const { openFiles } = await import('../app/actions');
  const docs = (m.docs ?? []).filter(d => z[d.file]).map(d => ({ name: String(d.name).slice(0, 200) || 'Document.pdf', bytes: z[d.file] }));
  if (docs.length) await openFiles(docs);
  changed();
  await refreshLive();
  toast(`Opened project ${project.name}: ${docs.length} file${docs.length === 1 ? '' : 's'}, ${project.books.length} workbook${project.books.length === 1 ? '' : 's'}.`);
  state.workspace = 'home'; refresh('chrome', 'workspace', 'doc');
}
