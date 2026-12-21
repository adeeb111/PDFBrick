// The door for AI agents (Settings ▸ Agentic AI): Claude Desktop, VS Code and other MCP clients ask PDFBrick through
// MindBot's own MCP server (mindbot/door). It answers with Ask's MindBot (an answer with its file and page) and with
// PDFBrick's Terminal: each agent gets a Terminal session of its own (terminal/agent.ts), and every tool is one of its
// commands (door-tools.ts), kept to the folders chosen there. The agent's relay, `pdfbrick mcp`, hands each line over
// (door.rs). Off: nothing answers. Look: asking and reading only. Act: a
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
export async function setDoor(m: DoorMode) { await (await core()).invoke('door_set', { mode: m }); mode = m; await (await import('./appdoor')).followMode(m); }
/** A folder for agents, picked in the system's folder picker; or one taken off (none left: Documents). */
export async function addDoorFolder(): Promise<string[]> { return (await core()).invoke<string[]>('door_folder_add'); }
export async function removeDoorFolder(folder: string): Promise<string[]> { return (await core()).invoke<string[]>('door_folder_remove', { folder }); }

/** Each agent's door and its own Terminal session (cwd, variables, ~), by the relay's number for it. */
const doors = new Map<number, Promise<Door>>();
/** Each agent's Terminal session, to stop its jobs when the agent leaves. */
const sessions = new Map<number, { close(): void }>();
const forget = (agent: number) => { sessions.get(agent)?.close(); sessions.delete(agent); doors.delete(agent); };
async function make(agent: number): Promise<Door> {
  const [{ createDoor }, { invoke }, T, { AgentSession }] = await Promise.all([import('mindbot/door'), core(), import('./door-tools'), import('../terminal/agent')]);
  /* (the agent's Terminal reads and writes files only through door.rs, inside the folders chosen for agents) */
  const session = new AgentSession({
    list: folder => invoke('door_list', { path: folder }),
    read: async path => new Uint8Array(await invoke<ArrayBuffer>('door_read', { path })),
    write: (folder, name, bytes) => invoke<string>('door_write', bytes, { headers: { 'x-folder': encodeURIComponent(folder), 'x-name': encodeURIComponent(name) } }),
  }, folders);
  sessions.set(agent, session);
  const tools: DoorTool[] = T.agentTools(session, { level: () => mode, allow: said => allow(said) });
  /* (the lines the person said yes to, for the planner's acts: each written once, then forgotten) */
  const yes = new Set<string>();
  return createDoor({ name: 'pdfbrick', title: 'PDFBrick', version: __APP_VERSION__, access: () => { session.setFolders(folders); return mode; }, tools, timeoutMs: 16 * 60_000, offline: true,
    askDescription: 'Ask one question in plain words about the person\'s files ("when is invoice BW-7731 due", "total of the Brightwell invoices"). Use it for a question across files, or when you don\'t know which file. Returns the answer, then each source as file, page and quoted line; known: false when the files don\'t say; state "reading" while PDFBrick is still reading the folders (call status, try later).',
    instructions: n => T.instructions(n),
    folders: () => folders, ask: async (q, _signal, scope) => (await import('../agent/chat-ui')).agentAsk(q, scope.folders ?? folders) as never,
    status: async () => { const F = await import('../search/folders'), p = F.indexProgress(); return { ready: !p, reading: p ? { done: p.done, total: p.total } : null }; },
    files: o => T.filesForAgents(o),
    prompts: T.prompts, resources: T.resources(() => ({ mode, folders }), () => session),
    shell: T.agentShell(session, yes) as never,
    /* (line: the door's whole line for the yes; a planned step is known after by its id, else by its line) */
    confirm: async (_tool, args, said, line) => { const ok = await allow(await (await import('../terminal/terminal')).maskedNow(line ?? said)); if (ok) { yes.add(typeof args.id === 'string' ? `id:${args.id}` : said); if (yes.size > 20) yes.delete(yes.values().next().value!); } return ok; },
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
  /* (an agent that left: its jobs are stopped, its session forgotten) */
  await listen<{ agent: number }>('door:gone', e => forget(e.payload.agent));
  await listen<{ agent: number; line: string }>('door:in', async e => {
    /* (the level is read again for each line: a change in Settings takes effect at once) */
    await doorState().catch(() => { mode = 'off'; });
    let door = doors.get(e.payload.agent);
    if (!door) { door = make(e.payload.agent); doors.set(e.payload.agent, door); for (const k of [...doors.keys()].slice(0, Math.max(0, doors.size - 8))) forget(k); }
    const out = await door.then(d => d.handle(e.payload.line), err => JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: String(err) } }));
    if (out) await invoke('door_out', { agent: e.payload.agent, line: out }).catch(() => undefined);
  });
  /* (remote agents come through AppDoor's door, ai/appdoor.ts: their calls are answered here as agent 0, which the
     relay never uses) */
  const remote = async (line: string) => {
    await doorState().catch(() => { mode = 'off'; });
    let door = doors.get(0);
    if (!door) { door = make(0); doors.set(0, door); }
    return door.then(d => d.handle(line));
  };
  /* (the catalog made now, once, for Ask's planner and the agents: each tool is started to read its settings) */
  void import('../terminal/terminal').then(m => m.shellCatalog({ window: true })).catch(() => undefined);
  await (await import('./appdoor')).startAppDoor(mode, remote).catch(e => console.warn('AppDoor did not open:', e));
}

/** The person's yes for a tool that writes: a bar in PDFBrick's window, shown only in Act, which the person turned on.
 *  No answer in 5 minutes is a no. */
async function allow(said: string): Promise<boolean> {
  try { const w = (await import('@tauri-apps/api/window')).getCurrentWindow(); await w.show(); await w.setFocus(); } catch { /* the bar is there when the window is next opened */ }
  const bar = document.createElement('div');
  bar.className = 'doorask'; bar.setAttribute('role', 'alertdialog'); bar.setAttribute('aria-label', t('Agentic AI'));
  bar.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/></svg><p>${esc(said)}</p><button class="press" data-yes>${esc(t('Allow'))}</button><button class="secondary press" data-no>${esc(t('Not now'))}</button>`;
  document.body.append(bar);
  return new Promise<boolean>(done => {
    const end = (yes: boolean) => { clearTimeout(timer); bar.remove(); done(yes); };
    const timer = setTimeout(() => end(false), 5 * 60_000);
    bar.querySelector('[data-yes]')!.addEventListener('click', () => end(true));
    bar.querySelector('[data-no]')!.addEventListener('click', () => end(false));
    bar.querySelector<HTMLButtonElement>('[data-no]')!.focus();
  });
}
