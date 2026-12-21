// @vitest-environment happy-dom
// AppDoor, the one door: the abilities are MindBot's abilitiesOf over the Terminal's catalog (a look P0, an act P2 with
// AppDoor's yes card, a password input marked so the card shows dots) with MindBot's ask, status, list_files and
// investigate and the shell; AppDoor's own validator accepts them. Each call is answered by agentCalls in the page: a
// command runs as its Terminal line in the agents' session, and what it writes is written only for an act in Act. No
// second yes in the app.
import { it, expect, vi, beforeEach } from 'vitest';
import { validateManifest } from 'mindbot/appdoor';

let mode = 'act', held: string[] = [], ran: string[] = [], committed = 0, discarded = 0, manifest: Record<string, unknown> = {}, answers: { n: number; ok: boolean; result: unknown }[] = [];
let onCall: ((e: { payload: { n: number; tool: string; args: Record<string, unknown>; preview: boolean; checking: boolean } }) => Promise<void>) | undefined;
const catalog = [
  { name: 'info', group: 'shell', what: 'A file\'s facts', needs: 'look' as const, inputs: [{ name: 'file', type: 'file' as const, positional: true }] },
  { name: 'compress', group: 'optimize', what: 'Compress: smaller files', needs: 'act' as const, outputs: ['files'], inputs: [{ name: 'files', type: 'files' as const, positional: true, required: true }, { name: 'level', type: 'choice' as const, choices: ['low', 'high'] }] },
  { name: 'protect', group: 'security', what: 'Protect: a password', needs: 'act' as const, inputs: [{ name: 'files', type: 'files' as const, positional: true, required: true }, { name: 'user', type: 'text' as const, secret: true }] },
];
vi.mock('../src/terminal/terminal', () => ({ shellCatalog: async () => catalog }));
vi.mock('@tauri-apps/api/event', () => ({ listen: async (_: string, f: typeof onCall) => { onCall = f; return () => undefined; } }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (cmd: string, a: Record<string, unknown>) => {
  if (cmd === 'door_get') return { mode, folders: ['C:\\Users\\me\\Documents'], exe: 'C:\\PDFBrick\\pdfbrick.exe' };
  if (cmd === 'appdoor_open') { manifest = JSON.parse(String(a.manifest)); return {}; }
  if (cmd === 'appdoor_set') return {};
  if (cmd === 'appdoor_answer') { answers.push(a as never); return; }
  throw new Error(cmd);
} }));
vi.mock('../src/terminal/agent', () => ({ AgentSession: class {
  setFolders() {}
  async run(line: string) { ran.push(line); return { exit: 0, out: 'done\n', cwd: '/mnt', truncated: false, held }; }
  async commit() { committed++; return held; }
  discard() { discarded++; }
} }));
vi.mock('../src/agent/chat-ui', () => ({ agentAsk: async (q: string, f: string[]) => ({ kind: 'answer', text: 'Payment due: December 3, 2026', state: 'verified', cites: [{ path: 'C:/Users/me/Documents/invoice.pdf', name: 'invoice.pdf', where: 'Page 1', page: 1, quote: `asked: ${q} in ${f.join()}` }] }) }));
(globalThis as Record<string, unknown>).__APP_VERSION__ = '1.2.0';
(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
const D = await import('../src/ai/door');
await D.startDoor();
const call = async (tool: string, args: Record<string, unknown>, preview = false) => { answers = []; await onCall!({ payload: { n: 1, tool, args, preview, checking: false } }); return answers[0]; };
beforeEach(() => { mode = 'act'; held = []; ran = []; committed = discarded = 0; });

it('the abilities: each command at its level, MindBot\'s own, the shell, a password marked, its brand for the yes card; AppDoor accepts them', () => {
  const caps = manifest.capabilities as { id: string; level: string; execution: { approval: string }; inputs: { properties: Record<string, Record<string, unknown>> } }[];
  expect(caps.map(c => [c.id, c.level, c.execution.approval])).toEqual([['ask', 'P0', 'none'], ['status', 'P0', 'none'], ['list_files', 'P0', 'none'], ['investigate', 'P0', 'none'], ['info', 'P0', 'none'], ['compress', 'P2', 'yes_card'], ['protect', 'P2', 'yes_card']]);
  expect(manifest.shell).toBe(true);
  expect(manifest.brand).toEqual({ name: 'PDFBrick', accent: '#2457C5', icon: 'exe', theme: 'auto' });
  expect(caps.find(c => c.id === 'protect')!.inputs.properties.user).toMatchObject({ writeOnly: true, format: 'password' });
  expect(validateManifest(manifest)).toBe(true);
});

it('ask: MindBot answers from the agents\' folders, with file, page and line', async () => {
  const a = await call('ask', { question: 'when is the invoice due' });
  expect(a).toMatchObject({ ok: true, result: { answer: expect.stringMatching(/^Payment due: December 3, 2026/), known: true, sources: [{ file: 'invoice.pdf', page: 1 }] } });
  expect(JSON.stringify(a.result)).toContain('Documents');
});

it('an act runs as its Terminal line and is written (AppDoor asked the one yes); a dry run runs nothing', async () => {
  held = ['C:\\Users\\me\\Documents\\bill (2).pdf'];
  expect(await call('compress', { files: ['C:\\Users\\me\\Documents\\bill.pdf'], level: 'high' }, true)).toMatchObject({ ok: true, result: { would_run: expect.stringMatching(/^compress /) } });
  expect(ran).toEqual([]);
  const a = await call('compress', { files: ['C:\\Users\\me\\Documents\\bill.pdf'], level: 'high' });
  expect(ran[0]).toMatch(/^compress .*bill\.pdf.* --level high$/);
  expect(a.ok).toBe(true);
  expect(committed).toBe(1);
  expect(document.querySelector('.doorask')).toBeNull();
});

it('nothing is written for a look, nor in Look', async () => {
  held = ['C:\\Users\\me\\Documents\\x.txt'];
  expect((await call('info', { file: 'C:\\Users\\me\\Documents\\a.pdf' })).ok).toBe(false);
  mode = 'look'; await D.doorState();
  expect((await call('compress', { files: ['C:\\Users\\me\\Documents\\bill.pdf'] })).ok).toBe(false);
  expect(committed).toBe(0);
  expect(discarded).toBe(2);
});
