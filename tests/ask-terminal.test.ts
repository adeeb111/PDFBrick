// @vitest-environment happy-dom
// Ask runs Terminal commands: "$ command" as typed, "run the Invoices workflow" as flow, "open the redact tool" as tool;
// the reply shows the line, what it printed and its exit code. The real Terminal runs one line without its panel.
import { it, expect, beforeEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
const { respond } = await import('./ask-engine');

beforeEach(() => localStorage.clear());
const ran: string[] = [];
const src = { docs: async () => [], attached: [], model: false, shell: async (line: string) => { ran.push(line); return { code: line.includes('nope') ? 127 : 0, out: `ran ${line}\n`, err: '' }; } } as never;

it('"$ command" runs as typed; "> command" and run `command` too', async () => {
  expect(await respond('$ grep -i total * | sort', src)).toMatchObject({ kind: 'shell', line: 'grep -i total * | sort', code: 0, out: 'ran grep -i total * | sort\n' });
  expect(await respond('> pages', src)).toMatchObject({ kind: 'shell', line: 'pages' });
  expect(await respond('run `wcdoc`', src)).toMatchObject({ kind: 'shell', line: 'wcdoc' });
  expect(await respond('$ nope', src)).toMatchObject({ kind: 'shell', code: 127 });
});
it('a workflow or a tool named in words becomes its Terminal command', async () => {
  expect(await respond('run the Monthly invoices workflow on these files', src)).toMatchObject({ kind: 'shell', line: 'flow "Monthly invoices" /files/*' });
  const r = await respond('open the redact tool', src);
  expect(r.kind === 'shell' && r.line).toMatch(/^tool redact/);
});
it('an amount is not a command', async () => {
  const before = ran.length;
  for (const q of ['$500 a month is the rent', '$ 20 was paid', '$.50']) expect((await respond(q, src)).kind, q).not.toBe('shell');
  expect(ran.length).toBe(before);
});
it('without a Terminal, a "$" line is not taken as a command', async () => {
  expect((await respond('$ ls', { docs: async () => [], attached: [], model: false } as never)).kind).not.toBe('shell');
});
it('the Terminal runs one line without its panel', async () => {
  const { runLine } = await import('../src/terminal/terminal');
  const r = await runLine('echo hello | tr a-z A-Z');
  expect(r).toMatchObject({ code: 0, out: 'HELLO\n' });
  expect((await runLine('nosuchcommand')).code).not.toBe(0);
});

it('"check my files" looks at the folders now; while they are read, a question not found says so plainly', async () => {
  let checked = 0;
  const base = { docs: async () => [], attached: [], model: false };
  expect(await respond('check my files', { ...base, check: () => { checked++; } } as never)).toMatchObject({ kind: 'say', text: expect.stringMatching(/^Checking your folders/) });
  expect(checked).toBe(1);
  const r = await respond('what is the monthly rent?', { ...base, preparing: () => ({ done: 1240, total: 8000 }) } as never);
  expect(r).toMatchObject({ kind: 'none', text: expect.stringContaining('still reading your files (1,240 of 8,000)') });
  expect((await respond('what is the monthly rent?', { ...base, preparing: () => null } as never)).kind === 'none' && true).toBe(true);
});

it('"forget my files" lets the folders go and forgets what was read', async () => {
  let n = 3;
  const base = { docs: async () => [], attached: [], model: false, forgetFiles: async () => { const k = n; n = 0; return k; } };
  expect(await respond('forget my files', base as never)).toMatchObject({ kind: 'say', text: expect.stringMatching(/^Done\. I've stopped reading your folders/) });
  expect(await respond('stop reading my folders', base as never)).toMatchObject({ kind: 'say', text: expect.stringMatching(/nothing to forget/) });
});
