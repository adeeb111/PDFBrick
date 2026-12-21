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

type PbTool = { name: string; title: string; description: string; inputSchema: Record<string, unknown>; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean } };
/** What a run said, as data when it printed JSON (one object, or one a line): run_tool, run_flow, list_tools. */
export function jsonOf(text: string): unknown {
  const t = text.trim();
  if (!t.startsWith('{') && !t.startsWith('[')) return undefined;
  try { return JSON.parse(t); } catch { /* one a line */ }
  try { return t.split(/\r?\n/).filter(l => l.trim()).map(l => JSON.parse(l)); } catch { return undefined; }
}
let door: Promise<Door> | undefined;
async function make(): Promise<Door> {
  const [{ createDoor }, { invoke }, T, { INTERACTIVE }] = await Promise.all([import('mindbot/door'), core(), import('./door-tools'), import('../terminal/unattended')]);
  const pb = await invoke<PbTool[]>('door_tools');
  /* (the page reads files itself: read_text by pages, with scans said; the command line's is not offered) */
  const own = new Set(T.pageTools.map(x => x.name));
  const tools: DoorTool[] = [...T.pageTools, ...pb.filter(x => !own.has(x.name)).map((x): DoorTool => ({ name: x.name, title: x.title, description: x.description, input: x.inputSchema, needs: x.annotations?.readOnlyHint ? 'look' : 'act', annotations: x.annotations,
    describe: x.name === 'run_tool' ? a => sayRun(a) : x.name === 'run_flow' ? a => `Run several steps on ${names(a.files)}` : undefined,
    run: async a => {
      const r = await invoke<{ text: string; ok: boolean }>('door_tool', { name: x.name, args: a });
      let data = jsonOf(r.text);
      /* (each tool says how it runs: by an agent, or only as a window in the app) */
      if (x.name === 'list_tools' && Array.isArray(data)) data = { tools: data.map(t => ({ ...(t as object), runs: INTERACTIVE.has((t as { id?: string; name?: string }).id ?? (t as { name: string }).name) ? 'window' : 'agent' })) };
      else if (Array.isArray(data)) data = { results: data };
      return { text: r.text, ok: r.ok, ...(data ? { data } : {}) };
    } }))];
  return createDoor({ name: 'pdfbrick', title: 'PDFBrick', version: __APP_VERSION__, access: () => mode, tools, timeoutMs: 16 * 60_000, offline: true,
    askDescription: 'Ask one question in plain words about the person\'s files ("when is invoice BW-7731 due", "total of the Brightwell invoices"). Use it for a question across files, or when you don\'t know which file. Returns the answer, then each source as file, page and quoted line; known: false when the files don\'t say; state "reading" while PDFBrick is still reading the folders (call status, try later).',
    instructions: n => T.instructions(n),
    folders: () => folders, ask: async (q, _signal, scope) => (await import('../agent/chat-ui')).agentAsk(q, scope.folders ?? folders) as never,
    status: async () => { const F = await import('../search/folders'), p = F.indexProgress(); return { ready: !p, reading: p ? { done: p.done, total: p.total } : null }; },
    files: o => T.filesForAgents(o),
    prompts: T.prompts, resources: T.resources(() => ({ mode, folders })),
    confirm: (_tool, args, said) => allow(said, args),
    heard: (tool, ok) => { if (!ok) return; lastAsked.unshift({ tool, at: Date.now() }); lastAsked.length = Math.min(lastAsked.length, 5); dispatchEvent(new CustomEvent('pdfbrick:door')); } });
}
const names = (v: unknown) => (Array.isArray(v) ? v.map(x => String(x).split(/[\\/]/).pop()).slice(0, 3).join(', ') : '');
/** A run said for the person's yes: the tool's own name, its settings (never a password) and the files. */
function sayRun(a: Record<string, unknown>): string {
  const set = a.settings && typeof a.settings === 'object' ? Object.entries(a.settings as Record<string, unknown>).filter(([k]) => !/pass|pw$|^user$|^owner$|secret|pin|key/i.test(k)).map(([k, v]) => `${k} ${v}`) : [];
  return `${String(a.tool ?? 'a tool')}${set.length ? ` (${set.join(', ')})` : ''}: ${names(a.files)}${a.output ? `, into ${String(a.output).split(/[\\/]/).pop()}` : ', a new file beside it'}`;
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
async function allow(said: string, _args: Record<string, unknown>): Promise<boolean> {
  try { const w = (await import('@tauri-apps/api/window')).getCurrentWindow(); await w.show(); await w.setFocus(); } catch { /* the bar is there when the window is next opened */ }
  const bar = document.createElement('div');
  bar.className = 'doorask'; bar.setAttribute('role', 'alertdialog'); bar.setAttribute('aria-label', t('Agentic AI'));
  bar.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/></svg><p>${esc(t('An AI agent wants to run {tool}.', { tool: said }))}</p><button class="press" data-yes>${esc(t('Allow'))}</button><button class="secondary press" data-no>${esc(t('Not now'))}</button>`;
  document.body.append(bar);
  return new Promise<boolean>(done => {
    const end = (yes: boolean) => { clearTimeout(timer); bar.remove(); done(yes); };
    const timer = setTimeout(() => end(false), 5 * 60_000);
    bar.querySelector('[data-yes]')!.addEventListener('click', () => end(true));
    bar.querySelector('[data-no]')!.addEventListener('click', () => end(false));
    bar.querySelector<HTMLButtonElement>('[data-no]')!.focus();
  });
}
