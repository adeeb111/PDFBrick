// Other apps Ask may use (Connect mode): MindBot's mindbot/apps and its Team, with each app's lines carried by
// PDFBrick (src-tauri/src/apps.rs), which starts the program the person chose in Settings and checks every line to
// it. A change in an app runs only after the person's yes in PDFBrick's own dialog. The apps end when Ask closes.
import type { Reply } from 'mindbot';

type Shown = { id: string; name: string; access: 'look' | 'act' };
const core = () => import('@tauri-apps/api/core');
const handlers = new Map<string, { lines: ((l: string) => void)[]; closes: ((why?: string) => void)[] }>();
let listening: Promise<void> | null = null;
function listenOnce() {
  return listening ??= (async () => {
    const { listen } = await import('@tauri-apps/api/event');
    await listen<{ id: string; line: string }>('ask-app-line', e => { for (const f of handlers.get(e.payload.id)?.lines ?? []) f(e.payload.line); });
    await listen<{ id: string }>('ask-app-close', e => { const h = handlers.get(e.payload.id); handlers.delete(e.payload.id); for (const f of h?.closes ?? []) f(); });
  })();
}
async function open(id: string) {
  await listenOnce();
  const { invoke } = await core();
  await invoke('app_open', { id });
  const h = { lines: [] as ((l: string) => void)[], closes: [] as ((why?: string) => void)[] };
  handlers.set(id, h);
  return {
    send: (line: string) => invoke('app_send', { id, line }).then(() => undefined),
    onLine: (f: (l: string) => void) => { h.lines.push(f); },
    onClose: (f: (why?: string) => void) => { h.closes.push(f); },
    close: () => { if (handlers.get(id) === h) { handlers.delete(id); void invoke('app_close', { id }); } },
  };
}

/** The apps the person added in Settings (names and access only: their programs stay in PDFBrick). */
export const listApps = async () => (await core()).invoke<Shown[]>('apps_list');

/** Ask's Connect: the apps, and what turns a message into one of their tools and its offer. */
export async function connectedApps() {
  const [{ ConnectedApps }, { Team }, { invoke }] = await Promise.all([import('mindbot/apps'), import('mindbot/bots'), core()]);
  const apps = new ConnectedApps();
  /* (a change runs only after PDFBrick's own dialog said yes: the gate in apps.rs lets one change pass after it) */
  const run = apps.run.bind(apps);
  apps.run = async (a, args, o = {}) => {
    if (o.approved && !(await invoke<boolean>('app_yes', { id: a.app, label: a.title }))) return { app: a.app, tool: a.tool, ok: false, lead: 'Not now.', rows: [], worst: null };
    return run(a, args, o);
  };
  for (const x of await listApps()) await apps.connect({ id: x.id, name: x.name, access: x.access, open: () => open(x.id) });
  const team = new Team({ apps, store: localStorage, key: 'pdfbrick.ask.bots', showsWho: true } as never);
  return {
    has: () => apps.list().length > 0,
    turn: async (text: string): Promise<Reply | null> => { const r = await team.turn(text); return r ? ({ kind: 'say', text: r.text, offers: r.offers } as unknown as Reply) : null; },
    yes: (call: string) => team.yes(call),
    close: async () => { for (const x of apps.list()) await apps.disconnect(x.id); await invoke('apps_close_all'); },
  };
}
