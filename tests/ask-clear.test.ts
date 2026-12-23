// @vitest-environment happy-dom
// The chat window (chat-ui.ts): an answer still being worked out when Clear is pressed does not appear in the cleared
// chat, and what PDFBrick does itself is not asked of MindBot.
import { it, expect, vi, afterAll } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: vi.fn() }));
let answer: ((text: string) => void) | null = null;
vi.mock('../src/mindbot/client', () => ({ warm: async () => 0, mindView: async () => null, answerWith: () => new Promise(ok => { answer = text => ok({ reply: { kind: 'say', text }, why: [], ms: 1 }); }) }));
const S = await import('../src/ai/switch');
S.muteAsk(false);
const C = await import('../src/agent/chat-ui'), { thread } = await import('../src/agent/chat');
afterAll(async () => { await import('../src/agent/talk'); await new Promise(r => setTimeout(r, 300)); });

const panel = () => document.querySelector<HTMLElement>('aside')!;
const busy = () => panel().querySelector<HTMLButtonElement>('[data-send]')!.disabled;
const ask = async (text: string) => {
  answer = null;
  panel().querySelector<HTMLInputElement>('.chatbar input, .chatbar textarea')!.value = text;
  panel().querySelector('.chatbar')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(answer).not.toBeNull(), 20_000);
};

it('an answer still being worked out when Clear is pressed is dropped; the next one appears', async () => {
  await S.setAiSwitch('ask'); C.openChat();
  await vi.waitFor(() => expect(panel().querySelector('.msg')).not.toBeNull(), 20_000);
  await ask('when does the lease end');
  panel().querySelector<HTMLElement>('[data-clear]')!.click();
  answer!('LATE ANSWER');
  await vi.waitFor(() => expect(busy()).toBe(false), 20_000);
  expect(panel().textContent).not.toContain('LATE ANSWER');
  expect(thread()).toEqual([]);
  await ask('and the rent');
  answer!('NEXT ANSWER');
  await vi.waitFor(() => expect(panel().querySelector('.chatlog')!.textContent).toContain('NEXT ANSWER'), 20_000);
  expect(thread().map(m => m.who)).toEqual(['me', 'pb']);
}, 60_000);

it('"forget my files" and "check my files" are done by the app itself, not asked of MindBot', async () => {
  let letGo = 0, looked = 0;
  const L = await import('../src/agent/learner');
  const forget = vi.spyOn(L, 'forgetFiles').mockImplementation(async () => { letGo++; return 2; }), check = vi.spyOn(L, 'checkFiles').mockImplementation(async () => { looked++; });
  const type = async (text: string, says: string) => {
    await vi.waitFor(() => expect(busy()).toBe(false), 20_000);
    answer = null;
    panel().querySelector<HTMLInputElement>('.chatbar input, .chatbar textarea')!.value = text;
    panel().querySelector('.chatbar')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(panel().querySelector('.chatlog')!.textContent).toContain(says), 20_000);
    expect(answer).toBeNull();
  };
  await type('check my files', 'Checking your folders');
  await vi.waitFor(() => expect(looked).toBe(1));
  expect(letGo).toBe(0);
  await type('forget my files', "Done. I've stopped reading your folders");
  expect(letGo).toBe(1);
  forget.mockRestore(); check.mockRestore();
}, 60_000);
