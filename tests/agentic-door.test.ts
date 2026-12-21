// @vitest-environment happy-dom
// Settings ▸ Agentic AI: an AI agent's lines reach MindBot's door (mindbot/door) in the page, which answers with Ask's
// MindBot and PDFBrick's Terminal (each tool one of its commands, in the agent's own session). Off answers nothing; Look
// lists no tool that writes and writes nothing from the shell; Act asks the person first.
import { it, expect, vi, beforeEach } from 'vitest';

let mode = 'look', sent: { agent: number; line: string }[] = [], ran: string[] = [];
let onLine: ((e: { payload: { agent: number; line: string } }) => Promise<void>) | undefined;
vi.mock('@tauri-apps/api/event', () => ({ listen: async (_: string, f: typeof onLine) => { onLine = f; return () => undefined; } }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ show: async () => undefined, setFocus: async () => undefined }) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (cmd: string, a: Record<string, unknown>) => {
  if (cmd === 'door_get') return { mode, folders: ['C:\\Users\\me\\Documents'], exe: 'C:\\PDFBrick\\pdfbrick.exe' };
  if (cmd === 'door_out') { sent.push(a as never); return; }
  throw new Error(cmd);
} }));
/* (the agent's Terminal session: what each tool asked of it, and a line that would write held back) */
let held: string[] = [], committed = 0;
vi.mock('../src/terminal/agent', () => ({ AgentSession: class {
  sh = { fs: { write: async () => true } };
  setFolders() {}
  folders() { return []; }
  toMnt(p: string) { return p.startsWith('C:\\Users\\me\\Documents\\') ? `/mnt/Documents/${p.split('\\').pop()}` : null; }
  async call(words: string[]) { ran.push(words.join(' ')); return { exit: 0, out: `ran ${words[0]}`, cwd: '/mnt', truncated: false, held }; }
  async run(line: string) { ran.push(line); return { exit: 0, out: 'done', cwd: '/mnt', truncated: false, held }; }
  async commit() { committed++; return held; }
  discard() {}
} }));
vi.mock('../src/agent/chat-ui', () => ({ agentAsk: async (q: string, f: string[]) => ({ kind: 'answer', text: 'Payment due: December 3, 2026', from: 'files', fixed: [], state: 'verified', cites: [{ path: 'C:/Users/me/Documents/invoice.pdf', name: 'invoice.pdf', where: 'Page 1', page: 1, quote: `asked: ${q} in ${f.join()}` }] }) }));
(globalThis as Record<string, unknown>).__APP_VERSION__ = '1.2.0';
(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
const D = await import('../src/ai/door');
await D.startDoor();
const say = async (id: number, method: string, params?: object) => { sent = []; await onLine!({ payload: { agent: 7, line: JSON.stringify({ jsonrpc: '2.0', id, method, params }) } }); return sent.length ? { agent: sent[0].agent, ...JSON.parse(sent[0].line) } : null; };
/* (the yes bar, once it shows: its words wait for the catalog, 2 s at most) */
const barShown = async () => { for (let i = 0; i < 60 && !document.querySelector('.doorask'); i++) await new Promise(r => setTimeout(r, 50)); return document.querySelector('.doorask')!; };
beforeEach(() => { mode = 'look'; ran = []; document.querySelectorAll('.doorask').forEach(b => b.remove()); });

it('an agent asks: MindBot answers with the file and page, back to the same agent', async () => {
  const init = await say(1, 'initialize', { protocolVersion: '2025-06-18' });
  expect(init).toMatchObject({ agent: 7, result: { serverInfo: { name: 'pdfbrick', version: '1.2.0' } } });
  const r = await say(2, 'tools/call', { name: 'ask', arguments: { question: 'When is payment due?' } });
  expect(r.result.content[0].text).toMatch(/^Payment due: December 3, 2026[\s\S]*invoice\.pdf, page 1: "asked: When is payment due\? in C:\\Users\\me\\Documents"/);
});

it('Look: reading tools run as Terminal commands; run_tool is refused before it runs, and the shell writes nothing', async () => {
  const names = (await say(3, 'tools/list')).result.tools.map((t: { name: string }) => t.name);
  expect(names).toEqual(expect.arrayContaining(['ask', 'shell', 'read_text', 'pdf_info', 'list_tools']));
  expect((await say(4, 'tools/call', { name: 'read_text', arguments: { file: 'C:\\Users\\me\\Documents\\a.pdf', pages: '2' } })).result.isError).toBe(false);
  expect((await say(5, 'tools/call', { name: 'run_tool', arguments: { tool: 'compress', files: ['C:\\Users\\me\\Documents\\a.pdf'] } })).result.content[0].text).toMatch(/looking only/);
  expect((await say(51, 'tools/call', { name: 'read_text', arguments: { file: 'C:\\Windows\\a.pdf' } })).result.isError).toBe(true);
  held = ['C:\\Users\\me\\Documents\\a (2).pdf'];
  const r = await say(52, 'tools/call', { name: 'shell', arguments: { command: 'compress /mnt/Documents/a.pdf' } });
  held = [];
  expect(r.result.content[0].text).toMatch(/nothing was written/);
  expect(ran).toEqual(['text /mnt/Documents/a.pdf --pages 2 --json', 'compress /mnt/Documents/a.pdf']);
  expect(committed).toBe(0);
});

it('Off, set in Settings while the agent is connected: the next line is refused', async () => {
  mode = 'off';
  expect((await say(6, 'tools/list')).error.message).toMatch(/Settings, Agentic AI/);
});

it('Act: a tool runs with its files held, the yes names them; Not now writes nothing', async () => {
  mode = 'act'; held = ['C:\\Users\\me\\Documents\\bill (2).pdf'];
  const asked = say(7, 'tools/call', { name: 'run_tool', arguments: { tool: 'compress', files: ['C:\\Users\\me\\Documents\\bill.pdf'] } });
  const bar = await barShown();
  expect(bar.textContent).toMatch(/An AI agent asks PDFBrick to run compress: bill\.pdf[\s\S]*It writes bill \(2\)\.pdf\./);
  bar.querySelector<HTMLButtonElement>('[data-no]')!.click();
  expect((await asked).result.content[0].text).toMatch(/did not allow/);
  expect(committed).toBe(0);
  const again = say(8, 'tools/call', { name: 'run_tool', arguments: { tool: 'protect', files: ['C:\\Users\\me\\Documents\\bill.pdf'], settings: { password: 'x1' } } });
  expect((await barShown()).textContent).not.toContain('x1');
  document.querySelector<HTMLButtonElement>('.doorask [data-yes]')!.click();
  expect((await again).result.isError).toBe(false);
  expect(ran).toEqual(['run compress /mnt/Documents/bill.pdf --json', 'run protect /mnt/Documents/bill.pdf --password=x1 --json']);
  expect(committed).toBe(1);
  held = []; committed = 0;
});

it('Act: a shell line that writes shows the exact command for the yes, then writes', async () => {
  mode = 'act'; held = ['C:\\Users\\me\\Documents\\a (2).pdf'];
  const asked = say(9, 'tools/call', { name: 'shell', arguments: { command: 'for f in /mnt/Documents/*.pdf; do compress "$f"; done' } });
  expect((await barShown()).textContent).toContain('for f in /mnt/Documents/*.pdf; do compress "$f"; done');
  document.querySelector<HTMLButtonElement>('.doorask [data-yes]')!.click();
  expect((await asked).result.isError).toBe(false);
  expect(committed).toBe(1);
  held = [];
});
