import { state, controller, renderer, refresh, saveUi } from './state';
import { toast, askNumber, pickPdfs, download } from './dom';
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
  try { await controller.save(id, downloadWriter); void recovery.remove(rkey(id)); toast('Saved.'); }
  catch (e) { toast(`Not saved: ${(e as Error).message} The original file is unchanged.`, 'bad'); }
}

function context(): ToolContext {
  return {
    controller, docId: state.activeDoc, selection: state.selection, currentPage: state.currentPage,
    pickPdfs, askNumber, download, toast,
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
