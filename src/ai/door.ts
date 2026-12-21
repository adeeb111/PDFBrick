// The door for AI agents (Settings ▸ Agentic AI): Claude Desktop, VS Code and other MCP clients ask PDFBrick through
// MindBot's own MCP server (mindbot/door). It answers with Ask's MindBot (an answer with its file and page) and with
// PDFBrick's tools (read a PDF's text, check it, run a tool), kept to the folders chosen there (mcp.rs). The agent's
// relay, `pdfbrick mcp`, hands each line over (door.rs). Off: nothing answers. Look: asking and reading only. Act: a
// tool may also write a new file, after the person allows it here, each time.
import type { DoorTool, Door } from 'mindbot/door';
import { t } from '../i18n/i18n';
import { esc } from '../app/dom';

export type DoorMode = 'off' | 'look' | 'act';
let mode: DoorMode = 'off', folders: string[] = [];
export const doorMode = () => mode;
/** The tools agents used last, newest first (names only, never what was asked), for Settings. */
export const lastAsked: { tool: string; at: number }[] = [];

const desktop = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const core = () => import('@tauri-apps/api/core');

export async function doorState(): Promise<{ mode: DoorMode; folders: string[]; exe: string }> {
  const s = await (await core()).invoke<{ mode: DoorMode; folders: string[]; exe: string }>('door_get');
  mode = s.mode; folders = s.folders;
  return s;
}
export async function setDoor(m: DoorMode) { await (await core()).invoke('door_set', { mode: m }); mode = m; }
/** A folder for agents, picked in the system's folder picker; or one taken off (none left: Documents). */
export async function addDoorFolder(): Promise<string[]> { return (await core()).invoke<string[]>('door_folder_add'); }
export async function removeDoorFolder(folder: string): Promise<string[]> { return (await core()).invoke<string[]>('door_folder_remove', { folder }); }

type PbTool = { name: string; title: string; description: string; inputSchema: Record<string, unknown>; annotations?: { readOnlyHint?: boolean } };
let door: Promise<Door> | undefined;
async function make(): Promise<Door> {
  const [{ createDoor }, { invoke }] = await Promise.all([import('mindbot/door'), core()]);
  const pb = await invoke<PbTool[]>('door_tools');
  const tools: DoorTool[] = pb.map(x => ({ name: x.name, title: x.title, description: x.description, input: x.inputSchema, needs: x.annotations?.readOnlyHint ? 'look' : 'act',
    run: async a => invoke<{ text: string; ok: boolean }>('door_tool', { name: x.name, args: a }) }));
  return createDoor({ name: 'pdfbrick', title: 'PDFBrick', version: __APP_VERSION__, access: () => mode, tools, timeoutMs: 16 * 60_000,
    folders: () => folders, ask: async (q, _signal, scope) => (await import('../agent/chat-ui')).agentAsk(q, scope.folders ?? folders) as never,
    confirm: (tool, args) => allow(tool.title, args),
    heard: (tool, ok) => { if (!ok) return; lastAsked.unshift({ tool, at: Date.now() }); lastAsked.length = Math.min(lastAsked.length, 5); dispatchEvent(new CustomEvent('pdfbrick:door')); } });
}

/** Listens for agents' lines from the relay (door.rs), once, in the desktop app. */
let started = false;
export async function startDoor() {
  if (started || !desktop()) return;
  started = true;
  const [{ listen }, { invoke }] = await Promise.all([import('@tauri-apps/api/event'), core()]);
  await doorState().catch(() => undefined);
  /* (open to agents: the folders they are answered from are brought up to date, a folder never read is read now) */
  if (mode !== 'off') void import('../agent/learner').then(m => m.checkFiles()).catch(() => undefined);
  await listen<{ agent: number; line: string }>('door:in', async e => {
    /* (the level is read again for each line: a change in Settings takes effect at once) */
    await doorState().catch(() => { mode = 'off'; });
    const out = await (door ??= make()).then(d => d.handle(e.payload.line), err => JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: String(err) } }));
    if (out) await invoke('door_out', { agent: e.payload.agent, line: out }).catch(() => undefined);
  });
}

/** The person's yes for a tool that writes: a bar in PDFBrick's window, shown only in Act, which the person turned on.
 *  No answer in 5 minutes is a no. */
async function allow(title: string, args: Record<string, unknown>): Promise<boolean> {
  try { const w = (await import('@tauri-apps/api/window')).getCurrentWindow(); await w.show(); await w.setFocus(); } catch { /* the bar is there when the window is next opened */ }
  const files = [...(Array.isArray(args.files) ? args.files : []), ...(typeof args.file === 'string' ? [args.file] : [])].map(String).map(f => f.split(/[\\/]/).pop()).slice(0, 3);
  const bar = document.createElement('div');
  bar.className = 'doorask'; bar.setAttribute('role', 'alertdialog'); bar.setAttribute('aria-label', t('Agentic AI'));
  bar.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/></svg><p>${esc(t('An AI agent wants to run {tool}.', { tool: title }))}${files.length ? ` <b>${esc(files.join(', '))}</b>` : ''}</p><button class="press" data-yes>${esc(t('Allow'))}</button><button class="secondary press" data-no>${esc(t('Not now'))}</button>`;
  document.body.append(bar);
  return new Promise<boolean>(done => {
    const end = (yes: boolean) => { clearTimeout(timer); bar.remove(); done(yes); };
    const timer = setTimeout(() => end(false), 5 * 60_000);
    bar.querySelector('[data-yes]')!.addEventListener('click', () => end(true));
    bar.querySelector('[data-no]')!.addEventListener('click', () => end(false));
    bar.querySelector<HTMLButtonElement>('[data-no]')!.focus();
  });
}
