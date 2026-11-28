import { state, controller, renderer, refresh, saveUi } from './state';
import { toast, askNumber, pickPdfs, download, readFiles, esc } from './dom';
import { askForm } from './form';
import { toolById } from '../tools/registry';
import type { ToolContext } from '../tools/types';
import type { Operation, AtomicWriter } from '../core/controller';
import { recovery } from '../core/recovery';
import { runSearch } from '../search/search';
import { drawings } from '../draw/store';
import { readDrawings } from '../draw/pdf';
import { isEmpty } from '../draw/model';

// Recovery entries are keyed per app session so a new session never overwrites an older one.
const SESSION = Date.now().toString(36);
const rkey = (docId: string) => `${SESSION}:${docId}`;

export async function openFiles(files?: { name: string; bytes: Uint8Array }[]) {
  const list = files ?? await pickPdfs(true);
  for (const f of list) {
    const { isOfficeName, openOffice } = await import('../office/newfile');
    if (isOfficeName(f.name)) { await openOffice(f); continue; }
    try {
      const id = await controller.open(f.name, f.bytes);
      drawings.load(id, await readDrawings(f.bytes));
      state.activeDoc = id; state.currentPage = 0; state.selection = [];
    } catch (e) {
      toast(`${f.name} could not be opened: ${(e as Error).message}`, 'bad');
    }
  }
  if (list.length) { state.workspace = state.workspace === 'settings' ? 'home' : state.workspace; refresh('chrome', 'doc', 'workspace', 'status'); }
}

export function switchDoc(id: string) {
  if (state.activeDoc === id) return;
  state.activeDoc = id; state.currentPage = 0; state.selection = [];
  refresh('chrome', 'doc', 'search', 'status');
}

export async function closeDoc(id: string) {
  if ((controller.isDirty(id) || drawings.isDirty(id)) && !confirm(`${controller.get(id).name} has unsaved changes. Close it anyway?`)) return;
  controller.close(id);
  drawings.close(id);
  await renderer.close(id);
  await renderer.close(`${id}#base`);
  void recovery.remove(rkey(id));
  state.search.hits = state.search.hits.filter(h => h.docId !== id);
  if (state.activeDoc === id) { state.activeDoc = controller.list().at(-1)?.id ?? null; state.currentPage = 0; state.selection = []; }
  refresh('chrome', 'doc', 'search', 'status');
}

/** Browser preview writer: validates, then hands the file to the browser's download. */
const downloadWriter: AtomicWriter = {
  async writeAtomic(name, bytes, check) { const copy = bytes.slice(); await check(copy); download(name, copy); },
};

export async function saveActive() {
  const id = state.activeDoc;
  if (!id) return;
  // drawings, text boxes and documents are kept editable inside the PDF, then saved with it
  if (drawings.isDirty(id)) { const { commitDrawings } = await import('../draw/commit'); if (!(await commitDrawings(id, 'editable', true))) return; }
  try { await controller.save(id, downloadWriter); void recovery.remove(rkey(id)); toast('Saved.'); }
  catch (e) { toast(`Not saved: ${(e as Error).message} The original file is unchanged.`, 'bad'); }
}

