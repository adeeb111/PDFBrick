// AppDoor's door (appdoor_door.rs) as PDFBrick opens it: what agents may do is the Terminal's own catalog (no second
// list), one ability a command; a call is run as the Terminal line it is, by MindBot's door in the page (door.ts, its
// `shell` tool, with its folders and its yes). The shell itself is never an ability: AppDoor refuses shells, and a
// remote agent gets only the commands. Off, Look and Act (Settings, Agentic AI) set the door for agents on this PC;
// remote agents have a switch of their own, off until the person turns it on.
import type { DoorMode } from './door';

type Entry = Awaited<ReturnType<typeof import('../terminal/terminal').shellCatalog>>[number];
type Input = NonNullable<Entry['inputs']>[number];

/** One input as JSON Schema. */
const schemaOf = (i: Input): Record<string, unknown> => {
  const what = i.what ? { description: i.what } : {};
  if (i.type === 'files') return { type: 'array', items: { type: 'string' }, ...what };
  if (i.type === 'number') return { type: 'number', ...what };
  if (i.type === 'bool') return { type: 'boolean', ...what };
  if (i.type === 'choice' && i.choices?.length) return { type: 'string', enum: i.choices, ...what };
  return { type: 'string', ...what };
};
const idOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/^[^a-z]+/, '').slice(0, 64);

/** The abilities: each command of the agents' catalog. A look reads (P0); a command that acts makes a new file beside
 *  the old one, never over it (P2, a yes each time). */
export function abilitiesOf(catalog: Entry[], version: string): Record<string, unknown> {
  const capabilities = catalog.filter(c => idOf(c.name).length >= 2).map(c => {
    const acts = c.needs === 'act', inputs = c.inputs ?? [];
    return {
      id: idOf(c.name), capability_version: '1.0.0', group: c.group || 'shell', what: c.what.slice(0, 300),
      level: acts ? 'P2' : 'P0', data_class: 'personal', reviewed_for_agents: true, default_visibility: 'searchable',
      execution: { access: acts ? 'create' : 'read', lifecycle: 'on_demand', interface: 'headless', isolation: 'embedded', connectivity: 'offline', approval: acts ? 'yes_card' : 'none', recovery: 'retry_safe' },
      cost: acts ? 'heavy' : 'light', timeout_ms: 300_000, cancellable: true, idempotent: !acts,
      inputs: { type: 'object', additionalProperties: false, properties: Object.fromEntries(inputs.map(i => [i.name, schemaOf(i)])), required: inputs.filter(i => i.required).map(i => i.name) },
      output: { summary: c.what.slice(0, 200), fields: c.outputs?.length ? c.outputs : ['out'] },
      side_effects: [acts ? 'new_file' : 'none'], verification: acts ? 'The new file is listed in the answer.' : 'Read only.', error_codes: ['ACCESS_DISABLED'], synonyms: [c.name],
    };
  });
  return { schema_version: '1.0.0', app_id: 'pdfbrick', app_version: version, capabilities };
}

/** The Terminal line for a call: the command, its positional inputs in order, then each setting as --name value. */
/* (MindBot's investigate.ts has the same builder, commandLine; it is not one of the package's entries yet) */
export function lineOf(c: Entry, args: Record<string, unknown>): string {
  const q = (v: unknown) => { const s = String(v); return /^[\w./:\\-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`; };
  const parts = [c.name];
  for (const i of c.inputs ?? []) {
    const v = args[i.name];
    if (v === undefined || v === null || v === '') continue;
    const vs = Array.isArray(v) ? v : [v];
    if (i.positional) parts.push(...vs.map(q));
    else if (i.type === 'bool') { if (v === true) parts.push(`--${i.name}`); }
    else parts.push(`--${i.name}`, ...vs.map(q));
  }
  return parts.join(' ');
}

/** Off, Look and Act as the door's settings for agents on this PC. Remote agents keep their own switch. */
export const settingsFor = (m: DoorMode) => m === 'off' ? { on: false } : { on: true, max_level: m === 'act' ? 'P2' : 'P0', personal: true, groups: { '*': true }, tools: { '*': 'searchable' } };

let catalog: Entry[] = [];
/** Opens the door once with the catalog, and runs each call through MindBot's door. */
export async function startAppDoor(mode: DoorMode, door: () => Promise<{ handle(line: string): Promise<string | null> }>) {
  const [{ invoke }, { listen }, T] = await Promise.all([import('@tauri-apps/api/core'), import('@tauri-apps/api/event'), import('../terminal/terminal')]);
  catalog = await T.shellCatalog({ window: false });
  await invoke('appdoor_open', { manifest: JSON.stringify(abilitiesOf(catalog, __APP_VERSION__)) });
  await invoke('appdoor_set', { change: settingsFor(mode) });
  await listen<{ n: number; tool: string; args: Record<string, unknown>; preview: boolean; checking: boolean }>('appdoor:call', async e => {
    const { n, tool, args } = e.payload;
    const answer = (ok: boolean, result: unknown) => invoke('appdoor_answer', { n, ok, result }).catch(() => undefined);
    const c = catalog.find(x => idOf(x.name) === tool);
    if (!c) return answer(false, `${tool} is not one of PDFBrick's commands`);
    /* (a dry run or a check: the line it would run, nothing run) */
    if (e.payload.preview || e.payload.checking) return answer(true, { would_run: lineOf(c, args) });
    try {
      const out = await (await door()).handle(JSON.stringify({ jsonrpc: '2.0', id: n, method: 'tools/call', params: { name: 'shell', arguments: { command: lineOf(c, args) } } }));
      const r = out ? JSON.parse(out) as { result?: { isError?: boolean; content?: { text?: string }[]; structuredContent?: unknown }; error?: { message: string } } : null;
      if (!r || r.error) return answer(false, r?.error?.message ?? 'no answer');
      const text = (r.result?.content ?? []).map(x => x.text ?? '').join('\n');
      return answer(!r.result?.isError, r.result?.isError ? text : (r.result?.structuredContent ?? { out: text }));
    } catch (x) { return answer(false, String((x as Error)?.message ?? x)); }
  });
}
/** Off, Look or Act changed in Settings: the door for agents on this PC follows. */
export async function followMode(m: DoorMode) { await (await import('@tauri-apps/api/core')).invoke('appdoor_set', { change: settingsFor(m) }).catch(() => undefined); }
/** Remote agents: on or off, and whether they may see personal data; a controller added or removed. Only here. */
export async function setRemote(change: { on?: boolean; personal?: boolean; add?: { name: string; key: string }; remove?: string }) {
  return (await import('@tauri-apps/api/core')).invoke<Record<string, unknown>>('appdoor_set', { change: { remote: change } });
}
export async function appDoorSettings() { return (await import('@tauri-apps/api/core')).invoke<Record<string, unknown>>('appdoor_settings'); }
