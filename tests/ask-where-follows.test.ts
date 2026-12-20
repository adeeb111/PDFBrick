// @vitest-environment happy-dom
// Ask's label of the file and page in view follows a switch of file and a page turned while the panel is open
// (GPT check 2026-12-14: it kept the first file and page 1 until Ask was closed and opened again).
import { it, expect, vi } from 'vitest';
const hear: ((p: Set<string>) => void)[] = [];
const docs = [{ id: 'a', name: 'first.pdf' }, { id: 'b', name: 'second.pdf' }];
const st = { activeDoc: 'a' as string | null, atStart: false, currentPage: 0, workspace: 'home', prefs: {}, search: {} };
vi.mock('../src/app/state', () => ({ renderer: {}, state: st, controller: { list: () => docs, current: () => ({ id: 1, pageCount: 3, bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, shownName: (d: { name: string }) => d.name, onRefresh: (f: (p: Set<string>) => void) => hear.push(f) }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: vi.fn() }));
const S = await import('../src/ai/switch');
S.muteAsk(false);
const C = await import('../src/agent/chat-ui');
const wait = (ms = 40) => new Promise(r => setTimeout(r, ms));
/* (the line is drawn once Ask's screen is up: none before) */
const label = () => document.querySelector('[data-where]')?.textContent ?? null;
const tell = (...p: string[]) => hear.forEach(f => f(new Set(p)));

it('shows the file and page in view, and follows them', async () => {
  await S.setAiSwitch('ask'); C.openChat(); await wait();
  for (let i = 0; i < 50 && !/first/.test(label() ?? ''); i++) await wait();
  expect(label()).toBe('first.pdf · page 1');
  st.activeDoc = 'b'; st.currentPage = 1; tell('doc', 'status');
  await wait(400);
  expect(label()).toBe('second.pdf · page 2');
  st.currentPage = 2; tell('status');
  await wait(400);
  expect(label()).toBe('second.pdf · page 3');
  C.closeChat(); await wait(300);
});
