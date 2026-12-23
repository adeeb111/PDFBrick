// @vitest-environment happy-dom
// Your agent (an AI app over MCP) is chosen inside Ask, beside Offline and the models. Ask stays open and answers offline
// while it is chosen, nothing goes to a model, and any other choice ends the agent's use of PDFBrick.
import { it, expect, beforeEach, afterAll, vi } from 'vitest';
const state = { activeDoc: null, workspace: 'home', prefs: {} as Record<string, string>, search: {} };
const prefs = { aiMode: 'offline', aiProvider: 'anthropic', aiModel: 'a-model', aiLocalUrl: '', aiLocalModel: 'small', aiCustomUrl: '' };
vi.mock('../src/app/state', () => ({ renderer: {}, state: Object.assign(state, { prefs }), controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}), setLowMemory: () => {} }, refresh: (...p: string[]) => { drawn.push(p); }, onRefresh: () => {} }));
const kept: string[] = [], drawn: string[][] = [];
(window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = { invoke: async (cmd: string, a: { mode?: string }) => { if (cmd === 'ai_switch_set') kept.push(a.mode!); return null; }, transformCallback: () => 0 };
const S = await import('../src/ai/switch');
S.muteAsk(false);
const C = await import('../src/agent/chat-ui'), M = await import('../src/ai/client'), W = await import('../src/ai/settings-ui');
/* (the open panel reads these while the test runs: loaded first, so nothing is still loading when it ends) */
await Promise.all([import('../src/search/folders'), import('../src/agent/ask-docs'), import('../src/agent/packs'), import('../src/agent/find'), import('../src/agent/meaning'), import('../src/agent/talk'), import('../src/agent/voice'), import('../src/agent/ask-settings'), import('../src/ai/assistant'), import('../src/mindbot/client')]);
afterAll(async () => { await new Promise(r => setTimeout(r, 500)); });
const wait = () => new Promise(r => setTimeout(r, 40));
const pick = async (mode: string) => {
  document.querySelector<HTMLElement>('.askpanel [data-model]')!.click(); await vi.waitFor(() => expect(document.querySelector('[data-menu] [data-mode="agent"]')).not.toBeNull());
  document.querySelector<HTMLElement>(`[data-menu] [data-mode="${mode}"]`)!.click(); await wait();
};
const open = () => document.querySelector('.askpanel')?.classList.contains('open');
const checked = () => { const d = document.createElement('div'); d.innerHTML = W.intelligenceHtml(); return { on: d.querySelector('[data-aiswitch][aria-checked="true"]')?.getAttribute('data-aiswitch'), mode: d.querySelector('[data-aimode][aria-checked="true"]')?.getAttribute('data-aimode'), setup: !!d.querySelector('[data-mcp]'), modes: d.querySelectorAll('[data-aimode]').length }; };

beforeEach(async () => { prefs.aiMode = 'offline'; await S.setAiSwitch('ask'); document.querySelectorAll('aside').forEach(a => a.remove()); kept.length = 0; C.openChat(); await wait(); });

it('your agent chosen in Ask: Ask stays open, and the desktop app is told', async () => {
  await pick('agent');
  expect(kept).toEqual(['mcp']);
  expect(open()).toBe(true);
  expect(S.askOn()).toBe(true);
  expect(document.documentElement.dataset.ai).not.toBe('off');
  expect(document.querySelector('[data-sub]')!.textContent).toMatch(/Your agent/);
  expect(document.querySelector('.askpanel [data-say]')).not.toBeNull();
});

it('back to Offline in the same place: the agent is off, Ask is still open', async () => {
  await pick('agent'); await pick('offline');
  expect(kept).toEqual(['mcp', 'ask']);
  expect(S.agentOn()).toBe(false);
  expect(open()).toBe(true);
  expect(document.querySelector('[data-sub]')!.textContent).toBe('Fully offline chatbot');
});

it('Ask can be opened while the agent is chosen', async () => {
  await S.setAiSwitch('mcp');
  document.querySelectorAll('aside').forEach(a => a.remove());
  C.openChat(); await wait();
  expect(open()).toBe(true);
});

it('nothing goes to a model while the agent is chosen, and the model chosen before is kept', async () => {
  prefs.aiMode = 'connected';
  expect(M.target()).not.toBeNull();
  await S.setAiSwitch('mcp');
  expect(M.target()).toBeNull();
  expect(prefs.aiMode).toBe('connected');
  await S.setAiSwitch('ask');
  expect(M.target()?.model).toBe('a-model');
});

it('Settings shows the same choice: Ask on, one card chosen, how to connect only for the agent', async () => {
  expect(checked()).toEqual({ on: 'ask', mode: 'offline', setup: false, modes: 4 });
  await pick('agent');
  expect(checked()).toEqual({ on: 'ask', mode: 'agent', setup: true, modes: 4 });
  await S.setAiSwitch('off');
  expect(checked()).toEqual({ on: 'off', mode: undefined, setup: false, modes: 0 });
  expect(open()).toBeFalsy();
});

it('Settings: choosing the agent and leaving it moves the same switch', async () => {
  const root = document.createElement('div'); const draw = () => { root.innerHTML = W.intelligenceHtml(); W.wireIntelligence(root, draw); }; draw();
  root.querySelector<HTMLElement>('[data-aimode="agent"]')!.click(); await wait();
  expect(S.agentOn()).toBe(true);
  root.querySelector<HTMLElement>('[data-aiswitch="ask"]')!.click(); await wait();
  expect(S.agentOn()).toBe(true);
  root.querySelector<HTMLElement>('[data-aimode="offline"]')!.click(); await wait();
  expect(kept).toEqual(['mcp', 'ask']);
  expect(prefs.aiMode).toBe('offline');
});

it('Settings open behind Ask is drawn again when the choice changes in Ask', async () => {
  state.workspace = 'settings'; drawn.length = 0;
  await pick('agent'); expect(drawn.some(p => p.includes('workspace'))).toBe(true);
  drawn.length = 0;
  await pick('offline'); expect(drawn.some(p => p.includes('workspace'))).toBe(true);
  state.workspace = 'home'; drawn.length = 0;
  await pick('agent'); expect(drawn.some(p => p.includes('workspace'))).toBe(false);
});

it('a switch the desktop could not change stays where it was, and it is said', async () => {
  const T = (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: { mode?: string }) => Promise<unknown> } }).__TAURI_INTERNALS__, was = T.invoke;
  await S.setAiSwitch('mcp');
  T.invoke = async (c, a) => { if (c === 'ai_switch_set') throw new Error('no'); return was(c, a); };
  expect(await S.setAiSwitch('off')).toBe(false);
  expect(S.agentOn()).toBe(true);
  T.invoke = was; expect(await S.setAiSwitch('ask')).toBe(true);
  T.invoke = async (c, a) => { if (c === 'ai_switch_set') throw new Error('no'); return was(c, a); };
  expect(await S.setAiSwitch('mcp')).toBe(false);
  expect(S.agentOn()).toBe(false);
  T.invoke = was;
});

