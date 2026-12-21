// @vitest-environment happy-dom
// Settings ▸ Agentic AI: an AI agent's lines reach MindBot's door (mindbot/door) in the page, which answers with Ask's
// MindBot and PDFBrick's tools. Off answers nothing; Look lists no tool that writes; Act asks the person first.
import { it, expect, vi, beforeEach } from 'vitest';

let mode = 'look', sent: { agent: number; line: string }[] = [], ran: string[] = [];
let onLine: ((e: { payload: { agent: number; line: string } }) => Promise<void>) | undefined;
vi.mock('@tauri-apps/api/event', () => ({ listen: async (_: string, f: typeof onLine) => { onLine = f; return () => undefined; } }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ show: async () => undefined, setFocus: async () => undefined }) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (cmd: string, a: Record<string, unknown>) => {
  if (cmd === 'door_get') return { mode, folders: ['C:\\Users\\me\\Documents'], exe: 'C:\\PDFBrick\\pdfbrick.exe' };
  if (cmd === 'door_out') { sent.push(a as never); return; }
  if (cmd === 'door_tools') return [{ name: 'check_pdf', title: 'Check a PDF', description: 'Checks a PDF.', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } }, { name: 'run_tool', title: 'Run a PDFBrick tool', description: 'Writes a new file.', inputSchema: { type: 'object' }, annotations: { destructiveHint: true } }];
  if (cmd === 'door_tool') { ran.push(String(a.name)); return { text: `ran ${String(a.name)}`, ok: true }; }
  throw new Error(cmd);
} }));
vi.mock('../src/agent/chat-ui', () => ({ agentAsk: async (q: string, f: string[]) => ({ kind: 'answer', text: 'Payment due: December 3, 2026', from: 'files', fixed: [], state: 'verified', cites: [{ path: 'C:/Users/me/Documents/invoice.pdf', name: 'invoice.pdf', where: 'Page 1', page: 1, quote: `asked: ${q} in ${f.join()}` }] }) }));
(globalThis as Record<string, unknown>).__APP_VERSION__ = '1.2.0';
(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
const D = await import('../src/ai/door');
await D.startDoor();
const say = async (id: number, method: string, params?: object) => { sent = []; await onLine!({ payload: { agent: 7, line: JSON.stringify({ jsonrpc: '2.0', id, method, params }) } }); return sent.length ? { agent: sent[0].agent, ...JSON.parse(sent[0].line) } : null; };
beforeEach(() => { mode = 'look'; ran = []; document.querySelectorAll('.doorask').forEach(b => b.remove()); });

it('an agent asks: MindBot answers with the file and page, back to the same agent', async () => {
  const init = await say(1, 'initialize', { protocolVersion: '2025-06-18' });
  expect(init).toMatchObject({ agent: 7, result: { serverInfo: { name: 'pdfbrick', version: '1.2.0' } } });
  const r = await say(2, 'tools/call', { name: 'ask', arguments: { question: 'When is payment due?' } });
  expect(r.result.content[0].text).toMatch(/^Payment due: December 3, 2026[\s\S]*invoice\.pdf, page 1: "asked: When is payment due\? in C:\\Users\\me\\Documents"/);
});

it('Look: reading tools are listed and run; the one that writes is not', async () => {
  /* (the page's own reading tools, PDFBrick's that only read, MindBot's ask, status and list_files; never run_tool) */
  const names = (await say(3, 'tools/list')).result.tools.map((t: { name: string }) => t.name);
  expect(names).toEqual(expect.arrayContaining(['ask', 'status', 'list_files', 'read_text', 'pdf_info', 'check_pdf']));
  expect(names).not.toContain('run_tool');
  expect((await say(4, 'tools/call', { name: 'check_pdf', arguments: { file: 'C:\\a.pdf' } })).result.content[0].text).toBe('ran check_pdf');
  expect((await say(5, 'tools/call', { name: 'run_tool', arguments: {} })).result.isError).toBe(true);
  expect(ran).toEqual(['check_pdf']);
});

it('Off, set in Settings while the agent is connected: the next line is refused', async () => {
  mode = 'off';
  expect((await say(6, 'tools/list')).error.message).toMatch(/Settings, Agentic AI/);
});

it('Act: a tool that writes waits for Allow in the window; Not now runs nothing', async () => {
  mode = 'act';
  const asked = say(7, 'tools/call', { name: 'run_tool', arguments: { files: ['C:\\Docs\\bill.pdf'] } });
  await new Promise(r => setTimeout(r, 30));
  const bar = document.querySelector('.doorask')!;
  expect(bar.textContent).toMatch(/An AI agent wants to run a tool: bill\.pdf, a new file beside it\./);
  bar.querySelector<HTMLButtonElement>('[data-no]')!.click();
  expect((await asked).result.content[0].text).toMatch(/did not allow/);
  expect(ran).toEqual([]);
  const again = say(8, 'tools/call', { name: 'run_tool', arguments: {} });
  await new Promise(r => setTimeout(r, 30));
  document.querySelector<HTMLButtonElement>('.doorask [data-yes]')!.click();
  expect((await again).result.content[0].text).toBe('ran run_tool');
  expect(ran).toEqual(['run_tool']);
});
