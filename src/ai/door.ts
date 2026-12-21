// What AI agents may do in PDFBrick (Settings ▸ Agentic AI): Off, Look or Act, and the folders they may use (door.rs
// keeps both). Agents, on this PC and remote ones, come through AppDoor, the one door (ai/appdoor.ts): Off, nothing
// answers; Look, asking and reading only; Act, a command may also write a new file, after AppDoor's yes card, each time.

export type DoorMode = 'off' | 'look' | 'act';
let mode: DoorMode = 'off', folders: string[] = [];
export const doorMode = () => mode;
export const doorFolders = () => folders;
/** The commands agents used last, newest first (names only, never what was asked), for Settings. */
export const lastAsked: { tool: string; at: number }[] = [];
export function heard(tool: string) {
  lastAsked.unshift({ tool, at: Date.now() });
  lastAsked.length = Math.min(lastAsked.length, 5);
  dispatchEvent(new CustomEvent('pdfbrick:door'));
}

const desktop = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const core = () => import('@tauri-apps/api/core');

export async function doorState(): Promise<{ mode: DoorMode; folders: string[]; exe: string }> {
  const s = await (await core()).invoke<{ mode: DoorMode; folders: string[]; exe: string }>('door_get');
  mode = s.mode; folders = s.folders;
  return s;
}
export async function setDoor(m: DoorMode) { await (await core()).invoke('door_set', { mode: m }); mode = m; await (await import('./appdoor')).followMode(m); }
/** A folder for agents, picked in the system's folder picker; or one taken off (none left: Documents). */
export async function addDoorFolder(): Promise<string[]> { folders = await (await core()).invoke<string[]>('door_folder_add'); return folders; }
export async function removeDoorFolder(folder: string): Promise<string[]> { folders = await (await core()).invoke<string[]>('door_folder_remove', { folder }); return folders; }

/** Opens AppDoor's door once, in the desktop app. */
let started = false;
export async function startDoor() {
  if (started || !desktop()) return;
  started = true;
  await doorState().catch(() => undefined);
  /* (open to agents: the folders they are answered from are brought up to date, a folder never read is read now) */
  if (mode !== 'off') void import('../agent/learner').then(m => m.checkFiles()).catch(() => undefined);
  /* (the catalog made now, once, for Ask's planner too: each tool is started to read its settings) */
  void import('../terminal/terminal').then(m => m.shellCatalog({ window: true })).catch(() => undefined);
  await (await import('./appdoor')).startAppDoor(() => mode).catch(e => console.warn('AppDoor did not open:', e));
}
