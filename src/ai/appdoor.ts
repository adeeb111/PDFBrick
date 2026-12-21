// AppDoor: the one door for AI agents in PDFBrick, on this PC and remote ones (Adeeb's decision, 21 December 2026).
// `pdfbrick mcp` is AppDoor's helper (main.rs); AppDoor (appdoor_door.rs) carries the connection, the settings, the one
// yes card, the remote controllers and the record. What agents may do is MindBot's abilitiesOf over the Terminal's own
// catalog (one ability a command, with AppDoor's shell over the same commands) and MindBot's ask, status, list_files
// and investigate; each call is answered by MindBot's agentCalls, running the command as the Terminal line it is in
// an agent's Terminal session (terminal/agent.ts), kept to the folders chosen for agents. No second yes here: a
// command that writes is an act (P2), and AppDoor asked the person before the call came.
import type { DoorMode } from './door';
import { doorFolders, heard } from './door';

type Entry = Awaited<ReturnType<typeof import('../terminal/terminal').shellCatalog>>[number];

/** Off, Look and Act as AppDoor's settings for agents on this PC (remote agents keep their own switch, in AppDoor). */
/* (MindBot's own are listed to the agent at once, the commands found by appdoor_search_tools and run by appdoor_shell) */
export const settingsFor = (m: DoorMode) => m === 'off' ? { on: false } : { on: true, max_level: m === 'act' ? 'P2' : 'P1', personal: true, groups: { '*': true }, tools: { '*': 'searchable', ask: 'featured', status: 'featured', list_files: 'featured', investigate: 'featured' } };

/** The files in the folders agents may use, as list_files gives them (Your files' index). */
export async function filesForAgents(o: { words?: string; type?: string; limit: number }) { return (await import('../terminal/filecmds')).indexedFiles(o); }

/** PDFBrick's look on AppDoor's yes card: its name, its blue (the accent of links and focus), its own icon, light or dark as Windows is. */
const BRAND = { name: 'PDFBrick', accent: '#2457C5', icon: 'exe', theme: 'auto' };
const base = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** The agents' Terminal as MindBot's shell hook: a line runs to its end with what it would write held back; that is
 *  written only for a command that acts (AppDoor asked the yes for it) and while agents may act, else forgotten. */
export function agentShell(session: import('../terminal/agent').AgentSession, catalog: () => Promise<Entry[]>, mode: () => DoorMode) {
  return {
    catalog,
    needsOf: async (line: string) => (await import('../mindbot/ask-shell')).needsOfLine(line, await catalog()),
    run: async (line: string, o: { signal: AbortSignal }) => {
      session.setFolders(doorFolders());
      const r = await session.run(line, { signal: o.signal });
      const data = r.data === undefined ? undefined : r.data && typeof r.data === 'object' ? r.data as Record<string, unknown> | unknown[] : { value: r.data };
      if (!r.held.length) return { exit: r.exit, out: r.out, ...(data ? { data } : {}) };
      const acts = (await import('../mindbot/ask-shell')).needsOfLine(line, await catalog()) === 'act';
      if (!acts || mode() !== 'act') { session.discard(); return { exit: 1, out: `${r.out}nothing was written (${r.held.map(base).join(', ')}): ${acts ? 'agents may only look (Settings, Agentic AI)' : 'this command only looks'}\n` }; }
      const wrote = await session.commit();
      return { exit: r.exit, out: `${r.out}wrote: ${wrote.join('; ')}\n`, data: Array.isArray(data) ? data : { ...(data ?? {}), wrote } };
    },
  };
}

/** A source's path as list_files gives it, without the long-path prefix the index keeps. */
const plain = (p: string) => p.replace(/^\\\\\?\\UNC\\/i, '\\\\').replace(/^\\\\\?\\/, '');
function plainSources<R>(r: R): R {
  const x = r as { cites?: { path: string }[]; files?: { path: string }[] };
  const fix = (l?: { path: string }[]) => l?.map(c => ({ ...c, path: plain(String(c.path)) }));
  return { ...r, ...(x.cites ? { cites: fix(x.cites) } : {}), ...(x.files ? { files: fix(x.files) } : {}) };
}
let mode: () => DoorMode = () => 'off';
/** Opens the door once with the abilities, and answers each call through MindBot's agentCalls. */
export async function startAppDoor(modeNow: () => DoorMode) {
  mode = modeNow;
  const [{ invoke }, { listen }, T, A, { AgentSession }] = await Promise.all([import('@tauri-apps/api/core'), import('@tauri-apps/api/event'), import('../terminal/terminal'), import('mindbot/agents'), import('../terminal/agent')]);
  const catalog = () => T.shellCatalog({ window: false });
  const list = await catalog();
  const manifest = A.abilitiesOf({ app: 'pdfbrick', version: __APP_VERSION__, title: 'PDFBrick', catalog: list as never, ask: true, status: true, files: true, investigate: true, from: 'the files in the folders chosen for agents (PDFs, Office files and more)', brand: BRAND });
  await invoke('appdoor_open', { manifest: JSON.stringify(manifest) });
  await invoke('appdoor_set', { change: settingsFor(mode()) });
  /* (one Terminal session for AppDoor's calls: its folders read again on every line) */
  const session = new AgentSession({
    list: folder => invoke('door_list', { path: folder }),
    read: async path => new Uint8Array(await invoke<ArrayBuffer>('door_read', { path })),
    write: (folder, name, bytes) => invoke<string>('door_write', bytes, { headers: { 'x-folder': encodeURIComponent(folder), 'x-name': encodeURIComponent(name) } }),
  }, doorFolders());
  const work = A.agentCalls({
    title: 'PDFBrick',
    shell: agentShell(session, catalog, () => mode()) as never,
    folders: () => doorFolders(),
    ask: async (q, _signal, scope) => plainSources(await (await import('../agent/chat-ui')).agentAsk(q, scope.folders ?? doorFolders())) as never,
    status: async () => { const F = await import('../search/folders'), p = F.indexProgress(); return { ready: !p, reading: p ? { done: p.done, total: p.total } : null }; },
    files: o => filesForAgents(o) as never,
  });
  await listen<{ n: number; tool: string; args: Record<string, unknown>; preview: boolean; checking: boolean }>('appdoor:call', async e => {
    const { n, tool, args } = e.payload;
    const r = await work({ tool, args: args ?? {}, preview: e.payload.preview || e.payload.checking });
    if (r.ok && !e.payload.preview) heard(tool);
    await invoke('appdoor_answer', { n, ok: r.ok, result: r.result }).catch(() => undefined);
  });
}
/** Off, Look or Act changed in Settings: the door for agents on this PC follows. */
export async function followMode(m: DoorMode) { await (await import('@tauri-apps/api/core')).invoke('appdoor_set', { change: settingsFor(m) }).catch(() => undefined); }
/** Remote agents: on or off, and whether they may see personal data; a controller added or removed. Only here. */
export async function setRemote(change: { on?: boolean; personal?: boolean; add?: { name: string; key: string }; remove?: string }) {
  return (await import('@tauri-apps/api/core')).invoke<Record<string, unknown>>('appdoor_set', { change: { remote: change } });
}
export async function appDoorSettings() { return (await import('@tauri-apps/api/core')).invoke<Record<string, unknown>>('appdoor_settings'); }
