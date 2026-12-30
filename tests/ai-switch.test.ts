// @vitest-environment happy-dom
// The AI switch: Off stops Ask, its learning and the Writing Assistant; your agent (MCP) leaves Ask on (tests/ask-agent.test.ts).
import { it, expect, beforeEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
const toast = vi.fn();
vi.mock('../src/app/dom', () => ({ toast }));
const S = await import('../src/ai/switch');
/* these test the switch with Ask in it, so Ask is brought back from muted (tests/ask-muted.test.ts tests the muted state) */
S.muteAsk(false);
const C = await import('../src/agent/chat-ui');

beforeEach(async () => { toast.mockReset(); await S.setAiSwitch('ask'); document.querySelectorAll('aside').forEach(a => a.remove()); });

it('starts on Ask, and the page knows which position it is in', () => {
  expect(S.aiSwitch()).toBe('ask');
  expect(document.documentElement.dataset.ai).toBe('ask');
});

it('Off: Ask does not open, a line says where to turn it on, and the choice is kept', async () => {
  await S.setAiSwitch('off');
  expect(S.askOn()).toBe(false);
  expect(document.documentElement.dataset.ai).toBe('off');
  C.openChat(); C.toggleChat();
  await new Promise(r => setTimeout(r, 20));
  expect(document.querySelector('aside')).toBeNull();
  expect(toast).toHaveBeenCalledWith('AI is off. Turn it on in Settings, Intelligence.');
  expect(localStorage.getItem('pdfbrick.ai.switch')).toBe('off');
});

it('what the desktop keeps could not be read: a change that fails too leaves the switch, and is said', async () => {
  await S.setAiSwitch('off');
  let down = true;
  vi.stubGlobal('__TAURI_INTERNALS__', { invoke: async (cmd: string) => { if (down) throw new Error('no answer'); return cmd === 'ai_switch_get' ? 'off' : null; } });
  try {
    await S.loadAiSwitch(); toast.mockReset();
    expect(await S.setAiSwitch('ask')).toBe(false); expect(S.aiSwitch()).toBe('off'); expect(toast).toHaveBeenCalledWith(expect.stringContaining('could not be turned off'), expect.anything());
    down = false;
    expect(await S.setAiSwitch('ask')).toBe(true); expect(S.aiSwitch()).toBe('ask');
  } finally { vi.unstubAllGlobals(); }
});