function pickFiles(accept: string, multiple: boolean): Promise<{ name: string; bytes: Uint8Array }[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = accept; input.multiple = multiple;
    input.onchange = async () => resolve(await readFiles([...(input.files ?? [])]));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

async function saveFiles(files: { name: string; bytes: Uint8Array; type?: string }[], zipName: string) {
  if (!files.length) return;
  if (files.length === 1) { download(files[0].name, files[0].bytes, files[0].type ?? mimeOf(files[0].name)); return; }
  const { zipSync } = await import('fflate');
  const seen = new Map<string, number>();
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) { const n = seen.get(f.name) ?? 0; seen.set(f.name, n + 1); entries[n ? f.name.replace(/(\.[^.]+)?$/, `-${n + 1}$1`) : f.name] = f.bytes; }
  download(zipName, zipSync(entries, { level: 0 }), 'application/zip');
}
const mimeOf = (n: string) => ({ pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', txt: 'text/plain', json: 'application/json' } as Record<string, string>)[n.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';

function report(title: string, columns: string[], rows: string[][], note = ''): Promise<void> {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<div class="dialog report" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${note ? `<p class="hint">${esc(note)}</p>` : ''}
      <div style="max-height:55vh;overflow:auto">${rows.length ? `<table><thead><tr>${columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="hint">Nothing found.</p>'}</div>
      <div class="row">${rows.length ? '<button class="secondary press" data-csv>Save as CSV</button>' : ''}<button class="primary press" data-x>Close</button></div></div>`;
    document.body.append(wrap);
    const done = () => { wrap.remove(); resolve(); };
    wrap.querySelector('[data-x]')!.addEventListener('click', done);
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') done(); });
    wrap.querySelector('[data-csv]')?.addEventListener('click', () => {
      const q = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
      const csv = [columns, ...rows].map(r => r.map(q).join(',')).join('\r\n');
      download(`${title.replace(/[^\w-]+/g, '-').toLowerCase()}.csv`, new TextEncoder().encode('\uFEFF' + csv), 'text/csv');
    });
    (wrap.querySelector('[data-x]') as HTMLElement).focus();
  });
}

function context(): ToolContext {
  return {
    controller, docId: state.activeDoc, selection: state.selection, currentPage: state.currentPage,
    pickPdfs, askNumber, download, toast, form: askForm, pickFiles, saveFiles, report, renderer,
    goto: ws => { state.workspace = ws; refresh('chrome', 'workspace', 'status'); },
    docName: () => (state.activeDoc ? controller.get(state.activeDoc).name : 'document.pdf'),
    openAsNew: async (name, bytes) => openFiles([{ name, bytes }]).then(() => { const d = controller.list().at(-1); if (d) controller.get(d.id).savedRevisionId = null; }),
  };
}

/** Runs a tool by id (loading its code on first use), or a ready-made operation. */
// Tools that move, remove or turn pages. Drawings are stored per page, so these wait until
// drawings are flattened, or they would end up on the wrong page.
const PAGE_SHAPE_TOOLS = new Set(['rotate', 'remove-pages', 'reverse', 'organize']);

function hasDrawings(docId: string | null) {
  return !!docId && [...drawings.allPages(docId).values()].some(p => !isEmpty(p));
}

export async function runTool(id: string, op?: Operation) {
  try {
    if ((PAGE_SHAPE_TOOLS.has(id) || op?.kind === 'reorder') && hasDrawings(state.activeDoc)) {
      toast('This file has editable drawings. Flatten them first (Draw, then Flatten into page), so they stay on the right pages.', 'bad');
      return;
    }
    if (op) { if (!state.activeDoc) throw new Error('Open a PDF first.'); await controller.apply(state.activeDoc, op); return; }
    const def = toolById(id);
    if (!def) return;
    if (!def.load) { toast(`${def.label} arrives in milestone ${def.milestone}.`); return; }
    if (def.needsDocument && !state.activeDoc) { toast('Open a PDF first, then pick the tool.'); return; }
    state.recentTools = [id, ...state.recentTools.filter(x => x !== id)].slice(0, 5);
    saveUi();
    const mod = await def.load();
    await mod.run(context());
  } catch (e) {
    toast((e as Error).message, 'bad');
  }
}

/** Keeps the renderer and UI in step with the controller, and stores unsaved work. */
export function wireController() {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  controller.on(e => {
    if (e.type === 'changed') {
      refresh('chrome', 'doc', 'status');
      // Hits point into the old revision; search again so boxes match the new pages.
      if (state.search.open && state.search.query) void runSearch();
      clearTimeout(timers.get(e.docId));
      timers.set(e.docId, setTimeout(() => {
        if (!controller.list().some(d => d.id === e.docId) || !controller.isDirty(e.docId)) return;
        const d = controller.get(e.docId);
        void recovery.put({ key: rkey(e.docId), name: d.name, at: Date.now(), bytes: controller.current(e.docId).bytes });
      }, 3000));
    }
    if (e.type === 'saved') refresh('chrome', 'status');
  });
}

export async function checkRecovery() {
  const entries = await recovery.all();
  state.recoveryOffer = entries.map(e => ({ key: e.key, name: e.name }));
  if (entries.length) refresh('chrome');
}

export async function restoreRecovered() {
  const entries = await recovery.all();
  await recovery.clear();
  state.recoveryOffer = [];
  for (const e of entries) {
    await openFiles([{ name: e.name, bytes: e.bytes }]);
    const d = controller.list().at(-1);
    if (d) d.savedRevisionId = null;
  }
  refresh('chrome', 'status');
}

export async function discardRecovered() {
  await recovery.clear();
  state.recoveryOffer = [];
  refresh('chrome');
}