it('with your agent chosen, Settings never says that nothing leaves this PC', async () => {
  await S.setAiSwitch('mcp');
  expect(W.intelligenceHtml()).not.toContain('Nothing leaves this computer');
  expect(W.intelligenceHtml()).not.toContain('only text you ask about');
  await S.setAiSwitch('ask');
  expect(W.intelligenceHtml()).toContain('Nothing leaves this computer');
});

const card = () => document.querySelector<HTMLElement>('.askpanel [data-setupcard]')!;
const keyIs = (has: boolean) => { const T = (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: { mode?: string }) => Promise<unknown> } }).__TAURI_INTERNALS__, was = T.invoke; T.invoke = async (c, a) => (c === 'ai_has_key' ? has : was(c, a)); return () => { T.invoke = was; }; };

it('your agent chosen: Ask says to type in the AI app, and how to connect it, until it is closed', async () => {
  await pick('agent'); await vi.waitFor(() => expect(card().hidden).toBe(false));
  expect(card().textContent).toContain('This chat does not reach your agent');
  expect(card().querySelector('[data-setup="copy"]')).not.toBeNull();
  card().querySelector<HTMLElement>('[data-setupok]')!.click(); await vi.waitFor(() => expect(card().hidden).toBe(true));
  await pick('offline'); await pick('agent'); await vi.waitFor(() => expect(card().hidden).toBe(false));
  await pick('offline'); await vi.waitFor(() => expect(card().hidden).toBe(true));
});

it('a provider without its key is never said to write: the missing key is shown, with a button for it', async () => {
  const back = keyIs(false);
  await pick('connected'); await vi.waitFor(() => expect(card().textContent).toContain('Add your Anthropic (Claude) key'));
  expect(document.querySelector('[data-sub]')!.textContent).toBe('Not set up · answers offline');
  expect(card().querySelector('[data-setupok]')).toBeNull();
  back();
});

it('with the key saved, Ask says Claude is connected', async () => {
  const back = keyIs(true);
  await pick('connected'); await vi.waitFor(() => expect(card().textContent).toContain('key is saved'));
  expect(document.querySelector('[data-sub]')!.textContent).toBe('Anthropic (Claude) connected');
  expect(card().textContent).toContain('Anthropic (Claude) is connected');
  back();
});
